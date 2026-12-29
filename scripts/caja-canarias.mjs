// Lógica pura de la página /canarias-alojamiento (OD-137): lee el cuadro del ISTAC de la Encuesta de
// Alojamiento Turístico de Canarias (C00065A_000038) y genera la página, con la evolución por temporada,
// por isla y zona turística, y el desglose de cada mes.
import { exige, leerCsv, llano, redondea, utf8 } from "./caja-comun.mjs";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const dos = (n) => String(n).padStart(2, "0");

/** Cada indicador del cuadro: cómo lo llamamos, su unidad y sus decimales. Ingresos van en miles de €. */
const MEDIDAS = {
  TASA_OCUPACION_PLAZA: { nombre: "Tasa de ocupación por plaza disponible", unidad: "%", decimales: 1 },
  TASA_OCUPACION_HABITACION: { nombre: "Tasa de ocupación por habitación o apartamento", unidad: "%", decimales: 1 },
  REVPAR: { nombre: "Ingresos por habitación disponible", unidad: "€", decimales: 0 },
  ADR: { nombre: "Tarifa media diaria", unidad: "€", decimales: 0 },
  INGRESOS_TOTALES: { nombre: "Ingresos totales", unidad: "mill. €", decimales: 0, mil: 1000 },
  PLAZAS: { nombre: "Plazas ofertadas", unidad: "plazas", decimales: 0 },
  HABITACIONES: { nombre: "Habitaciones o apartamentos ofertados", unidad: "habitaciones", decimales: 0 },
  ESTABLECIMIENTOS: { nombre: "Establecimientos abiertos", unidad: "establecimientos", decimales: 0 },
  EMPLEOS: { nombre: "Empleos", unidad: "empleos", decimales: 0 },
  EMPLEOS_PLAZA: { nombre: "Empleos por cada 100 plazas alojativas", unidad: "empleos", decimales: 1 },
  EMPLEOS_PERNOCTACIONES: { nombre: "Empleos por cada 1.000 pernoctaciones", unidad: "empleos", decimales: 1 },
  EMPLEOS_INGRESOS: { nombre: "Empleos por cada 10.000 euros de ingresos", unidad: "empleos", decimales: 1 },
  EMPLEOS_ENTRADOS: { nombre: "Empleos por cada 100 viajeros entrados", unidad: "empleos", decimales: 1 },
};
/** El cuadro llega con el mes delante («11/2026»): lo ponemos como en el resto de la web («2026-11»). */
const periodo = (p) => {
  const m = /^(\d\d)\/(\d{4})$/.exec(p);
  return m ? `${m[2]}-${m[1]}` : /^\d{4}$/.test(p) ? p : null;
};
/** El nombre de un mes: «2026-11» → «noviembre de 2026». */
const mesEnPalabras = (p) => `${MESES[Number(p.slice(-2)) - 1]} de ${p.slice(0, 4)}`;

/**
 * Lee el CSV del cuadro del ISTAC y devuelve { filas: [{medida, periodo, codigo, nombre, valor}],
 * periodos: { meses, anos }, territorios: { codigo, nombre, isla } }.
 */
export function leerAlojamiento(bytes) {
  const [cabecera, ...cuerpo] = leerCsv(utf8(bytes), ",");
  const nombres = ["MEDIDAS_CODE", "TIME_PERIOD#es", "TERRITORIO#es", "TERRITORIO_CODE", "OBS_VALUE"].map((n) => cabecera?.indexOf(n));
  exige(nombres.every((i) => i >= 0), "falta la cabecera del cuadro del ISTAC");
  const [medida, periodo_, nombre, codigo, valor] = nombres;
  const filas = [], territorios = new Map(), islas = new Set();
  for (const f of cuerpo) {
    const p = periodo(f[periodo_]), m = f[medida];
    exige(p && MEDIDAS[m], `periodo o indicador inesperado: ${f[periodo_]}, ${m}`);
    const v = f[valor] === "" ? null : Number(f[valor]);
    exige(v === null || Number.isFinite(v), `valor que no se entiende: ${f[valor]} en ${m}, ${p}`);
    filas.push({ medida: m, periodo: p, codigo: f[codigo], nombre: f[nombre], valor: v });
    if (!territorios.has(f[codigo])) territorios.set(f[codigo], f[nombre]);
    if (f[codigo].length > 4) islas.add(f[codigo].slice(0, 5));
  }
  exige(territorios.size > 40 && islas.size === 7 && territorios.has("ES70"), "el cuadro de Canarias viene incompleto");
  const meses = [...new Set(filas.filter((f) => f.periodo.includes("-")).map((f) => f.periodo))].sort();
  const anos = [...new Set(filas.filter((f) => !f.periodo.includes("-")).map((f) => f.periodo))].sort();
  exige(meses.length > 12 && anos.length > 10, "la serie del alojamiento viene incompleta");
  // Cada zona va detrás de su isla, y las islas en su orden del cuadro (que es el alfabético).
  const orden = [...islas].sort();
  const zonas = [...territorios.entries()].filter(([c]) => c.length > 4)
    .map(([codigo, n]) => ({ codigo, nombre: n, isla: codigo.slice(0, 5) }))
    .sort((a, b) => orden.indexOf(a.isla) - orden.indexOf(b.isla) || llano(a.nombre).localeCompare(llano(b.nombre)));
  return { filas, meses, anos, islas: orden, territorios, zonas };
}

const formatea = (v, d) => (v == null ? null : new Intl.NumberFormat("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v));
/** El valor de una medida en un territorio y un periodo, ya con su unidad aplicada (los ingresos, en millones). */
const de = (porClave, medida, codigo, p) => {
  const v = porClave.get(`${medida}|${codigo}|${p}`), { mil } = MEDIDAS[medida];
  return v == null ? null : mil ? Math.round(v / mil) : v;
};

/** Construye los datos de /canarias-alojamiento a partir del cuadro del ISTAC. */
export function canariasAlojamiento(bytes, { modificado, direccion } = {}) {
  const { filas, meses, anos, islas, territorios, zonas } = leerAlojamiento(bytes);
  const porClave = new Map(filas.map((f) => [`${f.medida}|${f.codigo}|${f.periodo}`, f.valor]));
  const mes = meses.at(-1), hasta = mes;
  const enCanarias = (m, p) => de(porClave, m, "ES70", p);
  const oc = enCanarias("TASA_OCUPACION_PLAZA", mes), adr = enCanarias("ADR", mes), revpar = enCanarias("REVPAR", mes);
  exige(oc != null && adr != null && revpar != null, "falta el último mes de Canarias");

  // El último año completo de Canarias, para la tabla de indicadores.
  const ano = anos.at(-1), anoAnterior = anos.at(-2);

  const actualizado = modificado ? new Date(Date.parse(modificado)).toISOString().slice(0, 10) : null;
  // La dirección grabada dice qué versión del cuadro se usó: «…/C00065A_000038/1.48.csv».
  const version = /\/C00065A_000038\/([\d.]+)\.csv/.exec(String(direccion ?? ""))?.[1] ?? null;

  const desglose = (p) => {
    const filaDe = (codigo, nombre, isla) => [
      isla ? territorios.get(isla) : codigo.length > 4 ? "" : nombre,
      codigo.length > 4 ? nombre : "",
      de(porClave, "TASA_OCUPACION_PLAZA", codigo, p),
      de(porClave, "TASA_OCUPACION_HABITACION", codigo, p),
      de(porClave, "ADR", codigo, p),
      de(porClave, "REVPAR", codigo, p),
      de(porClave, "PLAZAS", codigo, p),
      de(porClave, "ESTABLECIMIENTOS", codigo, p),
    ];
    const columnas = [
      { id: "isla", nombre: "Isla", texto: true },
      { id: "zona", nombre: "Zona", texto: true },
      { id: "plaza", nombre: "Ocupación por plaza", unidad: "%", decimales: 1 },
      { id: "habitacion", nombre: "Ocupación por habitación", unidad: "%", decimales: 1 },
      { id: "tarifa", nombre: "Tarifa media", unidad: "€", decimales: 0 },
      { id: "revpar", nombre: "Ingresos por habitación", unidad: "€", decimales: 0 },
      { id: "plazas", nombre: "Plazas", unidad: "", decimales: 0 },
      { id: "establecimientos", nombre: "Establecimientos", unidad: "", decimales: 0 },
    ];
    const filas2 = [...islas.map((c) => filaDe(c, territorios.get(c), null)), ...zonas.map((z) => filaDe(z.codigo, z.nombre, z.isla))]
      .filter((f) => f.slice(2).some((v) => v != null));
    exige(filas2.length > 40, `falta el desglose de ${p}`);
    return [{
      titulo: "Por isla y zona turística",
      nota: `Cifras de ${mesEnPalabras(p)} en las islas y en las zonas turísticas con alojamientos abiertos. La primera fila de cada isla es la isla entera; «sin dato» es un destino del que la encuesta no trae cifras ese mes.`,
      columnas, filas: filas2,
      pie: ["Canarias", "", enCanarias("TASA_OCUPACION_PLAZA", p), enCanarias("TASA_OCUPACION_HABITACION", p), enCanarias("ADR", p), enCanarias("REVPAR", p), enCanarias("PLAZAS", p), enCanarias("ESTABLECIMIENTOS", p)],
      orden: "plaza",
    }];
  };

  // Las tablas fijas: el año año a año, los últimos dos años de Canarias mes a mes y qué mide cada dato.
  const tablaAnual = {
    titulo: "Canarias, año a año",
    nota: `Cada año completo, desde el primero que trae el cuadro (${anos[0]}). Los ingresos por habitación disponible son los de la media del año.`,
    columnas: [
      { id: "ano", nombre: "Año", texto: true },
      { id: "plaza", nombre: "Ocupación por plaza", unidad: "%", decimales: 1 },
      { id: "habitacion", nombre: "Ocupación por habitación", unidad: "%", decimales: 1 },
      { id: "tarifa", nombre: "Tarifa media", unidad: "€", decimales: 0 },
      { id: "revpar", nombre: "Ingresos por habitación", unidad: "€", decimales: 0 },
      { id: "plazas", nombre: "Plazas", unidad: "", decimales: 0 },
      { id: "establecimientos", nombre: "Establecimientos", unidad: "", decimales: 0 },
    ],
    filas: [...anos].reverse().map((a) => [a, enCanarias("TASA_OCUPACION_PLAZA", a), enCanarias("TASA_OCUPACION_HABITACION", a), enCanarias("ADR", a), enCanarias("REVPAR", a), enCanarias("PLAZAS", a), enCanarias("ESTABLECIMIENTOS", a)]),
  };
  const tablaMeses = {
    titulo: "Canarias, mes a mes",
    nota: "Los últimos dos años, con la temporada: la ocupación y la tarifa suben en invierno y bajan en el resto del año. Incluye el último mes, que puede revisarse después.",
    columnas: [
      { id: "mes", nombre: "Mes", texto: true },
      { id: "plaza", nombre: "Ocupación por plaza", unidad: "%", decimales: 1 },
      { id: "habitacion", nombre: "Ocupación por habitación", unidad: "%", decimales: 1 },
      { id: "tarifa", nombre: "Tarifa media", unidad: "€", decimales: 0 },
      { id: "revpar", nombre: "Ingresos por habitación", unidad: "€", decimales: 0 },
      { id: "ingresos", nombre: "Ingresos totales", unidad: "mill. €", decimales: 0 },
    ],
    filas: [...meses].slice(-24).reverse().map((p) => [mesEnPalabras(p), enCanarias("TASA_OCUPACION_PLAZA", p), enCanarias("TASA_OCUPACION_HABITACION", p), enCanarias("ADR", p), enCanarias("REVPAR", p), enCanarias("INGRESOS_TOTALES", p)]),
  };
  const tablaMedidas = {
    titulo: "Qué mide cada dato",
    nota: "Los trece indicadores del cuadro, con la cifra de Canarias del último mes y del último año completo. Los valores de los contados y de las tasas se leen como se ven; los de ingresos totales vienen en miles de euros.",
    columnas: [
      { id: "dato", nombre: "Dato", texto: true },
      { id: "unidad", nombre: "Unidad", texto: true },
      { id: "mes", nombre: `Último mes (${mesEnPalabras(mes)})`, texto: true },
      { id: "ano", nombre: `Último año (${ano})`, texto: true },
    ],
    filas: Object.entries(MEDIDAS).map(([m, { nombre, unidad, decimales, mil }]) => [
      nombre,
      mil ? `${unidad} (el cuadro viene en miles)` : unidad,
      formatea(enCanarias(m, mes), decimales) ?? "sin dato",
      formatea(enCanarias(m, ano), decimales) ?? "sin dato",
    ]),
  };

  // Gráficos: la temporada (mensual), la tarifa (mensual) y el año a año por isla.
  const porMes = (m, codigo = "ES70") => meses.map((p) => de(porClave, m, codigo, p));
  const porAno = (m, codigo = "ES70") => anos.map((p) => de(porClave, m, codigo, p));
  const graficos = [
    {
      titulo: "La temporada, mes a mes",
      nota: `Tasa de ocupación de las plazas de alojamiento de Canarias, de enero de ${meses[0].slice(0, 4)} a ${mesEnPalabras(mes)}. El último mes puede revisarse después.`,
      periodos: meses, unidad: "%", decimales: 1,
      series: [{ nombre: "Ocupación por plaza", valores: porMes("TASA_OCUPACION_PLAZA") }, { nombre: "Ocupación por habitación", valores: porMes("TASA_OCUPACION_HABITACION") }],
    },
    {
      titulo: "Tarifa media e ingresos por habitación, mes a mes",
      nota: `La tarifa media diaria (lo que se paga de media por una habitación ocupada) y los ingresos por habitación disponible (RevPAR), en euros, de ${meses[0].slice(0, 4)} a ${mesEnPalabras(mes)}.`,
      periodos: meses, unidad: "€", decimales: 0,
      series: [{ nombre: "Tarifa media (ADR)", valores: porMes("ADR") }, { nombre: "Ingresos por habitación (RevPAR)", valores: porMes("REVPAR") }],
    },
    {
      titulo: "La ocupación por isla, año a año",
      nota: `Tasa de ocupación por plaza de cada isla, año a año desde ${anos[0]}. El año ${ano} es el último completo.`,
      periodos: anos, unidad: "%", decimales: 1,
      series: islas.map((c) => ({ nombre: territorios.get(c), valores: porAno("TASA_OCUPACION_PLAZA", c) })),
    },
  ];

  return {
    hasta,
    ...(actualizado ? { actualizado } : {}),
    ...(version ? { version } : {}),
    cifras: [
      { valor: redondea(oc, 1), decimales: 1, unidad: "%", texto: `de las plazas de alojamiento de Canarias estuvieron ocupadas en ${mesEnPalabras(mes)}` },
      { valor: redondea(adr, 0), decimales: 0, unidad: "€", texto: "fue la tarifa media por habitación ocupada" },
      { valor: redondea(revpar, 0), decimales: 0, unidad: "€", texto: "facturó de media cada habitación disponible" },
    ],
    graficos,
    tablas: [tablaAnual, tablaMeses, tablaMedidas],
    desgloses: Object.fromEntries([...meses].slice(-6).map((p) => [p, desglose(p)])),
  };
}
