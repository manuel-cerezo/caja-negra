import FUENTES from "@/data/fuentes.json";
import type { Cambio, Cambios, Correccion, Dato, Estado, Lista, Noche } from "./api/caja";
import { formatDate } from "./format";

/** Una fuente de las que la caja negra graba cada noche (src/data/fuentes.json). */
export interface Fuente {
  id: string;
  nombre: string;
  que: string;
  quien: string;
  /** Cada cuánto sale: «cada mes». */
  sale: string;
  /** La página de esta web que la enseña. */
  ruta: string;
  unidad: string;
  licencia: "by" | "bysa" | "cita" | "rd" | "cat";
  condiciones: string;
  enlace: string;
  /** La primera noche que se grabó, si fue después que las demás. */
  desde?: string;
}

export const DATOS_PATH = "/datos";
export const CAMBIOS_PATH = "/cambios";
export const COMO_PATH = "/como-se-hace";
export const INDICADORES_PATH = "/indicadores";

/** Los temas de la traza de la portada, con sus fuentes en orden. */
export const TEMAS = FUENTES.temas as [string, string[]][];
export const fuentes = FUENTES.fuentes as Fuente[];
const PorId = new Map(fuentes.map((f) => [f.id, f]));
export const fuente = (id: string) => PorId.get(id);

/** «/embalses/» y «/embalses#escasez» → «/embalses». */
export const sinAncla = (ruta: string) => ruta.replace(/[?#].*$/, "").replace(/(.)\/$/, "$1");
export const fuentesDe = (ruta: string) => fuentes.filter((f) => f.ruta === sinAncla(ruta));
/** Dónde está el original: el de ahora, si la fuente ya va por otro periodo. */
export const enlaceDe = (f: Fuente, cambios?: Pick<Cambios, "enlaces">) => cambios?.enlaces?.[f.id] ?? f.enlace;
export const datosDe = (lista: Lista, ruta: string): Dato[] =>
  lista.temas.flatMap((t) => t.datos).filter((d) => sinAncla(d.ruta) === sinAncla(ruta));

export const cambioPath = ({ noche, id }: Pick<Correccion, "noche" | "id">) => `${CAMBIOS_PATH}/${noche}/${id}`;
export const correccionesDe = (cambios: Cambios, ids: string[]) => cambios.correcciones.filter((c) => ids.includes(c.id));

export const LICENCIAS: Record<Fuente["licencia"], string> = {
  by: "Sí, citando la fuente (CC BY 4.0)",
  bysa: "Sí, citando la fuente y con la misma licencia (CC BY-SA)",
  cita: "Sí, citando la fuente y la fecha",
  rd: "Sí, citando la fuente y la fecha (reutilización del sector público)",
  cat: "Sí, citando a la Generalitat de Catalunya",
};

/** Cómo se ve cada estado en la traza y en las listas. */
export const MARCAS: Record<Estado, string> = {
  corregida: "corregida",
  "con datos nuevos": "nuevo",
  "sin importancia": "sin-importancia",
  "por mirar": "nuevo",
  "sin leer": "sin-respuesta",
  "sin respuesta": "sin-respuesta",
  "sin pedir": "sin-respuesta",
  igual: "igual",
};
export const DICE: Record<Estado, string> = {
  corregida: "cambia una cifra ya publicada",
  "con datos nuevos": "trae datos nuevos",
  "sin importancia": "cambia el fichero, pero dice lo mismo",
  "por mirar": "ha cambiado de forma y hay que mirarla a mano",
  "sin leer": "llegó, pero no hemos sabido leerla",
  "sin respuesta": "no respondió",
  "sin pedir": "no se llegó a pedir",
  igual: "igual que la noche anterior",
};
/** Si ya hay dos noches suyas que comparar. */
export const comparada = (noche: Noche, f: Fuente) => !f.desde || noche.noche > f.desde;
export const estadoDe = (noche: Noche, id: string): Estado => noche.movidas.find((m) => m.id === id)?.estado ?? "igual";
const PESO: Estado[] = ["corregida", "por mirar", "con datos nuevos", "sin respuesta", "sin leer", "sin pedir", "sin importancia", "igual"];
/** El estado que más dice de varias fuentes, o null si el dato no sale de ninguna que se grabe. */
export const estadoDeVarias = (noche: Noche, ids: string[]): Estado | null =>
  ids.length ? PESO.find((e) => ids.some((id) => estadoDe(noche, id) === e))! : null;

const entero = new Intl.NumberFormat("es-ES", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions);
export const numero = (n: number) => entero.format(n);
export const cuenta = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`;
export const mayuscula = (t: string) => t.replace(/^./, (c) => c.toUpperCase());

/** «el 28 de diciembre». */
export const diaDe = (noche: string) => `el ${formatDate(noche).replace(/ de \d{4}$/, "")}`;
const hoyEnMadrid = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());
/** «anoche», o el día si la última noche mirada ya queda lejos (el servidor se ha parado). */
export function cuandoFue(noche: string, hoy = hoyEnMadrid()): string {
  return Date.parse(hoy) - Date.parse(noche) > 86_400_000 ? diaDe(noche) : "anoche";
}

export const cambiadas = (noche: Noche) => noche.movidas.reduce((n, m) => n + (m.n ?? 0), 0);
/** El titular de la portada. */
export function titular(noche: Noche, cuando = cuandoFue(noche.noche)): string {
  const n = cambiadas(noche);
  const que = !n ? "no cambió ninguna cifra ya publicada" : n === 1 ? "cambió una cifra ya publicada" : `cambiaron ${numero(n)} cifras ya publicadas`;
  return `${mayuscula(cuando)} ${que}`;
}
/** La noche de un vistazo: «De 50 fuentes, 44 dicen lo mismo que la noche anterior…». */
export function vistazo({ total, nuevas = 0, movidas }: Noche): string {
  const fallan = movidas.filter((m) => MARCAS[m.estado] === "sin-respuesta").length;
  const distintas = movidas.length - fallan;
  const partes = [`${total - movidas.length} dicen lo mismo que la noche anterior`, `${distintas} ${distintas === 1 ? "trae" : "traen"} algo distinto`];
  if (fallan) partes.push(`${fallan} no ${fallan === 1 ? "respondió" : "respondieron"}`);
  if (nuevas) partes.push(nuevas === 1 ? "1 es nueva y aún no se puede comparar" : `${nuevas} son nuevas y aún no se pueden comparar`);
  return `De ${total + nuevas} fuentes, ${new Intl.ListFormat("es-ES").format(partes)}.`;
}

/** De qué es un cambio: «Órbigo (León), índice de escasez, mayo de 2026». Sin nada propio, el nombre de la fuente. */
export const deQue = ({ que, periodo }: Pick<Cambio, "que" | "periodo">, id: string) =>
  [que || fuente(id)?.nombre, periodo].filter(Boolean).join(", ");
/** «Antes III, ahora II-III», en texto llano. */
export function antesAhora({ antes, ahora, unidad, tipo }: Cambio): string {
  const con = (v: string | null) => (v && unidad ? `${v} ${unidad}` : v);
  if (tipo === "rellenada") return `Antes en blanco, ahora ${con(ahora)}`;
  return `Antes ${con(antes)}, ahora ${ahora === null ? (tipo === "borrada" ? "en blanco" : "ya no sale") : con(ahora)}`;
}
/** En cifras romanas, una raya recta las vuelve ilegibles. */
export const esRomano = (v: string) => /^[IVXLC]+(?:-[IVXLC]+)?$/.test(v);

/** Las capas del mapa que tenían dirección propia en la portada (`/?capa=paro`), y su página de ahora. */
export const CAPAS: Record<string, string> = {
  agua: "/embalses",
  paro: "/paro",
  carburantes: "/carburantes",
  lluvia: "/lluvia",
  temperatura: "/temperatura",
  rios: "/rios",
  aeropuertos: "/aviones",
  terremotos: "/terremotos",
};
