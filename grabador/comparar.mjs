#!/usr/bin/env node
// Compara lo grabado una noche con lo último que se tenía de cada fuente y apunta qué cifras han cambiado.
// Solo lee los datos de la caja negra; lo que saca lo escribe en `cambios/<noche>.json`.
//
//   node comparar.mjs [--noche 2026-12-28 | --todas | --pendientes] [--datos carpeta] [--salida carpeta]
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { LECTORES, hueco } from "./lectores.mjs";
import { escribirSeguro, familia, leerRegistro, sha256 } from "./nucleo.mjs";

/**
 * Qué puede pasarle a una cifra. Las cuatro primeras son cambios sobre lo ya publicado; las demás, datos que llegan.
 *   corregida    el mismo dato, del mismo periodo, con otro valor
 *   borrada      había valor y ahora hay un hueco
 *   desaparece   la fila entera ya no está
 *   completada   el periodo no había acabado, así que era normal que se moviera
 *   rellenada    había un hueco y ahora hay valor
 *   nueva        una fila que no estaba
 *   actualizada  la fuente solo enseña el último dato y ahora es de otro momento
 *   baja         una fila que deja de estar y es normal, como una gasolinera que cierra
 *   fuera        la fuente solo da los últimos meses y ese ya no entra
 */
export const TOPES = { corregida: 500, borrada: 500, desaparece: 500, completada: 20, rellenada: 20, nueva: 20, actualizada: 20, baja: 20, fuera: 0 };
export const CORRECCIONES = ["corregida", "borrada", "desaparece"];

const AVISO = { provisional: true, estimado: true, definitivo: false };
const relativo = ({ antes: a, ahora: b }) => (typeof a === "number" && typeof b === "number" ? Math.abs(b - a) / (Math.abs(a) || 1) : Infinity);

/** Compara dos lecturas de la misma fuente. Devuelve cuántos cambios hay de cada tipo y cuáles son. */
export function compararLecturas(antes, ahora) {
  const recuentos = Object.fromEntries(Object.keys(TOPES).map((t) => [t, 0]));
  const listas = Object.fromEntries(Object.keys(TOPES).map((t) => [t, []]));
  const apunta = (tipo, cambio) => { recuentos[tipo]++; listas[tipo].push(cambio); };
  const partir = (l, celdas) => (typeof celdas === "string" ? l.partir(celdas) : celdas);
  const nombres = (l, clave) => (typeof l.columnas === "function" ? l.columnas(clave) : l.columnas);
  const vacia = (l, fila) => partir(l, fila[0]).every(hueco);
  const rotulo = (l, clave) => { const r = l.rotulos?.get(clave); return r && r !== clave ? { rotulo: r } : {}; };
  /** Una fila entera, con el nombre de cada celda y sin los huecos; si solo tiene una, el valor. */
  const entera = (l, clave, celdas) => {
    const v = partir(l, celdas), n = nombres(l, clave);
    return n.length === 1 ? v[0] : Object.fromEntries(n.map((c, i) => [c, v[i]]).filter(([, x]) => !hueco(x)));
  };
  let comunes = 0, celdasComunes = 0;

  for (const [clave, fila] of ahora.filas) {
    const vieja = antes.filas.get(clave);
    const [celdas, periodo] = fila;
    if (!vieja) {
      if (!vacia(ahora, fila)) apunta("nueva", { clave, ...rotulo(ahora, clave), periodo, ahora: celdas });
      continue;
    }
    comunes++;
    const [celdasViejas, periodoViejo, marca, abierta] = vieja;
    if (typeof celdas === "string" && celdas === celdasViejas) { celdasComunes++; continue; }
    const a = partir(antes, celdasViejas), b = partir(ahora, celdas), na = nombres(antes, clave), nb = nombres(ahora, clave);
    for (const columna of new Set([...na, ...nb])) {
      const x = a[na.indexOf(columna)], y = b[nb.indexOf(columna)];
      if (hueco(x) && hueco(y)) continue;
      celdasComunes++;
      if (x === y) continue;
      // En una foto, otra fecha (o ninguna) quiere decir otro momento, no una corrección.
      const otroMomento = ahora.foto && (periodo !== periodoViejo || !periodo);
      const tipo = otroMomento ? "actualizada" : hueco(x) ? "rellenada" : abierta ? "completada" : hueco(y) ? "borrada" : "corregida";
      apunta(tipo, {
        clave, ...rotulo(ahora, clave), ...(nb.length > 1 || na.length > 1 ? { columna } : {}), periodo,
        antes: hueco(x) ? null : x, ahora: hueco(y) ? null : y,
        ...(tipo === "corregida" || tipo === "borrada" ? { avisada: AVISO[marca] ?? null } : {}),
        ...(tipo === "actualizada" && periodoViejo !== periodo ? { periodoAntes: periodoViejo } : {}),
      });
    }
  }

  let primero = null;
  if (ahora.ventana) for (const [, periodo] of ahora.filas.values()) if (primero === null || periodo < primero) primero = periodo;
  for (const [clave, fila] of antes.filas) {
    if (ahora.filas.has(clave) || vacia(antes, fila)) continue;
    const tipo = primero !== null && fila[1] < primero ? "fuera" : ahora.bajas ? "baja" : "desaparece";
    apunta(tipo, { clave, ...rotulo(antes, clave), periodo: fila[1], antes: fila[0], ...(tipo === "desaparece" ? { avisada: AVISO[fila[2]] ?? null } : {}) });
  }

  // Si casi nada coincide, lo que ha cambiado es la forma del fichero: hay que mirarlo antes de contar nada.
  const quedan = Math.min(antes.filas.size - recuentos.fuera, ahora.filas.size);
  let aviso = null;
  if (quedan > 0 && comunes < quedan / 2) aviso = "menos de la mitad de las filas coinciden: puede ser otro formato";
  else if (celdasComunes >= 50 && recuentos.corregida + recuentos.borrada > celdasComunes / 2) aviso = "ha cambiado más de la mitad de las cifras: puede ser otra base o un fichero descolocado";

  const cambios = [];
  for (const [tipo, lista] of Object.entries(listas)) {
    // Primero lo que más se mueve en las correcciones, y lo más reciente en lo demás.
    if (tipo === "corregida") lista.sort((x, y) => relativo(y) - relativo(x) || 0);
    else lista.sort((x, y) => (x.periodo < y.periodo ? 1 : x.periodo > y.periodo ? -1 : 0));
    for (const c of lista.slice(0, TOPES[tipo])) {
      if (tipo === "nueva") c.ahora = entera(ahora, c.clave, c.ahora);
      if (tipo === "desaparece" || tipo === "baja") c.antes = entera(antes, c.clave, c.antes);
      cambios.push({ tipo, ...c });
    }
  }
  return { recuentos: Object.fromEntries(Object.entries(recuentos).filter(([, n]) => n)), cambios, aviso };
}

/** La tabla de Eurostat que se pidió, según su dirección. Si pasamos a otra, sus diferencias no son correcciones: se empieza de cero. */
const tabla = ({ direccion }) => /\/statistics\/1\.0\/data\/(\w+)\?/.exec(direccion ?? "")?.[1];

/** Lo grabado una noche, fuente a fuente, frente a la última vez que esa fuente contestó bien. */
export async function compararNoche(datos, noche, { lectores = LECTORES, registro = leerRegistro(datos) } = {}) {
  const pedidas = new Set(), deHoy = new Map(), previas = new Map();
  for (const l of registro) {
    if (l.tipo === "inicio" && l.noche === noche) for (const id of l.fuentes) pedidas.add(id);
    if (l.tipo !== "intento") continue;
    if (l.noche === noche) { pedidas.add(l.fuente); deHoy.set(l.fuente, l); }
    // Lo escrito en el registro va en orden, pero no hay que fiarse: vale la noche más cercana.
    if (l.noche < noche && l.archivo && !(previas.get(l.fuente)?.noche > l.noche)) previas.set(l.fuente, l);
  }
  if (!pedidas.size) throw new Error(`no hay nada grabado la noche del ${noche}`);
  const leer = async (l) => {
    const bytes = gunzipSync(readFileSync(join(datos, l.archivo)));
    if (sha256(bytes) !== l.sha256) throw new Error(`${l.archivo}: la huella no coincide`);
    const lector = lectores[l.fuente] ?? lectores[familia(l.fuente)];
    if (!lector) throw new Error("no hay lector para esta fuente");
    return lector(bytes, { noche: l.noche, fuente: l.fuente });
  };
  const fuentes = {};
  for (const id of pedidas) {
    const l = deHoy.get(id), previa = previas.get(id);
    if (!l) { fuentes[id] = { estado: "sin pedir" }; continue; }
    if (l.resultado === "aún no") { fuentes[id] = { estado: "aún no" }; continue; }
    if (!l.archivo) { fuentes[id] = { estado: "sin respuesta", hora: l.hora, error: l.error }; continue; }
    const base = { hora: l.hora, huella: l.sha256 };
    if (!previa || tabla(previa) !== tabla(l)) { fuentes[id] = { estado: "primera", ...base }; continue; }
    Object.assign(base, { con: previa.noche });
    if (previa.sha256 === l.sha256) { fuentes[id] = { estado: "igual", ...base }; continue; }
    Object.assign(base, { huellaAntes: previa.sha256 });
    try {
      const { recuentos, cambios, aviso } = compararLecturas(await leer(previa), await leer(l));
      const estado = aviso ? "por mirar" : CORRECCIONES.some((t) => recuentos[t]) ? "corregida" : Object.keys(recuentos).some((t) => t !== "fuera") ? "con datos nuevos" : "sin importancia";
      fuentes[id] = { estado, ...base, ...(aviso ? { aviso } : {}), recuentos, cambios };
    } catch (error) {
      fuentes[id] = { estado: "sin leer", ...base, error: error.message };
    }
  }
  const resumen = {};
  for (const { estado } of Object.values(fuentes)) resumen[estado] = (resumen[estado] ?? 0) + 1;
  return { noche, resumen, fuentes };
}

async function consola() {
  const { values: o } = parseArgs({ options: { noche: { type: "string" }, todas: { type: "boolean" }, pendientes: { type: "boolean" }, datos: { type: "string" }, salida: { type: "string" } } });
  const datos = o.datos ?? join(homedir(), ".local/share/caja-negra/datos");
  const salida = o.salida ?? fileURLToPath(new URL("cambios", import.meta.url));
  const registro = leerRegistro(datos);
  const noches = [...new Set(registro.filter((l) => l.tipo === "intento").map((l) => l.noche))].sort();
  if (!noches.length) throw new Error(`no hay nada grabado en ${datos}`);
  mkdirSync(salida, { recursive: true });
  // Las pendientes son las que no tienen fichero. La última se rehace siempre, por si la grabación siguió después.
  const elegidas = o.todas ? noches : o.pendientes ? noches.filter((n) => n === noches.at(-1) || !existsSync(join(salida, `${n}.json`))) : [o.noche ?? noches.at(-1)];
  for (const noche of elegidas) {
    const r = await compararNoche(datos, noche, { registro });
    escribirSeguro(join(salida, `${noche}.json`), `${JSON.stringify(r, null, 1)}\n`);
    console.log(`${noche}: ${Object.entries(r.resumen).map(([e, n]) => `${n} ${e}`).join(", ")}`);
    for (const [id, f] of Object.entries(r.fuentes)) {
      if (f.recuentos) console.log(`  ${id}: ${f.estado}${f.aviso ? ` (${f.aviso})` : ""} · ${Object.entries(f.recuentos).map(([t, n]) => `${n} ${t}`).join(", ") || "ninguna cifra distinta"}`);
      else if (f.error) console.log(`  ${id}: ${f.estado} · ${f.error}`);
      // Con --pendientes corre solo: lo que no se sabe leer tiene que avisar, y las demás ya están escritas.
      if (o.pendientes && f.estado === "sin leer") process.exitCode = 1;
    }
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  consola().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
