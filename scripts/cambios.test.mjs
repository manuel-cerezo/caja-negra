import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cuando, decimalesPara, deQueEs, enClaro, indice, lugarSismo, noche, resumen } from "./cambios.mjs";

const { fuentes } = JSON.parse(readFileSync("src/data/fuentes.json", "utf8"));

describe("en palabras", () => {
  it("las fechas de cada fuente", () => {
    expect(["2026-T3", "2026M11", "202611", "2026-S44", "2026-12-26 11:32:17", "2026"].map(cuando)).toEqual(["3.er trimestre de 2026", "noviembre de 2026", "noviembre de 2026", "semana 44 de 2026", "26 de diciembre de 2026, 11:32", "2026"]);
    expect(cuando("Madrid")).toBeNull();
  });

  it("los sitios de los terremotos", () => {
    expect(lugarSismo("SE PRIARANZA DEL BIERZO.LE")).toBe("Priaranza del Bierzo (León)");
    expect(lugarSismo("GOLFO DE CÁDIZ")).toBe("Golfo de Cádiz");
  });

  it("dos cifras distintas nunca se escriben iguales", () => {
    expect(decimalesPara(8069, 8297)).toBe(0);
    expect(decimalesPara(2.41, 2.4)).toBe(2);
    expect(decimalesPara(1234.561, 1234.569)).toBe(2);
    const c = enClaro("ine-ipc", { tipo: "corregida", clave: "x", antes: 1234.561, ahora: 1234.569 });
    expect(c.antes).not.toBe(c.ahora);
  });

  it("de qué es, sin códigos ni la palabra España delante de una comunidad", () => {
    expect(deQueEs("x", { clave: "Nacional · 02 Aragón · 2026-T3", periodo: "2026-T3" })).toEqual({ que: "Aragón", periodo: "3.er trimestre de 2026" });
    expect(deQueEs("ign-terremotos", { clave: "S LA ZUBIA.GR, 2026-12-26 11:32:17", columna: "intensidad", periodo: "2026-12-26" })).toEqual({ que: "Terremoto en La Zubia (Granada): lo que se notó, en una escala del I al XII", periodo: "26 de diciembre de 2026" });
  });

  it("lo que se movió, sin decir nunca que alguien lo ocultó", () => {
    expect(resumen({ estado: "sin respuesta", error: "HTTP 404" })).toBe("No respondió: la dirección del fichero ya no existe. Esa noche queda en blanco.");
    expect(resumen({ estado: "con datos nuevos", recuentos: { nueva: 2, corregida: 1 } }, { nombres: ["hora", "horas", "medida", "medidas"] })).toBe("1 medida ya publicada cambia. 2 horas nuevas.");
  });
});

describe("una noche", () => {
  const cambio = { tipo: "corregida", clave: "S LA ZUBIA.GR, 2026-12-26 11:32:17", columna: "intensidad", periodo: "2026-12-26", antes: "III", ahora: "II-III" };
  const datos = {
    noche: "2026-12-28",
    fuentes: {
      "ine-ipc": { estado: "igual" },
      carburantes: { estado: "con datos nuevos", recuentos: { actualizada: 3 }, cambios: [] },
      "ign-terremotos": { estado: "corregida", con: "2026-12-27", recuentos: { corregida: 1, rellenada: 1, nueva: 5 }, huella: "a", huellaAntes: "b", cambios: [cambio, { ...cambio, tipo: "rellenada", antes: null }] },
      "no-es-nuestra": { estado: "corregida", recuentos: { corregida: 9 }, cambios: [cambio] },
    },
  };

  it("solo cuentan las cifras ya publicadas que cambian: ni lo nuevo ni lo rellenado", () => {
    const { indice: i, detalle } = noche(datos, fuentes);
    expect(i.movidas.map((m) => [m.id, m.n])).toEqual([["ign-terremotos", 1], ["carburantes", undefined]]);
    expect(i.total).toBe(4);
    expect(Object.keys(detalle.fuentes)).toEqual(["ign-terremotos"]);
    expect(detalle.fuentes["ign-terremotos"].cambios).toHaveLength(1);
    expect(detalle.fuentes["ign-terremotos"].rellenadas).toHaveLength(1);
  });

  it("una fuente recién añadida no cuenta hasta la noche siguiente", () => {
    const con = { ...datos, fuentes: { ...datos.fuentes, "ine-pib": { estado: "primera" } } };
    expect(noche(con, fuentes).indice).toEqual(noche(datos, fuentes).indice);
  });

  it("el índice va de lo más nuevo a lo más viejo, y separa lo de antes de grabar", () => {
    const una = noche(datos, fuentes).indice;
    const r = indice([{ ...una, noche: "2026-12-27", movidas: [] }, una], [{ noche: "2026-12-16", id: "ine-ipc", n: 2, principal: {} }]);
    expect(r).toMatchObject({ desde: "2026-12-27", cuantas: 2, veces: { "ign-terremotos": 1, "ine-ipc": 1 } });
    expect(r.noches.map((n) => n.noche)).toEqual(["2026-12-28", "2026-12-27"]);
    expect(r.correcciones.map((c) => [c.noche, c.anterior])).toEqual([["2026-12-28", undefined], ["2026-12-16", true]]);
  });
});

it("cada corrección publicada tiene su detalle, con el mismo cambio delante", () => {
  const { correcciones } = JSON.parse(readFileSync("public/data/cambios.json", "utf8"));
  expect(correcciones.length).toBeGreaterThan(0);
  for (const c of correcciones) {
    const ruta = `public/data/cambios/${c.noche}.json`;
    expect(existsSync(ruta), ruta).toBe(true);
    const { fuentes: suyas } = JSON.parse(readFileSync(ruta, "utf8"));
    expect(suyas[c.id].n, c.id).toBe(c.n);
    expect(suyas[c.id].cambios[0]).toEqual(c.principal);
  }
});
