// La caja negra (OD-96): baja una vez al día unas fuentes públicas y guarda la respuesta tal
// cual, comprimida, solo si ha cambiado. Aquí va la grabación; las fuentes, en fuentes.mjs.
// Sin dependencias: solo Node.
import { createHash } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { request as pedirHttp } from "node:http";
import { request as pedirHttps } from "node:https";
import { join } from "node:path";
import { brotliDecompressSync, gunzipSync, gzipSync, inflateSync } from "node:zlib";

const MB = 1_000_000;

export const CONFIG = {
  desde: "2026-12-27",
  /** La última noche, o null: hasta que se pare a mano. */
  hasta: null,
  /** Un nombre genérico, con el formato habitual de los programas. */
  agente: "Mozilla/5.0 (compatible; caja-negra/1.0)",
  /** Lo que se baja en una noche, sin comprimir. Lo guardado y lo subido siempre es menos. */
  topeNoche: 300 * MB,
  /** Todo lo que hay en disco. Deja margen, hasta los 10 GB, para el registro. */
  topeTotal: 9_990 * MB,
  /** Una fuente que no diga otra cosa. */
  topeFuente: 15 * MB,
  /** Segundos entre dos peticiones cualesquiera, y entre dos a la misma web. */
  pausa: 2,
  pausaWeb: 4,
  /** Segundos que puede durar una descarga entera. */
  plazo: 150,
};

const espera = (ms) => new Promise((listo) => setTimeout(listo, ms));
const esLocal = (url) => url.hostname === "127.0.0.1";
export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** El día en España: una pasada pertenece a la noche del día en que empieza. */
export const diaEspanol = (fecha = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(fecha);

/**
 * El nombre de una fuente sin su periodo: «cat-aire-2027-01» y «cat-aire» son la misma, de meses distintos. Cada
 * periodo se graba como una fuente aparte, y así un año nuevo no se compara nunca con el viejo.
 */
export const familia = (id) => id.replace(/-20\d\d(?:-(?:\d\d|t\d|s\d))?$/, "");

class Corte extends Error {}

/**
 * Una petición, sin reintentos. Corta en cuanto llegan más bytes que `tope`. Con `cookies` (un Map), las envía
 * y apunta las que lleguen; con `formulario`, lo manda por POST.
 */
function pedir(url, { tope, plazo, agente, cookies, formulario }) {
  return new Promise((resuelve, rechaza) => {
    if (url.protocol !== "https:" && !esLocal(url)) return rechaza(new Error(`no es https: ${url.host}`));
    let recibidos = 0;
    let acabado = false;
    const fin = (accion, valor) => {
      if (acabado) return;
      acabado = true;
      clearTimeout(reloj);
      accion(valor);
    };
    const falla = (error) => fin(rechaza, Object.assign(error, { recibidos }));
    const cabeceras = { "User-Agent": agente, Accept: "*/*", "Accept-Encoding": "identity" };
    if (cookies?.size) cabeceras.Cookie = [...cookies].map(([nombre, valor]) => `${nombre}=${valor}`).join("; ");
    if (formulario !== undefined) Object.assign(cabeceras, { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(formulario) });
    // Sin el agente global, que corta a los 5 s los servidores que tardan en contestar.
    const peticion = (url.protocol === "https:" ? pedirHttps : pedirHttp)(
      url,
      { agent: false, method: formulario === undefined ? "GET" : "POST", headers: cabeceras },
      (respuesta) => {
        const cortar = () => {
          // Primero el motivo: al cerrar salta también el aviso de respuesta cortada.
          falla(new Corte(`pesa más de lo que le queda (${tope} bytes)`));
          respuesta.destroy();
          peticion.destroy();
        };
        for (const cookie of respuesta.headers["set-cookie"] ?? []) {
          const [, nombre, valor] = /^([^=;]+)=([^;]*)/.exec(cookie) ?? [];
          if (nombre) cookies?.set(nombre, valor);
        }
        if (Number(respuesta.headers["content-length"]) > tope) return cortar();
        const trozos = [];
        respuesta.on("data", (trozo) => {
          recibidos += trozo.length;
          if (recibidos > tope) return cortar();
          trozos.push(trozo);
        });
        respuesta.on("end", () => fin(resuelve, { estado: respuesta.statusCode, cabeceras: respuesta.headers, cuerpo: Buffer.concat(trozos), recibidos }));
        respuesta.on("aborted", () => falla(new Error("la web ha cortado la respuesta")));
        respuesta.on("error", falla);
      },
    );
    const reloj = setTimeout(() => {
      falla(new Error(`sin acabar en ${plazo} s`));
      peticion.destroy();
    }, plazo * 1000);
    peticion.on("error", falla);
    peticion.end(formulario);
  });
}

/** Algunas webs comprimen aunque no se les pida: se guarda lo que hay dentro. */
function descomprimir(cuerpo, codificacion, tope) {
  const abrir = { gzip: gunzipSync, "x-gzip": gunzipSync, br: brotliDecompressSync, deflate: inflateSync }[codificacion];
  if (!abrir) return cuerpo;
  try {
    return abrir(cuerpo, { maxOutputLength: tope });
  } catch (error) {
    if (error.code === "ERR_BUFFER_TOO_LARGE") throw new Corte(`descomprimida pesa más de lo que le queda (${tope} bytes)`);
    throw error;
  }
}

/** Baja una dirección siguiendo redirecciones, salvo con sesión: las cookies no salen de su web. `bytes` es lo recibido por la red, o lo descomprimido si es más. */
export async function descargar(direccion, opciones) {
  let url = new URL(direccion);
  let gastado = 0;
  try {
    for (let salto = 0; salto <= 5; salto++) {
      const { estado, cabeceras, cuerpo, recibidos } = await pedir(url, { ...opciones, tope: opciones.tope - gastado });
      if (estado >= 300 && estado < 400 && cabeceras.location && !opciones.cookies && !opciones.sinRedirecciones) {
        gastado += recibidos;
        url = new URL(cabeceras.location, url);
        continue;
      }
      const abierto = descomprimir(cuerpo, cabeceras["content-encoding"], opciones.tope - gastado);
      return { estado, cabeceras, cuerpo: abierto, final: url.href, bytes: gastado + Math.max(recibidos, abierto.length) };
    }
    throw new Error("demasiadas redirecciones");
  } catch (error) {
    error.recibidos = gastado + (error.recibidos ?? 0);
    throw error;
  }
}

/** Qué le pasa a una respuesta que no es lo que se pidió; null si está bien. */
export function problema(cuerpo, { tipo, contiene, filasMin, filasMax }) {
  if (!cuerpo.length) return "respuesta vacía";
  const principio = cuerpo.subarray(0, 512).toString("latin1").replace(/^ï»¿/, "").trimStart();
  if (tipo === "pdf" && !principio.startsWith("%PDF")) return "no es un PDF";
  if (tipo === "zip" && !principio.startsWith("PK")) return "no es un fichero comprimido";
  if (tipo === "xls" && cuerpo.subarray(0, 4).toString("hex") !== "d0cf11e0") return "no es una hoja de Excel";
  if (["csv", "texto", "json"].includes(tipo) && /^<(!doctype|html|\?xml)/i.test(principio)) return "ha llegado una página web en vez de los datos";
  if (tipo === "json") {
    let datos;
    try {
      datos = JSON.parse(cuerpo.toString("utf8").replace(/^\uFEFF/, ""));
    } catch {
      return "no es un JSON completo";
    }
    // INE, ArcGIS, Red Eléctrica y Eurostat dan sus errores con un 200.
    const aviso = datos?.error ?? datos?.errors ?? (typeof datos?.status === "string" ? datos.status : null);
    if (aviso) return `la web responde un error: ${JSON.stringify(aviso).slice(0, 200)}`;
    if (datos?.exceededTransferLimit) return "faltan filas: hay más de las que da de una vez";
    if (Array.isArray(datos) && !datos.length) return "lista vacía";
  }
  if (contiene && !cuerpo.includes(contiene)) return `no trae «${contiene}»`;
  if (filasMin && cuerpo.toString("latin1").trimEnd().split("\n").length < filasMin) return "aún no trae ninguna fila";
  if (filasMax && cuerpo.toString("latin1").trimEnd().split("\n").length >= filasMax) return `faltan filas: llega al máximo de ${filasMax}`;
  return null;
}

/** Todas las líneas del registro, de la primera pasada a la última. */
export function leerRegistro(datos) {
  const carpeta = join(datos, "registro");
  if (!existsSync(carpeta)) return [];
  return readdirSync(carpeta)
    .filter((f) => f.endsWith(".jsonl"))
    .sort()
    .flatMap((f) => leerLineas(join(carpeta, f)));
}

/** Una línea a medias, de un corte de luz, no estropea las demás. */
export function leerLineas(fichero) {
  if (!existsSync(fichero)) return [];
  return readFileSync(fichero, "utf8").split("\n").flatMap((linea) => {
    try {
      return linea ? [JSON.parse(linea)] : [];
    } catch {
      return [];
    }
  });
}

/** Los ficheros de una carpeta y sus subcarpetas, con su tamaño. */
export function ficheros(carpeta, base = "") {
  if (!existsSync(join(carpeta, base))) return [];
  return readdirSync(join(carpeta, base), { withFileTypes: true }).flatMap((f) => {
    const ruta = base ? `${base}/${f.name}` : f.name;
    return f.isDirectory() ? ficheros(carpeta, ruta) : [{ ruta, bytes: statSync(join(carpeta, ruta)).size }];
  });
}
export const ocupado = (datos) => ficheros(datos).reduce((suma, f) => suma + f.bytes, 0);

/** Escribe entero o nada: si se va la luz, no queda un fichero a medias con el nombre bueno. */
export function escribirSeguro(ruta, contenido) {
  const temporal = `${ruta}.tmp`;
  const fd = openSync(temporal, "w", 0o600);
  try {
    writeFileSync(fd, contenido);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temporal, ruta);
}

const LIMPIA = { "&amp;": "&", "&#38;": "&", "\\/": "/" };
const limpiar = (texto) => texto.replace(/&amp;|&#38;|\\\//g, (c) => LIMPIA[c]);

/**
 * Graba lo que falte de la noche: cada fuente se intenta una sola vez al día, salga bien o mal, aunque
 * el programa se lance varias veces. Devuelve null si no había nada que hacer. `fuentes` es una lista, o una
 * función que da la de cada noche.
 */
export async function grabar({ datos, fuentes: lista, ahora = () => new Date(), config: ajustes = {}, avisar = () => {} }) {
  const config = { ...CONFIG, ...ajustes };
  const inicio = ahora();
  const noche = diaEspanol(inicio);
  if (noche < config.desde || (config.hasta && noche > config.hasta)) return null;
  const fuentes = typeof lista === "function" ? lista(noche) : lista;

  mkdirSync(join(datos, "registro"), { recursive: true, mode: 0o700 });
  const antes = leerRegistro(datos);
  const deHoy = antes.filter((l) => l.noche === noche);
  const hechas = new Set(deHoy.filter((l) => l.tipo === "intento").map((l) => l.fuente));
  const pendientes = fuentes.filter((f) => !hechas.has(f.id));
  if (!pendientes.length) return null;

  const ultima = new Map();
  const guardados = new Map();
  for (const l of antes) {
    if (l.tipo !== "intento" || !l.archivo) continue;
    ultima.set(l.fuente, l);
    guardados.set(`${l.fuente} ${l.sha256}`, l);
  }

  const registro = openSync(join(datos, "registro", `${noche}_${inicio.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z.jsonl`), "ax", 0o600);
  const apuntar = (linea) => {
    writeSync(registro, `${JSON.stringify(linea)}\n`);
    fsyncSync(registro);
  };
  const enCurso = join(datos, "en-curso.json");
  const cuenta = { nuevas: 0, iguales: 0, esperando: 0, fallos: 0 };
  // Lo de esta noche que ya se bajó en una pasada anterior también cuenta.
  let bajado = deHoy.filter((l) => l.tipo === "intento").reduce((suma, l) => suma + (l.descargado ?? 0), 0);
  let enDisco = ocupado(datos);
  const enDiscoAntes = antes.findLast((l) => l.tipo === "fin")?.enDisco ?? 0;
  let ultimaPeticion = 0;
  const porWeb = new Map();
  const websParadas = new Set();

  /** `gastado` es lo que lleva bajado la fuente: su tope cuenta todas sus peticiones. */
  async function bajar(direccion, fuente, gastado, sesion) {
    const { host } = new URL(direccion);
    const libre = Math.max(ultimaPeticion + config.pausa * 1000, (porWeb.get(host) ?? 0) + Math.max(fuente.pausa ?? 0, config.pausaWeb) * 1000 * (config.pausa ? 1 : 0));
    if (libre > Date.now()) await espera(libre - Date.now());
    const tope = Math.floor(Math.min((fuente.topeMB ? fuente.topeMB * MB : config.topeFuente) - gastado, config.topeNoche - bajado, config.topeTotal - enDisco));
    if (tope <= 0) throw new Corte(bajado >= config.topeNoche ? "ya no cabe nada más esta noche" : enDisco >= config.topeTotal ? "ya no cabe nada más en total" : "la fuente ha llegado a su tope");
    try {
      const respuesta = await descargar(direccion, { tope, plazo: fuente.plazo ?? config.plazo, agente: config.agente, sinRedirecciones: fuente.sinRedirecciones, ...sesion });
      bajado += respuesta.bytes;
      return respuesta;
    } catch (error) {
      bajado += error.recibidos ?? 0;
      throw error;
    } finally {
      ultimaPeticion = Date.now();
      porWeb.set(host, ultimaPeticion);
    }
  }

  /** Si no se sabe cómo se llamará el fichero nuevo, se prueba un nombre cada noche, y el que funcione se queda. */
  const urlDe = ({ id, url, alternativas }) => (alternativas ? ultima.get(id)?.direccion ?? alternativas[Math.round(Date.parse(noche) / 86_400_000) % alternativas.length] : url);

  async function intentar(fuente) {
    const empieza = Date.now();
    const bajadoAntes = bajado;
    const linea = { tipo: "intento", noche, hora: ahora().toISOString(), fuente: fuente.id, direccion: fuente.pagina ?? urlDe(fuente), estado: null };
    const sitio = fuente.prepara ? new URL(fuente.pagina).host : null;
    const cerrar = (resto) => {
      if (sitio && resto.resultado === "fallo" && linea.estado !== 404) websParadas.add(sitio);
      // Un periodo recién empezado puede no estar publicado: mientras esté en plazo y la web conteste, no es un hueco.
      const esperando = resto.resultado === "fallo" && (fuente.prepara ? linea.estado === 404 : linea.estado !== null) && noche <= (fuente.esperaHasta ?? "") && !ultima.has(fuente.id);
      return { ...linea, ...resto, ...(esperando && { resultado: "aún no" }), descargado: bajado - bajadoAntes, ms: Date.now() - empieza };
    };
    if (sitio && websParadas.has(sitio)) return cerrar({ resultado: "fallo", error: "se detuvieron las peticiones a esta web durante la pasada" });
    const pide = (direccion, sesion) => bajar(direccion, fuente, bajado - bajadoAntes, sesion);
    // Las webs con formulario guardan lo elegido en la sesión, que va en una cookie.
    const cookies = fuente.formulario ? new Map() : undefined;
    try {
      let contexto;
      if (fuente.prepara) {
        linea.pagina = fuente.pagina;
        contexto = await fuente.prepara(async (direccion) => {
          const pagina = await pide(direccion);
          linea.estado = pagina.estado;
          if (pagina.estado !== 200) throw new Error(`la página del enlace responde ${pagina.estado}`);
          return pagina.cuerpo.toString("utf8");
        });
        linea.direccion = contexto.url ?? contexto.pdf;
        linea.estado = null;
      } else if (fuente.pagina) {
        const pasos = fuente.formulario ? [null] : Array.isArray(fuente.enlace) ? fuente.enlace : [fuente.enlace];
        linea.pagina = fuente.pagina;
        let siguiente = fuente.pagina;
        for (const [i, enlace] of pasos.entries()) {
          const pagina = await pide(siguiente, { cookies });
          linea.estado = pagina.estado;
          if (pagina.estado !== 200) return cerrar({ resultado: "fallo", error: `la página del enlace responde ${pagina.estado}` });
          const html = pagina.cuerpo.toString("utf8");
          let hallado;
          if (fuente.formulario) {
            const elegido = await pide(fuente.pagina, { cookies, formulario: fuente.formulario(html) });
            linea.estado = elegido.estado;
            const destino = elegido.cabeceras.location && new URL(elegido.cabeceras.location, fuente.pagina).href;
            if (elegido.estado !== 302 || !destino?.startsWith(fuente.pagina)) return cerrar({ resultado: "fallo", error: `el formulario responde ${elegido.estado} y no lleva a los datos` });
            hallado = [destino, destino];
          } else hallado = enlace.exec(html);
          if (!hallado) return cerrar({ resultado: "fallo", error: "la página ya no trae el enlace" });
          const ultimo = i === pasos.length - 1;
          siguiente = new URL(limpiar(ultimo && fuente.monta ? fuente.monta(hallado) : hallado[1]), pagina.final).href;
        }
        linea.direccion = siguiente;
        linea.estado = null;
      }
      const { estado, cabeceras, cuerpo, final } = await pide(linea.direccion, { cookies });
      linea.estado = estado;
      if (final !== new URL(linea.direccion).href) linea.final = final;
      Object.assign(linea, { bytes: cuerpo.length, ...(!fuente.reducir && { sha256: sha256(cuerpo) }), modificado: cabeceras["last-modified"], formato: cabeceras["content-type"] });
      const mal = estado === 200 ? problema(cuerpo, fuente) : `responde ${estado}`;
      if (mal) return cerrar({ resultado: "fallo", error: mal });

      // Si la fuente trae datos individuales (p. ej. direcciones), se reduce en memoria antes de guardar nada en disco.
      let aGuardar = cuerpo;
      if (fuente.reducir) {
        aGuardar = await fuente.reducir(cuerpo, { noche, modificado: cabeceras["last-modified"], contexto });
        if (!Buffer.isBuffer(aGuardar)) aGuardar = Buffer.from(aGuardar, "utf8");
        linea.bytesOriginal = cuerpo.length;
        linea.bytes = aGuardar.length;
        linea.sha256 = sha256(aGuardar);
      }

      const igual = ultima.get(fuente.id)?.sha256 === linea.sha256;
      // Si vuelve una versión que ya estaba guardada, se apunta cuál es y no se guarda otra vez.
      const previo = guardados.get(`${fuente.id} ${linea.sha256}`);
      if (previo) return cerrar({ resultado: igual ? "igual" : "nueva", igual, archivo: previo.archivo });

      const comprimido = gzipSync(aGuardar, { level: 9 });
      if (enDisco + comprimido.length > config.topeTotal) throw new Corte("ya no cabe nada más en total");
      const archivo = `contenido/${fuente.id}/${noche}_${linea.sha256.slice(0, 16)}.gz`;
      mkdirSync(join(datos, "contenido", fuente.id), { recursive: true, mode: 0o700 });
      escribirSeguro(join(datos, archivo), comprimido);
      enDisco += comprimido.length;
      return cerrar({ resultado: "nueva", igual: false, archivo, comprimido: comprimido.length });
    } catch (error) {
      const causa = error.code && !error.message.includes(error.code) ? ` (${error.code})` : "";
      return cerrar({ resultado: error instanceof Corte ? "cortada" : "fallo", error: `${error.message}${causa}` });
    }
  }

  try {
    apuntar({ tipo: "inicio", noche, hora: inicio.toISOString(), fuentes: fuentes.map((f) => f.id) });
    // Lo que dejó a medias una pasada que se cortó ya se pidió hoy: cuenta como fallo y no se repite.
    const [cortada] = leerLineas(enCurso);
    for (const fuente of pendientes) {
      let linea;
      if (cortada?.noche === noche && cortada.fuente === fuente.id) {
        linea = { tipo: "intento", noche, hora: cortada.hora, fuente: fuente.id, direccion: fuente.pagina ?? urlDe(fuente), estado: null, resultado: "fallo", error: "el programa se cortó a mitad de esta fuente" };
      } else {
        escribirSeguro(enCurso, JSON.stringify({ noche, fuente: fuente.id, hora: ahora().toISOString() }));
        linea = await intentar(fuente);
      }
      apuntar(linea);
      rmSync(enCurso, { force: true });
      if (linea.archivo) {
        ultima.set(fuente.id, linea);
        guardados.set(`${fuente.id} ${linea.sha256}`, linea);
      }
      cuenta[{ nueva: "nuevas", igual: "iguales", "aún no": "esperando" }[linea.resultado] ?? "fallos"]++;
      avisar(`${fuente.id}: ${linea.resultado}${linea.error ? `, ${linea.error}` : `, ${linea.bytes} bytes`}`);
    }
    apuntar({ tipo: "fin", noche, hora: ahora().toISOString(), ...cuenta, descargado: bajado, enDisco: ocupado(datos) });
  } finally {
    closeSync(registro);
  }
  return { noche, ...cuenta, descargado: bajado, aviso: avisoEspacio(enDiscoAntes, ocupado(datos), config.topeTotal) };
}

/** Qué decir si con esta pasada el disco cruza el 80 % del tope, o cada 5 % desde ahí; null si no toca. */
export function avisoEspacio(antes, ahora, tope) {
  const escalon = (bytes) => Math.floor((bytes / tope) * 20 + 1e-9);
  if (escalon(ahora) < 16 || escalon(ahora) <= escalon(antes)) return null;
  const gigas = (bytes) => (bytes / 1e9).toLocaleString("es-ES", { maximumFractionDigits: 1 });
  return `La caja negra ocupa ${gigas(ahora)} GB de los ${gigas(tope)} GB que tiene de tope (${Math.floor((ahora / tope) * 100)} %). Cuando llegue, dejará de grabar lo que cambie.`;
}

/** Descomprime todo lo guardado y mira que dé la huella que se apuntó. Devuelve los fallos. */
export function comprobar(datos) {
  const mal = [];
  const vistos = new Set();
  for (const { archivo, sha256: huella } of leerRegistro(datos)) {
    if (!archivo || vistos.has(archivo)) continue;
    vistos.add(archivo);
    try {
      if (sha256(gunzipSync(readFileSync(join(datos, archivo)))) !== huella) mal.push(`${archivo}: la huella no coincide`);
    } catch (error) {
      mal.push(`${archivo}: ${error.message}`);
    }
  }
  return { revisados: vistos.size, mal };
}
