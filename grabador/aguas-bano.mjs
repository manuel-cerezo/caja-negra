// Extracto en memoria del Informe Nacional de Calidad de Aguas de Baño (Ministerio de Sanidad, OD-63).
// El PDF oficial incluye datos de autoría en sus propiedades y en las páginas iniciales, así que se lee
// exclusivamente en memoria sin consultar sus metadatos y solo se guarda un JSON estable con los datos
// sanitarios oficiales (Anexo I y tablas de resumen y evolución del Anexo III).
import { readPdf } from "./opendata/pdf.mjs";

export const FUENTE_AGUAS_BANO = "sanidad-aguas-bano";
export const PAGINA_AGUAS_BANO = "https://www.sanidad.gob.es/areas/sanidadAmbiental/calidadAguas/aguasBanno/publicaciones/home.htm";
export const ENLACE_AGUAS_BANO = /href="([^"]*informeAguasBanno(20\d\d)\.pdf)"/i;
export const AVISO_SANIDAD = "https://www.sanidad.gob.es/avisoLegal/home.htm";
export const CATEGORIAS_CALIDAD = ["Excelente", "Buena", "Suficiente", "Insuficiente", "Sin Calificar"];

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const CODIGO_PM = /^ES\d{8}([MC])(\d{2})\d{3}[A-ZÑ]{1,2}\d$/;
const CALIDAD_MAPA = new Map([
  ["excelente", "Excelente"],
  ["buena", "Buena"],
  ["suficiente", "Suficiente"],
  ["insuficiente", "Insuficiente"],
  ["sin calificar", "Sin Calificar"],
  ["sin clasificar", "Sin Calificar"],
]);

const COMUNIDADES_CANON = [
  ["andalucia", "Andalucía"],
  ["aragon", "Aragón"],
  ["asturias", "Asturias"],
  ["bale", "Baleares"],
  ["canarias", "Canarias"],
  ["cantabria", "Cantabria"],
  ["castilla y leon", "Castilla y León"],
  ["mancha", "Castilla-La Mancha"],
  ["catalu", "Cataluña"],
  ["valencia", "Comunitat Valenciana"],
  ["extremadura", "Extremadura"],
  ["galicia", "Galicia"],
  ["madrid", "Madrid"],
  ["murcia", "Murcia"],
  ["navarra", "Navarra"],
  ["vasco", "País Vasco"],
  ["rioja", "La Rioja"],
  ["ceuta", "Ceuta"],
  ["melilla", "Melilla"],
];

// Códigos INE de provincia (01..52) con sus variantes habituales en los informes del Ministerio.
export const PROVINCIAS_INE = [
  "Álava", "Albacete", "Alicante", "Almería", "Ávila", "Badajoz", "Islas Baleares", "Barcelona", "Burgos", "Cáceres",
  "Cádiz", "Castellón", "Ciudad Real", "Córdoba", "A Coruña", "Cuenca", "Girona", "Granada", "Guadalajara", "Gipuzkoa",
  "Huelva", "Huesca", "Jaén", "León", "Lleida", "La Rioja", "Lugo", "Madrid", "Málaga", "Murcia", "Navarra", "Ourense",
  "Asturias", "Palencia", "Las Palmas", "Pontevedra", "Salamanca", "Santa Cruz de Tenerife", "Cantabria", "Segovia",
  "Sevilla", "Soria", "Tarragona", "Teruel", "Toledo", "Valencia", "Valladolid", "Bizkaia", "Zamora", "Zaragoza",
  "Ceuta", "Melilla",
];

const ALIAS_PROVINCIA = new Map([
  ["alava", "01"], ["araba", "01"], ["araba/alava", "01"],
  ["albacete", "02"],
  ["alicante", "03"], ["alicante/alacant", "03"], ["alacant", "03"],
  ["almeria", "04"],
  ["avila", "05"],
  ["badajoz", "06"],
  ["islas baleares", "07"], ["illes balears", "07"], ["baleares", "07"],
  ["barcelona", "08"],
  ["burgos", "09"],
  ["caceres", "10"],
  ["cadiz", "11"],
  ["castellon", "12"], ["castellon/castello", "12"], ["castello", "12"],
  ["ciudad real", "13"],
  ["cordoba", "14"],
  ["a coruna", "15"], ["coruna (a)", "15"], ["la coruna", "15"],
  ["cuenca", "16"],
  ["girona", "17"], ["gerona", "17"],
  ["granada", "18"],
  ["guadalajara", "19"],
  ["gipuzkoa", "20"], ["guipuzcoa", "20"],
  ["huelva", "21"],
  ["huesca", "22"],
  ["jaen", "23"],
  ["leon", "24"],
  ["lleida", "25"], ["lerida", "25"],
  ["la rioja", "26"], ["rioja (la)", "26"],
  ["lugo", "27"],
  ["madrid", "28"],
  ["malaga", "29"],
  ["murcia", "30"],
  ["navarra", "31"],
  ["ourense", "32"], ["orense", "32"],
  ["asturias", "33"],
  ["palencia", "34"],
  ["las palmas", "35"], ["palmas (las)", "35"],
  ["pontevedra", "36"],
  ["salamanca", "37"],
  ["santa cruz de tenerife", "38"],
  ["cantabria", "39"],
  ["segovia", "40"],
  ["sevilla", "41"],
  ["soria", "42"],
  ["tarragona", "43"],
  ["teruel", "44"],
  ["toledo", "45"],
  ["valencia", "46"], ["valencia/valencia", "46"],
  ["valladolid", "47"],
  ["bizkaia", "48"], ["vizcaya", "48"],
  ["zamora", "49"],
  ["zaragoza", "50"],
  ["ceuta", "51"],
  ["melilla", "52"],
]);

const comprueba = (ok, que) => {
  if (!ok) throw new Error(`Aguas de baño: ${que}`);
};
const llano = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const limpia = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
const entero = (t) => {
  const s = limpia(t);
  if (s === "-" || s === "–" || s === "—") return 0;
  if (/^(?:\d{1,3}(?:\.\d{3})+|\d+)$/.test(s)) return Number(s.replaceAll(".", ""));
  return null;
};

export function normalizarComunidad(texto) {
  const s = llano(texto);
  const hallada = COMUNIDADES_CANON.find(([pista]) => s.includes(pista));
  return hallada ? hallada[1] : null;
}

export function codigoProvinciaDe(texto) {
  return ALIAS_PROVINCIA.get(llano(texto)) ?? null;
}

export function nombreProvinciaDe(codigo) {
  const idx = Number(codigo) - 1;
  return Number.isInteger(idx) && idx >= 0 && idx < PROVINCIAS_INE.length ? PROVINCIAS_INE[idx] : null;
}

const PROVINCIAS_DE_COMUNIDAD = {
  "Andalucía": ["04", "11", "14", "18", "21", "23", "29", "41"], "Aragón": ["22", "44", "50"], "Asturias": ["33"],
  "Baleares": ["07"], "Canarias": ["35", "38"], "Cantabria": ["39"],
  "Castilla y León": ["05", "09", "24", "34", "37", "40", "42", "47", "49"], "Castilla-La Mancha": ["02", "13", "16", "19", "45"],
  "Cataluña": ["08", "17", "25", "43"], "Comunitat Valenciana": ["03", "12", "46"], "Extremadura": ["06", "10"],
  "Galicia": ["15", "27", "32", "36"], "Madrid": ["28"], "Murcia": ["30"], "Navarra": ["31"], "País Vasco": ["01", "20", "48"],
  "La Rioja": ["26"], "Ceuta": ["51"], "Melilla": ["52"],
};
const COMUNIDAD_DE_PROVINCIA = new Map(Object.entries(PROVINCIAS_DE_COMUNIDAD).flatMap(([c, ps]) => ps.map((p) => [p, c])));

/** La comunidad de una provincia, por su código del INE. */
export function comunidadDeProvincia(codigo) {
  return COMUNIDAD_DE_PROVINCIA.get(codigo) ?? null;
}

/** Agrupa los textos de una página en filas por coordenada vertical (`y0`). */
function filasDe(pagina, tolerancia = 3.2) {
  const filas = [];
  for (const t of pagina.texts ?? []) {
    let fila = filas.find((f) => Math.abs(f.y - t.y0) <= tolerancia);
    if (!fila) {
      fila = { y: t.y0, items: [] };
      filas.push(fila);
    }
    fila.items.push(t);
  }
  filas.sort((a, b) => a.y - b.y);
  for (const f of filas) f.items.sort((a, b) => a.x0 - b.x0);
  return filas;
}

const textoFila = (fila) => limpia(fila.items.map((i) => i.str).join(" "));
const esEncabezadoPie = (fila) => {
  const s = textoFila(fila);
  return fila.y < 60 || fila.y > 780 || /^Informe Nacional de Calidad/i.test(s) || /^P[aá]gina\s+\d+\s+de\s+\d+$/i.test(s);
};

/** Extrae la fecha oficial al pie del informe («Madrid, 31 de julio 2026» → «2026-07-31»). */
function leerFechaInforme(paginas) {
  for (let p = paginas.length - 1; p >= Math.max(0, paginas.length - 3); p--) {
    for (const fila of filasDe(paginas[p])) {
      const m = /Madrid,\s*(\d{1,2})\s+de\s+([a-záéíóúñ]+)(?:\s+de)?\s+(20\d\d)\b/i.exec(textoFila(fila));
      if (!m) continue;
      const mes = MESES.indexOf(m[2].toLowerCase()) + 1;
      if (mes) return `${m[3]}-${String(mes).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    }
  }
  return null;
}

/** Extrae todas las filas de los bloques del Anexo III comprendidas entre `inicioRe` y el siguiente título `Tabla N.`. */
function filasTablaAnexo(paginas, desdePagina, inicioRe) {
  let activa = false;
  const out = [];
  for (let p = desdePagina; p < paginas.length; p++) {
    for (const fila of filasDe(paginas[p])) {
      if (esEncabezadoPie(fila)) continue;
      const linea = textoFila(fila);
      if (!activa) {
        if (inicioRe.test(linea)) activa = true;
        continue;
      }
      if (/^Tabla\s+\d+\./i.test(linea) || /^6\.[45]\./.test(linea)) return out;
      out.push(fila);
    }
  }
  return out;
}

/** Lee Tabla 1 (zonas de baño) o Tabla 9 (puntos de muestreo) por CCAA y provincia. */
function leerTablaTerritorial(filas, etiqueta) {
  comprueba(filas.length > 0, `falta ${etiqueta}`);
  let colM = null, colC = null;
  let provPendiente = null;
  const provincias = [];
  let totales = null;

  for (let i = 0; i < filas.length; i++) {
    const f = filas[i];
    const linea = textoFila(f);
    if (/MAR[IÍ]TIMAS/i.test(linea) && /CONTINENTALES/i.test(linea)) {
      const m = f.items.find((x) => /MAR[IÍ]TIMAS/i.test(x.str));
      const c = f.items.find((x) => /CONTINENTALES/i.test(x.str));
      if (m && c) { colM = m.x0; colC = c.x0; }
      continue;
    }
    if (/^CCAA\b/i.test(linea) || /^N\.º\s+(?:ZB|PMS)/i.test(linea)) continue;

    // Separar columna CCAA (x0 < 170), PROVINCIA (170 <= x0 < 290) y números (x0 >= 290)
    const ccaaTxt = limpia(f.items.filter((x) => x.x0 < 170).map((x) => x.str).join(" "));
    const provTxt = limpia(f.items.filter((x) => x.x0 >= 170 && x.x0 < 290).map((x) => x.str).join(" "));
    const nums = f.items.filter((x) => x.x0 >= 290);

    if (/^TOTALES$/i.test(ccaaTxt)) {
      comprueba(colM != null && colC != null && nums.length >= 2, `fila TOTALES inválida en ${etiqueta}`);
      const mItem = nums.find((x) => Math.abs(x.x0 - colM) < 40);
      const cItem = nums.find((x) => Math.abs(x.x0 - colC) < 40);
      const mar = mItem ? entero(mItem.str) : null;
      const con = cItem ? entero(cItem.str) : null;
      comprueba(mar != null && con != null, `totales numéricos inválidos en ${etiqueta}`);
      totales = { maritimas: mar, continentales: con };
      break;
    }

    // La comunidad sale de la provincia, no de su columna: «COMUNIDAD FORAL DE» / «NAVARRA» o «CIUDAD AUTÓNOMA DE» /
    // «MELILLA» ocupan dos líneas, y la provincia está en la primera, cuando aún no se sabe cuál es.
    if (provTxt && /^Total$/i.test(provTxt)) {
      provPendiente = null;
      continue;
    }

    if (!nums.length) {
      if (provTxt) {
        if (provPendiente && provPendiente.nums) {
          // Segunda línea de una provincia cuyo número estaba en la línea anterior (p.ej. «Santa Cruz de» / nums / «Tenerife»)
          const nombreCompleto = limpia(`${provPendiente.texto} ${provTxt}`);
          const cod = codigoProvinciaDe(nombreCompleto);
          comprueba(cod, `provincia desconocida en ${etiqueta}`);
          provincias.push({ ccaa: comunidadDeProvincia(cod), provCodigo: cod, maritimas: provPendiente.mar, continentales: provPendiente.con });
          provPendiente = null;
        } else {
          provPendiente = { texto: provPendiente ? limpia(`${provPendiente.texto} ${provTxt}`) : provTxt, nums: false };
        }
      }
      continue;
    }

    comprueba(colM != null && colC != null, `faltan columnas MARÍTIMAS/CONTINENTALES en ${etiqueta}`);
    // En la fila de números: primer valor bajo MARÍTIMAS y primer valor bajo CONTINENTALES (los % quedan más a la derecha)
    const izq = nums.filter((x) => x.x0 < colC - 20);
    const der = nums.filter((x) => x.x0 >= colC - 20);
    const mar = izq[0] ? entero(izq[0].str) : null;
    const con = der[0] ? entero(der[0].str) : null;
    comprueba(mar != null && con != null, `valores numéricos inválidos en ${etiqueta}`);

    const nombre = provTxt ? (provPendiente && !provPendiente.nums ? limpia(`${provPendiente.texto} ${provTxt}`) : provTxt) : provPendiente?.texto ?? "";
    const cod = codigoProvinciaDe(nombre);
    if (cod) {
      provincias.push({ ccaa: comunidadDeProvincia(cod), provCodigo: cod, maritimas: mar, continentales: con });
      provPendiente = null;
    } else if (nombre) {
      // Caso «Santa Cruz de» (con o sin números en la misma línea) + «Tenerife» en la fila siguiente
      provPendiente = { texto: nombre, nums: true, mar, con };
    } else {
      comprueba(false, `provincia sin identificar en ${etiqueta}`);
    }
  }

  comprueba(totales && provincias.length >= 1, `tabla incompleta en ${etiqueta}`);
  const sumaM = provincias.reduce((s, p) => s + p.maritimas, 0);
  const sumaC = provincias.reduce((s, p) => s + p.continentales, 0);
  comprueba(sumaM === totales.maritimas && sumaC === totales.continentales, `la suma por provincias no cuadra con TOTALES en ${etiqueta}`);
  return { provincias, totales };
}

/** Lee Tabla 8 (evolución ZB) o Tabla 12 (evolución PMs) por temporada. */
function leerEvolucionCenso(filas, etiqueta) {
  comprueba(filas.length > 0, `falta ${etiqueta}`);
  const porAno = new Map();
  for (const f of filas) {
    const nums = f.items.map((x) => entero(x.str));
    if (nums.length !== 4 || nums.some((v) => v == null)) continue;
    const [ano, mar, con, total] = nums;
    if (ano < 2000 || ano > 2100) continue;
    comprueba(mar + con === total, `suma anual inconsistente en ${etiqueta} (${ano})`);
    comprueba(!porAno.has(ano), `año repetido en ${etiqueta} (${ano})`);
    porAno.set(ano, { ano, maritimas: mar, continentales: con, total });
  }
  const serie = [...porAno.values()].sort((a, b) => a.ano - b.ano);
  comprueba(serie.length >= 1, `sin años válidos en ${etiqueta}`);
  return serie;
}

/** Lee Tabla 37 (continentales) o Tabla 38 (marítimas) de clasificación por CCAA. */
function leerClasificacionCcaa(filas, etiqueta) {
  comprueba(filas.length > 0, `falta ${etiqueta}`);
  const cab = filas.find((f) => /EXCELENTE/i.test(textoFila(f)) && /TOTAL/i.test(textoFila(f)));
  comprueba(cab, `falta cabecera en ${etiqueta}`);
  const xCols = [
    cab.items.find((x) => /^EXCELENTE$/i.test(x.str)),
    cab.items.find((x) => /^BUENA$/i.test(x.str)),
    cab.items.find((x) => /^SUFICIENTE$/i.test(x.str)),
    cab.items.find((x) => /^INSUFICIENTE$/i.test(x.str)),
    cab.items.find((x) => /^SIN/i.test(x.str)),
    cab.items.find((x) => /^TOTAL$/i.test(x.str)),
  ];
  comprueba(xCols.every(Boolean), `faltan columnas en ${etiqueta}`);
  const centros = xCols.map((c) => (c.x0 + c.x1) / 2);

  const porCcaa = new Map();
  let totalFila = null;
  for (const f of filas) {
    if (f === cab) continue;
    const nombre = limpia(f.items.filter((x) => x.x0 < centros[0] - 40).map((x) => x.str).join(" "));
    if (!nombre) continue;
    const vals = [0, 0, 0, 0, 0, 0];
    let vistos = 0;
    for (const it of f.items.filter((x) => x.x0 >= centros[0] - 40)) {
      const v = entero(it.str);
      if (v == null) continue;
      const cx = (it.x0 + it.x1) / 2;
      let mejor = 0, dist = Infinity;
      for (let k = 0; k < centros.length; k++) {
        const d = Math.abs(cx - centros[k]);
        if (d < dist) { dist = d; mejor = k; }
      }
      vals[mejor] = v;
      vistos++;
    }
    if (!vistos) continue;
    const suma = vals[0] + vals[1] + vals[2] + vals[3] + vals[4];
    comprueba(suma === vals[5], `la fila no suma su total en ${etiqueta}`);
    if (/^TOTAL$/i.test(nombre)) {
      totalFila = vals;
    } else {
      const ccaa = normalizarComunidad(nombre);
      comprueba(ccaa && !porCcaa.has(ccaa), `comunidad inválida o repetida en ${etiqueta}`);
      porCcaa.set(ccaa, vals);
    }
  }
  comprueba(totalFila && porCcaa.size >= 1, `tabla incompleta en ${etiqueta}`);
  for (let k = 0; k < 6; k++) {
    const s = [...porCcaa.values()].reduce((acc, v) => acc + v[k], 0);
    comprueba(s === totalFila[k], `la suma de comunidades no coincide con TOTAL en ${etiqueta}`);
  }
  return { porCcaa, total: totalFila };
}

/** Lee Tabla 39 (resumen nacional de clasificación anual). */
function leerResumenClasificacion(filas) {
  comprueba(filas.length > 0, "falta la Tabla 39 (resumen de clasificación)");
  const cab = filas.find((f) => /CLASIFICACI[OÓ]N\s+(20\d\d)/i.test(textoFila(f)));
  comprueba(cab, "falta la cabecera con el año en la Tabla 39");
  const temporada = Number(/CLASIFICACI[OÓ]N\s+(20\d\d)/i.exec(textoFila(cab))[1]);
  const res = { maritimas: {}, continentales: {}, total: {} };
  let totales = null;
  for (const f of filas) {
    if (f === cab) continue;
    const linea = textoFila(f);
    const m = /^(EXCELENTE|BUENA|SUFICIENTE|INSUFICIENTE|SIN CLASIFICAR|SIN CALIFICAR|TOTAL)\s+(\S+)\s+(\S+)\s+(\S+)$/i.exec(linea);
    if (!m) continue;
    const [, etiq, sm, sc, st] = m;
    const mar = entero(sm), con = entero(sc), tot = entero(st);
    comprueba(mar != null && con != null && tot != null && mar + con === tot, "cifra inválida en la Tabla 39");
    if (/^TOTAL$/i.test(etiq)) {
      totales = { maritimas: mar, continentales: con, total: tot };
    } else {
      const cat = CALIDAD_MAPA.get(llano(etiq));
      comprueba(cat, "categoría desconocida en la Tabla 39");
      res.maritimas[cat] = mar;
      res.continentales[cat] = con;
      res.total[cat] = tot;
    }
  }
  comprueba(totales && CATEGORIAS_CALIDAD.every((c) => res.total[c] != null), "faltan categorías en la Tabla 39");
  const sumaM = CATEGORIAS_CALIDAD.reduce((s, c) => s + res.maritimas[c], 0);
  const sumaC = CATEGORIAS_CALIDAD.reduce((s, c) => s + res.continentales[c], 0);
  comprueba(sumaM === totales.maritimas && sumaC === totales.continentales && sumaM + sumaC === totales.total, "los totales de la Tabla 39 no cuadran");
  return { temporada, ...res, totales };
}

/** Lee Tabla 40, 42 o 44 (evolución numérica de clasificación por años y categorías). */
function leerEvolucionClasificacion(filas, etiqueta) {
  comprueba(filas.length > 0, `falta ${etiqueta}`);
  const cab = filas.find((f) => /CLASIFICACI[OÓ]N/i.test(textoFila(f)) && /20\d\d/.test(textoFila(f)));
  comprueba(cab, `falta cabecera de años en ${etiqueta}`);
  const anos = cab.items.map((x) => entero(x.str)).filter((n) => n != null && n >= 2000 && n <= 2100);
  comprueba(anos.length >= 2, `pocos años en ${etiqueta}`);
  const series = {};
  for (const f of filas) {
    if (f === cab) continue;
    const linea = textoFila(f);
    const m = /^(EXCELENTE|BUENA|SUFICIENTE|INSUFICIENTE|SIN CLASIFICAR|SIN CALIFICAR)\s+(.+)$/i.exec(linea);
    if (!m) continue;
    const cat = CALIDAD_MAPA.get(llano(m[1]));
    const vals = m[2].trim().split(/\s+/).map(entero);
    comprueba(cat && vals.length === anos.length && vals.every((v) => v != null), `fila inválida en ${etiqueta}`);
    series[cat] = vals;
  }
  comprueba(CATEGORIAS_CALIDAD.every((c) => Array.isArray(series[c])), `faltan categorías en ${etiqueta}`);
  return { anos, series };
}

/** Extrae todos los puntos de muestreo del Anexo I. */
function leerPuntosAnexoI(paginas, desdePagina, hastaPagina) {
  let ccaa = null;
  const puntos = [];

  for (let p = desdePagina; p < hastaPagina; p++) {
    const filas = filasDe(paginas[p]);
    const textos = filas.map(textoFila);
    const idxInfo = textos.findIndex((l) => /Informaci[oó]n B[aá]sica/i.test(l));
    if (idxInfo > 0) {
      const norm = normalizarComunidad(textos[idxInfo - 1]);
      comprueba(norm, "comunidad no reconocida en portada del Anexo I");
      ccaa = norm;
      continue;
    }

    const cuerpo = filas.filter((f) => !esEncabezadoPie(f));
    let i = 0;
    while (i < cuerpo.length) {
      const linea = textoFila(cuerpo[i]);
      if (/^MUNICIPIO\s+PUNTO DE MUESTREO\s+PM EUROSTAT\s+CALIDAD ANUAL$/i.test(linea)) {
        const itemsTabla = [];
        i++;
        while (i < cuerpo.length) {
          const nf = cuerpo[i];
          const nl = textoFila(nf);
          if (/^MUNICIPIO\s+PUNTO DE MUESTREO/i.test(nl)) break;
          if (/^(Mar[ií]timas|Continentales)$/i.test(nl)) break;
          const sig1 = cuerpo[i + 1] ? textoFila(cuerpo[i + 1]) : "";
          const sig2 = cuerpo[i + 2] ? textoFila(cuerpo[i + 2]) : "";
          const sinCodigo = !nf.items.some((x) => CODIGO_PM.test(x.str));
          if (nf.items.length <= 4 && sinCodigo && (/^(Mar[ií]timas|Continentales)$/i.test(sig1) || /^MUNICIPIO\s+PUNTO/i.test(sig1))) {
            break;
          }
          if (nf.items.length <= 4 && sinCodigo && nf.items[0].x0 < 74 && /^(Mar[ií]timas|Continentales)$/i.test(sig2)) {
            break;
          }
          for (const it of nf.items) itemsTabla.push(it);
          i++;
        }

        const anclas = itemsTabla.filter((it) => CODIGO_PM.test(it.str)).sort((a, b) => a.y0 - b.y0);
        comprueba(anclas.length > 0, "bloque de tabla sin códigos PM EUROSTAT en Anexo I");
        const minCodigoX = Math.min(...anclas.map((a) => a.x0));
        const cals = itemsTabla.filter((it) => it.x0 > minCodigoX + 50 && CALIDAD_MAPA.has(llano(it.str)));
        comprueba(cals.length === anclas.length, "el número de calificaciones no coincide con los puntos en un bloque del Anexo I");
        const minCalX = Math.min(...cals.map((c) => c.x0)) - 10;

        const cubos = anclas.map((a) => ({ codigo: a.str, y: a.y0, muni: [], punto: [], cal: [] }));
        for (const it of itemsTabla) {
          if (CODIGO_PM.test(it.str)) continue;
          let mejor = 0, dist = Infinity;
          for (let k = 0; k < cubos.length; k++) {
            const d = Math.abs(it.y0 - cubos[k].y);
            if (d < dist) { dist = d; mejor = k; }
          }
          if (it.x0 >= minCalX) cubos[mejor].cal.push(it);
          else if (it.x0 >= 165) cubos[mejor].punto.push(it);
          else cubos[mejor].muni.push(it);
        }

        const unir = (arr) =>
          limpia(
            arr
              .sort((a, b) => (Math.abs(a.y0 - b.y0) <= 3 ? a.x0 - b.x0 : a.y0 - b.y0))
              .map((x) => x.str)
              .join(" "),
          );

        for (const b of cubos) {
          const m = CODIGO_PM.exec(b.codigo);
          comprueba(m && ccaa, "código PM EUROSTAT o comunidad inválidos en Anexo I");
          const [, tipo, provCodigo] = m;
          const municipio = unir(b.muni);
          const nombre = unir(b.punto);
          const calidad = CALIDAD_MAPA.get(llano(unir(b.cal)));
          comprueba(municipio && nombre && calidad && nombreProvinciaDe(provCodigo), "fila incompleta en Anexo I");
          puntos.push({ codigo: b.codigo, ccaa, provCodigo, tipo, municipio, nombre, calidad });
        }
        continue;
      }
      i++;
    }
  }

  comprueba(puntos.length >= 1, "no se encontraron puntos de muestreo en el Anexo I");
  puntos.sort((a, b) => a.codigo.localeCompare(b.codigo, "es"));
  return puntos;
}

/**
 * Extrae y verifica de forma cruzada todos los datos sanitarios del informe nacional (sin leer propiedades
 * del PDF ni páginas de autoría). Falla en voz alta si cualquier suma discrepa.
 */
export function extraerAguasBano(paginas) {
  comprueba(Array.isArray(paginas) && paginas.length >= 3, "el PDF no tiene páginas suficientes");
  const idxAnexoI = paginas.findIndex((p, i) => i > 0 && p.texts?.some((t) => /6\.1\.\s*Anexo I\b/i.test(t.str)));
  const idxAnexoII = paginas.findIndex((p, i) => i > idxAnexoI && p.texts?.some((t) => /6\.2\.\s*Anexo II\b/i.test(t.str)));
  const idxAnexoIII = paginas.findIndex((p, i) => i > idxAnexoI && p.texts?.some((t) => /6\.3\.\s*Anexo III\b/i.test(t.str)));
  comprueba(idxAnexoI >= 0 && idxAnexoII > idxAnexoI && idxAnexoIII >= idxAnexoII, "no se localizan los anexos I, II y III");

  const puntos = leerPuntosAnexoI(paginas, idxAnexoI, idxAnexoII);
  comprueba(new Set(puntos.map((p) => p.codigo)).size === puntos.length, "hay códigos PM EUROSTAT repetidos en el Anexo I");

  const tabla1 = leerTablaTerritorial(filasTablaAnexo(paginas, idxAnexoIII, /^Tabla\s+1\./i), "Tabla 1 (zonas de baño)");
  const tabla8 = leerEvolucionCenso(filasTablaAnexo(paginas, idxAnexoIII, /^Tabla\s+8\./i), "Tabla 8 (evolución de zonas de baño)");
  const tabla9 = leerTablaTerritorial(filasTablaAnexo(paginas, idxAnexoIII, /^Tabla\s+9\./i), "Tabla 9 (puntos de muestreo)");
  const tabla12 = leerEvolucionCenso(filasTablaAnexo(paginas, idxAnexoIII, /^Tabla\s+12\./i), "Tabla 12 (evolución de puntos de muestreo)");
  const tabla37 = leerClasificacionCcaa(filasTablaAnexo(paginas, idxAnexoIII, /^Tabla\s+37\./i), "Tabla 37 (continentales por CCAA)");
  const tabla38 = leerClasificacionCcaa(filasTablaAnexo(paginas, idxAnexoIII, /^Tabla\s+38\./i), "Tabla 38 (marítimas por CCAA)");
  const tabla39 = leerResumenClasificacion(filasTablaAnexo(paginas, idxAnexoIII, /^Tabla\s+39\./i));
  const tabla40 = leerEvolucionClasificacion(filasTablaAnexo(paginas, idxAnexoIII, /^Tabla\s+40\./i), "Tabla 40 (evolución total)");
  const tabla42 = leerEvolucionClasificacion(filasTablaAnexo(paginas, idxAnexoIII, /^Tabla\s+42\./i), "Tabla 42 (evolución continentales)");
  const tabla44 = leerEvolucionClasificacion(filasTablaAnexo(paginas, idxAnexoIII, /^Tabla\s+44\./i), "Tabla 44 (evolución marítimas)");

  const temporada = tabla39.temporada;
  const fechaInforme = leerFechaInforme(paginas);

  // 1. Cotejo Anexo I ↔ Tabla 39 (por tipo y categoría)
  for (const cat of CATEGORIAS_CALIDAD) {
    const m = puntos.filter((p) => p.tipo === "M" && p.calidad === cat).length;
    const c = puntos.filter((p) => p.tipo === "C" && p.calidad === cat).length;
    comprueba(m === tabla39.maritimas[cat] && c === tabla39.continentales[cat], `Anexo I no coincide con Tabla 39 en ${cat}`);
  }

  // 2. Cotejo Anexo I ↔ Tablas 37 y 38 (por CCAA, tipo y categoría)
  for (const [tipo, tablaCcaa, etiq] of [["C", tabla37, "Tabla 37"], ["M", tabla38, "Tabla 38"]]) {
    const delTipo = puntos.filter((p) => p.tipo === tipo);
    const comunidadesAnexo = new Set(delTipo.map((p) => p.ccaa));
    comprueba(comunidadesAnexo.size === tablaCcaa.porCcaa.size, `las comunidades del Anexo I no coinciden con ${etiq}`);
    for (const [ccaa, esperados] of tablaCcaa.porCcaa) {
      const fila = CATEGORIAS_CALIDAD.map((cat) => delTipo.filter((p) => p.ccaa === ccaa && p.calidad === cat).length);
      const tot = fila.reduce((a, b) => a + b, 0);
      comprueba([...fila, tot].every((v, i) => v === esperados[i]), `Anexo I no coincide con ${etiq} en ${ccaa}`);
    }
  }

  // 3. Cotejo Anexo I ↔ Tabla 9 (puntos de muestreo por provincia y tipo)
  const pmPorProv = new Map();
  for (const p of puntos) {
    const acc = pmPorProv.get(p.provCodigo) ?? { M: 0, C: 0 };
    acc[p.tipo]++;
    pmPorProv.set(p.provCodigo, acc);
  }
  comprueba(pmPorProv.size === tabla9.provincias.length, "el número de provincias del Anexo I no coincide con la Tabla 9");
  for (const pr of tabla9.provincias) {
    const acc = pmPorProv.get(pr.provCodigo);
    comprueba(acc && acc.M === pr.maritimas && acc.C === pr.continentales, `Anexo I no coincide con Tabla 9 en provincia ${pr.provCodigo}`);
  }

  // 4. Cotejo Tablas 8 y 12 (evolución del censo) con Tablas 1 y 9
  comprueba(tabla8.length === tabla12.length && tabla8.every((r, i) => r.ano === tabla12[i].ano), "Tablas 8 y 12 no cubren los mismos años");
  const ultZb = tabla8.at(-1), ultPm = tabla12.at(-1);
  comprueba(ultZb.ano === temporada && ultPm.ano === temporada, "el último año del censo no coincide con la temporada del informe");
  comprueba(ultZb.maritimas === tabla1.totales.maritimas && ultZb.continentales === tabla1.totales.continentales, "Tabla 1 no coincide con Tabla 8");
  comprueba(ultPm.maritimas === tabla9.totales.maritimas && ultPm.continentales === tabla9.totales.continentales, "Tabla 9 no coincide con Tabla 12");

  const evolucionCenso = tabla8.map((z, i) => ({
    ano: z.ano,
    zonasMaritimas: z.maritimas,
    zonasContinentales: z.continentales,
    zonasTotal: z.total,
    puntosMaritimos: tabla12[i].maritimas,
    puntosContinentales: tabla12[i].continentales,
    puntosTotal: tabla12[i].total,
  }));

  // 5. Cotejo Tablas 40, 42 y 44 (evolución clasificación) entre sí, con Tabla 12 y con Tabla 39
  comprueba(
    tabla40.anos.length === tabla42.anos.length &&
    tabla40.anos.length === tabla44.anos.length &&
    tabla40.anos.every((a, i) => a === tabla42.anos[i] && a === tabla44.anos[i]),
    "Tablas 40, 42 y 44 no cubren los mismos años",
  );
  comprueba(tabla40.anos.at(-1) === temporada, "el último año de evolución de clasificación no coincide con la temporada");

  const censoPorAno = new Map(evolucionCenso.map((e) => [e.ano, e]));
  const evolucionClasificacion = tabla40.anos.map((ano, i) => {
    const total = CATEGORIAS_CALIDAD.map((c) => tabla40.series[c][i]);
    const continentales = CATEGORIAS_CALIDAD.map((c) => tabla42.series[c][i]);
    const maritimas = CATEGORIAS_CALIDAD.map((c) => tabla44.series[c][i]);
    for (let k = 0; k < CATEGORIAS_CALIDAD.length; k++) {
      comprueba(maritimas[k] + continentales[k] === total[k], `Tablas 42 y 44 no suman Tabla 40 en ${ano}`);
    }
    const censo = censoPorAno.get(ano);
    if (censo) {
      comprueba(maritimas.reduce((a, b) => a + b, 0) === censo.puntosMaritimos, `Tabla 44 no suma Tabla 12 en ${ano}`);
      comprueba(continentales.reduce((a, b) => a + b, 0) === censo.puntosContinentales, `Tabla 42 no suma Tabla 12 en ${ano}`);
    }
    return { ano, total, maritimas, continentales };
  });

  const ultEvo = evolucionClasificacion.at(-1);
  for (let k = 0; k < CATEGORIAS_CALIDAD.length; k++) {
    const cat = CATEGORIAS_CALIDAD[k];
    comprueba(ultEvo.maritimas[k] === tabla39.maritimas[cat] && ultEvo.continentales[k] === tabla39.continentales[cat], `Tabla 40 no coincide con Tabla 39 en ${cat}`);
  }

  const zonasPorProvincia = [...tabla1.provincias].sort((a, b) => a.provCodigo.localeCompare(b.provCodigo));

  return validarAguasBano({
    temporada,
    ...(fechaInforme ? { fechaInforme } : {}),
    zonasPorProvincia,
    evolucionCenso,
    evolucionClasificacion,
    puntos,
  });
}

/** Valida la estructura e integridad interna del extracto JSON guardado por el grabador. */
export function validarAguasBano(dato) {
  const esEntero = (v) => Number.isInteger(v) && v >= 0;
  comprueba(dato && typeof dato === "object", "extracto vacío");
  comprueba(Number.isInteger(dato.temporada) && dato.temporada >= 2015 && dato.temporada <= 2100, "temporada inválida");
  comprueba(dato.fechaInforme == null || /^\d{4}-\d{2}-\d{2}$/.test(dato.fechaInforme), "fecha del informe inválida");
  comprueba(Array.isArray(dato.zonasPorProvincia) && dato.zonasPorProvincia.length >= 1, "faltan zonas de baño por provincia");
  for (const z of dato.zonasPorProvincia) {
    comprueba(
      nombreProvinciaDe(z?.provCodigo) && comunidadDeProvincia(z.provCodigo) === z.ccaa &&
      esEntero(z?.maritimas) && esEntero(z?.continentales),
      "fila de zonas de baño por provincia inválida",
    );
  }
  comprueba(Array.isArray(dato.evolucionCenso) && dato.evolucionCenso.length >= 1, "falta evolución del censo");
  for (const e of dato.evolucionCenso) {
    comprueba(
      Number.isInteger(e?.ano) &&
      esEntero(e?.zonasMaritimas) && esEntero(e?.zonasContinentales) && e?.zonasTotal === e.zonasMaritimas + e.zonasContinentales &&
      esEntero(e?.puntosMaritimos) && esEntero(e?.puntosContinentales) && e?.puntosTotal === e.puntosMaritimos + e.puntosContinentales,
      "fila de evolución del censo inválida",
    );
  }
  comprueba(Array.isArray(dato.evolucionClasificacion) && dato.evolucionClasificacion.length >= 1, "falta evolución de clasificación");
  for (const e of dato.evolucionClasificacion) {
    const okVec = (v) => Array.isArray(v) && v.length === CATEGORIAS_CALIDAD.length && v.every(esEntero);
    comprueba(Number.isInteger(e?.ano) && okVec(e?.total) && okVec(e?.maritimas) && okVec(e?.continentales), "fila de evolución de clasificación inválida");
    for (let k = 0; k < CATEGORIAS_CALIDAD.length; k++) {
      comprueba(e.maritimas[k] + e.continentales[k] === e.total[k], "la evolución de clasificación no cuadra");
    }
  }
  comprueba(Array.isArray(dato.puntos) && dato.puntos.length >= 1, "faltan puntos de muestreo");
  const vistos = new Set();
  for (const p of dato.puntos) {
    comprueba(
      CODIGO_PM.test(p?.codigo) &&
      !vistos.has(p.codigo) &&
      p?.ccaa && comunidadDeProvincia(p.provCodigo) === p.ccaa &&
      nombreProvinciaDe(p?.provCodigo) &&
      (p?.tipo === "M" || p?.tipo === "C") &&
      typeof p?.municipio === "string" && p.municipio.trim() &&
      typeof p?.nombre === "string" && p.nombre.trim() &&
      CATEGORIAS_CALIDAD.includes(p?.calidad),
      "punto de muestreo inválido o repetido",
    );
    vistos.add(p.codigo);
  }
  const ultPm = dato.evolucionCenso.at(-1);
  comprueba(ultPm.ano === dato.temporada && ultPm.puntosTotal === dato.puntos.length, "los puntos no suman el total de la temporada");
  return dato;
}

/** Reduce en memoria el PDF oficial de Sanidad a un JSON estable, sin metadatos ni nombres personales. */
export async function reducirAguasBano(bytes) {
  const fichero = Buffer.from(bytes);
  comprueba(
    fichero.subarray(0, 5).toString("latin1") === "%PDF-" && /%%EOF\s*$/.test(fichero.subarray(-1024).toString("latin1")),
    "el PDF está incompleto o no es un PDF",
  );
  let paginas;
  try {
    // Nunca se consultan las propiedades ni los metadatos del documento.
    paginas = await readPdf(new Uint8Array(fichero), { soloTexto: true });
  } catch (error) {
    if (error.message.startsWith("Aguas de baño:")) throw error;
    throw new Error("Aguas de baño: no se puede leer el PDF completo");
  }
  return JSON.stringify(extraerAguasBano(paginas));
}

/** Lee el extracto JSON guardado por el grabador y comprueba su integridad. */
export function leerAguasBanoGrabado(bytes) {
  let dato;
  try {
    dato = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error("Aguas de baño: extracto JSON incompleto");
  }
  return validarAguasBano(dato);
}
