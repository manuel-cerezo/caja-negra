// Títulos y descripciones de las páginas nuevas (OD-102), para la pestaña, los buscadores y las tarjetas al compartir.
import type { Cambio, Cambios } from "./api/caja";
import { antesAhora, CAMBIOS_PATH, cambioPath, COMO_PATH, DATOS_PATH, deQue, fuente, mayuscula } from "./caja";
import { TEXTOS } from "./cajaPaginas";
import { formatDate } from "./format";
import type { LinkPreview } from "./linkPreviews";
import { MAX_TITLE } from "./pagesSeo";

interface Textos {
  titulo: string;
  descripcion: string;
}

export const DATOS: Textos = {
  titulo: "Todos los datos públicos de España, uno a uno",
  descripcion: "Los precios, el paro, los embalses, la sanidad, el tráfico, los terremotos… Cada dato público con su última cifra, su fecha y quién lo publica.",
};
export const CAMBIOS: Textos = {
  titulo: "Cifras oficiales que han cambiado",
  descripcion: "Cifras públicas que ya estaban publicadas y después cambiaron: qué ponía antes, qué pone ahora y si se avisó. Lo miramos cada noche.",
};
export const COMO: Textos = {
  titulo: "Cómo miramos cada noche los datos públicos",
  descripcion: "Cada noche guardamos lo que publican las fuentes oficiales y lo comparamos con la noche anterior. Qué cuenta como cambio y las condiciones de cada fuente.",
};

/** Los datos que antes solo estaban en el mapa, por la ruta de su página. */
export const PAGINAS_MAPA: Record<string, Textos> = {
  lluvia: { titulo: "Cuánto ha llovido en España esta semana", descripcion: "Los litros por metro cuadrado de la última semana y desde octubre en 65 estaciones, frente a lo normal de esas fechas, con datos del MITECO." },
  temperatura: { titulo: "La temperatura de la semana, en cada capital", descripcion: "Si ha hecho más o menos calor de lo normal en la última semana en cada capital de provincia y en las islas, con datos de AEMET." },
  rios: { titulo: "Cuánta agua llevan los ríos esta semana", descripcion: "El caudal de los ríos de España en cada estación de medida, frente a lo normal de estas fechas, con el boletín semanal del MITECO." },
  aviones: { titulo: "Pasajeros de cada aeropuerto de España", descripcion: "Cuánta gente pasa cada mes por los aeropuertos de España y si es más o menos que hace un año, con datos de Eurostat." },
  terremotos: { titulo: "Terremotos de los últimos días en España", descripcion: "Los terremotos de los últimos 3, 10 y 30 días en España y su entorno: dónde, cuándo y de qué fuerza, con datos del IGN." },
};

/** Corta por una palabra para que quepa en el buscador. */
function cabe(texto: string, letras: number): string {
  if (texto.length <= letras) return texto;
  return `${texto.slice(0, letras).replace(/[\s,;(]+\S*$/, "")}…`;
}

export function cambioTextos(c: Cambio, id: string, noche: string): Textos {
  const que = mayuscula(deQue(c, id));
  return {
    titulo: cabe(`Ha cambiado: ${que}`, MAX_TITLE - 1),
    descripcion: `${antesAhora(c)}. ${que}. Fuente: ${fuente(id)?.quien}. Lo vimos el ${formatDate(noche)}.`,
  };
}

/** Las tarjetas de todas: qué se prerenderiza además de la portada. */
export function cajaPreviews(cambios: Cambios): LinkPreview[] {
  const tarjeta = (path: string, { titulo, descripcion }: Textos): LinkPreview => ({ path: path.replace(/^\//, ""), title: titulo, description: descripcion, image: "portada.png" });
  return [
    tarjeta(DATOS_PATH, DATOS),
    tarjeta(CAMBIOS_PATH, CAMBIOS),
    tarjeta(COMO_PATH, COMO),
    ...cambios.correcciones.map((c) => tarjeta(cambioPath(c), cambioTextos(c.principal, c.id, c.noche))),
    ...Object.entries(PAGINAS_MAPA).map(([path, textos]) => tarjeta(path, textos)),
    ...Object.entries(TEXTOS).map(([slug, textos]) => tarjeta(slug, textos)),
  ];
}

