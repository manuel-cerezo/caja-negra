// Lógica pura de la página /baleares-poblacion (OD-136): lee el CSV diario del Indicador de Presión
// Humana (IPH) del IBESTAT (000011A_000002) y genera las cifras destacadas, gráficos (último año día a
// día por isla, media y pico mensual desde 1997, evolución anual) y tablas por isla, año, mes y día.
import { cambio, exige, haceUnAno, leerCsv, media, redondea, utf8 } from "./caja-comun.mjs";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Territorios del cuadro oficial 000011A_000002. */
const TERRITORIOS = [
  { codigo: "ES53", nombre: "Illes Balears" },
  { codigo: "ES532", nombre: "Mallorca" },
  { codigo: "ES531_072", nombre: "Eivissa" },
  { codigo: "ES533", nombre: "Menorca" },
  { codigo: "ES531_071", nombre: "Formentera" },
  { codigo: "ES531", nombre: "Eivissa y Formentera" },
];
const CODIGOS = new Set(TERRITORIOS.map((t) => t.codigo));
const ISLAS = ["ES532", "ES531_072", "ES533", "ES531_071"];
const NOMBRE = Object.fromEntries(TERRITORIOS.map((t) => [t.codigo, t.nombre]));

const mesEnPalabras = (p) => `${MESES[Number(p.slice(5, 7)) - 1]} de ${p.slice(0, 4)}`;
const diaEnPalabras = (d) => `${Number(d.slice(8, 10))} de ${MESES[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}`;
const diaCorto = (d) => `${Number(d.slice(8, 10))} ${MESES_CORTOS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const diaMes = (d) => `${Number(d.slice(8, 10))} de ${MESES[Number(d.slice(5, 7)) - 1]}`;
const diasDelAno = (ano) => ((ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0 ? 366 : 365);

/** Lee y valida el CSV del IPH diario de Baleares (IBESTAT 000011A_000002). */
export function leerIphBaleares(bytes) {
  const texto = typeof bytes === "string" ? bytes : utf8(bytes);
  const [cabecera, ...cuerpo] = leerCsv(texto, ",");
  const cols = ["TIME_PERIOD_CODE", "TERRITORIO_CODE", "MEDIDAS_CODE", "OBS_VALUE", "ESTADO_OBSERVACION_CODE"].map((n) => cabecera?.indexOf(n));
  exige(cols.every((i) => i >= 0), "falta la cabecera del cuadro del IBESTAT");
  const [iFecha, iCodigo, iMedida, iValor, iEstado] = cols;

  /** Map<codigo, Map<fecha, { valor: number | null, estado: string }>> */
  const porTerritorio = new Map(TERRITORIOS.map((t) => [t.codigo, new Map()]));
  for (const f of cuerpo) {
    const fecha = f[iFecha], codigo = f[iCodigo], medida = f[iMedida];
    exige(/^\d{4}-\d\d-\d\d$/.test(fecha) && CODIGOS.has(codigo) && medida === "IPH", `fila inesperada en IPH de Baleares: ${fecha}, ${codigo}, ${medida}`);
    const bruto = f[iValor]?.trim() ?? "";
    const valor = bruto === "" ? null : Number(bruto);
    exige(valor === null || (Number.isFinite(valor) && valor > 0), `valor inesperado en IPH de Baleares: ${bruto} (${codigo} ${fecha})`);
    const mapa = porTerritorio.get(codigo);
    exige(!mapa.has(fecha), `fecha repetida en IPH de Baleares: ${codigo} ${fecha}`);
    mapa.set(fecha, { valor, estado: f[iEstado]?.trim() ?? "" });
  }

  const fechasBalears = [...porTerritorio.get("ES53").entries()]
    .filter(([, d]) => d.valor != null)
    .map(([f]) => f)
    .sort();
  exige(fechasBalears.length >= 365, "la serie diaria del IPH de Baleares viene incompleta");
  return { porTerritorio, fechasBalears };
}

/** Estadísticas de una lista de pares [fecha, valor] (solo valores no nulos). */
function resumen(pares) {
  if (!pares.length) return null;
  let max = pares[0], min = pares[0];
  for (const p of pares) {
    if (p[1] > max[1]) max = p;
    if (p[1] < min[1]) min = p;
  }
  return {
    media: Math.round(media(pares.map((p) => p[1]))),
    maxValor: max[1],
    maxDia: max[0],
    minValor: min[1],
    minDia: min[0],
    dias: pares.length,
  };
}

/** Construye los datos de /baleares-poblacion a partir del CSV oficial del IBESTAT. */
export function balearesPoblacion(bytes, { modificado } = {}) {
  const { porTerritorio, fechasBalears } = leerIphBaleares(bytes);
  const hasta = fechasBalears.at(-1);
  const ultimoMes = hasta.slice(0, 7);
  const ultimoAno = hasta.slice(0, 4);
  const actualizado = modificado ? new Date(Date.parse(modificado)).toISOString().slice(0, 10) : null;

  const valorDe = (codigo, fecha) => porTerritorio.get(codigo)?.get(fecha)?.valor ?? null;
  const estadoUltimo = porTerritorio.get("ES53").get(hasta)?.estado ?? "";
  const ultimoBalears = valorDe("ES53", hasta);
  exige(ultimoBalears != null, "falta el último día de Illes Balears");

  // Agrupamos por mes y por año para cada territorio.
  const mesesSet = new Set(fechasBalears.map((f) => f.slice(0, 7)));
  const meses = [...mesesSet].sort();
  const anos = [...new Set(fechasBalears.map((f) => f.slice(0, 4)))].sort();
  exige(meses.length >= 12 && anos.length >= 2, "faltan meses o años en el IPH de Baleares");

  /** Map<`${codigo}|${mes}`, [fecha, valor][]> */
  const porMes = new Map();
  /** Map<`${codigo}|${ano}`, [fecha, valor][]> */
  const porAno = new Map();
  for (const { codigo } of TERRITORIOS) {
    for (const [fecha, { valor }] of porTerritorio.get(codigo)) {
      if (valor == null) continue;
      const m = `${codigo}|${fecha.slice(0, 7)}`;
      const a = `${codigo}|${fecha.slice(0, 4)}`;
      if (!porMes.has(m)) porMes.set(m, []);
      if (!porAno.has(a)) porAno.set(a, []);
      porMes.get(m).push([fecha, valor]);
      porAno.get(a).push([fecha, valor]);
    }
  }
  for (const lista of porMes.values()) lista.sort(([a], [b]) => (a < b ? -1 : 1));
  for (const lista of porAno.values()) lista.sort(([a], [b]) => (a < b ? -1 : 1));

  const resMes = (codigo, m) => resumen(porMes.get(`${codigo}|${m}`) ?? []);
  const resAno = (codigo, a) => resumen(porAno.get(`${codigo}|${a}`) ?? []);

  const ultimoAnoBalears = resAno("ES53", ultimoAno);
  exige(ultimoAnoBalears != null, `faltan datos de ${ultimoAno}`);
  const ultimoAnoCompleto = ultimoAnoBalears.dias >= diasDelAno(Number(ultimoAno));
  const notaEstado = estadoUltimo === "E" ? " (avance)" : estadoUltimo === "P" ? " (provisional)" : "";

  const cifras = [
    {
      valor: ultimoBalears,
      decimales: 0,
      unidad: "",
      texto: `personas presentes estimadas en Baleares el ${diaEnPalabras(hasta)}${notaEstado}`,
    },
    {
      valor: ultimoAnoBalears.maxValor,
      decimales: 0,
      unidad: "",
      texto: `en el día de más gente de ${ultimoAno}${ultimoAnoCompleto ? "" : " hasta la fecha"} (${diaMes(ultimoAnoBalears.maxDia)})`,
    },
    {
      valor: ultimoAnoBalears.minValor,
      decimales: 0,
      unidad: "",
      texto: `en el día de menos gente de ${ultimoAno}${ultimoAnoCompleto ? "" : " hasta la fecha"} (${diaMes(ultimoAnoBalears.minDia)})`,
    },
  ];

  // Gráfico 1: último año día a día por isla (365/366 días, mantiene compacto el JSON).
  const ultimos365 = fechasBalears.slice(-365);
  const graficos = [
    {
      titulo: "Día a día en el último año, por isla",
      nota: `Población presente estimada cada día en Baleares y en cada isla, del ${diaEnPalabras(ultimos365[0])} al ${diaEnPalabras(hasta)}.`,
      periodos: ultimos365,
      unidad: "",
      decimales: 0,
      desdeCero: true,
      series: ["ES53", ...ISLAS].map((c) => ({
        nombre: NOMBRE[c],
        valores: ultimos365.map((d) => valorDe(c, d)),
      })),
    },
    {
      titulo: "Media y pico de cada mes",
      nota: `Media diaria y día de más gente de cada mes en el conjunto de Illes Balears, de ${mesEnPalabras(meses[0])} a ${mesEnPalabras(ultimoMes)}.`,
      periodos: meses,
      unidad: "",
      decimales: 0,
      desdeCero: true,
      series: [
        { nombre: "Media del mes", valores: meses.map((m) => resMes("ES53", m)?.media ?? null) },
        { nombre: "Máximo del mes", valores: meses.map((m) => resMes("ES53", m)?.maxValor ?? null) },
      ],
    },
    {
      titulo: "Evolución por años: máximo, media y mínimo",
      nota: `Día de más gente, media diaria y día de menos gente de cada año en Illes Balears desde ${anos[0]}.${ultimoAnoCompleto ? "" : ` ${ultimoAno} recoge solo los días publicados hasta el ${diaEnPalabras(hasta)}.`}`,
      periodos: anos,
      unidad: "",
      decimales: 0,
      desdeCero: true,
      series: [
        { nombre: "Día de más gente", valores: anos.map((a) => resAno("ES53", a)?.maxValor ?? null) },
        { nombre: "Media diaria", valores: anos.map((a) => resAno("ES53", a)?.media ?? null) },
        { nombre: "Día de menos gente", valores: anos.map((a) => resAno("ES53", a)?.minValor ?? null) },
      ],
    },
  ];

  // Tabla 1: Cada isla en el último día, último mes y año en curso.
  const filaIsla = (codigo) => {
    const rMes = resMes(codigo, ultimoMes);
    const rAno = resAno(codigo, ultimoAno);
    return [
      NOMBRE[codigo],
      valorDe(codigo, hasta),
      rMes?.media ?? null,
      rAno?.maxValor ?? null,
      rAno ? diaCorto(rAno.maxDia) : "sin dato",
      rAno?.minValor ?? null,
      rAno ? diaCorto(rAno.minDia) : "sin dato",
    ];
  };
  const tablaIslas = {
    titulo: `Por isla (${ultimoAno})`,
    nota: `Población presente estimada el ${diaEnPalabras(hasta)}, media de ${mesEnPalabras(ultimoMes)} y días de máximo y mínimo en ${ultimoAno}${ultimoAnoCompleto ? "" : " hasta la fecha"}. Eivissa y Formentera suman el agregado de Pitiusas.`,
    columnas: [
      { id: "isla", nombre: "Isla", texto: true },
      { id: "ultimo", nombre: diaCorto(hasta), decimales: 0 },
      { id: "mediaMes", nombre: `Media ${MESES_CORTOS[Number(ultimoMes.slice(5, 7)) - 1]} ${ultimoAno}`, decimales: 0 },
      { id: "maximo", nombre: `Máximo ${ultimoAno}`, decimales: 0 },
      { id: "diaMax", nombre: "Día máximo", texto: true },
      { id: "minimo", nombre: `Mínimo ${ultimoAno}`, decimales: 0 },
      { id: "diaMin", nombre: "Día mínimo", texto: true },
    ],
    filas: [...ISLAS, "ES531"].map(filaIsla),
    pie: filaIsla("ES53"),
    orden: "ultimo",
  };

  // Tabla 2: Evolución por años (máximo, mínimo y media en Illes Balears).
  const filasAnos = [...anos].reverse().map((a) => {
    const r = resAno("ES53", a);
    const completo = r.dias >= diasDelAno(Number(a));
    const ratio = r.minValor ? redondea(r.maxValor / r.minValor, 2) : null;
    return [
      completo ? a : `${a} (hasta ${MESES_CORTOS[Number(hasta.slice(5, 7)) - 1]})`,
      r.media,
      r.maxValor,
      diaCorto(r.maxDia),
      r.minValor,
      diaCorto(r.minDia),
      ratio,
    ];
  });
  const tablaAnos = {
    titulo: "Día de más y de menos gente, año a año",
    nota: `Media diaria, pico máximo, mínimo y relación entre máximo y mínimo cada año en Illes Balears desde ${anos[0]}.`,
    columnas: [
      { id: "ano", nombre: "Año", texto: true },
      { id: "media", nombre: "Media diaria", decimales: 0 },
      { id: "maximo", nombre: "Máximo", decimales: 0 },
      { id: "diaMax", nombre: "Día máximo", texto: true },
      { id: "minimo", nombre: "Mínimo", decimales: 0 },
      { id: "diaMin", nombre: "Día mínimo", texto: true },
      { id: "ratio", nombre: "Máx. / mín.", unidad: "×", decimales: 2 },
    ],
    filas: filasAnos,
  };

  // Tabla 3: Media por mes en cada isla (últimos 24 meses).
  const ultimos24Meses = meses.slice(-24).reverse();
  const tablaMeses = {
    titulo: "Media por mes, en cada isla",
    nota: "Media diaria de población presente de los últimos 24 meses publicados en Illes Balears y en cada isla, con la variación frente al mismo mes del año anterior.",
    columnas: [
      { id: "mes", nombre: "Mes", texto: true },
      { id: "balears", nombre: "Illes Balears", decimales: 0 },
      { id: "interanual", nombre: "Frente al año ant.", unidad: "%", decimales: 1, signo: true },
      { id: "mallorca", nombre: "Mallorca", decimales: 0 },
      { id: "eivissa", nombre: "Eivissa", decimales: 0 },
      { id: "menorca", nombre: "Menorca", decimales: 0 },
      { id: "formentera", nombre: "Formentera", decimales: 0 },
    ],
    filas: ultimos24Meses.map((m) => {
      const bal = resMes("ES53", m)?.media ?? null;
      const prev = resMes("ES53", haceUnAno(m))?.media ?? null;
      return [
        mesEnPalabras(m),
        bal,
        cambio(bal, prev),
        ...ISLAS.map((c) => resMes(c, m)?.media ?? null),
      ];
    }),
  };

  // Tabla 4: Últimos 31 días publicados, por isla.
  const ultimos31Dias = fechasBalears.slice(-31).reverse();
  const tablaDias = {
    titulo: "Últimos 31 días, por isla",
    nota: `Población presente estimada día a día del ${diaEnPalabras(ultimos31Dias.at(-1))} al ${diaEnPalabras(hasta)}.`,
    columnas: [
      { id: "dia", nombre: "Día", texto: true },
      { id: "balears", nombre: "Illes Balears", decimales: 0 },
      { id: "mallorca", nombre: "Mallorca", decimales: 0 },
      { id: "eivissa", nombre: "Eivissa", decimales: 0 },
      { id: "menorca", nombre: "Menorca", decimales: 0 },
      { id: "formentera", nombre: "Formentera", decimales: 0 },
    ],
    filas: ultimos31Dias.map((d) => [diaCorto(d), ...["ES53", ...ISLAS].map((c) => valorDe(c, d))]),
  };

  return {
    hasta,
    ...(actualizado ? { actualizado } : {}),
    cifras,
    graficos,
    tablas: [tablaIslas, tablaAnos, tablaMeses, tablaDias],
  };
}
