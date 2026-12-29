#!/usr/bin/env node
// Actualiza desde un servidor Linux los datos programados de la web y los sube a main (OD-98).
// Hace lo que hacían las acciones de .github/workflows/. Qué ejecuta cada dato, qué puede subir y
// cuándo le toca está en la tabla TAREAS de datos-servidor.mjs. Lo lanza un temporizador de usuario
// de systemd (instalar-datos.sh); ver «Actualización de los datos» en el README.
//
// Pasos de cada tanda:
//   1. Pone el clon igual que origin/main, sin cambios locales: es solo de esta tarea.
//   2. Mira qué datos tocan: los que tienen un turno sin hacer, sea de hoy o de cuando no se pudo.
//   3. npm ci, solo si ha cambiado package-lock.json.
//   4. Descarga cada dato y hace un commit con sus ficheros si han cambiado. Si uno falla, se apunta
//      y se sigue con el siguiente.
//   5. Un solo push a main con todos los commits, con el hook pre-push. Hasta 3 intentos, y antes de
//      cada uno se integra lo nuevo de main. Nunca --force ni --no-verify. Si el hook falla, busca
//      qué dato lo hace fallar, lo aparta y sube los demás. Si es que a las pruebas les ha faltado
//      tiempo, no culpa a ninguno: lo reintenta y, si no, la tanda falla y se repite en la siguiente.
//
// Uso: node scripts/servidor/actualizar-datos.mjs [--clon RUTA] [--solo DATO,DATO] [--sin-subir]
//      node scripts/servidor/actualizar-datos.mjs --estado
//   --clon RUTA   el clon de la tarea; si no, el repositorio de este script
//   --solo …      solo esos datos, y ahora, les toque o no
//   --sin-subir   para justo antes de subir, con los commits hechos en el clon, y no apunta nada
//   --estado      cómo va cada dato: su última vez buena, su último fallo y cuándo le toca
//   --fallo DATO  si ese dato está fallando, dice por qué y sale con 1 (opendata-dato@.service)
// Entorno (todo opcional):
//   DATOS_TOKEN_FILE   fichero con la línea NODE_AUTH_TOKEN=…; se lee solo para `npm ci`
//   DATOS_CLAVES_FILE  fichero 600 con las claves de las fuentes que piden una (AEMET_API_KEY=…)
//   DATOS_UNIDAD       la unidad que se lanza para avisar de un dato que falla (opendata-dato)
//   DATOS_AVISO        orden que manda un mensaje, con el texto como último argumento. Se usa si falla
//                      algo opcional de un dato (sus miniaturas, por ejemplo) y el dato va bien: sin
//                      ella, eso solo sale en el log y en --estado. También si una fuente no acepta su
//                      clave, para decirlo así en vez de lanzar DATOS_UNIDAD, y si un dato lleva
//                      parado más de lo normal
//   DATOS_TURNO        orden que da turno a los trabajos pesados. Por defecto `turno --corto`, si
//                      existe; vacía, ninguna
//   DATOS_ESPERA       segundos de espera tras el primer fallo de red o de push (30)
//   CALMA_MINUTOS      minutos que se espera, como mucho, a que baje la carga del servidor (10)
//   DATOS_AHORA        la fecha y la hora de España, para las pruebas (2026-12-29T11:20)
// Sale con 0 si la tanda ha ido bien, aunque falle algún dato (de cada uno avisa su unidad), con 75
// si ya hay otra en marcha y con 1 si falla la tanda entera. Sin DATOS_UNIDAD, a mano, también con 1
// si falla algún dato.
//
// Va en Node y no en bash porque el paso 1 puede reescribir este mismo fichero: Node lo carga
// entero, con sus módulos, antes de empezar. Un cambio aquí se aplica en la ejecución siguiente.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { lista } from "../lista.mjs";
import { POCAS_A_LA_VEZ, esperaCalma } from "./calma.mjs";
import { leerVariable } from "./carburantes-servidor.mjs";
import {
  TAREAS,
  anotaBien,
  anotaFallo,
  anotaOpcionales,
  avisosDe,
  culpables,
  esDeNoche,
  falloDe,
  falloDelHook,
  horaLocal,
  mensajeClave,
  mensajeOpcionales,
  mensajeParados,
  resumen,
  sinEstrenar,
  soloPorTiempo,
  tocaAvisar,
  turnoPendiente,
} from "./datos-servidor.mjs";

const INTENTOS = 3;
const OCUPADO = 75;
/** Lo que devuelve la orden del push si main se ha movido antes de empezar. */
const MOVIDO = 3;
/** Lo que se deja al hook. `turno --corto` corta a los 15 minutos. */
const MINUTOS_HOOK = 14;
/** Más comprobaciones que estas buscando un dato malo no es un dato malo: es otra cosa. */
const MAX_COMPROBACIONES = 12;
const HOOK_BIEN = "pre-push: todo en orden";

const { values: opciones } = parseArgs({
  options: {
    clon: { type: "string", default: fileURLToPath(new URL("../..", import.meta.url)) },
    solo: { type: "string" },
    "sin-subir": { type: "boolean", default: false },
    estado: { type: "boolean", default: false },
    fallo: { type: "string" },
  },
});
const subir = !opciones["sin-subir"];
const ahora = () => process.env.DATOS_AHORA || horaLocal();

// Con systemd, el prefijo <n> da la gravedad: `journalctl -p warning` saca solo avisos y fallos.
const enJournal = Boolean(process.env.JOURNAL_STREAM);
const log = (texto) => console.log(texto);
const aviso = (texto) => console.log(`${enJournal ? "<4>" : ""}AVISO: ${texto}`);
const error = (texto) => console.log(`${enJournal ? "<3>" : ""}ERROR: ${texto}`);

const entorno = { ...process.env, ...POCAS_A_LA_VEZ, GIT_TERMINAL_PROMPT: "0" };
// Con estas dos, el hook pre-push se salta las comprobaciones.
delete entorno.CI;
delete entorno.GITHUB_ACTIONS;
// Cada clave se le da solo a quien la necesita (instalaDependencias y recoge).
delete entorno.NODE_AUTH_TOKEN;
for (const { clave } of TAREAS) if (clave) delete entorno[clave];
// Un GIT_DIR heredado (por ejemplo, de un hook) haría trabajar sobre otro repositorio.
for (const nombre of spawnSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" }).stdout?.split("\n") ?? []) {
  delete entorno[nombre];
}

let repo = opciones.clon;

let enMarcha = null;
for (const senal of ["SIGINT", "SIGTERM"]) {
  process.on(senal, () => {
    enMarcha?.kill("SIGTERM");
    process.exit(1);
  });
}

/**
 * Ejecuta una orden en el clon con su salida en el log. Devuelve { codigo, salida }.
 * `oculta`: una clave que no puede verse ni en el log ni en la salida, aunque la orden la escriba.
 */
function ejecuta([orden, ...argumentos], { env = entorno, oculta } = {}) {
  return new Promise((sigue, falla) => {
    const hijo = spawn(orden, argumentos, { cwd: repo, env, stdio: ["ignore", "pipe", "pipe"] });
    enMarcha = hijo;
    let salida = "";
    for (const tubo of [hijo.stdout, hijo.stderr]) {
      const escribe = (texto) => {
        const limpio = oculta ? texto.replaceAll(oculta, "***") : texto;
        process.stdout.write(limpio);
        salida += limpio;
      };
      let resto = "";
      tubo.setEncoding("utf8");
      tubo.on("data", (trozo) => {
        if (!oculta) return escribe(trozo);
        // Por líneas enteras: la clave podría venir partida entre dos trozos.
        const lineas = (resto + trozo).split("\n");
        resto = lineas.pop();
        if (lineas.length) escribe(`${lineas.join("\n")}\n`);
      });
      tubo.on("end", () => resto && escribe(resto));
    }
    hijo.once("error", falla);
    hijo.once("close", (codigo) => {
      enMarcha = null;
      sigue({ codigo: codigo ?? 1, salida });
    });
  });
}

/** La orden con un límite de tiempo: al cumplirse, la corta con todos sus hijos y sale con 124. */
const conLimite = (minutos, orden) => ["timeout", "--kill-after=30", String(Math.max(1, Math.round(minutos * 60))), ...orden];

/** Una orden de git, npm o node que tiene que salir bien. */
async function exige(orden, { minutos = 10, env } = {}) {
  log(`> ${orden.join(" ")}`);
  const { codigo } = await ejecuta(conLimite(minutos, orden), { env });
  if (codigo !== 0) throw new Error(`«${orden.join(" ")}» ha fallado (código ${codigo}).`);
}

/** Lo que responde una consulta de git, o null si falla. */
function consulta(...argumentos) {
  const { status, stdout } = spawnSync("git", argumentos, { cwd: repo, env: entorno, encoding: "utf8" });
  return status === 0 ? stdout.trim() : null;
}

/** Una orden de git rápida y sin nada que contar, que tiene que salir bien. */
function git(...argumentos) {
  const { status, stderr } = spawnSync("git", argumentos, { cwd: repo, env: entorno, encoding: "utf8" });
  if (status !== 0) throw new Error(`«git ${argumentos.join(" ")}» ha fallado: ${stderr.trim()}`);
}

/** La orden metida en la cola de los trabajos pesados. El límite cuenta desde que le toca. */
function enTurno(minutos, orden) {
  const limitada = conLimite(minutos, orden);
  // Quien ya está dentro de un turno no pide otro.
  if (process.env.TURNO) return limitada;
  const puesta = process.env.DATOS_TURNO;
  if (puesta !== undefined) return [...puesta.split(" ").filter(Boolean), ...limitada];
  const hay = (process.env.PATH ?? "").split(delimiter).some((ruta) => existsSync(join(ruta, "turno")));
  return hay ? ["turno", "--corto", ...limitada] : limitada;
}

const espera = (intento) => new Promise((sigue) => setTimeout(sigue, Number(process.env.DATOS_ESPERA ?? 30) * 1000 * intento));

/** Trae main, con reintentos: al encender el servidor, la red puede tardar en estar lista. */
async function traeMain() {
  for (let intento = 1; ; intento++) {
    const { codigo } = await ejecuta(conLimite(10, ["git", "fetch", "--quiet", "origin", "main"]));
    if (codigo === 0) return;
    if (intento === INTENTOS) throw new Error(`No se ha podido traer main de origin en ${INTENTOS} intentos.`);
    await espera(intento);
  }
}

/** Deja el clon en `commit`, sin cambios ni ficheros sueltos (node_modules está ignorado y se queda). */
function ponEn(commit) {
  if (existsSync(join(repo, ".git", "CHERRY_PICK_HEAD"))) git("cherry-pick", "--abort");
  git("checkout", "--quiet", "--force", "-B", "main", commit);
  git("clean", "-fdq");
}

const leeDato = (nombre) => JSON.parse(readFileSync(join(repo, "public/data", `${nombre}.json`), "utf8"));

// El estado va dentro de .git: ni se sube ni lo borra la limpieza del clon.
const ficheroEstado = () => join(repo, ".git", "datos-estado.json");
const leeEstado = () => (existsSync(ficheroEstado()) ? JSON.parse(readFileSync(ficheroEstado(), "utf8")) : {});
let estado = {};
function guardaEstado() {
  if (!subir) return;
  writeFileSync(`${ficheroEstado()}.tmp`, `${JSON.stringify(estado, null, 1)}\n`);
  renameSync(`${ficheroEstado()}.tmp`, ficheroEstado());
}

const unidad = (nombre) => `${process.env.DATOS_UNIDAD}@${nombre}.service`;
const systemctl = (...argumentos) => spawnSync("systemctl", ["--user", ...argumentos], { env: entorno, stdio: "ignore" });

const ordenAviso = (process.env.DATOS_AVISO ?? "").split(" ").filter(Boolean);
/** Los datos cuya clave no acepta la fuente y toca decirlo, al final de la tanda (avisaClaves). */
const clavesRechazadas = [];

let fallidos = 0;

function apuntaBien({ tarea, turno, avisos, opcionales }, publicado = null) {
  const previo = estado[tarea.nombre];
  const nuevo = anotaBien(previo, { turno, ahora: ahora(), avisos, publicado });
  if (Object.keys(opcionales).length) nuevo.opcionales = anotaOpcionales(previo?.opcionales, opcionales, nuevo.bien);
  estado[tarea.nombre] = nuevo;
  guardaEstado();
  if (subir && previo?.seguidos && process.env.DATOS_UNIDAD) systemctl("reset-failed", unidad(tarea.nombre));
}

/**
 * Apunta el fallo de un dato y, si toca avisar (tocaAvisar), lanza su unidad, que queda en fallo. Si es
 * por su clave, en vez de eso se manda un mensaje que lo dice: nunca los dos.
 */
function apuntaFallo({ tarea, turno }, motivo, { ya = false } = {}) {
  fallidos++;
  error(`${tarea.nombre}: ${motivo}. Se queda lo publicado.`);
  estado[tarea.nombre] = anotaFallo(estado[tarea.nombre], { turno, ahora: ahora(), motivo });
  guardaEstado();
  if (!subir) return;
  const nuevo = estado[tarea.nombre];
  if (!tocaAvisar(nuevo, { tolera: tarea.tolera, ya })) return;
  const avisado = { cuando: nuevo.fallo.cuando, desde: nuevo.desde, motivo };
  const texto = ordenAviso.length ? mensajeClave(tarea, motivo) : null;
  if (texto) return void clavesRechazadas.push({ nombre: tarea.nombre, texto, avisado });
  if (!process.env.DATOS_UNIDAD) return;
  systemctl("start", "--no-block", unidad(tarea.nombre));
  nuevo.avisado = avisado;
  guardaEstado();
}

/** Manda un mensaje con la orden de DATOS_AVISO. Dice si ha salido: que no salga no para nada. */
async function manda(nombre, texto) {
  const { codigo } = await ejecuta(conLimite(4, [...ordenAviso, texto])).catch(() => ({ codigo: 1 }));
  if (codigo !== 0) aviso(`No ha salido el mensaje sobre ${nombre}: se intentará en otra tanda.`);
  return codigo === 0;
}

/** Si el mensaje no sale, el fallo no se da por avisado: se repite cuando vuelva a fallar. */
async function avisaClaves() {
  for (const { nombre, texto, avisado } of clavesRechazadas) {
    if (!(await manda(nombre, texto))) continue;
    estado[nombre].avisado = avisado;
    guardaEstado();
  }
}

/**
 * Manda lo opcional que ha fallado (mensajeOpcionales). Va al final de la tanda, cuando ya se sabe
 * si el dato principal ha salido. Si el mensaje no sale, se queda pendiente para la tanda siguiente.
 */
async function avisaOpcionales() {
  if (!subir || !ordenAviso.length) return;
  for (const { nombre } of TAREAS) {
    const cuando = ahora();
    const texto = mensajeOpcionales(nombre, estado[nombre], cuando);
    if (!texto) continue;
    if (!(await manda(nombre, texto))) continue;
    const { pendientes } = estado[nombre].opcionales;
    estado[nombre].opcionales = { avisado: { dia: cuando.slice(0, 10), partes: Object.keys(pendientes) }, pendientes: {} };
    guardaEstado();
  }
}

/**
 * Dice, una vez por parón, qué datos llevan parados más de lo normal. Es solo un aviso: si no se puede
 * saber o el mensaje no sale, la tanda sigue igual y se mira en la siguiente.
 */
async function avisaParados() {
  if (!subir) return;
  try {
    const parados = lista(leeDato, ahora().slice(0, 10)).temas.flatMap((t) => t.datos).filter((d) => d.parada);
    const dichos = (estado._parados ?? []).filter((id) => parados.some((d) => d.id === id));
    const texto = mensajeParados(parados, dichos);
    if (texto) aviso(texto);
    const sale = !texto || !ordenAviso.length || (await manda("los datos parados", texto));
    estado._parados = sale ? parados.map((d) => d.id) : dichos;
    guardaEstado();
  } catch (fallo) {
    aviso(`No se ha podido mirar si hay datos parados: ${fallo.message}`);
  }
}

/** npm ci solo cuando cambia package-lock.json: un día normal no instala nada. */
async function instalaDependencias() {
  const huella = createHash("sha256").update(readFileSync(join(repo, "package-lock.json"))).digest("hex");
  const marca = join(repo, "node_modules", ".datos-package-lock");
  if (existsSync(marca) && readFileSync(marca, "utf8").trim() === huella) return;
  // El token llega solo a esta orden: ni al log, ni a sus argumentos, ni al resto de los pasos.
  const fichero = process.env.DATOS_TOKEN_FILE;
  const token = process.env.NODE_AUTH_TOKEN || (fichero && leerVariable(readFileSync(fichero, "utf8"), "NODE_AUTH_TOKEN"));
  if (!token) throw new Error("Falta NODE_AUTH_TOKEN para instalar: ponlo en el entorno o en DATOS_TOKEN_FILE.");
  await exige(["npm", "ci", "--no-audit", "--no-fund"], { minutos: 60, env: { ...entorno, NODE_AUTH_TOKEN: token } });
  writeFileSync(marca, `${huella}\n`);
}

/** El entorno de una tarea: el de todas y, si pide una clave, la suya. */
function entornoDe({ clave }) {
  if (!clave) return entorno;
  const fichero = process.env.DATOS_CLAVES_FILE;
  if (!fichero || !existsSync(fichero)) throw new Error(`falta la clave ${clave}: no está el fichero de DATOS_CLAVES_FILE`);
  if (statSync(fichero).mode & 0o077) throw new Error("el fichero de DATOS_CLAVES_FILE lo pueden leer otras cuentas: necesita permisos 600");
  const valor = leerVariable(readFileSync(fichero, "utf8"), clave);
  if (!valor) throw new Error(`falta la clave ${clave} en el fichero de DATOS_CLAVES_FILE`);
  return { ...entorno, [clave]: valor };
}

/** Rehace las miniaturas con los datos nuevos. Devuelve por qué han fallado, o null. */
async function miniaturas() {
  // Diez minutos desde que le toca: aquí solo la build ya pasa de uno.
  const orden = ["sh", "-c", "npm run build && npm run miniaturas"];
  log(`> ${orden.at(-1)}`);
  const { codigo, salida } = await ejecuta(enTurno(10, orden));
  return falloDe(salida, codigo);
}

/** Descarga un dato. Devuelve su commit si trae algo nuevo, o null; lanza un error si falla. */
async function recoge(pedido) {
  const { tarea } = pedido;
  const env = entornoDe(tarea);
  const fin = Date.now() + tarea.minutos * 60_000;
  for (const { script, opcional, minutos = tarea.minutos, sigueSi } of tarea.pasos) {
    log(`> node scripts/${script}`);
    const quedan = (fin - Date.now()) / 60_000;
    const { codigo, salida } = await ejecuta(conLimite(Math.min(minutos, quedan), [process.execPath, `scripts/${script}`]), { env, oculta: tarea.clave && env[tarea.clave] });
    pedido.avisos.push(...avisosDe(salida));
    const fallo = falloDe(salida, codigo);
    if (fallo && !opcional) throw new Error(fallo);
    if (opcional) pedido.opcionales[opcional] = fallo;
    if (fallo) {
      aviso(`${script} ha fallado: ${fallo}. Se sigue sin él.`);
      pedido.avisos.push(`${script}: ${fallo}`);
    }
    if (sigueSi && !sigueSi.test(salida)) break;
  }
  if (tarea.miniaturas && consulta("status", "--porcelain", "--", ...tarea.miniaturas)) {
    const fallo = await miniaturas();
    pedido.opcionales["las miniaturas"] = fallo;
    if (fallo) {
      // Que no se suba una imagen de una tanda a medias.
      git("checkout", "--quiet", "--", "public/og");
      aviso(`Las miniaturas han fallado: ${fallo}. Se quedan las de antes.`);
      pedido.avisos.push(`miniaturas: ${fallo}`);
    }
  }
  git("add", "--", ...tarea.ficheros);
  if (consulta("diff", "--cached", "--name-only") === "") return null;
  git("commit", "--quiet", "-m", tarea.mensaje(leeDato, ahora().slice(0, 10)));
  return consulta("rev-parse", "HEAD");
}

/** Pone el clon en main con los commits de esos datos encima. No chocan: cada uno toca lo suyo. */
function monta(pedidos) {
  ponEn("origin/main");
  for (const pedido of pedidos) {
    git("cherry-pick", pedido.commit);
    pedido.subido = consulta("rev-parse", "--short", "HEAD");
  }
}

/** Trae main y quita los datos que otro ya ha cambiado allí: se vuelven a mirar en la próxima tanda. */
async function integra(pedidos) {
  await traeMain();
  const quedan = pedidos.filter(({ tarea, commit }) => {
    const base = consulta("merge-base", commit, "origin/main");
    if (!base) throw new Error("El clon y origin/main no tienen historia en común.");
    if (consulta("diff", "--name-only", base, "origin/main", "--", ...tarea.ficheros) === "") return true;
    log(`Main trae otros datos de ${tarea.nombre}: dejo los míos para la próxima tanda.`);
    return false;
  });
  monta(quedan);
  await instalaDependencias();
  return quedan;
}

const sinTiempo = (salida) => `A las pruebas del hook les ha faltado tiempo (${falloDelHook(salida)}): la máquina va muy cargada`;

/** De los datos que se iban a subir, los que hacen fallar el hook. */
async function apartaMalos(pedidos, salidaDelPush) {
  let vueltas = 0;
  const motivos = new Map();
  const comprueba = async (lista) => {
    if (++vueltas > MAX_COMPROBACIONES) throw new Error("El hook falla y no se encuentra por qué dato. No se ha publicado nada.");
    log(`Paso las comprobaciones del hook con ${lista.map((p) => p.tarea.nombre).join(", ") || "main sin datos nuevos"}.`);
    await esperaCalma({ log });
    monta(lista);
    // El mismo hook, sin subir nada: por la entrada recibe qué se subiría.
    const orden = ["sh", "-c", 'echo "refs/heads/main 1 refs/heads/main 0" | .githooks/pre-push'];
    const { codigo, salida } = await ejecuta(enTurno(MINUTOS_HOOK, orden));
    // Tardar mucho no es culpa de ningún dato.
    if (codigo === 124 || codigo === 137) throw new Error(`Las comprobaciones del hook han pasado de ${MINUTOS_HOOK} minutos.`);
    if (codigo !== 0 && soloPorTiempo(salida)) throw new Error(`${sinTiempo(salida)}. No se ha publicado nada.`);
    if (codigo !== 0) for (const p of lista) motivos.set(p, falloDelHook(salida));
    return codigo === 0;
  };
  if (!(await comprueba([]))) {
    throw new Error(`Main no pasa el hook ni sin datos nuevos (${falloDelHook(salidaDelPush)}). No se ha publicado nada.`);
  }
  const malos = await culpables(pedidos, comprueba, { yaFalla: true });
  for (const pedido of malos) {
    // El commit apartado se guarda, para poder mirarlo.
    const ref = `refs/apartados/${pedido.tarea.nombre}`;
    git("update-ref", ref, pedido.commit);
    apuntaFallo(pedido, `sus datos nuevos no pasan el hook (${motivos.get(pedido)}); están en ${ref} del clon`, { ya: true });
  }
  return pedidos.filter((p) => !malos.includes(p));
}

/** Un solo push con todos los commits. El hook pre-push pasa tipos, tests y build. */
async function sube(pedidos) {
  let quedan = pedidos;
  for (let intento = 1; ; ) {
    await esperaCalma({ log });
    quedan = await integra(quedan);
    if (!quedan.length) return;
    // Sin el hook no se sube.
    git("config", "core.hooksPath", ".githooks");
    // Tras la espera, main puede haberse movido: se mira antes de gastar unos minutos en el hook.
    const orden = 'ahora=$(git ls-remote origin refs/heads/main | cut -f1); [ "$ahora" = "$1" ] || exit 3; exec git push origin HEAD:main';
    log(`> git push origin HEAD:main (${quedan.map((p) => p.tarea.nombre).join(", ")})`);
    const { codigo, salida } = await ejecuta(enTurno(MINUTOS_HOOK, ["sh", "-c", orden, "sh", consulta("rev-parse", "origin/main")]));
    if (codigo === 0) {
      for (const pedido of quedan) {
        log(`Publicado: ${consulta("log", "-1", "--format=%h %s", pedido.subido)}`);
        apuntaBien(pedido, { commit: pedido.subido });
      }
      return;
    }
    const delHook = ![MOVIDO, 124, 137].includes(codigo) && !salida.includes(HOOK_BIEN);
    const lento = delHook && soloPorTiempo(salida);
    if (lento) aviso(`${sinTiempo(salida)}.`);
    if (delHook && !lento) {
      const buenos = await apartaMalos(quedan, salida);
      // Con el malo fuera no es un reintento de lo mismo.
      if (buenos.length < quedan.length) {
        quedan = buenos;
        continue;
      }
    }
    if (intento === INTENTOS) {
      throw new Error(`El push ha fallado ${INTENTOS} veces. ${lento ? `${sinTiempo(salida)}. ` : ""}No se ha publicado nada.`);
    }
    log(`El push no ha salido (intento ${intento} de ${INTENTOS}): traigo main y lo vuelvo a intentar.`);
    await espera(intento++);
  }
}

/** Las tareas de --solo, o null si no se ha puesto. */
function elegidas() {
  return opciones.solo?.split(",").map((nombre) => {
    const tarea = TAREAS.find((t) => t.nombre === nombre.trim());
    if (!tarea) throw new Error(`No hay ningún dato que se llame «${nombre}». Son: ${TAREAS.map((t) => t.nombre).join(", ")}.`);
    if (tarea.enGitHub && subir) throw new Error(`${tarea.nombre} lo publica GitHub: aquí solo se puede probar con --sin-subir.`);
    return tarea;
  });
}

/** Qué datos se miran en esta tanda, cada uno con el turno que cumple. */
function pedidosDe(solo) {
  const cuando = ahora();
  const todos = (solo ?? TAREAS).map((tarea) => ({ tarea, turno: turnoPendiente(tarea, estado, cuando), avisos: [], opcionales: {} }));
  return solo ? todos : todos.filter((p) => p.turno);
}

async function tanda(solo) {
  await traeMain();
  ponEn("origin/main");
  // Las que nunca han corrido aquí quedan apuntadas ya: si se pierde su primer turno, se nota.
  for (const { nombre, enGitHub } of TAREAS) if (!enGitHub) estado[nombre] ??= { turno: sinEstrenar(ahora()) };
  guardaEstado();
  const pedidos = pedidosDe(solo);
  if (!pedidos.length) return log("Ahora no toca ningún dato.");
  log(`Tocan: ${pedidos.map((p) => p.tarea.nombre).join(", ")}.`);
  await instalaDependencias();

  const nuevos = [];
  for (const pedido of pedidos) {
    log(`— ${pedido.tarea.nombre}`);
    try {
      pedido.commit = await recoge(pedido);
      // Lo nuevo se apunta al publicarlo: si el push no sale, le sigue tocando.
      if (pedido.commit) nuevos.push(pedido);
      else apuntaBien(pedido);
    } catch (fallo) {
      apuntaFallo(pedido, fallo.message);
    }
    // Fuera lo que haya dejado a medias, y lo que no es suyo.
    ponEn("HEAD");
  }
  if (!nuevos.length) return log("Nada nuevo que subir.");
  if (subir) return sube(nuevos);
  log(`Paro antes de subir (--sin-subir). En el clon quedan los commits de: ${nuevos.map((p) => p.tarea.nombre).join(", ")}.`);
}

async function main() {
  // El script descarta los cambios locales: solo corre en el clon que ha marcado el instalador,
  // nunca en un checkout de trabajo.
  const raiz = consulta("rev-parse", "--show-toplevel");
  if (!raiz || consulta("config", "--local", "--get", "opendata.datos") !== "clon") {
    throw new Error(`${repo} no es el clon de la tarea (falta opendata.datos=clon en su configuración de git).`);
  }
  repo = raiz;

  if (opciones.estado) {
    log(resumen(leeEstado(), ahora()));
    return 0;
  }
  if (opciones.fallo) {
    const { seguidos, desde, fallo } = leeEstado()[opciones.fallo] ?? {};
    if (!seguidos) return log(`${opciones.fallo} va bien.`) ?? 0;
    error(`${opciones.fallo}: ${fallo.motivo}. Van ${seguidos} seguidos, desde el ${desde}. La web sigue con lo publicado.`);
    log("El detalle: journalctl --user -u opendata-datos. Repetirlo ya: actualizar-datos.mjs --solo " + opciones.fallo);
    return 1;
  }

  const solo = elegidas();

  // Nunca dos a la vez: se vuelve a lanzar con un cerrojo del sistema, que se suelta solo aunque
  // el proceso muera de golpe.
  if (process.env.DATOS_CERROJO !== repo) {
    const { status, error: fallo } = spawnSync(
      "flock",
      ["-n", "-E", String(OCUPADO), join(repo, ".git", "datos.lock"), process.execPath, ...process.argv.slice(1)],
      { env: { ...process.env, DATOS_CERROJO: repo }, stdio: "inherit" },
    );
    if (fallo) throw fallo;
    if (status === OCUPADO) log("Ya hay otra tanda en marcha. Esta no hace nada: lo que toque se hará en la siguiente.");
    return status ?? 1;
  }

  if (!solo && esDeNoche(ahora())) {
    log("De 1:00 a 8:00 no se actualiza nada. Lo pendiente sale en la tanda de las 9:20.");
    return 0;
  }

  const inicio = Date.now();
  log(`Inicio en ${repo}`);
  estado = leeEstado();
  let roto = null;
  try {
    await tanda(solo);
  } catch (fallo) {
    roto = fallo;
  }
  estado._tanda = { cuando: ahora(), fallo: roto?.message ?? null };
  guardaEstado();
  await avisaClaves();
  await avisaOpcionales();
  // Con la tanda rota, en el clon puede haber datos sin publicar.
  if (roto) throw roto;
  await avisaParados();
  log(`Hecho en ${Math.round((Date.now() - inicio) / 1000)} s${fallidos ? `, con fallos en ${fallidos} de los datos` : ""}.`);
  return fallidos && !process.env.DATOS_UNIDAD ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (fallo) {
  error(fallo.message);
  process.exitCode = 1;
}
