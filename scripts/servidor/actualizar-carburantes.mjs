#!/usr/bin/env node
// Actualiza los precios de los carburantes desde un servidor Linux y los sube a main (OD-97).
// Hace lo mismo que scripts/woody/actualizar-carburantes.ps1. Lo lanza un temporizador de
// usuario de systemd (instalar-carburantes.sh); ver «Carburantes» en el README.
//
// Pasos:
//   1. Pone el clon igual que origin/main, sin cambios locales: es solo de esta tarea.
//   2. Si ya están los precios de hoy, no hace nada.
//   3. npm ci, solo si ha cambiado package-lock.json.
//   4. Descarga los precios y rellena los días que falten del histórico. Si el Ministerio no da
//      los de hoy, se sube solo lo rellenado y la ejecución acaba en fallo.
//   5. Commit solo de los tres JSON y push normal a main, con el hook pre-push. Hasta 3 intentos,
//      y antes de cada uno se integra lo nuevo de main. Nunca --force ni --no-verify.
//
// Uso: node scripts/servidor/actualizar-carburantes.mjs [--clon RUTA] [--forzar] [--sin-subir]
//   --clon RUTA   el clon de la tarea; si no, el repositorio de este script
//   --forzar      descarga aunque ya estén los precios de hoy
//   --sin-subir   para justo antes de subir, con el commit hecho en el clon
// Entorno (todo opcional):
//   CARBURANTES_TOKEN_FILE  fichero con la línea NODE_AUTH_TOKEN=…; se lee solo para `npm ci`
//   CARBURANTES_TURNO       orden que da turno a los trabajos pesados. Por defecto `turno`, si
//                           existe; vacía, ninguna
//   CARBURANTES_ESPERA      segundos de espera tras el primer fallo de red o de push (30)
//   CALMA_MINUTOS           minutos que se espera, como mucho, a que baje la carga del servidor (10)
// Sale con 0 si ha ido bien o no había nada que hacer, con 75 si ya hay otra en marcha y con 1 si falla.
//
// Va en Node y no en bash porque el paso 1 puede reescribir este mismo fichero: Node lo carga
// entero, con sus módulos, antes de empezar. Un cambio aquí se aplica en la ejecución siguiente.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { madridDate } from "../carburantes.mjs";
import { POCAS_A_LA_VEZ, esperaCalma } from "./calma.mjs";
import { balance, faltanLosDeHoy, FICHEROS, leerVariable } from "./carburantes-servidor.mjs";

const INTENTOS = 3;
const OCUPADO = 75;
const MINUTO = 60;

const { values: opciones } = parseArgs({
  options: {
    clon: { type: "string", default: fileURLToPath(new URL("../..", import.meta.url)) },
    forzar: { type: "boolean", default: false },
    "sin-subir": { type: "boolean", default: false },
  },
});

// Con systemd, el prefijo <n> da la gravedad: `journalctl -p warning` saca solo avisos y fallos.
const enJournal = Boolean(process.env.JOURNAL_STREAM);
const log = (texto) => console.log(texto);
const aviso = (texto) => console.log(`${enJournal ? "<4>" : ""}AVISO: ${texto}`);
const error = (texto) => console.log(`${enJournal ? "<3>" : ""}ERROR: ${texto}`);

const entorno = { ...process.env, ...POCAS_A_LA_VEZ, GIT_TERMINAL_PROMPT: "0" };
// Con estas dos, el hook pre-push se salta las comprobaciones.
delete entorno.CI;
delete entorno.GITHUB_ACTIONS;
// El token solo se le da a `npm ci` (instalaDependencias).
delete entorno.NODE_AUTH_TOKEN;
// Un GIT_DIR heredado (por ejemplo, de un hook) haría trabajar sobre otro repositorio.
for (const nombre of spawnSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" }).stdout?.split("\n") ?? []) {
  delete entorno[nombre];
}

let repo = opciones.clon;

/** Ejecuta una orden en el clon, con su salida en el log, y devuelve su código de salida. */
function ejecuta(orden, argumentos, { minutos = 10, env = entorno } = {}) {
  log(`> ${orden} ${argumentos.join(" ")}`);
  // --foreground: sin él, un Ctrl+C a mano no llegaría a la orden y el push seguiría solo.
  const { status, error: fallo } = spawnSync(
    "timeout",
    ["--foreground", "--kill-after=30", String(minutos * MINUTO), orden, ...argumentos],
    { cwd: repo, env, stdio: ["ignore", "inherit", "inherit"] },
  );
  if (fallo) throw fallo;
  if (status === 124) log(`«${orden} ${argumentos[0]}» ha pasado de ${minutos} minutos y se ha cortado.`);
  return status ?? 1;
}

function exige(orden, argumentos, ajustes) {
  const codigo = ejecuta(orden, argumentos, ajustes);
  if (codigo !== 0) throw new Error(`«${orden} ${argumentos.join(" ")}» ha fallado (código ${codigo}).`);
}

/** Lo que responde una consulta de git, o null si falla. */
function consulta(...argumentos) {
  const { status, stdout } = spawnSync("git", argumentos, { cwd: repo, env: entorno, encoding: "utf8" });
  return status === 0 ? stdout.trim() : null;
}

const leeJson = (fichero) => JSON.parse(readFileSync(join(repo, fichero), "utf8"));

const espera = (intento) =>
  new Promise((sigue) => setTimeout(sigue, Number(process.env.CARBURANTES_ESPERA ?? 30) * 1000 * intento));

/** Trae main, con reintentos: al encender el servidor, la red puede tardar en estar lista. */
async function traeMain() {
  for (let intento = 1; ejecuta("git", ["fetch", "--quiet", "origin", "main"]) !== 0; intento++) {
    if (intento === INTENTOS) throw new Error(`No se ha podido traer main de origin en ${INTENTOS} intentos.`);
    await espera(intento);
  }
}

/** npm ci solo cuando cambia package-lock.json: un día normal no instala nada. */
function instalaDependencias() {
  const huella = createHash("sha256").update(readFileSync(join(repo, "package-lock.json"))).digest("hex");
  const marca = join(repo, "node_modules", ".carburantes-package-lock");
  if (existsSync(marca) && readFileSync(marca, "utf8").trim() === huella) return;
  // El token llega solo a esta orden: ni al log, ni a sus argumentos, ni al resto de los pasos.
  const fichero = process.env.CARBURANTES_TOKEN_FILE;
  const token = process.env.NODE_AUTH_TOKEN || (fichero && leerVariable(readFileSync(fichero, "utf8"), "NODE_AUTH_TOKEN"));
  if (!token) throw new Error("Falta NODE_AUTH_TOKEN para instalar: ponlo en el entorno o en CARBURANTES_TOKEN_FILE.");
  exige("npm", ["ci", "--no-audit", "--no-fund"], { minutos: 60, env: { ...entorno, NODE_AUTH_TOKEN: token } });
  writeFileSync(marca, `${huella}\n`);
}

/**
 * Deja en el clon, encima de origin/main, un commit con los precios nuevos.
 * `hay` dice si hay commit que subir; `fallo`, por qué la ejecución no acaba bien aunque se suba.
 */
function prepara(forzar) {
  if (existsSync(join(repo, ".git", "rebase-merge"))) ejecuta("git", ["rebase", "--abort"]);
  exige("git", ["checkout", "--quiet", "--force", "-B", "main", "origin/main"]);

  const hoy = madridDate();
  if (!faltanLosDeHoy(leeJson(FICHEROS[0]), hoy) && !forzar) {
    log(`Ya están los precios de hoy (${hoy}). Nada que hacer.`);
    return { hay: false, fallo: null };
  }

  instalaDependencias();
  // Desde el principio del histórico, para que un parón largo no deje huecos. Al Ministerio solo
  // se le piden los días que faltan.
  const { dates } = leeJson(FICHEROS[2]);
  exige(process.execPath, ["scripts/actualizar-carburantes.mjs", "--desde", dates[0]], { minutos: 180 });

  const { fallo, mensaje, huecos, recientes } = balance(leeJson(FICHEROS[0]), leeJson(FICHEROS[2]), hoy);
  if (huecos.length) log(`Faltan en el histórico: ${huecos.join(", ")}. Se reintentan en la próxima ejecución.`);
  if (recientes.length) aviso(`huecos de la última semana en el histórico: ${recientes.join(", ")}.`);

  exige("git", ["add", "--", ...FICHEROS]);
  if (consulta("diff", "--cached", "--name-only") === "") {
    log("Sin cambios en los ficheros. Nada que subir.");
    return { hay: false, fallo };
  }
  exige("git", ["commit", "--quiet", "-m", mensaje]);
  log(`Commit preparado: ${mensaje}`);
  return { hay: true, fallo };
}

/**
 * Pone el commit encima de lo último de main. Si main trae otros precios (los ha publicado otra
 * máquina mientras se esperaba), no se mezclan a trozos: se descarta el commit y se empieza de
 * nuevo desde main, que si ya tiene los de hoy termina ahí, y bien.
 */
async function integra(actual) {
  await traeMain();
  const base = consulta("merge-base", "HEAD", "origin/main");
  if (!base) throw new Error("El clon y origin/main no tienen historia en común.");
  if (consulta("diff", "--name-only", base, "origin/main", "--", ...FICHEROS) !== "") {
    log("Main trae otros precios de los carburantes: descarto los míos y empiezo desde ellos.");
    return prepara(false);
  }
  // Fuera lo que haya tocado el build de un intento anterior (tsconfig.app.tsbuildinfo está en
  // git): sin esto el rebase se niega, y así el hook comprueba justo lo que se sube.
  exige("git", ["reset", "--quiet", "--hard"]);
  // Es el `git pull --rebase` de siempre, con el fetch ya hecho. No puede chocar: el commit solo
  // toca los tres JSON y main no los ha cambiado.
  exige("git", ["rebase", "--quiet", "origin/main"]);
  instalaDependencias();
  return actual;
}

/** La orden que da turno, o null: la de CARBURANTES_TURNO, o `turno` si está en el PATH. */
function ordenDeTurno() {
  // Quien ya está dentro de un turno no pide otro.
  if (process.env.TURNO) return null;
  if (process.env.CARBURANTES_TURNO !== undefined) return process.env.CARBURANTES_TURNO || null;
  return (process.env.PATH ?? "").split(delimiter).some((ruta) => existsSync(join(ruta, "turno"))) ? "turno" : null;
}

/**
 * Espera turno para el trabajo pesado (el hook del push pasa tests y build) y devuelve cómo
 * soltarlo. Lo tiene un proceso aparte que dura lo que dure este: así, tras horas de cola, se
 * puede traer main ya dentro del turno, justo antes de subir.
 */
async function pideTurno() {
  const orden = ordenDeTurno();
  if (!orden) return () => {};
  log(`Espero turno para subir (${orden}).`);
  const guarda = spawn(orden, ["sh", "-c", "echo dentro; exec cat >/dev/null", "opendata-carburantes"], {
    cwd: repo,
    env: entorno,
    stdio: ["pipe", "pipe", "inherit"],
  });
  await new Promise((sigue, falla) => {
    guarda.stdout.once("data", sigue);
    guarda.once("error", falla);
    guarda.once("exit", (codigo) => falla(new Error(`«${orden}» ha terminado sin dar turno (código ${codigo}).`)));
  });
  log("Tengo turno.");
  return () => guarda.stdin.end();
}

async function sube(inicial) {
  let actual = inicial;
  const suelta = await pideTurno();
  try {
    for (let intento = 1; ; intento++) {
      await esperaCalma({ log });
      actual = await integra(actual);
      if (!actual.hay) return actual;
      // El hook pre-push pasa tipos, tests y build. Sin él no se sube.
      exige("git", ["config", "core.hooksPath", ".githooks"]);
      if (ejecuta("git", ["push", "origin", "HEAD:main"], { minutos: 90 }) === 0) {
        log(`Publicado: ${consulta("log", "-1", "--format=%h %s")}`);
        return actual;
      }
      if (intento === INTENTOS) throw new Error(`El push ha fallado ${INTENTOS} veces. No se ha publicado nada.`);
      log(`El push ha fallado (intento ${intento} de ${INTENTOS}): traigo main y lo vuelvo a intentar.`);
      await espera(intento);
    }
  } finally {
    suelta();
  }
}

async function main() {
  // El script descarta los cambios locales: solo corre en el clon que ha marcado el instalador,
  // nunca en un checkout de trabajo.
  const raiz = consulta("rev-parse", "--show-toplevel");
  if (!raiz || consulta("config", "--local", "--get", "opendata.carburantes") !== "clon") {
    throw new Error(`${repo} no es el clon de la tarea (falta opendata.carburantes=clon en su configuración de git).`);
  }
  repo = raiz;

  // Nunca dos a la vez: se vuelve a lanzar con un cerrojo del sistema, que se suelta solo aunque
  // el proceso muera de golpe.
  if (process.env.CARBURANTES_CERROJO !== repo) {
    const { status, error: fallo } = spawnSync(
      "flock",
      ["-n", "-E", String(OCUPADO), join(repo, ".git", "carburantes.lock"), process.execPath, ...process.argv.slice(1)],
      { env: { ...process.env, CARBURANTES_CERROJO: repo }, stdio: "inherit" },
    );
    if (fallo) throw fallo;
    if (status === OCUPADO) log("Ya hay otra actualización en marcha. Esta no hace nada.");
    return status ?? 1;
  }

  const inicio = Date.now();
  log(`Inicio en ${repo}`);
  await traeMain();
  let resultado = prepara(opciones.forzar);
  if (resultado.hay && opciones["sin-subir"]) log("Paro antes de subir (--sin-subir). El commit se queda en el clon.");
  else if (resultado.hay) resultado = await sube(resultado);
  if (resultado.fallo) throw new Error(resultado.fallo);
  log(`Hecho en ${Math.round((Date.now() - inicio) / 1000)} s.`);
  return 0;
}

try {
  process.exitCode = await main();
} catch (fallo) {
  error(fallo.message);
  process.exitCode = 1;
}
