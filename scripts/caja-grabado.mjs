// Lo grabado cada noche por la caja negra, solo para leer (OD-102). Está en el servidor de los datos;
// CAJA_NEGRA_DATOS dice dónde, si no es en su sitio.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

export const DATOS = process.env.CAJA_NEGRA_DATOS ?? join(homedir(), ".local/share/caja-negra/datos");
/** Lo que cambió cada noche, que escribe su comparador: un <noche>.json por noche. */
export const CAMBIOS = process.env.CAJA_NEGRA_CAMBIOS ?? join(homedir(), ".local/share/caja-negra-comparador/cambios");

/** De cada fuente, el último intento que trajo algo: { noche, archivo, sha256, hora }. */
export function ultimoDeCada(datos = DATOS) {
  const ultimos = new Map();
  for (const f of readdirSync(join(datos, "registro")).filter((n) => n.endsWith(".jsonl")).sort()) {
    for (const linea of readFileSync(join(datos, "registro", f), "utf8").split("\n")) {
      if (!linea.startsWith("{") || !linea.endsWith("}")) continue; // la última, si se está escribiendo
      const l = JSON.parse(linea);
      if (l.tipo === "intento" && l.archivo && !(ultimos.get(l.fuente)?.noche > l.noche)) ultimos.set(l.fuente, l);
    }
  }
  return ultimos;
}

/**
 * El nombre de una fuente sin su periodo: «cat-aire-2027-01» y «cat-aire» son la misma. Las que llevan el mes o el
 * año en la dirección se graban por periodos, cada uno como una fuente aparte (OD-109).
 */
export const familia = (id) => id.replace(/-20\d\d(?:-(?:\d\d|t\d|s\d))?$/, "");

/** Lo último de cada periodo de una fuente, del más viejo al más nuevo: [{ fuente, archivo… }]. */
export const periodosDe = (cual, ultimos) =>
  [...ultimos.values()].filter((l) => familia(l.fuente) === cual).sort((a, b) => (a.fuente < b.fuente ? -1 : 1));

/** Todo lo distinto que ha traído una fuente, sea de su periodo que sea, de lo más viejo a lo más nuevo: para las que solo enseñan lo último. */
export function todosDe(fuente, datos = DATOS) {
  const vistos = new Map();
  for (const f of readdirSync(join(datos, "registro")).filter((n) => n.endsWith(".jsonl")).sort()) {
    for (const linea of readFileSync(join(datos, "registro", f), "utf8").split("\n")) {
      if (!linea.startsWith("{") || !linea.endsWith("}")) continue;
      const l = JSON.parse(linea);
      if (l.tipo !== "intento" || familia(l.fuente) !== fuente || !l.archivo) continue;
      vistos.delete(l.sha256); // si vuelve a una versión de antes, cuenta como la última
      vistos.set(l.sha256, l);
    }
  }
  return [...vistos.values()].sort((a, b) => (a.noche < b.noche ? -1 : a.noche > b.noche ? 1 : 0));
}

/** Los bytes tal como llegaron, con su huella comprobada. */
export function leerGrabado({ archivo, sha256 }, datos = DATOS) {
  const bytes = gunzipSync(readFileSync(join(datos, archivo)));
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) throw new Error(`${archivo}: la huella no coincide`);
  return new Uint8Array(bytes);
}
