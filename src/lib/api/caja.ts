import { getJson } from "./client";

/** Un dato de la lista de todos los datos, con su última cifra (scripts/lista.mjs). */
export interface Dato {
  id: string;
  nombre: string;
  que: string;
  quien: string;
  cifra: string;
  unidad: string;
  fecha: string;
  /** Los últimos valores, para la línea. */
  serie: (number | null)[] | null;
  /** Las fuentes de la caja negra de las que sale, si se graba cada noche. */
  fuentes: string[];
  ruta: string;
  parada?: { desde: string; corto: string; dias: number; porque: string };
}
export interface Lista {
  /** La última noche que se ha mirado. */
  hoy: string;
  temas: { tema: string; datos: Dato[] }[];
}

export type Estado = "igual" | "corregida" | "con datos nuevos" | "sin importancia" | "por mirar" | "sin leer" | "sin respuesta" | "sin pedir";

/** Una cifra que cambia: ya escritas, como se enseñan. */
export interface Cambio {
  tipo: "corregida" | "borrada" | "desaparece" | "rellenada";
  que: string;
  periodo: string | null;
  antes: string | null;
  ahora: string | null;
  unidad?: string;
  dif?: string;
  /** Si quien la publica avisaba de que podía cambiar; sin poner, no se sabe. */
  avisada?: boolean;
}
export interface Movida {
  id: string;
  estado: Estado;
  texto: string;
  /** Cuántas cifras ya publicadas cambian. */
  n?: number;
  principal?: Cambio;
}
export interface Noche {
  noche: string;
  /** Las que se comparan con la noche anterior. */
  total: number;
  /** Las que se graban por primera vez: aún no hay con qué compararlas. No van en `total`. */
  nuevas?: number;
  /** La primera noche no hay con qué comparar. */
  primera?: boolean;
  movidas: Movida[];
}
export interface Correccion {
  noche: string;
  id: string;
  n: number;
  principal: Cambio;
  /** De antes de grabar cada noche: sale del historial de esta web. */
  anterior?: boolean;
}
/** Lo que cambió cada noche (scripts/actualizar-cambios.mjs). */
export interface Cambios {
  desde: string;
  cuantas: number;
  noches: Noche[];
  correcciones: Correccion[];
  veces: Record<string, number>;
  /** El original de las fuentes que han pasado a otro mes o a otro año. */
  enlaces?: Record<string, string>;
}
export interface DetalleNoche {
  noche: string;
  anterior?: boolean;
  fuentes: Record<
    string,
    { n: number; con?: string; texto?: string; huella?: string; huellaAntes?: string; enlace?: string; cambios: Cambio[]; rellenadas?: Cambio[]; notas?: string[] }
  >;
}

export interface CifraPagina {
  valor: number;
  decimales: number;
  unidad: string;
  texto: string;
  signo?: boolean;
}
export interface GraficoPagina {
  titulo: string;
  nota: string;
  periodos: string[];
  unidad: string;
  decimales: number;
  desdeCero?: boolean;
  /** En una serie mensual, marca el principio de cada año y el final. */
  ejeAnual?: boolean;
  series: { nombre: string; valores: (number | null)[] }[];
}
export interface ColumnaPagina {
  id: string;
  nombre: string;
  unidad?: string;
  decimales?: number;
  signo?: boolean;
  /** Es un día, «2026-12-28»: se escribe en palabras y se ordena bien. */
  fecha?: boolean;
  /** Es texto descriptivo (notas, cobertura): alineado a la izquierda y con salto de línea. */
  texto?: boolean;
}
export interface TablaPagina {
  titulo: string;
  nota: string;
  columnas: ColumnaPagina[];
  filas: (string | number | null)[][];
  pie?: (string | number | null)[];
  /** La columna por la que sale ordenada, de más a menos. */
  orden?: string;
  /** Índices de columnas donde busca el cuadro de búsqueda (por defecto, solo la primera). */
  buscarEn?: number[];
  /** Índices de columnas que ofrecen un selector de filtro encima de la tabla. */
  filtros?: number[];
}
/** Los datos de una página que sale entera de lo que graba la caja negra (scripts/caja.mjs). */
export interface PaginaCaja {
  slug: string;
  fuentes: string[];
  hasta: string;
  /** Fecha de actualización del fichero original, si la fuente la da («2026-12-23»). */
  /** Fecha de actualización del fichero original, si la fuente la da («2026-09-11»). */
  /** Fecha de actualización en el fichero oficial (YYYY-MM-DD), si la trae. */
  actualizado?: string;
  registro?: string;
  cifras: CifraPagina[];
  graficos: GraficoPagina[];
  tablas: TablaPagina[];
  desgloses?: Record<string, TablaPagina[]>;
  desgloseInicial?: string;
  desgloseEtiqueta?: string;
  /** Contratos: municipios con «<5», que no se pueden sumar. */
  tapados?: number;
  /** Series seleccionables para el primer gráfico (p. ej. barómetros del CIS o cultivos de cosechas). */
  evoluciones?: {
    id: string;
    nombre: string;
    formato: string;
    valores?: (number | null)[];
    series?: { nombre: string; valores: (number | null)[] }[];
    unidad?: string;
    decimales?: number;
  }[];
  evolucionInicial?: string;
  evolucionEtiqueta?: string;
  barometros?: { mes: string; ficha: string; pdf: string; actualizado: string | null }[];
}

export const getLista = (signal?: AbortSignal): Promise<Lista> => getJson("/data/lista.json", signal);
export const getCambios = (signal?: AbortSignal): Promise<Cambios> => getJson("/data/cambios.json", signal);
export const getNoche = (noche: string, signal?: AbortSignal): Promise<DetalleNoche> => getJson(`/data/cambios/${noche}.json`, signal);
export const getPaginaCaja = (slug: string, signal?: AbortSignal): Promise<PaginaCaja> => getJson(`/data/caja/${slug}.json`, signal);
