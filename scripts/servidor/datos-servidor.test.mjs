import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  TANDAS,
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
  proximoTurno,
  resumen,
  soloPorTiempo,
  tocaAvisar,
  turnoPendiente,
  ultimoTurno,
} from "./datos-servidor.mjs";

const RAIZ = join(import.meta.dirname, "../..");
const lee = (ruta) => readFileSync(join(RAIZ, ruta), "utf8");
const tarea = (nombre) => TAREAS.find((t) => t.nombre === nombre);

describe("la tabla de tareas", () => {
  it("cada dato lo publica el servidor o GitHub, nunca los dos ni ninguno", () => {
    // Los carburantes tienen su propio servicio.
    const acciones = readdirSync(join(RAIZ, ".github/workflows")).map((f) => f.replace(/\.yml$/, ""));
    const conAccion = TAREAS.filter((t) => !t.soloServidor);
    expect(conAccion.map((t) => t.nombre).sort()).toEqual(acciones.filter((a) => a !== "carburantes").sort());
    for (const { nombre, enGitHub } of conAccion) {
      const accion = lee(`.github/workflows/${nombre}.yml`);
      expect([nombre, /^ {2}schedule:/m.test(accion)]).toEqual([nombre, Boolean(enGitHub)]);
      expect(accion).toMatch(/^ {2}workflow_dispatch:/m);
    }
  });

  it("solo lo que se graba en el servidor se queda sin acción, y entonces no puede ser cosa de GitHub", () => {
    const solas = TAREAS.filter((t) => t.soloServidor);
    expect(solas.map((t) => t.nombre)).toEqual(["caja-negra"]);
    for (const { nombre, enGitHub } of solas) {
      expect(enGitHub).toBeUndefined();
      expect(existsSync(join(RAIZ, `.github/workflows/${nombre}.yml`))).toBe(false);
    }
  });

  it("los scripts existen, y cada fichero es de un solo dato", () => {
    for (const { pasos } of TAREAS) for (const { script } of pasos) expect(existsSync(join(RAIZ, "scripts", script)), script).toBe(true);
    const ficheros = TAREAS.flatMap((t) => t.ficheros);
    expect(new Set(ficheros).size).toBe(ficheros.length);
    for (const fichero of ficheros) expect(existsSync(join(RAIZ, fichero)), fichero).toBe(true);
  });

  it("sube los mismos ficheros que su acción", () => {
    for (const { nombre, ficheros } of TAREAS.filter((t) => !t.soloServidor)) {
      const [, puestos] = /git add (.+)/.exec(lee(`.github/workflows/${nombre}.yml`));
      expect([nombre, puestos.split(" ").sort()]).toEqual([nombre, [...ficheros].sort()]);
    }
  });

  it("los mensajes salen con los datos publicados", () => {
    const publicado = (nombre) => JSON.parse(lee(`public/data/${nombre}.json`));
    for (const t of TAREAS) {
      expect(t.mensaje(publicado, "2026-12-28")).toMatch(/^data(\([\w-]+\))?: [^\n]*\d{4}[^\n]*$/);
      expect(t.mensaje(publicado, "2026-12-28")).not.toMatch(/undefined|null|NaN/);
    }
  });

  it("el temporizador despierta a las horas de las tandas, y ninguna tarea pide otra", () => {
    const horas = [...lee("scripts/servidor/opendata-datos.timer").matchAll(/^OnCalendar=\*-\*-\* (\d\d:\d\d):00 Europe\/Madrid$/gm)];
    expect(horas.map((m) => m[1])).toEqual(TANDAS);
    for (const { cuando } of TAREAS) for (const hora of cuando.horas) expect(TANDAS).toContain(hora);
  });
});

describe("cuándo toca", () => {
  it("la hora es la de España, también en verano", () => {
    expect(horaLocal(new Date("2026-12-28T10:20:00Z"))).toBe("2026-12-28T11:20");
    expect(horaLocal(new Date("2026-07-01T22:30:00Z"))).toBe("2026-07-02T00:30");
  });

  it("de noche no", () => {
    expect(["00:59", "01:00", "07:59", "08:00"].map((h) => esDeNoche(`2026-12-28T${h}`))).toEqual([false, true, true, false]);
  });

  it("busca el turno anterior y el siguiente", () => {
    const semanal = tarea("aceite").cuando; // los viernes
    expect(ultimoTurno(semanal, "2026-12-28T12:00")).toBe("2026-12-25T11:20");
    expect(ultimoTurno(semanal, "2026-12-25T11:19")).toBe("2026-12-18T11:20");
    expect(proximoTurno(semanal, "2026-12-25T11:20")).toBe("2027-01-01T11:20");
    const embalses = tarea("embalses").cuando; // de martes a viernes, seis veces
    expect(proximoTurno(embalses, "2026-12-28T09:20")).toBe("2026-12-29T09:20");
    expect(ultimoTurno(embalses, "2026-12-29T14:00")).toBe("2026-12-29T13:40");
    // El padrón solo se mira en diciembre y enero.
    expect(ultimoTurno(tarea("padron").cuando, "2026-11-15T12:00")).toBe("2026-01-29T11:20");
    expect(proximoTurno(tarea("escasez").cuando, "2026-12-28T16:00")).toBe("2026-12-31T15:20");
  });

  it("un turno perdido sigue pendiente días después, y varios cuentan como uno", () => {
    const mensual = tarea("banda-ancha"); // el 28
    const estado = { "banda-ancha": { turno: "2026-11-28T11:20" }, trafico: { turno: "2026-12-20T11:20" } };
    expect(turnoPendiente(mensual, estado, "2026-12-28T11:19")).toBeNull();
    expect(turnoPendiente(mensual, estado, "2026-12-31T09:20")).toBe("2026-12-28T11:20");
    expect(turnoPendiente(tarea("trafico"), estado, "2026-12-28T09:20")).toBe("2026-12-27T11:20");
    expect(turnoPendiente(tarea("trafico"), { trafico: { turno: "2026-12-27T11:20" } }, "2026-12-28T09:20")).toBeNull();
  });

  it("la primera vez solo cuentan los turnos de hoy, y lo de GitHub no toca nunca", () => {
    expect(turnoPendiente(tarea("banda-ancha"), {}, "2026-12-28T13:40")).toBe("2026-12-28T11:20");
    expect(turnoPendiente(tarea("banda-ancha"), {}, "2026-12-29T09:20")).toBeNull();
    expect(turnoPendiente({ ...tarea("trafico"), enGitHub: "por lo que sea" }, {}, "2026-12-28T13:40")).toBeNull();
  });
});

describe("falloDe", () => {
  it("saca el motivo del error, con su causa", () => {
    expect(falloDe("Sin cambios.\n", 0)).toBeNull();
    expect(
      falloDe("file:///x/actualizar-aceite.mjs:36\n      throw new Error(`x`);\n      ^\n\nError: Comisión Europea: HTTP 504\n    at getPrices (x)\n", 1),
    ).toBe("Comisión Europea: HTTP 504");
    expect(falloDe("TypeError: fetch failed\n    at x {\n  [cause]: Error: connect ETIMEDOUT 1.2.3.4:443\n", 1)).toBe(
      "fetch failed (connect ETIMEDOUT 1.2.3.4:443)",
    );
    expect(falloDe("", 124)).toMatch(/límite de tiempo/);
    expect(falloDe("", 9)).toBe("código de salida 9");
  });

  it("nota que un script ha acabado bien sin poder leer la fuente", () => {
    expect(falloDe("::warning::HTTP 404 en https://x/y.px. Se conserva el fichero anterior.\n", 0)).toBe("HTTP 404 en https://x/y.px");
    expect(falloDe("::warning::Los PDF no son del mismo día: se conservan los datos publicados, hasta el 2026-12-16.\n", 0)).toBe(
      "Los PDF no son del mismo día",
    );
    // Esto es que aún no hay mes nuevo: ha ido bien.
    const normal = "::warning::El ODS aún es de 2026-10; se conserva ese mes, sin adelantar ni completar cifras.\n";
    expect(falloDe(normal, 0)).toBeNull();
    expect(avisosDe(normal + normal)).toEqual(["El ODS aún es de 2026-10; se conserva ese mes, sin adelantar ni completar cifras."]);
  });

  it("los scripts que conservan lo anterior lo dicen así", () => {
    for (const { pasos } of TAREAS) {
      for (const { script } of pasos) {
        const texto = lee(`scripts/${script}`);
        // Los que atrapan cualquier fallo y acaban bien.
        if (!/if \(!previous\) throw error;/.test(texto)) continue;
        const [, frase] = /console\.warn\(`(::warning::\$\{error\.message\}[^`]*)`\)/.exec(texto);
        expect([script, falloDe(frase.replace("${error.message}", "HTTP 500"), 0)]).toEqual([script, "HTTP 500"]);
      }
    }
  });
});

it("falloDelHook dice qué prueba falla o, si no, qué paso", () => {
  expect(falloDelHook(" FAIL  src/lib/x.test.ts > cuadra\nAssertionError\npre-push: `npm run check` ha fallado.")).toBe("src/lib/x.test.ts > cuadra");
  expect(falloDelHook("pre-push: `npm run build` ha fallado. No se sube nada")).toBe("npm run build");
});

it("soloPorTiempo: solo si todas las pruebas que fallan han pasado de su límite", () => {
  const lenta = " FAIL  scripts/padron.test.mjs > findProblem > acepta lo publicado\nError: Test timed out in 5000ms.\nIf this is a long-running test\n\n";
  const dos = " FAIL  a.test.ts > una\n FAIL  a.test.ts > otra\nError: Test timed out in 5000ms.\n\n";
  const mala = " FAIL  src/lib/x.test.ts > cuadra\nAssertionError: expected 1 to be 2\n\n";
  expect(soloPorTiempo(lenta)).toBe(true);
  expect(soloPorTiempo(lenta + dos)).toBe(true);
  expect(soloPorTiempo(lenta + mala)).toBe(false);
  expect(soloPorTiempo(mala + dos)).toBe(false);
  expect(soloPorTiempo("pre-push: `npm run build` ha fallado. No se sube nada")).toBe(false);
});

describe("culpables", () => {
  const conMalos = (...malos) => {
    const pruebas = [];
    return { pruebas, comprueba: async (lista) => pruebas.push(lista.join("")) && !lista.some((x) => malos.includes(x)) };
  };

  it("encuentra uno entre ocho sin probarlos todos de uno en uno", async () => {
    const { pruebas, comprueba } = conMalos("f");
    expect(await culpables([..."abcdefgh"], comprueba, { yaFalla: true })).toEqual(["f"]);
    expect(pruebas).toEqual(["abcd", "abcdefgh", "abcdef", "abcde", "abcdef", "abcdegh"]);
  });

  it("encuentra varios, y lo que queda ha pasado junto", async () => {
    const { pruebas, comprueba } = conMalos("a", "d");
    expect(await culpables([..."abcd"], comprueba, { yaFalla: true })).toEqual(["a", "d"]);
    expect(pruebas).toContain("bc");
  });

  it("no culpa a nadie si el fallo no se repite", async () => {
    const { comprueba } = conMalos();
    expect(await culpables(["a"], comprueba, { yaFalla: true })).toEqual([]);
    expect(await culpables(["a", "b", "c"], comprueba, { yaFalla: true })).toEqual([]);
  });

  it("si dos solo fallan juntos, aparta uno", async () => {
    const comprueba = async (lista) => !(lista.includes("a") && lista.includes("c"));
    expect(await culpables(["a", "b", "c"], comprueba, { yaFalla: true })).toEqual(["c"]);
  });
});

describe("tocaAvisar", () => {
  /** Una serie de pasadas de un dato: `null` si va bien, o el motivo. Devuelve cuándo se avisa. */
  function avisos(pasadas, ajustes) {
    let estado;
    const avisos = [];
    for (const [ahora, motivo] of pasadas) {
      estado = motivo ? anotaFallo(estado, { ahora, motivo }) : anotaBien(estado, { ahora });
      if (!motivo || !tocaAvisar(estado, ajustes)) continue;
      estado.avisado = { cuando: ahora, desde: estado.desde, motivo };
      avisos.push(ahora);
    }
    return avisos;
  }
  const diario = (dias, motivo) => dias.map((d) => [`2026-12-${String(d).padStart(2, "0")}T11:20`, motivo]);

  it("avisa la primera vez y luego una vez por semana", () => {
    const dias = Array.from({ length: 16 }, (_, i) => i + 10);
    expect(avisos(diario(dias, "404"))).toEqual(["2026-12-10T11:20", "2026-12-17T11:20", "2026-12-24T11:20"]);
  });

  it("de los que a veces no responden, a partir del tercero", () => {
    expect(avisos(diario([10, 11, 12, 13], "404"), { tolera: 2 })).toEqual(["2026-12-12T11:20"]);
    expect(avisos(diario([10], "no pasa el hook"), { tolera: 2, ya: true })).toHaveLength(1);
  });

  it("si cambia el motivo avisa otra vez, como mucho una al día", () => {
    const pasadas = [["2026-12-15T09:20", "a"], ["2026-12-15T11:20", "b"], ["2026-12-16T09:20", "b"], ["2026-12-16T11:20", "b"]];
    expect(avisos(pasadas)).toEqual(["2026-12-15T09:20", "2026-12-16T09:20"]);
  });

  it("un fallo nuevo tras arreglarse no se pierde en las 12 horas de silencio: avisa después", () => {
    const pasadas = [["2026-12-15T09:20", "a"], ["2026-12-15T11:20", null], ["2026-12-15T13:40", "a"], ["2026-12-15T19:20", "a"], ["2026-12-16T09:20", "a"]];
    expect(avisos(pasadas)).toEqual(["2026-12-15T09:20", "2026-12-16T09:20"]);
  });
});

describe("lo opcional que falla", () => {
  /** Una serie de pasadas buenas del dato principal: [cuándo, resultados, si publica]. Da los mensajes. */
  function mensajes(pasadas, { sale = () => true } = {}) {
    let e;
    const dichos = [];
    for (const [ahora, resultados, commit] of pasadas) {
      if (resultados === "falla") e = anotaFallo(e, { ahora, motivo: "HTTP 500" });
      else {
        e = anotaBien(e, { ahora, publicado: commit ? { commit } : null });
        e.opcionales = anotaOpcionales(e.opcionales, resultados, ahora);
      }
      const texto = mensajeOpcionales("embalses", e, ahora);
      if (!texto || !sale(ahora)) continue;
      dichos.push(texto);
      e.opcionales = { avisado: { dia: ahora.slice(0, 10), partes: Object.keys(e.opcionales.pendientes) }, pendientes: {} };
    }
    return dichos;
  }
  const lineas = (texto) => texto.split("\n").filter((l) => l.startsWith("- "));

  it("dice qué ha fallado y si lo nuevo se ha publicado", () => {
    expect(mensajes([["2026-12-29T13:40", { "las miniaturas": "no está Chrome", "los ríos": null }, "abc1234"]])).toEqual([
      "⚠️ OpenData, embalses: el dato principal está bien y lo nuevo ya está publicado (abc1234), pero ha fallado:\n" +
        "- las miniaturas (29/12 13:40): no está Chrome\nDe eso se queda lo anterior.",
    ]);
    expect(mensajes([["2026-12-29T13:40", { "los ríos": "HTTP 500" }]])[0]).toContain("no había nada nuevo que subir");
    expect(mensajes([["2026-12-29T13:40", { "los ríos": null }, "abc1234"]])).toEqual([]);
  });

  it("uno al día: lo nuevo espera al siguiente, y lo ya dicho o arreglado no se repite", () => {
    const dichos = mensajes([
      ["2026-12-29T09:20", { "los ríos": "a" }],
      ["2026-12-29T11:20", { "los ríos": "a", "la lluvia": "b", "las miniaturas": "c" }, "abc1234"],
      ["2026-12-29T13:40", { "los ríos": "a", "la lluvia": null }],
      ["2026-12-30T09:20", { "los ríos": null, "la lluvia": null }],
      ["2026-12-30T11:20", { "los ríos": null, "la lluvia": null }],
    ]);
    expect(dichos.map(lineas)).toEqual([["- los ríos (29/12 09:20): a"], ["- las miniaturas (29/12 11:20): c"]]);
  });

  it("si falla el dato principal calla, y lo pendiente sale cuando vuelve a ir bien", () => {
    const pasadas = [
      ["2026-12-29T13:40", { "las miniaturas": "c" }, "abc1234"],
      ["2026-12-29T15:20", "falla"],
      ["2026-12-29T17:20", {}],
    ];
    expect(mensajes(pasadas.slice(0, 2), { sale: (ahora) => ahora > "2026-12-29T14" })).toEqual([]);
    expect(mensajes(pasadas, { sale: (ahora) => ahora > "2026-12-29T14" }).map(lineas)).toEqual([["- las miniaturas (29/12 13:40): c"]]);
  });
});

describe("la clave que AEMET no acepta", () => {
  /** El script de verdad, con una AEMET simulada que responde eso: sin red. Da el motivo del fallo. */
  function motivo(respuesta) {
    const doble = `globalThis.fetch = async () => ${respuesta};`;
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      ["--import", `data:text/javascript,${encodeURIComponent(doble)}`, "scripts/actualizar-temperatura.mjs"],
      { cwd: RAIZ, env: { PATH: process.env.PATH, AEMET_API_KEY: "clave-de-mentira" }, encoding: "utf8", timeout: 20_000 },
    );
    expect(status).toBe(1);
    expect(stdout + stderr).not.toContain("clave-de-mentira");
    return falloDe(stdout + stderr, status);
  }
  const rechazo = JSON.stringify(JSON.stringify({ descripcion: "API key invalido", estado: 401 }));

  it.each([
    ["un 401 dentro de un 200", `new Response(${rechazo}, { status: 200 })`],
    ["un 401 también por fuera", `new Response(${rechazo}, { status: 401 })`],
    ["un 403 sin JSON", 'new Response("<html>", { status: 403 })'],
  ])("se reconoce con %s", (_caso, respuesta) => {
    expect(mensajeClave(tarea("temperatura"), motivo(respuesta))).toBe(
      "⚠️ OpenData: AEMET no acepta la clave de la temperatura: puede haber caducado (28/03/2027). " +
        "La web sigue con lo publicado. Cómo cambiarla está en el README.",
    );
  });

  it("no se confunde con otros fallos", () => {
    const red = motivo('Promise.reject(new TypeError("fetch failed", { cause: new Error("connect ETIMEDOUT") }))');
    expect(red).toBe("fetch failed (connect ETIMEDOUT)");
    expect(mensajeClave(tarea("temperatura"), red)).toBeNull();
    expect(mensajeClave(tarea("temperatura"), motivo("new Response('{\"estado\":400,\"descripcion\":\"Fechas\"}')"))).toBeNull();
    expect(mensajeClave(tarea("temperatura"), "No hay ningún día con datos en casi todas las estaciones desde el 2026-12-14.")).toBeNull();
    expect(mensajeClave(tarea("trafico"), "AEMET x: 401 API key invalido")).toBeNull();
  });
});

it("falloDe encuentra el motivo de un error de Playwright", () => {
  const salida = "node:internal/modules/run_main:107\n    triggerUncaughtException(\n    ^\n\nbrowserType.launch: Chromium is not found\n    at x.mjs:4\n  name: 'Error'\n}\n\nNode.js v24.24.0\n";
  expect(falloDe(salida, 1)).toBe("browserType.launch: Chromium is not found");
});

it("datos parados: dice los nuevos, con desde cuándo y por qué, y calla los ya dichos", () => {
  const parado = (id, nombre) => ({ id, nombre, parada: { desde: "diciembre de 2025", dias: 362, porque: "No sabemos por qué." } });
  const dos = [parado("inflacion-ue", "Inflación"), parado("trafico", "Muertos en carretera")];
  expect(mensajeParados(dos, ["trafico"])).toBe(
    "⚠️ OpenData: no falla nada, pero hay datos que llevan parados más de lo normal:\n" +
      "- Inflación: último dato, diciembre de 2025 (hace 362 días). No sabemos por qué.\nMira si la fuente ha cambiado de tabla.",
  );
  expect(mensajeParados(dos)).toContain("- Muertos en carretera: ");
  expect(mensajeParados(dos, ["trafico", "inflacion-ue"])).toBeNull();
  expect(mensajeParados([])).toBeNull();
});

it("resumen: los que fallan primero, con su motivo y desde cuándo", () => {
  const ahora = "2026-12-28T12:00";
  let escasez = anotaBien(undefined, { turno: "2026-12-22T15:20", ahora: "2026-12-22T15:21", publicado: { commit: "abc1234" } });
  escasez = anotaFallo(escasez, { turno: "2026-12-25T15:20", ahora: "2026-12-25T15:21", motivo: "faltan demarcaciones" });
  escasez = anotaFallo(escasez, { turno: "2026-12-28T15:20", ahora: "2026-12-28T15:21", motivo: "faltan demarcaciones" });
  const trafico = anotaBien(anotaFallo(undefined, { ahora: "2026-12-26T11:20", motivo: "HTTP 500" }), {
    turno: "2026-12-27T11:20",
    ahora: "2026-12-27T11:21",
  });
  const texto = resumen({ escasez, trafico, _tanda: { cuando: ahora, fallo: null } }, ahora);
  const lineas = texto.split("\n");
  expect(lineas[0]).toBe("Última tanda: 28/12 12:00, bien");
  expect(lineas[1]).toBe("FALLA       escasez");
  expect(texto).toContain("última vez buena: 22/12 15:21 · última publicación: 22/12 15:21 (abc1234)");
  expect(texto).toContain("último fallo: 28/12 15:21, 2 veces seguidas desde el 25/12 15:21: faltan demarcaciones");
  expect(texto).toContain("último fallo: 26/12 11:20, ya arreglado: HTTP 500");
  expect(texto).toContain("próxima: en la siguiente tanda (le tocaba el 28/12 11:20)");
  expect(texto).toContain("próxima: 01/01/2027 11:20");
});
