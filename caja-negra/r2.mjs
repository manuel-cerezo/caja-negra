// La copia de la caja negra en R2 (OD-96), con su API compatible con S3 y firma AWS4. Sin dependencias.
// Un fichero subido no se vuelve a tocar: la fecha que le pone R2 dice desde cuándo está.
import { createHash, createHmac } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { request as pedirHttp } from "node:http";
import { request as pedirHttps } from "node:https";
import { join } from "node:path";
import { diaEspanol, ficheros, leerLineas } from "./nucleo.mjs";

const VARIABLES = ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"];
const MB = 1_000_000;
export const TOPES_R2 = { noche: 99 * MB, total: 2_990 * MB };

const hash = (dato) => createHash("sha256").update(dato).digest("hex");
const md5 = (dato) => createHash("md5").update(dato).digest("hex");
const hmac = (clave, dato) => createHmac("sha256", clave).update(dato).digest();

/** Las cuatro variables del fichero de la clave; null si aún no existe. */
export function leerClave(fichero) {
  let texto;
  try {
    texto = readFileSync(fichero, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error(`no se puede leer el fichero de la clave de R2 (${error.code})`);
  }
  const clave = {};
  for (const linea of texto.split("\n")) {
    const [, nombre, valor] = /^\s*(?:export\s+)?(R2_\w+)\s*=\s*(.*?)\s*$/.exec(linea) ?? [];
    if (nombre) clave[nombre] = valor.replace(/^(["'])(.*)\1$/, "$2");
  }
  const faltan = VARIABLES.filter((v) => !clave[v]);
  if (faltan.length) throw new Error(`en el fichero de la clave de R2 falta ${faltan.join(", ")}`);
  return clave;
}

/** La cabecera Authorization de una petición sin parámetros en la dirección. */
export function firmar({ metodo, ruta, cabeceras, huella, fecha, region, id, secreto }) {
  const dia = fecha.slice(0, 8);
  const nombres = Object.keys(cabeceras).map((n) => n.toLowerCase()).sort();
  const valores = Object.fromEntries(Object.entries(cabeceras).map(([n, v]) => [n.toLowerCase(), String(v).trim()]));
  const firmadas = nombres.join(";");
  const peticion = [metodo, ruta, "", ...nombres.map((n) => `${n}:${valores[n]}`), "", firmadas, huella].join("\n");
  const ambito = `${dia}/${region}/s3/aws4_request`;
  const texto = ["AWS4-HMAC-SHA256", fecha, ambito, hash(peticion)].join("\n");
  const llave = ["s3", "aws4_request"].reduce(hmac, hmac(hmac(`AWS4${secreto}`, dia), region));
  return `AWS4-HMAC-SHA256 Credential=${id}/${ambito}, SignedHeaders=${firmadas}, Signature=${hmac(llave, texto).toString("hex")}`;
}

function llamar(clave, metodo, fichero, cuerpo = Buffer.alloc(0), extra = {}) {
  const base = new URL(clave.R2_ENDPOINT);
  if (base.protocol !== "https:" && base.hostname !== "127.0.0.1") throw new Error("la dirección de R2 no es https");
  // Cloudflare enseña la dirección con el bucket y sin él: valen las dos.
  const raiz = base.pathname.replace(/\/+$/, "");
  const ruta = `${raiz === `/${clave.R2_BUCKET}` ? raiz : `${raiz}/${clave.R2_BUCKET}`}/${fichero.split("/").map(encodeURIComponent).join("/")}`;
  const huella = hash(cuerpo);
  const fecha = `${new Date().toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
  const cabeceras = { host: base.host, "x-amz-content-sha256": huella, "x-amz-date": fecha, ...extra };
  const autorizacion = firmar({ metodo, ruta, cabeceras, huella, fecha, region: "auto", id: clave.R2_ACCESS_KEY_ID, secreto: clave.R2_SECRET_ACCESS_KEY });
  return new Promise((resuelve, rechaza) => {
    const peticion = (base.protocol === "https:" ? pedirHttps : pedirHttp)(
      { hostname: base.hostname, port: base.port || undefined, path: ruta, method: metodo, agent: false, signal: AbortSignal.timeout(120_000), headers: { ...cabeceras, "content-length": cuerpo.length, authorization: autorizacion } },
      (respuesta) => {
        const trozos = [];
        respuesta.on("data", (t) => trozos.push(t));
        respuesta.on("end", () => resuelve({ estado: respuesta.statusCode, etag: (respuesta.headers.etag ?? "").replace(/"/g, ""), codigo: /<Code>(\w+)<\/Code>/.exec(Buffer.concat(trozos).toString("utf8"))?.[1] }));
        respuesta.on("error", rechaza);
      },
    );
    peticion.on("error", rechaza);
    peticion.end(cuerpo);
  });
}

/** Lo que hay que copiar: lo guardado y el registro. Los apuntes de las subidas se quedan aquí. */
const copiables = (datos) => ficheros(datos).filter(({ ruta }) => /^(contenido\/.+\.gz|registro\/.+\.jsonl)$/.test(ruta));
export const leerSubidas = (datos) => leerLineas(join(datos, "subidas.jsonl"));

export function pendientes(datos) {
  const subidos = new Set(leerSubidas(datos).filter((l) => l.ok).map((l) => l.ruta));
  return copiables(datos).filter((f) => !subidos.has(f.ruta));
}

/**
 * Sube lo que falte, lo más antiguo primero. Al primer rechazo lo apunta y para: el resto queda pendiente
 * para la pasada siguiente. No lanza errores, para no estropear nunca la grabación.
 */
export async function subir({ datos, ficheroClave, topes = {}, ahora = () => new Date() }) {
  const limite = { ...TOPES_R2, ...topes };
  const resultado = { subidos: 0, bytes: 0, error: null };
  const apuntar = (linea) => appendFileSync(join(datos, "subidas.jsonl"), `${JSON.stringify({ hora: ahora().toISOString(), ...linea })}\n`, { mode: 0o600 });
  try {
    const faltan = pendientes(datos);
    if (!faltan.length) return resultado;
    const clave = leerClave(ficheroClave);
    if (!clave) return { ...resultado, error: "aún no hay clave de R2" };
    const hechas = leerSubidas(datos).filter((l) => l.ok);
    const hoy = diaEspanol(ahora());
    let total = hechas.reduce((s, l) => s + l.bytes, 0);
    let deHoy = hechas.filter((l) => diaEspanol(new Date(l.hora)) === hoy).reduce((s, l) => s + l.bytes, 0);
    const dia = ({ ruta }) => /\d{4}-\d{2}-\d{2}/.exec(ruta)?.[0] ?? "";
    for (const { ruta } of faltan.sort((a, b) => dia(a).localeCompare(dia(b)) || a.ruta.localeCompare(b.ruta))) {
      const cuerpo = readFileSync(join(datos, ruta));
      if (total + cuerpo.length > limite.total) throw new Error("no cabe: se llegaría al máximo total de R2");
      if (deHoy + cuerpo.length > limite.noche) throw new Error("lo que falta irá mañana: se llegaría al máximo de una noche en R2");
      const huella = md5(cuerpo);
      let { estado, etag, codigo } = await llamar(clave, "PUT", ruta, cuerpo, { "if-none-match": "*", "content-type": ruta.endsWith(".gz") ? "application/gzip" : "application/x-ndjson" });
      // Ya estaba: vale si es el mismo contenido (se cortó antes de apuntarlo).
      const yaEstaba = estado === 412;
      if (yaEstaba) ({ estado, etag, codigo } = await llamar(clave, "HEAD", ruta));
      if (estado !== 200) throw new Error(`R2 responde ${estado}${codigo ? ` (${codigo})` : ""} al subir ${ruta}`);
      if (etag !== huella) throw new Error(yaEstaba ? `en R2 ya hay otro contenido en ${ruta}` : `R2 ha recibido otra cosa en ${ruta}`);
      apuntar({ ok: true, ruta, bytes: cuerpo.length, md5: huella });
      total += cuerpo.length;
      deHoy += cuerpo.length;
      resultado.subidos++;
      resultado.bytes += cuerpo.length;
    }
  } catch (error) {
    resultado.error = `${error.message}${error.code ? ` (${error.code})` : ""}`;
    try {
      apuntar({ ok: false, error: resultado.error });
    } catch {
      // Sin sitio ni para apuntarlo: que se vea al menos en la salida.
    }
  }
  return resultado;
}

