// Resúmenes mensuales de violencia contra las mujeres del Ministerio de Igualdad (OD-126).
// El PDF oficial lleva el nombre de una persona en sus propiedades: se lee en memoria y solo se guarda
// un extracto JSON determinista con las cifras agregadas, sin leer ni copiar sus metadatos.
import { readPdf } from "./opendata/pdf.mjs";

export const IGUALDAD_BASE = "https://violenciagenero.igualdad.gob.es";
export const IGUALDAD_BOLETINES = `${IGUALDAD_BASE}/violenciaencifras/boletines/mensuales/`;
export const IGUALDAD_AVISO = `${IGUALDAD_BASE}/avisoLegal/home.htm`;
export const IGUALDAD_TELEFONO016 = `${IGUALDAD_BASE}/informacion-3/recursos/telefono016/`;
export const FUENTE_IGUALDAD = "igualdad-violencia-genero";
export const CITA_IGUALDAD = "Origen de los datos: Ministerio de Igualdad.";

export const MESES_IGUALDAD = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const PERIODICIDAD = /^20\d\d-(?:0[1-9]|1[0-2])$/;
const MES_RE = MESES_IGUALDAD.join("|");
const PALABRAS = new Map([
  ["cero", 0], ["ningun", 0], ["ninguna", 0], ["ninguno", 0],
  ["un", 1], ["uno", 1], ["una", 1], ["dos", 2], ["tres", 3], ["cuatro", 4], ["cinco", 5],
  ["seis", 6], ["siete", 7], ["ocho", 8], ["nueve", 9], ["diez", 10], ["once", 11], ["doce", 12],
  ["trece", 13], ["catorce", 14], ["quince", 15], ["dieciseis", 16], ["diecisiete", 17], ["dieciocho", 18], ["diecinueve", 19],
  ["veinte", 20], ["veintiun", 21], ["veintiuno", 21], ["veintiuna", 21], ["veintidos", 22], ["veintitres", 23], ["veinticuatro", 24],
  ["veinticinco", 25], ["veintiseis", 26], ["veintisiete", 27], ["veintiocho", 28], ["veintinueve", 29],
  ["treinta", 30], ["cuarenta", 40], ["cincuenta", 50], ["sesenta", 60], ["setenta", 70], ["ochenta", 80], ["noventa", 90],
  ["cien", 100], ["ciento", 100],
]);

const comprueba = (ok, que) => { if (!ok) throw new Error(`Igualdad: ${que}`); };
const normaliza = (texto) =>
  String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").trim();

/** Número entero escrito con puntos de miles o con letra («1.392», «seis», «ninguna»). */
function numeroDe(texto) {
  const t = normaliza(texto).replace(/\./g, "");
  if (/^\d+$/.test(t)) return Number(t);
  const palabras = normaliza(texto).split(" ");
  if (palabras.length === 1) return PALABRAS.get(palabras[0]) ?? null;
  if (palabras.length === 3 && palabras[1] === "y") {
    const [decena, , unidad] = palabras.map((p) => PALABRAS.get(p));
    return decena && decena >= 30 && unidad && unidad <= 9 ? decena + unidad : null;
  }
  return null;
}

function textoDePaginas(paginas) {
  return (paginas ?? []).map((pagina) => {
    const textos = [...(pagina?.texts ?? [])].filter((t) =>
      // El número de página va solo, centrado al pie (y0 ≈ 782 en estos PDFs).
      !(Number.isFinite(t.y0) && t.y0 >= 775 && t.y0 <= 790 && /^\d{1,2}$/.test(String(t.str).trim()))
    );
    if (textos.every((t) => Number.isFinite(t.y0) && Number.isFinite(t.x0))) {
      textos.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    }
    return textos.map((t) => t.str).join(" ");
  }).join(" ");
}

/** Los enlaces a las páginas de cada año del índice de boletines mensuales, solo del dominio oficial. */
export function listarPaginasIgualdad(html) {
  const porAno = new Map();
  for (const [, href, texto] of String(html ?? "").matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const m = /Boletines Estad[íi]sticos Mensuales A[ñn]o\s+(20\d\d)/i.exec(texto.replace(/<[^>]+>/g, " "));
    if (!m) continue;
    let url;
    try { url = new URL(href.replaceAll("&amp;", "&"), IGUALDAD_BOLETINES); } catch { continue; }
    if (url.origin !== IGUALDAD_BASE) continue;
    if (!/^\/violenciaencifras\/boletines\/mensuales\/[^/]+\/$/.test(url.pathname)) continue;
    if (url.pathname === new URL(IGUALDAD_BOLETINES).pathname) continue;
    porAno.set(Number(m[1]), url.href);
  }
  const lista = [...porAno].map(([ano, url]) => ({ ano, url })).sort((a, b) => a.ano - b.ano);
  comprueba(lista.length > 0, "no se encuentran las páginas anuales de boletines");
  return lista;
}

/** Los resúmenes «Principales_datos_<Mes>_<año>.pdf» enlazados en la página de un año. */
export function listarResumenesIgualdad(html, ano) {
  comprueba(Number.isInteger(ano) && ano >= 2007 && ano <= 2100, "año de boletín inválido");
  const porMes = new Map();
  for (const [, href, texto] of String(html ?? "").matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (!/principales[_ ]datos/i.test(href)) continue;
    let url;
    try { url = new URL(href.replaceAll("&amp;", "&"), IGUALDAD_BOLETINES); } catch { continue; }
    if (url.origin !== IGUALDAD_BASE) continue;
    if (!/^\/wp-content\/uploads\/Principales_datos_[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+_20\d\d\.pdf$/i.test(url.pathname)) continue;
    const m = /Principales_datos_([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)_(20\d\d)\.pdf$/i.exec(url.pathname);
    if (!m) continue;
    const mes = MESES_IGUALDAD.indexOf(normaliza(m[1]));
    if (mes < 0 || Number(m[2]) !== ano) continue;
    const textoLimpio = texto.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    comprueba(!textoLimpio || /principales datos/i.test(textoLimpio), "enlace de resumen sin rótulo esperado");
    porMes.set(mes + 1, { mes: `${ano}-${String(mes + 1).padStart(2, "0")}`, url: url.href });
  }
  return [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

/**
 * Para `fuente.prepara`: lee el índice, prueba la página del último año y, si aún no tiene resúmenes
 * (por ejemplo, un año recién empezado), la anterior. Devuelve el último resumen enlazado.
 */
export async function prepararResumenIgualdad(leePagina) {
  const paginas = listarPaginasIgualdad(await leePagina(IGUALDAD_BOLETINES)).sort((a, b) => b.ano - a.ano);
  for (const pagina of paginas.slice(0, 2)) {
    const resumenes = listarResumenesIgualdad(await leePagina(pagina.url), pagina.ano);
    if (resumenes.length) {
      const ultimo = resumenes.at(-1);
      return { pdf: ultimo.url, mes: ultimo.mes };
    }
  }
  throw new Error("Igualdad: no hay ningún resumen mensual enlazado en los dos últimos años");
}

function tituloDe(texto) {
  const m = new RegExp(`principales datos sobre violencia (?:de genero|contra las mujeres)\\.?\\s+(${MES_RE})\\s+(20\\d\\d)`).exec(texto);
  comprueba(m, "no se reconoce el título con el mes del boletín");
  const mes = MESES_IGUALDAD.indexOf(m[1]) + 1;
  return { mes: `${m[2]}-${String(mes).padStart(2, "0")}`, mesIdx: mes, ano: Number(m[2]), mesNombre: m[1] };
}

function cifraVictimas(seccionVictimas, titulo) {
  const { mesNombre, ano, mes } = titulo;
  const total = new RegExp(`entre el 1 de enero de 2003 y el \\d{1,2} de (${MES_RE}) de (20\\d\\d) ha sido de ([\\d.]+)`).exec(seccionVictimas);
  comprueba(total, "falta el total de víctimas desde 2003");
  comprueba(total[2] === String(ano) && total[1] === mesNombre, "la fecha del total desde 2003 no coincide con el boletín");
  const desde2003 = numeroDe(total[3]);
  comprueba(desde2003 != null, "el total de víctimas desde 2003 no es un número");

  const verbos = "se ha cometido|se han cometido|ha sido asesinada|han sido asesinadas";
  const numeral = "([a-z]+(?: y [a-z]+)?|\\d{1,3}(?:\\.\\d{3})*|\\d+)";
  const anoCumulado = new RegExp(`desde el 1 de enero (?:y )?hasta el \\d{1,2} de ${mesNombre} (?:del ano |del |de )?${ano},? (?:${verbos}) ${numeral} (feminicidios?|mujeres)`).exec(seccionVictimas);
  comprueba(anoCumulado, "falta la cifra acumulada del año de víctimas");
  const anoValor = numeroDe(anoCumulado[1]);
  comprueba(anoValor != null, "la cifra acumulada del año no es un número");
  // Enero puede venir sin línea propia del mes: el acumulado desde el 1 de enero es exactamente el mes.
  const mesLinea = new RegExp(`durante (?:el mes de )?${mesNombre} de ${ano},? (?:${verbos}) ${numeral} (feminicidios?|mujeres)`).exec(seccionVictimas);
  let mesValor = mesLinea ? numeroDe(mesLinea[1]) : null;
  if (mesLinea) comprueba(mesValor != null, "la cifra del mes de víctimas no es un número");
  else if (titulo.mesIdx === 1) mesValor = anoValor;
  else comprueba(false, "falta la cifra del mes de víctimas");
  return { mes: mesValor, ano: anoValor, desde2003 };
}

function cifraLlamadas(seccionLlamadas, titulo) {
  const { mesNombre, ano } = titulo;
  const total = /septiembre de 2007.*?se han recibido ([\d.]+) llamadas pertinentes/.exec(seccionLlamadas);
  comprueba(total, "falta el total de llamadas desde 2007");
  const desde2007 = numeroDe(total[1]);
  const mes = new RegExp(`durante (?:el mes de )?${mesNombre} de ${ano} se han (?:recibido|atendido) ([\\d.]+) llamadas pertinentes`).exec(seccionLlamadas);
  comprueba(mes, "falta la cifra del mes de llamadas");
  return { mes: numeroDe(mes[1]), desde2007 };
}

function cifraAtenpro(seccionAtenpro, titulo) {
  const { mesNombre, ano } = titulo;
  const total = new RegExp(`desde 2005 y hasta el \\d{1,2} de ${mesNombre} de ${ano} ha sido de ([\\d.]+)`).exec(seccionAtenpro);
  comprueba(total, "falta el total de altas de ATENPRO desde 2005");
  const altas = new RegExp(`durante el mes de ${mesNombre} de ${ano} se han registrado ([\\d.]+) altas`).exec(seccionAtenpro);
  comprueba(altas, "falta la cifra de altas del mes de ATENPRO");
  const bajas = new RegExp(`en cuanto a las bajas,? durante el mes de ${mesNombre} de ${ano} se han registrado ([\\d.]+)`).exec(seccionAtenpro);
  comprueba(bajas, "falta la cifra de bajas del mes de ATENPRO");
  const activas = new RegExp(`a \\d{1,2} de ${mesNombre} de ${ano}, el numero de usuarias activas es de ([\\d.]+)`).exec(seccionAtenpro);
  comprueba(activas, "falta la cifra de usuarias activas de ATENPRO");
  return {
    usuariasActivas: numeroDe(activas[1]),
    altasMes: numeroDe(altas[1]),
    bajasMes: numeroDe(bajas[1]),
    altasDesde2005: numeroDe(total[1]),
  };
}

/** Extrae las cifras agregadas de las páginas que devuelve `readPdf`. Acepta la redacción de 2024 y la actual. */
export function leerResumenIgualdad(paginas, { mes } = {}) {
  const texto = normaliza(textoDePaginas(paginas));
  const titulo = tituloDe(texto);
  if (mes != null) comprueba(titulo.mes === mes, `el PDF es de ${titulo.mes} y se esperaba ${mes}`);
  const iVictimas = texto.indexOf("victimas mortales:");
  const iLlamadas = texto.search(/(?:llamadas|consultas) al servicio 016:/);
  const iAtenpro = texto.indexOf("atenpro:", iLlamadas);
  comprueba(iVictimas >= 0 && iLlamadas > iVictimas && iAtenpro > iLlamadas, "faltan secciones del boletín");
  const victimas = cifraVictimas(texto.slice(iVictimas, iLlamadas), titulo);
  const llamadas = cifraLlamadas(texto.slice(iLlamadas, iAtenpro), titulo);
  const finAtenpro = texto.indexOf("dispositivos:", iAtenpro);
  const atenpro = cifraAtenpro(texto.slice(iAtenpro, finAtenpro >= 0 ? finAtenpro : undefined), titulo);
  return { version: 1, mes: titulo.mes, victimas, llamadas, atenpro };
}

/** Valida el extracto que se guarda y que usa la página. */
export function validarResumenIgualdad(dato) {
  const entero = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  comprueba(dato && typeof dato === "object" && dato.version === 1, "extracto sin versión");
  comprueba(typeof dato.mes === "string" && PERIODICIDAD.test(dato.mes) && Number(dato.mes.slice(0, 4)) >= 2007, "extracto con mes inválido");
  const v = dato.victimas, l = dato.llamadas, a = dato.atenpro;
  comprueba(v && entero(v.mes, 0, 100) && entero(v.ano, 0, 1000) && entero(v.desde2003, 100, 10000), "cifras de víctimas fuera de rango");
  comprueba(v.mes <= v.ano && v.ano <= v.desde2003, "las víctimas del mes o del año no cuadran con el total");
  comprueba(l && entero(l.mes, 100, 500_000) && entero(l.desde2007, 100_000, 50_000_000), "cifras de llamadas fuera de rango");
  comprueba(l.mes <= l.desde2007, "las llamadas del mes superan el total desde 2007");
  comprueba(a && entero(a.usuariasActivas, 100, 500_000) && entero(a.altasMes, 0, 100_000) && entero(a.bajasMes, 0, 100_000) && entero(a.altasDesde2005, 10_000, 10_000_000), "cifras de ATENPRO fuera de rango");
  comprueba(a.usuariasActivas <= a.altasDesde2005 && a.altasMes <= a.altasDesde2005 && a.bajasMes <= a.altasDesde2005, "ATENPRO no cuadra con el total de altas");
  return dato;
}

export async function extraerResumenIgualdad(bytes, { mes } = {}) {
  const fichero = Buffer.from(bytes);
  comprueba(fichero.subarray(0, 5).toString() === "%PDF-" && /%%EOF\s*$/.test(fichero.subarray(-512).toString("latin1")), "el PDF está incompleto o no es un PDF");
  let paginas;
  try {
    // Sin validaMetadatos: no se leen ni se imprimen las propiedades del PDF.
    paginas = await readPdf(new Uint8Array(fichero), { soloTexto: true });
  } catch {
    throw new Error("Igualdad: no se puede leer el PDF completo");
  }
  return validarResumenIgualdad(leerResumenIgualdad(paginas, { mes }));
}

/** `fuente.reducir`: devuelve el extracto estable en JSON, sin fecha de descarga ni metadatos. */
export async function reducirResumenIgualdad(bytes, { contexto } = {}) {
  const dato = await extraerResumenIgualdad(bytes, { mes: contexto?.mes });
  return JSON.stringify(dato);
}

export function leerResumenIgualdadGrabado(bytes) {
  let dato;
  try { dato = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("Igualdad: grabación JSON incompleta"); }
  return validarResumenIgualdad(dato);
}
