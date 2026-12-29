// Rehace scripts/datos/pasado.json y public/data/caja/historia-*.json (OD-103) con lo que la caja negra trajo una vez de
// cada organismo (~/.local/share/caja-negra-pasado, con `node pasado.mjs` en su repo). No descarga nada. Se lanza a mano:
// los años cerrados no cambian. Lo que ya estaba y ahora no se deja leer, se queda.
// Uso: npm run pasado [-- recetas aire-cataluna …]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { GASES, alquilerCataluna, contratos, delitosCataluna, leerEvolucionEspera } from "./caja.mjs";
import { exige, latin1, redondea, utf8 } from "./caja-comun.mjs";
import { seriePasadoImv } from "./caja-imv.mjs";
import { gastoAntiguo, leerAbortosPdf, leerHospitales, leerRecetas } from "./caja-sanidad.mjs";
import { leerDependencia, leerDependenciaPdf, leerDependenciaXls } from "./caja-dependencia.mjs";
import { alquilerAnos, anoAireCataluna, anoAireEuskadi, graficoAire, leerCatalogo, lugarClaro, mediaCarburante, paroMeses, soloSerie } from "./pasado.mjs";
import { readPdf } from "./pdf.mjs";

const ORIGEN = process.env.CAJA_NEGRA_PASADO ?? join(homedir(), ".local/share/caja-negra-pasado");
const FICHERO = new URL("./datos/pasado.json", import.meta.url), HISTORIA = new URL("../public/data/caja/", import.meta.url);
/** [[parte, bytes()]] de una fuente, por orden. */
const partes = (fuente) => { const d = join(ORIGEN, "contenido", fuente); return existsSync(d) ? readdirSync(d).sort().map((f) => [f.replace(/_[0-9a-f]{16}\.gz$/, ""), () => new Uint8Array(gunzipSync(readFileSync(join(d, f))))]) : []; };
const una = (fuente, parte) => { const p = partes(fuente).find(([n]) => n === parte); exige(p, `falta ${fuente}/${parte}`); return p[1](); };
const grafico = (pagina, titulo) => ({ [titulo]: soloSerie(pagina.graficos.find((g) => g.titulo === titulo)) });
const historia = (cual, graficos, tablas = []) => { writeFileSync(new URL(`historia-${cual}.json`, HISTORIA), `${JSON.stringify({ slug: `historia-${cual}`, graficos, tablas })}\n`); return `${graficos[0].periodos[0]} a ${graficos[0].periodos.at(-1)}`; };
const gases = GASES.map(([g]) => g), nombres = Object.fromEntries(GASES.map(([g, , corto]) => [g, corto]));
const porAno = (fuente, lee) => ({ "Año a año": graficoAire(Object.fromEntries(partes(fuente).filter(([a]) => a < String(new Date().getFullYear())).map(([a, bytes]) => [a, lee(bytes())])), nombres) });

const HACER = {
  "alquiler-cataluna": () => {
    const texto = utf8(una("cat-alquiler", "todo"));
    // Por trimestres solo hay desde 2019; antes, la media de cada año.
    return { ...grafico(alquilerCataluna(texto), "Barcelona y el conjunto"), "Año a año": alquilerAnos(texto) };
  },
  "delitos-cataluna": () => {
    const todos = partes("cat-delitos").map(([, b]) => utf8(b()));
    return grafico(delitosCataluna([todos[0], ...todos.slice(1).map((t) => t.slice(t.indexOf("\n") + 1))].join("")), "Mes a mes");
  },
  contratos: () => {
    const anos = partes("sepe-contratos").map(([, b]) => contratos(latin1(b())).graficos[0]);
    return { "Indefinidos y temporales": { nota: "Hasta 2021 el SEPE daba todos; desde 2022 faltan los municipios con menos de cinco.", periodos: anos.flatMap((g) => g.periodos), series: anos[0].series.map(({ nombre }, i) => ({ nombre, valores: anos.flatMap((g) => g.series[i].valores) })) } };
  },
  "aire-cataluna": () => porAno("cat-aire", (b) => anoAireCataluna(utf8(b), gases)),
  "aire-euskadi": () => porAno("euskadi-aire", (b) => anoAireEuskadi(b, gases)),
  recetas: () => {
    const meses = {};
    for (const [parte, b] of partes("recetas")) {
      const { periodo, envases, gasto } = leerRecetas(utf8(b())), [e, g] = [envases.get("NACIONAL"), gasto.get("NACIONAL")];
      exige(periodo === parte, `la página de ${parte} es de ${periodo}`);
      // 2003 solo sale como «el año anterior» en las páginas de 2004.
      meses[`${periodo.slice(0, 4) - 1}${periodo.slice(4)}`] ??= [e.antes, g.antes].map((v) => redondea(v, 0));
      meses[periodo] = [e.mes, g.mes].map((v) => redondea(v, 0));
    }
    return meses;
  },
  abortos: async () => {
    // Los primeros informes están escaneados y no se dejan leer. Estos tres años están copiados a mano de la tabla EV.5 del
    // informe de 1990 (página 29). El de 1986 no trae el año entero: los centros empezaban a comunicarlos.
    const anos = { 1987: [16766, 1.99], 1988: [26069, 3.07], 1989: [30552, 3.56] };
    // El programa que leyó el papel puso «5,1 S» donde el informe de 2001 dice 5,15.
    const aMano = { 1993: [45503, 5.15] };
    // Cada informe trae los diez años de antes: manda el más nuevo que hable de cada año.
    for (const [parte, b] of partes("abortos").filter(([p]) => p > "1994" && /^\d{4}$/.test(p)).reverse()) {
      let leidos = null;
      try { leidos = leerAbortosPdf(await readPdf(b(), { soloTexto: true, hasta: 60 })); } catch (error) { console.log(`  abortos ${parte}: ${error.message}`); }
      if (!leidos) console.log(`  abortos ${parte}: no se usa`);
      for (const [a, v] of Object.entries(leidos ?? {})) anos[a] ??= v;
    }
    return { ...anos, ...aMano };
  },
  hospitales: () => Object.fromEntries(partes("hospitales").map(([a, b]) => { const l = leerHospitales(b()), camas = (x) => x.reduce((s, h) => s + h.camas, 0); return [a, [l.length, camas(l), camas(l.filter((h) => h.publico))]]; })),
  "ingreso-minimo-vital": () => seriePasadoImv(partes("ss-imv").map(([, b]) => b())),
  "gasto-sanitario": () => gastoAntiguo(una("gasto-sanitario", "1988-2005")),
  dependencia: async () => {
    const cierres = {};
    for (const [parte, bytes] of partes("imserso-dependencia")) {
      const b = bytes();
      let leido = null;
      if (b[0] === 0x25 && b[1] === 0x50) leido = leerDependenciaPdf(await readPdf(b, { soloTexto: true }));
      else if (b[0] === 0xd0 && b[1] === 0xcf) leido = leerDependenciaXls(b);
      else if (b[0] === 0x50 && b[1] === 0x4b) {
        const { hasta, total: t } = leerDependencia(b);
        leido = { periodo: hasta, serie: [t.solicitudes, t.conPia, t.prestaciones, t.pendValoracion, t.pendPia, t.sinEfectiva] };
      }
      if (!leido) { console.log(`  dependencia ${parte}: no comparable`); continue; }
      cierres[leido.periodo] = leido.serie;
    }
    return cierres;
  },
  "lista-de-espera": async () => {
    const fotos = new Map();
    for (const [parte, b] of partes("sanidad-espera").filter(([p]) => !p.startsWith("Datos_ccaa"))) {
      const leidas = leerEvolucionEspera(await readPdf(b(), { soloTexto: true }));
      if (!leidas) { console.log(`  ${parte}: sin gráfico de la evolución`); continue; }
      const cierre = leidas.at(-1)[0];
      for (const [p, v] of leidas) if (!(fotos.get(p)?.cierre > cierre)) fotos.set(p, { cierre, v });
    }
    // De algunos años no hay informe: sus fotos quedan en blanco, para que la línea no las salte.
    const [desde] = [...fotos.keys()].sort(), hasta = [...fotos.keys()].sort().at(-1), periodos = [];
    for (let a = +desde.slice(0, 4); a <= hasta.slice(0, 4); a++) for (const m of ["06", "12"]) if (`${a}-${m}` >= desde && `${a}-${m}` <= hasta) periodos.push(`${a}-${m}`);
    return { "Quien espera una operación": { nota: "En 2011, 2015, 2016 y junio de 2012 no hay dato. Hasta 2010 había una foto al año y faltaba una comunidad: esos años no se pueden comparar con los demás.", periodos, series: [{ nombre: "Personas en espera", valores: periodos.map((p) => fotos.get(p)?.v ?? null) }] } };
  },
};
const HISTORIAS = {
  paro: () => {
    const meses = Object.assign({}, ...partes("sepe-paro").map(([, b]) => paroMeses(latin1(b())))), anos = [...new Set(Object.keys(meses).map((m) => m.slice(0, 4)))].sort();
    exige(anos.length === anos.at(-1) - anos[0] + 1, "faltan años del paro");
    const periodos = anos.flatMap((a) => Array.from({ length: 12 }, (_, i) => `${a}-${String(i + 1).padStart(2, "0")}`)), faltan = periodos.filter((m) => !(m in meses));
    // En los ficheros del SEPE no están estos meses: se pidieron tres veces y miden siempre lo mismo.
    exige(faltan.join() === [...Array.from({ length: 8 }, (_, i) => `2013-${String(i + 5).padStart(2, "0")}`), "2020-12"].join(), `al paro le faltan ${faltan.join(", ")}`);
    return historia("paro", [{ titulo: "El paro desde 2006", nota: "Personas apuntadas en las oficinas de empleo al acabar cada mes, sumando todos los municipios. Los huecos, de mayo a diciembre de 2013 y diciembre de 2020, no están en los ficheros del SEPE.", periodos, unidad: "", decimales: 0, desdeCero: true, series: [{ nombre: "Paro registrado", valores: periodos.map((p) => meses[p] ?? null) }] }]);
  },
  carburantes: () => {
    const meses = {};
    for (const [parte, b] of partes("carburantes")) { const [mes, cual] = parte.split("_"); (meses[mes] ??= {})[cual] = mediaCarburante(JSON.parse(utf8(b()))); }
    const periodos = Object.keys(meses).sort();
    return historia("carburantes", [{ titulo: "El precio desde 2007", nota: "Media de todas las gasolineras de España el día 1 de cada mes. Son los euros de cada momento: no se ha descontado la subida de los precios.", periodos, unidad: "€", decimales: 3, series: [["Gasolina 95", "g95"], ["Diésel", "goa"]].map(([nombre, k]) => ({ nombre, valores: periodos.map((p) => meses[p][k] ?? null) })) }]);
  },
  terremotos: () => {
    const todos = partes("ign-terremotos").flatMap(([, b]) => leerCatalogo(utf8(b()))), anos = Array.from({ length: new Date().getFullYear() - 1985 }, (_, i) => String(1985 + i));
    const cuenta = (min) => anos.map((a) => todos.filter((t) => t.fecha.startsWith(a) && t.magnitud >= min).length);
    const fuertes = todos.filter((t) => t.magnitud >= 6).sort((a, b) => b.magnitud - a.magnitud || (a.fecha < b.fecha ? 1 : -1)).slice(0, 40);
    return historia("terremotos",
      [{ titulo: "Los de magnitud 3 o más, año a año", nota: "En España y su entorno: entran también los del norte de África, Portugal y el mar. Los años que más destacan son por muchos seguidos en un sitio: Argelia en 2003, Alhucemas en 2004 y el volcán de La Palma en 2021.", periodos: anos, unidad: "", decimales: 0, desdeCero: true, series: [{ nombre: "Magnitud 3 o más", valores: cuenta(3) }] }],
      [{ titulo: "Los más fuertes desde 1900", nota: "De magnitud 6 o más, en España y su entorno. De los de antes de 1900 no hay magnitud medida.", columnas: [{ id: "lugar", nombre: "Dónde" }, { id: "magnitud", nombre: "Magnitud", decimales: 1 }, { id: "fecha", nombre: "Fecha", fecha: true }], filas: fuertes.map((t) => [lugarClaro(t.lugar), t.magnitud, t.fecha]), orden: "magnitud" }]);
  },
};

mkdirSync(new URL("./datos/", import.meta.url), { recursive: true });
const pasado = existsSync(FICHERO) ? JSON.parse(readFileSync(FICHERO, "utf8")) : {}, pedidas = process.argv.slice(2);
let fallos = 0;
for (const [nombre, haz] of Object.entries({ ...HACER, ...HISTORIAS })) {
  if (pedidas.length && !pedidas.includes(nombre)) continue;
  try {
    const r = await haz();
    if (nombre in HACER) pasado[nombre] = r;
    console.log(`${nombre}: ${typeof r === "string" ? r : Object.values(r)[0]?.periodos ? Object.values(r).map((g) => `${g.periodos[0]} a ${g.periodos.at(-1)}`).join(", ") : `${Object.keys(r).sort()[0]} a ${Object.keys(r).sort().at(-1)}`}`);
  } catch (error) { fallos++; console.log(`FALLA ${nombre}: ${error.message}`); }
}
writeFileSync(FICHERO, `${JSON.stringify(Object.fromEntries(Object.entries(pasado).sort(([a], [b]) => (a < b ? -1 : 1))))}\n`);
if (fallos) process.exitCode = 1;
