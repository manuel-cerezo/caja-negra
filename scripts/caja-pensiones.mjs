// Pensiones contributivas y pensionistas de la Seguridad Social (OD-113): número y cuantía media por
// provincia y clase de pensión, serie histórica y distinción entre pensiones y pensionistas.
import { exige, llano, redondea, suma } from "./caja-comun.mjs";
import { readWorkbook } from "./presas-gran-canaria.mjs";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dos = (n) => String(n).padStart(2, "0");
const nf = (v, d = 0) => new Intl.NumberFormat("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" }).format(v);

/** «2026-12» → «diciembre de 2026». */
export const mesEnPalabras = (periodo) => {
  const [, a, m] = /^(\d{4})-(\d\d)$/.exec(periodo) ?? [];
  return m ? `${MESES[Number(m) - 1]} de ${a}` : periodo;
};

/** Los nombres canónicos de las 52 provincias (mismo orden que PROVINCIAS en scripts/caja.mjs). */
const PROVINCIAS_CANON = [
  "Álava", "Albacete", "Alicante", "Almería", "Ávila", "Badajoz", "Islas Baleares", "Barcelona", "Burgos", "Cáceres",
  "Cádiz", "Castellón", "Ciudad Real", "Córdoba", "A Coruña", "Cuenca", "Girona", "Granada", "Guadalajara", "Gipuzkoa",
  "Huelva", "Huesca", "Jaén", "León", "Lleida", "La Rioja", "Lugo", "Madrid", "Málaga", "Murcia",
  "Navarra", "Ourense", "Asturias", "Palencia", "Las Palmas", "Pontevedra", "Salamanca", "Santa Cruz de Tenerife", "Cantabria", "Segovia",
  "Sevilla", "Soria", "Tarragona", "Teruel", "Toledo", "Valencia", "Valladolid", "Bizkaia", "Zamora", "Zaragoza", "Ceuta", "Melilla",
];

/** Comunidades con más de una provincia: son subtotales y no entran en la tabla provincial. */
const MULTI_CCAA = new Set([
  "andalucia", "aragon", "canarias", "castilla y leon", "castilla-la mancha",
  "cataluna", "c. valenciana", "comunitat valenciana", "extremadura", "galicia", "pais vasco",
]);

/** Nombres propios de las hojas de la Seguridad Social que difieren de PROVINCIAS_CANON. */
const ALIAS_PROVINCIA = {
  "araba/alava": "Álava",
  "asturias (principado de)": "Asturias",
  "balears (illes)": "Islas Baleares",
  "illes balears": "Islas Baleares",
  "coruna (a)": "A Coruña",
  "madrid (comunidad de)": "Madrid",
  "murcia (region de)": "Murcia",
  "navarra (c. foral de)": "Navarra",
  "palmas (las)": "Las Palmas",
  "rioja (la)": "La Rioja",
  "s.c.tenerife": "Santa Cruz de Tenerife",
  "s.c. tenerife": "Santa Cruz de Tenerife",
};

const POR_LLANO = new Map(PROVINCIAS_CANON.map((p) => [llano(p), p]));

/** Convierte un rótulo de la Seguridad Social en el nombre canónico de provincia, "TOTAL", o null (subtotal de CCAA). */
export function provinciaDe(texto) {
  const limpio = llano(String(texto ?? "")).replace(/\s+/g, " ").trim();
  if (!limpio || limpio.startsWith("(") || MULTI_CCAA.has(limpio)) return null;
  if (limpio === "total") return "TOTAL";
  return ALIAS_PROVINCIA[limpio] ?? POR_LLANO.get(limpio) ?? null;
}

/** Convierte el mapa { "A3": valor } de readWorkbook en lista ordenada de filas { A: valor, B: valor… }. */
function filasDeHoja(celdas) {
  const porFila = new Map();
  for (const [ref, v] of Object.entries(celdas ?? {})) {
    const [, col, num] = /^([A-Z]+)(\d+)$/.exec(ref) ?? [];
    if (!col) continue;
    const n = Number(num);
    if (!porFila.has(n)) porFila.set(n, {});
    porFila.get(n)[col] = v;
  }
  return [...porFila.keys()].sort((a, b) => a - b).map((n) => porFila.get(n));
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Extrae «2026-12» de una cabecera como «1 DE DICIEMBRE DE 2026». */
function mesEnCabecera(filas) {
  for (const f of filas.slice(0, 6)) {
    for (const v of Object.values(f)) {
      const m = /1\s+de\s+([a-záéíóúñ]+)\s+de\s+(\d{4})/i.exec(String(v ?? ""));
      const mes = m ? MESES.indexOf(m[1].toLowerCase()) + 1 : 0;
      if (mes) return `${m[2]}-${dos(mes)}`;
    }
  }
  return null;
}

/** Las cinco clases de pensión contributiva en el orden del avance mensual. */
export const CLASES = [
  ["incapacidad", "Incapacidad permanente"],
  ["jubilacion", "Jubilación"],
  ["viudedad", "Viudedad"],
  ["orfandad", "Orfandad"],
  ["familiar", "Favor de familiares"],
];

/**
 * Lee el avance provincial (`*_Avance+provincial.xlsx`): 52 provincias + total nacional,
 * con número, pensión media e importe de nómina por cada clase y variación anual.
 */
export function leerAvanceProvincial(bytes) {
  const hojas = readWorkbook(bytes, /^Página [123]$/);
  exige(hojas["Página 1"] && hojas["Página 2"] && hojas["Página 3"], "el avance provincial no trae sus tres páginas");
  const [p1, p2, p3] = [hojas["Página 1"], hojas["Página 2"], hojas["Página 3"]].map(filasDeHoja);
  const hasta = mesEnCabecera(p1);
  exige(hasta && mesEnCabecera(p2) === hasta, "el avance provincial no indica un mes de referencia coherente");

  const porLugar = new Map();
  const toma = (lugar) => {
    if (!porLugar.has(lugar)) porLugar.set(lugar, {});
    return porLugar.get(lugar);
  };
  const leerBloques = (filas, bloques) => {
    for (const f of filas) {
      const lugar = provinciaDe(f.A);
      if (!lugar || num(f.B) == null) continue;
      const destino = toma(lugar);
      for (const [clave, cn, cm, ci] of bloques) {
        destino[clave] = { n: Math.round(num(f[cn])), media: num(f[cm]), nomina: num(f[ci]) };
      }
    }
  };
  leerBloques(p1, [["incapacidad", "B", "C", "D"], ["jubilacion", "E", "F", "G"], ["viudedad", "H", "I", "J"]]);
  leerBloques(p2, [["orfandad", "B", "C", "D"], ["familiar", "E", "F", "G"], ["total", "H", "I", "J"]]);

  for (const f of p3) {
    const lugar = provinciaDe(f.A);
    if (!lugar || !porLugar.has(lugar) || num(f.B) == null) continue;
    const d = porLugar.get(lugar);
    d.varNumero = num(f.D) == null ? null : num(f.D) * 100;
    d.varMedia = num(f.G) == null ? null : num(f.G) * 100;
    d.varNomina = num(f.J) == null ? null : num(f.J) * 100;
  }

  const total = porLugar.get("TOTAL");
  const provincias = PROVINCIAS_CANON.map((nombre) => ({ nombre, ...porLugar.get(nombre) })).filter((p) => p.total);
  exige(total?.total && provincias.length === 52, `el avance provincial solo trae ${provincias.length} provincias`);
  for (const [clave] of [...CLASES, ["total", "Total"]]) {
    const sumado = suma(provincias.map((p) => p[clave]?.n));
    exige(Math.abs(sumado - total[clave].n) <= 5, `las provincias no suman el total de ${clave} (${sumado} frente a ${total[clave].n})`);
  }
  return { hasta, total, provincias };
}

/**
 * Lee el avance mensual (`*_Avance+mensual.xlsx`): serie anual (diciembre de cada año desde 2016)
 * y mensual (los últimos 24 meses) de número, pensión media e importe, más la variación anual de la pensión media.
 */
export function leerAvanceMensual(bytes) {
  const hojas = readWorkbook(bytes, /^(Nº Pens\. Clases|P\. Media €|Importe €)$/);
  exige(hojas["Nº Pens. Clases"] && hojas["P. Media €"] && hojas["Importe €"], "el avance mensual no trae sus hojas");
  const COLS = ["C", "D", "E", "F", "G", "H"];
  const leeHoja = (celdas) => {
    const anuales = new Map(), mensuales = new Map(), varMensual = new Map();
    let enVar = false, ano = null;
    for (const f of filasDeHoja(celdas)) {
      if (Object.values(f).some((v) => typeof v === "string" && /variaci[oó]n/i.test(v))) { enVar = true; ano = null; continue; }
      const vals = COLS.map((c) => num(f[c]));
      if (vals.every((v) => v == null)) continue;
      if (typeof f.A === "number" && f.A >= 2000 && f.A <= 2100) ano = Math.round(f.A);
      const mes = typeof f.B === "string" ? MESES_CORTOS.indexOf(llano(f.B).slice(0, 3)) + 1 : 0;
      if (mes && ano) {
        (enVar ? varMensual : mensuales).set(`${ano}-${dos(mes)}`, vals);
      } else if (!enVar && typeof f.A === "number" && f.A >= 2000 && f.A <= 2100 && !f.B) {
        anuales.set(String(Math.round(f.A)), vals);
      }
    }
    return { anuales, mensuales, varMensual };
  };
  const [nH, mH, iH] = [hojas["Nº Pens. Clases"], hojas["P. Media €"], hojas["Importe €"]].map(leeHoja);
  const meses = [...mH.mensuales.keys()].sort();
  exige(meses.length >= 12 && mH.anuales.size >= 5, "el avance mensual viene incompleto");
  const ultimo = meses.at(-1);
  // El año en curso solo aparece en el bloque mensual: se añade al final de la serie anual con su último mes.
  const anosMap = new Map(mH.anuales);
  anosMap.set(ultimo.slice(0, 4), mH.mensuales.get(ultimo));
  const anos = [...anosMap.keys()].sort();
  const varMediaUltimo = mH.varMensual.get(ultimo) ?? [];
  return {
    hasta: ultimo,
    anos,
    mediaAnual: Object.fromEntries([...CLASES.map(([k]) => k), "total"].map((k, idx) => [k, anos.map((a) => redondea(anosMap.get(a)?.[idx] ?? null, 0))])),
    meses,
    mediaMensual: Object.fromEntries([...CLASES.map(([k]) => k), "total"].map((k, idx) => [k, meses.map((p) => redondea(mH.mensuales.get(p)?.[idx] ?? null, 0))])),
    varMediaUltimo: Object.fromEntries([...CLASES.map(([k]) => k), "total"].map((k, idx) => [k, redondea(varMediaUltimo[idx] ?? null, 1)])),
    ultimoNumeroTotal: nH.mensuales.get(ultimo)?.[5] ?? null,
    ultimoImporteTotal: iH.mensuales.get(ultimo)?.[5] ?? null,
  };
}

/**
 * Lee el fichero de pensionistas (`PTAS*.xlsx`): distinción pensiones/pensionistas por provincia
 * y serie histórica 2006-2026 (`Pnes y ptas`).
 */
export function leerPensionistas(bytes) {
  const hojas = readWorkbook(bytes, /^(Principales datos|Pnes y ptas|Resumen de datos)$/);
  exige(hojas["Principales datos"] && hojas["Pnes y ptas"], "el fichero de pensionistas no trae sus hojas");
  const princ = filasDeHoja(hojas["Principales datos"]);
  const hasta = mesEnCabecera(princ);
  exige(hasta, "el fichero de pensionistas no indica su mes de referencia");

  const porLugar = new Map();
  for (const f of princ) {
    const lugar = provinciaDe(f.A);
    if (!lugar || num(f.B) == null) continue;
    porLugar.set(lugar, {
      pensionistas: Math.round(num(f.B)),
      importeMedio: num(f.C),
      ratio: num(f.D),
      edadMedia: num(f.E),
    });
  }
  const total = porLugar.get("TOTAL");
  const provincias = PROVINCIAS_CANON.map((nombre) => ({ nombre, ...porLugar.get(nombre) })).filter((p) => p.pensionistas);
  exige(total && provincias.length === 52, `los pensionistas solo traen ${provincias.length} provincias`);
  const sumado = suma(provincias.map((p) => p.pensionistas));
  exige(Math.abs(sumado - total.pensionistas) <= 5, `los pensionistas por provincia no suman el total (${sumado} frente a ${total.pensionistas})`);

  // Serie histórica 2006-2026 (diciembre de cada año y los meses publicados del año en curso).
  const porAno = new Map();
  let ano = null;
  for (const f of filasDeHoja(hojas["Pnes y ptas"])) {
    if (typeof f.A === "number" && f.A >= 2000 && f.A <= 2100) ano = Math.round(f.A);
    const ptas = num(f.C), pnes = num(f.D);
    if (!ano || ptas == null || pnes == null) continue;
    porAno.set(String(ano), { pensionistas: Math.round(ptas), pensiones: Math.round(pnes) });
  }
  const anosSerie = [...porAno.keys()].sort();
  exige(anosSerie.length >= 15, "la serie histórica de pensionistas viene incompleta");

  return {
    hasta,
    total,
    provincias,
    serie: {
      periodos: anosSerie,
      pensiones: anosSerie.map((a) => redondea(porAno.get(a).pensiones / 1e6, 2)),
      pensionistas: anosSerie.map((a) => redondea(porAno.get(a).pensionistas / 1e6, 2)),
    },
  };
}

/** Construye la página completa `/pensiones` (formato PaginaCaja) a partir de los tres libros oficiales. */
export function pensiones(avanceProvBytes, avanceMensualBytes, pensionistasBytes) {
  const prov = leerAvanceProvincial(avanceProvBytes);
  const mens = leerAvanceMensual(avanceMensualBytes);
  const ptas = leerPensionistas(pensionistasBytes);
  exige(prov.hasta === mens.hasta, `el avance provincial (${prov.hasta}) y el mensual (${mens.hasta}) no son del mismo mes`);

  const tot = prov.total.total;
  const jub = prov.total.jubilacion;
  const filasClases = CLASES.map(([clave, nombre]) => {
    const c = prov.total[clave];
    return [nombre, c.n, redondea((100 * c.n) / tot.n, 1), redondea(c.media, 0), mens.varMediaUltimo[clave] ?? null, redondea(c.nomina / 1e6, 0)];
  }).sort((a, b) => b[1] - a[1]);

  const filasProv = prov.provincias
    .map((p) => [
      p.nombre,
      redondea(p.total.media, 0),
      redondea(p.varMedia, 1),
      redondea(p.jubilacion.media, 0),
      redondea(p.viudedad.media, 0),
      redondea(p.incapacidad.media, 0),
      p.total.n,
    ])
    .sort((a, b) => b[1] - a[1]);

  const filasPtas = ptas.provincias
    .map((p) => [p.nombre, redondea(p.importeMedio, 0), p.pensionistas, redondea(p.ratio, 2), redondea(p.edadMedia, 1)])
    .sort((a, b) => b[1] - a[1]);

  const mesAvance = mesEnPalabras(prov.hasta);
  const mesPtas = mesEnPalabras(ptas.hasta);
  const seriesClases = (mapa) => [
    { nombre: "Todas", valores: mapa.total },
    { nombre: "Jubilación", valores: mapa.jubilacion },
    { nombre: "Incapacidad permanente", valores: mapa.incapacidad },
    { nombre: "Viudedad", valores: mapa.viudedad },
  ];

  return {
    hasta: prov.hasta,
    cifras: [
      { valor: redondea(tot.media, 0), decimales: 0, unidad: "€/mes", texto: `de pensión media (${nf(redondea(jub.media, 0))} € en jubilación)` },
      { valor: tot.n, decimales: 0, unidad: "", texto: `pensiones contributivas en vigor en ${mesAvance}` },
      { valor: ptas.total.pensionistas, decimales: 0, unidad: "", texto: `pensionistas en ${mesPtas} (${nf(redondea(ptas.total.ratio, 2), 2)} pensiones por persona)` },
    ],
    graficos: [
      {
        titulo: "Pensión media, año a año",
        nota: `Cuantía media mensual en diciembre de cada año (y ${mesAvance} en ${prov.hasta.slice(0, 4)}). Son los euros de cada año: no se ha descontado la subida de los precios.`,
        periodos: mens.anos,
        unidad: "€/mes",
        decimales: 0,
        desdeCero: true,
        series: seriesClases(mens.mediaAnual),
      },
      {
        titulo: "Pensión media, mes a mes",
        nota: "Evolución mensual de la pensión media en los dos últimos años, a día 1 de cada mes.",
        periodos: mens.meses,
        unidad: "€/mes",
        decimales: 0,
        series: seriesClases(mens.mediaMensual),
      },
      {
        titulo: "Pensiones y pensionistas desde 2006",
        nota: `Número total de pensiones frente a las personas que las cobran (pensionistas), a diciembre de cada año y en ${mesPtas}. La diferencia son quienes cobran dos o más pensiones a la vez.`,
        periodos: ptas.serie.periodos,
        unidad: "millones",
        decimales: 2,
        desdeCero: true,
        series: [
          { nombre: "Pensiones", valores: ptas.serie.pensiones },
          { nombre: "Pensionistas", valores: ptas.serie.pensionistas },
        ],
      },
    ],
    tablas: [
      {
        titulo: "Por clase de pensión",
        nota: `Pensiones contributivas en vigor el 1 de ${mesAvance}. Se abonan 14 pagas al año; la nómina es el importe de una paga mensual.`,
        columnas: [
          { id: "clase", nombre: "Clase" },
          { id: "n", nombre: "Pensiones", decimales: 0 },
          { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
          { id: "media", nombre: "Pensión media", unidad: "€/mes", decimales: 0 },
          { id: "ano", nombre: "En un año", unidad: "%", decimales: 1, signo: true },
          { id: "nomina", nombre: "Nómina mensual", unidad: "mill. €", decimales: 0 },
        ],
        filas: filasClases,
        pie: ["Todas", tot.n, 100, redondea(tot.media, 0), redondea(prov.total.varMedia, 1), redondea(tot.nomina / 1e6, 0)],
        orden: "n",
      },
      {
        titulo: "Provincia a provincia",
        nota: `Número y cuantía media de las pensiones contributivas el 1 de ${mesAvance}, por provincia de gestión del INSS/ISM.`,
        columnas: [
          { id: "provincia", nombre: "Provincia" },
          { id: "media", nombre: "Pensión media", unidad: "€/mes", decimales: 0 },
          { id: "ano", nombre: "En un año", unidad: "%", decimales: 1, signo: true },
          { id: "jubilacion", nombre: "Jubilación", unidad: "€/mes", decimales: 0 },
          { id: "viudedad", nombre: "Viudedad", unidad: "€/mes", decimales: 0 },
          { id: "incapacidad", nombre: "Incapacidad", unidad: "€/mes", decimales: 0 },
          { id: "n", nombre: "Pensiones", decimales: 0 },
        ],
        filas: filasProv,
        pie: ["España", redondea(tot.media, 0), redondea(prov.total.varMedia, 1), redondea(jub.media, 0), redondea(prov.total.viudedad.media, 0), redondea(prov.total.incapacidad.media, 0), tot.n],
        orden: "media",
      },
      {
        titulo: "Pensionistas por provincia",
        nota: `Pensionistas en alta el 1 de ${mesPtas} (la estadística detallada sale un mes después que el avance). Quien cobra varias pensiones cuenta una sola vez, y su importe medio suma todas las que percibe.`,
        columnas: [
          { id: "provincia", nombre: "Provincia" },
          { id: "importe", nombre: "Importe por pensionista", unidad: "€/mes", decimales: 0 },
          { id: "pensionistas", nombre: "Pensionistas", decimales: 0 },
          { id: "ratio", nombre: "Pensiones por persona", decimales: 2 },
          { id: "edad", nombre: "Edad media", unidad: "años", decimales: 1 },
        ],
        filas: filasPtas,
        pie: ["España", redondea(ptas.total.importeMedio, 0), ptas.total.pensionistas, redondea(ptas.total.ratio, 2), redondea(ptas.total.edadMedia, 1)],
        orden: "importe",
      },
    ],
  };
}
