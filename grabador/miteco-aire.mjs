// Reducción en memoria y lectura de la evaluación anual de calidad del aire del MITECO (OD-57).
// Los libros .xlsx oficiales del Ministerio (evaluación por estación y metainformación de estaciones)
// llevan el nombre de una persona en sus propiedades internas (docProps/*). Aquí se leen en memoria
// abriendo únicamente xl/workbook.xml, las relaciones, sharedStrings.xml y las hojas de tablas; nunca
// se leen docProps ni comentarios de autoría, ni se guarda en disco el fichero original ni la dirección
// postal de las estaciones.
import { strFromU8, unzipSync } from "fflate";

export const MITECO_BASE = "https://www.miteco.gob.es";
export const PAGINA_DATOS_AIRE =
  `${MITECO_BASE}/es/calidad-y-evaluacion-ambiental/temas/atmosfera-y-calidad-del-aire/evaluacion-y-datos-de-calidad-del-aire/datos.html`;
export const PAGINA_HISTORICO_AIRE =
  `${MITECO_BASE}/es/calidad-y-evaluacion-ambiental/temas/atmosfera-y-calidad-del-aire/evaluacion-y-datos-de-calidad-del-aire/datos/historico_calidad_aire.html`;
export const AVISO_MITECO = `${MITECO_BASE}/es/atencion-al-ciudadano/aviso-legal.html`;

export const FUENTE_AIRE_EVAL = "miteco-aire-evaluacion";
export const FUENTE_AIRE_ESTACIONES = "miteco-aire-estaciones";

// Enlaces en datos.html y en datos-oficiales-<año>.html.
export const ENLACE_EVALUACION = /href="([^"]*evaluacion_calidad_aire_espa(?:%C3%B1|%c3%b1|ñ|n)a_\d{4}[^"]*\.xlsx)"/i;
export const ENLACES_ESTACIONES = [
  /href="([^"]*\/datos\/datos-oficiales-\d{4}\.html)"/i,
  /href="([^"]*Metainformaci(?:%C3%B3|%c3%b3|ó|o)n_\d{4}[^"]*\.xlsx)"/i,
];

const comprueba = (ok, mensaje) => {
  if (!ok) throw new Error(`MITECO aire: ${mensaje}`);
};

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decodificaXml(texto) {
  return texto.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, ent) => {
    if (ent[0] === "#") {
      const code = ent[1].toLowerCase() === "x" ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    }
    return ENTIDADES[ent.toLowerCase()] ?? "";
  });
}

const limpia = (texto) => String(texto ?? "").replace(/\s+/g, " ").trim();

/** Limpia mojibake ocasional en etiquetas conocidas de MITECO (p. ej. «campaÃ±as» en 2024). */
function normalizaTipoEval(texto) {
  const s = limpia(texto).replace(/Ã±/g, "ñ").replace(/Ã³/g, "ó").replace(/Ã¡/g, "á").replace(/Ã©/g, "é").replace(/Ã­/g, "í").replace(/Ãº/g, "ú");
  return s.toLowerCase();
}

/** Limpia ruido binario de coma flotante (p. ej. 2.2000000000000002 → 2.2). */
function numeroLimpio(raw, decimales = null) {
  if (raw === undefined || raw === null) return null;
  const t = String(raw).trim();
  if (!t) return null;
  const n = Number(t.replace(",", "."));
  if (!Number.isFinite(n)) return null;
  if (decimales !== null) {
    const f = 10 ** decimales;
    return Math.round(n * f) / f;
  }
  return Number(n.toPrecision(12));
}

/** Descomprime en memoria SOLO el libro y sus hojas, sin tocar nunca docProps/*. */
function abrirLibroSeguro(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  comprueba(u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b, "el fichero no es un libro .xlsx válido");
  let zip;
  try {
    zip = unzipSync(u8, {
      filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/i.test(f.name),
    });
  } catch {
    throw new Error("MITECO aire: el libro .xlsx está dañado o incompleto");
  }
  const claveDe = (buscada) => Object.keys(zip).find((k) => k.toLowerCase() === buscada.toLowerCase());
  const leeXml = (ruta) => {
    const k = claveDe(ruta);
    return k ? strFromU8(zip[k]) : null;
  };
  const wbXml = leeXml("xl/workbook.xml");
  const relsXml = leeXml("xl/_rels/workbook.xml.rels");
  comprueba(wbXml && relsXml, "faltan workbook.xml o sus relaciones en el .xlsx");

  const relMap = new Map();
  for (const m of relsXml.matchAll(/<Relationship\b([^>]+)\/?>/g)) {
    const attrs = m[1];
    const id = /Id="([^"]+)"/.exec(attrs)?.[1];
    const target = /Target="([^"]+)"/.exec(attrs)?.[1];
    if (id && target) relMap.set(id, target.replace(/^\/+/, "").replace(/^xl\//i, ""));
  }

  const hojas = [];
  for (const m of wbXml.matchAll(/<sheet\b([^>]+)\/?>/g)) {
    const attrs = m[1];
    const nombre = decodificaXml(/name="([^"]+)"/.exec(attrs)?.[1] ?? "");
    const rId = /r:id="([^"]+)"/.exec(attrs)?.[1];
    const target = rId ? relMap.get(rId) : null;
    if (nombre && target) hojas.push({ nombre, ruta: `xl/${target}` });
  }
  comprueba(hojas.length > 0, "el libro .xlsx no contiene hojas");

  const shared = [];
  const ssXml = leeXml("xl/sharedStrings.xml");
  if (ssXml) {
    for (const m of ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
      let texto = "";
      for (const t of m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) texto += decodificaXml(t[1]);
      shared.push(texto);
    }
  }

  function leerHoja(ruta) {
    const xml = leeXml(ruta);
    comprueba(xml, "falta una hoja declarada en el libro .xlsx");
    const filas = [];
    for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const fila = {};
      let tieneAlgo = false;
      for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cm[1];
        const cuerpo = cm[2] ?? "";
        const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1];
        if (!ref) continue;
        const tipo = /\bt="([^"]+)"/.exec(attrs)?.[1];
        let valor = "";
        if (tipo === "s") {
          const idx = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
          if (idx !== undefined) valor = shared[Number(idx)] ?? "";
        } else if (tipo === "inlineStr") {
          for (const t of cuerpo.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) valor += decodificaXml(t[1]);
        } else {
          const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
          if (v !== undefined) valor = tipo === "str" ? decodificaXml(v) : v;
        }
        if (valor !== "") {
          fila[ref] = valor;
          tieneAlgo = true;
        }
      }
      if (tieneAlgo) filas.push(fila);
    }
    return filas;
  }

  return { hojas, leerHoja };
}

function mapaCabecera(fila) {
  const mapa = new Map();
  for (const [col, nombre] of Object.entries(fila ?? {})) {
    const clave = limpia(nombre).toUpperCase();
    if (clave) mapa.set(clave, col);
  }
  return mapa;
}

const colDe = (mapa, ...nombres) => {
  for (const n of nombres) {
    const c = mapa.get(n.toUpperCase());
    if (c) return c;
  }
  return null;
};

/** Extrae el resumen oficial por zonas de la pestaña `<año>_resumen`. */
function parsearResumenZonas(filas) {
  const tablas = [];
  const notas = [];
  let contaminanteActual = "";
  let bloque = null;
  for (const fila of filas) {
    const b = limpia(fila.B ?? "");
    const c = limpia(fila.C ?? "");
    const d = limpia(fila.D ?? "");
    const e = limpia(fila.E ?? "");
    if (!b && !c && !d && !e) continue;
    if (/^\(\*+\):/.test(b)) {
      notas.push(b);
      continue;
    }
    if (/^Contaminante$/i.test(b)) {
      bloque = /^Total zonas$/i.test(d) ? "vl" : "vo";
      contaminanteActual = "";
      continue;
    }
    if (!bloque) continue;
    if (bloque === "vl") {
      if (b) contaminanteActual = b;
      const total = numeroLimpio(d, 0);
      if (contaminanteActual && total !== null) {
        tablas.push([contaminanteActual, c || "Anual", "VL", total, e || "0"]);
      }
    } else {
      const total = numeroLimpio(c, 0);
      if (b && total !== null) {
        tablas.push([b, "Anual", "VO", total, d || "0"]);
      }
    }
  }
  return { filas: tablas, notas };
}

/**
 * Reduce en memoria el libro oficial `evaluacion_calidad_aire_españa_<año>.xlsx` a un JSON
 * estable y libre de propiedades personales o comentarios de autoría.
 */
export function reducirEvaluacionAire(bytes, { minimoEstaciones = 100 } = {}) {
  const { hojas, leerHoja } = abrirLibroSeguro(bytes);
  const hojaEval = hojas.find((h) => /^C_F_Reg_eval$/i.test(limpia(h.nombre)));
  comprueba(hojaEval, "no se encuentra la hoja C_F_Reg_eval");

  const hojaResumen = hojas.find((h) => /^(20\d\d)_resumen$/i.test(limpia(h.nombre)));
  const hojaAno = hojas.find((h) => /^(20\d\d)$/.test(limpia(h.nombre)));
  const hojaDesc = hojas.find((h) => /^Descuentos_(20\d\d)$/i.test(limpia(h.nombre)));
  const anoTexto =
    /^(20\d\d)_resumen$/i.exec(limpia(hojaResumen?.nombre ?? ""))?.[1] ??
    /^(20\d\d)$/.exec(limpia(hojaAno?.nombre ?? ""))?.[1] ??
    /^Descuentos_(20\d\d)$/i.exec(limpia(hojaDesc?.nombre ?? ""))?.[1];
  const ano = Number(anoTexto);
  comprueba(Number.isInteger(ano) && ano >= 2000 && ano <= 2100, "no se reconoce el año de evaluación en las hojas del libro");

  const filasEval = leerHoja(hojaEval.ruta);
  comprueba(filasEval.length >= 2, "la hoja C_F_Reg_eval no trae filas de datos");
  const cab = mapaCabecera(filasEval[0]);

  const cCcaa = colDe(cab, "CCAA");
  const cZona = colDe(cab, "CODIGO_ZONA");
  const cMag = colDe(cab, "MAGNITUD");
  const cEoi = colDe(cab, "EOI_STATION_CODE");
  const cTipoEval = colDe(cab, "TIPO_EVAL");
  const cPunto = colDe(cab, "PUNTO_MUESTREO");
  const cVl = colDe(cab, "VALOR_LEGISLADO");
  const cEst = colDe(cab, "ESTADISTICO");
  const cValor = colDe(cab, "VALOR");
  const cSit = colDe(cab, "SIT");
  const cSitu = colDe(cab, "SITUACION");
  const cPdatos = colDe(cab, "P_DATOS");
  const cEstacion = colDe(cab, "ESTACION");
  const cTipoEsta = colDe(cab, "TIPO_ESTA");
  const cNombreZona = colDe(cab, "NOMBRE_ZONA");
  const cSuperacion = colDe(cab, "SUPERACION");

  comprueba(
    cCcaa && cZona && cMag && cEoi && cTipoEval && cPunto && cVl && cEst && cValor && cSitu && cPdatos && cEstacion && cTipoEsta && cNombreZona,
    "han cambiado las columnas de la hoja C_F_Reg_eval",
  );

  const mediciones = [];
  const estaciones = new Set();
  for (let i = 1; i < filasEval.length; i++) {
    const f = filasEval[i];
    const eoi = limpia(f[cEoi] ?? "");
    if (!eoi) continue; // Filas de modelos/estimación objetiva sin estación concreta.
    const mag = limpia(f[cMag] ?? "");
    const vl = limpia(f[cVl] ?? "");
    const est = limpia(f[cEst] ?? "");
    comprueba(mag && vl && est, `fila ${i + 1} de C_F_Reg_eval sin magnitud, valor legislado o estadístico`);

    const valorRaw = f[cValor];
    const valor = numeroLimpio(valorRaw);
    comprueba(valorRaw === undefined || valorRaw === "" || (valor !== null && valor >= 0), `valor no numérico o negativo en fila ${i + 1} de C_F_Reg_eval`);

    const pRaw = f[cPdatos];
    const pDatos = numeroLimpio(pRaw, 2);
    comprueba(pRaw === undefined || pRaw === "" || (pDatos !== null && pDatos >= 0 && pDatos <= 100.01), `porcentaje de datos fuera de rango en fila ${i + 1} de C_F_Reg_eval`);

    const sit = cSit ? limpia(f[cSit] ?? "") : "";
    const situ = limpia(f[cSitu] ?? "");
    const superacion = cSuperacion ? limpia(f[cSuperacion] ?? "") : "";

    estaciones.add(eoi);
    mediciones.push([
      eoi,
      limpia(f[cEstacion] ?? ""),
      limpia(f[cCcaa] ?? ""),
      limpia(f[cZona] ?? ""),
      limpia(f[cNombreZona] ?? ""),
      limpia(f[cTipoEsta] ?? ""),
      mag,
      vl,
      est,
      normalizaTipoEval(f[cTipoEval] ?? ""),
      limpia(f[cPunto] ?? ""),
      valor,
      pDatos,
      sit,
      situ,
      superacion,
    ]);
  }

  comprueba(estaciones.size >= minimoEstaciones, `el libro de evaluación trae muy pocas estaciones (${estaciones.size} frente al mínimo de ${minimoEstaciones})`);

  mediciones.sort((a, b) =>
    a[0].localeCompare(b[0]) ||
    a[6].localeCompare(b[6]) ||
    a[7].localeCompare(b[7]) ||
    a[10].localeCompare(b[10]) ||
    a[3].localeCompare(b[3]) ||
    a[9].localeCompare(b[9]),
  );

  const descuentos = [];
  if (hojaDesc) {
    const filasDesc = leerHoja(hojaDesc.ruta);
    if (filasDesc.length >= 2) {
      const dc = mapaCabecera(filasDesc[0]);
      const dEoi = colDe(dc, "COD_EUROPEO");
      const dMag = colDe(dc, "MAGNI", "MAGNITUD");
      const dPunto = colDe(dc, "PUNTO_MUESTREO");
      const dN = colDe(dc, "N_DATOS");
      const dNv = colDe(dc, "N_DATOS_V");
      const dMed = colDe(dc, "MEDIA");
      const dMedD = colDe(dc, "MEDIA_DESC");
      const dSup = colDe(dc, "SUP_50", "SUP50");
      const dSupD = colDe(dc, "SUP_50_DESC", "SUP50_DESC");
      comprueba(dEoi && dMag && dPunto && dMed && dMedD && dSup && dSupD, "han cambiado las columnas de la hoja de descuentos");
      for (let i = 1; i < filasDesc.length; i++) {
        const f = filasDesc[i];
        const eoi = limpia(f[dEoi] ?? "");
        if (!eoi) continue;
        descuentos.push([
          eoi,
          limpia(f[dMag] ?? ""),
          limpia(f[dPunto] ?? ""),
          dN ? numeroLimpio(f[dN], 0) : null,
          dNv ? numeroLimpio(f[dNv], 0) : null,
          numeroLimpio(f[dMed]),
          numeroLimpio(f[dMedD]),
          numeroLimpio(f[dSup], 0),
          numeroLimpio(f[dSupD], 0),
        ]);
      }
      descuentos.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]));
    }
  }

  const resumenZonas = hojaResumen ? parsearResumenZonas(leerHoja(hojaResumen.ruta)) : { filas: [], notas: [] };

  return `${JSON.stringify({ version: 1, ano, resumenZonas, mediciones, descuentos })}\n`;
}

/**
 * Reduce en memoria `Metainformación_<año>.xlsx` a la tabla pública de estaciones con sus
 * coordenadas y clasificación, descartando propiedades de archivo y la dirección postal.
 */
export function reducirEstacionesAire(bytes, { minimoEstaciones = 100 } = {}) {
  const { hojas, leerHoja } = abrirLibroSeguro(bytes);
  const hojaMeta = hojas.find((h) => /^METAINFORMACI[ÓO]N_(20\d\d)$/i.test(limpia(h.nombre)));
  comprueba(hojaMeta, "no se encuentra la hoja METAINFORMACIÓN_<año>");
  const ano = Number(/^METAINFORMACI[ÓO]N_(20\d\d)$/i.exec(limpia(hojaMeta.nombre))[1]);
  comprueba(Number.isInteger(ano) && ano >= 2000 && ano <= 2100, "no se reconoce el año en METAINFORMACIÓN");

  const filas = leerHoja(hojaMeta.ruta);
  comprueba(filas.length >= 2, "la hoja de metainformación no trae estaciones");
  const cab = mapaCabecera(filas[0]);

  const cEoi = colDe(cab, "COD_ESTACION_DEM");
  const cNombre = colDe(cab, "NOMBRE");
  const cCcaa = colDe(cab, "N_CCAA");
  const cProv = colDe(cab, "N_PROVINCIA");
  const cMun = colDe(cab, "N_MUNICIPIO");
  const cLat = colDe(cab, "LATITUD_G");
  const cLon = colDe(cab, "LONGITUD_G");
  const cAlt = colDe(cab, "ALTITUD");
  const cTipo = colDe(cab, "TIPO_ESTACION");
  const cArea = colDe(cab, "TIPO_AREA");
  const cEst = colDe(cab, "EST");
  const cRed = colDe(cab, "N_RED");

  comprueba(
    cEoi && cNombre && cCcaa && cProv && cMun && cLat && cLon && cTipo && cArea && cEst,
    "han cambiado las columnas de la hoja de metainformación de estaciones",
  );

  const porEoi = new Map();
  for (let i = 1; i < filas.length; i++) {
    const f = filas[i];
    const eoi = limpia(f[cEoi] ?? "");
    if (!eoi) continue;
    const lat = numeroLimpio(f[cLat], 5);
    const lon = numeroLimpio(f[cLon], 5);
    comprueba(lat !== null && lon !== null && lat >= 27 && lat <= 44.5 && lon >= -19 && lon <= 5, `coordenadas fuera de rango en fila ${i + 1} de metainformación`);
    const altitud = cAlt ? numeroLimpio(f[cAlt], 0) : null;
    porEoi.set(eoi, [
      eoi,
      limpia(f[cNombre] ?? ""),
      limpia(f[cCcaa] ?? ""),
      limpia(f[cProv] ?? ""),
      limpia(f[cMun] ?? ""),
      lat,
      lon,
      altitud,
      limpia(f[cTipo] ?? ""),
      limpia(f[cArea] ?? ""),
      limpia(f[cEst] ?? ""),
      cRed ? limpia(f[cRed] ?? "") : "",
    ]);
  }

  const estaciones = [...porEoi.values()].sort((a, b) => a[0].localeCompare(b[0]));
  comprueba(estaciones.length >= minimoEstaciones, `la metainformación trae muy pocas estaciones (${estaciones.length} frente al mínimo de ${minimoEstaciones})`);

  return `${JSON.stringify({ version: 1, ano, estaciones })}\n`;
}

/** Valida y lee el extracto JSON guardado de la evaluación anual. */
export function leerEvaluacionReducida(bytes) {
  let dato;
  try {
    dato = JSON.parse(typeof bytes === "string" ? bytes : new TextDecoder().decode(bytes));
  } catch {
    throw new Error("MITECO aire: extracto de evaluación JSON incompleto");
  }
  comprueba(dato?.version === 1 && Number.isInteger(dato.ano) && dato.ano >= 2000 && dato.ano <= 2100, "extracto de evaluación sin año válido");
  comprueba(Array.isArray(dato.mediciones) && dato.mediciones.length > 0, "extracto de evaluación sin mediciones");
  comprueba(Array.isArray(dato.descuentos), "extracto de evaluación sin tabla de descuentos");
  return dato;
}

/** Valida y lee el extracto JSON guardado de la metainformación de estaciones. */
export function leerEstacionesReducidas(bytes) {
  let dato;
  try {
    dato = JSON.parse(typeof bytes === "string" ? bytes : new TextDecoder().decode(bytes));
  } catch {
    throw new Error("MITECO aire: extracto de estaciones JSON incompleto");
  }
  comprueba(dato?.version === 1 && Number.isInteger(dato.ano) && dato.ano >= 2000 && dato.ano <= 2100, "extracto de estaciones sin año válido");
  comprueba(Array.isArray(dato.estaciones) && dato.estaciones.length > 0, "extracto de estaciones vacío");
  return dato;
}

/** Lector para el comparador de la caja negra (`grabador/lectores.mjs`): evaluación por estación. */
export function compararEvaluacionAire(bytes) {
  const { ano, mediciones, descuentos } = leerEvaluacionReducida(bytes);
  const periodo = String(ano);
  const descPorPunto = new Map();
  for (const d of descuentos) descPorPunto.set(`${d[0]}|${d[1]}|${d[2]}`, d);

  const filas = new Map();
  const rotulos = new Map();
  for (const row of mediciones) {
    const [eoi, estacion, , , , , mag, vl, , tipoEval, punto, valor, pDatos, , situ, superacion] = row;
    const clave = JSON.stringify([eoi, punto, mag, vl]);
    // Si un mismo punto evalúa varias zonas vecinas, conservar la mejor clasificación (fija / mayor captura).
    const desc = mag === "PM10" ? descPorPunto.get(`${eoi}|${mag}|${punto}`) : null;
    const valorDesc = desc ? (vl === "VLD" ? desc[8] : vl === "VLA" ? desc[6] : null) : null;
    const prioridad = (tipoEval === "mediciones fijas" ? 2 : 0) + (pDatos ?? -1) / 1000;
    const previa = filas.get(clave);
    if (previa && previa._p >= prioridad) continue;
    const entrada = [[valor, pDatos, situ || null, superacion || null, valorDesc], periodo, "definitivo", false];
    entrada._p = prioridad;
    filas.set(clave, entrada);
    rotulos.set(clave, `${estacion || eoi} (${eoi}), ${mag} ${vl}`);
  }
  for (const entrada of filas.values()) delete entrada._p;
  return {
    filas,
    columnas: ["valor", "% datos", "situación", "superación", "tras descuento"],
    rotulos,
  };
}

/** Lector para el comparador de la caja negra (`grabador/lectores.mjs`): catálogo de estaciones. */
export function compararEstacionesAire(bytes) {
  const { ano, estaciones } = leerEstacionesReducidas(bytes);
  const periodo = String(ano);
  const filas = new Map();
  const rotulos = new Map();
  for (const [eoi, nombre, , prov, mun, lat, lon, , tipo, area] of estaciones) {
    filas.set(eoi, [[nombre, mun, prov, tipo, area, lat, lon], periodo, "definitivo", false]);
    rotulos.set(eoi, `${nombre} (${eoi})`);
  }
  return {
    filas,
    columnas: ["nombre", "municipio", "provincia", "tipo", "área", "latitud", "longitud"],
    rotulos,
    foto: true,
    bajas: true,
  };
}
