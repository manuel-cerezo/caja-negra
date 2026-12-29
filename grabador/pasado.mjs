// Trae el pasado que cada fuente tiene publicado, una sola vez. No es la caja negra: aquello graba cada noche
// lo que hay; esto baja las series antiguas, aparte, en ~/.local/share/caja-negra-pasado.
//
//   node pasado.mjs            baja lo que no se haya pedido nunca
//   node pasado.mjs cat-aire   solo esa fuente
//   node pasado.mjs --lista    dice qué pediría, sin pedir nada
//   node pasado.mjs --estado   qué hay guardado y qué ha fallado, y comprueba las huellas
//
// Cada parte se pide una vez, salga bien o mal, y no se repite sola. Para volver a pedir una que falló hay que
// decirlo: --otra-vez cat-aire/2004. Las webs van a la vez, y dentro de cada una, de una en una y con pausa.
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { CONFIG, descargar, escribirSeguro, leerLineas, ocupado, problema, sha256 } from "./nucleo.mjs";

const MB = 1_000_000;
const AJUSTES = { pausa: 4, plazo: 300, tope: 150 * MB, topeTotal: 5_000 * MB };
const anos = (desde, hasta) => Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
const dos = (n) => String(n).padStart(2, "0");
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const socrata = (tabla, donde, orden = ":id") => `https://analisi.transparenciacatalunya.cat/resource/${tabla}.csv?${new URLSearchParams({ ...(donde && { $where: donde }), $order: orden, $limit: "2000000" })}`;
const SEPE = "https://sede.sepe.gob.es/es/portaltrabaja/resources/sede/datos_abiertos/datos";
const SANIDAD = "https://www.sanidad.gob.es";
const ESPERA = `${SANIDAD}/estadEstudios/estadisticas/inforRecopilaciones/docs`;
const HOSPITALES = `${SANIDAD}/estadEstudios/estadisticas/sisInfSanSNS/ofertaRecursos/hospitales/docs`;
const ARCGIS = "https://services-eu1.arcgis.com/RvnYk1PBUJ9rrAuT/arcgis/rest/services";
const IMSERSO = "https://imserso.es/documents/20123";
/** Una tabla de MITECO, por años: cada año cabe en unas pocas páginas de 2.000 filas. */
const miteco = (servicio, campos, id) => (ano, pagina) =>
  `${ARCGIS}/${servicio}/FeatureServer/0/query?${new URLSearchParams({ where: `boletin_anyo = ${ano}`, outFields: campos, returnGeometry: "false", orderByFields: id, resultOffset: String(pagina * 2000), resultRecordCount: "2000", f: "json" })}`;

/* El catálogo de terremotos del IGN solo contesta a su propio formulario, y escrito como lo manda un navegador. */
const IGN = "_IGNSISCatalogoTerremotos_WAR_IGNSISCatalogoTerremotosportlet_";
const IGN_URL = `https://www.ign.es/web/ign/portal/sis-catalogo-terremotos?p_p_id=IGNSISCatalogoTerremotos_WAR_IGNSISCatalogoTerremotosportlet&p_p_lifecycle=2&p_p_state=normal&p_p_mode=view&p_p_cacheability=cacheLevelPage&p_p_col_id=column-1&p_p_col_count=1&${IGN}jspPage=%2Fjsp%2Fterremoto.jsp`;
async function terremotos([desde, hasta]) {
  const formulario = new FormData();
  const campos = { formDate: "0", fases: "no", selIntensidad: "N", selMagnitud: "N", selProf: "N", latMin: "26", latMax: "45", longMin: "-20", longMax: "6", startDate: `01/01/${desde}`, endDate: `31/12/${hasta}`, intMin: "0", intMax: "8", magMin: "0", magMax: "8", cond: "", profMin: "", profMax: "", tipoDescarga: "txt" };
  for (const [k, v] of Object.entries(campos)) formulario.append(IGN + k, v);
  const r = await fetch(IGN_URL, { method: "POST", body: formulario, headers: { "User-Agent": CONFIG.agente }, signal: AbortSignal.timeout(AJUSTES.plazo * 1000) });
  const cuerpo = Buffer.from(await r.arrayBuffer());
  return { estado: r.status, cuerpo };
}

const de = (fuente, comun, partes) => partes.map(([parte, url, mas]) => ({ fuente, parte: String(parte), url, ...comun, ...mas }));

/** Todo lo que se pide, en orden. `paginas` son tablas que se piden por trozos hasta que se acaban. */
export const PARTES = [
  ...de("cat-alquiler", { tipo: "csv" }, [["todo", socrata("qww9-bvhh")]]),
  ...de("cat-delitos", { tipo: "csv" }, anos(2011, 2026).map((a) => [a, socrata("qnyt-emjc", `\`any\` = ${a}`)])),
  ...de("cat-aire", { tipo: "csv" }, anos(1991, 2026).map((a) => [a, socrata("tasf-thgu", `data between '${a}-01-01T00:00:00' and '${a}-12-31T23:59:59'`, "data,codi_eoi,contaminant")])),
  ...de("sepe-paro", { tipo: "csv" }, anos(2006, 2024).map((a) => [a, `${SEPE}/Paro_por_municipios_${a}_csv.csv`])),
  ...de("sepe-contratos", { tipo: "csv" }, anos(2006, 2025).map((a) => [a, `${SEPE}/Contratos_por_municipios_${a}_csv.csv`])),
  ...de("euskadi-aire", { tipo: "zip" }, anos(2011, 2025).map((a) => [a, `https://opendata.euskadi.eus/contenidos/ds_informes_estudios/calidad_aire_${a}/es_def/adjuntos/datos_historicos_csv.zip`])),
  ...de("ign-terremotos", { tipo: "texto", contiene: "Evento", pausa: 5, pedir: terremotos }, [[1370, 1899], [1900, 1949], [1950, 1969], [1970, 1979], [1980, 1984], ...anos(1985, 2026).map((a) => [a, a])].map((r) => [r[0] === r[1] ? r[0] : r.join("-"), `${IGN_URL}#${r.join("-")}`, { rango: r }])),
  ...de("recetas", { tipo: "html", contiene: "<table" }, anos(2004, 2026).flatMap((a) => MESES.slice(0, a === 2026 ? 11 : 12).map((m, i) => [`${a}-${dos(i + 1)}`, `${SANIDAD}/areas/farmacia/consumoMedicamentos/facturacionRecetas/CCAA_INGESA/${a}/${m}.htm`]))),
  ...de("abortos", { tipo: "pdf" }, [["resumen", `${SANIDAD}/areas/promocionPrevencion/embarazo/datosEstadisticos.htm`, { tipo: "html", contiene: "<table" }], [2025, `${SANIDAD}/areas/promocionPrevencion/embarazo/docs/IVE_2025.pdf`], ...anos(1986, 2024).reverse().map((a) => [a, `${SANIDAD}/areas/promocionPrevencion/embarazo/docs/IVEs_anteriores/IVE_${a}.pdf`])]),
  ...de("hospitales", { tipo: "zip" }, [[2026, `${SANIDAD}/estadEstudios/sistInfSanit/centrosServicios/centrosAPUrgExtraH_cnh/Hospitales/docs/CNH_2026_P.xlsx`], ...anos(2020, 2025).map((a) => [a, `${HOSPITALES}/CNH_${a}.xlsx`])]),
  ...de("gasto-sanitario", { tipo: "xls" }, [["2002-2024", `${SANIDAD}/estadEstudios/estadisticas/inforRecopilaciones/gastoSanitario2005/tablasEstEGSP/egspGastoReal..xls`], ["1988-2005", `${SANIDAD}/estadEstudios/estadisticas/sisInfSanSNS/pdf/Serie_1988_2005_Nuevo.xls`]]),
  // Dependencia (SAAD): cierres de diciembre comparables (expedientes en vigor, desde 2009; 2008 solo trae acumulados desde 2007).
  ...de("imserso-dependencia", { tipo: "pdf" }, [
    ["2009-12", `${IMSERSO}/173969/estsisaad20091201.pdf/87760270-a8f5-4e98-eb47-dcab0d4889fe`],
    ["2010-12", `${IMSERSO}/173969/estsisaad20101201.pdf/6854a769-4950-8c9c-06be-e00f6600df53`],
    ["2011-12", `${IMSERSO}/173969/estsisaad20111201.pdf/2932a57f-393f-e521-49bf-25e5b7f441c0`],
  ]),
  ...de("imserso-dependencia", { tipo: "xls" }, [
    ["2012-12", `${IMSERSO}/173969/estsisaad20121231.xls/7f072406-ca2c-13ed-4b62-b0d19847ac7f`],
    ["2013-12", `${IMSERSO}/173969/estsisaad20131231.xls/e7b6f699-f879-a462-0fd3-9d60747e5528`],
    ["2014-12", `${IMSERSO}/173969/estsisaad20141231.xls/d6390183-34e9-f2ff-47c7-ce7d5eeb34a1`],
    ["2015-12", `${IMSERSO}/173969/estsisaad20151231.xls/a0709509-ccf6-beb0-e160-688189c3d79b`],
    ["2016-12", `${IMSERSO}/173969/estsisaad20161231.xls/9bb7b65f-eea7-27ef-e928-50ddc9dbc640`],
    ["2017-12", `${IMSERSO}/173969/estsisaad20171231.xls/017628ce-f415-98e4-d524-36ebad55d3e3`],
    ["2018-12", `${IMSERSO}/173969/estsisaad20181231.xls/603cb29b-99c1-9962-a637-8830c0df4749`],
    ["2019-12", `${IMSERSO}/173969/estsisaad20191231.xls/5416bade-4858-ae58-a34c-fd1b10797ad6`],
    ["2020-12", `${IMSERSO}/173969/estsisaad20201231.xls/4cf2115a-a3fb-4459-3519-b5507faa8f0b`],
    ["2021-12", `${IMSERSO}/173969/estsisaad20211231.xls/58100aec-f556-0b37-404b-4fe4e8429cc2`],
    ["2022-12", `${IMSERSO}/173969/estsisaad20221231.xls/a82dba63-6e4b-a501-041b-42285b382c1f`],
  ]),
  ...de("imserso-dependencia", { tipo: "zip" }, [
    ["2023-12", `${IMSERSO}/3515174/estsisaad_20231231.xlsx/f78096cf-9b71-cec6-99c9-6a165dd988ad`],
    ["2024-12", `${IMSERSO}/6591139/estsisaad_20241231.xlsx/1a734e2f-178f-e544-babd-556f675f4a3b`],
    ["2025-12", `${IMSERSO}/8989409/estsisaad_20251231.xlsx/43e00a53-8c01-d26c-64cc-8d042a920d97`],
  ]),
  ...de("sanidad-espera", { tipo: "pdf" }, ["LISTAS_PUBLICACION_jun2026", "LISTAS_PUBLICACION_Dic_2025_rectificado", "LISTAS_PUBLICACION_jun25", "LISTAS_PUBLICACION_dic2024", "LISTAS_PUBLICACION_jun2024", "LISTAS_PUBLICACION_dic2023", "LISTAS_PUBLICACION_jun2023", "LISTAS_PUBLICACION_dic_2022", "LISTAS_PUBLICACION_jun2022", "LISTAS_PUBLICACION_dic21", "LISTAS_PUBLICACION_jun2020", "LISTAS_PUBLICACION_DIC14", "ListaEsperaDic10_CISNS", "Datos_ccaa_jun2024"].map((n) => [n, `${ESPERA}/${n}.pdf`])),
  ...de("ine-series", { tipo: "json", contiene: '"Data"' }, ["IPC290750", "CNTR6723", "EPA452434", "ECP320", "EDES52", "IPV1376", "HPT34618", "FREG337"].map((s) => [s, `https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/${s}?date=19000101:`])),
  ...de("ine-poblacion-provincias", { tipo: "json" }, [["1970-1989", "19700101:19891231"], ["1990-2015", "19900101:20151231"], ["desde-2016", "20160101:"]].map(([n, f]) => [n, `https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/56945?tv=356:15668&tv=18:451&date=${f}&tip=AM`])),
  ...de("eurostat-aeropuertos", { tipo: "json", contiene: '"value"' }, [["todo", "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/avia_paoa?format=JSON&freq=M&unit=PAS&tra_meas=PAS_BRD&schedule=TOTAL&tra_cov=TOTAL"]]),
  ...de("miteco-lluvia", { tipo: "json", paginas: miteco("Pluviometros_Total", "pluviometro_id,pluviometro_nombre,zona_nombre,Fecha,boletin_anyo,boletin_num,Precipitacion", "OBJECTID") }, anos(1995, 2026).map((a) => [a])),
  ...de("miteco-rios", { tipo: "json", paginas: miteco("Caudales_Total", "cod_estaci,estacion_nombre,ambito_nombre,Rio,Municipio,Provincia,fecha,boletin_anyo,boletin_num,caudal", "OBJECTID_12_13") }, anos(2001, 2026).map((a) => [a])),
  ...de("miteco-embalses", { tipo: "json", paginas: miteco("Embalses_Total", "EMBALSE_ID,embalse_nombre,ambito_nombre,fecha,boletin_anyo,boletin_num,agua_actual,agua_total,energia_actual,energia_total,electrico_flag", "OBJECTID_12_13_14_15_16_17_18") }, anos(1988, 2026).map((a) => [a])),
  // Un día de cada mes: el servicio da un día entero por petición y pedirlos todos serían 14.000.
  ...de("carburantes", { tipo: "json", contiene: "ListaEESSPrecio" }, anos(2007, 2026).flatMap((a) => MESES.flatMap((_, m) => [["g95", 1], ["goa", 4]].map(([n, p]) => [`${a}-${dos(m + 1)}_${n}`, `https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestresHist/FiltroProducto/01-${dos(m + 1)}-${a}/${p}`])))),
];

const espera = (ms) => new Promise((listo) => setTimeout(listo, ms));
const direccion = (p) => p.url ?? p.paginas(p.parte, 0);
const nombre = (p) => `${p.fuente}/${p.parte}`;

/** Las filas de todas las páginas de un año, juntas. */
async function porPaginas(parte, pide, pausa) {
  const filas = [];
  for (let n = 0; ; n++) {
    if (n) await espera(pausa);
    const { estado, cuerpo } = await pide(parte.paginas(parte.parte, n));
    if (estado !== 200) return { estado, cuerpo };
    const datos = JSON.parse(cuerpo.toString("utf8"));
    if (!Array.isArray(datos.features)) throw new Error(`no hay filas: ${cuerpo.toString("utf8").slice(0, 150)}`);
    filas.push(...datos.features.map((f) => f.attributes));
    // Aquí no se puede pasar de 60 páginas: serían 120.000 filas en un año.
    if (!datos.exceededTransferLimit || !datos.features.length) return { estado, cuerpo: Buffer.from(JSON.stringify(filas)) };
    if (n >= 60) throw new Error("demasiadas páginas");
  }
}

export async function traer({ carpeta, partes, otraVez = [], ajustes = {}, avisar = () => {}, baja = descargar }) {
  const a = { ...AJUSTES, ...ajustes };
  mkdirSync(carpeta, { recursive: true, mode: 0o700 });
  const registro = join(carpeta, "registro.jsonl");
  const pedidas = new Set(leerLineas(registro).map(nombre));
  const pendientes = partes.filter((p) => !pedidas.has(nombre(p)) || otraVez.includes(nombre(p)));
  const cuenta = { bien: 0, mal: 0 };
  let enDisco = ocupado(carpeta);
  const pide = (url) => baja(url, { tope: a.tope, plazo: a.plazo, agente: CONFIG.agente });

  async function una(parte) {
    const linea = { fuente: parte.fuente, parte: parte.parte, hora: new Date().toISOString(), url: direccion(parte) };
    if (enDisco > a.topeTotal) return { ...linea, error: "ya no cabe más" };
    try {
      const { estado, cuerpo, cabeceras } = await (parte.pedir ? parte.pedir(parte.rango) : parte.paginas ? porPaginas(parte, pide, (parte.pausa ?? a.pausa) * 500) : pide(parte.url));
      // El SEPE contesta a veces 206, «esto es un trozo», y manda el fichero entero.
      const error = estado === 200 || (estado === 206 && cabeceras?.["content-range"] === `bytes 0-${cuerpo.length - 1}/${cuerpo.length}`) ? problema(cuerpo, parte) : `responde ${estado}`;
      if (error) return { ...linea, estado, error, ...(estado === 206 && { trozo: cabeceras?.["content-range"] ?? null, bytes: cuerpo.length }) };
      const huella = sha256(cuerpo), comprimido = gzipSync(cuerpo, { level: 6 });
      const archivo = `contenido/${parte.fuente}/${parte.parte}_${huella.slice(0, 16)}.gz`;
      mkdirSync(join(carpeta, "contenido", parte.fuente), { recursive: true, mode: 0o700 });
      escribirSeguro(join(carpeta, archivo), comprimido);
      enDisco += comprimido.length;
      return { ...linea, estado, archivo, sha256: huella, bytes: cuerpo.length, comprimido: comprimido.length };
    } catch (error) {
      return { ...linea, error: `${error.message}${error.code ? ` (${error.code})` : ""}` };
    }
  }

  await Promise.all([...Map.groupBy(pendientes, (p) => new URL(direccion(p)).host)].map(async ([host, cola]) => {
    let seguidos = 0;
    for (const [i, parte] of cola.entries()) {
      if (i) await espera((parte.pausa ?? a.pausa) * 1000);
      const linea = await una(parte);
      appendFileSync(registro, `${JSON.stringify(linea)}\n`, { mode: 0o600 });
      cuenta[linea.error ? "mal" : "bien"]++;
      avisar(`${nombre(parte)}: ${linea.error ?? `${linea.bytes} bytes`}`);
      // Si una web falla cinco veces seguidas o pide calma, se la deja en paz.
      seguidos = linea.error ? seguidos + 1 : 0;
      if (seguidos >= 5 || [403, 429, 503].includes(linea.estado)) { avisar(`${host}: paro aquí, quedan ${cola.length - i - 1}`); return; }
    }
  }));
  return cuenta;
}

/** Lo último guardado de cada parte, y las que solo han fallado. */
export function guardado(carpeta) {
  const partes = new Map();
  for (const l of leerLineas(join(carpeta, "registro.jsonl"))) if (l.archivo || !partes.get(nombre(l))?.archivo) partes.set(nombre(l), l);
  return [...partes.values()];
}
export const leer = (carpeta, linea) => gunzipSync(readFileSync(join(carpeta, linea.archivo)));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const carpeta = process.env.CAJA_PASADO ?? join(homedir(), ".local/share/caja-negra-pasado");
  const args = process.argv.slice(2);
  const corte = args.indexOf("--otra-vez");
  const otraVez = corte < 0 ? [] : args.splice(corte).slice(1);
  const elegidas = args.filter((x) => !x.startsWith("--"));
  const partes = PARTES.filter((p) => (otraVez.length ? otraVez.includes(nombre(p)) : !elegidas.length || elegidas.includes(p.fuente)));
  if (args.includes("--lista")) for (const [f, l] of Map.groupBy(partes, (p) => p.fuente)) console.log(f.padEnd(26), String(l.length).padStart(4), l[0].parte, "…", l.at(-1).parte);
  else if (args.includes("--estado")) {
    const lineas = guardado(carpeta);
    for (const [f, l] of Map.groupBy(lineas, (p) => p.fuente)) {
      const bien = l.filter((x) => x.archivo), rotas = bien.filter((x) => sha256(leer(carpeta, x)) !== x.sha256);
      console.log(f.padEnd(26), `${bien.length} guardadas, ${(bien.reduce((s, x) => s + x.comprimido, 0) / MB).toFixed(1)} MB${rotas.length ? `, ${rotas.length} ROTAS` : ""}`);
      for (const x of l) if (!x.archivo) console.log(`   falla ${x.parte}: ${x.error}`);
    }
  } else {
    const { bien, mal } = await traer({ carpeta, partes, otraVez, avisar: console.log });
    console.log(`Hecho: ${bien} bien, ${mal} mal.`);
  }
}
