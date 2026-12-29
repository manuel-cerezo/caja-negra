// El recorrido entero de una tanda de datos desde el servidor, contra un repositorio local de
// mentira: ni red ni GitHub. Las descargas, npm, turno, systemctl y el hook pre-push son guiones de
// aquí; la tabla de tareas es la de verdad.
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lista } from "../lista.mjs";
import { TAREAS } from "./datos-servidor.mjs";

const SCRIPT = join(import.meta.dirname, "actualizar-datos.mjs");
const TOKEN = "token-de-mentira";
const CLAVE = "clave-de-mentira";
// Un lunes 28: tocan estos nueve, y ni los embalses ni nada semanal.
const LUNES = "2026-12-28T11:20";
const DEL_LUNES = ["indicadores", "ceuta-melilla", "cipaj", "trafico", "paro-registrado", "afiliados", "temperatura", "banda-ancha", "cambios", "caja"];
const MARTES = "2026-12-29T13:40";
const fichero = (nombre) => `public/data/${nombre}.json`;

/** El fichero principal de cada script: actualizar-lluvia.mjs escribe lluvia.json. */
const DE_CADA_SCRIPT = { captaciones: "captaciones-tenerife" };
const SCRIPTS = TAREAS.flatMap((t) => t.pasos.map((p) => p.script));

/**
 * Lo que haría cualquier script de datos, según FALSO, un JSON { nombre: qué hace }:
 * nada (sin cambios), «nuevo», «malo» (datos que el hook rechaza), «falla» (a medias), «conserva» o
 * «advierte» (avisa de algo que no es un fallo) o «clave» (la fuente no la acepta).
 */
const DESCARGA = `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const nombre = process.argv[1].match(/(?:actualizar|mirar)-(.+)\\.mjs$/)[1];
const claves = ["NODE_AUTH_TOKEN", "AEMET_API_KEY", "CI"].filter((v) => process.env[v]).map((v) => " " + v + "=" + process.env[v]);
appendFileSync(process.env.CUADERNO, "script " + process.argv[1].split("/").at(-1) + claves.join("") + "\\n");
const que = JSON.parse(process.env.FALSO ?? "{}")[nombre];
const fichero = "public/data/" + (${JSON.stringify(DE_CADA_SCRIPT)}[nombre] ?? nombre) + ".json";
if (process.argv[1].includes("mirar")) {
  console.log(que ? "Hay informe nuevo: x.pdf" : "No hay informe nuevo.");
  process.exit(0);
}
if (que === "clave") throw new Error("AEMET valores/x?api_key=" + process.env.AEMET_API_KEY + ": 401 API key invalido");
if (que === "conserva") console.warn("::warning::HTTP 404 en https://x/y. Se conserva el fichero anterior.");
else if (que === "advierte") console.warn("::warning::faltan dos estaciones");
else if (que) {
  const datos = JSON.parse(readFileSync(fichero, "utf8"));
  writeFileSync(fichero, JSON.stringify({ ...datos, n: datos.n + 1, estado: que }) + "\\n");
  writeFileSync("package.json", "tocado\\n");
  writeFileSync("public/data/suelto.tmp", "tocado\\n");
  if (que === "falla") throw new Error("HTTP 504 de " + nombre);
} else console.log("Sin cambios.");
`;

/** Otra máquina sube algo a main: el fichero de un dato o, sin nombre, un cambio cualquiera. */
const OTRA = `#!/bin/sh
unset $(git rev-parse --local-env-vars)
set -e
cd "$OTRA" && git pull -q origin main
if [ -n "$1" ]; then echo '{"de":"otra"}' > "public/data/$1.json"; else date +%s%N >> LEEME; fi
git add -A && git commit -q -m "otra: \${1:-nada}" && git push -q origin HEAD:main
`;
const NPM = `#!/bin/sh
echo "npm $* token=$NODE_AUTH_TOKEN" >> "$CUADERNO"
case "$*" in
  ci*) mkdir -p node_modules ;;
  "run miniaturas") echo nueva > public/og/mapa.png; if [ -n "$FALSO_SIN_CHROME" ]; then echo "Error: no está Chrome" >&2; exit 1; fi ;;
esac
`;
// Mientras «espera», otra máquina puede publicar: es lo que pasa en una cola.
const TURNO = `#!/bin/sh
echo "turno $1" >> "$CUADERNO"; shift
if [ -n "$FALSO_EN_COLA" ] && [ ! -f "$CUADERNO.cola" ]; then touch "$CUADERNO.cola"; otra "\${FALSO_EN_COLA#-}"; fi
exec "$@"
`;
const SYSTEMCTL = `#!/bin/sh
echo "systemctl $*" >> "$CUADERNO"
`;
// El que manda los mensajes. Nunca el de verdad: va delante en el PATH y solo escribe en el cuaderno.
const AVISO = `#!/bin/sh
echo "aviso $# $(echo "$1" | tr '\\n' '|')" >> "$CUADERNO"
[ -z "$FALSO_SIN_AVISO" ]
`;
// Falla si hay datos malos, si main está roto o, con FALSO_HOOK_FALLA, las primeras N veces. Con
// FALSO_HOOK_SERIE se dice qué hace cada vez: «bien», «falla» o «lento» (una prueba sin tiempo).
const HOOK = `#!/bin/sh
cat >/dev/null
echo "hook $(grep -lE 'nuevo|malo' public/data/*.json | xargs -rn1 basename -s .json | tr '\\n' ' ')token=$NODE_AUTH_TOKEN ci=$CI" >> "$CUADERNO"
if [ -n "$FALSO_CHOCA" ] && [ ! -f "$CUADERNO.choque" ]; then touch "$CUADERNO.choque"; otra; fi
if [ "$(grep -c ^hook "$CUADERNO")" -le "\${FALSO_HOOK_FALLA:-0}" ] || [ -n "$FALSO_MAIN_ROTO" ]; then echo " FAIL  lento.test.ts > tarda"; exit 1; fi
case $(echo "$FALSO_HOOK_SERIE" | cut -d' ' -f"$(grep -c ^hook "$CUADERNO")" -s) in
  falla) echo " FAIL  x.test.ts > cuadra"; echo "AssertionError: 1"; exit 1 ;;
  lento) echo " FAIL  padron.test.mjs > acepta"; echo "Error: Test timed out in 5000ms."; exit 1 ;;
esac
malo=$(grep -l malo public/data/*.json) && { echo " FAIL  src/lib/x.test.ts > $malo cuadra"; exit 1; }
echo "pre-push: todo en orden en 0 s."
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

// En la build de Cloudflare no: el push que la lanza ya las ha pasado en el hook, y sus minutos se
// reparten entre muchos proyectos.
describe.skipIf(!enLinux || process.env.CF_PAGES)("actualizar-datos (servidor)", { timeout: 90_000 }, () => {
  let base;
  let env;
  let numero = 0;
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();

  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), "datos-"));
    const bin = join(base, "bin");
    mkdirSync(bin);
    for (const [nombre, texto] of Object.entries({ npm: NPM, turno: TURNO, otra: OTRA, systemctl: SYSTEMCTL, "aviso-telegram": AVISO })) {
      writeFileSync(join(bin, nombre), texto);
      chmodSync(join(bin, nombre), 0o755);
    }
    writeFileSync(join(base, "gitconfig"), "[user]\nname = Prueba\nemail = prueba@example.com\n[init]\ndefaultBranch = main\n");
    writeFileSync(join(base, "token.env"), `export NODE_AUTH_TOKEN=${TOKEN}\n`);
    writeFileSync(join(base, "claves.env"), `AEMET_API_KEY=${CLAVE}\n`, { mode: 0o600 });
    // Sin nada heredado de quien lanza los tests: ni su token, ni su turno, ni variables de git.
    env = {
      PATH: [bin, process.env.PATH].join(delimiter),
      HOME: base,
      GIT_CONFIG_GLOBAL: join(base, "gitconfig"),
      GIT_CONFIG_NOSYSTEM: "1",
      DATOS_TOKEN_FILE: join(base, "token.env"),
      DATOS_CLAVES_FILE: join(base, "claves.env"),
      DATOS_UNIDAD: "opendata-dato",
      DATOS_ESPERA: "0",
      CALMA_MINUTOS: "0",
      DATOS_AHORA: LUNES,
    };

    const semilla = join(base, "semilla");
    for (const carpeta of ["public/data/padron", "public/data/caja", "public/data/cambios", "public/og", "scripts", ".githooks"]) mkdirSync(join(semilla, carpeta), { recursive: true });
    const escribe = (nombre, texto) => writeFileSync(join(semilla, nombre), texto);
    const dato = { n: 0, date: "2026-12-22", until: "2026-12-16", updated: "2026-12-27T16:22", months: ["2026-11"], noches: [{ noche: "2026-12-28" }] };
    for (const f of TAREAS.flatMap((t) => t.ficheros)) if (/\.(json|csv)$/.test(f)) escribe(f, `${JSON.stringify(dato)}\n`);
    escribe("public/data/padron/28.json", "{}\n");
    escribe("public/data/caja/comida.json", "{}\n");
    escribe("public/data/cambios/2026-12-27.json", "{}\n");
    escribe("public/og/mapa.png", "vieja\n");
    for (const script of SCRIPTS) escribe(`scripts/${script}`, DESCARGA);
    escribe("package.json", "{}\n");
    escribe("package-lock.json", "{}\n");
    escribe("LEEME", "hola\n");
    escribe(".gitignore", "node_modules\n");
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
    git(clon, "config", "opendata.datos", "clon");
    writeFileSync(cuaderno, "");
    const lanza = ({ falso = {}, ...extra } = {}, ...args) => {
      const hijo = spawn(process.execPath, [SCRIPT, "--clon", clon, ...args], {
        env: { ...env, CUADERNO: cuaderno, OTRA: join(raiz, "otra"), FALSO: JSON.stringify(falso), ...extra },
      });
      let salida = "";
      hijo.stdout.on("data", (trozo) => (salida += trozo));
      hijo.stderr.on("data", (trozo) => (salida += trozo));
      return new Promise((sigue) => hijo.on("close", (codigo) => sigue({ codigo, salida })));
    };
    const pasos = (que = "") => readFileSync(cuaderno, "utf8").trim().split("\n").filter((l) => l && l.startsWith(que));
    return {
      clon,
      lanza,
      pasos,
      borraPasos: () => writeFileSync(cuaderno, ""),
      estado: () => JSON.parse(readFileSync(join(clon, ".git/datos-estado.json"), "utf8")),
      commits: () => git(origin, "log", "--reverse", "--format=%s", "main").split("\n").slice(1),
      cambiados: (commit) => git(origin, "diff", "--name-only", `${commit}~1`, commit).split("\n"),
      publicado: (nombre) => JSON.parse(git(origin, "show", `main:${fichero(nombre)}`)),
    };
  }

  it.concurrent("mira los que tocan, con un commit por dato y un solo push, y no los repite", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ falso: { trafico: "nuevo", indicadores: "nuevo" }, CI: "true" });
    expect(salida).toContain("Publicado:");
    expect(codigo).toBe(0);
    expect(m.commits()).toEqual([
      "data: indicadores del INE del 2026-12-28",
      "data(trafico): muertos en carretera hasta el 2026-12-16 (OD-61)",
    ]);
    // Solo sus ficheros, aunque el script haya tocado otros.
    expect(m.cambiados("main")).toEqual([fichero("trafico")]);
    expect(m.cambiados("main~1")).toEqual([fichero("indicadores")]);
    expect(git(m.clon, "status", "--porcelain")).toBe("");
    // El token llega a npm ci y a nada más, y el hook corre una vez aunque CI esté puesta.
    expect(m.pasos()).toEqual([
      `npm ci --no-audit --no-fund token=${TOKEN}`,
      ...DEL_LUNES.map((nombre) => `script actualizar-${nombre}.mjs${nombre === "temperatura" ? ` AEMET_API_KEY=${CLAVE}` : ""}`),
      "turno --corto",
      "hook indicadores trafico token= ci=",
    ]);
    expect(salida).not.toContain(TOKEN);
    expect(m.estado().trafico).toMatchObject({ turno: LUNES, bien: LUNES, seguidos: 0, publicado: { cuando: LUNES } });
    expect(git(m.clon, "log", "-1", "--format=%s", m.estado().trafico.publicado.commit)).toContain("trafico");

    m.borraPasos();
    expect((await m.lanza({ DATOS_AHORA: "2026-12-28T13:39" })).salida).toContain("Ahora no toca ningún dato");
    expect(m.pasos()).toEqual([]);
    // A las 13:40 solo vuelven a tocar los indicadores.
    await m.lanza({ DATOS_AHORA: "2026-12-28T13:40" });
    expect(m.pasos()).toEqual(["script actualizar-indicadores.mjs"]);
  });

  it.concurrent("sin nada nuevo no pide turno ni sube, y de noche no hace nada", async () => {
    const m = mundo();
    expect((await m.lanza({ DATOS_AHORA: "2026-12-28T03:00" })).codigo).toBe(0);
    expect(m.pasos()).toEqual([]);
    const { codigo, salida } = await m.lanza();
    expect(codigo).toBe(0);
    expect(salida).toContain("Nada nuevo que subir");
    expect([...m.pasos("turno"), ...m.pasos("hook"), ...m.pasos("systemctl")]).toEqual([]);
    expect(m.commits()).toEqual([]);
  });

  it.concurrent("el que falla no para a los demás, y solo él avisa", async () => {
    const m = mundo();
    const falso = { trafico: "falla", afiliados: "conserva", "banda-ancha": "nuevo" };
    const { codigo, salida } = await m.lanza({ falso });
    expect(codigo).toBe(0);
    expect(salida).toContain("ERROR: trafico: HTTP 504 de trafico. Se queda lo publicado.");
    expect(m.commits()).toEqual(["data(banda-ancha): líneas hasta 2026-11 (OD-66)"]);
    expect(m.publicado("trafico").n).toBe(0);
    // Afiliados acaba bien sin poder leer la fuente: es un fallo, pero avisa a partir del tercero.
    expect(m.estado().afiliados).toMatchObject({ seguidos: 1, fallo: { cuando: LUNES, motivo: "HTTP 404 en https://x/y" } });
    expect(m.estado().afiliados.bien).toBeUndefined();
    const inicia = (nombre) => `systemctl --user start --no-block opendata-dato@${nombre}.service`;
    expect(m.pasos("systemctl")).toEqual([inicia("trafico")]);

    // El martes sigue igual: del de ayer ya se avisó. El miércoles, tercero, se avisa de afiliados.
    await m.lanza({ falso, DATOS_AHORA: "2026-12-29T11:20" });
    expect(m.pasos("systemctl")).toHaveLength(1);
    await m.lanza({ falso, DATOS_AHORA: "2026-12-30T11:20" });
    expect(m.pasos("systemctl").slice(1)).toEqual([inicia("afiliados")]);

    const dice = await m.lanza({}, "--fallo", "trafico");
    expect(dice.codigo).toBe(1);
    expect(dice.salida).toContain("trafico: HTTP 504 de trafico. Van 3 seguidos, desde el 2026-12-28T11:20");
    const general = await m.lanza({ DATOS_AHORA: "2026-12-30T12:00" }, "--estado");
    expect(general.codigo).toBe(0);
    expect(general.salida).toMatch(/FALLA +trafico\n/);

    // Al arreglarse, su unidad deja de estar en fallo.
    await m.lanza({ DATOS_AHORA: "2026-12-31T11:20" });
    expect(m.pasos("systemctl").slice(2).sort()).toEqual(["afiliados", "trafico"].map((n) => `systemctl --user reset-failed opendata-dato@${n}.service`));
    expect((await m.lanza({}, "--fallo", "trafico")).codigo).toBe(0);
  });

  it.concurrent("un dato que tumba el hook se aparta, se dice cuál es y salen los demás", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ falso: { indicadores: "nuevo", cipaj: "nuevo", trafico: "malo", "banda-ancha": "nuevo" } });
    expect(codigo).toBe(0);
    expect(m.commits().map((c) => c.slice(0, 16))).toEqual(["data: indicadore", "data: anuncios d", "data(banda-ancha"]);
    expect(m.publicado("trafico").n).toBe(0);
    expect(salida).toContain("ERROR: trafico: sus datos nuevos no pasan el hook (src/lib/x.test.ts > public/data/trafico.json cuadra)");
    expect(m.pasos("systemctl")).toEqual(["systemctl --user start --no-block opendata-dato@trafico.service"]);
    // El push, main solo, y las mitades; y el push bueno.
    expect(m.pasos("hook").length).toBeLessThanOrEqual(7);
    expect(m.estado().trafico).toMatchObject({ turno: LUNES, seguidos: 1 });
    // Queda guardado para mirarlo.
    expect(git(m.clon, "show", `refs/apartados/trafico:${fichero("trafico")}`)).toContain("malo");
  });

  it.concurrent("si solo hay un dato y es malo, no sube nada; la tanda no falla", async () => {
    const m = mundo();
    const { codigo } = await m.lanza({ falso: { trafico: "malo" } });
    expect(codigo).toBe(0);
    expect(m.commits()).toEqual([]);
    // El push, main solo y él solo otra vez, por si fue casualidad.
    expect(m.pasos("hook")).toHaveLength(3);
  });

  it.concurrent("si el hook falla por casualidad no culpa a nadie y lo sube", async () => {
    const m = mundo();
    const { codigo } = await m.lanza({ falso: { trafico: "nuevo", cipaj: "nuevo" }, FALSO_HOOK_FALLA: "1" });
    expect(codigo).toBe(0);
    expect(m.commits()).toHaveLength(2);
    expect(m.pasos("systemctl")).toEqual([]);
  });

  it.concurrent("si a las pruebas les falta tiempo, lo reintenta sin culpar al dato", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ falso: { trafico: "nuevo" }, FALSO_HOOK_SERIE: "lento lento bien" }, "--solo", "trafico");
    expect(codigo).toBe(0);
    expect(salida).toContain("AVISO: A las pruebas del hook les ha faltado tiempo (padron.test.mjs > acepta)");
    expect(m.commits()).toHaveLength(1);
    expect(m.pasos("hook")).toHaveLength(3);
    expect(m.pasos("systemctl")).toEqual([]);
  });

  it.concurrent.each([
    ["siempre", "lento lento lento", "El push ha fallado 3 veces. A las pruebas del hook les ha faltado tiempo"],
    ["con el dato, después de que main pase", "falla bien lento", "A las pruebas del hook les ha faltado tiempo"],
  ])("si les falta tiempo %s, falla la tanda y el dato sigue pendiente", async (_caso, serie, motivo) => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ falso: { trafico: "nuevo" }, FALSO_HOOK_SERIE: serie }, "--solo", "trafico");
    // Con 1, systemd manda el aviso de la tanda entera.
    expect(codigo).toBe(1);
    expect(salida).toContain(`ERROR: ${motivo}`);
    expect(m.commits()).toEqual([]);
    expect(m.pasos("hook")).toHaveLength(3);
    expect(m.estado().trafico.seguidos).toBeUndefined();
    expect(git(m.clon, "for-each-ref", "refs/apartados")).toBe("");
    expect(m.pasos("systemctl")).toEqual([]);
    // En la tanda siguiente le sigue tocando, y sale.
    await m.lanza({ falso: { trafico: "nuevo" }, DATOS_AHORA: "2026-12-28T13:40" });
    expect(m.commits()).toHaveLength(1);
  });

  it.concurrent("si main ya no pasa el hook, falla la tanda, sin culpar a nadie, y se repite entera", async () => {
    const m = mundo();
    const falso = { trafico: "nuevo", cipaj: "falla" };
    const { codigo, salida } = await m.lanza({ falso, FALSO_MAIN_ROTO: "1" });
    expect(codigo).toBe(1);
    expect(salida).toContain("ERROR: Main no pasa el hook ni sin datos nuevos (lento.test.ts > tarda)");
    expect(m.commits()).toEqual([]);
    expect(m.pasos("hook")).toHaveLength(2);
    expect(m.estado().trafico.seguidos).toBeUndefined();
    expect(m.estado()._tanda.fallo).toContain("Main no pasa el hook");
    m.borraPasos();
    // En la siguiente le sigue tocando al que no se pudo subir, y solo a él.
    expect((await m.lanza({ falso, DATOS_AHORA: "2026-12-28T12:00" })).codigo).toBe(0);
    expect(m.pasos("script")).toEqual(["script actualizar-trafico.mjs"]);
    expect(m.commits()).toHaveLength(1);
  });

  it.concurrent("si main se mueve en la cola o durante el hook, lo integra y lo vuelve a intentar", async () => {
    const [cola, choque] = [mundo(), mundo()];
    const [a, b] = await Promise.all([
      cola.lanza({ falso: { trafico: "nuevo" }, FALSO_EN_COLA: "-" }),
      choque.lanza({ falso: { trafico: "nuevo", cipaj: "nuevo" }, FALSO_CHOCA: "1" }),
    ]);
    expect([a.codigo, b.codigo]).toEqual([0, 0]);
    expect(cola.commits()).toEqual(["otra: nada", "data(trafico): muertos en carretera hasta el 2026-12-16 (OD-61)"]);
    // Se nota antes de gastar el hook.
    expect(cola.pasos("hook")).toHaveLength(1);
    expect(choque.commits()).toHaveLength(3);
    // El hook pasó: el choque no pone a buscar un dato malo.
    expect(choque.pasos("hook")).toHaveLength(2);
  });

  it.concurrent("si otro publica un dato mientras tanto, no lo pisa: suben los demás", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ falso: { trafico: "nuevo", cipaj: "nuevo" }, FALSO_EN_COLA: "trafico" });
    expect(codigo).toBe(0);
    expect(salida).toContain("Main trae otros datos de trafico");
    expect(m.commits()).toEqual(["otra: trafico", "data: anuncios del CIPAJ del 2026-12-28"]);
    expect(m.publicado("trafico").de).toBe("otra");
    // Le sigue tocando.
    expect(m.estado().trafico.turno).toBe("2026-12-27T23:59");
  });

  it.concurrent("un turno perdido sale en la tanda siguiente, aunque sea otro día", async () => {
    const m = mundo();
    await m.lanza({ DATOS_AHORA: "2026-12-28T09:20" });
    m.borraPasos();
    // El servidor estuvo apagado del lunes 28 al jueves 31: banda ancha solo toca los 28.
    await m.lanza({ falso: { "banda-ancha": "nuevo" }, DATOS_AHORA: "2026-12-31T09:20" });
    expect(m.pasos("script")).toContain("script actualizar-banda-ancha.mjs");
    expect(m.pasos("script").filter((p) => p.includes("indicadores"))).toHaveLength(1);
    expect(m.commits()).toEqual(["data(banda-ancha): líneas hasta 2026-11 (OD-66)"]);
  });

  it.concurrent("embalses: lo opcional que falla no lo para, y las miniaturas solo con boletín nuevo", async () => {
    const m = mundo();
    const falso = { embalses: "nuevo", rios: "nuevo", hidraulica: "falla" };
    const { codigo, salida } = await m.lanza({ falso, DATOS_AHORA: MARTES }, "--solo", "embalses");
    expect(codigo).toBe(0);
    expect(m.pasos().slice(1)).toEqual([
      ...TAREAS[0].pasos.map((p) => `script ${p.script}`),
      "turno --corto",
      "npm run build token=",
      "npm run miniaturas token=",
      "turno --corto",
      "hook embalses rios token= ci=",
    ]);
    expect(m.commits()).toEqual(["data: boletín de embalses del 2026-12-22"]);
    expect(m.cambiados("main")).toContain("public/og/mapa.png");
    expect(m.estado().embalses).toMatchObject({ seguidos: 0, avisos: ["actualizar-hidraulica.mjs: HTTP 504 de hidraulica"] });
    expect(salida).toContain("AVISO: actualizar-hidraulica.mjs ha fallado");

    m.borraPasos();
    await m.lanza({ falso: { rios: "nuevo" }, DATOS_AHORA: MARTES }, "--solo", "embalses");
    expect(m.commits()).toHaveLength(2);
    expect(m.pasos("npm")).toEqual([]);

    // Sin navegador, el boletín sale igual, con las miniaturas de antes.
    await m.lanza({ falso: { embalses: "nuevo" }, DATOS_AHORA: MARTES, FALSO_SIN_CHROME: "1" }, "--solo", "embalses");
    expect(m.commits()).toHaveLength(3);
    expect(m.cambiados("main")).toEqual([fichero("embalses")]);
    expect(m.estado().embalses.avisos).toEqual(["miniaturas: no está Chrome"]);
    // Sin DATOS_AVISO, nada de eso manda un mensaje.
    expect(m.pasos("aviso")).toEqual([]);
  });

  it.concurrent("un dato que no falla pero está parado se dice una vez, y no estropea la tanda", async () => {
    const m = mundo();
    // Los datos publicados de verdad, mirados desde muy lejos: todos están parados.
    const otra = join(m.clon, "../otra");
    lista((nombre) => {
      cpSync(join(import.meta.dirname, "../..", fichero(nombre)), join(otra, fichero(nombre)));
      return JSON.parse(readFileSync(join(otra, fichero(nombre)), "utf8"));
    });
    git(otra, "add", "-A");
    git(otra, "commit", "-q", "-m", "datos de verdad");
    git(otra, "push", "-q", "origin", "HEAD:main");
    const tanda = (cuando, extra) => m.lanza({ DATOS_AHORA: cuando, DATOS_AVISO: "aviso-telegram", ...extra }, "--solo", "cipaj");

    expect((await tanda("2100-01-05T09:20", { FALSO_SIN_AVISO: "1" })).codigo).toBe(0);
    expect((await tanda("2100-01-05T11:20")).codigo).toBe(0);
    // El primero no salió: se repite. Lo ya dicho, no.
    expect(m.pasos("aviso")).toHaveLength(2);
    expect(m.pasos("aviso")[1]).toMatch(/^aviso 1 ⚠️ OpenData: no falla nada.*\|- Inflación, comparada con la UE: último dato, /);
    await tanda("2100-01-06T09:20");
    expect(m.pasos("aviso")).toHaveLength(2);
    expect(m.estado()._parados).toContain("inflacion-ue");
  });

  // Los demás casos, en datos-servidor.test.mjs: aquí cada tanda de embalses son muchos procesos.
  describe("aviso de lo opcional que falla", () => {
    /** Una tanda con el mensajero puesto. */
    const tanda = (m, que, falso, cuando, extra = {}) =>
      m.lanza({ falso, DATOS_AHORA: cuando, DATOS_AVISO: "aviso-telegram", ...extra }, "--solo", que);

    it.concurrent("un mensaje con todo, si no sale se repite, y no más de uno al día", async () => {
      const m = mundo();
      const sinSalir = { FALSO_SIN_CHROME: "1", FALSO_SIN_AVISO: "1" };
      const { codigo, salida } = await tanda(m, "embalses", { embalses: "nuevo", hidraulica: "conserva" }, MARTES, sinSalir);
      // Que no salga el mensaje no estropea la tanda, y se intenta después del push.
      expect(codigo).toBe(0);
      expect(m.commits()).toHaveLength(1);
      expect(m.pasos().at(-2)).toMatch(/^hook embalses/);
      expect(salida).toContain("No ha salido el mensaje sobre embalses");
      const mensaje =
        `aviso 1 ⚠️ OpenData, embalses: el dato principal está bien y lo nuevo ya está publicado (${m.estado().embalses.publicado.commit}), pero ha fallado:|` +
        "- la hidráulica (29/12 13:40): HTTP 404 en https://x/y|- las miniaturas (29/12 13:40): no está Chrome|De eso se queda lo anterior.|";
      expect(m.pasos("aviso")).toEqual([mensaje]);

      m.borraPasos();
      expect((await tanda(m, "cipaj", {}, "2026-12-29T15:20", { DATOS_AVISO: "no-existe" })).codigo).toBe(0);
      await tanda(m, "cipaj", {}, "2026-12-29T17:20");
      expect(m.pasos("aviso")).toEqual([mensaje]);
      await tanda(m, "embalses", { hidraulica: "conserva" }, "2026-12-29T19:20");
      expect(m.pasos("aviso")).toHaveLength(1);
      await tanda(m, "embalses", { hidraulica: "conserva" }, "2026-12-30T09:20");
      expect(m.pasos("aviso")).toHaveLength(2);
      expect(m.pasos("aviso")[1]).toContain("no había nada nuevo que subir, pero ha fallado:|- la hidráulica (30/12 09:20)");
    });

    it.concurrent("si el dato principal no pasa el hook, solo sale su aviso de siempre", async () => {
      const m = mundo();
      await tanda(m, "embalses", { embalses: "malo", hidraulica: "conserva" }, MARTES);
      expect(m.estado().embalses.fallo.motivo).toContain("no pasan el hook");
      expect(m.pasos("aviso")).toEqual([]);
      expect(m.pasos("systemctl")).toHaveLength(1);
    });

    it.concurrent("si el push no sale, no se manda", async () => {
      const m = mundo();
      const { codigo } = await tanda(m, "embalses", { embalses: "nuevo", hidraulica: "conserva" }, MARTES, { FALSO_HOOK_FALLA: "99" });
      expect(codigo).toBe(1);
      expect(m.commits()).toEqual([]);
      expect(m.pasos("aviso")).toEqual([]);
    });

    it.concurrent("un aviso de un script que no es un fallo no manda nada", async () => {
      const m = mundo();
      await tanda(m, "embalses", { rios: "advierte" }, MARTES);
      expect(m.estado().embalses.avisos).toEqual(["faltan dos estaciones"]);
      expect(m.pasos("aviso")).toEqual([]);
    });
  });

  it.concurrent("escasez: sin informe nuevo no descarga nada más", async () => {
    const m = mundo();
    await m.lanza({}, "--solo", "escasez");
    expect(m.pasos("script")).toEqual(["script mirar-escasez.mjs"]);
    m.borraPasos();
    await m.lanza({ falso: { escasez: "nuevo" } }, "--solo", "escasez");
    expect(m.pasos("script")).toEqual(["script mirar-escasez.mjs", "script actualizar-escasez.mjs"]);
    expect(m.commits()).toEqual(["data: escasez de agua a 2026-12-22"]);
  });

  it.concurrent("si la fuente no acepta la clave, un solo mensaje que lo dice, y la clave no se ve", async () => {
    const m = mundo();
    const pasada = (cuando, extra = {}) =>
      m.lanza({ falso: { temperatura: "clave" }, DATOS_AHORA: cuando, DATOS_AVISO: "aviso-telegram", ...extra }, "--solo", "temperatura");
    const { codigo, salida } = await pasada("2026-12-28T11:20");
    expect(codigo).toBe(0);
    expect(salida).toContain("ERROR: temperatura: AEMET valores/x?api_key=***: 401 API key invalido");
    expect(salida).not.toContain(CLAVE);
    expect(JSON.stringify(m.estado())).not.toContain(CLAVE);
    // Los mismos frenos que cualquier fallo: a la segunda, y no en cada tanda.
    expect(m.pasos("aviso")).toEqual([]);
    await pasada("2026-12-28T19:20", { FALSO_SIN_AVISO: "1" });
    await pasada("2026-12-29T11:20");
    await pasada("2026-12-29T19:20");
    await pasada("2026-12-31T11:20");
    const mensaje =
      "aviso 1 ⚠️ OpenData: AEMET no acepta la clave de la temperatura: puede haber caducado (28/03/2027). La web sigue con lo publicado. Cómo cambiarla está en el README.|";
    // El primero no salió: no cuenta como avisado.
    expect(m.pasos("aviso")).toEqual([mensaje, mensaje]);
    expect(m.pasos("systemctl")).toEqual([]);

    // Sin con qué mandar mensajes, el aviso de siempre.
    const otro = mundo();
    for (const cuando of ["2026-12-28T11:20", "2026-12-28T19:20"]) {
      await otro.lanza({ falso: { temperatura: "clave" }, DATOS_AHORA: cuando }, "--solo", "temperatura");
    }
    expect(otro.pasos("systemctl")).toEqual(["systemctl --user start --no-block opendata-dato@temperatura.service"]);
  });

  it.concurrent("la clave de un dato solo le llega a él, y su fichero tiene que estar cerrado", async () => {
    const m = mundo();
    const { codigo, salida } = await m.lanza({ falso: { temperatura: "nuevo" }, AEMET_API_KEY: "otra" }, "--solo", "trafico,temperatura", "--sin-subir");
    expect(codigo).toBe(0);
    expect(m.pasos("script")).toEqual(["script actualizar-trafico.mjs", `script actualizar-temperatura.mjs AEMET_API_KEY=${CLAVE}`]);
    expect(salida).not.toContain(CLAVE);
    // Con --sin-subir ni sube ni apunta nada, y deja el commit en el clon.
    expect(m.commits()).toEqual([]);
    expect(existsSync(join(m.clon, ".git/datos-estado.json"))).toBe(false);
    expect(git(m.clon, "log", "-1", "--format=%s")).toContain("temperatura");

    const abierto = join(m.clon, ".git/claves.env");
    writeFileSync(abierto, `AEMET_API_KEY=${CLAVE}\n`);
    // Con chmod: en el servicio la máscara es 0077 y el fichero nacería ya cerrado.
    chmodSync(abierto, 0o644);
    const legible = await m.lanza({ DATOS_CLAVES_FILE: abierto }, "--solo", "temperatura", "--sin-subir");
    expect(legible.salida).toContain("necesita permisos 600");
  });

  it.concurrent("se niega a correr en un repositorio sin la marca, y no le toca nada", async () => {
    const m = mundo();
    git(m.clon, "config", "--unset", "opendata.datos");
    writeFileSync(join(m.clon, "LEEME"), "trabajo sin guardar\n");
    const { codigo, salida } = await m.lanza();
    expect(codigo).toBe(1);
    expect(salida).toContain("no es el clon de la tarea");
    expect(readFileSync(join(m.clon, "LEEME"), "utf8")).toBe("trabajo sin guardar\n");
  });

  it.concurrent("no hay dos a la vez: la segunda sale con 75 sin hacer nada", async () => {
    const m = mundo();
    const cerrojo = spawn("flock", [join(m.clon, ".git/datos.lock"), "sh", "-c", "echo ya; exec cat"], { env });
    await new Promise((sigue) => cerrojo.stdout.once("data", sigue));
    const { codigo, salida } = await m.lanza();
    expect(codigo).toBe(75);
    expect(salida).toContain("Ya hay otra tanda en marcha");
    expect(m.pasos()).toEqual([]);
    const fin = new Promise((sigue) => cerrojo.once("close", sigue));
    cerrojo.stdin.end();
    await fin;
    expect((await m.lanza()).codigo).toBe(0);
  });
});
