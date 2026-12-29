// Dependencia (SAAD, Imserso): solicitudes, fases de espera y prestaciones por comunidad (OD-112).
// Lo último sale del Excel mensual (.xlsx) que graba la caja negra; los cierres anuales comparables desde
// 2009 (expedientes en vigor) viven en scripts/datos/pasado.json.
import { COMUNIDADES, comunidad, exige, lineasDe, numero, redondea, suma } from "./caja-comun.mjs";
import { readWorkbook } from "./presas-gran-canaria.mjs";
import { leerXls } from "./xls.mjs";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const dos = (n) => String(n).padStart(2, "0");
const texto = (v) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const entero = (v) => (num(v) == null ? null : Math.round(v));

const PRESTACIONES = [
  ["F", "Prevención y promoción de la autonomía"],
  ["H", "Teleasistencia"],
  ["J", "Ayuda a domicilio"],
  ["L", "Centros de día y de noche"],
  ["N", "Atención residencial"],
  ["P", "Prestación económica vinculada al servicio"],
  ["R", "Cuidados en el entorno familiar"],
  ["T", "Asistencia personal"],
];

const EVO_FILAS = [
  [/^solicitudes$/i, "solicitudes"],
  [/^resoluciones de grado$/i, "resoluciones"],
  [/^personas.*con derecho/i, "conDerecho"],
  [/^(?:resoluciones de pia|personas.*con prestaci[oó]n)$/i, "conPia"],
  [/^(?:lista de espera|pers\..*sin resol\. de pia)$/i, "pendPia"],
  [/^prestaciones$/i, "prestaciones"],
];

const fechaExcel = (v) => {
  if (typeof v === "number" && v > 39_000 && v < 60_000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000).toISOString().slice(0, 7);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto(v));
  return m ? `${m[3]}-${dos(m[2])}` : null;
};

/** Agrupa las celdas `{ B10: "Andalucía", D10: 481617 }` de una hoja por número de fila. */
function filasDe(celdas) {
  const filas = new Map();
  for (const [ref, v] of Object.entries(celdas ?? {})) {
    const m = /^([A-Z]+)(\d+)$/.exec(ref);
    if (!m) continue;
    const n = Number(m[2]);
    if (!filas.has(n)) filas.set(n, {});
    filas.get(n)[m[1]] = v;
  }
  return [...filas.entries()].sort(([a], [b]) => a - b).map(([, f]) => f);
}

const esTotal = (nombre) => /^total(?:\s+nacional)?$/i.test(nombre);
/** Normaliza el nombre territorial del Imserso («Rioja, La», «Ceuta y Melilla», «Total Nacional»). */
function territorio(nombre) {
  const limpio = texto(nombre);
  if (!limpio || /^(?:á|a)mbito territorial$/i.test(limpio)) return null;
  if (esTotal(limpio)) return "España";
  if (/ceuta\s+y\s+melilla/i.test(limpio)) return "Ceuta y Melilla";
  return comunidad(limpio);
}

/** Extrae el mes (`YYYY-MM`) de «Situación a 30 de noviembre de 2026». */
function fechaDe(textos) {
  for (const t of textos) {
    const m = /situaci[oó]n a \d+ de ([a-záéíóúñ]+) de (\d{4})/i.exec(texto(t));
    if (!m) continue;
    const mes = MESES.indexOf(m[1].toLowerCase()) + 1;
    if (mes) return `${m[2]}-${dos(mes)}`;
  }
  return null;
}

/**
 * Lee un informe mensual del SAAD en `.xlsx` (2023 en adelante):
 * devuelve `{ hasta, total, comunidades, prestaciones, evolucion }`.
 */
export function leerDependencia(bytes) {
  const hojas = readWorkbook(bytes, /^(21solsaad|31dictsaad|41benpresaad|9TiempoEspera|10pendResol|10pendPrest|12BenefEfect|EVO)$/);
  const exigeHoja = (nombre) => { exige(hojas[nombre], `falta la hoja ${nombre} en el informe del SAAD`); return filasDe(hojas[nombre]); };
  const [dict, ben, pResol, pPrest, efect, espera] = ["31dictsaad", "41benpresaad", "10pendResol", "10pendPrest", "12BenefEfect", "9TiempoEspera"].map(exigeHoja);

  const hasta = fechaDe([...Object.values(hojas["21solsaad"] ?? {}), ...Object.values(hojas["31dictsaad"] ?? {})]);
  exige(hasta, "el informe del SAAD no dice su fecha");

  const tabla = (filas, colDato) => {
    const mapa = new Map();
    for (const f of filas) {
      const lugar = territorio(f.B);
      if (!lugar || num(f[colDato]) == null) continue;
      mapa.set(lugar, f);
    }
    exige(mapa.has("España") && mapa.size >= 19, "faltan comunidades en el informe del SAAD");
    return mapa;
  };

  const [tDict, tBen, tResol, tPrest, tEfect, tEspera] = [
    tabla(dict, "D"), tabla(ben, "D"), tabla(pResol, "C"), tabla(pPrest, "C"), tabla(efect, "D"), tabla(espera, "D"),
  ];

  const leerLugar = (lugar) => {
    const d = tDict.get(lugar), b = tBen.get(lugar), r = tResol.get(lugar), p = tPrest.get(lugar), e = tEfect.get(lugar), t = tEspera.get(lugar);
    exige(d && b && r && p && e, `faltan tablas de ${lugar} en el informe del SAAD`);
    const registro = {
      lugar,
      solicitudes: entero(d.D),
      resoluciones: entero(d.H),
      conDerecho: entero(d.T),
      sinGrado: entero(d.W),
      conPia: entero(b.D),
      atendidas: entero(e.F),
      prestaciones: entero(b.V),
      pendValoracion: entero(r.C),
      pendValoracion6m: entero(r.H),
      pendPia: entero(p.C),
      pendPia6m: entero(p.H),
      sinEfectiva: entero(e.I),
      sinEfectiva6m: entero(e.P),
      diasGrado: entero(t?.E),
      diasPia: entero(t?.H),
      diasTotal: entero(t?.K),
    };
    exige(registro.solicitudes - registro.resoluciones === registro.pendValoracion, `no cuadra la espera de valoración en ${lugar}`);
    exige(registro.conDerecho - registro.conPia === registro.pendPia, `no cuadra la espera de PIA en ${lugar}`);
    exige(registro.conPia - registro.atendidas === registro.sinEfectiva, `no cuadran las prestaciones efectivas en ${lugar}`);
    return registro;
  };

  const total = leerLugar("España");
  const orden = tDict.has("Ceuta y Melilla") ? [...COMUNIDADES.filter((c) => c !== "Ceuta" && c !== "Melilla"), "Ceuta y Melilla"] : COMUNIDADES;
  const comunidades = orden.map(leerLugar);

  // Comprobar que las comunidades suman exactamente el total nacional.
  for (const campo of ["solicitudes", "pendValoracion", "pendPia", "sinEfectiva", "atendidas", "prestaciones"]) {
    exige(suma(comunidades.map((c) => c[campo])) === total[campo], `las comunidades no suman el total nacional en ${campo}`);
  }

  // Desglose por tipo de prestación en el total nacional.
  const filaBen = tBen.get("España");
  const prestaciones = PRESTACIONES.map(([col, nombre]) => ({ nombre, valor: entero(filaBen[col]) }));
  exige(prestaciones.every((p) => p.valor != null) && suma(prestaciones.map((p) => p.valor)) === total.prestaciones, "los tipos de prestación no suman el total");

  // Cierres anuales en EVO (para cubrir huecos de años recientes sin depender de ficheros sueltos).
  const evolucion = {};
  if (hojas.EVO) {
    const filasEvo = filasDe(hojas.EVO);
    const cab = filasEvo.find((f) => Object.entries(f).filter(([c, v]) => /^[C-L]$/.test(c) && fechaExcel(v)).length >= 4);
    if (cab) {
      const cols = Object.entries(cab)
        .filter(([c]) => /^[C-L]$/.test(c))
        .map(([c, v]) => [c, fechaExcel(v)])
        .filter(([, p]) => p && p.endsWith("-12") && p < hasta);
      const porCampo = {};
      for (const f of filasEvo) {
        const clave = EVO_FILAS.find(([re]) => re.test(texto(f.B)))?.[1];
        if (!clave) continue;
        for (const [c, p] of cols) {
          const val = entero(f[c]);
          if (val != null) (porCampo[p] ??= {})[clave] = val;
        }
      }
      for (const [p, v] of Object.entries(porCampo)) {
        if (v.solicitudes != null && v.resoluciones != null && v.conPia != null && v.pendPia != null && v.prestaciones != null) {
          evolucion[p] = [v.solicitudes, v.conPia, v.prestaciones, v.solicitudes - v.resoluciones, v.pendPia, null];
        }
      }
    }
  }

  return { hasta, total, comunidades, prestaciones, evolucion };
}

/**
 * Lee un cierre histórico en `.xls` (2012-2022, expedientes en vigor):
 * devuelve `{ periodo, serie: [solicitudes, conPia, prestaciones, pendValoracion, pendPia, null] }`.
 */
export function leerDependenciaXls(bytes) {
  const hojas = leerXls(bytes);
  const dict = hojas["4dictsaad"] ?? hojas["21dictsaad"];
  const ben = hojas["7benpresaad"] ?? hojas["31benpresaad"];
  exige(dict && ben, "el XLS del SAAD no trae las tablas de dictámenes y prestaciones");
  const periodo = fechaDe(dict.slice(0, 8).flat());
  exige(periodo, "el XLS del SAAD no dice su fecha");

  const filaTotal = (filas) => filas.findLast((f) => f.some((v) => typeof v === "string" && esTotal(texto(v))));
  const [dTot, bTot] = [filaTotal(dict), filaTotal(ben)];
  exige(dTot && bTot, `falta la fila TOTAL en el SAAD de ${periodo}`);

  // En 4dictsaad / 21dictsaad los enteros grandes van en orden fijo: Solicitudes, [Valoraciones en 2012-13], Resoluciones, Grado III, Grado II, Grado I, Con derecho [, Sin grado].
  const cabDict = dict.find((f) => f.some((v) => /solicitudes/i.test(texto(v))) && f.some((v) => /grado iii/i.test(texto(v))));
  exige(cabDict, `falta la cabecera de dictámenes en ${periodo}`);
  const col = (re) => cabDict.findIndex((v) => re.test(texto(v)));
  const iSol = col(/^solicitudes$/i);
  const iRes = col(/^(?:dict[aá]menes|resoluciones)/i);
  const iDer = col(/con derecho/i);
  exige(iSol >= 0 && iRes >= 0 && iDer >= 0, `no se reconocen las columnas de dictámenes en ${periodo}`);

  const solicitudes = entero(dTot[iSol]);
  const resoluciones = entero(dTot[iRes]);
  const conDerecho = entero(dTot[iDer]);
  // En 7benpresaad / 31benpresaad: primer entero grande = personas con PIA/prestación; último entero grande = total prestaciones.
  const enterosBen = bTot.filter((v) => typeof v === "number" && Number.isInteger(v) && v > 1000);
  const conPia = enterosBen[0];
  const prestaciones = enterosBen.at(-1);

  exige(solicitudes > resoluciones && resoluciones > conDerecho && conDerecho > conPia && prestaciones >= conPia, `las cifras del SAAD de ${periodo} no cuadran`);
  return { periodo, serie: [solicitudes, conPia, prestaciones, solicitudes - resoluciones, conDerecho - conPia, null] };
}

/**
 * Lee un informe histórico en PDF (2009-2011): devuelve `null` si no contiene la sección de
 * «expedientes en vigor» (2008 y principios de 2009 solo traen acumulados desde 2007, no comparables).
 */
export function leerDependenciaPdf(paginas) {
  const todas = paginas.map(lineasDe);
  const tieneVigor = todas.some((ls) => /expedientes en vigor/i.test(ls.join(" ")));
  if (!tieneVigor) return null;
  const periodo = fechaDe(todas[0] ?? []);
  exige(periodo, "el PDF del SAAD no dice su fecha");

  const busca = (re) => todas.find((ls) => re.test(ls.join(" ")) && !/índice/i.test(ls.join(" ")));
  const pDict = busca(/2\.4\./), pBen = busca(/2\.7\./);
  exige(pDict && pBen, `faltan las tablas 2.4 o 2.7 en el PDF del SAAD de ${periodo}`);

  // En los PDF apaisados de 2009-2011 los totales nacionales son los mayores enteros de cada columna:
  // en 2.4: [Solicitudes, Dictámenes, Con derecho, ...]; en 2.7: [Total prestaciones, Beneficiarios con prestación, ...].
  const mayores = (ls) => (ls.join(" ").match(/\b\d{1,3}(?:\.\d{3})+\b/g) ?? []).map(numero).filter((v) => v != null).sort((a, b) => b - a);
  const [solicitudes, resoluciones, conDerecho] = mayores(pDict);
  const [prestaciones, conPia] = mayores(pBen);

  exige(solicitudes > resoluciones && resoluciones > conDerecho && conDerecho > conPia && prestaciones >= conPia, `las cifras del PDF del SAAD de ${periodo} no cuadran`);
  return { periodo, serie: [solicitudes, conPia, prestaciones, solicitudes - resoluciones, conDerecho - conPia, null] };
}

/**
 * Construye la página `/dependencia` (`PaginaCaja`).
 * `fuentes`: uno o varios `.xlsx` mensuales grabados (en orden cronológico).
 * `antes`: cierres históricos `{ "2009-12": [solicitudes, conPia, prestaciones, pendValoracion, pendPia, sinEfectiva] }`.
 */
export function dependencia(fuentes, antes = {}) {
  const lista = Array.isArray(fuentes) ? fuentes : [fuentes];
  const leidos = lista.map(leerDependencia).sort((a, b) => (a.hasta < b.hasta ? -1 : a.hasta > b.hasta ? 1 : 0));
  const ultimo = leidos.at(-1);
  exige(ultimo, "no hay ningún informe del SAAD");

  // Serie histórica: pasado (2009-2025) + cierres de EVO si faltara alguno + informes mensuales grabados.
  const serie = new Map(Object.entries(antes));
  for (const [p, v] of Object.entries(ultimo.evolucion)) if (!serie.has(p)) serie.set(p, v);
  for (const l of leidos) {
    const t = l.total;
    serie.set(l.hasta, [t.solicitudes, t.conPia, t.prestaciones, t.pendValoracion, t.pendPia, t.sinEfectiva]);
  }
  const periodos = [...serie.keys()].sort();
  exige(periodos.length >= 6, "faltan años en el histórico de dependencia");

  const { total, comunidades, prestaciones } = ultimo;
  const esperandoTotal = total.pendValoracion + total.pendPia + total.sinEfectiva;
  const ratio = total.prestaciones / total.conPia;

  return {
    hasta: ultimo.hasta,
    cifras: [
      { valor: total.solicitudes, decimales: 0, unidad: "", texto: "solicitudes en vigor en el sistema de dependencia" },
      { valor: esperandoTotal, decimales: 0, unidad: "", texto: "personas esperando en alguna fase (valoración, PIA o prestación)" },
      { valor: total.atendidas, decimales: 0, unidad: "", texto: "personas atendidas con prestación efectiva" },
    ],
    graficos: [
      {
        titulo: "Solicitudes, personas atendidas y prestaciones",
        nota: "Expedientes en vigor al cierre de cada año desde 2009 y en el último mes publicado. En 2008 y hasta mayo de 2009 el Imserso solo publicaba acumulados desde 2007 sin restar bajas ni fallecimientos, por lo que no son comparables. Una persona atendida puede recibir más de una prestación.",
        periodos,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Solicitudes", valores: periodos.map((p) => serie.get(p)[0] ?? null) },
          { nombre: "Con resolución de PIA", valores: periodos.map((p) => serie.get(p)[1] ?? null) },
          { nombre: "Prestaciones", valores: periodos.map((p) => serie.get(p)[2] ?? null) },
        ],
      },
      {
        titulo: "Personas esperando, fase a fase",
        nota: "Las tres fases de la espera: primero sin valoración de grado, después con derecho pero sin programa individual (PIA) y por último con PIA pero aún sin prestación efectiva (desglose publicado desde 2023; antes queda en blanco). En julio de 2015 entró en vigor el grado I y la lista de espera de PIA dio un salto.",
        periodos,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Sin PIA (lista de espera)", valores: periodos.map((p) => serie.get(p)[4] ?? null) },
          { nombre: "Sin valoración de grado", valores: periodos.map((p) => serie.get(p)[3] ?? null) },
          { nombre: "Con PIA, sin prestación efectiva", valores: periodos.map((p) => serie.get(p)[5] ?? null) },
        ],
      },
    ],
    tablas: [
      {
        titulo: "Comunidad a comunidad: solicitudes, espera y atención",
        nota: "Expedientes en vigor en cada comunidad, separando las tres fases de la espera: pendientes de valoración de grado, con derecho pendientes de PIA y con PIA aún sin prestación efectiva. La espera media mide los días desde la solicitud hasta la resolución de PIA en las resoluciones de los últimos doce meses.",
        columnas: [
          { id: "lugar", nombre: "Comunidad" },
          { id: "solicitudes", nombre: "Solicitudes", decimales: 0 },
          { id: "valoracion", nombre: "Sin valorar", decimales: 0 },
          { id: "pia", nombre: "Sin PIA", decimales: 0 },
          { id: "efectiva", nombre: "Sin prestación efectiva", decimales: 0 },
          { id: "atendidas", nombre: "Atendidas", decimales: 0 },
          { id: "dias", nombre: "Espera media", unidad: "días", decimales: 0 },
        ],
        filas: [...comunidades]
          .sort((a, b) => b.solicitudes - a.solicitudes)
          .map((c) => [c.lugar, c.solicitudes, c.pendValoracion, c.pendPia, c.sinEfectiva, c.atendidas, c.diasTotal]),
        pie: ["España", total.solicitudes, total.pendValoracion, total.pendPia, total.sinEfectiva, total.atendidas, total.diasTotal],
        orden: "solicitudes",
      },
      {
        titulo: "Espera de más de seis meses y tiempos por fase",
        nota: "Personas que llevan seis meses o más esperando en cada fase sin motivo de exclusión no imputable a la Administración, y días medios de tramitación de cada tramo. La Ley de Dependencia fija un plazo máximo de seis meses desde la solicitud.",
        columnas: [
          { id: "lugar", nombre: "Comunidad" },
          { id: "valoracion6m", nombre: "Sin valorar ≥ 6 m.", decimales: 0 },
          { id: "pia6m", nombre: "Sin PIA ≥ 6 m.", decimales: 0 },
          { id: "efectiva6m", nombre: "Sin efectiva ≥ 6 m.", decimales: 0 },
          { id: "diasGrado", nombre: "Hasta grado", unidad: "días", decimales: 0 },
          { id: "diasPia", nombre: "De grado a PIA", unidad: "días", decimales: 0 },
        ],
        filas: [...comunidades]
          .sort((a, b) => b.pendPia6m - a.pendPia6m)
          .map((c) => [c.lugar, c.pendValoracion6m, c.pendPia6m, c.sinEfectiva6m, c.diasGrado, c.diasPia]),
        pie: ["España", total.pendValoracion6m, total.pendPia6m, total.sinEfectiva6m, total.diasGrado, total.diasPia],
        orden: "pia6m",
      },
      {
        titulo: "Qué prestaciones se dan",
        nota: `Prestaciones reconocidas en toda España. Cada persona con resolución de PIA recibe de media ${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ratio)} prestaciones.`,
        columnas: [
          { id: "tipo", nombre: "Prestación" },
          { id: "n", nombre: "Prestaciones", decimales: 0 },
          { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
        ],
        filas: [...prestaciones]
          .sort((a, b) => b.valor - a.valor)
          .map((p) => [p.nombre, p.valor, redondea((100 * p.valor) / total.prestaciones, 1)]),
        pie: ["Total", total.prestaciones, 100],
        orden: "n",
      },
    ],
  };
}
