// El recorrido entero de la actualización desde el servidor, contra un repositorio local de
// mentira: ni red ni GitHub. La descarga, npm, turno y el hook pre-push son guiones de aquí.
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { madridDate, shiftDate } from "../carburantes.mjs";
import { FICHEROS } from "./carburantes-servidor.mjs";

const SCRIPT = join(import.meta.dirname, "actualizar-carburantes.mjs");
const TOKEN = "token-de-mentira";
const HOY = madridDate();
const dia = (n) => shiftDate(HOY, n);

/** Lo que haría npm run carburantes: rellena el histórico y, si FALSO_DIA es de hoy, los precios. */
const DESCARGA = `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const [fotos, baratas, historico] = ${JSON.stringify(FICHEROS)};
const { dates } = JSON.parse(readFileSync(historico, "utf8"));
appendFileSync(process.env.CUADERNO, "descarga " + process.argv.slice(2).join(" ") + "\\n");
const nuevos = process.env.FALSO_DIAS ? process.env.FALSO_DIAS.split(",") : [];
writeFileSync(historico, JSON.stringify({ dates: [...new Set([...dates, ...nuevos])].sort() }) + "\\n");
if (!process.env.FALSO_SIN_HOY) {
  writeFileSync(fotos, JSON.stringify({ date: nuevos.at(-1), de: "servidor" }) + "\\n");
  writeFileSync(baratas, JSON.stringify({ date: nuevos.at(-1), de: "servidor" }) + "\\n");
}
writeFileSync("package.json", "tocado por la descarga\\n");
`;

/** Otra máquina sube algo a main: los precios de ese día o, sin día, un cambio cualquiera. */
const OTRA = `#!/bin/sh
unset $(git rev-parse --local-env-vars)
set -e
cd "$OTRA" && git pull -q origin main
if [ -n "$1" ]; then
  echo "{\\"date\\":\\"$1\\",\\"de\\":\\"otra\\"}" | tee ${FICHEROS[0]} > ${FICHEROS[1]}
  echo "{\\"dates\\":[\\"${dia(-3)}\\",\\"$1\\"]}" > ${FICHEROS[2]}
else
  date +%s%N >> LEEME
fi
git add -A && git commit -q -m "otra: \${1:-nada}" && git push -q origin HEAD:main
`;

const NPM = `#!/bin/sh
echo "npm $* token=$NODE_AUTH_TOKEN" >> "$CUADERNO"
mkdir -p node_modules
`;
// Mientras «espera», otra máquina puede publicar: es lo que pasa con una cola de horas.
const TURNO = `#!/bin/sh
echo "turno" >> "$CUADERNO"
if [ -n "$FALSO_EN_COLA" ]; then otra "\${FALSO_EN_COLA#-}"; fi
exec "$@"
`;
const HOOK = `#!/bin/sh
echo "hook token=$NODE_AUTH_TOKEN ci=$CI" >> "$CUADERNO"
if [ -n "$FALSO_HOOK_FALLA" ]; then exit 1; fi
if [ -n "$FALSO_CHOCA" ] && [ ! -f "$CUADERNO.choque" ]; then touch "$CUADERNO.choque"; otra; fi
exit 0
`;

const tiene = (orden) => {
  try {
    execFileSync(orden, ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

// Es un script para Linux: en Windows y en macOS no hay flock ni timeout.
const enLinux = process.platform === "linux" && ["git", "flock", "timeout"].every(tiene);

describe.skipIf(!enLinux)("actualizar-carburantes (servidor)", { timeout: 60_000 }, () => {
  let base;
  let env;
  let numero = 0;
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();

  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), "carburantes-"));
    const bin = join(base, "bin");
    mkdirSync(bin);
    for (const [nombre, texto] of Object.entries({ npm: NPM, turno: TURNO, otra: OTRA })) {
      writeFileSync(join(bin, nombre), texto);
      chmodSync(join(bin, nombre), 0o755);
    }
    writeFileSync(join(base, "gitconfig"), "[user]\nname = Prueba\nemail = prueba@example.com\n[init]\ndefaultBranch = main\n");
    writeFileSync(join(base, "token.env"), `export NODE_AUTH_TOKEN=${TOKEN}\n`);
    // Sin nada heredado de quien lanza los tests: ni su token, ni su turno, ni variables de git.
    env = {
      PATH: [bin, process.env.PATH].join(delimiter),
      HOME: base,
      GIT_CONFIG_GLOBAL: join(base, "gitconfig"),
      GIT_CONFIG_NOSYSTEM: "1",
      CARBURANTES_TOKEN_FILE: join(base, "token.env"),
      CARBURANTES_ESPERA: "0",
      CALMA_MINUTOS: "0",
    };

    // Un main con los precios de hace tres días.
    const semilla = join(base, "semilla");
    for (const carpeta of ["public/data", "scripts", ".githooks"]) mkdirSync(join(semilla, carpeta), { recursive: true });
    const escribe = (fichero, texto) => writeFileSync(join(semilla, fichero), texto);
    escribe(FICHEROS[0], `{"date":"${dia(-3)}"}\n`);
    escribe(FICHEROS[1], `{"date":"${dia(-3)}"}\n`);
    escribe(FICHEROS[2], `{"dates":["${dia(-3)}"]}\n`);
    escribe("package.json", "{}\n");
    escribe("package-lock.json", "{}\n");
    escribe("LEEME", "hola\n");
    escribe(".gitignore", "node_modules\n");
    escribe("scripts/actualizar-carburantes.mjs", DESCARGA);
    escribe(".githooks/pre-push", HOOK);
    chmodSync(join(semilla, ".githooks/pre-push"), 0o755);
    git(semilla, "init", "-q");
    git(semilla, "add", "-A");
    git(semilla, "commit", "-q", "-m", "inicio");
    git(base, "clone", "-q", "--bare", "semilla", "semilla.git");
  });

  afterAll(() => rmSync(base, { recursive: true, force: true }));

  /** Un origin, el clon de la tarea y el de otra máquina, nuevos para cada prueba. */
  function mundo() {
    const raiz = join(base, `m${++numero}`);
    mkdirSync(raiz);
    const origin = join(raiz, "origin.git");
    const clon = join(raiz, "clon");
    const cuaderno = join(raiz, "cuaderno");
    cpSync(join(base, "semilla.git"), origin, { recursive: true });
    git(raiz, "clone", "-q", "origin.git", "clon");
    git(raiz, "clone", "-q", "origin.git", "otra");
    git(clon, "config", "opendata.carburantes", "clon");
    writeFileSync(cuaderno, "");
    const lanza = (extra = {}, ...args) => {
      const hijo = spawn(process.execPath, [SCRIPT, "--clon", clon, ...args], {
        env: { ...env, CUADERNO: cuaderno, OTRA: join(raiz, "otra"), FALSO_DIAS: [dia(-2), dia(-1), HOY].join(","), ...extra },
      });
      let salida = "";
      hijo.stdout.on("data", (trozo) => (salida += trozo));
      hijo.stderr.on("data", (trozo) => (salida += trozo));
      return new Promise((sigue) => hijo.on("close", (codigo) => sigue({ codigo, salida })));
    };
    return {
      clon,
      lanza,
      pasos: () => readFileSync(cuaderno, "utf8").trim().split("\n").filter(Boolean),
      commits: () => git(origin, "log", "--format=%s", "main").split("\n"),
      publicado: (fichero) => JSON.parse(git(origin, "show", `main:${fichero}`)),
      cambiados: () => git(origin, "diff", "--name-only", "main~1", "main").split("\n"),
    };
  }

  it.concurrent("rellena los días que faltan y sube un commit con solo los tres JSON", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ CI: "true" });
    expect(salida).toContain("Publicado:");
    expect(codigo).toBe(0);
    expect(m.commits()).toEqual([`data(carburantes): precios del ${HOY} (OD-53)`, "inicio"]);
    expect(m.cambiados().sort()).toEqual([...FICHEROS].sort());
    expect(m.publicado(FICHEROS[2]).dates).toEqual([dia(-3), dia(-2), dia(-1), HOY]);
    // El token llega a npm ci y a nada más, y el hook corre aunque CI esté puesta.
    expect(m.pasos()).toEqual([
      `npm ci --no-audit --no-fund token=${TOKEN}`,
      `descarga --desde ${dia(-3)}`,
      "turno",
      "hook token= ci=",
    ]);
    expect(salida).not.toContain(TOKEN);

    // La segunda pasada del día no hace nada.
    const segunda = await m.lanza();
    expect(segunda.codigo).toBe(0);
    expect(segunda.salida).toContain("Ya están los precios de hoy");
    expect(m.pasos()).toHaveLength(4);

    // Forzada, vuelve a descargar, pero ni instala otra vez ni sube lo que no ha cambiado.
    const forzada = await m.lanza({}, "--forzar");
    expect(forzada.codigo).toBe(0);
    expect(forzada.salida).toContain("Nada que subir");
    expect(m.pasos().slice(4)).toEqual([`descarga --desde ${dia(-3)}`]);
  });

  it.concurrent("con --sin-subir para con el commit hecho, sin pedir turno", async () => {
    const m = mundo();
    const { codigo } = await m.lanza({}, "--sin-subir");
    expect(codigo).toBe(0);
    expect(m.commits()).toEqual(["inicio"]);
    expect(git(m.clon, "log", "-1", "--format=%s")).toContain(`precios del ${HOY}`);
    expect(m.pasos()).not.toContain("turno");
  });

  it.concurrent("se niega a correr en un repositorio sin la marca, y no le toca nada", async () => {
    const m = mundo();
    git(m.clon, "config", "--unset", "opendata.carburantes");
    writeFileSync(join(m.clon, "LEEME"), "trabajo sin guardar\n");
    const { codigo, salida } = await m.lanza();
    expect(codigo).toBe(1);
    expect(salida).toContain("no es el clon de la tarea");
    expect(readFileSync(join(m.clon, "LEEME"), "utf8")).toBe("trabajo sin guardar\n");
    expect(m.pasos()).toEqual([]);
  });

  it.concurrent("sin los precios de hoy sube lo rellenado, avisa de los huecos y falla", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ FALSO_SIN_HOY: "1", FALSO_DIAS: dia(-1) });
    expect(codigo).toBe(1);
    expect(salida).toContain(`AVISO: huecos de la última semana en el histórico: ${dia(-2)}.`);
    expect(salida).toMatch(/ERROR: No están los precios de hoy/);
    expect(m.commits()[0]).toBe(`data(carburantes): histórico hasta el ${dia(-1)} (OD-53)`);
    expect(m.cambiados()).toEqual([FICHEROS[2]]);
  });

  it.concurrent("sin precios de hoy ni nada que rellenar, falla sin subir", async () => {
    const m = mundo();
    const { codigo } = await m.lanza({ FALSO_SIN_HOY: "1", FALSO_DIAS: "" });
    expect(codigo).toBe(1);
    expect(m.commits()).toEqual(["inicio"]);
    expect(m.pasos()).not.toContain("turno");
  });

  it.concurrent("si main se mueve en la cola, lo integra antes de subir y acierta a la primera", async () => {
    const m = mundo();
    const { codigo } = await m.lanza({ FALSO_EN_COLA: "-" });
    expect(codigo).toBe(0);
    expect(m.commits()).toEqual([`data(carburantes): precios del ${HOY} (OD-53)`, "otra: nada", "inicio"]);
    expect(m.pasos().filter((p) => p.startsWith("hook"))).toHaveLength(1);
  });

  it.concurrent("si el push choca con otro, trae main y lo vuelve a intentar", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ FALSO_CHOCA: "1" });
    expect(codigo).toBe(0);
    expect(salida).toContain("intento 1 de 3");
    expect(m.commits()).toEqual([`data(carburantes): precios del ${HOY} (OD-53)`, "otra: nada", "inicio"]);
    // Los dos intentos van en el mismo turno.
    expect(m.pasos().filter((p) => p === "turno")).toHaveLength(1);
  });

  it.concurrent("si otra máquina publica los de hoy mientras espera, acaba bien sin subir nada", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ FALSO_EN_COLA: HOY });
    expect(codigo).toBe(0);
    expect(salida).toContain("Ya están los precios de hoy");
    expect(m.commits()).toEqual([`otra: ${HOY}`, "inicio"]);
    expect(m.publicado(FICHEROS[0]).de).toBe("otra");
    expect(git(m.clon, "rev-parse", "HEAD")).toBe(git(m.clon, "rev-parse", "origin/main"));
  });

  it.concurrent("si otra máquina publica solo hasta ayer, empieza desde ahí y sube los de hoy", async () => {
    const m = mundo();
    const { codigo } = await m.lanza({ FALSO_EN_COLA: dia(-1) });
    expect(codigo).toBe(0);
    expect(m.commits()).toEqual([`data(carburantes): precios del ${HOY} (OD-53)`, `otra: ${dia(-1)}`, "inicio"]);
    expect(m.publicado(FICHEROS[0]).de).toBe("servidor");
    expect(m.publicado(FICHEROS[2]).dates).toEqual([dia(-3), dia(-2), dia(-1), HOY]);
  });

  it.concurrent("si el push falla tres veces, lo deja, y la siguiente vez empieza limpio", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ FALSO_HOOK_FALLA: "1" });
    expect(codigo).toBe(1);
    expect(salida).toContain("El push ha fallado 3 veces");
    expect(m.pasos().filter((p) => p.startsWith("hook"))).toHaveLength(3);
    expect(m.commits()).toEqual(["inicio"]);
    expect((await m.lanza()).codigo).toBe(0);
    expect(m.commits()).toHaveLength(2);
  });

  it.concurrent("no hay dos a la vez: la segunda sale con 75 sin hacer nada", async () => {
    const m = mundo();
    const cerrojo = spawn("flock", [join(m.clon, ".git/carburantes.lock"), "sh", "-c", "echo ya; exec cat"], { env });
    await new Promise((sigue) => cerrojo.stdout.once("data", sigue));
    const { codigo, salida } = await m.lanza();
    expect(codigo).toBe(75);
    expect(salida).toContain("Ya hay otra actualización en marcha");
    expect(m.pasos()).toEqual([]);
    // Al soltarlo, la siguiente entra.
    const fin = new Promise((sigue) => cerrojo.once("close", sigue));
    cerrojo.stdin.end();
    await fin;
    expect((await m.lanza({}, "--sin-subir")).codigo).toBe(0);
  });

  it.concurrent("dentro de un turno no pide otro, y se puede ir sin turno", async () => {
    const [a, b] = [mundo(), mundo()];
    const resultados = await Promise.all([a.lanza({ TURNO: "compartido" }), b.lanza({ CARBURANTES_TURNO: "" })]);
    expect(resultados.map((r) => r.codigo)).toEqual([0, 0]);
    expect([...a.pasos(), ...b.pasos()]).not.toContain("turno");
  });

  it.concurrent("sin token no instala: falla y lo dice", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ CARBURANTES_TOKEN_FILE: "" });
    expect(codigo).toBe(1);
    expect(salida).toContain("Falta NODE_AUTH_TOKEN");
    expect(existsSync(join(m.clon, "node_modules"))).toBe(false);
  });
});
