// Para que las comprobaciones de una tanda no fallen por falta de tiempo cuando el servidor va
// cargado (OD-145): lanzan menos pruebas a la vez y, antes de empezar, esperan a que baje la carga.
import { availableParallelism, loadavg } from "node:os";

/** Las pruebas que se lanzan a la vez. Sin límite, vitest usa casi todos los núcleos. */
const A_LA_VEZ = "3";
export const POCAS_A_LA_VEZ = {
  VITEST_MAX_FORKS: A_LA_VEZ,
  VITEST_MAX_THREADS: A_LA_VEZ,
  VITEST_MIN_FORKS: "1",
  VITEST_MIN_THREADS: "1",
};

/** Con más carga por núcleo que esta, se espera. */
const CARGA_POR_NUCLEO = 0.6;
/** Cada cuánto se mira. La carga que se mira es la media del último minuto. */
const SEGUNDOS = 20;

/**
 * Espera a que baje la carga, con un tope de CALMA_MINUTOS (10; con 0 no espera). Al cumplirse sigue
 * igual: si las pruebas no llegan, ya hay reintentos. Devuelve si hay calma.
 */
export async function esperaCalma({
  log = console.log,
  minutos = Number(process.env.CALMA_MINUTOS ?? 10),
  limite = availableParallelism() * CARGA_POR_NUCLEO,
  carga = () => loadavg()[0],
  duerme = (segundos) => new Promise((sigue) => setTimeout(sigue, segundos * 1000)),
} = {}) {
  const alta = () => carga() > limite;
  if (!alta()) return true;
  const vueltas = Math.ceil((minutos * 60) / SEGUNDOS);
  if (vueltas > 0) log(`El servidor va cargado (${carga().toFixed(1)}): espero a que baje de ${limite.toFixed(1)}, hasta ${minutos} minutos.`);
  for (let vuelta = 0; vuelta < vueltas; vuelta++) {
    await duerme(SEGUNDOS);
    if (!alta()) return true;
  }
  if (vueltas > 0) log(`Sigue cargado (${carga().toFixed(1)}): sigo igualmente.`);
  return false;
}
