// Evaluación anual validada de la calidad del aire en España por estación (MITECO, OD-57).
// Lee los extractos tabulares reducidos en memoria por `grabador/miteco-aire.mjs` (nunca los .xlsx con propiedades).
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  FUENTE_AIRE_ESTACIONES,
  FUENTE_AIRE_EVAL,
  leerEstacionesReducidas,
  leerEvaluacionReducida,
  reducirEstacionesAire,
  reducirEvaluacionAire,
} from "../grabador/miteco-aire.mjs";
import { comunidad, exige, redondea } from "./caja-comun.mjs";

export const SLUG_AIRE = "calidad-aire";

/**
 * Criterios legales oficiales de evaluación según el Real Decreto 102/2011 y las Directivas
 * 2008/50/CE y 2004/107/CE, tal como los recoge el MITECO en `C_F_Reg_eval`.
 * `capturaMin` refleja el mínimo de datos válidos para mediciones fijas del RD 102/2011 Anexo V
 * (90 % menos el 5 % de calibración y mantenimiento = 85 % en gases y partículas en continuo;
 * 50 % en metales pesados; 33 % en benzo(a)pireno).
 */
export const CRITERIOS_AIRE = [
  {
    id: "NO2_VLA", magnitud: "NO2", valorLegislado: "VLA", estadistico: "media",
    nombre: "Dióxido de nitrógeno (NO₂)", corto: "NO₂ anual",
    estadisticoTexto: "Media anual", unidad: "µg/m³",
    tipoLimite: "Valor límite anual (salud)", limite: 40, limiteTexto: "40 µg/m³",
    capturaMin: 85, decimales: 1, conDescuento: false, proteccion: "salud",
  },
  {
    id: "NO2_VLH", magnitud: "NO2", valorLegislado: "VLH", estadistico: "sup200",
    nombre: "Dióxido de nitrógeno (NO₂)", corto: "NO₂ horario",
    estadisticoTexto: "Horas > 200 µg/m³ en el año", unidad: "horas",
    tipoLimite: "Valor límite horario (salud)", limite: 18, limiteTexto: "18 horas/año (> 200 µg/m³)",
    capturaMin: 85, decimales: 0, conDescuento: false, proteccion: "salud",
  },
  {
    id: "PM10_VLD", magnitud: "PM10", valorLegislado: "VLD", estadistico: "sup50",
    nombre: "Partículas PM10", corto: "PM10 diario",
    estadisticoTexto: "Días con media > 50 µg/m³", unidad: "días",
    tipoLimite: "Valor límite diario (salud)", limite: 35, limiteTexto: "35 días/año (> 50 µg/m³)",
    capturaMin: 85, decimales: 0, conDescuento: true, proteccion: "salud",
  },
  {
    id: "PM10_VLA", magnitud: "PM10", valorLegislado: "VLA", estadistico: "media",
    nombre: "Partículas PM10", corto: "PM10 anual",
    estadisticoTexto: "Media anual", unidad: "µg/m³",
    tipoLimite: "Valor límite anual (salud)", limite: 40, limiteTexto: "40 µg/m³",
    capturaMin: 85, decimales: 1, conDescuento: true, proteccion: "salud",
  },
  {
    id: "PM2.5_VLA", magnitud: "PM2.5", valorLegislado: "VLA", estadistico: "media",
    nombre: "Partículas PM2,5", corto: "PM2,5 anual",
    estadisticoTexto: "Media anual", unidad: "µg/m³",
    tipoLimite: "Valor límite anual (salud)", limite: 25, limiteTexto: "25 µg/m³",
    capturaMin: 85, decimales: 1, conDescuento: false, proteccion: "salud",
  },
  {
    id: "O3_VOS", magnitud: "O3", valorLegislado: "VOS", estadistico: "sup120_3annos",
    nombre: "Ozono (O₃)", corto: "O₃ salud",
    estadisticoTexto: "Días > 120 µg/m³ (media de 3 años)", unidad: "días/año",
    tipoLimite: "Valor objetivo para la salud", limite: 25, limiteTexto: "25 días/año (media de 3 años)",
    capturaMin: 85, decimales: 0, conDescuento: false, proteccion: "salud",
  },
  {
    id: "O3_VOV", magnitud: "O3", valorLegislado: "VOV", estadistico: "supAOT40_5annos",
    nombre: "Ozono (O₃)", corto: "O₃ vegetación",
    estadisticoTexto: "AOT40 mayo–julio (media de 5 años)", unidad: "µg/m³·h",
    tipoLimite: "Valor objetivo para la vegetación", limite: 18000, limiteTexto: "18.000 µg/m³·h (media de 5 años)",
    capturaMin: 85, decimales: 0, conDescuento: false, proteccion: "vegetacion",
  },
  {
    id: "SO2_VLD", magnitud: "SO2", valorLegislado: "VLD", estadistico: "sup125",
    nombre: "Dióxido de azufre (SO₂)", corto: "SO₂ diario",
    estadisticoTexto: "Días con media > 125 µg/m³", unidad: "días",
    tipoLimite: "Valor límite diario (salud)", limite: 3, limiteTexto: "3 días/año (> 125 µg/m³)",
    capturaMin: 85, decimales: 0, conDescuento: false, proteccion: "salud",
  },
  {
    id: "SO2_VLH", magnitud: "SO2", valorLegislado: "VLH", estadistico: "sup350",
    nombre: "Dióxido de azufre (SO₂)", corto: "SO₂ horario",
    estadisticoTexto: "Horas > 350 µg/m³ en el año", unidad: "horas",
    tipoLimite: "Valor límite horario (salud)", limite: 24, limiteTexto: "24 horas/año (> 350 µg/m³)",
    capturaMin: 85, decimales: 0, conDescuento: false, proteccion: "salud",
  },
  {
    id: "CO_VLA", magnitud: "CO", valorLegislado: "VLA", estadistico: "maxocto",
    nombre: "Monóxido de carbono (CO)", corto: "CO octohorario",
    estadisticoTexto: "Máxima diaria de medias de 8 horas", unidad: "mg/m³",
    tipoLimite: "Valor límite (salud)", limite: 10, limiteTexto: "10 mg/m³",
    capturaMin: 85, decimales: 2, conDescuento: false, proteccion: "salud",
  },
  {
    id: "C6H6_VLA", magnitud: "C6H6", valorLegislado: "VLA", estadistico: "media",
    nombre: "Benceno (C₆H₆)", corto: "Benceno",
    estadisticoTexto: "Media anual", unidad: "µg/m³",
    tipoLimite: "Valor límite anual (salud)", limite: 5, limiteTexto: "5 µg/m³",
    capturaMin: 85, decimales: 2, conDescuento: false, proteccion: "salud",
  },
  {
    id: "Pb_VLA", magnitud: "Pb", valorLegislado: "VLA", estadistico: "media",
    nombre: "Plomo (Pb en PM10)", corto: "Plomo",
    estadisticoTexto: "Media anual", unidad: "µg/m³",
    tipoLimite: "Valor límite anual (salud)", limite: 0.5, limiteTexto: "0,5 µg/m³",
    capturaMin: 50, decimales: 3, conDescuento: false, proteccion: "salud",
  },
  {
    id: "As_VOA", magnitud: "As", valorLegislado: "VOA", estadistico: "media",
    nombre: "Arsénico (As en PM10)", corto: "Arsénico",
    estadisticoTexto: "Media anual", unidad: "ng/m³",
    tipoLimite: "Valor objetivo anual (salud)", limite: 6, limiteTexto: "6 ng/m³",
    capturaMin: 50, decimales: 2, conDescuento: false, proteccion: "salud",
  },
  {
    id: "Cd_VOA", magnitud: "Cd", valorLegislado: "VOA", estadistico: "media",
    nombre: "Cadmio (Cd en PM10)", corto: "Cadmio",
    estadisticoTexto: "Media anual", unidad: "ng/m³",
    tipoLimite: "Valor objetivo anual (salud)", limite: 5, limiteTexto: "5 ng/m³",
    capturaMin: 50, decimales: 2, conDescuento: false, proteccion: "salud",
  },
  {
    id: "Ni_VOA", magnitud: "Ni", valorLegislado: "VOA", estadistico: "media",
    nombre: "Níquel (Ni en PM10)", corto: "Níquel",
    estadisticoTexto: "Media anual", unidad: "ng/m³",
    tipoLimite: "Valor objetivo anual (salud)", limite: 20, limiteTexto: "20 ng/m³",
    capturaMin: 50, decimales: 2, conDescuento: false, proteccion: "salud",
  },
  {
    id: "BAP_VOA", magnitud: "BAP", valorLegislado: "VOA", estadistico: "media",
    nombre: "Benzo(a)pireno (B(a)P en PM10)", corto: "Benzo(a)pireno",
    estadisticoTexto: "Media anual", unidad: "ng/m³",
    tipoLimite: "Valor objetivo anual (salud)", limite: 1, limiteTexto: "1 ng/m³",
    capturaMin: 33, decimales: 2, conDescuento: false, proteccion: "salud",
  },
  {
    id: "NOx_NC", magnitud: "NOx", valorLegislado: "NC", estadistico: "media",
    nombre: "Óxidos de nitrógeno (NOx)", corto: "NOx vegetación",
    estadisticoTexto: "Media anual", unidad: "µg/m³",
    tipoLimite: "Nivel crítico anual (vegetación)", limite: 30, limiteTexto: "30 µg/m³",
    capturaMin: 85, decimales: 1, conDescuento: false, proteccion: "vegetacion",
  },
  {
    id: "SO2_NC_A", magnitud: "SO2", valorLegislado: "NC_A", estadistico: "media",
    nombre: "Dióxido de azufre (SO₂)", corto: "SO₂ ecosistemas",
    estadisticoTexto: "Media anual", unidad: "µg/m³",
    tipoLimite: "Nivel crítico anual (ecosistemas)", limite: 20, limiteTexto: "20 µg/m³",
    capturaMin: 85, decimales: 1, conDescuento: false, proteccion: "vegetacion",
  },
  {
    id: "SO2_NC_I", magnitud: "SO2", valorLegislado: "NC_I", estadistico: "media_invernal",
    nombre: "Dióxido de azufre (SO₂)", corto: "SO₂ invernal",
    estadisticoTexto: "Media invernal (1 oct – 31 mar)", unidad: "µg/m³",
    tipoLimite: "Nivel crítico invernal (ecosistemas)", limite: 20, limiteTexto: "20 µg/m³",
    capturaMin: 85, decimales: 1, conDescuento: false, proteccion: "vegetacion",
  },
];

const CRITERIO_POR_CLAVE = new Map(CRITERIOS_AIRE.map((c) => [`${c.magnitud}|${c.valorLegislado}`, c]));

const TIPO_ESTACION_MAP = { TRAFICO: "Tráfico", TRÁFICO: "Tráfico", FONDO: "Fondo", INDUSTRIAL: "Industrial" };
const AREA_MAP = { URBANA: "Urbana", SUBURBANA: "Suburbana", RURAL: "Rural" };
const COD_TIPO_ESTACION = { T: "Tráfico", F: "Fondo", I: "Industrial" };
const COD_AREA = { U: "Urbana", S: "Suburbana", R: "Rural" };

function codigoEval(tipoEval) {
  const s = String(tipoEval ?? "").toLowerCase();
  if (s.includes("fija")) return "f";
  if (s.includes("indicativa")) return "i";
  if (s.includes("aleatoria")) return "a";
  if (s.includes("campa")) return "c";
  return "m";
}

function mediana(valores) {
  if (!valores.length) return null;
  const ord = [...valores].sort((a, b) => a - b);
  const m = Math.floor(ord.length / 2);
  return ord.length % 2 ? ord[m] : (ord[m - 1] + ord[m]) / 2;
}

/**
 * Clasifica una medición de estación según el propio criterio del MITECO y el mínimo de captura
 * para evaluación fija del RD 102/2011:
 *   "n" = sin datos suficientes para evaluación fija
 *   "s" = supera el valor legal (tras descuento natural si es PM10)
 *   "d" = supera antes del descuento de fuentes naturales, pero cumple tras el descuento oficial
 *   "c" = cumple el valor legal
 */
export function clasificarMedicion(criterio, { valor, pDatos, evalCod, sit, situacion, superacion, valorDesc }) {
  if (valor === null || evalCod !== "f" || pDatos === null || pDatos < criterio.capturaMin) return "n";
  const marcaSup = /^sup/i.test(superacion ?? "");
  const marcaSitMayor = String(situacion ?? "").startsWith(">");
  const superaBruto = marcaSup && marcaSitMayor;
  if (!superaBruto) return "c";
  if (criterio.conDescuento) {
    const soloAntesDeDescuento =
      String(sit ?? "") === "6" ||
      /descuento/i.test(superacion ?? "") ||
      (valorDesc !== null && valorDesc <= criterio.limite);
    if (soloAntesDeDescuento) return "d";
  }
  return "s";
}

/** Deduplica filas repetidas de la misma estación y criterio (cuando una estación evalúa varias zonas vecinas o tiene dos captadores). */
function resumirAno(evaluacion) {
  const { ano, mediciones, descuentos, resumenZonas } = evaluacion;
  const descPorPunto = new Map();
  const descPorEoi = new Map();
  for (const d of descuentos) {
    const [eoi, mag, punto, , , , mediaDesc, , sup50Desc] = d;
    if (mag !== "PM10") continue;
    descPorPunto.set(`${eoi}|${punto}`, { mediaDesc, sup50Desc });
    if (!descPorEoi.has(eoi)) descPorEoi.set(eoi, { mediaDesc, sup50Desc });
  }

  const mejoresPorCriterio = new Map(CRITERIOS_AIRE.map((c) => [c.id, new Map()]));
  const estacionesEval = new Map();

  for (const row of mediciones) {
    const [eoi, estacion, ccaa, , , tipoEsta, mag, vl, , tipoEval, punto, valor, pDatos, sit, situacion, superacion] = row;
    const criterio = CRITERIO_POR_CLAVE.get(`${mag}|${vl}`);
    if (!criterio) continue;

    if (!estacionesEval.has(eoi)) {
      estacionesEval.set(eoi, { eoi, nombre: estacion, ccaa: comunidad(ccaa) ?? ccaa, tipoEsta });
    }

    const evalCod = codigoEval(tipoEval);
    const desc = criterio.conDescuento ? (descPorPunto.get(`${eoi}|${punto}`) ?? descPorEoi.get(eoi) ?? null) : null;
    const valorDesc = desc ? (vl === "VLD" ? desc.sup50Desc : vl === "VLA" ? desc.mediaDesc : null) : null;
    const estado = clasificarMedicion(criterio, { valor, pDatos, evalCod, sit, situacion, superacion, valorDesc });
    // Prioridad para elegir entre dos captadores en la misma estación: medición fija con datos suficientes, luego mayor captura.
    const prioridad = (estado !== "n" ? 4 : 0) + (evalCod === "f" ? 2 : 0) + (pDatos ?? -1) / 1000;
    const mapa = mejoresPorCriterio.get(criterio.id);
    const previa = mapa.get(eoi);
    if (!previa || prioridad > previa.prioridad) {
      mapa.set(eoi, { eoi, valor, pDatos, evalCod, estado, valorDesc, prioridad });
    }
  }

  const estadisticas = {};
  for (const c of CRITERIOS_AIRE) {
    const lista = [...mejoresPorCriterio.get(c.id).values()];
    const validos = [];
    let cumplen = 0;
    let descuento = 0;
    let superan = 0;
    let insuficientes = 0;
    for (const m of lista) {
      if (m.estado === "n") {
        insuficientes++;
      } else {
        if (m.estado === "c") cumplen++;
        else if (m.estado === "d") descuento++;
        else superan++;
        if (m.valor !== null) validos.push(m.valor);
      }
    }
    estadisticas[c.id] = {
      est: lista.length,
      validas: cumplen + descuento + superan,
      cumplen,
      descuento,
      superan,
      insuficientes,
      media: validos.length ? redondea(validos.reduce((a, b) => a + b, 0) / validos.length, c.decimales) : null,
      mediana: validos.length ? redondea(mediana(validos), c.decimales) : null,
      max: validos.length ? redondea(Math.max(...validos), c.decimales) : null,
    };
  }

  return { ano, resumenZonas, estacionesEval, mejoresPorCriterio, estadisticas };
}

/**
 * Construye el JSON de `/calidad-aire` a partir de uno o varios años de evaluación reducida y la
 * metainformación de estaciones. Si se pasa `publicada`, conserva los años anteriores ya publicados.
 */
export function calidadAire(evaluaciones, metaEstaciones, { publicada, actualizado } = {}) {
  const meta = leerEstacionesReducidas(typeof metaEstaciones === "string" || Buffer.isBuffer(metaEstaciones) || metaEstaciones instanceof Uint8Array ? metaEstaciones : JSON.stringify(metaEstaciones));
  const evals = evaluaciones.map((e) =>
    leerEvaluacionReducida(typeof e === "string" || Buffer.isBuffer(e) || e instanceof Uint8Array ? e : JSON.stringify(e)),
  );
  exige(evals.length > 0, "no hay ninguna evaluación anual de calidad del aire");

  const porAno = new Map();
  // Si ya hay histórico publicado, conservar años anteriores que no vengan en la pasada actual.
  if (publicada?.anos && publicada?.historico) {
    for (let i = 0; i < publicada.anos.length; i++) {
      const a = publicada.anos[i];
      const stats = {};
      for (const c of CRITERIOS_AIRE) {
        if (publicada.historico[c.id]?.[i]) stats[c.id] = publicada.historico[c.id][i];
      }
      if (Object.keys(stats).length) porAno.set(a, { ano: a, estadisticas: stats });
    }
  }

  const resumidos = evals.map(resumirAno).sort((a, b) => a.ano - b.ano);
  for (const r of resumidos) porAno.set(r.ano, r);

  const anos = [...porAno.keys()].sort((a, b) => a - b);
  const ultimo = resumidos.at(-1);

  const metaPorEoi = new Map(meta.estaciones.map((e) => [e[0], e]));
  const eoisUltimo = [...ultimo.estacionesEval.keys()].sort();
  const estaciones = [];
  const idxPorEoi = new Map();
  let sinCoordenadas = 0;

  for (const eoi of eoisUltimo) {
    const ev = ultimo.estacionesEval.get(eoi);
    const m = metaPorEoi.get(eoi);
    const codArea = ev.tipoEsta?.[0];
    const codTipo = ev.tipoEsta?.[1];
    const ccaa = comunidad(m?.[2] ?? ev.ccaa) ?? ev.ccaa;
    const lat = m ? m[5] : null;
    const lon = m ? m[6] : null;
    if (lat === null || lon === null) sinCoordenadas++;
    idxPorEoi.set(eoi, estaciones.length);
    estaciones.push({
      id: eoi,
      nombre: m?.[1] || ev.nombre || eoi,
      ccaa,
      prov: m?.[3] || null,
      mun: m?.[4] || null,
      lat,
      lon,
      tipo: (m && TIPO_ESTACION_MAP[m[8].toUpperCase()]) || COD_TIPO_ESTACION[codTipo] || null,
      area: (m && AREA_MAP[m[9].toUpperCase()]) || COD_AREA[codArea] || null,
    });
  }

  const medidas = {};
  for (const c of CRITERIOS_AIRE) {
    const lista = [...ultimo.mejoresPorCriterio.get(c.id).values()]
      .sort((a, b) => a.eoi.localeCompare(b.eoi))
      .map((m) => {
        const fila = [idxPorEoi.get(m.eoi), m.valor, m.pDatos, m.evalCod, m.estado];
        if (m.valorDesc !== null) fila.push(m.valorDesc);
        return fila;
      });
    medidas[c.id] = lista;
  }

  const historico = {};
  for (const c of CRITERIOS_AIRE) {
    historico[c.id] = anos.map((a) => porAno.get(a)?.estadisticas?.[c.id] ?? null);
  }

  const stNo2 = ultimo.estadisticas.NO2_VLA;
  const stPm10 = ultimo.estadisticas.PM10_VLD;
  const stO3 = ultimo.estadisticas.O3_VOS;

  return {
    slug: SLUG_AIRE,
    fuentes: [FUENTE_AIRE_EVAL, FUENTE_AIRE_ESTACIONES],
    ano: ultimo.ano,
    hasta: String(ultimo.ano),
    ...(actualizado ? { actualizado } : {}),
    anos,
    sinCoordenadas,
    criterios: CRITERIOS_AIRE,
    resumenZonas: ultimo.resumenZonas,
    estaciones,
    medidas,
    historico,
    // Campos resumen compatibles con `scripts/lista.mjs` para la ficha de `/datos`.
    cifras: [
      { valor: stNo2.media ?? 0, decimales: 1, unidad: "µg/m³", texto: `media anual de NO₂ en ${stNo2.validas} estaciones fijas (${ultimo.ano})` },
      { valor: stO3.superan, decimales: 0, unidad: "", texto: `estaciones fijas sobre el valor objetivo de ozono para la salud (${ultimo.ano})` },
      { valor: stPm10.superan, decimales: 0, unidad: "", texto: `estaciones fijas sobre el límite diario de PM10 tras descuento natural (${ultimo.ano})` },
    ],
    graficos: [
      {
        titulo: "Media anual de NO₂ en estaciones fijas",
        nota: "Media de las estaciones con medición fija y al menos 85 % de datos válidos.",
        periodos: anos.map(String),
        unidad: "µg/m³",
        decimales: 1,
        desdeCero: true,
        series: [{ nombre: "NO₂ (media anual)", valores: historico.NO2_VLA.map((h) => h?.media ?? null) }],
      },
    ],
    tablas: [
      {
        titulo: `Resumen de contaminantes legislados (${ultimo.ano})`,
        nota: "Estaciones con datos suficientes para evaluación fija (RD 102/2011) separadas de las estaciones sin datos suficientes.",
        columnas: [
          { id: "criterio", nombre: "Contaminante y criterio", texto: true },
          { id: "limite", nombre: "Valor legal", texto: true },
          { id: "cumplen", nombre: "Cumplen", decimales: 0 },
          { id: "descuento", nombre: "Tras descuento", decimales: 0 },
          { id: "superan", nombre: "Superan", decimales: 0 },
          { id: "insuficientes", nombre: "Sin datos suficientes", decimales: 0 },
        ],
        filas: CRITERIOS_AIRE.map((c) => {
          const st = ultimo.estadisticas[c.id];
          return [`${c.nombre} (${c.valorLegislado})`, c.limiteTexto, st.cumplen, st.descuento, st.superan, st.insuficientes];
        }),
      },
    ],
  };
}

/** Convierte un extracto bruto de /dev/shm (2018-2023) al formato canónico del reductor, sin leer nunca propiedades. */
function normalizarBrutoHistorico(bruto) {
  const { year, eval_headers: hdr, eval_rows: rows, desc_headers: dhdr, desc_rows: drows, resumen_rows: rrows } = bruto;
  const inv = Object.fromEntries(Object.entries(hdr).map(([col, name]) => [String(name).trim().toUpperCase(), col]));
  const limpia = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
  const num = (v, d = null) => {
    if (v === undefined || v === null || String(v).trim() === "") return null;
    const n = Number(String(v).trim().replace(",", "."));
    if (!Number.isFinite(n)) return null;
    return d !== null ? Math.round(n * 10 ** d) / 10 ** d : Number(n.toPrecision(12));
  };
  const mediciones = [];
  for (const r of rows) {
    const eoi = limpia(r[inv.EOI_STATION_CODE]);
    if (!eoi) continue;
    mediciones.push([
      eoi,
      limpia(r[inv.ESTACION]),
      limpia(r[inv.CCAA]),
      limpia(r[inv.CODIGO_ZONA]),
      limpia(r[inv.NOMBRE_ZONA]),
      limpia(r[inv.TIPO_ESTA]),
      limpia(r[inv.MAGNITUD]),
      limpia(r[inv.VALOR_LEGISLADO]),
      limpia(r[inv.ESTADISTICO]),
      limpia(r[inv.TIPO_EVAL]).replace(/Ã±/g, "ñ").toLowerCase(),
      limpia(r[inv.PUNTO_MUESTREO]),
      num(r[inv.VALOR]),
      num(r[inv.P_DATOS], 2),
      inv.SIT ? limpia(r[inv.SIT]) : "",
      limpia(r[inv.SITUACION]),
      inv.SUPERACION ? limpia(r[inv.SUPERACION]) : "",
    ]);
  }
  const dinv = Object.fromEntries(Object.entries(dhdr ?? {}).map(([col, name]) => [String(name).trim().toUpperCase(), col]));
  const descuentos = [];
  for (const dr of drows ?? []) {
    const eoi = limpia(dr[dinv.COD_EUROPEO]);
    if (!eoi) continue;
    descuentos.push([
      eoi,
      limpia(dr[dinv.MAGNI ?? dinv.MAGNITUD]),
      limpia(dr[dinv.PUNTO_MUESTREO]),
      num(dr[dinv.N_DATOS], 0),
      num(dr[dinv.N_DATOS_V], 0),
      num(dr[dinv.MEDIA]),
      num(dr[dinv.MEDIA_DESC]),
      num(dr[dinv.SUP_50 ?? dinv.SUP50], 0),
      num(dr[dinv.SUP_50_DESC ?? dinv.SUP50_DESC], 0),
    ]);
  }
  return { version: 1, ano: year, resumenZonas: { filas: [], notas: [], origen: (rrows ?? []).length }, mediciones, descuentos };
}

// Ejecución directa para generar `public/data/caja/calidad-aire.json` desde extractos limpios locales.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [carpeta] = process.argv.slice(2);
  if (!carpeta) throw new Error("Uso: node scripts/caja-calidad-aire.mjs <carpeta con extractos>");
  const metaJson = reducirEstacionesAire(await readFile(`${carpeta}/metainformacion-2025.xlsx`));
  const eval2025 = reducirEvaluacionAire(await readFile(`${carpeta}/evaluacion-2025.xlsx`));
  const eval2024 = reducirEvaluacionAire(await readFile(`${carpeta}/evaluacion-2024.xlsx`));
  // Guardar también los extractos limpios en la carpeta de trabajo para reproducibilidad.
  await writeFile(`${carpeta}/extracto-estaciones-2025.json`, metaJson);
  await writeFile(`${carpeta}/extracto-2025.json`, eval2025);
  await writeFile(`${carpeta}/extracto-2024.json`, eval2024);

  const historicos = [];
  for (const ano of [2018, 2019, 2020, 2021, 2022, 2023]) {
    const bruto = JSON.parse(await readFile(`${carpeta}/extracto-bruto-${ano}.json`, "utf8"));
    const limpio = normalizarBrutoHistorico(bruto);
    await writeFile(`${carpeta}/extracto-${ano}.json`, `${JSON.stringify(limpio)}\n`);
    historicos.push(limpio);
  }

  const pagina = calidadAire([...historicos, eval2024, eval2025], metaJson);
  await writeFile(new URL(`../public/data/caja/${SLUG_AIRE}.json`, import.meta.url), `${JSON.stringify(pagina)}\n`);
  console.log(`Calidad del aire ${pagina.anos[0]}–${pagina.ano}: ${pagina.estaciones.length} estaciones (${pagina.sinCoordenadas} sin coordenadas), ${pagina.criterios.length} criterios legales`);
}
