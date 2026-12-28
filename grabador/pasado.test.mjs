import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { guardado, leer, PARTES, traer } from "./pasado.mjs";

const conCarpeta = (f) => async () => { const c = mkdtempSync(join(tmpdir(), "pasado-")); try { await f(c); } finally { rmSync(c, { recursive: true }); } };
const parte = (mas) => ({ fuente: "f", parte: "1", url: "https://a.es/1", tipo: "csv", ...mas });
const rapido = { pausa: 0 };

test("no hay dos partes con el mismo nombre y todas van por https", () => {
  expect(new Set(PARTES.map((p) => `${p.fuente}/${p.parte}`)).size).toBe(PARTES.length);
  for (const p of PARTES) expect(p.url ?? p.paginas(2000, 0)).toMatch(/^https:/);
});

test("cada parte se pide una sola vez, aunque falle; y otra solo si se dice", conCarpeta(async (carpeta) => {
  const pedidas = [];
  const baja = async (url) => { pedidas.push(url); return url.endsWith("2") ? { estado: 404, cuerpo: Buffer.from("no") } : { estado: 200, cuerpo: Buffer.from("a;b\n1;2") }; };
  const partes = [parte(), parte({ parte: "2", url: "https://a.es/2" })];
  expect(await traer({ carpeta, partes, ajustes: rapido, baja })).toEqual({ bien: 1, mal: 1 });
  expect(await traer({ carpeta, partes, ajustes: rapido, baja })).toEqual({ bien: 0, mal: 0 });
  expect(pedidas.length).toBe(2);
  await traer({ carpeta, partes, otraVez: ["f/2"], ajustes: rapido, baja });
  expect(pedidas.slice(2)).toEqual(["https://a.es/2"]);
  const [uno, otro] = guardado(carpeta);
  expect(leer(carpeta, uno).toString()).toBe("a;b\n1;2");
  expect(otro.error).toBe("responde 404");
}));

test("una web que pide calma no recibe más peticiones, y las demás siguen", conCarpeta(async (carpeta) => {
  const pedidas = [];
  const baja = async (url) => { pedidas.push(url); return url.includes("a.es") ? { estado: 429, cuerpo: Buffer.from("") } : { estado: 200, cuerpo: Buffer.from("x;y") }; };
  await traer({ carpeta, partes: [parte(), parte({ parte: "2" }), parte({ parte: "3", url: "https://b.es/3" })], ajustes: rapido, baja });
  expect(pedidas.sort()).toEqual(["https://a.es/1", "https://b.es/3"]);
}));

test("una tabla por páginas se junta entera", conCarpeta(async (carpeta) => {
  const baja = async (url) => { const n = Number(new URL(url).searchParams.get("p")); return { estado: 200, cuerpo: Buffer.from(JSON.stringify({ features: [{ attributes: { n } }], exceededTransferLimit: n < 2 })) }; };
  await traer({ carpeta, partes: [parte({ url: undefined, tipo: "json", paginas: (_, p) => `https://a.es/?p=${p}` })], ajustes: rapido, baja });
  expect(JSON.parse(leer(carpeta, guardado(carpeta)[0]))).toEqual([{ n: 0 }, { n: 1 }, { n: 2 }]);
}));

test("una página web donde tocaban datos no se guarda", conCarpeta(async (carpeta) => {
  await traer({ carpeta, partes: [parte()], ajustes: rapido, baja: async () => ({ estado: 200, cuerpo: Buffer.from("<!DOCTYPE html><html>") }) });
  expect(guardado(carpeta)[0].error).toMatch(/página web/);
}));

test("un 206 vale si trae el fichero entero, y si es un trozo, no", conCarpeta(async (carpeta) => {
  const baja = async (url) => ({ estado: 206, cuerpo: Buffer.from("a;b"), cabeceras: { "content-range": url.endsWith("1") ? "bytes 0-2/3" : "bytes 0-2/9" } });
  await traer({ carpeta, partes: [parte(), parte({ parte: "2", url: "https://a.es/2" })], ajustes: rapido, baja });
  expect(guardado(carpeta).map((l) => l.error)).toEqual([undefined, "responde 206"]);
}));
