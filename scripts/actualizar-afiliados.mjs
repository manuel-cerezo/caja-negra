// Descarga de la Seguridad Social la tabla de afiliados medios por provincia y escribe los de
// cada provincia y los de España, mes a mes: public/data/afiliados.json.
// Uso: npm run afiliados (Node 22, sin dependencias).
// Si la Seguridad Social falla o trae datos raros, conserva el fichero anterior.
import { readFile, rename, writeFile } from "node:fs/promises";
import { request } from "node:https";
import { LIST_URL, TABLE_URL, buildSelection, buildSeries, findProblem, parsePx, readAffiliates, serialize, updatedOf } from "./afiliados.mjs";

const FILE = new URL("../public/data/afiliados.json", import.meta.url);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Lo que puede callar el servidor en cada petición, y la pausa entre una y otra, en milisegundos. */
const TIMEOUT = 60_000;
const PAUSE = 2_000;

/**
 * Pide una URL con node:https y no con fetch: el servidor de la Seguridad Social tarda a
 * veces más de 10 s en aceptar la conexión, el límite fijo de fetch (UND_ERR_CONNECT_TIMEOUT).
 * Con `form`, lo envía por POST. No sigue las redirecciones.
 */
function download(url, { cookies, form } = {}) {
  const headers = {
    ...(cookies?.size && { Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") }),
    ...(form && { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(form) }),
  };
  return new Promise((resolve, reject) => {
    // Sin el agente global, que desde Node 19 corta a los 5 s los sockets que no hablan.
    const req = request(url, { agent: false, timeout: TIMEOUT, method: form ? "POST" : "GET", headers }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        // La tabla elegida se guarda en la sesión, que va en una cookie.
        for (const cookie of res.headers["set-cookie"] ?? []) {
          const [, name, value] = /^([^=;]+)=([^;]*)/.exec(cookie) ?? [];
          if (name) cookies?.set(name, value);
        }
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      });
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error(`sin respuesta en ${TIMEOUT / 1000} s`)));
    req.on("error", reject);
    req.end(form);
  });
}

/** Una página o un fichero, que tiene que responder con un 200. */
async function getBody(url, options) {
  const res = await download(url, options);
  if (res.status !== 200) throw new Error(`HTTP ${res.status} en ${url}`);
  return res.body;
}

/**
 * La tabla en PC-Axis, por el mismo camino que quien la descarga desde la página: el formulario, la
 * selección, que lleva a la tabla elegida, y «Grabar el resultado como… Fichero PC-Axis».
 */
async function getPx() {
  const cookies = new Map();
  const form = buildSelection((await getBody(TABLE_URL, { cookies })).toString("utf8"));
  await wait(PAUSE);
  const chosen = await download(TABLE_URL, { cookies, form });
  const table = chosen.headers.location && new URL(chosen.headers.location, TABLE_URL);
  if (chosen.status !== 302 || !table?.href.startsWith(`${TABLE_URL}table/`)) {
    throw new Error(`La Seguridad Social no da la tabla elegida (HTTP ${chosen.status} en ${TABLE_URL})`);
  }
  await wait(PAUSE);
  table.search = "?downloadfile=FileTypePX";
  // CHARSET="ANSI": viene en Latin-1 (Windows-1252).
  return new TextDecoder("windows-1252").decode(await getBody(table.href, { cookies }));
}

/** La tabla PC-Axis, decodificada, y la fecha en que la cambió la Seguridad Social. */
async function getTable() {
  for (let attempt = 1; ; attempt++) {
    try {
      const updated = updatedOf((await getBody(LIST_URL)).toString("utf8"));
      await wait(PAUSE);
      return { text: await getPx(), updated };
    } catch (error) {
      const message = error.code ? `${error.message} (${error.code})` : error.message;
      console.warn(`Intento ${attempt} fallido: ${message}`);
      if (attempt === 3) throw new Error(message, { cause: error });
      await wait(10_000 * attempt);
    }
  }
}

async function readJson(url) {
  const text = await readFile(url, "utf8").catch(() => null);
  return text ? JSON.parse(text) : null;
}

async function save(url, text) {
  const temp = new URL(`${url.href}.tmp`);
  await writeFile(temp, text);
  await rename(temp, url);
}

const previous = await readJson(FILE);

async function main() {
  const { text, updated } = await getTable();
  const series = buildSeries(readAffiliates(parsePx(text)), updated);
  const problem = findProblem(series, previous);
  if (problem) throw new Error(`No se publican los afiliados: ${problem}`);
  // Sin cambios en las cifras, no se toca el fichero: la Seguridad Social cambia la fecha de su
  // tabla aunque no traiga un mes nuevo, y no hace falta un despliegue por eso.
  if (previous && JSON.stringify({ ...previous, updated }) === JSON.stringify(series)) {
    console.log(`Los afiliados no han cambiado: siguen hasta ${series.months.at(-1)}.`);
    return;
  }
  await save(FILE, serialize(series));
  console.log(`Afiliados de ${series.months.at(-1)}: ${series.spain.at(-1)} en España (tabla del ${updated}).`);
}

try {
  await main();
} catch (error) {
  if (!previous) throw error;
  console.warn(`::warning::${error.message}. Se conserva el fichero anterior.`);
}
