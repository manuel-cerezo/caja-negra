import { getJson } from "./client";
import { project, projectCanary, roundDot } from "../spainMap";

export type EstadoMedida = "c" | "d" | "s" | "n";
export type TipoEvalCodigo = "f" | "i" | "a" | "c" | "m";
/** Marca oficial del Ministerio (SITUACION/SUPERACION) en una medición parcial. */
export type MarcaParcial = "b" | "a" | "nc";

export interface CriterioAire {
  id: string;
  magnitud: string;
  valorLegislado: string;
  estadistico: string;
  nombre: string;
  corto: string;
  estadisticoTexto: string;
  unidad: string;
  tipoLimite: string;
  limite: number;
  limiteTexto: string;
  capturaMin: number;
  decimales: number;
  conDescuento: boolean;
  proteccion: "salud" | "vegetacion";
}

export interface EstacionAire {
  id: string;
  nombre: string;
  ccaa: string;
  prov: string | null;
  mun: string | null;
  lat: number | null;
  lon: number | null;
  tipo: string | null;
  area: string | null;
}

/** Tupla compacta de public/data/caja/calidad-aire.json: [estIdx, valor, pDatos, evalCod, estado, valorDesc?, marcaParcial?]. */
export type MedidaTupla = [
  estIdx: number,
  valor: number | null,
  pDatos: number | null,
  evalCod: TipoEvalCodigo,
  estado: EstadoMedida,
  valorDesc?: number | null,
  marcaParcial?: MarcaParcial | null,
];

export interface ResumenAnoAire {
  est: number;
  validas: number;
  cumplen: number;
  descuento: number;
  superan: number;
  parciales: number;
  parcialesAbajo: number;
  parcialesArriba: number;
  parcialesSinCalificar: number;
  media: number | null;
  mediana: number | null;
  max: number | null;
}

export interface CalidadAire {
  slug: string;
  fuentes: string[];
  ano: number;
  hasta: string;
  actualizado?: string;
  anos: number[];
  sinCoordenadas: number;
  criterios: CriterioAire[];
  resumenZonas: {
    filas: [contaminante: string, periodo: string, tipo: string, total: number, superan: string][];
    notas: string[];
  };
  estaciones: EstacionAire[];
  medidas: Record<string, MedidaTupla[]>;
  historico: Record<string, (ResumenAnoAire | null)[]>;
  cifras: { valor: number; decimales: number; unidad: string; texto: string }[];
  graficos: {
    titulo: string;
    nota: string;
    periodos: string[];
    unidad: string;
    decimales: number;
    desdeCero?: boolean;
    series: { nombre: string; valores: (number | null)[] }[];
  }[];
}

export interface EstacionMedida {
  estacion: EstacionAire;
  valor: number | null;
  pDatos: number | null;
  evalCod: TipoEvalCodigo;
  estado: EstadoMedida;
  valorDesc: number | null;
  marcaParcial: MarcaParcial | null;
}

export interface EstacionDot {
  item: EstacionMedida;
  x: number;
  y: number;
  radius: number;
}

export const AIRE_PATH = "/calidad-aire";
export const CRITERIO_INICIAL = "NO2_VLA";
export const CRITERIOS_DESTACADOS = ["NO2_VLA", "PM10_VLD", "PM10_VLA", "PM2.5_VLA", "O3_VOS", "O3_VOV"] as const;

export const ETIQUETA_ESTADO: Record<EstadoMedida, string> = {
  c: "Cumple el valor legal",
  d: "Cumple tras descuento natural",
  s: "Supera el valor legal",
  n: "Medición parcial",
};

export const ETIQUETA_PARCIAL: Record<MarcaParcial, string> = {
  b: "Medición parcial: por debajo del valor legal",
  a: "Medición parcial: por encima del valor legal",
  nc: "Medición parcial: el Ministerio no la califica",
};

/** Texto de situación legal: en las parciales conserva la marca oficial del Ministerio. */
export function etiquetaEstado(item: Pick<EstacionMedida, "estado" | "marcaParcial">): string {
  if (item.estado !== "n") return ETIQUETA_ESTADO[item.estado];
  return ETIQUETA_PARCIAL[item.marcaParcial ?? "nc"];
}

export const ETIQUETA_EVAL: Record<TipoEvalCodigo, string> = {
  f: "Mediciones fijas",
  i: "Mediciones indicativas",
  a: "Mediciones aleatorias",
  c: "Campañas",
  m: "Modelos / estimación objetiva",
};

export const getCalidadAire = (signal?: AbortSignal): Promise<CalidadAire> =>
  getJson("/data/caja/calidad-aire.json", signal);

export function formatNumero(valor: number, decimales = 0): string {
  return new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
    useGrouping: true,
  })
    .format(valor)
    .replace("-", "−");
}

export function formatValorAire(valor: number | null, criterio: Pick<CriterioAire, "decimales" | "unidad">): string {
  if (valor === null) return "sin dato";
  return `${formatNumero(valor, criterio.decimales)} ${criterio.unidad}`;
}

export function filasDeCriterio(datos: CalidadAire, criterioId: string): EstacionMedida[] {
  const tuplas = datos.medidas[criterioId] ?? [];
  return tuplas.map(([estIdx, valor, pDatos, evalCod, estado, valorDesc = null, marcaParcial = null]) => ({
    estacion: datos.estaciones[estIdx],
    valor,
    pDatos,
    evalCod,
    estado,
    valorDesc,
    marcaParcial: estado === "n" ? (marcaParcial ?? "nc") : null,
  }));
}

/**
 * Color del punto en el mapa usando solo tokens de Savia (sin inventar categorías «bueno»/«malo»).
 * Las mediciones parciales se dibujan huecas y con borde discontinuo.
 */
export function colorMedida(item: Pick<EstacionMedida, "estado" | "valor">, limite: number): string {
  if (item.estado === "s") return "var(--sv-diverging-5)";
  if (item.estado === "d") return "var(--sv-diverging-4)";
  if (item.estado === "n" || item.valor === null) return "var(--sv-background)";
  const ratio = limite > 0 ? item.valor / limite : 0;
  if (ratio < 0.25) return "var(--sv-ramp-1)";
  if (ratio < 0.5) return "var(--sv-ramp-2)";
  if (ratio < 0.75) return "var(--sv-ramp-3)";
  return "var(--sv-ramp-4)";
}

const ORDEN_PINTADO: Record<EstadoMedida, number> = { n: 0, c: 1, d: 2, s: 3 };

/** Proyecta las estaciones con coordenadas válidas sobre el mapa de España y el recuadro de Canarias. */
export function puntosEstaciones(
  filas: EstacionMedida[],
  canaryOrigin: { x: number; y: number },
): EstacionDot[] {
  const puntos: EstacionDot[] = [];
  for (const item of filas) {
    const { lat, lon } = item.estacion;
    if (lat === null || lon === null) continue;
    const enCanarias = lat < 31 && lon < -11;
    const p = enCanarias ? projectCanary({ lat, lon }) : project({ lat, lon });
    const x = enCanarias ? canaryOrigin.x + p.x : p.x;
    const y = enCanarias ? canaryOrigin.y + p.y : p.y;
    const radius = item.estado === "s" ? 4.4 : item.estado === "d" ? 4.1 : item.estado === "n" ? 2.6 : 3.2;
    puntos.push(roundDot({ item, x, y, radius }, 1));
  }
  // Parciales debajo; superaciones encima para que nunca queden tapadas.
  return puntos.sort(
    (a, b) =>
      ORDEN_PINTADO[a.item.estado] - ORDEN_PINTADO[b.item.estado] ||
      (a.item.valor ?? -1) - (b.item.valor ?? -1),
  );
}

export function aireTitle(ano?: number): string {
  return ano ? `Calidad del aire en España (${ano})` : "Calidad del aire en España por estación";
}

export function aireDescription(datos?: CalidadAire): string {
  if (!datos) {
    return "Evaluación anual validada de la calidad del aire en cada estación de España: NO₂, PM10, PM2,5, ozono y valores legales del MITECO.";
  }
  const o3 = datos.historico.O3_VOS?.at(-1);
  const no2 = datos.historico.NO2_VLA?.at(-1);
  return `Evaluación anual validada de ${datos.ano} en ${datos.estaciones.length} estaciones de España (MITECO): ${no2?.superan ?? 0} superaciones de NO₂ anual y ${o3?.superan ?? 0} del valor objetivo de ozono para la salud. No es el aire de hoy.`;
}
