// Lee cada fuente de la caja negra como una lista de cifras con nombre, para poder comparar dos noches.
//
// Un lector recibe los bytes de una respuesta y devuelve { filas, columnas, rotulos?, partir?, foto?, ventana?, bajas? }:
//   filas     Map de clave → [celdas, periodo, marca, abierta]
//               celdas   los valores de esa fila, como texto o número; "" o null es un hueco
//               periodo  de cuándo es el dato, en un texto que se ordena bien («2026-11», «2026Q3»)
//               marca    "provisional" o "estimado" si la fuente lo dice; "definitivo" si dice que lo es
//               abierta  true si el periodo no ha acabado y es normal que la cifra se mueva
//   columnas  nombre de cada celda; o una función que lo da para una clave
//   rotulos   Map de clave → texto para leerla, si la clave no se entiende sola
//   partir    si las celdas van juntas en un texto, cómo separarlas (solo se hace con las filas que cambian)
//   foto      true si la fuente solo enseña el momento actual: no guarda historia
//   ventana   true si la fuente va soltando lo más viejo: que falte no es que lo hayan quitado
//   bajas     true si es normal que una fila deje de estar, como una gasolinera que cierra
import { strFromU8, unzipSync } from "fflate";
import { parseAnnex } from "./opendata/escasez.mjs";
import { readPdf } from "./opendata/pdf.mjs";
import { FUENTES_EMAL, tablasEmal } from "./emal.mjs";
import { FUENTES_COMERCIO, TRAMOS_COMERCIO } from "./comercio-fuentes.mjs";
import { leerComercio } from "./comercio.mjs";
import { FUENTE_CIS, leerBarometroGrabado } from "./cis.mjs";
import { FUENTE_CUENTAS_PUBLICAS, leerCuentasPublicasGrabado } from "./cuentas-publicas.mjs";
import { FUENTE_MAPA_COSECHAS, leerAvanceMapaGrabado } from "./mapa-cosechas.mjs";
import { FUENTE_IGUALDAD, leerResumenIgualdadGrabado } from "./igualdad.mjs";
import { compararEstacionesAire, compararEvaluacionAire, FUENTE_AIRE_ESTACIONES, FUENTE_AIRE_EVAL } from "./miteco-aire.mjs";
import { leerAforoNavarra } from "./dbf.mjs";
import { CATEGORIAS_CALIDAD, FUENTE_AGUAS_BANO, leerAguasBanoGrabado, nombreProvinciaDe } from "./aguas-bano.mjs";
import { leerViviendasTuristicasAndalucia } from "./andalucia-vut.mjs";
import { leerViviendasTuristicasGva } from "./gva-vut.mjs";
import { leerAcumuladoIcaa } from "./icaa.mjs";
import { leerTraspasos } from "./traspasos.mjs";
import { FUENTE_EMISIONES, FUENTE_EMISIONES_AVANCE, leerAvanceGeiGrabado, leerEmisionesGeiGrabado } from "./emisiones-gei.mjs";
import { leerXls } from "./xls.mjs";
import { pdfLines, readDaily, readProvinces } from "./opendata/trafico.mjs";

export const hueco = (v) => v === null || v === undefined || v === "" || v === ".." || v === "." || v === ":";
const dos = (n) => String(n).padStart(2, "0");
const utf8 = (b) => new TextDecoder().decode(b); // quita la marca BOM
const latin1 = (b) => new TextDecoder("windows-1252").decode(b);
const json = (b) => JSON.parse(utf8(b));
const dia = (ms) => new Date(ms).toISOString().slice(0, 10);
/** «1.495.733» o «-1,7» → número; lo demás se queda como está. */
const espanol = (t) => {
  const s = t.trim();
  return /^-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(s) ? Number(s.replace(/\./g, "").replace(",", ".")) : s;
};
const punto = (t) => (/^-?\d+(\.\d+)?$/.test(t.trim()) ? Number(t) : t.trim());
/** Filas de un CSV, con comillas dobles. */
export function csv(texto, sep) {
  if (!texto.includes('"')) return texto.split(/\r?\n/).filter(Boolean).map((l) => l.split(sep));
  const filas = [];
  let fila = [], celda = "", dentro = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (dentro) {
      if (c !== '"') celda += c;
      else if (texto[i + 1] === '"') { celda += '"'; i++; } else dentro = false;
    } else if (c === '"') dentro = true;
    else if (c === sep) { fila.push(celda); celda = ""; } else if (c === "\n" || c === "\r") {
      if (celda || fila.length) { fila.push(celda); filas.push(fila); }
      fila = []; celda = "";
    } else celda += c;
  }
  if (celda || fila.length) { fila.push(celda); filas.push(fila); }
  return filas;
}
/** Apunta una fila y no deja que dos se pisen: si la clave se repite, el lector está mal. */
function mapa() {
  const filas = new Map();
  return { filas, pon(clave, celdas, periodo = "", marca = null, abierta = false) {
    if (filas.has(clave)) throw new Error(`clave repetida: ${clave}`);
    filas.set(clave, [celdas, periodo, marca, abierta]);
  } };
}
const exige = (cuenta, que) => { if (!cuenta) throw new Error(`no se reconoce ${que}`); };

// ------------------------------------------------------------------ INE
const TIPO = { 1: "definitivo", 2: "provisional", 3: "provisional", 5: "estimado", Definitivo: "definitivo", Provisional: "provisional", Avance: "provisional", Estimado: "estimado" };
const DIA_UNO = { "1 de enero de": "-01", "1 de abril de": "-04", "1 de julio de": "-07", "1 de octubre de": "-10" };
/** El periodo del INE: del 1 al 12, meses; del 19 al 22, trimestres; del 29 en adelante, semanas. */
const periodoIne = ({ Anyo: a, FK_Periodo: p, T3_Periodo: t, Fecha: f }) =>
  t ? `${a}${DIA_UNO[t.trim()] ?? ` · ${t}`}` : p <= 12 ? `${a}-${dos(p)}` : p >= 19 && p <= 22 ? `${a}-T${p - 18}` : p >= 29 && p <= 81 ? `${a}-S${dos(p - 28)}` : `${a} · ${p} · ${f}`;
const datosIne = (m, serie, prefijo, ceroEsHueco) => {
  for (const d of serie.Data) {
    const p = periodoIne(d);
    m.pon(prefijo + p, [d.Secreto || (ceroEsHueco && d.Valor === 0) ? null : d.Valor], p, TIPO[d.FK_TipoDato ?? d.T3_TipoDato] ?? null);
  }
};
const serieIne = (ceroEsHueco = false) => (b) => {
  const m = mapa(), s = json(b);
  exige(s.Data?.length, "la serie del INE");
  datosIne(m, s, "", ceroEsHueco);
  return { filas: m.filas, columnas: ["valor"] };
};
const seriesIne = (b) => {
  const m = mapa();
  for (const s of json(b)) datosIne(m, s, `${s.Nombre.trim()} · `);
  return { filas: m.filas, columnas: ["valor"] };
};
const csvIne = (b) => {
  const m = mapa(), [, ...filas] = csv(utf8(b), ";");
  for (const f of filas) {
    const p = f.at(-2);
    m.pon(f.slice(0, -1).filter(Boolean).join(" · "), [espanol(f.at(-1))], /(\d{4})$/.test(p) && !/^\d/.test(p) ? p.slice(-4) : p);
  }
  return { filas: m.filas, columnas: ["valor"] };
};
const tablasIne = (b) => {
  const m = mapa(), rotulos = new Map();
  for (const t of json(b)) {
    const cuando = new Date(t.Ultima_Modificacion.replace(/ CES?T /, " "));
    m.pon(String(t.Id), [t.Nombre, t.Anyo_Periodo_fin ?? null, t.Ultima_Modificacion], Number.isNaN(+cuando) ? t.Ultima_Modificacion : cuando.toISOString());
    rotulos.set(String(t.Id), t.Nombre);
  }
  return { filas: m.filas, columnas: ["nombre", "último año", "última modificación"], rotulos, foto: true };
};

// ------------------------------------------------------------------ Eurostat
const ESTADO = { p: "provisional", e: "estimado" };
export const eurostat = (b) => {
  const d = json(b), m = mapa();
  const cats = d.id.map((k) => Object.entries(d.dimension[k].category.index).sort((x, y) => x[1] - y[1]).map(([c]) => c));
  const t = d.id.indexOf("time");
  for (const i of new Set([...Object.keys(d.value), ...Object.keys(d.status ?? {})])) {
    let resto = Number(i);
    const partes = [];
    for (let j = d.id.length - 1; j >= 0; j--) { partes[j] = cats[j][resto % d.size[j]]; resto = Math.floor(resto / d.size[j]); }
    const nombre = partes.filter((_, j) => j !== t && d.size[j] > 1);
    m.pon([...nombre, partes[t]].join(" · "), [d.value[i] ?? null], partes[t], ESTADO[(d.status?.[i] ?? "").match(/[pe]/)?.[0]] ?? null);
  }
  return { filas: m.filas, columnas: ["valor"] };
};

// ------------------------------------------------------------------ Mapas del Ministerio (ArcGIS)
const arcgis = (clave, columnas, fecha, { foto = true, nombre } = {}) => (b) => {
  const m = mapa(), rotulos = new Map(), { features } = json(b);
  exige(features?.length, "el mapa del Ministerio");
  for (const { attributes: a } of features) {
    const p = fecha && a[fecha] ? dia(a[fecha]) : "";
    const k = clave ? String(a[clave] ?? a.OBJECTID) : p;
    m.pon(k, Object.keys(columnas).map((c) => a[c]), p);
    if (nombre) rotulos.set(k, nombre(a));
  }
  return { filas: m.filas, columnas: Object.values(columnas), rotulos, foto };
};

// ------------------------------------------------------------------ CSV sueltos
const sepe = (b) => {
  const m = mapa(), [, cab, ...filas] = csv(latin1(b), ";");
  const limpia = cab.map((c) => c.trim().replace(/\s+/g, " "));
  exige(/^C.digo mes/.test(limpia[0]) && /^total /i.test(limpia[8]), "la cabecera del SEPE");
  for (const f of filas) m.pon(`${f[6]} ${f[7].trim()} (${f[5].trim()}) · ${f[0]}`, f.slice(8).map(espanol), f[0]);
  return { filas: m.filas, columnas: limpia.slice(8) };
};
const valorTasado = (b) => {
  const m = mapa(), [, ...filas] = csv(utf8(b), ";");
  for (const [nivel, , ccaa, , prov, ano, t, v] of filas) m.pon(`${[nivel, ccaa, prov].filter(Boolean).join(" · ")} · ${ano}-T${t}`, [punto(v ?? "") || null], `${ano}-T${t}`);
  return { filas: m.filas, columnas: ["€/m²"] };
};

/** Identifica cada dato por código territorial, periodo y categoría, aunque cambie el orden de las filas. */
const tablaMivau = ({ periodo, claves, campo, unidad }) => (bytes) => {
  const [cabecera, ...filas] = csv(utf8(bytes), ";"), m = mapa(), rotulos = new Map();
  const nombres = [...new Set(["COD_CCAA", "COD_PROV", "NOM_CCAA", "NOM_PROV", "ANIO", periodo, campo, ...claves])];
  const indices = new Map(nombres.map((nombre) => [nombre, cabecera?.indexOf(nombre) ?? -1]));
  exige(filas.length && [...indices.values()].every((i) => i >= 0), "la tabla de Vivienda");
  for (const fila of filas) {
    const de = (columna) => fila[indices.get(columna)]?.trim() ?? "";
    const regional = de("NIVEL_TERRITORIAL") === "CCAA";
    // El suelo por comunidad viene sin código provincial. Ceuta y Melilla juntas llevan solo nombre.
    const autonomia = de("COD_CCAA") || (regional ? de("NOM_CCAA") : "");
    const provincia = de("COD_PROV") || (regional ? "00" : "");
    const ano = de("ANIO");
    const n = Number(de(periodo)), mensual = periodo === "MES";
    const categorias = claves.map(de);
    const territorioValido = (regional ? Boolean(autonomia) : /^\d{2}$/.test(autonomia)) && /^\d{2}$/.test(provincia);
    const periodoValido = /^\d{4}$/.test(ano) && Number.isInteger(n) && n >= 1 && n <= (mensual ? 12 : 4);
    exige(territorioValido && periodoValido && categorias.every(Boolean), "el territorio, periodo o categoría de Vivienda");
    const fecha = `${ano}-${mensual ? dos(n) : `T${n}`}`;
    const clave = [autonomia, provincia, ...categorias, fecha].join(" · ");
    const celda = de(campo);
    const valor = hueco(celda) || /^n[.,]?s[.,]?$/i.test(celda) ? null : espanol(celda);
    exige(valor == null || typeof valor === "number", `el valor de Vivienda para ${clave}`);
    const anterior = m.filas.get(clave);
    // El CSV de suelo repite algunas filas idénticas. Si las cifras discrepan, se avisa.
    if (anterior && anterior[0][0] === valor) continue;
    m.pon(clave, [valor], fecha);
    const lugar = regional ? de("NOM_CCAA") : provincia !== "00" ? de("NOM_PROV") : "España";
    rotulos.set(clave, [lugar, ...categorias.filter((c) => !["NACIONAL", "CCAA", "PROVINCIA", "PROVINCIAL"].includes(c)), fecha].join(" · ").replaceAll("_", " "));
  }
  return { filas: m.filas, columnas: [unidad], rotulos };
};
const cnmc = (b) => {
  const m = mapa(), [cab, ...filas] = csv(utf8(b), ";");
  const corte = cab.indexOf("Unidades") + 1;
  exige(corte > 1, "la cabecera de la CNMC");
  for (const f of filas) m.pon(f.slice(1, corte).filter((x) => x && x !== "N/A" && x !== "Unidades" && x !== "España").join(" · ") + ` · ${f[0]}`, f.slice(corte).map(espanol), f[0]);
  return { filas: m.filas, columnas: cab.slice(corte) };
};
/** Un CSV de la Generalitat: qué columnas son la clave, cuáles las cifras y de cuándo es cada fila. */
const gencat = (clave, cifras, periodo) => (b) => {
  const m = mapa(), [cab, ...filas] = csv(utf8(b), ",");
  const de = Object.fromEntries(cab.map((c, i) => [c, i]));
  exige([...clave, ...Object.keys(cifras)].every((c) => c in de), "la cabecera de la Generalitat");
  for (const f of filas) {
    const p = periodo((c) => f[de[c]]);
    m.pon([...clave.map((c) => f[de[c]]), p].join(" · "), Object.keys(cifras).map((c) => punto(f[de[c]] ?? "")), p);
  }
  return { filas: m.filas, columnas: Object.values(cifras) };
};
const HORAS = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`h${dos(i + 1)}`, `${i + 1} h`]));
const TRIMESTRES = { "gener-març": "T1", "abril-juny": "T2", "juliol-setembre": "T3", "octubre-desembre": "T4", "gener-juny": "T1-T2", "gener-setembre": "T1-T3", "gener-desembre": "T1-T4" };
const MESES_CAT = { gener: "01", febrer: "02", "març": "03", abril: "04", maig: "05", juny: "06", juliol: "07", agost: "08", setembre: "09", octubre: "10", novembre: "11", desembre: "12" };
/** El último día que trae cada fichero puede estar a medias. */
const ultimoAbierto = (lector) => (b) => {
  const l = lector(b);
  let fin = "";
  for (const [, p] of l.filas.values()) if (p > fin) fin = p;
  for (const f of l.filas.values()) f[3] = f[1] === fin;
  return l;
};

// ------------------------------------------------------------------ Terremotos, gasolineras, incendios y catálogo
const terremotos = (b) => {
  const m = mapa(), rotulos = new Map(), lista = utf8(b).split("dias30")[1];
  exige(lista, "la lista de 30 días");
  // Línea a línea: algún nombre trae comillas sin escapar y el fichero entero no es un JSON válido.
  for (const l of lista.split("\n")) {
    if (!l.includes('"evid"')) continue;
    const c = (k) => (l.match(new RegExp(`"${k}":"([^"]*)"`))?.[1] ?? "").trim();
    const lugar = (l.match(/"loc":"(.*?)","tipoint"/)?.[1] ?? "").trim();
    const [, lon, lat] = l.match(/"coordinates":\[(-?[\d.]+), ?(-?[\d.]+)/) ?? [];
    m.pon(c("evid"), [punto(c("mag")), c("intensidad"), punto(c("depth")), lugar, punto(lat ?? ""), punto(lon ?? ""), c("fecha")], c("fecha"));
    rotulos.set(c("evid"), `${lugar}, ${c("fecha").slice(0, 16)}`);
  }
  exige(m.filas.size, "ningún terremoto");
  return { filas: m.filas, columnas: ["magnitud", "intensidad", "profundidad", "lugar", "latitud", "longitud", "hora"], rotulos, ventana: true };
};
const carburantes = (b) => {
  const m = mapa(), rotulos = new Map(), d = json(b);
  const [dd, mm, aa] = d.Fecha.split(" ")[0].split("/");
  const precios = Object.keys(d.ListaEESSPrecio[0]).filter((k) => k.startsWith("Precio ")).sort();
  for (const e of d.ListaEESSPrecio) {
    m.pon(e.IDEESS, [...precios.map((k) => espanol(e[k] ?? "")), e.Horario], `${aa}-${dos(mm)}-${dos(dd)}`);
    rotulos.set(e.IDEESS, `${e["Rótulo"]}, ${e["Dirección"]}, ${e.Municipio} (${e.Provincia})`);
  }
  return { filas: m.filas, columnas: [...precios.map((k) => k.replace("Precio ", "")), "Horario"], rotulos, foto: true, bajas: true };
};
const incendiosAnos = (b) => {
  const m = mapa(), d = json(b), fin = Math.max(...d.map((x) => x.year));
  for (const x of d) m.pon(String(x.year), [x.ba, x.nf], String(x.year), null, x.year === fin);
  return { filas: m.filas, columnas: ["hectáreas", "incendios"] };
};
const incendiosSemanas = (b) => {
  const m = mapa(), d = json(b);
  for (const [lista, nombre] of [["banfweekly", "en la semana"], ["banfcumulative", "desde enero"]]) {
    exige(d[lista]?.length, `la lista «${lista}»`);
    const fin = Math.max(...d[lista].filter((x) => x.area_ha != null).map((x) => x.week));
    for (const x of d[lista]) m.pon(`semana ${x.week}, ${nombre}`, [x.area_ha, x.events], `S${dos(x.week)}`, null, x.week === fin);
  }
  return { filas: m.filas, columnas: ["hectáreas", "incendios"] };
};
/** El catálogo no dice de cuándo es: vale la noche en que se grabó. */
const catalogo = (columna) => (b, { noche }) => {
  const m = mapa(), [, ...filas] = csv(utf8(b), ",");
  for (const [clave, v] of filas) m.pon(clave.replace(/^https?:\/\/datos\.gob\.es\//, ""), columna ? [punto(v)] : ["está"], noche);
  return { filas: m.filas, columnas: [columna ?? "ficha"], foto: true };
};

// ------------------------------------------------------------------ Aire de Euskadi: un CSV por estación, en un zip
const euskadi = (b) => {
  const m = mapa(), cabeceras = new Map();
  for (const [fichero, bytes] of Object.entries(unzipSync(b))) {
    const lineas = latin1(bytes).split(/\r?\n/);
    const estacion = fichero.replace(/\.csv$/i, "");
    // Los ficheros por horas llevan la hora en la segunda columna; los diarios, ya la primera medida.
    const cab = lineas[0].split(";").map((c) => c.trim()), horas = /^hour/i.test(cab[1] ?? "");
    exige(cab[0] === "Date", `la cabecera de ${estacion}`);
    cabeceras.set(estacion, cab.slice(horas ? 2 : 1));
    let fin = "";
    const suyas = [];
    for (let i = 1; i < lineas.length; i++) {
      const l = lineas[i], a = l.indexOf(";"), z = horas ? l.indexOf(";", a + 1) : a;
      if (a < 0 || z < 0) continue; // sin ninguna medida
      const cuando = `${l.slice(6, 10)}-${l.slice(3, 5)}-${l.slice(0, 2)}${horas ? ` ${l.slice(a + 1, z)}` : ""}`, resto = l.slice(z + 1);
      if (!/[^;\s]/.test(resto)) continue;
      const fila = [resto, cuando, null, false];
      suyas.push(fila);
      m.filas.set(`${estacion} · ${cuando}`, fila);
      if (cuando > fin) fin = cuando;
    }
    // La última hora (o el último día) de cada estación, a veces a medias al grabar.
    for (const f of suyas) if (f[1] === fin) f[3] = true;
  }
  exige(m.filas.size, "ninguna medida");
  return { filas: m.filas, columnas: (clave) => cabeceras.get(clave.slice(0, clave.lastIndexOf(" · "))), partir: (t) => t.split(";").map(espanol) };
};

// ------------------------------------------------------------------ Hojas de cálculo
const letras = (r) => r.match(/^[A-Z]+/)[0];
const sinXml = (t) => t.replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
/** Las hojas de un XLSX: { nombre: [[["B9", valor], …] por fila] }. Con `solo`, solo las hojas cuyo nombre encaja. */
export function xlsx(b, solo = null) {
  const zip = unzipSync(b, { filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name) });
  const lee = (n) => (zip[n] ? strFromU8(zip[n]) : "");
  const textos = [...lee("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => [...m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?: [^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => sinXml(t[1])).join("").trim());
  const rutas = Object.fromEntries([...lee("xl/_rels/workbook\.xml\.rels").matchAll(/<Relationship [^>]*>/g)].map(([r]) => [r.match(/ Id="([^"]+)"/)[1], r.match(/ Target="([^"]+)"/)[1].replace(/^\/?xl\//, "")]));
  const hojas = {};
  for (const [h] of lee("xl/workbook.xml").matchAll(/<sheet [^>]*>/g)) {
    const nombre = sinXml(h.match(/ name="([^"]+)"/)[1]);
    if (solo && !solo.test(nombre)) continue;
    const xml = lee(`xl/${rutas[h.match(/ r:id="([^"]+)"/)[1]]}`);
    hojas[nombre] = [...xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(([, fila]) =>
      [...fila.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap(([, ref, atributos, dentro = ""]) => {
        const v = dentro.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v === undefined) return [];
        return [[ref, / t="s"/.test(atributos) ? textos[+v] : / t="str"/.test(atributos) ? sinXml(v) : Number.isFinite(+v) ? +v : v]];
      }));
  }
  return hojas;
}
const emal = (municipal) => (bytes) => {
  const m = mapa(), rotulos = new Map();
  for (const { id, periodos, lugares } of tablasEmal(xlsx(bytes), municipal)) {
    for (const { codigo, nombre, contratos, renta } of lugares) {
      periodos.forEach((periodo, i) => {
        const clave = `${id} · ${codigo} · ${periodo}`;
        m.pon(clave, [contratos[i], renta[i]], periodo, "provisional");
        rotulos.set(clave, nombre);
      });
    }
  }
  return { filas: m.filas, rotulos, columnas: ["contratos", "alquiler (€/mes)"] };
};

/** Cada número de cada hoja, con el rótulo de su fila y de su columna. */
const anuario = (b) => {
  const m = mapa(), rotulos = new Map();
  for (const [hoja, filas] of Object.entries(xlsx(b))) {
    const cabecera = {};
    for (const fila of filas) {
      // La primera celda da nombre a la fila; los textos que caen encima de un número, a la columna.
      const rotulo = fila[0]?.[1] ?? "";
      for (const [ref, v] of fila) {
        if (typeof v === "string") { cabecera[letras(ref)] = v; continue; }
        const clave = `${hoja}!${ref}`;
        m.pon(clave, [v], "");
        rotulos.set(clave, [hoja, rotulo, cabecera[letras(ref)]].filter((x) => x !== undefined && x !== "").join(" · "));
      }
    }
  }
  return { filas: m.filas, columnas: ["valor"], rotulos };
};
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const presasGranCanaria = (b) => {
  const m = mapa();
  for (const [ano, filas] of Object.entries(xlsx(b))) {
    const mes = {};
    let presa = "";
    for (const fila of filas) {
      for (const [ref, v] of fila) if (typeof v === "string" && MESES.includes(v.trim().toLowerCase())) mes[letras(ref)] = MESES.indexOf(v.trim().toLowerCase()) + 1;
      const de = Object.fromEntries(fila.map(([ref, v]) => [letras(ref), v]));
      if (typeof de.B === "string") presa = de.B.trim();
      // Las otras dos filas de cada presa salen de estas.
      const que = /^altura/i.test(de.C ?? "") ? "altura" : /^volumen/i.test(de.C ?? "") ? "volumen" : null;
      if (!que || !presa) continue;
      for (const [l, n] of Object.entries(mes)) if (de[l] !== undefined) m.pon(`${presa} · ${que} · ${ano}-${dos(n)}`, [typeof de[l] === "string" ? punto(de[l]) : de[l]], `${ano}-${dos(n)}`);
    }
  }
  exige(m.filas.size > 50, "la hoja de las presas");
  return { filas: m.filas, columnas: ["valor"] };
};
const MESES_BALEARES = [["gen", "ene"], ["feb"], ["mar"], ["ab"], ["mai", "may"], ["jun"], ["jul"], ["ag"], ["set", "sep"], ["oct"], ["nov"], ["des", "dic"]];
const baleares = (b) => {
  const xml = strFromU8(unzipSync(b, { filter: (f) => f.name === "content.xml" })["content.xml"]), m = mapa();
  let meses = null;
  for (const [fila] of xml.matchAll(/<table:table-row[\s\S]*?<\/table:table-row>/g)) {
    const celdas = [];
    for (const [celda, etiqueta] of fila.matchAll(/(<table:(?:covered-)?table-cell(?:\s[^>]*?)?)(?:\/>|>[\s\S]*?<\/table:(?:covered-)?table-cell>)/g)) {
      const valor = etiqueta.match(/office:value="([^"]+)"/)?.[1], texto = sinXml(celda).trim();
      const veces = Math.min(Number(etiqueta.match(/number-columns-repeated="(\d+)"/)?.[1] ?? 1), 40 - celdas.length);
      for (let i = 0; i < veces; i++) celdas.push({ texto, valor });
    }
    const suyos = celdas.map(({ texto }) => {
      const [, t, a] = texto.match(/^([a-zç]+)\.?-(\d\d)$/i) ?? [];
      const n = t ? MESES_BALEARES.findIndex((x) => x.some((y) => t.toLowerCase().startsWith(y))) : -1;
      return n < 0 ? null : `20${a}-${dos(n + 1)}`;
    });
    if (suyos.filter(Boolean).length >= 12) { meses = suyos; continue; }
    if (!meses || !celdas[0]?.texto) continue;
    celdas.forEach(({ valor }, i) => { if (meses[i] && valor !== undefined) m.pon(`${celdas[0].texto} · ${meses[i]}`, [Math.round(+valor * 1000) / 10], meses[i]); });
  }
  exige(m.filas.size > 100, "la tabla de Baleares");
  return { filas: m.filas, columnas: ["% de reserva"], ventana: true };
};

// ------------------------------------------------------------------ PDF
const escasez = async (b) => {
  const m = mapa(), rotulos = new Map(), { months, districts } = parseAnnex(await readPdf(new Uint8Array(b)));
  for (const d of districts) for (const u of d.units) months.forEach((mes, i) => {
    m.pon(`${u.code} · ${mes}`, [u.history[i], u.scenarios[i]], mes);
    rotulos.set(`${u.code} · ${mes}`, `${u.name} (${d.name}) · ${mes}`);
  });
  exige(m.filas.size > 1000, "la tabla de escasez");
  return { filas: m.filas, columnas: ["índice", "nivel"], rotulos, ventana: true };
};
const MEDIDAS = [["deaths", "fallecidos"], ["fatalCrashes", "siniestros mortales"], ["hospitalized", "heridos hospitalizados"]];
const trafico = async (b) => {
  const m = mapa(), d = readDaily(await readPdf(new Uint8Array(b))), mesActual = +d.until.slice(5, 7);
  for (const [cual, ano] of [["previous", d.year - 1], ["current", d.year]])
    for (let i = 0; i < 12; i++) m.pon(`${ano}-${dos(i + 1)}`, MEDIDAS.map(([k]) => d[cual][k][i]), `${ano}-${dos(i + 1)}`, "provisional", i + 1 === mesActual);
  return { filas: m.filas, columnas: MEDIDAS.map((x) => x[1]), ventana: true };
};
const traficoProvincias = async (b) => {
  const m = mapa(), d = readProvinces(await readPdf(new Uint8Array(b)));
  const ano = +d.until.slice(0, 4);
  for (const [prov, x] of [...Object.entries(d.provinces), ["total", d.total]]) for (const [i, a] of [ano - 1, ano].entries())
    m.pon(`provincia ${prov} · ${a}`, MEDIDAS.map(([k]) => x[k]?.[i]), d.until, "provisional");
  return { filas: m.filas, columnas: MEDIDAS.map((x) => x[1]), foto: true };
};
/** Un informe que no debería volver a tocarse: basta con saber qué renglón ha cambiado. */
const renglones = async (b) => {
  const m = mapa();
  pdfLines(await readPdf(new Uint8Array(b))).forEach((lineas, p) => lineas.forEach((l, i) => m.pon(`página ${p + 1}, renglón ${i + 1}`, [l.join(" ").replace(/\s+/g, " ")], "")));
  exige(m.filas.size > 50, "el texto del informe");
  return { filas: m.filas, columnas: ["texto"] };
};

// ------------------------------------------------------------------ Los demás
const ceutaMelilla = (b) => {
  const m = mapa(), html = latin1(b);
  const [, d, me, a, h, mi] = sinXml(html).match(/Actualizados:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d\d)/) ?? [];
  exige(d, "la hora de la lectura");
  const columnas = ["Volumen", "%", "Nivel"];
  for (const [tabla] of html.matchAll(/<table[^>]*id="ContentPlaceHolder1_[^"]*_tabla"[\s\S]*?<\/table>/g)) {
    const nombre = sinXml(tabla.match(/<caption[^>]*>([\s\S]*?)<\/caption>/)?.[1] ?? "").trim();
    const v = Object.fromEntries([...tabla.matchAll(/<tr[\s\S]*?<\/tr>/g)].map(([f]) => [...f.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => sinXml(c[1]).replace(/\s+/g, " ").trim())).filter((c) => c.length > 1).map((c) => [c[0], c.at(-1)]));
    if ("Volumen" in v) m.pon(nombre.replace(/^\S+\s+/, ""), columnas.map((c) => espanol((v[c] ?? "").split(" ")[0])), `${a}-${dos(me)}-${dos(d)} ${dos(h)}:${mi}`);
  }
  exige(m.filas.size === 3, "los tres embalses");
  return { filas: m.filas, columnas, foto: true };
};
/** Una tabla PC-Axis (Seguridad Social y SIIU). Reconoce meses (YYYYMM), cursos (YYYY-YYYY) y notas de avance/provisional. */
const pcAxis = (b) => {
  const texto = latin1(b), corte = texto.search(/^DATA=/m), claves = {}, m = mapa();
  exige(corte > 0, "la tabla PC-Axis");
  for (const [, k, v, lista] of texto.slice(0, corte).matchAll(/^([A-Z][A-Z0-9-]*)(?:\("([^"]*)"\))?=((?:"[^"]*"|[^;"])*);/gm)) {
    const valores = [...lista.matchAll(/"([^"]*)"/g)].map((x) => x[1]);
    if (v === undefined) claves[k] = valores; else (claves[k] ??= {})[v] = valores;
  }
  const provisionales = new Set([...(claves.NOTE ?? []).join("").matchAll(/~'Periodo,([^~']+)'~Datos provisionales/gi)].map((x) => x[1]));
  const ejes = [...(claves.STUB ?? []), ...(claves.HEADING ?? [])].map((v) => claves.VALUES[v]);
  const datos = texto.slice(corte + 5).split(";")[0].split(/\s+/).filter(Boolean);
  if (datos.length !== ejes.reduce((n, e) => n * e.length, 1)) throw new Error("la tabla PC-Axis no trae tantos datos como dice");
  datos.forEach((v, i) => {
    let resto = i;
    const partes = [];
    for (let j = ejes.length - 1; j >= 0; j--) { partes[j] = ejes[j][resto % ejes[j].length]; resto = Math.floor(resto / ejes[j].length); }
    const p = partes.find((x) => /^(?:\d{6}|\d{4}-\d{4})$/.test(x.trim()))?.trim() ?? "";
    m.pon(partes.join(" · "), [punto(v.replace(/"/g, ""))], p, provisionales.has(p) ? "provisional" : null);
  });
  return { filas: m.filas, columnas: ["valor"] };
};

// ------------------------------------------------------------------ Sanidad
const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const TILDES = { nbsp: " ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü", ccedil: "ç", ordm: "º", ordf: "ª" };
const sinTildes = (t) => t.replace(/&([a-z]+);/gi, (todo, n) => { const l = TILDES[n.toLowerCase()]; return !l ? todo : /^[A-Z]/.test(n) ? l.toUpperCase() : l; });
/** Las tablas de una página, como filas de textos. */
export const tablasHtml = (html) => [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map(([t]) =>
  [...t.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map(([f]) => [...f.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => sinXml(sinTildes(c[1])).replace(/\s+/g, " ").trim())));
/** Envases, gasto y gasto por envase: el mes y el mismo mes del año anterior. */
const recetas = (b) => {
  const m = mapa(), html = utf8(b), tablas = tablasHtml(html);
  // El mes solo lo dice el rótulo del acumulado de doce meses: «DIC 25-NOV 26».
  const [, mes, ano] = tablas[0]?.[2]?.map((c) => /-\s*([A-Z]{3})\w*\s*(\d\d)$/i.exec(c)).find(Boolean) ?? [];
  const n = MES.findIndex((x) => x.startsWith(mes?.toLowerCase())) + 1;
  exige(n && tablas.length === 3, "la página de recetas");
  tablas.forEach(([, , cabecera, ...filas], i) => {
    if (cabecera[0] !== `20${ano}`) throw new Error("la tabla de recetas no es del año que dice");
    for (const [comunidad, ...v] of filas) if (v.length > 5) for (const [k, a] of [[0, 2000 + +ano], [1, 1999 + +ano]])
      m.pon(`${["envases", "gasto", "gasto por envase"][i]} · ${comunidad} · ${a}-${dos(n)}`, [espanol(v[k])], `${a}-${dos(n)}`);
  });
  exige(m.filas.size > 100, "las comunidades");
  return { filas: m.filas, columnas: ["valor"], ventana: true };
};
/** Cada cifra, con su tabla, su fila y su columna. Unas tablas llevan los años en las filas y otras en las columnas. */
const abortos = (b) => {
  const m = mapa(), tablas = tablasHtml(utf8(b));
  exige(tablas.length >= 5 && /I\.V\.E/.test(tablas[0][0].join()), "las tablas de abortos");
  tablas.forEach((filas, i) => {
    let cabecera = [], grupo = "";
    for (const f of filas) {
      const [nombre, ...datos] = f;
      if (!datos.some((x) => /^\d[\d.]*(,\d+)?$/.test(x))) { if (datos.some(Boolean)) cabecera = f; else grupo = nombre ?? ""; continue; }
      const columnas = cabecera.slice(-datos.length);
      datos.forEach((x, j) => {
        // «Total (%)» sale dos veces en la de centros públicos y privados.
        const columna = `${columnas[j]}${columnas.indexOf(columnas[j]) < j ? " (2)" : ""}`;
        if (x) m.pon([`tabla ${i + 1}`, grupo, nombre, columna].filter(Boolean).join(" · "), [espanol(x)], /\b(?:19|20)\d\d\b/.exec(`${nombre} ${columna}`)?.[0] ?? "");
      });
    }
  });
  return { filas: m.filas, columnas: ["valor"], ventana: true };
};
/** Un hospital por fila: camas, clase y de quién depende. */
const hospitales = (b) => {
  const m = mapa(), rotulos = new Map(), [cabecera, ...filas] = xlsx(b)["DIRECTORIO DE HOSPITALES"] ?? [[]];
  const letra = (nombre) => letras(cabecera.find(([, v]) => v === nombre)?.[0] ?? "");
  const cols = ["CAMAS", "Clase de Centro", "Dependencia Funcional"].map(letra), [ccn, cnh, nombre, municipio] = ["CCN", "CODCNH", "Nombre Centro", "Municipio"].map(letra);
  exige(cols.every(Boolean) && cnh && filas.length > 500, "el directorio de hospitales");
  for (const f of filas) {
    const v = Object.fromEntries(f.map(([ref, x]) => [letras(ref), x])), clave = `${v[cnh]} · ${v[ccn] ?? ""}`;
    if (!v[cnh]) continue;
    m.pon(clave, cols.map((c, i) => (i ? v[c] ?? null : v[c] == null ? null : +v[c])));
    rotulos.set(clave, `${v[nombre]} (${v[municipio]})`);
  }
  return { filas: m.filas, columnas: ["camas", "clase", "dependencia"], rotulos, bajas: true };
};
/** Las hojas de una serie por años; las demás repiten lo mismo de otra manera. */
const gastoSanitario = (b) => {
  const m = mapa(), hojas = leerXls(b);
  for (const [hoja, filas] of Object.entries(hojas)) {
    if (!/^Tabla (1\.[357]|3\.[1-5]\.\d+)$/.test(hoja)) continue;
    let anos = [], grupo = "";
    const veces = new Map();
    for (const f of filas) {
      const conAno = f.map((v) => /^(20\d\d)[a-z]?(\(\*\))?$/.exec(String(v ?? "").trim()));
      if (conAno.filter(Boolean).length > 10) { anos = conAno.map((a, i) => (a && conAno.findIndex((x) => x?.[1] === a[1]) === i ? a : null)); continue; }
      const nombre = f.find((v) => typeof v === "string")?.replace(/\s+/g, " ").trim(), datos = f.some((v) => typeof v === "number");
      if (!datos) { if (nombre) grupo = nombre; continue; }
      if (!nombre || !anos.length) continue; // los porcentajes salen de las cifras de arriba
      const clave = `${hoja} · ${grupo} · ${nombre}`, n = (veces.get(clave) ?? 0) + 1;
      veces.set(clave, n);
      anos.forEach((a, i) => { if (a && typeof f[i] === "number") m.pon(`${clave}${n > 1 ? ` (${n})` : ""} · ${a[1]}`, [Math.round(f[i] * 100) / 100], a[1], a[2] ? "provisional" : null); });
    }
  }
  exige(m.filas.size > 10_000, "las tablas del gasto sanitario");
  return { filas: m.filas, columnas: ["miles de euros"] };
};

/** Precios semanales de alimentos frescos (MAPA): origen, Mercasa y, hasta 2018, destino. */
const mapaAlimentos = (b) => {
  const m = mapa();
  for (const [hoja, filas] of Object.entries(xlsx(b))) {
    if (!/^\d{4}$/.test(hoja)) continue;
    let bloque = "", semanas = {};
    for (const fila of filas) {
      const de = Object.fromEntries(fila.map(([ref, v]) => [letras(ref), v]));
      const c = typeof de.C === "string" ? de.C.replace(/\s+/g, " ").trim() : "";
      const u = c.toUpperCase();
      if (u.includes("PRECIOS") && u.includes("ORIGEN")) { bloque = "origen"; continue; }
      if (u.includes("PRECIOS") && u.includes("MERCASA")) { bloque = "mercasa"; continue; }
      if (u.includes("PRECIOS") && u.includes("DESTINO")) { bloque = "destino"; continue; }
      if (u === "PRODUCTOS") {
        semanas = {};
        for (const [ref, v] of fila) {
          const s = typeof v === "string" ? /^S\s*(\d+)$/i.exec(v.trim()) : null;
          if (s) semanas[letras(ref)] = dos(Number(s[1]));
        }
        continue;
      }
      const unidad = typeof de.D === "string" ? de.D.trim() : "";
      if (!bloque || !c || !unidad || !/^(kg|docena|unidad|l|litro)$/i.test(unidad)) continue;
      const producto = c.replace(/\s*\(\d+\)\s*|\s*\*+\s*/g, "").trim();
      for (const [col, sem] of Object.entries(semanas)) {
        const valor = de[col];
        if (typeof valor !== "number" || !Number.isFinite(valor)) continue;
        const p = `${hoja}-S${sem}`, clave = `${bloque} · ${producto} · ${p}`;
        if (!m.filas.has(clave)) m.pon(clave, [Math.round(valor * 10000) / 10000], p);
      }
    }
  }
  exige(m.filas.size > 0, "la hoja de precios semanales de alimentos");
  return { filas: m.filas, columnas: ["€"] };
};

/** Inscripciones del Registro Civil (Ministerio de Justicia): sumadas por día, comunidad y categorías. */
const registroCivil = ({ claves, campo, unidad }) => (bytes) => {
  const [cabecera, ...filas] = csv(utf8(bytes), ";"), m = mapa();
  const nombres = ["Fecha", "CCAA", ...claves, campo];
  const idx = new Map(nombres.map((n) => [n, cabecera?.findIndex((c) => c.trim() === n) ?? -1]));
  exige(filas.length && [...idx.values()].every((i) => i >= 0), "la tabla del Registro Civil");
  const sumas = new Map();
  let ultimo = "";
  for (const fila of filas) {
    const de = (c) => fila[idx.get(c)]?.trim() ?? "";
    const fecha = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(de("Fecha"));
    const ccaa = de("CCAA"), valor = espanol(de(campo));
    if (!fecha || !ccaa || typeof valor !== "number") continue;
    const dia = `${fecha[3]}-${dos(fecha[2])}-${dos(fecha[1])}`;
    if (dia > ultimo) ultimo = dia;
    const clave = [ccaa, ...claves.map((c) => de(c) || "sin dato"), dia].join(" · ");
    const anterior = sumas.get(clave);
    if (anterior) anterior[0] += valor;
    else sumas.set(clave, [valor, dia]);
  }
  exige(sumas.size > 0, "las inscripciones del Registro Civil");
  for (const [clave, [total, dia]] of sumas) m.pon(clave, [total], dia, null, dia === ultimo);
  return { filas: m.filas, columnas: [unidad] };
};

// ------------------------------------------------------------------ Imserso: Dependencia (SAAD)
const COLS_SAAD = [
  "solicitudes", "resoluciones de grado", "con derecho", "con PIA", "con prestación efectiva",
  "pendientes de valoración", "pendientes de valoración ≥ 6 meses",
  "pendientes de PIA", "pendientes de PIA ≥ 6 meses",
  "con PIA sin prestación efectiva", "con PIA sin prestación efectiva ≥ 6 meses",
  "prestaciones", "espera media (días)",
];
const EVO_SAAD = [
  [/^solicitudes$/i, "Solicitudes"],
  [/^resoluciones de grado$/i, "Resoluciones de grado"],
  [/^sin grado$/i, "Sin grado"],
  [/^personas.*con derecho/i, "Con derecho a prestación"],
  [/^(?:resoluciones de pia|personas.*con prestaci[oó]n)$/i, "Con resolución de PIA"],
  [/^(?:lista de espera|pers\..*sin resol\. de pia)$/i, "Pendientes de PIA"],
  [/^prestaciones$/i, "Prestaciones"],
];
const fechaExcelSaad = (v) => {
  if (typeof v === "number" && v > 39_000 && v < 60_000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000).toISOString().slice(0, 7);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v ?? "").trim());
  return m ? `${m[3]}-${dos(m[2])}` : null;
};
const enteroO = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
/** Informe mensual del SAAD (.xlsx): foto territorial por fases y serie histórica de cierres anuales (EVO). */
const dependencia = (b) => {
  const hojas = xlsx(b), m = mapa();
  const hoja = (nombre) => { exige(hojas[nombre]?.length, `la hoja ${nombre} del SAAD`); return hojas[nombre]; };
  const [dict, ben, pResol, pPrest, efect, espera, evo] = ["31dictsaad", "41benpresaad", "10pendResol", "10pendPrest", "12BenefEfect", "9TiempoEspera", "EVO"].map(hoja);
  const textoFecha = [hojas["21solsaad"], dict, hojas.indsaad].filter(Boolean).flat().flat().map(([, v]) => String(v ?? "")).find((t) => /situaci[oó]n a \d+ de [a-záéíóúñ]+ de \d{4}/i.test(t));
  const mf = /situaci[oó]n a \d+ de ([a-záéíóúñ]+) de (\d{4})/i.exec(textoFecha ?? "");
  const nMes = mf ? MES.indexOf(mf[1].toLowerCase()) + 1 : 0;
  exige(nMes, "la fecha del informe del SAAD");
  const periodo = `${mf[2]}-${dos(nMes)}`;

  /** Mapa territorio normalizado → { nombre, col → valor } de una hoja territorial del SAAD. */
  const tabla = (filas, colDato) => {
    const out = new Map();
    for (const fila of filas) {
      const de = Object.fromEntries(fila.map(([ref, v]) => [letras(ref), v]));
      const nombre = typeof de.B === "string" ? de.B.replace(/\s+/g, " ").trim() : "";
      if (!nombre || typeof de[colDato] !== "number") continue;
      if (/^(?:á|a)mbito territorial$/i.test(nombre)) continue;
      const clave = /^total(?:\s+nacional)?$/i.test(nombre) ? "Total Nacional" : nombre;
      out.set(clave, de);
    }
    exige(out.size >= 19 && out.has("Total Nacional"), "las comunidades del SAAD");
    return out;
  };
  const [tDict, tBen, tResol, tPrest, tEfect, tEspera] = [
    tabla(dict, "D"), tabla(ben, "D"), tabla(pResol, "C"), tabla(pPrest, "C"), tabla(efect, "D"), tabla(espera, "D"),
  ];
  for (const [lugar, d] of tDict) {
    const bn = tBen.get(lugar), r = tResol.get(lugar), p = tPrest.get(lugar), e = tEfect.get(lugar), t = tEspera.get(lugar);
    exige(bn && r && p && e, `los datos de ${lugar} en el SAAD`);
    m.pon(lugar, [
      enteroO(d.D), enteroO(d.H), enteroO(d.T), enteroO(bn.D), enteroO(e.F),
      enteroO(r.C), enteroO(r.H), enteroO(p.C), enteroO(p.H),
      enteroO(e.I), enteroO(e.P), enteroO(bn.V), enteroO(t?.K),
    ], periodo);
  }

  // Serie histórica de cierres anuales en EVO (bloque «Total Nacional», columnas C..L, excluyendo el mes en curso).
  const cabEvo = evo.find((fila) => fila.filter(([ref, v]) => /^[C-L]\d+$/.test(ref) && fechaExcelSaad(v)).length >= 4);
  if (cabEvo) {
    const colsAno = cabEvo
      .filter(([ref]) => /^[C-L]\d+$/.test(ref))
      .map(([ref, v]) => [letras(ref), fechaExcelSaad(v)])
      .filter(([, f]) => f && f.endsWith("-12") && f < periodo);
    for (const fila of evo) {
      const de = Object.fromEntries(fila.map(([ref, v]) => [letras(ref), v]));
      const nombre = typeof de.B === "string" ? de.B.replace(/\s+/g, " ").trim() : "";
      const canon = EVO_SAAD.find(([re]) => re.test(nombre))?.[1];
      if (!canon) continue;
      for (const [col, f] of colsAno) {
        const val = enteroO(de[col]);
        if (val != null && !m.filas.has(`evolución · ${canon} · ${f}`)) m.pon(`evolución · ${canon} · ${f}`, [val], f);
      }
    }
  }
  return { filas: m.filas, columnas: (clave) => (clave.startsWith("evolución · ") ? ["valor"] : COLS_SAAD), foto: true, ventana: true };
};

// ------------------------------------------------------------------ Seguridad Social: pensiones (OD-113)
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const CLASES_PENSION = ["Incapacidad permanente", "Jubilación", "Viudedad", "Orfandad", "Favor de familiares", "Total"];
const red = (v, d = 2) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
const aFila = (fila) => Object.fromEntries(fila.map(([ref, v]) => [letras(ref), v]));
/** «1 DE DICIEMBRE DE 2026» → «2026-12». */
const mesEnTexto = (filas) => {
  for (const f of filas.slice(0, 6)) for (const [, v] of f) {
    const m = /1\s+de\s+([a-záéíóúñ]+)\s+de\s+(\d{4})/i.exec(String(v ?? ""));
    const n = m ? MESES.indexOf(m[1].toLowerCase()) + 1 : 0;
    if (n) return `${m[2]}-${dos(n)}`;
  }
  return null;
};
const pensionesProvincias = (b) => {
  const m = mapa(), hojas = xlsx(b), p1 = hojas["Página 1"], p2 = hojas["Página 2"];
  exige(p1 && p2, "el avance provincial de pensiones");
  const periodo = mesEnTexto(p1);
  exige(periodo, "el mes del avance provincial de pensiones");
  const bloques = [
    [p1, [[CLASES_PENSION[0], "B", "C", "D"], [CLASES_PENSION[1], "E", "F", "G"], [CLASES_PENSION[2], "H", "I", "J"]]],
    [p2, [[CLASES_PENSION[3], "B", "C", "D"], [CLASES_PENSION[4], "E", "F", "G"], [CLASES_PENSION[5], "H", "I", "J"]]],
  ];
  for (const [hoja, grupos] of bloques) for (const f of hoja.slice(5)) {
    const c = aFila(f), nombre = typeof c.A === "string" ? c.A.trim() : "";
    if (!nombre || nombre.startsWith("(") || typeof c.B !== "number") continue;
    const lugar = nombre === "TOTAL" ? "España" : nombre;
    for (const [clase, cn, cm, ci] of grupos) m.pon(`${lugar} · ${clase}`, [red(c[cn], 0), red(c[cm], 2), red(c[ci], 2)], periodo);
  }
  exige(m.filas.size >= 300, "las provincias del avance de pensiones");
  return { filas: m.filas, columnas: ["pensiones", "pensión media (€/mes)", "nómina (€)"], foto: true };
};
const pensionesMensual = (b) => {
  const m = mapa(), hojas = xlsx(b), [hN, hM, hI] = ["Nº Pens. Clases", "P. Media €", "Importe €"].map((n) => hojas[n]);
  exige(hN && hM && hI, "el avance mensual de pensiones");
  const leeBloque = (hoja) => {
    const porMes = new Map();
    let ano = null;
    for (const f of hoja.slice(4)) {
      if (f.some(([, v]) => typeof v === "string" && /variaci[oó]n/i.test(v))) break;
      const c = aFila(f);
      if (typeof c.A === "number" && c.A >= 2000 && c.A <= 2100) ano = c.A;
      const mes = typeof c.B === "string" ? MESES_CORTOS.indexOf(c.B.trim().toLowerCase().slice(0, 3)) + 1 : 0;
      if (!ano || !mes || typeof c.H !== "number") continue;
      porMes.set(`${ano}-${dos(mes)}`, ["C", "D", "E", "F", "G", "H"].map((k) => c[k]));
    }
    return porMes;
  };
  const [nums, medias, importes] = [hN, hM, hI].map(leeBloque);
  for (const [periodo, ns] of nums) {
    const ms = medias.get(periodo) ?? [], is = importes.get(periodo) ?? [];
    CLASES_PENSION.forEach((clase, i) => m.pon(`${clase} · ${periodo}`, [red(ns[i], 0), red(ms[i], 2), red(is[i], 2)], periodo));
  }
  exige(m.filas.size >= 60, "los meses del avance de pensiones");
  return { filas: m.filas, columnas: ["pensiones", "pensión media (€/mes)", "nómina (miles €)"], ventana: true };
};
const pensionistas = (b) => {
  const m = mapa(), hoja = xlsx(b)["Principales datos"];
  exige(hoja, "la tabla de pensionistas");
  const periodo = mesEnTexto(hoja);
  exige(periodo, "el mes de la tabla de pensionistas");
  for (const f of hoja.slice(3)) {
    const c = aFila(f), nombre = typeof c.A === "string" ? c.A.trim() : "";
    if (!nombre || nombre.startsWith("(") || typeof c.B !== "number") continue;
    m.pon(nombre === "TOTAL" ? "España" : nombre, [red(c.B, 0), red(c.C, 2), red(c.D, 2), red(c.E, 2)], periodo);
  }
  exige(m.filas.size >= 50, "las provincias de pensionistas");
  return { filas: m.filas, columnas: ["pensionistas", "importe medio (€/mes)", "pensiones por pensionista", "edad media (años)"], foto: true };
};

const colIndice = (l) => [...l].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const llano = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
/** Serie mensual de ingresos tributarios de la AEAT (hoja «Ingresos tributarios», en miles de euros). */
const aeatRecaudacion = (b) => {
  const m = mapa(), filas = xlsx(b, /^Ingresos tributarios$/i)["Ingresos tributarios"];
  exige(filas?.length > 10, "la hoja de ingresos tributarios");
  const porFila = new Map();
  for (const f of filas) {
    const n = Number(f[0]?.[0].match(/\d+$/)?.[0]);
    if (n) porFila.set(n, f.map(([ref, v]) => [letras(ref), v]));
  }
  // Cabecera en filas 2..6: bloques en la fila 2 (Total, IRPF, Sociedades, IRNR, IVA, IIEE, Resto) y conceptos debajo.
  const bloques = (porFila.get(2) ?? []).filter(([, v]) => typeof v === "string" && llano(v) !== "periodo")
    .map(([col, v]) => ({ col, idx: colIndice(col), nombre: llano(v) }))
    .sort((a, b) => a.idx - b.idx);
  const rango = (pista) => {
    const i = bloques.findIndex((x) => pista.test(x.nombre));
    exige(i >= 0, `el bloque ${pista} de la AEAT`);
    return [bloques[i].idx, bloques[i + 1]?.idx ?? Infinity];
  };
  const buscaEn = (filaNum, [desde, hasta], pista) =>
    (porFila.get(filaNum) ?? []).find(([c, v]) => colIndice(c) >= desde && colIndice(c) < hasta && typeof v === "string" && pista.test(llano(v)))?.[0];
  const rTotal = rango(/^ingresos tributarios$/);
  const rIrpf = rango(/renta de las personas fisicas/);
  const rIs = rango(/sociedades/);
  const rIrnr = rango(/no residentes/);
  const rIva = rango(/valor anadido/);
  const rIiee = rango(/impuestos especiales/);
  const rResto = rango(/^resto de ingresos tributarios$/);
  const cols = [
    ["Ingresos tributarios netos (miles de €)", buscaEn(3, rTotal, /^ingresos netos$/)],
    ["Ingresos brutos (miles de €)", buscaEn(3, rTotal, /^ingresos brutos$/)],
    ["Devoluciones (miles de €)", buscaEn(3, rTotal, /^devoluciones$/)],
    ["Estado (miles de €)", buscaEn(5, rTotal, /^estado$/)],
    ["Administraciones territoriales (miles de €)", buscaEn(5, rTotal, /^aa\.?tt\.?$/)],
    ["IRPF (miles de €)", buscaEn(3, rIrpf, /^ingresos netos$/)],
    ["Impuesto sobre Sociedades (miles de €)", buscaEn(3, rIs, /^ingresos netos$/)],
    ["IVA (miles de €)", buscaEn(3, rIva, /^ingresos netos$/)],
    ["Impuestos Especiales (miles de €)", buscaEn(3, rIiee, /^ingresos netos$/)],
    ["IRNR (miles de €)", buscaEn(3, rIrnr, /^ingresos netos$/)],
    ["Resto de ingresos tributarios (miles de €)", buscaEn(3, rResto, /^ingresos netos$/)],
  ];
  exige(cols.every(([, c]) => c), "las columnas de recaudación tributaria");
  const totalCol = cols[0][1];
  for (const [, celdas] of [...porFila].sort((a, b) => a[0] - b[0])) {
    const d = Object.fromEntries(celdas);
    const ano = Number(String(d.A ?? "").trim()), mes = Number(String(d.B ?? "").trim());
    if (!Number.isInteger(ano) || ano < 1990 || ano > 2100) continue;
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) continue;
    if (typeof d[totalCol] !== "number" || !Number.isFinite(d[totalCol])) continue;
    const periodo = `${ano}-${dos(mes)}`;
    m.pon(periodo, cols.map(([, c]) => (typeof d[c] === "number" && Number.isFinite(d[c]) ? Math.round(d[c] * 100) / 100 : null)), periodo);
  }
  exige(m.filas.size >= 12, "la serie de recaudación tributaria");
  return { filas: m.filas, columnas: cols.map(([n]) => n) };
};

// ------------------------------------------------------------------ ISTAC: alojamiento turístico de Canarias
const MEDIDAS_ISTAC = new Map([
  ["TASA_OCUPACION_PLAZA", "Tasa de ocupación por plaza disponible"],
  ["TASA_OCUPACION_HABITACION", "Tasa de ocupación por habitación o apartamento"],
  ["REVPAR", "Ingresos por habitación disponible"],
  ["ADR", "Tarifa media diaria"],
  ["INGRESOS_TOTALES", "Ingresos totales"],
  ["PLAZAS", "Plazas ofertadas"],
  ["HABITACIONES", "Habitaciones o apartamentos"],
  ["ESTABLECIMIENTOS", "Establecimientos abiertos"],
  ["EMPLEOS", "Empleos"],
  ["EMPLEOS_PLAZA", "Empleos por cada 100 plazas alojativas"],
  ["EMPLEOS_PERNOCTACIONES", "Empleos por cada 1.000 pernoctaciones"],
  ["EMPLEOS_INGRESOS", "Empleos por cada 10.000 euros de ingresos"],
  ["EMPLEOS_ENTRADOS", "Empleos por cada 100 viajeros entrados"],
]);
/** El cuadro del ISTAC llega con el mes delante («11/2026»): lo ponemos como en el resto de la web («2026-11»). */
const periodoIstac = (p) => {
  const m = /^(\d\d)\/(\d{4})$/.exec(p);
  return m ? `${m[2]}-${m[1]}` : /^\d{4}$/.test(p) ? p : null;
};
/** Cada cifra del cuadro de alojamientos de Canarias (C00065A_000038), por territorio, indicador y periodo. */
const istacAlojamiento = (b) => {
  const m = mapa(), rotulos = new Map(), [cabecera, ...filas] = csv(utf8(b), ",");
  const nombres = ["MEDIDAS_CODE", "TIME_PERIOD#es", "TERRITORIO#es", "TERRITORIO_CODE", "OBS_VALUE"].map((n) => cabecera?.indexOf(n));
  exige(nombres.every((i) => i >= 0), "la cabecera del cuadro del ISTAC");
  const [medida, periodo, nombre, codigo, valor] = nombres;
  const islas = new Set();
  for (const f of filas) {
    const p = periodoIstac(f[periodo]);
    if (!p || !MEDIDAS_ISTAC.has(f[medida])) throw new Error(`periodo o indicador inesperado: ${f[periodo]}, ${f[medida]}`);
    const clave = `${f[codigo]} · ${f[medida]} · ${p}`;
    m.pon(clave, [hueco(f[valor]) ? null : punto(f[valor])], p);
    rotulos.set(clave, `${f[nombre]} · ${MEDIDAS_ISTAC.get(f[medida])}`);
    if (f[codigo].length > 4) islas.add(f[codigo].slice(0, 5));
  }
  exige(m.filas.size >= 10 && islas.size === 7, "el cuadro de alojamientos de Canarias");
  return { filas: m.filas, columnas: ["valor"], rotulos };
};

/** Indicador de Presión Humana (IPH) diario de Baleares (IBESTAT 000011A_000002): población presente estimada por isla y día. */
const TERRITORIOS_IBESTAT = new Set(["ES53", "ES532", "ES533", "ES531", "ES531_072", "ES531_071"]);
const ESTADO_IBESTAT = { P: "provisional", E: "estimado" };
const ibestatIph = (b) => {
  const m = mapa(), rotulos = new Map(), [cabecera, ...filas] = csv(utf8(b), ",");
  const nombres = ["TIME_PERIOD_CODE", "TERRITORIO#es", "TERRITORIO_CODE", "MEDIDAS_CODE", "OBS_VALUE", "ESTADO_OBSERVACION_CODE"].map((n) => cabecera?.indexOf(n));
  exige(nombres.every((i) => i >= 0), "la cabecera del cuadro del IBESTAT");
  const [fecha, nombre, codigo, medida, valor, estado] = nombres;
  const vistos = new Set();
  for (const f of filas) {
    const d = f[fecha], c = f[codigo];
    if (!/^\d{4}-\d\d-\d\d$/.test(d) || !TERRITORIOS_IBESTAT.has(c) || f[medida] !== "IPH") {
      throw new Error(`fila inesperada en IPH de Baleares: ${d}, ${c}, ${f[medida]}`);
    }
    const clave = `${c} · ${d}`;
    m.pon(clave, [hueco(f[valor]) ? null : punto(f[valor])], d, ESTADO_IBESTAT[f[estado]] ?? null);
    rotulos.set(clave, f[nombre]);
    vistos.add(c);
  }
  exige(m.filas.size >= 10 && ["ES53", "ES532", "ES533", "ES531"].every((c) => vistos.has(c)), "el cuadro del IPH de Baleares");
  return { filas: m.filas, columnas: ["personas"], rotulos };
};

/** Dosier mensual del Ingreso Mínimo Vital (INSS): prestaciones en vigor, por tipo y altas acumuladas. */
const red2 = (v) => (typeof v === "number" ? Math.round(v * 100) / 100 : null);
const imv = (b) => {
  const m = mapa(), hojas = xlsx(b);
  const hoja = (re) => { const k = Object.keys(hojas).find((n) => re.test(n)); return k ? hojas[k] : null; };
  const s11 = hoja(/^IMV\.\s*1\.1\./i), s12 = hoja(/^IMV\.\s*1\.2\./i), s31 = hoja(/^IMV\.\s*3\.1\./i), s33 = hoja(/^IMV\.\s*3\.3\./i);
  exige(s11 && s31 && s33, "el dosier del IMV");
  const titulo = s11.flat().map(([, v]) => String(v ?? "")).find((t) => /N[oó]mina de\s+\p{L}+\s+de\s+20\d\d/iu.test(t));
  const [, mesTxt, ano] = /N[oó]mina de\s+(\p{L}+)\s+de\s+(20\d\d)/iu.exec(titulo ?? "") ?? [];
  const nMes = MES.indexOf(mesTxt?.toLowerCase()) + 1;
  exige(nMes && ano, "el mes del dosier del IMV");
  const periodo = `${ano}-${dos(nMes)}`;
  const filaDe = (f) => Object.fromEntries(f.map(([ref, v]) => [letras(ref), v]));
  const lugarDe = (r) => (r.A === "Total" ? "España" : r.A && r.B === "Total" ? r.A.trim() : !r.A && r.B && r.B !== "Total" ? `${r.B.trim()} (provincia)` : null);
  let enVigor = 0;
  for (const f of s11) {
    const r = filaDe(f), lugar = lugarDe(r);
    if (!lugar || typeof r.C !== "number") continue;
    m.pon(`en vigor · ${lugar} · ${periodo}`, [r.C, r.D, red2(r.F), red2(r.G), red2(r.H)], periodo);
    enVigor++;
  }
  if (s12) {
    for (const f of s12) {
      const r = filaDe(f), lugar = r.A === "Total" ? "España" : r.A && r.B === "Total" ? r.A.trim() : null;
      if (!lugar || typeof r.C !== "number") continue;
      m.pon(`por tipo · ${lugar} · ${periodo}`, [r.D, r.E, r.F, red2(r.H), red2(r.I), red2(r.J)], periodo);
    }
  }
  const benefAcum = new Map();
  for (const f of s33) {
    const r = filaDe(f), lugar = lugarDe(r);
    if (lugar && typeof r.C === "number") benefAcum.set(lugar, [r.C, r.D, r.E]);
  }
  let acum = 0;
  for (const f of s31) {
    const r = filaDe(f), lugar = lugarDe(r);
    if (!lugar || typeof r.C !== "number") continue;
    const [benef = null, adultos = null, menores = null] = benefAcum.get(lugar) ?? [];
    m.pon(`acumulado · ${lugar} · ${periodo}`, [r.C, benef, adultos, menores], periodo);
    acum++;
  }
  exige(enVigor >= 70 && acum >= 70, "las filas del dosier del IMV");
  const COLS = {
    "en vigor": ["prestaciones en vigor", "beneficiarios en vigor", "importe bruto (€)", "cuantía por hogar (€)", "cuantía por beneficiario (€)"],
    "por tipo": ["IMV básico", "IMV completo", "IMV-CAPI", "cuantía básico (€)", "cuantía completo (€)", "cuantía IMV-CAPI (€)"],
    acumulado: ["prestaciones acumuladas", "beneficiarios acumulados", "adultos acumulados", "menores acumulados"],
  };
  return { filas: m.filas, columnas: (clave) => COLS[clave.split(" · ")[0]] };
};

const sinNotasRcp = (t) => llano(t).replace(/(?:\s*\(\d+\))+/g, "").replace(/(?:\s*\.)+$/g, "").replace(/\s+/g, " ").trim();
const enteroOpcional = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

/** Extrae las filas numeradas y las columnas «Enero AAAA» de una hoja del Registro Central de Personal. */
function tablaRcp(b, que) {
  for (const filas of Object.values(xlsx(b))) {
    const porFila = new Map();
    for (const f of filas) {
      const n = Number(f[0]?.[0].match(/\d+$/)?.[0]);
      if (n) porFila.set(n, Object.fromEntries(f.map(([ref, v]) => [letras(ref), v])));
    }
    for (const [numFila, d] of [...porFila].sort((a, b) => a[0] - b[0])) {
      const periodos = Object.entries(d)
        .map(([col, v]) => [col, /^enero\s+(20\d\d)\b/i.exec(String(v ?? "").trim())?.[1]])
        .filter(([, ano]) => ano)
        .map(([col, ano]) => [col, `${ano}-01`]);
      if (periodos.length >= 5) return { porFila, cabecera: numFila, periodos };
    }
  }
  exige(false, que);
}

/** Serie histórica de efectivos por administración (BEPSAP/EPSAP, Registro Central de Personal). */
const rcpEmpleoPublico = (b) => {
  const { porFila, cabecera, periodos } = tablaRcp(b, "la hoja de evolución de efectivos de las AAPP");
  const filasOrdenadas = [...porFila].filter(([n]) => n > cabecera).sort((a, b) => a[0] - b[0]);
  const conceptos = [
    ["Total", (ctx, l) => l === "total"],
    ["Estado", (ctx, l) => l === "sector publico del estado"],
    ["Estado · Administración del Estado", (ctx, l) => ctx === "estado" && l === "administracion del estado"],
    ["Estado · Ministerios", (ctx, l) => ctx === "estado" && l === "ministerios"],
    ["Estado · Organismos Autónomos", (ctx, l) => ctx === "estado" && l === "organismos autonomos"],
    ["Estado · Entidades Públicas Empresariales", (ctx, l) => ctx === "estado" && l === "entidades publicas empresariales"],
    ["Estado · Agencias Estatales", (ctx, l) => ctx === "estado" && l === "agencias estatales"],
    ["Estado · Autoridades Administrativas Independientes", (ctx, l) => ctx === "estado" && l === "autoridades administrativas independientes"],
    ["Estado · Universidades no transferidas", (ctx, l) => ctx === "estado" && /^universidades publicas no transferidas/.test(l)],
    ["Estado · Otros entes de Derecho Público", (ctx, l) => ctx === "estado" && l === "otros entes de derecho publico"],
    ["Estado · Fuerzas Armadas", (ctx, l) => ctx === "estado" && l === "fuerzas armadas"],
    ["Estado · Fuerzas y Cuerpos de Seguridad", (ctx, l) => ctx === "estado" && /^fuerzas y cuerpos de seguridad/.test(l)],
    ["Estado · Tribunales de instancia", (ctx, l) => ctx === "estado" && /tribunales|justicia/.test(l)],
    ["Comunidades autónomas", (ctx, l) => l === "sector publico de las comunidades autonomas"],
    ["CCAA · Administración general", (ctx, l) => ctx === "ccaa" && l === "administracion general"],
    ["CCAA · Docencia no universitaria", (ctx, l) => ctx === "ccaa" && l === "docencia no universitaria"],
    ["CCAA · Sanidad (SNS)", (ctx, l) => ctx === "ccaa" && /^instituciones sanitarias/.test(l)],
    ["CCAA · Policía autonómica", (ctx, l) => ctx === "ccaa" && /^cuerpos de policia autonomicos/.test(l)],
    ["CCAA · Justicia", (ctx, l) => ctx === "ccaa" && l === "administracion de justicia"],
    ["CCAA · Universidades", (ctx, l) => ctx === "ccaa" && l === "universidades"],
    ["Administración local", (ctx, l) => l === "sector publico de la administracion local"],
    ["Local · Ayuntamientos y entidades locales", (ctx, l) => ctx === "local" && /^ayuntamientos/.test(l)],
    ["Local · Diputaciones, cabildos y consejos", (ctx, l) => ctx === "local" && /^diputaciones/.test(l)],
  ];
  const halladas = new Map();
  let ctx = "";
  for (const [, d] of filasOrdenadas) {
    const etiqueta = sinNotasRcp(d.B ?? d.C ?? "");
    if (!etiqueta) continue;
    if (etiqueta === "sector publico del estado") ctx = "estado";
    else if (etiqueta === "sector publico de las comunidades autonomas") ctx = "ccaa";
    else if (etiqueta === "sector publico de la administracion local") ctx = "local";
    else if (etiqueta === "total") ctx = "total";
    for (const [nombre, encaja] of conceptos) {
      if (!halladas.has(nombre) && encaja(ctx, etiqueta)) halladas.set(nombre, d);
    }
  }
  for (const esencial of ["Total", "Estado", "Comunidades autónomas", "Administración local"]) {
    exige(halladas.has(esencial), `falta «${esencial}» en la serie de empleo público`);
  }
  const activas = conceptos.filter(([nombre]) => halladas.has(nombre));
  const m = mapa();
  for (const [col, periodo] of periodos) {
    const valores = activas.map(([nombre]) => enteroOpcional(halladas.get(nombre)[col]));
    if (valores[0] == null) continue;
    m.pon(periodo, valores, periodo);
  }
  exige(m.filas.size >= 5, "la serie de empleo público viene incompleta");
  return { filas: m.filas, columnas: activas.map(([nombre]) => nombre) };
};

const AREAS_CCAA = [
  ["Total", (a) => a === "total"],
  ["Administración general", (a) => a === "administracion general"],
  ["Docencia no universitaria", (a) => a === "docencia no universitaria"],
  ["Sanidad (SNS)", (a) => /^instituciones sanitarias/.test(a)],
  ["Policía autonómica", (a) => /^cuerpos de policia/.test(a)],
  ["Justicia", (a) => a === "administracion de justicia"],
  ["Universidades", (a) => a === "universidades"],
];

/** Serie histórica de efectivos de las comunidades autónomas por territorio y área de actividad. */
const rcpEmpleoCcaa = (b) => {
  const { porFila, cabecera, periodos } = tablaRcp(b, "la hoja de efectivos de las CCAA por área");
  const filasOrdenadas = [...porFila].filter(([n]) => n > cabecera).sort((a, b) => a[0] - b[0]);
  const bloques = new Map();
  let actual = null;
  for (const [, d] of filasOrdenadas) {
    const a = typeof d.A === "string" ? d.A.replace(/\s+/g, " ").trim() : "";
    const areaRaw = typeof d.B === "string" ? sinNotasRcp(d.B) : "";
    if (!areaRaw) continue;
    if (a) actual = a;
    else if (d.B === "TOTAL") actual = "TOTAL";
    if (!actual) continue;
    const area = AREAS_CCAA.find(([, f]) => f(areaRaw))?.[0];
    if (!area) continue;
    if (!bloques.has(actual)) bloques.set(actual, new Map());
    bloques.get(actual).set(area, d);
  }
  exige(bloques.size >= 17, "faltan comunidades en la serie de efectivos de las CCAA");
  const m = mapa();
  for (const [territorio, porArea] of bloques) {
    for (const [col, periodo] of periodos) {
      const valores = AREAS_CCAA.map(([nombre]) => enteroOpcional(porArea.get(nombre)?.[col]));
      if (valores[0] == null) continue;
      m.pon(`${territorio} · ${periodo}`, valores, periodo);
    }
  }
  exige(m.filas.size >= 17 * 5, "la serie territorial de efectivos de las CCAA viene incompleta");
  return { filas: m.filas, columnas: AREAS_CCAA.map(([nombre]) => nombre) };
};

/** Aforos de tráfico de Navarra (IDENA): intensidad media diaria por estación y año. */
const navarraTrafico = (b) => {
  const { filas } = leerAforoNavarra(b);
  const m = mapa(), rotulos = new Map();
  for (const f of filas) {
    const id = f.IDESTACION == null ? "" : String(f.IDESTACION).trim();
    const ano = String(f.FECHADATE ?? "").slice(0, 4);
    exige(id && /^\d{4}$/.test(ano), "fila sin estación o año en los aforos de Navarra");
    const clave = `${id} · ${ano}`;
    m.pon(clave, [f.IMDTOTAL ?? null, f.IMDPESADOS ?? null, f.IMDLIGEROS ?? null], ano);
    const tramo = String(f.DENOMINACI ?? "").replace(/\s+/g, " ").trim();
    const estacion = String(f.ESTACION ?? "").trim() || `ID ${id}`;
    rotulos.set(clave, `${f.CARRETERA} · ${tramo} (${estacion})`);
  }
  exige(m.filas.size >= 1, "los aforos de tráfico de Navarra");
  return { filas: m.filas, columnas: ["IMD total (veh./día)", "IMD pesados (veh./día)", "IMD ligeros (veh./día)"], rotulos };
};

/** Acumulado anual de taquilla y espectadores del cine español (ICAA / Rentrak-Comscore). */
const icaaTaquilla = async (b) => {
  const { ano, totalRecaudacion, totalEspectadores, peliculas } = leerAcumuladoIcaa(await readPdf(new Uint8Array(b)));
  const periodo = String(ano);
  const m = mapa();
  // Cada nueva edición del año en curso suma más semanas: abierta=true evita contarlo como corrección.
  // Con ventana=true, al pasar de año en enero las filas del año anterior salen como «fuera», sin aviso de formato.
  m.pon(`Total cine español · ${periodo}`, [totalRecaudacion, totalEspectadores], periodo, "provisional", true);
  const vistas = new Map();
  for (const p of peliculas) {
    const base = `${p.titulo}${p.estreno ? ` (${p.estreno})` : ""} · ${periodo}`;
    const n = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, n);
    const clave = n > 1 ? `${base} (#${n})` : base;
    m.pon(clave, [p.recaudacion, p.espectadores], periodo, "provisional", true);
  }
  return { filas: m.filas, columnas: ["recaudación (€)", "espectadores"], ventana: true };
};

/** Traspasos aprobados por comunidad autónoma, ciudad autónoma y año (MPTMD, desde 1978). */
const mptTraspasos = async (b) => {
  const d = leerTraspasos(await readPdf(new Uint8Array(b), { soloTexto: true }));
  const ultimoAno = d.anos.at(-1);
  // El último año sigue abierto mientras la última actualización sea anterior al 31 de diciembre de ese año.
  const ultimoAbierto = d.actualizacion < `${ultimoAno}-12-31`;
  const m = mapa();
  for (const entidad of [...d.comunidades, ...d.ciudades]) {
    d.anos.forEach((ano, i) => {
      const p = String(ano);
      m.pon(`${entidad.nombre} · ${p}`, [entidad.porAno[i]], p, null, ultimoAbierto && ano === ultimoAno);
    });
  }
  for (const [etiqueta, serie] of [
    ["Total CC.AA.", d.totales.ccaa.porAno],
    ["Total ciudades", d.totales.ciudades.porAno],
    ["Total", d.totales.general.porAno],
  ]) {
    d.anos.forEach((ano, i) => {
      const p = String(ano);
      m.pon(`${etiqueta} · ${p}`, [serie[i]], p, null, ultimoAbierto && ano === ultimoAno);
    });
  }
  return { filas: m.filas, columnas: ["traspasos"] };
};

/** Viviendas de uso turístico inscritas por municipio (CSV reducido en memoria por el grabador). */
const viviendasTuristicas = (leer, claveDe) => (b, { noche } = {}) => {
  const filas = leer(b);
  const m = mapa(), rotulos = new Map();
  for (const f of filas) {
    const clave = claveDe(f);
    m.pon(clave, [f.viviendas, f.plazas], noche ?? null);
    rotulos.set(clave, `${f.municipio} (${f.provincia})`);
  }
  return { filas: m.filas, columnas: ["viviendas", "plazas"], rotulos, foto: true, bajas: true };
};
const gvaViviendasTuristicas = viviendasTuristicas(leerViviendasTuristicasGva, (f) => `${f.codProvincia}${f.codMunicipio}`);
const andaluciaViviendasTuristicas = viviendasTuristicas(leerViviendasTuristicasAndalucia, (f) => `${f.codProvincia}-${f.codMunicipio}`);

/** Avances mensuales de superficies y producciones agrícolas (MAPA, extracto agregado en memoria). */
const mapaCosechas = (b) => {
  const d = leerAvanceMapaGrabado(b);
  const m = mapa(), rotulos = new Map();
  const est = { D: "definitivo", P: "provisional", A: "estimado" };
  for (const r of d.resumen) {
    for (let k = 0; k < 3; k++) {
      const ano = r.anos[k];
      const clave = `${r.clave} · campaña ${ano}`;
      if (m.filas.has(clave)) continue;
      const marca = est[r.estProd[k] ?? r.estSup[k]] ?? "provisional";
      m.pon(clave, [r.sup[k], r.prod[k]], d.edicion, marca);
      rotulos.set(clave, `${r.nombre} · campaña ${ano} (${r.uSup ? `${r.uSup} / ` : ""}${r.uProd})`);
    }
  }
  return { filas: m.filas, columnas: ["superficie", "producción"], rotulos, foto: true, bajas: true };
};

/** Extracto en memoria del informe anual de calidad de las aguas de baño (Ministerio de Sanidad, OD-63). */
const sanidadAguasBano = (b) => {
  const d = leerAguasBanoGrabado(b);
  const periodo = String(d.temporada);
  const m = mapa(), rotulos = new Map();
  for (const p of d.puntos) {
    m.pon(p.codigo, [p.calidad, p.tipo === "M" ? "Marítima" : "Continental"], periodo);
    rotulos.set(p.codigo, `${p.nombre} (${p.municipio}, ${nombreProvinciaDe(p.provCodigo)})`);
  }
  for (const e of d.evolucionClasificacion) {
    const ano = String(e.ano);
    m.pon(`evolución · total · ${ano}`, e.total, ano);
    m.pon(`evolución · marítimas · ${ano}`, e.maritimas, ano);
    m.pon(`evolución · continentales · ${ano}`, e.continentales, ano);
  }
  for (const c of d.evolucionCenso) {
    const ano = String(c.ano);
    m.pon(`censo · ${ano}`, [c.zonasMaritimas, c.zonasContinentales, c.puntosMaritimos, c.puntosContinentales], ano);
  }
  return {
    filas: m.filas,
    rotulos,
    columnas: (clave) =>
      clave.startsWith("evolución · ")
        ? CATEGORIAS_CALIDAD
        : clave.startsWith("censo · ")
          ? ["zonas marítimas", "zonas continentales", "puntos marítimos", "puntos continentales"]
          : ["calificación", "tipo"],
    bajas: true,
  };
};

const emisionesGei = (b) => {
  const d = leerEmisionesGeiGrabado(b);
  const m = mapa(), rotulos = new Map(), n = d.anios.length;
  const sinLulu = Array.from({ length: n }, (_, i) => d.sectores.filter((s) => s.seccion === "INV").reduce((a, s) => a + s.co2eq[i], 0));
  const lulu = d.sectores.find((s) => s.seccion === "LULUCF").co2eq;
  for (const s of d.sectores) {
    d.anios.forEach((ano, i) => {
      const clave = `${s.nombre} · ${ano}`;
      m.pon(clave, [s.co2eq[i]], String(d.edicion));
      rotulos.set(clave, `${s.nombre}, ${ano} (edición ${d.edicion})`);
    });
  }
  d.anios.forEach((ano, i) => {
    for (const [nombre, valores] of [["Sin LULUCF", sinLulu], ["Con LULUCF", sinLulu.map((v, j) => v + lulu[j])]]) {
      const clave = `${nombre} · ${ano}`;
      m.pon(clave, [valores[i]], String(d.edicion));
      rotulos.set(clave, `${nombre}, ${ano} (edición ${d.edicion})`);
    }
  });
  return { filas: m.filas, columnas: ["kt CO2-eq"], rotulos, foto: true, bajas: true };
};
const avanceGei = (b) => {
  const d = leerAvanceGeiGrabado(b), m = mapa(), rotulos = new Map();
  for (const [campo, nombre] of [["brutas", "Sin LULUCF"], ["lulu", "LULUCF"], ["netas", "Con LULUCF"]]) {
    for (const ano of Object.keys(d[campo]).map(Number).sort()) {
      const clave = `${nombre} · ${ano}`;
      m.pon(clave, [d[campo][String(ano)]], String(d.anio));
      rotulos.set(clave, `${nombre}, ${ano} (avance)`);
    }
  }
  return { filas: m.filas, columnas: ["kt CO2-eq"], rotulos, foto: true, bajas: true };
};

/** Cuentas públicas de la Administración Central (contabilidad nacional): cifras acumuladas desde enero. */
const cuentasPublicas = (b) => {
  const d = leerCuentasPublicasGrabado(b);
  const m = mapa();
  for (const x of d.meses) m.pon(x.periodo, [x.ingresos, x.gastos, x.saldo], x.periodo);
  return { filas: m.filas, columnas: ["ingresos acumulados (mill. €)", "gastos acumulados (mill. €)", "saldo acumulado (mill. €)"] };
};

const aireCat = gencat(["nom_estacio", "codi_eoi", "contaminant"], HORAS, (c) => c("data").slice(0, 10));

/** Resumen mensual de Igualdad (extracto agregado): una foto por mes, con las tres series y sus acumulados. */
function igualdad(b) {
  const d = leerResumenIgualdadGrabado(b);
  const m = mapa(), rotulos = new Map();
  const filas = [
    ["victimas.mes", "Mujeres víctimas mortales en el mes", d.victimas.mes],
    ["victimas.ano", "Víctimas mortales en el año (acumulado)", d.victimas.ano],
    ["victimas.desde2003", "Víctimas mortales desde 2003 (total)", d.victimas.desde2003],
    ["llamadas.mes", "Llamadas al 016 en el mes", d.llamadas.mes],
    ["llamadas.desde2007", "Llamadas al 016 desde 2007 (total)", d.llamadas.desde2007],
    ["atenpro.usuariasActivas", "Usuarias activas de ATENPRO a fin de mes", d.atenpro.usuariasActivas],
    ["atenpro.altasMes", "Altas en ATENPRO en el mes", d.atenpro.altasMes],
    ["atenpro.bajasMes", "Bajas en ATENPRO en el mes", d.atenpro.bajasMes],
    ["atenpro.altasDesde2005", "Altas en ATENPRO desde 2005 (total)", d.atenpro.altasDesde2005],
  ];
  for (const [clave, rotulo, valor] of filas) {
    m.pon(clave, [valor], d.mes);
    rotulos.set(clave, rotulo);
  }
  return { filas: m.filas, columnas: ["valor"], rotulos, foto: true };
}

export const LECTORES = {
  [FUENTE_IGUALDAD]: igualdad,
  [FUENTE_CUENTAS_PUBLICAS]: cuentasPublicas,
  [FUENTE_CIS]: (b) => {
    const { mes, filas, recodificada, columnasRecodificadas } = leerBarometroGrabado(b);
    const m = mapa(), rotulos = new Map();
    for (const [nombre, total] of filas) {
      const clave = JSON.stringify([mes, recodificada, columnasRecodificadas, nombre]);
      m.pon(clave, [total], mes);
      rotulos.set(clave, nombre);
    }
    return { filas: m.filas, columnas: ["% de menciones"], rotulos };
  },
  ...Object.fromEntries(FUENTES_COMERCIO.map((id, i) => [id, (b, { fuente } = {}) => leerComercio(b, TRAMOS_COMERCIO[i], fuente?.match(/\d{4}-\d{2}$/)?.[0])])),
  "aeat-recaudacion": aeatRecaudacion, "istac-alojamiento": istacAlojamiento, "ibestat-iph": ibestatIph, "navarra-trafico": navarraTrafico, "icaa-taquilla": icaaTaquilla, "mpt-traspasos": mptTraspasos, "gva-viviendas-turisticas": gvaViviendasTuristicas, "andalucia-viviendas-turisticas": andaluciaViviendasTuristicas,
  "rcp-empleo-publico": rcpEmpleoPublico, "rcp-empleo-ccaa": rcpEmpleoCcaa,
  "ine-ipc": serieIne(), "ine-pib": serieIne(), "ine-tasa-paro": serieIne(), "ine-poblacion": serieIne(), "ine-precio-vivienda": serieIne(), "ine-hipotecas": serieIne(), "ine-turistas": serieIne(),
  "ine-defunciones": serieIne(true), // un 0 es una semana sin publicar
  "ine-poblacion-provincias": seriesIne,
  "ine-paro-provincias": csvIne, "ine-ipc-grupos": csvIne, "ine-vivienda-comunidades": csvIne, "interior-delitos": csvIne,
  "ine-tablas-padron": tablasIne, "ine-tablas-ipc": tablasIne,
  "sepe-paro": sepe, "sepe-contratos": sepe,
  "ss-afiliados": pcAxis,
  "ss-pensiones-provincias": pensionesProvincias, "ss-pensiones-mensual": pensionesMensual, "ss-pensionistas": pensionistas, "ss-imv": imv,
  "mivau-valor-tasado": valorTasado,
  "mivau-compraventas": tablaMivau({ periodo: "TRIMESTRE", claves: ["NIVEL_TERRITORIAL", "TIPO_TRANSACCION", "REGIMEN_VIVIENDA"], campo: "NUM_TRANSACCIONES", unidad: "compraventas" }),
  "mivau-precio-suelo": tablaMivau({ periodo: "TRIMESTRE", claves: ["NIVEL_TERRITORIAL", "TRAMO_POBLACION"], campo: "PRECIO_MEDIO_SUELO_EUR_M2", unidad: "€/m²" }),
  "mivau-construccion": tablaMivau({ periodo: "MES", claves: ["REGIMEN_VIVIENDA", "ESTADO_CONSTRUCCION"], campo: "NUM_VIVIENDAS", unidad: "viviendas" }),
  "mapa-precios-alimentos": mapaAlimentos,
  [FUENTE_MAPA_COSECHAS]: mapaCosechas,
  "justicia-nacimientos": registroCivil({ claves: ["Sexo"], campo: "Inscripciones", unidad: "nacimientos" }),
  "justicia-matrimonios": registroCivil({ claves: ["Tipo de matrimonio", "Tipo pareja"], campo: "Matrimonios", unidad: "matrimonios" }),
  "justicia-nacionalidades": registroCivil({ claves: ["Sexo"], campo: "Adquisición de nacionalidad", unidad: "nacionalidades" }),
  "dgt-24h": trafico, "dgt-24h-provincias": traficoProvincias, "dgt-anuario": anuario,
  "eurostat-paro": eurostat, "eurostat-inflacion": eurostat, "eurostat-pib": eurostat, "eurostat-aeropuertos": eurostat, "eurostat-deficit-deuda": eurostat,
  "miteco-embalses": arcgis("EMBALSE_ID", { agua_actual: "agua (hm³)", agua_total: "capacidad (hm³)" }, "fecha", { nombre: (a) => `${a.embalse_nombre} (${a.ambito_nombre})` }),
  "miteco-embalses-historico": arcgis(null, { agua_actual: "agua (hm³)", agua_total: "capacidad (hm³)" }, "fecha", { foto: false }),
  "miteco-lluvia": arcgis("PLUVIOMETRO_ID", { Precipitacion: "lluvia (mm)" }, "Fecha", { nombre: (a) => a.pluviometro_nombre }),
  "miteco-rios": arcgis("cod_estaci", { caudal: "caudal (m³/s)" }, "fecha", { nombre: (a) => `${a.Rio} en ${a.Nombre}` }),
  "miteco-subterraneas": arcgis("Código_Europeo", { Situacion: "situación", "Evolución": "evolución" }, null, { nombre: (a) => `${a["Nombre_piezómetro"] ?? a["Código_piezómetro_DH"] ?? "sin nombre"} (${a.Provincia})` }),
  "miteco-escasez": escasez,
  [FUENTE_EMISIONES]: emisionesGei, [FUENTE_EMISIONES_AVANCE]: avanceGei,
  [FUENTE_AIRE_EVAL]: compararEvaluacionAire,
  [FUENTE_AIRE_ESTACIONES]: compararEstacionesAire,
  "baleares-reservas": baleares, "chg-ceuta-melilla": ceutaMelilla, "gran-canaria-presas": presasGranCanaria,
  "ign-terremotos": terremotos, "effis-totales": incendiosAnos, "effis-semanas": incendiosSemanas,
  "cnmc-banda-ancha": cnmc, carburantes,
  "sanidad-espera": renglones, "sanidad-espera-comunidades": renglones,
  "sanidad-recetas": recetas, "sanidad-abortos": abortos, "sanidad-hospitales": hospitales, "sanidad-gasto": gastoSanitario, [FUENTE_AGUAS_BANO]: sanidadAguasBano,
  "imserso-dependencia": dependencia,
  "siiu-matriculados": pcAxis, "siiu-egresados": pcAxis,
  [FUENTES_EMAL[0]]: emal(false),
  [FUENTES_EMAL[1]]: emal(true),
  "cat-alquiler": gencat(["nom_territori", "codi_territorial"], { habitatges: "contratos", renda: "alquiler (€)" }, (c) => `${c("any")}-${TRIMESTRES[c("periode")] ?? c("periode")}`),
  "cat-delitos": gencat(["regi_policial_rp", "rea_b_sica_policial_abp", "t_tol_codi_penal", "tipus_de_fet"], { coneguts: "conocidos", resolts: "resueltos", detencions: "detenciones" }, (c) => `${c("any")}-${dos(c("mes"))}`),
  "cat-fgc": gencat(["l_nia_fgc", "estaci"], { viatgers: "viajeros" }, (c) => {
    const mes = MESES_CAT[c("mes").trim().toLowerCase()];
    exige(mes && /^\d{4}$/.test(c("any").trim()), `periodo inesperado en FGC: ${c("any")} ${c("mes")}`);
    return `${c("any").trim()}-${mes}`;
  }),
  "cat-aire": ultimoAbierto(aireCat), "euskadi-aire": euskadi,
  "catalogo-organismos": catalogo("conjuntos"), "catalogo-estado": catalogo(null),
};
