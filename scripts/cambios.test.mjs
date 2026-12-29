import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { familia, periodosDe } from "./caja-grabado.mjs";
import { cuando, deQueEs, decimalesPara, enClaro, enlaces, indice, lugarSismo, noche, porFuente, resumen } from "./cambios.mjs";

const { fuentes } = JSON.parse(readFileSync("src/data/fuentes.json", "utf8"));

describe("en palabras", () => {
  it("las fechas de cada fuente", () => {
    expect(["2026-T3", "2026M11", "202611", "2026-S44", "2026-12-26 11:32:17", "2025-2026", "2026"].map(cuando)).toEqual(["3.er trimestre de 2026", "noviembre de 2026", "noviembre de 2026", "semana 44 de 2026", "26 de diciembre de 2026, 11:32", "curso 2025-2026", "2026"]);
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
    expect(deQueEs("siiu-matriculados", { clave: "Complutense de Madrid · Grado · Ambos sexos · Total · 2025-2026", periodo: "2025-2026" })).toEqual({ que: "Complutense de Madrid, Grado", periodo: "curso 2025-2026" });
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

  it("una fuente recién añadida va aparte hasta la noche siguiente", () => {
    const con = { ...datos, fuentes: { ...datos.fuentes, "ine-pib": { estado: "primera" } } };
    expect(noche(con, fuentes).indice).toEqual({ ...noche(datos, fuentes).indice, nuevas: 1 });
  });

  it("el índice va de lo más nuevo a lo más viejo, y separa lo de antes de grabar", () => {
    const una = noche(datos, fuentes).indice;
    const r = indice([{ ...una, noche: "2026-12-27", movidas: [] }, una], [{ noche: "2026-12-16", id: "ine-ipc", n: 2, principal: {} }]);
    expect(r).toMatchObject({ desde: "2026-12-27", cuantas: 2, veces: { "ign-terremotos": 1, "ine-ipc": 1 } });
    expect(r.noches.map((n) => n.noche)).toEqual(["2026-12-28", "2026-12-27"]);
    expect(r.correcciones.map((c) => [c.noche, c.anterior])).toEqual([["2026-12-28", undefined], ["2026-12-16", true]]);
  });
});

describe("el cambio de año", () => {
  const cambio = (ahora) => ({ tipo: "corregida", clave: "Gràcia · 1 · NO2 · 2026-12-30", columna: "1 h", periodo: "2026-12-30", antes: 5, ahora });
  const grabadas = {
    "cat-aire": { estado: "corregida", huella: "vieja", recuentos: { corregida: 1 }, cambios: [cambio(6)] }, "cat-aire-2027-01": { estado: "con datos nuevos", recuentos: { nueva: 9 }, cambios: [] },
    "euskadi-aire": { estado: "igual" }, "euskadi-aire-2027": { estado: "aún no" }, "effis-semanas": { estado: "igual" }, "effis-semanas-2027": { estado: "primera" },
    "sepe-paro-2026": { estado: "con datos nuevos", recuentos: { nueva: 8132 }, cambios: [] }, "sepe-paro-2027": { estado: "aún no" },
  };
  it("los periodos de una fuente cuentan como una, y lo que aún no ha salido no es un fallo", () => {
    const { indice: i, detalle } = noche({ noche: "2027-02-02", fuentes: grabadas }, fuentes, new Map([["cat-aire-2027-01", { direccion: "https://x/enero" }]]));
    expect(i.total).toBe(5);
    expect(i.movidas.map((m) => [m.id, m.estado, m.texto])).toEqual([
      ["cat-aire", "corregida", "1 medida ya publicada cambia. 9 días de medidas nuevos."], ["sepe-paro-antes", "con datos nuevos", "8.132 datos nuevos."],
    ]);
    expect(detalle.fuentes["cat-aire"]).toMatchObject({ n: 1, huella: "vieja" });
    expect(detalle.fuentes["cat-aire"].enlace).toBeUndefined();
  });
  it("una corrección del periodo nuevo enlaza su fichero", () => {
    const { detalle } = noche({ noche: "2027-02-02", fuentes: { "cat-aire": { estado: "igual" }, "cat-aire-2027-01": grabadas["cat-aire"] } }, fuentes, new Map([["cat-aire-2027-01", { direccion: "https://x/enero" }]]));
    expect(detalle.fuentes["cat-aire"].enlace).toBe("https://x/enero");
  });
  it("si no se pide aún el año nuevo, el último es el de siempre", () => {
    expect(Object.keys(porFuente({ "sepe-paro-2025": { estado: "igual" }, "sepe-paro-2026": { estado: "igual" } }))).toEqual(["sepe-paro-antes", "sepe-paro"]);
  });
  it("el original es el del periodo más nuevo, y todas las fuentes de la web se llaman como su familia", () => {
    const l = (fuente, mas) => [fuente, { fuente, direccion: `https://x/${fuente}`, ...mas }];
    const ultimos = new Map([l("cat-aire-2027-02"), l("cat-aire"), l("cat-aire-2027-01"), l("sepe-paro-2026"), l("sepe-paro-2025"), l("interior-delitos-2026-t4", { pagina: "https://x/pagina" }), l("ine-ipc")]);
    expect(enlaces(ultimos)).toEqual({ "cat-aire": "https://x/cat-aire-2027-02", "interior-delitos": "https://x/pagina", "sepe-paro": "https://x/sepe-paro-2026", "sepe-paro-antes": "https://x/sepe-paro-2025" });
    expect(periodosDe("cat-aire", ultimos).map((x) => x.fuente)).toEqual(["cat-aire", "cat-aire-2027-01", "cat-aire-2027-02"]);
    for (const f of fuentes) expect(familia(f.id)).toBe(f.id);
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
