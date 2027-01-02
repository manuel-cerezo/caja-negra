// Inventario Nacional de Gases de Efecto Invernadero (MITECO, OD-122).
// La tabla resumen oficial (.xlsx) contiene propiedades de autoría en docProps/*: aquí se descomprimen
// únicamente los XML de las hojas (xl/*) en memoria y solo se guarda un extracto agregado y determinista
// por año, sector y gas. El avance anual (.pdf) se lee solo como texto y se guarda aparte, marcado como avance.
import { strFromU8, unzipSync } from "fflate";
import { readPdf } from "./opendata/pdf.mjs";

export const PAGINA_EMISIONES = "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/sistema-espanol-de-inventario-sei-/inventario-gases-efecto-invernadero.html";
export const AVISO_LEGAL_EMISIONES = "https://www.miteco.gob.es/es/atencion-al-ciudadano/aviso-legal.html";
export const FUENTE_EMISIONES = "miteco-emisiones-gei";
export const FUENTE_EMISIONES_AVANCE = "miteco-emisiones-gei-avance";
export const CITA_EMISIONES = "Origen de los datos: Ministerio para la Transición Ecológica y el Reto Demográfico (MITECO).";

export const SECTORES = [
  { codigo: 1, seccion: "INV", nombre: "Energía" },
  { codigo: 2, seccion: "INV", nombre: "Procesos industriales" },
  { codigo: 3, seccion: "INV", nombre: "Agricultura" },
  { codigo: 5, seccion: "INV", nombre: "Residuos" },
  { codigo: 4, seccion: "LULUCF", nombre: "Usos de la tierra y selvicultura (LULUCF)" },
];

const MESES = {
  enero: "01", febrero: "02", marzo: "03", abril: "04", mayo: "05", junio: "06",
  julio: "07", agosto: "08", septiembre: "09", setiembre: "09", octubre: "10", noviembre: "11", diciembre: "12",
};
const comprueba = (ok, que) => { if (!ok) throw new Error(`Inventario GEI: ${que}`); };
const dos = (n) => String(n).padStart(2, "0");
const redondea = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const sinXml = (t) =>
  t.replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const letras = (ref) => ref.match(/^[A-Z]+/)[0];

/** Localiza la tabla resumen de la edición vigente en la página oficial del MITECO. */
export function localizarInventario(html) {
  const encontrados = new Map();
  for (const [, href] of String(html ?? "").matchAll(/<a\b[^>]*href="([^"]*webtabla-inv-Ed\d{4}\.xlsx)"[^>]*>/gi)) {
    let url;
    try { url = new URL(href.replaceAll("&amp;", "&"), PAGINA_EMISIONES); } catch { continue; }
    if (url.origin !== "https://www.miteco.gob.es") continue;
    if (!/^\/content\/dam\/miteco\/es\/calidad-y-evaluacion-ambiental\/temas\/sistema-espanol-de-inventario-sei-\/webtabla-inv-Ed(20\d\d)\.xlsx$/.test(url.pathname)) continue;
    const edicion = Number(/webtabla-inv-Ed(20\d\d)\.xlsx$/.exec(url.pathname)[1]);
    encontrados.set(edicion, { edicion, url: url.href });
  }
  comprueba(encontrados.size > 0, "no se encuentra la tabla resumen del inventario en la página del MITECO");
  const ultima = Math.max(...encontrados.keys());
  return encontrados.get(ultima);
}

/** Localiza la nota del avance anual en la página oficial del MITECO. */
export function localizarAvance(html) {
  const encontrados = new Map();
  for (const [, href] of String(html ?? "").matchAll(/<a\b[^>]*href="([^"]*Nota-Avance-GEI-\d{4}\.pdf)"[^>]*>/gi)) {
    let url;
    try { url = new URL(href.replaceAll("&amp;", "&"), PAGINA_EMISIONES); } catch { continue; }
    if (url.origin !== "https://www.miteco.gob.es") continue;
    if (!/^\/content\/dam\/miteco\/es\/.+?\/Nota-Avance-GEI-(20\d\d)\.pdf$/.test(url.pathname)) continue;
    const anio = Number(/Nota-Avance-GEI-(20\d\d)\.pdf$/.exec(url.pathname)[1]);
    encontrados.set(anio, { anio, url: url.href });
  }
  comprueba(encontrados.size > 0, "no se encuentra el avance anual del inventario en la página del MITECO");
  const ultimo = Math.max(...encontrados.keys());
  return encontrados.get(ultimo);
}

/** Para `fuente.prepara`: lee la página y devuelve la edición y la dirección del Excel vigente. */
export async function prepararEmisionesGei(leePagina) {
  return localizarInventario(await leePagina(PAGINA_EMISIONES));
}

/** Para `fuente.prepara`: lee la página y devuelve el año y la dirección del avance anual vigente. */
export async function prepararAvanceGei(leePagina) {
  return localizarAvance(await leePagina(PAGINA_EMISIONES));
}

/** Lee solo los XML de las hojas del libro (.xlsx) en memoria. Excluye docProps/* y cualquier propiedad. */
export function leerHojasXlsx(bytes) {
  const buf = new Uint8Array(bytes);
  comprueba(buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b, "el fichero no es un .xlsx válido");
  const zip = unzipSync(buf, {
    filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name),
  });
  comprueba(Boolean(zip["xl/workbook.xml"] && zip["xl/_rels/workbook.xml.rels"]), "el libro no tiene estructura de Excel");
  const lee = (n) => (zip[n] ? strFromU8(zip[n]) : "");
  const textos = [...lee("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?: [^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => sinXml(t[1])).join("").trim(),
  );
  const rutas = Object.fromEntries(
    [...lee("xl/_rels/workbook.xml.rels").matchAll(/<Relationship [^>]*>/g)].map(([r]) => [
      r.match(/ Id="([^"]+)"/)[1],
      r.match(/ Target="([^"]+)"/)[1].replace(/^\/?xl\//, ""),
    ]),
  );
  const hojas = {};
  for (const [h] of lee("xl/workbook.xml").matchAll(/<sheet [^>]*>/g)) {
    const nombre = sinXml(h.match(/ name="([^"]+)"/)[1]);
    const target = rutas[h.match(/ r:id="([^"]+)"/)[1]];
    if (!target) continue;
    const xml = lee(`xl/${target}`);
    if (!xml) continue;
    hojas[nombre] = [...xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(([, fila]) =>
      [...fila.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap(([, ref, atributos, dentro = ""]) => {
        if (/ t="inlineStr"/.test(atributos)) {
          const t = [...dentro.matchAll(/<t(?: [^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => sinXml(m[1])).join("").trim();
          return t ? [[ref, t]] : [];
        }
        const v = dentro.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v === undefined) return [];
        return [[ref, / t="s"/.test(atributos) ? textos[+v] : / t="str"/.test(atributos) ? sinXml(v) : Number.isFinite(+v) ? +v : v]];
      }),
    );
  }
  return hojas;
}

function numeroFecha(texto) {
  const m = /(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(20\d\d)/i.exec(String(texto ?? ""));
  if (!m) return null;
  const mes = MESES[m[2].toLowerCase()];
  if (!mes) return null;
  return `${m[3]}-${mes}-${dos(Number(m[1]))}`;
}

function leerIntro(rows) {
  let edicion = null, publicacion = null;
  for (const fila of rows) {
    for (const [, v] of fila) {
      if (typeof v !== "string") continue;
      if (edicion === null) {
        const m = /\bedici[oó]n\s+(20\d\d)\b/i.exec(v);
        if (m) edicion = Number(m[1]);
      }
      if (publicacion === null) {
        const m = /Fecha publicaci[oó]n/i.test(v);
        if (m) {
          const otro = fila.map(([, x]) => x).find((x) => typeof x === "string" && numeroFecha(x));
          if (otro) publicacion = numeroFecha(otro);
        }
      }
    }
  }
  comprueba(Number.isInteger(edicion) && edicion >= 2000, "no se reconoce la edición en la hoja Intro");
  comprueba(publicacion, "no se reconoce la fecha de publicación en la hoja Intro");
  return { edicion, publicacion };
}

function parseEmisiones(hojas, { edicionEsperada } = {}) {
  comprueba(hojas && typeof hojas === "object", "el libro no trae hojas");
  const intro = hojas.Intro, tabla = hojas["Total GEI por gas y sector"];
  comprueba(Array.isArray(intro), "falta la hoja Intro");
  comprueba(Array.isArray(tabla) && tabla.length > 20, "falta la hoja «Total GEI por gas y sector»");
  const { edicion, publicacion } = leerIntro(intro);
  if (edicionEsperada !== undefined && edicionEsperada !== null) {
    comprueba(String(edicion) === String(edicionEsperada), `el libro es de la edición ${edicion} y se esperaba ${edicionEsperada}`);
  }

  let cabecera = null, cabeceraIdx = -1;
  for (let i = 0; i < Math.min(tabla.length, 20); i++) {
    const valores = new Map(tabla[i].map(([ref, v]) => [letras(ref), v]));
    if (typeof valores.get("A") === "string" && /^SECCION$/i.test(valores.get("A").trim()) && valores.get("B") === "IPCC_SECTOR") {
      cabecera = valores; cabeceraIdx = i; break;
    }
  }
  comprueba(cabecera, "no se reconoce la cabecera de la tabla de emisiones");
  const colDe = {};
  for (const [col, nombre] of cabecera) if (typeof nombre === "string") colDe[nombre.trim().toUpperCase()] = col;
  for (const nombre of ["SECCION", "IPCC_SECTOR", "ACTIVIDAD", "CONTAMINANTE", "UNIDAD"]) comprueba(colDe[nombre], `falta la columna ${nombre} en la tabla de emisiones`);
  const eq = new Map(), em = new Map();
  for (const [col, nombre] of cabecera) {
    if (typeof nombre !== "string") continue;
    const a = /^CO2EQ(19\d\d|20\d\d)$/.exec(nombre.trim().toUpperCase());
    const b = /^EM(19\d\d|20\d\d)$/.exec(nombre.trim().toUpperCase());
    if (a) eq.set(Number(a[1]), col);
    if (b) em.set(Number(b[1]), col);
  }
  const anios = [...eq.keys()].sort((a, b) => a - b);
  comprueba(anios.length >= 20 && anios[0] === 1990, "la serie de años no empieza en 1990 o está incompleta");
  comprueba(anios.every((a, i) => i === 0 || a === anios[i - 1] + 1), "faltan años en la serie de la tabla");
  comprueba(anios.every((a) => em.has(a)), "faltan columnas EM para algún año");

  const filas = [];
  const vistos = new Set();
  for (let i = cabeceraIdx + 1; i < tabla.length; i++) {
    const fila = new Map(tabla[i].map(([ref, v]) => [letras(ref), v]));
    const seccion = typeof fila.get(colDe.SECCION) === "string" ? fila.get(colDe.SECCION).trim().toUpperCase() : "";
    const restoPresente = [colDe.ACTIVIDAD, colDe.CONTAMINANTE, colDe.UNIDAD, ...eq.values(), ...em.values()].some((col) => fila.get(col) !== undefined && fila.get(col) !== "");
    if (!seccion) {
      if (restoPresente) comprueba(false, `fila ${i + 1} sin sección`);
      continue;
    }
    comprueba(seccion === "INV" || seccion === "LULUCF", `sección desconocida «${seccion}» en la fila ${i + 1}`);
    const sector = Number(fila.get(colDe.IPCC_SECTOR));
    comprueba(Number.isInteger(sector) && sector >= 1 && sector <= 5, `sector inválido en la fila ${i + 1}`);
    comprueba((seccion === "LULUCF" && sector === 4) || (seccion === "INV" && sector !== 4), `sector ${sector} no corresponde a la sección ${seccion}`);
    const actividad = typeof fila.get(colDe.ACTIVIDAD) === "string" ? fila.get(colDe.ACTIVIDAD).trim() : "";
    const gas = typeof fila.get(colDe.CONTAMINANTE) === "string" ? fila.get(colDe.CONTAMINANTE).trim() : "";
    const unidad = typeof fila.get(colDe.UNIDAD) === "string" ? fila.get(colDe.UNIDAD).trim() : "";
    comprueba(actividad && gas, `fila ${i + 1} sin actividad o gas`);
    comprueba(unidad === "Gg", `unidad inesperada «${unidad}» en la fila ${i + 1}`);
    const clave = `${seccion}|${actividad}|${gas}`;
    comprueba(!vistos.has(clave), `fila repetida (${clave})`);
    vistos.add(clave);
    const valoresEq = [], valoresEm = [];
    for (const ano of anios) {
      const a = fila.get(eq.get(ano));
      const b = fila.get(em.get(ano));
      comprueba(typeof a === "number" && Number.isFinite(a), `cifra CO2EQ inválida en ${clave}, ${ano}`);
      comprueba(typeof b === "number" && Number.isFinite(b), `cifra EM inválida en ${clave}, ${ano}`);
      if (seccion === "INV") comprueba(a >= -1e-9 && b >= -1e-9, `cifra negativa en emisiones INV (${clave}, ${ano})`);
      valoresEq.push(a); valoresEm.push(b);
    }
    filas.push({ seccion, sector, actividad, gas, eq: valoresEq, em: valoresEm });
  }
  comprueba(filas.length >= 400, `faltan filas en la tabla de emisiones (${filas.length})`);

  const n = anios.length;
  const sectorEq = new Map(SECTORES.map((s) => [`${s.seccion}|${s.codigo}`, Array(n).fill(0)]));
  const gasInv = new Map();
  const gasEqAll = new Map(), gasEmAll = new Map();
  const totalInv = Array(n).fill(0), totalLulu = Array(n).fill(0);
  for (const f of filas) {
    const k = `${f.seccion}|${f.sector}`;
    const acumula = sectorEq.get(k);
    comprueba(acumula, `sector sin definir (${k})`);
    for (let i = 0; i < n; i++) {
      acumula[i] += f.eq[i];
      if (f.seccion === "INV") totalInv[i] += f.eq[i];
      else totalLulu[i] += f.eq[i];
    }
    if (f.seccion === "INV") {
      if (!gasInv.has(f.gas)) gasInv.set(f.gas, Array(n).fill(0));
      const g = gasInv.get(f.gas);
      for (let i = 0; i < n; i++) g[i] += f.eq[i];
    }
    if (!gasEqAll.has(f.gas)) gasEqAll.set(f.gas, Array(n).fill(0));
    if (!gasEmAll.has(f.gas)) gasEmAll.set(f.gas, Array(n).fill(0));
    const ge = gasEqAll.get(f.gas), gm = gasEmAll.get(f.gas);
    for (let i = 0; i < n; i++) { ge[i] += f.eq[i]; gm[i] += f.em[i]; }
  }
  for (const s of SECTORES) {
    const valores = sectorEq.get(`${s.seccion}|${s.codigo}`);
    comprueba(valores.some((v) => Math.abs(v) > 0), `el sector ${s.codigo} no trae ninguna cifra`);
  }
  for (let i = 0; i < n; i++) {
    const sumaSectores = [...sectorEq.values()].reduce((a, v) => a + v[i], 0);
    comprueba(Math.abs(sumaSectores - (totalInv[i] + totalLulu[i])) < 0.01, `los sectores no suman el total en ${anios[i]}`);
    comprueba(totalInv[i] > 10_000 && totalInv[i] < 1_000_000, `emisiones brutas inverosímiles en ${anios[i]}: ${totalInv[i]}`);
    comprueba(Math.abs(totalLulu[i]) < 500_000, `LULUCF inverosímil en ${anios[i]}: ${totalLulu[i]}`);
  }

  const gases = [...gasInv.keys()].sort();
  const potenciales = {};
  for (const gas of [...gasEqAll.keys()].sort()) {
    const cocientes = [];
    for (let i = 0; i < n; i++) {
      const eqv = gasEqAll.get(gas)[i], emv = gasEmAll.get(gas)[i];
      if (Math.abs(emv) < 1e-12) {
        if (Math.abs(eqv) > 1e-9) comprueba(false, `el gas ${gas} tiene CO2-eq sin gas emitido en ${anios[i]}`);
        continue;
      }
      cocientes.push(eqv / emv);
    }
    if (!cocientes.length) { potenciales[gas] = null; continue; }
    const primero = cocientes[0];
    comprueba(cocientes.every((r) => Math.abs(r - primero) <= Math.max(1e-4, Math.abs(primero) * 1e-5)), `el potencial de ${gas} cambia dentro de la misma edición`);
    if (gas === "HFC-PFC") {
      // Esta fila agregada repite la misma cifra en CO2-eq y en Gg: no permite deducir un potencial único.
      potenciales[gas] = null;
    } else {
      comprueba(primero > 0 && primero <= 100_000, `potencial inverosímil para ${gas}: ${primero}`);
      potenciales[gas] = redondea(primero, 3);
    }
  }
  comprueba(Object.keys(potenciales).includes("CO2") && potenciales.CO2 === 1, "falta el potencial del CO2");
  comprueba(potenciales.CH4 > 1 && potenciales.N2O > 1, "faltan los potenciales de CH4 o N2O");

  return {
    version: 1,
    edicion,
    publicacion,
    anios,
    unidad: "kt CO2-eq",
    sectores: SECTORES.map((s) => ({
      codigo: s.codigo,
      nombre: s.nombre,
      seccion: s.seccion,
      co2eq: sectorEq.get(`${s.seccion}|${s.codigo}`).map((v) => redondea(v, 1)),
    })),
    gases: Object.fromEntries(gases.map((g) => [g, gasInv.get(g).map((v) => redondea(v, 1))])),
    potenciales,
    control: { filas: filas.length, filasInv: filas.filter((f) => f.seccion === "INV").length, filasLulu: filas.filter((f) => f.seccion === "LULUCF").length },
  };
}

/** Extrae a partir de las hojas ya leídas en memoria. */
export function extraerEmisionesDesdeHojas(hojas, opciones = {}) {
  return parseEmisiones(hojas, opciones);
}

/** Extrae el extracto agregado del Excel oficial, leyendo solo xl/* en memoria. */
export function extraerEmisionesGei(bytes, { edicionEsperada } = {}) {
  return parseEmisiones(leerHojasXlsx(bytes), { edicionEsperada });
}

/** Reduce en memoria el Excel del inventario a un extracto JSON determinista. */
export function reducirEmisionesGei(bytes, { contexto } = {}) {
  return JSON.stringify(extraerEmisionesGei(bytes, { edicionEsperada: contexto?.edicion }));
}

/** Comprueba un extracto ya reducido antes de guardarlo o leerlo. */
export function validarEmisionesGei(dato) {
  comprueba(dato && typeof dato === "object" && dato.version === 1, "extracto sin versión válida");
  comprueba(Number.isInteger(dato.edicion) && dato.edicion >= 2000, "edición inválida");
  comprueba(/^20\d\d-\d\d-\d\d$/.test(dato.publicacion ?? ""), "fecha de publicación inválida");
  comprueba(Array.isArray(dato.anios) && dato.anios.length >= 20 && dato.anios[0] === 1990, "serie de años inválida");
  comprueba(dato.anios.every((a, i) => Number.isInteger(a) && (i === 0 || a === dato.anios[i - 1] + 1)), "años no consecutivos");
  comprueba(dato.unidad === "kt CO2-eq", "unidad inesperada");
  const n = dato.anios.length;
  const nums = (a) => Array.isArray(a) && a.length === n && a.every((v) => typeof v === "number" && Number.isFinite(v));
  comprueba(Array.isArray(dato.sectores) && dato.sectores.length === SECTORES.length, "faltan sectores");
  for (const s of SECTORES) {
    const x = dato.sectores.find((y) => y.codigo === s.codigo && y.seccion === s.seccion);
    comprueba(x && x.nombre === s.nombre && nums(x.co2eq), `sector ${s.codigo} inválido`);
  }
  comprueba(dato.gases && Object.keys(dato.gases).length >= 10, "faltan gases");
  for (const [g, v] of Object.entries(dato.gases)) comprueba(g && nums(v), `gas inválido: ${g}`);
  comprueba(dato.potenciales && typeof dato.potenciales === "object", "faltan potenciales");
  for (const [g, v] of Object.entries(dato.potenciales)) {
    comprueba(g in dato.gases, `potencial de gas desconocido: ${g}`);
    comprueba(v === null || (typeof v === "number" && Number.isFinite(v) && v > 0), `potencial inválido: ${g}`);
  }
  comprueba(dato.potenciales.CO2 === 1, "potencial de CO2 inválido");
  comprueba(Number.isInteger(dato.control?.filas) && dato.control.filas >= 400, "control de filas inválido");
  return dato;
}

/** Lee y valida el extracto guardado por el grabador. */
export function leerEmisionesGeiGrabado(bytes) {
  let dato;
  try { dato = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("Inventario GEI: extracto JSON incompleto"); }
  return validarEmisionesGei(dato);
}

// ------------------------------------------------------------------ Avance anual (PDF)

function lineasPdf(paginas) {
  const lineas = [];
  for (const [pagina, page] of (paginas ?? []).entries()) {
    const ordenados = [...(page.texts ?? [])].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    const porLinea = [];
    for (const t of ordenados) {
      const ultima = porLinea.at(-1);
      if (ultima && Math.abs(t.y0 - ultima.y) <= 3) ultima.items.push(t);
      else porLinea.push({ y: t.y0, items: [t] });
    }
    for (const l of porLinea) {
      l.items.sort((a, b) => a.x0 - b.x0);
      const texto = l.items.map((i) => i.str).join(" ").replace(/\s+/g, " ").trim();
      if (texto) lineas.push({ pagina, texto });
    }
  }
  return lineas;
}

const enteroMiles = (t) => {
  const s = String(t ?? "").trim();
  comprueba(/^-?\d{1,3}(?:\.\d{3})*$/.test(s), `cifra inesperada en el avance: ${s}`);
  return Number(s.replaceAll(".", ""));
};

/** Lee el avance anual a partir de las páginas de texto de `readPdf`. */
export function leerAvanceGei(paginas, { anioEsperado } = {}) {
  const lineas = lineasPdf(paginas);
  const titulo = lineas.find((l) => /Avance del Inventario de Emisiones de GEI del año 20\d\d/i.test(l.texto));
  comprueba(titulo, "no se reconoce el título del avance anual");
  const anio = Number(/año\s+(20\d\d)/i.exec(titulo.texto)[1]);
  if (anioEsperado !== undefined && anioEsperado !== null) comprueba(anio === Number(anioEsperado), `el avance es de ${anio} y se esperaba ${anioEsperado}`);
  const ref = anio - 1;

  const luluLinea = lineas.find((l) => /^LULUCF\b/.test(l.texto));
  comprueba(luluLinea, "no se encuentra la fila LULUCF del avance");
  const luluTokens = luluLinea.texto.match(/-?\d{1,3}(?:\.\d{3})*/g) ?? [];
  comprueba(luluTokens.length >= 2, "faltan cifras de LULUCF en el avance");
  const lulu = { [ref]: enteroMiles(luluTokens[0]), [anio]: enteroMiles(luluTokens[1]) };

  const resumen = (etiqueta) => {
    for (let i = 0; i < lineas.length; i++) {
      const m = /^(-?\d{1,3}(?:\.\d{3})*)\s+(-?\d{1,3}(?:\.\d{3})*)\s+(-?\d{1,3}(?:\.\d{3})*)\s+[+-]\s*\d+(?:,\d+)?%\s+\d+(?:,\d+)?%\s*$/.exec(lineas[i].texto);
      if (!m) continue;
      const alrededor = lineas.slice(Math.max(0, i - 2), i + 4).map((l) => l.texto).join(" ");
      if (/INVENTARIO/i.test(alrededor) && etiqueta.test(alrededor)) return { antes: enteroMiles(m[1]), ahora: enteroMiles(m[2]) };
    }
    throw new Error("Inventario GEI: faltan las cifras del resumen del avance");
  };
  const brutas = resumen(/brutas/i);
  const netas = resumen(/netas/i);

  // Comprobación con la tabla del anexo II: total sin y con LULUCF de ese año.
  const ultimoNumero = (etiqueta) => {
    const l = lineas.find((x) => etiqueta.test(x.texto));
    if (!l) return null;
    const nums = l.texto.match(/-?\d{1,3}(?:\.\d{3})*/g) ?? [];
    return nums.length ? enteroMiles(nums.at(-1)) : null;
  };
  const sinLuluAnio = ultimoNumero(/Total CO\s*2 equivalent emissions without land use/i);
  const conLuluAnio = ultimoNumero(/Total CO\s*2 equivalent emissions with land use/i);
  comprueba(sinLuluAnio === brutas.ahora, `el avance no cuadra en emisiones brutas: ${sinLuluAnio} frente a ${brutas.ahora}`);
  comprueba(conLuluAnio === netas.ahora, `el avance no cuadra en emisiones netas: ${conLuluAnio} frente a ${netas.ahora}`);

  const brutasObj = { [ref]: brutas.antes, [anio]: brutas.ahora };
  const luluObj = { [ref]: lulu[ref], [anio]: lulu[anio] };
  const netasObj = { [ref]: netas.antes, [anio]: netas.ahora };
  for (const ano of [ref, anio]) {
    comprueba(Math.abs(brutasObj[ano] + luluObj[ano] - netasObj[ano]) <= 1, `el avance no cuadra entre brutas, LULUCF y netas en ${ano}`);
    comprueba(brutasObj[ano] > 10_000 && brutasObj[ano] < 1_000_000, `emisiones brutas inverosímiles en el avance: ${brutasObj[ano]}`);
  }
  return { version: 1, anio, unidad: "kt CO2-eq", brutas: brutasObj, lulu: luluObj, netas: netasObj };
}

/** Extrae el avance anual de los bytes del PDF, sin guardar el PDF ni sus propiedades. */
export async function extraerAvanceGei(bytes, { anioEsperado } = {}) {
  const paginas = await readPdf(new Uint8Array(bytes), { soloTexto: true });
  return leerAvanceGei(paginas, { anioEsperado });
}

/** Reduce en memoria el avance anual a un extracto JSON determinista. */
export async function reducirAvanceGei(bytes, { contexto } = {}) {
  return JSON.stringify(await extraerAvanceGei(bytes, { anioEsperado: contexto?.anio }));
}

export function validarAvanceGei(dato) {
  comprueba(dato && typeof dato === "object" && dato.version === 1, "extracto de avance sin versión válida");
  comprueba(Number.isInteger(dato.anio) && dato.anio >= 2000, "año del avance inválido");
  comprueba(dato.unidad === "kt CO2-eq", "unidad inesperada en el avance");
  const ref = dato.anio - 1;
  for (const campo of ["brutas", "lulu", "netas"]) {
    comprueba(dato[campo] && typeof dato[campo][String(ref)] === "number" && typeof dato[campo][String(dato.anio)] === "number", `faltan cifras de ${campo} en el avance`);
  }
  for (const ano of [ref, dato.anio]) {
    const b = dato.brutas[String(ano)], l = dato.lulu[String(ano)], n = dato.netas[String(ano)];
    comprueba(Math.abs(b + l - n) <= 1, `el avance no cuadra en ${ano}`);
    comprueba(b > 10_000 && b < 1_000_000, `emisiones brutas inverosímiles en el avance (${ano})`);
  }
  return dato;
}

export function leerAvanceGeiGrabado(bytes) {
  let dato;
  try { dato = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("Inventario GEI: extracto de avance incompleto"); }
  return validarAvanceGei(dato);
}
