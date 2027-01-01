// Resultados agregados del barómetro del CIS. Se reduce el PDF en memoria a una sola pregunta.
import { readPdf } from "./opendata/pdf.mjs";

export const CIS = "https://www.cis.es";
export const AVISO_CIS = `${CIS}/es/aviso-legal`;
export const FUENTE_CIS = "cis-problemas";
export const CITA_CIS = "Origen de los datos: Centro de Investigaciones Sociológicas.";
export const MESES_CIS = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const PERIODICIDAD = /^20\d\d-(?:0[1-9]|1[0-2])$/;
const PREGUNTA = /^¿Cuál es, a su juicio, el principal problema que existe actualmente en España\? ¿Y el segundo\? ¿Y el tercero\?$/i;
const CABECERA = "Primer problema Segundo problema Tercer problema TOTAL";
const PIE = /^(?:CIS|Estudio n[.º°o]+\s*\d.*|Pág\s+\d+|(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?:[-–][a-z]+)?\s+(?:de )?20\d\d)$/i;
const CELDA = /^(?:\d{1,3},\d|[-–—])$/;
const FECHA_PDF = /^D:\d{4,14}(?:Z|[+-]\d{2}'\d{2}'?)?$/;
const N = /^\((?:\d{1,3}\.)?\d{1,3}\)$/;
const IDENTIDAD = /author|creator|contributor|editor|last.*(?:by|modif)|publisher|producer|owner|manager/i;
const ORGANISMO = /^(?:C\.?\s*I\.?\s*S\.?|Centro de Investigaciones Sociológicas(?: \(CIS\))?|Center for Sociological Research)$/i;
const APLICACION = /^(?:Adobe|Acrobat|Microsoft|Word|SPSS|LibreOffice|OpenOffice|Cairo|PDF Engine|PDF Library|iText|PDFCreator|Ghostscript|Java|LaTeX|Prince|Chromium|ReportLab)(?:\b|\d)/i;
const LICENCIA = "https://creativecommons.org/licenses/by/4.0/";
const SIN_PROBLEMA = /^(?:N\.\s*[SC]\.|Ninguno|Otras respuestas)$/i;
const comprueba = (ok, que) => { if (!ok) throw new Error(`CIS: ${que}`); };
const limpia = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
const porcentaje = (text) => text.includes(",") ? Number(text.replace(",", ".")) : null;
export const esProblemaCis = (texto) => !SIN_PROBLEMA.test(texto);

export function fichaBarometroCis(mes) {
  comprueba(PERIODICIDAD.test(mes), "mes de estudio inválido");
  return `${CIS}/es/estudios/barometro-de-${MESES_CIS[Number(mes.slice(5)) - 1]}-${mes.slice(0, 4)}`;
}

// Solo las rutas públicas de fichas y documentos revisadas. Las redirecciones se tratan como fallos.
function urlDocumento(url, estudio, formato) {
  const base = `^${CIS.replaceAll(".", "\\.")}/+documents/20117/\\d+/`;
  const pdf = `es${estudio}mar(?:-pdf)?\\.pdf(?:/[a-f0-9-]+(?:\\?version=\\d+\\.\\d+&t=\\d+(?:&download=true)?)?)?`;
  const html = `es${estudio}mar-PDF_enlace\\.html`;
  comprueba(typeof url === "string" && new RegExp(`${base}${formato === "pdf" ? pdf : html}$`, "i").test(url), "enlace de resultados fuera del formato público comprobado");
  return url;
}

function datosFicha(html, mes) {
  let nodos;
  try {
    nodos = [...html.matchAll(/<script\s+type="application\/ld\+json"[^>]*>\s*([\s\S]*?)\s*<\/script>/g)]
      .flatMap((m) => JSON.parse(m[1])["@graph"] ?? []);
  } catch {
    throw new Error("CIS: no se reconoce la ficha del barómetro");
  }
  const ficha = fichaBarometroCis(mes);
  const dataset = nodos.find((n) => n["@type"] === "Dataset" && n["@id"] === `${ficha}#dataset`);
  const estudio = String(dataset?.identifier ?? "");
  const fecha = /Fecha de estudio<\/p>\s*<p[^>]*>(\d\d)\/(\d\d)\/(20\d\d)<\/p>/i.exec(html);
  comprueba(dataset?.isAccessibleForFree === true && /^\d{4}$/.test(estudio) && fecha, "no se reconoce la ficha pública del barómetro o su fecha de estudio");
  const inicio = `${fecha[3]}-${fecha[2]}-${fecha[1]}`;
  const actualizado = dataset.dateModified ?? null;
  const licencia = dataset.license ?? null;
  comprueba(licencia === null || licencia === LICENCIA, "han cambiado las condiciones de reutilización");
  const resultados = dataset.distribution?.filter((item) => item.name === "Resultados PDF") ?? [];
  comprueba(resultados.length <= 1, "la ficha enlaza más de un fichero de resultados");
  const enlace = resultados[0];
  if (enlace?.encodingFormat === "text/html") {
    return { mes, estudio, ficha, inicio, actualizado, licencia, intermedio: urlDocumento(enlace.contentUrl, estudio, "html") };
  }
  const visibles = [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*title="Resultados en pdf del estudio \d+\.?[^"]*"/gi)];
  const directo = enlace?.contentUrl ?? (visibles.length === 1 ? visibles[0][1].replaceAll("&amp;", "&") : null);
  return { mes, estudio, ficha, inicio, actualizado, licencia, pdf: urlDocumento(directo, estudio, "pdf") };
}

/** Encuentra el PDF nacional con la ficha de ese mes (y su índice de muestras si lo hay). */
export async function localizarBarometroCis(mes, leePagina) {
  const ficha = fichaBarometroCis(mes);
  const { intermedio, ...datos } = datosFicha(await leePagina(ficha), mes);
  if (!intermedio) return datos;
  const html = await leePagina(intermedio);
  const enlaces = [...html.matchAll(/<a\b[^>]*title="Muestra 00\. Total nacional\. Resultados en pdf del estudio \d+\.?[^"]*"[^>]*href="([^"]+)"/gi)];
  comprueba(enlaces.length === 1, "no se reconoce el enlace de los resultados nacionales");
  return { ...datos, pdf: urlDocumento(enlaces[0][1].replaceAll("&amp;", "&"), datos.estudio, "pdf") };
}

function compruebaMetadatos({ info, metadata }) {
  const propiedades = [...Object.entries(info), ...(info.Custom ?? []), ...(metadata ?? [])];
  for (const [clave, valor] of propiedades) {
    if (!IDENTIDAD.test(clave)) continue;
    const texto = limpia(Array.isArray(valor) ? valor.join(" / ") : valor);
    if (!texto || ORGANISMO.test(texto)) continue;
    if (/^(?:creator|producer|xmp:creatortool|pdf:producer)$/i.test(clave) && APLICACION.test(texto)) continue;
    throw new Error("CIS: hay un dato de autoría o edición que requiere revisión");
  }
}

/** Lee solo la tabla de cuatro columnas de la pregunta nacional, incluso si sigue en otra página. */
export function leerPreguntaCis(paginas) {
  const filas = [];
  let activa = false;
  let recodificada = false;
  let columnasRecodificadas = false;
  let etiqueta = [];
  let valores = [];
  for (const pagina of paginas) {
    const textos = pagina.texts;
    const desde = activa ? 0 : textos.findIndex((t) => PREGUNTA.test(limpia(t.str)));
    if (desde < 0) continue;
    const cabecera = textos.findIndex((t, i) => i >= desde && /^Primer(?: problema)?$/.test(t.str));
    const fin = textos.findIndex((t, i) => i > cabecera && i - cabecera <= 12 && t.str === "TOTAL");
    const titulos = textos.slice(cabecera, fin + 1);
    comprueba(cabecera >= 0 && fin >= 0 && limpia(titulos.map((t) => t.str).join(" ").replace(/\[recod\.\]/gi, "")) === CABECERA, "no se reconoce la cabecera de los cuatro porcentajes");
    if (!activa) {
      recodificada = textos.slice(desde, cabecera).some((t) => /\(RECODIFICADA\)/i.test(t.str));
      columnasRecodificadas = titulos.some((t) => /\[recod\.\]/i.test(t.str));
    }
    activa = true;
    const columnas = titulos.filter((t) => /^(?:Primer|Segundo|Tercer|TOTAL)\b/.test(t.str)).map((t) => t.x0 - 8);
    const columna = (x) => columnas.findLastIndex((inicio) => x >= inicio);
    for (let i = fin + 1; i < textos.length; i++) {
      const { str, x0 } = textos[i];
      if (PIE.test(str)) continue;
      if (str === "(N)") {
        const muestra = textos.slice(i + 1, i + 5);
        comprueba(!etiqueta.length && !valores.length && muestra.length === 4 && muestra.every((t, j) => N.test(t.str) && t.str === muestra[0].str && columna(t.x0) === j), "falta el cierre de la tabla o el tamaño de la muestra");
        comprueba(filas.length >= 20 && new Set(filas.map(([nombre]) => nombre)).size === filas.length, "faltan filas en la tabla o hay filas repetidas");
        return { recodificada, columnasRecodificadas, muestra: Number(muestra[0].str.replace(/[().]/g, "")), filas };
      }
      const col = columna(x0);
      if (col === -1) {
        comprueba(!valores.length && !/^Pregunta\b/i.test(str), "una fila de la pregunta está incompleta");
        etiqueta.push(str);
        continue;
      }
      comprueba(etiqueta.length && col === valores.length && CELDA.test(str), "una fila no tiene los cuatro porcentajes esperados");
      const valor = porcentaje(str);
      comprueba(valor == null || valor <= 100, "hay un porcentaje fuera de rango");
      valores.push(valor);
      if (valores.length === 4) {
        filas.push([limpia(etiqueta.join(" ")), valores[3]]);
        etiqueta = [];
        valores = [];
      }
    }
    comprueba(!etiqueta.length && !valores.length, "la página termina en mitad de una fila");
  }
  throw new Error(activa ? "CIS: falta el final de la tabla de problemas" : "CIS: no se encuentra la pregunta de los tres problemas");
}

export async function extraerBarometroCis(bytes) {
  const fichero = Buffer.from(bytes);
  comprueba(fichero.subarray(0, 5).toString() === "%PDF-" && /%%EOF\s*$/.test(fichero.subarray(-512).toString("latin1")), "el PDF está incompleto o no es un PDF");
  let paginas;
  let modificadoPdf;
  try {
    paginas = await readPdf(new Uint8Array(fichero), { soloTexto: true, validaMetadatos: (metadatos) => {
      compruebaMetadatos(metadatos);
      if (metadatos.info.ModDate) {
        comprueba(FECHA_PDF.test(metadatos.info.ModDate), "no se reconoce la fecha de modificación del PDF");
        modificadoPdf = metadatos.info.ModDate;
      }
    } });
  } catch (error) {
    if (error.message.startsWith("CIS:")) throw error;
    throw new Error("CIS: no se puede leer el PDF completo");
  }
  return { ...leerPreguntaCis(paginas), ...(modificadoPdf && { modificadoPdf }) };
}

/** Los datos que se guardan llevan la procedencia y la fecha de la ficha original. */
export function validarBarometroCis(dato) {
  const fecha = (v) => typeof v === "string" && /^20\d\d-\d\d-\d\d$/.test(v) && Date.parse(v) && new Date(v).toISOString().slice(0, 10) === v;
  comprueba(PERIODICIDAD.test(dato?.mes) && dato.ficha === fichaBarometroCis(dato.mes) && /^\d{4}$/.test(dato.estudio), "grabación sin identificación del estudio");
  urlDocumento(dato.pdf, dato.estudio, "pdf");
  comprueba(fecha(dato.inicio) && (dato.fin == null || fecha(dato.fin) && dato.fin >= dato.inicio), "grabación sin fechas válidas de estudio");
  comprueba((dato.actualizado == null || typeof dato.actualizado === "string" && Number.isFinite(Date.parse(dato.actualizado))) && (dato.licencia == null || dato.licencia === LICENCIA), "grabación sin información válida de reutilización");
  comprueba(dato.modificadoPdf == null || typeof dato.modificadoPdf === "string" && FECHA_PDF.test(dato.modificadoPdf), "grabación con fecha de modificación del PDF inválida");
  comprueba(typeof dato.recodificada === "boolean" && typeof dato.columnasRecodificadas === "boolean" && Number.isInteger(dato.muestra) && dato.muestra > 0, "grabación sin tamaño de la muestra");
  comprueba(Array.isArray(dato.filas) && dato.filas.length >= 20 && dato.filas.every((f) => Array.isArray(f) && f.length === 2 && typeof f[0] === "string" && f[0].trim() && (f[1] === null || Number.isFinite(f[1]) && f[1] >= 0 && f[1] <= 100)) && new Set(dato.filas.map(([nombre]) => nombre)).size === dato.filas.length, "grabación con filas incompletas o repetidas");
  return dato;
}

export function leerBarometroGrabado(bytes) {
  let dato;
  try { dato = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("CIS: grabación JSON incompleta"); }
  return validarBarometroCis(dato);
}
