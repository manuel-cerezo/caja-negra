// La caja negra (OD-96) contra un servidor local: aquí no se pide nada a ninguna web.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { reducirViviendasTuristicasAndalucia } from "./andalucia-vut.mjs";
import { estado } from "./estado.mjs";
import { PERIODOS, fuentesDe } from "./fuentes.mjs";
import { reducirViviendasTuristicasGva } from "./gva-vut.mjs";
import { CONFIG, avisoEspacio, comprobar, diaEspanol, familia, grabar, leerLineas, leerRegistro, ocupado, problema, sha256 } from "./nucleo.mjs";
import { firmar, leerClave, pendientes, subir } from "./r2.mjs";
import { elegirAfiliados } from "./seg-social.mjs";

let datos;
let web;
let base;
let pedidas;
let rutas;
const config = { pausa: 0, pausaWeb: 0, plazo: 2 };
const NOCHE_1 = () => new Date("2026-12-27T03:10:00Z");
const NOCHE_2 = () => new Date("2026-12-28T03:10:00Z");
const NOCHE_3 = () => new Date("2026-12-29T03:10:00Z");
const csv = (id, ruta = `/${id}`) => ({ id, tipo: "csv", url: `${base}${ruta}` });
const noche = (ahora, fuentes, ajustes = {}) => grabar({ datos, fuentes, ahora, config: { ...config, ...ajustes } });
const intentos = () => leerRegistro(datos).filter((l) => l.tipo === "intento");

beforeEach(async () => {
  datos = mkdtempSync(join(tmpdir(), "caja-negra-"));
  pedidas = [];
  rutas = {};
  web = createServer((req, res) => {
    pedidas.push(req);
    const ruta = rutas[req.url];
    if (typeof ruta === "function") return ruta(req, res);
    res.writeHead(ruta === undefined ? 404 : 200);
    res.end(ruta);
  });
  await new Promise((listo) => web.listen(0, "127.0.0.1", listo));
  base = `http://127.0.0.1:${web.address().port}`;
});
afterEach(async () => {
  web.closeAllConnections();
  await new Promise((listo) => web.close(listo));
  rmSync(datos, { recursive: true, force: true });
});

describe("grabar", () => {
  it("guarda la respuesta tal cual y apunta su huella", async () => {
    rutas["/a"] = "año;1\n";
    await noche(NOCHE_1, [csv("a")]);
    const [linea] = intentos();
    expect(linea).toMatchObject({ noche: "2026-12-27", fuente: "a", direccion: `${base}/a`, estado: 200, bytes: 7, resultado: "nueva", igual: false });
    const guardado = gunzipSync(readFileSync(join(datos, linea.archivo)));
    expect(guardado.toString()).toBe("año;1\n");
    expect(sha256(guardado)).toBe(linea.sha256);
    expect(comprobar(datos)).toEqual({ revisados: 1, mal: [] });
    expect(pedidas[0].headers["user-agent"]).toBe(CONFIG.agente);
  });

  it("no guarda nada nuevo si no ha cambiado, y no repite un contenido que ya tenía", async () => {
    rutas["/a"] = "uno";
    await noche(NOCHE_1, [csv("a")]);
    await noche(NOCHE_2, [csv("a")]);
    expect(intentos()[1]).toMatchObject({ resultado: "igual", igual: true, archivo: intentos()[0].archivo });
    expect(readdirSync(join(datos, "contenido", "a"))).toHaveLength(1);
    rutas["/a"] = "dos";
    await noche(NOCHE_3, [csv("a")]);
    rutas["/a"] = "uno";
    await noche(() => new Date("2026-12-30T03:10:00Z"), [csv("a")]);
    expect(intentos()[3]).toMatchObject({ resultado: "nueva", igual: false, archivo: intentos()[0].archivo });
    expect(readdirSync(join(datos, "contenido", "a"))).toHaveLength(2);
  });

  it("pide cada fuente una sola vez al día, también si falló, y luego solo las añadidas", async () => {
    rutas["/a"] = "uno";
    await noche(NOCHE_1, [csv("a"), csv("rota")]);
    expect(await noche(NOCHE_1, [csv("a"), csv("rota")])).toBeNull();
    expect(pedidas).toHaveLength(2);
    rutas["/b"] = "dos";
    await grabar({ datos, fuentes: [csv("a"), csv("rota"), csv("b")], ahora: () => new Date("2026-12-27T07:10:00Z"), config });
    expect(pedidas.map((p) => p.url)).toEqual(["/a", "/rota", "/b"]);
  });

  it("una fuente que falla deja hueco y no para a las demás", async () => {
    rutas["/colgada"] = () => {};
    rutas["/cortada"] = (_, res) => { res.writeHead(200, { "content-length": 100 }); res.write("a"); setTimeout(() => res.destroy(), 20); };
    rutas["/web"] = "<!DOCTYPE html><p>Mantenimiento";
    rutas["/vacia"] = "";
    rutas["/b"] = "bien";
    const fuentes = ["no-esta", "colgada", "cortada", "web", "vacia"].map((id) => csv(id));
    const hecho = await noche(NOCHE_1, [...fuentes, { id: "sin-servidor", tipo: "csv", url: "http://127.0.0.1:1/" }, { id: "sin-cifrar", tipo: "csv", url: "http://example.com/" }, csv("b")], { plazo: 0.3 });
    expect(hecho).toMatchObject({ nuevas: 1, fallos: 7 });
    const errores = Object.fromEntries(intentos().map((l) => [l.fuente, l.error]));
    expect(errores["no-esta"]).toBe("responde 404");
    expect(errores.colgada).toMatch(/sin acabar/);
    expect(errores.cortada).toBeTruthy();
    expect(errores.web).toMatch(/página web/);
    expect(errores.vacia).toMatch(/vacía/);
    expect(errores["sin-servidor"]).toMatch(/ECONNREFUSED/);
    expect(errores["sin-cifrar"]).toMatch(/no es https/);
    expect(readdirSync(join(datos, "contenido"))).toEqual(["b"]);
  });

  it("lee en una página la dirección de los datos, y dice si el enlace ha desaparecido", async () => {
    rutas["/pagina"] = '<a href="/datos?a=1&amp;b=2">CSV</a>';
    rutas["/datos?a=1&b=2"] = "uno";
    const fuente = { id: "a", tipo: "csv", pagina: `${base}/pagina`, enlace: /href="(\/datos[^"]+)"/ };
    await noche(NOCHE_1, [fuente]);
    expect(intentos()[0]).toMatchObject({ resultado: "nueva", pagina: `${base}/pagina`, direccion: `${base}/datos?a=1&b=2` });
    rutas["/pagina"] = "nada";
    await noche(NOCHE_2, [fuente]);
    expect(intentos()[1]).toMatchObject({ resultado: "fallo", error: "la página ya no trae el enlace" });
  });

  it("sigue enlaces en dos pasos, y si el segundo aún no está en plazo, apunta «aún no»", async () => {
    rutas["/indice"] = '<a href="/2027">Año 2027</a>';
    rutas["/2027"] = '<a href="/202701.xlsx?MOD=AJPERES&amp;x=1">Enero</a>';
    rutas["/202701.xlsx?MOD=AJPERES&x=1"] = "PK\x03\x04datos";
    const fuente = { id: "imv-2027-01", tipo: "zip", pagina: `${base}/indice`, enlace: [/href="([^"]+)"[^>]*>Año 2027/, /href="([^"]*202701\.xlsx[^"]*)"/], esperaHasta: "2027-02-25" };
    await noche(() => new Date("2027-02-05T03:10:00Z"), [fuente]);
    expect(intentos()[0]).toMatchObject({ resultado: "nueva", pagina: `${base}/indice`, direccion: `${base}/202701.xlsx?MOD=AJPERES&x=1` });
    const pendiente = { ...fuente, id: "imv-2027-02", enlace: [/href="([^"]+)"[^>]*>Año 2027/, /href="([^"]*202702\.xlsx[^"]*)"/], esperaHasta: "2027-03-25" };
    await noche(() => new Date("2027-03-08T03:10:00Z"), [pendiente]);
    expect(intentos()[1]).toMatchObject({ resultado: "aún no", error: "la página ya no trae el enlace" });
  });

  it("deja de pedir barómetros de una web tras un 429, aunque el periodo esté en plazo", async () => {
    rutas["/anterior"] = (_, res) => res.writeHead(429).end();
    const fuente = (id) => ({
      id, pagina: `${base}/${id}`, tipo: "pdf", sinRedirecciones: true, esperaHasta: "2027-01-02",
      prepara: async (lee) => ({ pdf: await lee(`${base}/${id}`) }),
    });
    await noche(NOCHE_1, [fuente("anterior"), fuente("nuevo")]);
    expect(pedidas.map((p) => p.url)).toEqual(["/anterior"]);
    expect(intentos()).toMatchObject([
      { fuente: "anterior", estado: 429, resultado: "fallo" },
      { fuente: "nuevo", estado: null, resultado: "fallo" },
    ]);
  });

  it("sigue redirecciones y abre lo que llega comprimido sin pedirlo", async () => {
    rutas["/a"] = (_, res) => res.writeHead(302, { location: "/b" }).end();
    rutas["/b"] = (_, res) => res.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync("hola"));
    await noche(NOCHE_1, [csv("a")]);
    expect(intentos()[0]).toMatchObject({ resultado: "nueva", bytes: 4, final: `${base}/b`, sha256: sha256("hola") });
  });

  it("si el programa se cortó a mitad de una fuente, deja el hueco y no la vuelve a pedir", async () => {
    rutas["/a"] = "uno";
    rutas["/b"] = "dos";
    writeFileSync(join(datos, "en-curso.json"), JSON.stringify({ noche: "2026-12-27", fuente: "a", hora: "2026-12-27T03:10:00Z" }));
    await noche(NOCHE_1, [csv("a"), csv("b")]);
    expect(pedidas.map((p) => p.url)).toEqual(["/b"]);
    expect(intentos()[0]).toMatchObject({ fuente: "a", resultado: "fallo" });
  });

  it("no graba antes de la primera noche ni después de la última, si la hay", async () => {
    for (const dia of ["2026-12-26T12:00:00Z", "2027-01-24T03:10:00Z"]) expect(await noche(() => new Date(dia), [csv("a")], { hasta: "2027-01-23" })).toBeNull();
    expect(pedidas).toHaveLength(0);
    expect(await noche(() => new Date("2028-02-29T03:10:00Z"), [csv("a")])).toMatchObject({ noche: "2028-02-29" });
    expect(diaEspanol(new Date("2026-12-26T23:30:00Z"))).toBe("2026-12-27");
  });
});

describe("una fuente con formulario, como la de la Seguridad Social", () => {
  const TABLA = "/pxweb/03m.%20Por%20sexo,%20provincia.px/";
  const lista = (n, opciones) => `<select name="ctl00$C&#36;${n}$ValuesListBox" multiple>${opciones.map((o, i) => `<option selected="selected" value="${i}">${o}</option>`).join("")}</select>`;
  const formulario = ({ sexo = "TOTAL SEXO", extra = "" } = {}) =>
    `<form><input type="hidden" name="__VIEWSTATE" value="a+b&#47;c=" />${lista(1, ["202610", "202611"])}${lista(2, ["TOTAL NACIONAL", "1. &#193;lava"])}${lista(3, ["R. General", "TODOS LOS REG&#205;MENES"])}${lista(4, ["Hombres", sexo])}${extra}<input type="submit" name="C$ButtonViewTable" value="Continuar&#32;" /></form>`;
  const fuente = (mas) => ({ ...fuentesDe("2026-12-29").find((f) => f.id === "ss-afiliados"), pagina: `${base}${TABLA}`, ...mas });
  let enviado;
  beforeEach(() => {
    enviado = null;
    rutas[TABLA] = (req, res) => {
      if (req.method === "GET") return res.writeHead(200, { "set-cookie": ["sesion=abc; path=/; HttpOnly", "otra=1"] }).end(formulario());
      let cuerpo = "";
      req.on("data", (t) => (cuerpo += t));
      req.on("end", () => {
        enviado = { cuerpo, cookie: req.headers.cookie, tipo: req.headers["content-type"] };
        res.writeHead(302, { location: `${TABLA}table/tableViewLayout1/?rxid=1`, "set-cookie": "otra=2" }).end();
      });
    };
    rutas[`${TABLA}table/tableViewLayout1/?downloadfile=FileTypePX`] = (req, res) => res.writeHead(req.headers.cookie === "sesion=abc; otra=2" ? 200 : 403).end("CHARSET=\"ANSI\";\nDATA=1 2;");
  });

  it("elige, recuerda la sesión y guarda el fichero tal cual, con tres peticiones", async () => {
    await noche(NOCHE_1, [fuente()]);
    expect(pedidas.map((p) => p.method)).toEqual(["GET", "POST", "GET"]);
    expect(enviado).toMatchObject({ cookie: "sesion=abc; otra=1", tipo: "application/x-www-form-urlencoded" });
    expect([...new URLSearchParams(enviado.cuerpo)]).toEqual([
      ["__VIEWSTATE", "a+b/c="], ["ctl00$C$1$ValuesListBox", "0"], ["ctl00$C$1$ValuesListBox", "1"], ["ctl00$C$2$ValuesListBox", "0"], ["ctl00$C$2$ValuesListBox", "1"],
      ["ctl00$C$3$ValuesListBox", "1"], ["ctl00$C$4$ValuesListBox", "1"], ["C$ButtonViewTable", "Continuar "],
    ]);
    const [linea] = intentos();
    expect(linea).toMatchObject({ fuente: "ss-afiliados", resultado: "nueva", estado: 200, direccion: `${base}${TABLA}table/tableViewLayout1/?downloadfile=FileTypePX` });
    expect(gunzipSync(readFileSync(join(datos, linea.archivo))).toString()).toBe('CHARSET="ANSI";\nDATA=1 2;');
    expect(JSON.stringify(leerRegistro(datos))).not.toMatch(/abc/);
  });

  it("deja hueco, sin reintentar, si el formulario cambia o no lleva a los datos", async () => {
    rutas[TABLA] = formulario({ sexo: "No consta" });
    await noche(NOCHE_1, [fuente()]);
    expect(pedidas).toHaveLength(1);
    expect(intentos()[0]).toMatchObject({ resultado: "fallo", error: "el formulario no trae «total sexo»" });
    expect(() => elegirAfiliados(formulario({ extra: lista(5, ["Otra"]) }))).toThrow(/5 variables/);
    expect(() => elegirAfiliados("<p>Mantenimiento")).toThrow(/0 variables/);
    for (const [ahora, respuesta] of [[NOCHE_2, [200]], [NOCHE_3, [302, { location: "http://127.0.0.1:1/fuera" }]]]) {
      rutas[TABLA] = (req, res) => (req.method === "GET" ? res.end(formulario()) : res.writeHead(...respuesta).end());
      await noche(ahora, [fuente()]);
      expect(intentos().at(-1)).toMatchObject({ resultado: "fallo", error: expect.stringMatching(/no lleva a los datos/) });
    }
    expect(pedidas).toHaveLength(5);
  });

  it("su tope cuenta las tres peticiones juntas", async () => {
    const pagina = formulario().length;
    await noche(NOCHE_1, [fuente({ topeMB: (pagina + 10) / 1e6 })]);
    expect(pedidas).toHaveLength(3);
    expect(intentos()[0]).toMatchObject({ resultado: "cortada" });
    await noche(NOCHE_2, [fuente({ topeMB: (pagina + 100) / 1e6 })]);
    expect(intentos()[1]).toMatchObject({ resultado: "nueva" });
  });
});

describe("los topes", () => {
  /** Manda trozos sin decir cuánto pesa, hasta que le cortan. */
  const sinFin = (enviado) => (_, res) => {
    const manda = () => {
      while (!res.destroyed) {
        enviado.bytes += 10_000;
        if (!res.write("x".repeat(10_000))) return res.once("drain", manda);
      }
    };
    manda();
  };

  it("cortan una descarga a la mitad, sin guardar nada de ella", async () => {
    const enviado = { bytes: 0 };
    rutas["/enorme"] = sinFin(enviado);
    rutas["/b"] = "bien";
    await noche(NOCHE_1, [csv("enorme"), csv("b")], { topeFuente: 200_000 });
    expect(intentos()[0]).toMatchObject({ resultado: "cortada" });
    expect(intentos()[0].descargado).toBeLessThan(400_000);
    expect(existsSync(join(datos, "contenido", "enorme"))).toBe(false);
    expect(intentos()[1].resultado).toBe("nueva");
  });

  it("ni empiezan si la web avisa de que pesa más", async () => {
    rutas["/a"] = (_, res) => res.writeHead(200, { "content-length": 5_000 }).end("x".repeat(5_000));
    await noche(NOCHE_1, [csv("a")], { topeFuente: 1_000 });
    expect(intentos()[0]).toMatchObject({ resultado: "cortada", descargado: 0 });
  });

  it("cuentan todo lo de la noche, también lo de una pasada anterior", async () => {
    for (const id of ["a", "b", "c", "d"]) rutas[`/${id}`] = id.repeat(400);
    await noche(NOCHE_1, [csv("a")], { topeNoche: 1_000 });
    await grabar({ datos, fuentes: ["a", "b", "c", "d"].map((id) => csv(id)), ahora: () => new Date("2026-12-27T07:10:00Z"), config: { ...config, topeNoche: 1_000 } });
    expect(intentos().map((l) => l.resultado)).toEqual(["nueva", "nueva", "cortada", "cortada"]);
    expect(intentos().reduce((s, l) => s + l.descargado, 0)).toBeLessThanOrEqual(1_000 + 200);
  });

  it("cuentan todo lo que hay en disco", async () => {
    writeFileSync(join(datos, "relleno"), Buffer.alloc(5_000));
    rutas["/a"] = "x".repeat(3_000);
    await noche(NOCHE_1, [csv("a")], { topeTotal: 6_000 });
    expect(intentos()[0].resultado).toBe("cortada");
    expect(ocupado(datos)).toBeLessThan(6_000);
  });

  it("avisan al pasar del 80 % y, desde ahí, cada 5 %", async () => {
    expect([[10, 79.9], [79, 80], [80, 84.9], [84, 86], [96, 96]].map(([a, b]) => Boolean(avisoEspacio(a, b, 100)))).toEqual([false, true, false, true, false]);
    expect(avisoEspacio(7.9e9, 8.05e9, 9.99e9)).toBe("La caja negra ocupa 8,1 GB de los 10 GB que tiene de tope (80 %). Cuando llegue, dejará de grabar lo que cambie.");
    rutas["/a"] = "a";
    rutas["/b"] = "b";
    const relleno = (bytes) => writeFileSync(join(datos, "relleno"), Buffer.alloc(bytes));
    relleno(70_000);
    expect((await noche(NOCHE_1, [csv("a")], { topeTotal: 100_000 })).aviso).toBeNull();
    relleno(81_000);
    expect((await noche(NOCHE_2, [csv("a")], { topeTotal: 100_000 })).aviso).toMatch(/\(8\d %\)/);
    expect((await noche(NOCHE_3, [csv("a")], { topeTotal: 100_000 })).aviso).toBeNull();
  });

  it("no se dejan engañar por algo muy comprimido", async () => {
    rutas["/bomba"] = (_, res) => res.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync(Buffer.alloc(5_000_000)));
    await noche(NOCHE_1, [csv("bomba")], { topeFuente: 100_000 });
    expect(intentos()[0].resultado).toBe("cortada");
  });
});

describe("problema", () => {
  const mira = (texto, fuente) => problema(Buffer.from(texto), fuente);
  it("reconoce los errores que llegan con un 200", () => {
    expect(mira('{"error":{"code":400}}', { tipo: "json" })).toMatch(/error/);
    expect(mira('{"status":"No puede mostrarse"}', { tipo: "json" })).toMatch(/error/);
    expect(mira('{"features":[1],"exceededTransferLimit":true}', { tipo: "json" })).toMatch(/faltan filas/);
    expect(mira('{"a":', { tipo: "json" })).toMatch(/JSON/);
    expect(mira("a\nb\nc\n", { tipo: "csv", filasMax: 3 })).toMatch(/faltan filas/);
    expect(mira("%PDF-1.7", { tipo: "pdf" })).toBeNull();
    expect(mira("PK", { tipo: "pdf" })).toMatch(/PDF/);
    expect(mira('\uFEFF[{"a":1}]', { tipo: "json", contiene: '"a"' })).toBeNull();
  });
});

describe("estado", () => {
  it("enseña las noches sin arrancar, las cortadas y las fuentes que faltan", async () => {
    rutas["/a"] = "uno";
    await noche(NOCHE_1, [csv("a"), csv("rota")]);
    await noche(NOCHE_3, [csv("a")]);
    const registro = readdirSync(join(datos, "registro")).at(-1);
    const lineas = readFileSync(join(datos, "registro", registro), "utf8").trimEnd().split("\n");
    writeFileSync(join(datos, "registro", registro), `${lineas.slice(0, -1).join("\n")}\n{"a medias`);
    const { texto } = estado({ datos, fuentes: [csv("a"), csv("rota")], ahora: new Date("2026-12-31T01:00:00Z") });
    expect(texto).toMatch(/2 noches grabadas, desde el 2026-12-27\./);
    expect(estado({ datos, fuentes: [], config: { hasta: "2027-01-23" }, ahora: new Date("2026-12-31T01:00:00Z") }).texto).toMatch(/2 noches grabadas de 28 \(del 2026-12-27 al 2027-01-23\)/);
    expect(texto).toMatch(/Noches sin grabar nada: 2026-12-28, 2026-12-30\./);
    expect(texto).toMatch(/2026-12-27 {2}1 de 2 fuentes, 1 con cambios, .*1 HUECOS/);
    expect(texto).toMatch(/2026-12-28 {2}HUECO: el programa no arrancó/);
    expect(texto).toMatch(/2026-12-29 .*CORTADA/);
    expect(texto).toMatch(/2026-12-31 {2}aún no se ha grabado/);
    expect(texto).toMatch(/rota: 1 de 2, 2026-12-27, responde 404/);
  });
});

describe("R2", () => {
  const ID = "ID-DE-PRUEBA";
  const SECRETO = "secreto-de-prueba";
  let clave;
  let cubo;
  let rechaza;
  beforeEach(async () => {
    clave = join(datos, "r2.env");
    cubo = new Map();
    rechaza = false;
    writeFileSync(clave, `R2_ENDPOINT=${base}\nR2_BUCKET="copia"\nR2_ACCESS_KEY_ID=${ID}\nR2_SECRET_ACCESS_KEY=${SECRETO}\n`);
    // Hace de R2: comprueba la firma, guarda y no deja pisar lo que ya está.
    web.prependListener("request", (req, res) => {
      if (!req.url.startsWith("/copia/")) return;
      rutas[req.url] = () => {
        const trozos = [];
        req.on("data", (t) => trozos.push(t));
        req.on("end", () => {
          const cuerpo = Buffer.concat(trozos);
          const { authorization, "x-amz-content-sha256": huella, "x-amz-date": fecha } = req.headers;
          const nombres = /SignedHeaders=([^,]+)/.exec(authorization)[1].split(";");
          const buena = firmar({ metodo: req.method, ruta: req.url, cabeceras: Object.fromEntries(nombres.map((n) => [n, req.headers[n]])), huella, fecha, region: "auto", id: ID, secreto: SECRETO });
          if (rechaza || authorization !== buena || huella !== sha256(cuerpo)) return res.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
          if (req.method === "PUT") {
            if (cubo.has(req.url) && req.headers["if-none-match"] === "*") return res.writeHead(412).end();
            cubo.set(req.url, cuerpo);
          }
          res.writeHead(200, { etag: `"${createHash("md5").update(cubo.get(req.url)).digest("hex")}"` }).end();
        });
      };
    });
    rutas["/a"] = "uno";
    await noche(NOCHE_1, [csv("a")]);
  });
  const copiar = (mas) => subir({ datos, ficheroClave: clave, ahora: NOCHE_1, ...mas });

  it("firma como pide el ejemplo de la documentación de AWS", () => {
    const huella = sha256("");
    expect(firmar({
      metodo: "GET", ruta: "/test.txt", huella, fecha: "20130524T000000Z", region: "us-east-1", id: "AKIAIOSFODNN7EXAMPLE", secreto: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      cabeceras: { Host: "examplebucket.s3.amazonaws.com", Range: "bytes=0-9", "x-amz-content-sha256": huella, "x-amz-date": "20130524T000000Z" },
    })).toMatch(/Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
  });

  it("sube lo guardado y el registro una sola vez", async () => {
    expect(await copiar()).toMatchObject({ subidos: 2, error: null });
    expect([...cubo.keys()].map((r) => r.split("/")[2]).sort()).toEqual(["contenido", "registro"]);
    expect(await copiar()).toMatchObject({ subidos: 0, error: null });
    // Si se perdieran los apuntes, reconoce lo que ya está sin pisarlo.
    rmSync(join(datos, "subidas.jsonl"));
    expect(await copiar()).toMatchObject({ subidos: 2, error: null });
    expect(cubo.size).toBe(2);
  });

  it("si la rechazan, lo apunta, para, y lo sube todo en la pasada siguiente", async () => {
    rechaza = true;
    const mal = await copiar();
    expect(mal).toMatchObject({ subidos: 0, error: expect.stringMatching(/403 \(AccessDenied\)/) });
    expect(pedidas.filter((p) => p.method === "PUT")).toHaveLength(1);
    expect(leerLineas(join(datos, "subidas.jsonl"))).toMatchObject([{ ok: false }]);
    expect(readFileSync(join(datos, "subidas.jsonl"), "utf8")).not.toMatch(new RegExp(`${ID}|${SECRETO}`));
    expect(estado({ datos, fuentes: [], ahora: NOCHE_1() }).texto).toMatch(/Por subir: 2.*403/);
    await noche(NOCHE_2, [csv("a")]);
    rechaza = false;
    expect(await copiar()).toMatchObject({ subidos: 3, error: null });
    expect(pendientes(datos)).toEqual([]);
  });

  it("no pisa un contenido distinto que ya estuviera", async () => {
    const [primero] = pendientes(datos);
    cubo.set(`/copia/${primero.ruta}`, Buffer.from("otra cosa"));
    expect((await copiar()).error).toMatch(/ya hay otro contenido/);
    expect(cubo.get(`/copia/${primero.ruta}`).toString()).toBe("otra cosa");
  });

  it("respeta sus topes, y aguanta sin clave o con la clave a medias", async () => {
    expect((await copiar({ topes: { noche: 10 } })).error).toMatch(/mañana/);
    expect((await copiar({ topes: { total: 10 } })).error).toMatch(/máximo total/);
    expect((await copiar({ ficheroClave: join(datos, "no-existe") })).error).toMatch(/aún no hay clave/);
    appendFileSync(clave, "R2_BUCKET=\n");
    expect((await copiar()).error).toMatch(/falta R2_BUCKET/);
    expect(cubo.size).toBe(0);
  });

  it("entiende la dirección con el bucket puesto", async () => {
    writeFileSync(clave, readFileSync(clave, "utf8").replace(base, `${base}/copia/`));
    expect(leerClave(clave).R2_BUCKET).toBe("copia");
    expect(await copiar()).toMatchObject({ subidos: 2, error: null });
    expect([...cubo.keys()].every((r) => /^\/copia\/(contenido|registro)\//.test(r))).toBe(true);
  });
});

describe("la orden", () => {
  it("graba dos veces desde la consola: la segunda no guarda nada", async () => {
    rutas["/a"] = "uno";
    const lista = join(datos, "lista.mjs");
    writeFileSync(lista, `export const FUENTES = [{ id: "a", tipo: "csv", url: "${base}/a" }];\nexport const CONFIG = { pausa: 0, pausaWeb: 0, desde: "2000-01-01", hasta: "2999-01-01" };`);
    const orden = (que) => new Promise((listo, mal) => execFile(process.execPath, [join(import.meta.dirname, "caja-negra.mjs"), que], { env: { ...process.env, CAJA_NEGRA_DATOS: join(datos, "d"), CAJA_NEGRA_FUENTES: lista, CAJA_NEGRA_CLAVE: join(datos, "nada") } }, (error, salida) => (error ? mal(error) : listo(salida))));
    expect(await orden("grabar")).toMatch(/1 con cambios, 0 iguales, 0 huecos[\s\S]*aún no hay clave/);
    expect(await orden("grabar")).toMatch(/Nada que grabar/);
    expect(await orden("comprobar")).toMatch(/1 ficheros revisados, 0 mal/);
  });
  it("cerca del tope manda el mensaje, y si no sale acaba en fallo", async () => {
    rutas["/a"] = "uno";
    const lista = join(datos, "lista.mjs"), d = join(datos, "d"), dicho = join(datos, "dicho"), aviso = join(datos, "aviso");
    writeFileSync(lista, `export const FUENTES = [{ id: "a", tipo: "csv", url: "${base}/a" }];\nexport const CONFIG = { pausa: 0, pausaWeb: 0, desde: "2000-01-01", topeTotal: 100_000 };`);
    const graba = (orden) => new Promise((listo) => execFile(process.execPath, [join(import.meta.dirname, "caja-negra.mjs"), "grabar"], { env: { ...process.env, CAJA_NEGRA_DATOS: d, CAJA_NEGRA_FUENTES: lista, CAJA_NEGRA_CLAVE: join(datos, "nada"), CAJA_NEGRA_AVISO: orden } }, (error) => listo(error?.code ?? 0)));
    const prepara = () => { rmSync(d, { recursive: true, force: true }); mkdirSync(d); writeFileSync(join(d, "relleno"), Buffer.alloc(85_000)); };
    writeFileSync(aviso, `#!/bin/sh\nprintf %s "$1" > "${dicho}"\n`, { mode: 0o700 });
    prepara();
    expect(await graba(aviso)).toBe(0);
    expect(readFileSync(dicho, "utf8")).toMatch(/^La caja negra ocupa .* de tope/);
    prepara();
    expect(await graba("/bin/false")).toBe(1);
  });
});

describe("un periodo nuevo", () => {
  const enero = (d) => () => new Date(`2027-01-${d}T03:10:00Z`);
  const nueva = (mas) => ({ ...csv("aire-2027-01"), filasMin: 2, esperaHasta: "2027-01-14", ...mas });
  it("mientras está en plazo, que no haya salido no es un hueco; que la web no conteste, sí", async () => {
    rutas["/viejo"] = "a\n1\n";
    expect(await noche(enero("01"), [csv("viejo"), nueva()])).toMatchObject({ nuevas: 1, esperando: 1, fallos: 0 });
    expect(intentos().at(-1)).toMatchObject({ resultado: "aún no", error: "responde 404" });
    rutas["/aire-2027-01"] = "a\n";
    expect(await noche(enero("02"), [nueva()])).toMatchObject({ esperando: 1, fallos: 0 });
    const dicho = estado({ datos, fuentes: [csv("viejo"), nueva()], config, ahora: enero("02")() }).texto;
    expect(dicho).toMatch(/2027-01-01 {2}1 de 1 fuentes/);
    expect(dicho).toMatch(/Ninguna fuente ha fallado/);
    expect(dicho).toMatch(/aún no han salido: aire-2027-01/);
    expect(await noche(enero("03"), [nueva({ url: "http://127.0.0.1:1/" })])).toMatchObject({ esperando: 0, fallos: 1 });
  });
  it("pasado el plazo, o si ya había salido, es un hueco", async () => {
    expect(await noche(enero("15"), [nueva()])).toMatchObject({ esperando: 0, fallos: 1 });
    rutas["/aire-2027-01"] = "a\n1\n";
    expect(await noche(() => new Date("2027-01-05T03:10:00Z"), [nueva()])).toMatchObject({ nuevas: 1 });
    delete rutas["/aire-2027-01"];
    expect(await noche(enero("06"), [nueva()])).toMatchObject({ esperando: 0, fallos: 1 });
  });
  it("si no se sabe el nombre, prueba uno cada noche y se queda con el que funciona", async () => {
    const f = nueva({ filasMin: 1, alternativas: ["/dic2026", "/Dic_2026", "/dic26"].map((r) => `${base}${r}`) });
    rutas["/Dic_2026"] = "a\n1\n";
    for (const d of ["01", "02", "03", "04", "05"]) await noche(enero(d), [f]);
    const vistas = pedidas.map((p) => p.url), acierto = vistas.indexOf("/Dic_2026");
    expect(vistas).toHaveLength(5);
    expect(new Set(vistas.slice(0, acierto + 1)).size).toBe(acierto + 1);
    expect(vistas.slice(acierto)).toEqual(Array(5 - acierto).fill("/Dic_2026"));
  });
  it("la lista de cada noche la da una función", async () => {
    rutas["/a"] = "1";
    await noche(enero("01"), (dia) => [csv(dia === "2027-01-01" ? "a" : "b")]);
    expect(intentos()[0].fuente).toBe("a");
  });
  it("reduce en memoria antes de guardar: no guarda columnas personales ni regraba si solo cambia el orden", async () => {
    const cab = "cod_municipio;cod_provincia;cp;direccion;dormit_totales;estudio;fecha_alta;habdoble;habindi;municipio;nombre;numplazasdoble;numplazasindi;plazas_totales;provincia;ref_catastral;rural;signatura;superficie;web";
    const f1 = "133;03;03181;CALLE INVENTADA 1;2;N;10/05/2024;2;0;TORREVIEJA;APARTAMENTO PRUEBA UNO;4;0;4;ALICANTE/ALACANT;0000001XX0000X0001XX;N;VT-000001-X;65;https://ejemplo.invalid/1";
    const f2 = "133;03;03182;AVENIDA FICTICIA 2;1;S;12/06/2025;1;0;TORREVIEJA;ESTUDIO PRUEBA DOS;2;0;2;ALICANTE/ALACANT;0000002XX0000X0002XX;N;VT-000002-X;38;";
    const f3 = "250;46;46001;PLAZA SINTETICA 3;3;N;01/03/2023;2;1;VALÈNCIA;PISO PRUEBA TRES;4;1;;VALENCIA/VALÈNCIA;0000003XX0000X0003XX;N;VT-000003-X;90;";
    const fuente = { id: "gva-viviendas-turisticas", tipo: "csv", url: `${base}/gva`, reducir: reducirViviendasTuristicasGva };

    rutas["/gva"] = [cab, f3, f1, f2].join("\n");
    await noche(NOCHE_1, [fuente]);
    const primero = intentos()[0];
    expect(primero.resultado).toBe("nueva");
    expect(primero.archivo).toBeTruthy();

    const guardado = gunzipSync(readFileSync(join(datos, primero.archivo))).toString("utf8");
    expect(guardado).toBe([
      "cod_provincia;provincia;cod_municipio;municipio;viviendas;plazas;sin_plazas",
      "03;ALICANTE/ALACANT;133;TORREVIEJA;2;6;0",
      "46;VALENCIA/VALÈNCIA;250;VALÈNCIA;1;0;1",
      "",
    ].join("\n"));
    for (const prohibido of ["direccion", "CALLE INVENTADA", "APARTAMENTO PRUEBA", "VT-000001-X", "0000001XX0000X0001XX", "ejemplo.invalid", "03181", "10/05/2024"]) {
      expect(guardado).not.toContain(prohibido);
    }
    expect(comprobar(datos)).toEqual({ revisados: 1, mal: [] });

    // Mismo contenido en distinto orden de filas: mismo hash reducido, no se guarda otro archivo.
    rutas["/gva"] = [cab, f2, f3, f1].join("\n");
    await noche(NOCHE_2, [fuente]);
    expect(intentos()[1]).toMatchObject({ resultado: "igual", igual: true, archivo: primero.archivo });

    // Fichero cortado o con columnas cambiadas: falla y no guarda nada.
    rutas["/gva"] = "otra_col;otra_mas\n1;2\n";
    await noche(NOCHE_3, [fuente]);
    expect(intentos()[2]).toMatchObject({ resultado: "fallo" });
    expect(intentos()[2].archivo).toBeUndefined();
  });
  it("reduce OpenRTA en memoria: filtra solo VUT, no guarda datos personales y detecta orden igual o fichero roto", async () => {
    const cab = [
      "active_tourism_activities", "activity_start_date", "block", "catastral_ref", "categories", "category_id",
      "coord_x", "coord_y", "core_id", "description", "domicile_complement", "door", "email", "establishment_address",
      "father_id", "fixed_mobile_ind", "floor", "group", "group_id", "holder", "id", "ind_office_tour_integrated_network",
      "ind_pub_open_rta", "km", "km_num", "languages", "locality", "maximum_capacity_camp", "mobile", "modalities",
      "modality_id", "municipalities", "municipality_id", "name", "np_camping_plots", "np_fixed_installations",
      "num_camping_plots", "num_fixed_installations", "numbering_type", "object_type_id", "objects_type_id",
      "online_ind", "phone", "portal", "postal_code", "private_use_ind", "province_id", "provinces", "rating_num",
      "registration_code", "registration_date", "rental_type_ind", "road_code", "road_name", "road_type_id",
      "rtadseg_presentation_date", "rtadseg_verif_result", "rtadseg_verification_date", "shared_ind", "spec_list",
      "specialties", "srid", "staircase", "state_present_rtadseg", "state_verif_rtadseg", "surface_fixed_installations",
      "tot_gen_places", "tot_gen_ua", "total_camp_sites", "tourism_office_ownership", "url", "zonal_specific_ind",
    ].join("|");
    const fila = (tipoId, tipoNom, pId, prov, mId, mun, plazas, extra20 = false) => {
      const a = Array(72).fill("");
      a[3] = "0000001XX0000X0001XX"; a[6] = "330000.0"; a[12] = "privado@ejemplo.invalid";
      a[13] = "CALLE INVENTADA 1"; a[19] = "TITULAR PRUEBA"; a[22] = "S";
      a[31] = mun; a[32] = mId; a[33] = "NOMBRE PRUEBA"; a[39] = tipoId; a[40] = tipoNom;
      a[42] = "900000000"; a[46] = pId; a[47] = prov; a[49] = "VUT/XX/00001"; a[66] = plazas;
      if (extra20) a.splice(20, 0, ...Array(20).fill(""));
      return a.join("|");
    };
    const f1 = fila("46", "Vivienda de uso turístico", "10", "MÁLAGA", "4721", "MARBELLA", "4");
    const f2 = fila("46", "Vivienda de uso turístico", "10.0", "MÁLAGA", "4721.0", "MARBELLA", "6.0", true);
    const f3 = fila("46", "Vivienda de uso turístico", "11", "SEVILLA", "6372", "SEVILLA", "");
    const fHotel = fila("1", "Establecimiento Hotelero", "10", "MÁLAGA", "4721", "MARBELLA", "120");
    const fuente = { id: "andalucia-viviendas-turisticas", tipo: "csv", url: `${base}/openrta`, reducir: reducirViviendasTuristicasAndalucia };

    rutas["/openrta"] = [cab, f3, fHotel, f1, f2].join("\n");
    await noche(NOCHE_1, [fuente]);
    const primero = intentos()[0];
    expect(primero.resultado).toBe("nueva");
    const guardado = gunzipSync(readFileSync(join(datos, primero.archivo))).toString("utf8");
    expect(guardado).toBe([
      "cod_provincia;provincia;cod_municipio;municipio;viviendas;plazas;sin_plazas",
      "10;MÁLAGA;4721;MARBELLA;2;10;0",
      "11;SEVILLA;6372;SEVILLA;1;0;1",
      "",
    ].join("\n"));
    for (const prohibido of ["CALLE INVENTADA", "TITULAR PRUEBA", "VUT/XX/00001", "0000001XX0000X0001XX", "privado@ejemplo.invalid", "900000000", "330000.0"]) {
      expect(guardado).not.toContain(prohibido);
    }

    rutas["/openrta"] = [cab, f2, f1, fHotel, f3].join("\n");
    await noche(NOCHE_2, [fuente]);
    expect(intentos()[1]).toMatchObject({ resultado: "igual", igual: true, archivo: primero.archivo });

    rutas["/openrta"] = "otra_col|otra_mas\n1|2\n";
    await noche(NOCHE_3, [fuente]);
    expect(intentos()[2]).toMatchObject({ resultado: "fallo" });
    expect(intentos()[2].archivo).toBeUndefined();
    expect(intentos()[2].sha256).toBeUndefined();
  });
  it("reconoce el enlace del informe de aguas de baño y nunca guarda la huella del PDF bruto al fallar", async () => {
    const html = '<a href="/docs/informeAguasBanno2025.pdf">Año 2025</a>';
    rutas["/bano"] = html;
    rutas["/docs/informeAguasBanno2025.pdf"] = "%PDF-1.4\ncontenido roto\n%%EOF";
    const fuente = {
      id: "sanidad-aguas-bano", tipo: "pdf", pagina: `${base}/bano`,
      enlace: /href="([^"]*informeAguasBanno(20\d\d)\.pdf)"/i,
      reducir: async () => { throw new Error("Aguas de baño: fallo simulado"); },
    };
    await noche(NOCHE_1, [fuente]);
    const [linea] = intentos();
    expect(linea).toMatchObject({ resultado: "fallo", error: "Aguas de baño: fallo simulado" });
    expect(linea.archivo).toBeUndefined();
    expect(linea.sha256).toBeUndefined();
  });
});

describe("la lista de fuentes", () => {
  const ids = (dia) => fuentesDe(dia).map((f) => f.id);
  const dias = Array.from({ length: 800 }, (_, i) => new Date(Date.UTC(2026, 11, 29 + i)).toISOString().slice(0, 10));
  it("el 1 de enero se suma lo de 2027 sin soltar lo de 2026", () => {
    const antes = ids("2026-12-31"), ahora = ids("2027-01-01");
    expect(antes).toHaveLength(94);
    expect(ahora.filter((id) => !antes.includes(id))).toEqual(["effis-semanas-2027", "cat-aire-2027-01", "euskadi-aire-2027"]);
    expect(antes.filter((id) => !ahora.includes(id))).toEqual([]);
    expect(ids("2027-01-05")).toContain("ss-imv-2026-12");
    const de = (id, dia) => decodeURIComponent(fuentesDe(dia).find((f) => f.id === id).url).replaceAll("+", " ");
    expect(de("cat-aire", "2027-01-01")).toContain("between '2026-12-01T00:00:00' and '2026-12-31T23:59:59'");
    expect(de("cat-aire-2027-02", "2027-02-01")).toContain("between '2027-02-01T00:00:00' and '2027-02-28T23:59:59'");
    expect(de("euskadi-aire-2027", "2027-01-01")).toContain("calidad_aire_2027");
    expect(de("effis-semanas-2027", "2027-01-01")).toContain("year=2027");
  });
  it("configura los avances de cosechas del MAPA con índice, reducción en memoria y sin redirecciones", () => {
    const mapa = fuentesDe("2027-01-02").find((f) => f.id === "mapa-cosechas");
    expect(mapa).toMatchObject({
      tipo: "zip",
      usa: "/cosechas",
      pausa: 10,
      sinRedirecciones: true,
      pagina: "https://www.mapa.gob.es/es/estadistica/temas/estadisticas-agrarias/agricultura/avances-superficies-producciones-agricolas/",
    });
    expect(mapa.prepara).toBeTypeOf("function");
    expect(mapa.reducir).toBeTypeOf("function");
  });
  it("configura el inventario de GEI y su avance anual con extracto en memoria", () => {
    const emisiones = fuentesDe("2027-01-02").find((f) => f.id === "miteco-emisiones-gei");
    expect(emisiones).toMatchObject({
      tipo: "zip", usa: "/emisiones", pausa: 10, sinRedirecciones: true,
      pagina: "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/sistema-espanol-de-inventario-sei-/inventario-gases-efecto-invernadero.html",
    });
    expect(emisiones.prepara).toBeTypeOf("function");
    expect(emisiones.reducir).toBeTypeOf("function");
    const avance = fuentesDe("2027-01-02").find((f) => f.id === "miteco-emisiones-gei-avance");
    expect(avance).toMatchObject({ tipo: "pdf", usa: "/emisiones", pausa: 10, sinRedirecciones: true });
    expect(avance.prepara).toBeTypeOf("function");
    expect(avance.reducir).toBeTypeOf("function");
  });

  it("configura el resumen mensual de Igualdad con extracto en memoria y sin redirecciones", () => {
    const igualdad = fuentesDe("2027-01-02").find((f) => f.id === "igualdad-violencia-genero");
    expect(igualdad).toMatchObject({
      tipo: "pdf",
      usa: "/violencia-genero",
      pausa: 10,
      sinRedirecciones: true,
      pagina: "https://violenciagenero.igualdad.gob.es/violenciaencifras/boletines/mensuales/",
    });
    expect(igualdad.prepara).toBeTypeOf("function");
    expect(igualdad.reducir).toBeTypeOf("function");
  });
  it("el barómetro mantiene el mes anterior mientras puede tardar el nuevo", () => {
    const cis = (dia) => fuentesDe(dia).filter((f) => f.id.startsWith("cis-problemas-"));
    expect(cis("2027-01-25")).toMatchObject([{ id: "cis-problemas-2026-12", pausa: 10, sinRedirecciones: true }]);
    expect(cis("2027-01-26")).toMatchObject([
      { id: "cis-problemas-2026-12" },
      { id: "cis-problemas-2027-01", pagina: "https://www.cis.es/es/estudios/barometro-de-enero-2027" },
    ]);
    expect(cis("2027-02-20")).toMatchObject([{ id: "cis-problemas-2027-01" }]);
  });
  it("el paro, los contratos y las presas de 2027 se piden desde febrero, y lo demás cuando suele salir", () => {
    expect(ids("2027-01-31").filter((id) => /^sepe/.test(id))).toEqual(["sepe-paro-2025", "sepe-paro-2026", "sepe-contratos-2026"]);
    expect(ids("2027-02-01").filter((id) => /^(sepe|gran)/.test(id))).toEqual(["sepe-paro-2026", "sepe-paro-2027", "sepe-contratos-2026", "sepe-contratos-2027", "gran-canaria-presas", "gran-canaria-presas-2027"]);
    const delitos = fuentesDe("2027-03-01").find((f) => f.id === "interior-delitos-2026-t4");
    expect(delitos).toMatchObject({ nombre: expect.stringContaining("cuarto trimestre de 2026"), pagina: expect.stringContaining("/20264/") });
    expect(fuentesDe("2027-04-01").find((f) => f.id === "sanidad-espera-2026-s2").alternativas[0]).toMatch(/LISTAS_PUBLICACION_dic2026\.pdf$/);
    expect(fuentesDe("2027-04-01").find((f) => f.id === "sanidad-recetas-2027").pagina).toMatch(/CCAA_INGESA\/2027\/home\.htm$/);
    expect(ids("2027-01-16").filter((id) => id.startsWith("justicia-"))).toEqual([
      "justicia-nacimientos", "justicia-nacimientos-2027",
      "justicia-matrimonios", "justicia-matrimonios-2027",
      "justicia-nacionalidades", "justicia-nacionalidades-2027",
    ]);
  });
  it("reconoce la página de recetas, que escribe las tildes en HTML", () => {
    const recetas = fuentesDe("2026-12-29").find((f) => f.id === "sanidad-recetas");
    expect(problema(Buffer.from("<table><tr><td>GASTO FARMAC&Eacute;UTICO A TRAV&Eacute;S DE RECETA OFICIAL</td></tr></table>"), recetas)).toBeNull();
    expect(problema(Buffer.from("<p>Mantenimiento</p>"), recetas)).toMatch(/no trae/);
  });
  it("encuentra el Excel mensual del SAAD en la página del Imserso", () => {
    const saad = fuentesDe("2026-12-29").find((f) => f.id === "imserso-dependencia");
    const html = '<a href="/documents/20123/11151734/estsisaad_20261130.xlsx/90346f8d-d359-3dd4-0c6b-b67c66b10f2e">Informe mensual</a>';
    expect(saad.enlace.exec(html)?.[1]).toBe("/documents/20123/11151734/estsisaad_20261130.xlsx/90346f8d-d359-3dd4-0c6b-b67c66b10f2e");
  });
  it("reconoce los enlaces de pensiones y pensionistas de la Seguridad Social", () => {
    const de = (id) => fuentesDe("2026-12-29").find((f) => f.id === id);
    expect(de("ss-pensiones-provincias").enlace.exec('<a href="/wps/wcm/connect/wss/id/202612_Avance+provincial.xlsx?MOD=AJPERES">(XLS)</a>')?.[1]).toContain("202612_Avance+provincial.xlsx");
    expect(de("ss-pensiones-mensual").enlace.exec('<a href="/wps/wcm/connect/wss/id/202612_Avance%20mensual.xlsx?MOD=AJPERES">(XLS)</a>')?.[1]).toContain("202612_Avance%20mensual.xlsx");
    expect(de("ss-pensionistas").enlace.exec('<a href="/wps/wcm/connect/wss/id/PTAS202611.xlsx?MOD=AJPERES">(XLS)</a>')?.[1]).toContain("PTAS202611.xlsx");
  });
  it("configura las cuentas públicas de la Administración Central con reducción en memoria", () => {
    const cuentas = fuentesDe("2027-01-02").find((f) => f.id === "hacienda-cuentas-publicas");
    expect(cuentas).toMatchObject({
      tipo: "json", usa: "/cuentas-publicas", topeMB: 150, pausa: 5, plazo: 240,
      url: "https://serviciostelematicos.hacienda.gob.es/AresPortal.Api.Service/api/ResultadosMaterias/ObtenerDatosResultadoMateria?idResultado=47",
    });
    expect(cuentas.reducir).toBeTypeOf("function");
    expect(cuentas.condiciones).toContain("https://buscadorcdi.gob.es/AresPortal/AvisoLegal");
  });
  it("reconoce el enlace al Excel de recaudación tributaria de la AEAT", () => {
    const aeat = fuentesDe("2026-12-29").find((f) => f.id === "aeat-recaudacion");
    const html = '<a href="/static_files/Sede/Tema/Estadisticas/Recaudacion_Tributaria/Informes_mensuales/Cuadros_estadisticos_series_es_es.xlsx">Cuadros</a>';
    expect(aeat.enlace.exec(html)?.[1]).toMatch(/Cuadros_estadisticos_series_es_es\.xlsx$/);
  });
  it("reconoce los enlaces a los Excel de empleo público del Registro Central de Personal", () => {
    const aapp = fuentesDe("2026-12-29").find((f) => f.id === "rcp-empleo-publico");
    const ccaa = fuentesDe("2026-12-29").find((f) => f.id === "rcp-empleo-ccaa");
    expect(aapp.enlace.exec('<a href="/content/dam/portal-mtdfp/funcion-publica/rcp/sabanas/2026/Evolucion_efectivos_AAPP_2002_a_2026.xlsx">Serie</a>')?.[1]).toMatch(/Evolucion_efectivos_AAPP.*\.xlsx$/);
    expect(ccaa.enlace.exec('<a href="/content/dam/portal-mtdfp/funcion-publica/rcp/sabanas/2026/Evolucion_efectivos_CCAA_areas_de_actividad_2002_2026.xlsx">Serie</a>')?.[1]).toMatch(/Evolucion_efectivos_CCAA.*\.xlsx$/);
  });
  it("reconoce el enlace al PDF de traspasos a comunidades aunque cambien la fecha o el año final", () => {
    const traspasos = fuentesDe("2026-12-30").find((f) => f.id === "mpt-traspasos");
    const html2026 = '<a href="/content/dam/mpt/politica-territorial/autonomica/traspasos/datos_basicos_xv/10-12-2026-actualización/26-12-10%20Web3_Traspasos-aprobadosCCAA-1978_2026.pdf">Traspasos</a>';
    const html2027 = '<a href="/content/dam/mpt/politica-territorial/autonomica/traspasos/datos_basicos_xvi/15-03-2027/27-03-15%20Web3_Traspasos_aprobadosCCAA-1978_2027.pdf">Traspasos</a>';
    expect(traspasos.enlace.exec(html2026)?.[1]).toMatch(/Traspasos-aprobadosCCAA-1978_2026\.pdf$/);
    expect(traspasos.enlace.exec(html2027)?.[1]).toMatch(/Traspasos_aprobadosCCAA-1978_2027\.pdf$/);
  });
  it("ninguna familia se queda un día sin nada, ni suelta lo viejo antes de que tenga que estar lo nuevo", () => {
    const todas = PERIODOS.map((p) => p.familia);
    for (const p of PERIODOS) expect(p.sigue, p.familia).toBeGreaterThanOrEqual(p.tarda - p.empieza);
    // Los fallos se juntan y se miran una vez: miles de `expect` sueltos tardan mucho con el servidor cargado.
    const mal = [];
    for (const dia of dias) {
      const hoy = ids(dia), de = hoy.map(familia);
      if (new Set(hoy).size !== hoy.length) mal.push(`${dia}: hay repetidas`);
      for (const f of todas) {
        const n = de.filter((x) => x === f).length;
        if (n < 1 || n > 3) mal.push(`${f}, ${dia}: ${n}`);
      }
    }
    expect(mal).toEqual([]);
  });
  it("está completa y sin claves en las direcciones, hoy y dentro de un año", () => {
    for (const f of [...fuentesDe("2026-12-29"), ...fuentesDe("2027-12-29")]) {
      expect(f.id).toMatch(/^[a-z0-9-]+$/);
      for (const campo of ["nombre", "organismo", "condiciones"]) expect(f[campo], `${f.id}: ${campo}`).toBeTruthy();
      expect(f.usa === null || f.usa.startsWith("/"), f.id).toBe(true);
      expect(["json", "csv", "texto", "html", "pdf", "zip", "xls"]).toContain(f.tipo);
      const url = new URL(f.url ?? f.pagina);
      expect(url.protocol).toBe("https:");
      expect(url.username + url.password).toBe("");
      expect([...url.searchParams.keys()].join(" ")).not.toMatch(/key|token|clave|secret/i);
      if (f.pagina) {
        if (Array.isArray(f.enlace)) {
          expect(f.enlace.length, f.id).toBeGreaterThan(0);
          for (const e of f.enlace) expect(e, f.id).toBeInstanceOf(RegExp);
        } else expect(f.enlace ?? f.formulario ?? f.prepara, f.id).toBeInstanceOf(f.enlace ? RegExp : Function);
      }
    }
  });
});
