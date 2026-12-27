// Lógica pura de la actualización diaria de los carburantes desde el servidor (OD-97).
// La usa actualizar-carburantes.mjs, que es quien toca git, la red y el disco.
import { missingDates, shiftDate } from "../carburantes.mjs";

/** Los únicos ficheros que se suben: las medias de hoy, las más baratas y el histórico. */
export const FICHEROS = [
  "public/data/carburantes.json",
  "public/data/carburantes-gasolineras.json",
  "public/data/carburantes-historico.json",
];

/**
 * El valor de una variable en un fichero de entorno, con o sin `export` delante y con o sin
 * comillas; null si no está o está vacía. El fichero no se ejecuta: solo se lee esa línea.
 */
export function leerVariable(texto, nombre) {
  for (const linea of texto.split(/\r?\n/)) {
    const partes = /^\s*(?:export\s+)?([A-Za-z_]\w*)=(.*)$/.exec(linea);
    if (partes?.[1] !== nombre) continue;
    const valor = partes[2].trim().replace(/^(["'])(.*)\1$/, "$2");
    return valor || null;
  }
  return null;
}

/** Si hay que pedir los precios: no, cuando los publicados ya son de hoy. */
export const faltanLosDeHoy = (instantanea, hoy) => instantanea.date < hoy;

/**
 * Qué se hace con lo descargado:
 * - `fallo`: por qué la ejecución acaba en fallo aunque se suba el histórico, o null;
 * - `mensaje`: el del commit;
 * - `huecos`: los días sin datos del histórico, de su principio a ayer, del más antiguo al más reciente;
 * - `recientes`: los de la última semana. Solo se avisa de estos: un día que el Ministerio no
 *   tiene se reintenta siempre, pero no avisa para siempre.
 */
export function balance(instantanea, historico, hoy) {
  const ayer = shiftDate(hoy, -1);
  const semana = shiftDate(ayer, -6);
  const huecos = missingDates(historico, historico.dates[0], ayer).reverse();
  const fallo = faltanLosDeHoy(instantanea, hoy)
    ? `No están los precios de hoy (${hoy}): los publicados siguen siendo del ${instantanea.date}. El motivo está más arriba.`
    : null;
  return {
    fallo,
    mensaje: fallo
      ? `data(carburantes): histórico hasta el ${historico.dates.at(-1)} (OD-53)`
      : `data(carburantes): precios del ${instantanea.date} (OD-53)`,
    huecos,
    recientes: huecos.filter((dia) => dia >= semana),
  };
}
