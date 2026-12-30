// Lógica pura de la página /canarias-alojamiento (OD-137): lee el cuadro del ISTAC de la Encuesta de
// Alojamiento Turístico de Canarias (C00065A_000038) y genera la página, con la evolución por temporada,
// por isla y zona turística, y el desglose de cada mes.
import { exige, leerCsv, llano, redondea, utf8 } from "./caja-comun.mjs";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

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

/** El mes siguiente a «YYYY-MM». */
const siguienteMes = (p) => {
  const ano = Number(p.slice(0, 4)), mes = Number(p.slice(5, 7));
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, "0")}`;
};

/**
 * El último tramo continuo de meses sin huecos: el cuadro trae tres meses sueltos anteriores a 2021
 * (2018-11, 2019-03, 2020-02) y luego serie continua mes a mes desde enero de 2021.
 */
function tramoContinuo(meses) {
  if (!meses.length) return [];
  let inicio = meses.length - 1;
  while (inicio > 0 && siguienteMes(meses[inicio - 1]) === meses[inicio]) inicio--;
  return meses.slice(inicio);
}

/**
 * Lee el CSV del cuadro del ISTAC y devuelve las filas, los periodos y la jerarquía territorial:
 * ES70 (Canarias), códigos de 5 caracteres (7 islas) y códigos de 7 caracteres (zonas turísticas;
 * los de 8 caracteres son núcleos dentro de cada zona y no se mezclan para no duplicar plazas).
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
    if (f[codigo].length === 5) islas.add(f[codigo]);
  }
  exige(territorios.has("ES70") && islas.size === 7, "el cuadro de Canarias viene incompleto");
  const todosMeses = [...new Set(filas.filter((f) => f.periodo.includes("-")).map((f) => f.periodo))].sort();
  const meses = tramoContinuo(todosMeses);
  const anos = [...new Set(filas.filter((f) => !f.periodo.includes("-")).map((f) => f.periodo))].sort();
  exige(meses.length >= 12 && anos.length >= 2, "la serie del alojamiento viene incompleta");
  const ordenIslas = [...islas].sort((a, b) => llano(territorios.get(a)).localeCompare(llano(territorios.get(b))));
  const zonas = [...territorios.entries()]
    .filter(([c]) => c.length === 7)
    .map(([codigo_, n]) => ({ codigo: codigo_, nombre: n, isla: codigo_.slice(0, 5) }))
    .sort((a, b) => ordenIslas.indexOf(a.isla) - ordenIslas.indexOf(b.isla) || llano(a.nombre).localeCompare(llano(b.nombre)));
  exige(zonas.length >= 1, "faltan las zonas turísticas de Canarias");
  return { filas, meses, anos, islas: ordenIslas, territorios, zonas };
}

const formatea = (v, d) => (v == null ? null : new Intl.NumberFormat("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v));

/** El valor de una medida en un territorio y un periodo, ya con su unidad aplicada (los ingresos, en millones). */
const de = (porClave, medida, codigo, p) => {
  const v = porClave.get(`${medida}|${codigo}|${p}`), { mil } = MEDIDAS[medida];
  return v == null ? null : mil ? Math.round(v / mil) : v;
};

/** Construye los datos de /canarias-alojamiento a partir del cuadro del ISTAC. */
export function canariasAlojamiento(bytes, { modificado } = {}) {
  const { filas, meses, anos, islas, territorios, zonas } = leerAlojamiento(bytes);
  const porClave = new Map(filas.map((f) => [`${f.medida}|${f.codigo}|${f.periodo}`, f.valor]));
  const mes = meses.at(-1), hasta = mes;
  const enCanarias = (m, p) => de(porClave, m, "ES70", p);
  const oc = enCanarias("TASA_OCUPACION_PLAZA", mes), adr = enCanarias("ADR", mes), revpar = enCanarias("REVPAR", mes);
  exige(oc != null && adr != null && revpar != null, "falta el último mes de Canarias");

  const ano = anos.at(-1);
  const actualizado = modificado ? new Date(Date.parse(modificado)).toISOString().slice(0, 10) : null;

  const columnasNumericas = [
    { id: "plaza", nombre: "Ocupación por plaza", unidad: "%", decimales: 1 },
    { id: "habitacion", nombre: "Ocupación por habitación", unidad: "%", decimales: 1 },
    { id: "tarifa", nombre: "Tarifa media", unidad: "€", decimales: 0 },
    { id: "revpar", nombre: "Ingresos por habitación", unidad: "€", decimales: 0 },
    { id: "plazas", nombre: "Plazas", unidad: "", decimales: 0 },
    { id: "establecimientos", nombre: "Establecimientos", unidad: "", decimales: 0 },
  ];
  const valoresDe = (codigo, p) => [
    de(porClave, "TASA_OCUPACION_PLAZA", codigo, p),
    de(porClave, "TASA_OCUPACION_HABITACION", codigo, p),
    de(porClave, "ADR", codigo, p),
    de(porClave, "REVPAR", codigo, p),
    de(porClave, "PLAZAS", codigo, p),
    de(porClave, "ESTABLECIMIENTOS", codigo, p),
  ];

  const desglose = (p) => {
    const filasIslas = islas
      .map((c) => [territorios.get(c), ...valoresDe(c, p)])
      .filter((f) => f.slice(1).some((v) => v != null));
    const filasZonas = zonas
      .map((z) => [z.nombre, territorios.get(z.isla), ...valoresDe(z.codigo, p)])
      .filter((f) => f.slice(2).some((v) => v != null));
    exige(filasIslas.length === 7 && filasZonas.length >= 1, `falta el desglose de ${p}`);
    const pieCanarias = valoresDe("ES70", p);
    return [
      {
        titulo: "Por isla",
        nota: `Cifras de ${mesEnPalabras(p)} en cada una de las siete islas. Las plazas de las islas suman el total de Canarias.`,
        columnas: [{ id: "isla", nombre: "Isla", texto: true }, ...columnasNumericas],
        filas: filasIslas,
        pie: ["Canarias", ...pieCanarias],
        orden: "plaza",
      },
      {
        titulo: "Por zona turística",
        nota: `Cifras de ${mesEnPalabras(p)} en las zonas turísticas y entidades no turísticas de Fuerteventura, Gran Canaria, Lanzarote y Tenerife. El Hierro, La Gomera y La Palma no se dividen en zonas.`,
        columnas: [{ id: "zona", nombre: "Zona turística", texto: true }, { id: "isla", nombre: "Isla", texto: true }, ...columnasNumericas],
        filas: filasZonas,
        pie: ["Canarias", "", ...pieCanarias],
        orden: "plaza",
      },
    ];
  };

  const tablaAnual = {
    titulo: "Canarias, año a año",
    nota: `Cada año completo desde ${anos[0]}. Los ingresos por habitación disponible y la tarifa media son medias del año.`,
    columnas: [{ id: "ano", nombre: "Año", texto: true }, ...columnasNumericas],
    filas: [...anos].reverse().map((a) => [a, ...valoresDe("ES70", a)]),
  };
  const tablaMeses = {
    titulo: "Canarias, mes a mes",
    nota: "Los últimos dos años, con la evolución por temporada: la ocupación y la tarifa suben en invierno y bajan en primavera y otoño. El último mes puede revisarse al cerrarse el siguiente.",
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
    nota: "Los trece indicadores del cuadro del ISTAC, con la cifra de Canarias del último mes y del último año completo. Los ingresos totales vienen en miles de euros en el fichero oficial y aquí se muestran en millones.",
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

  const porMes = (m, codigo = "ES70") => meses.map((p) => de(porClave, m, codigo, p));
  const porAno = (m, codigo = "ES70") => anos.map((p) => de(porClave, m, codigo, p));
  const graficos = [
    {
      titulo: "La temporada, mes a mes",
      nota: `Tasa de ocupación del alojamiento turístico de Canarias, de ${mesEnPalabras(meses[0])} a ${mesEnPalabras(mes)}. El último mes es provisional.`,
      periodos: meses, unidad: "%", decimales: 1,
      series: [{ nombre: "Ocupación por plaza", valores: porMes("TASA_OCUPACION_PLAZA") }, { nombre: "Ocupación por habitación", valores: porMes("TASA_OCUPACION_HABITACION") }],
    },
    {
      titulo: "Tarifa media e ingresos por habitación, mes a mes",
      nota: `Tarifa media diaria (ADR, lo que se paga de media por habitación ocupada) e ingresos por habitación disponible (RevPAR), en euros, de ${mesEnPalabras(meses[0])} a ${mesEnPalabras(mes)}.`,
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
    cifras: [
      { valor: redondea(oc, 1), decimales: 1, unidad: "%", texto: `de las plazas de alojamiento de Canarias estuvieron ocupadas en ${mesEnPalabras(mes)}` },
      { valor: redondea(adr, 0), decimales: 0, unidad: "€", texto: "fue la tarifa media por habitación ocupada" },
      { valor: redondea(revpar, 0), decimales: 0, unidad: "€", texto: "facturó de media cada habitación disponible" },
    ],
    graficos,
    tablas: [tablaAnual, tablaMeses, tablaMedidas],
    desgloses: Object.fromEntries([...meses].slice(-12).map((p) => [p, desglose(p)])),
  };
}
