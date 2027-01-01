// Serie mensual de la pregunta de los tres problemas. Los porcentajes son los del TOTAL del CIS.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { extraerBarometroCis, esProblemaCis, FUENTE_CIS, validarBarometroCis } from "../grabador/cis.mjs";
import { exige } from "./caja-comun.mjs";

export const SLUG_CIS = "problemas-espana";
const PRIMER_MES = "2024-01";
const mesSiguiente = (mes) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5)), 1)).toISOString().slice(0, 7);
function formato(d) {
  if (d.recodificada && d.columnasRecodificadas) return "Pregunta y columnas recodificadas";
  if (d.recodificada) return "Pregunta recodificada";
  return d.columnasRecodificadas ? "Columnas recodificadas" : "Sin marca de recodificación";
}
const claveSerie = (d, nombre) => JSON.stringify([formato(d), nombre]);
const porPorcentaje = (a, b) => b[1] - a[1];

export function problemasCis(barometros, { publicada, corte } = {}) {
  const porMes = new Map((publicada?.barometros ?? []).map((d) => [d.mes, validarBarometroCis(d)]));
  for (const d of barometros) {
    validarBarometroCis(d);
    const anterior = porMes.get(d.mes);
    if (anterior?.estudio === d.estudio && anterior.fin && !d.fin) {
      // El catálogo da el intervalo completo. La ficha de un PDF da su fecha de estudio.
      porMes.set(d.mes, { ...d, inicio: anterior.inicio, fin: anterior.fin });
    } else porMes.set(d.mes, d);
  }
  exige(porMes.size > 0, "no hay barómetros del CIS con resultados");
  const estudios = [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes));
  const ultimo = estudios.at(-1);
  const ultimoMes = [ultimo.mes, corte, publicada?.corte].filter(Boolean).sort().at(-1);
  exige(/^20\d\d-(?:0[1-9]|1[0-2])$/.test(ultimoMes), "el fin de la serie del CIS no es un mes válido");
  const periodos = [];
  for (let mes = PRIMER_MES; mes <= ultimoMes; mes = mesSiguiente(mes)) periodos.push(mes);

  const primeras = ultimo.filas.filter(([nombre, valor]) => esProblemaCis(nombre) && valor != null).sort(porPorcentaje).slice(0, 3);
  exige(primeras.length === 3, "faltan porcentajes de problemas en el último barómetro");
  const series = new Map();
  for (const d of estudios) {
    for (const [nombre, valor] of d.filas) {
      const clave = claveSerie(d, nombre);
      if (!esProblemaCis(nombre) || valor == null) continue;
      if (!series.has(clave)) series.set(clave, { nombre, formato: formato(d), meses: new Map() });
      series.get(clave).meses.set(d.mes, valor);
    }
  }
  const evoluciones = [...series].map(([id, { nombre, formato, meses }]) => ({ id, nombre, formato, valores: periodos.map((mes) => meses.get(mes) ?? null) }));
  evoluciones.sort((a, b) => a.nombre.localeCompare(b.nombre, "es") || a.formato.localeCompare(b.formato, "es"));
  const principal = evoluciones.find((serie) => serie.id === claveSerie(ultimo, primeras[0][0]));
  const desgloses = Object.fromEntries([...periodos].reverse().map((mes) => [mes, porMes.has(mes) ? [{
    titulo: "Resultados del mes",
    nota: "Porcentaje de personas que mencionaron cada problema entre sus tres respuestas. Se reproduce la columna TOTAL del CIS.",
    columnas: [{ id: "problema", nombre: "Respuesta", texto: true }, { id: "porcentaje", nombre: "Total", unidad: "%", decimales: 1 }],
    filas: porMes.get(mes).filas,
  }] : []]));
  return {
    hasta: ultimo.mes,
    actualizado: ultimo.actualizado?.slice(0, 10),
    corte: ultimoMes,
    barometros: estudios,
    evoluciones,
    evolucionInicial: principal.id,
    cifras: primeras.map(([texto, valor]) => ({ texto, valor, decimales: 1, unidad: "%" })),
    graficos: [{
      titulo: "Evolución mensual por problema",
      nota: "Las líneas se interrumpen en los meses sin dato y cuando cambia la etiqueta del CIS o cómo señala la recodificación.",
      periodos, unidad: "%", decimales: 1, desdeCero: true, ejeAnual: true,
      series: [{ nombre: principal.nombre, valores: principal.valores }],
    }],
    tablas: [{
      titulo: "Fechas de los estudios",
      nota: "Fechas del trabajo de campo que constan en el catálogo del CIS. Si la ficha solo da una fecha de estudio, se muestra esa fecha.",
      columnas: [
        { id: "mes", nombre: "Mes", texto: true }, { id: "inicio", nombre: "Inicio", fecha: true },
        { id: "fin", nombre: "Fin", fecha: true }, { id: "muestra", nombre: "Muestra", decimales: 0 },
        { id: "formato", nombre: "Cómo figura en el CIS", texto: true },
      ],
      filas: [...periodos].reverse().map((mes) => {
        const d = porMes.get(mes);
        return [mes, d?.inicio ?? null, d?.fin ?? null, d?.muestra ?? null, d ? formato(d) : "Sin dato"];
      }),
    }],
    desgloses,
  };
}

// Carga inicial reproducible desde las fichas y los PDF ya descargados, sin acceso de red.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [indice, carpeta, corte] = process.argv.slice(2);
  if (!indice || !carpeta || !corte) throw new Error("Uso: node scripts/caja-cis.mjs <índice de descargas> <carpeta de PDF> <último mes revisado>");
  const originales = JSON.parse(await readFile(indice, "utf8"));
  const barometros = [];
  for (const entrada of originales) {
    const datos = await extraerBarometroCis(await readFile(join(carpeta, entrada.file)));
    barometros.push({
      mes: entrada.month, estudio: String(entrada.code), ficha: entrada.source, pdf: entrada.pdf,
      inicio: entrada.start, fin: entrada.end, actualizado: entrada.modified, licencia: entrada.license, ...datos,
    });
  }
  const pagina = { slug: SLUG_CIS, fuentes: [FUENTE_CIS], ...problemasCis(barometros, { corte }) };
  await writeFile(new URL(`../public/data/caja/${SLUG_CIS}.json`, import.meta.url), `${JSON.stringify(pagina)}\n`);
  console.log(`${barometros.length} barómetros del CIS, hasta ${pagina.hasta}`);
}
