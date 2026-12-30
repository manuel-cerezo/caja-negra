import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lista } from "../../scripts/lista.mjs";
import type { Cambios, Noche } from "./api/caja";
import { antesAhora, CAPAS, comparada, cuandoFue, deQue, esRomano, estadoDe, estadoDeVarias, fuentes, fuentesDe, TEMAS, titular, vistazo } from "./caja";
import { cambioTextos } from "./cajaSeo";
import { cambiosFeed } from "./cambiosFeed";
import { MAX_TITLE } from "./pagesSeo";

const read = (file: string) => JSON.parse(readFileSync(`public/data/${file}`, "utf8"));
const cambios: Cambios = read("cambios.json");
const noche: Noche = {
  noche: "2026-12-28",
  total: 50,
  movidas: [
    { id: "ign-terremotos", estado: "corregida", texto: "", n: 1 },
    { id: "carburantes", estado: "con datos nuevos", texto: "" },
    { id: "ss-afiliados", estado: "sin respuesta", texto: "" },
  ],
};

describe("las fuentes", () => {
  it("son ochenta y cuatro, cada una en un solo tema y con sus condiciones", () => {
    expect(fuentes).toHaveLength(84);
    expect(TEMAS.flatMap(([, ids]) => ids).sort()).toEqual(fuentes.map((f) => f.id).sort());
    for (const f of fuentes) for (const url of [f.condiciones, f.enlace]) expect(url, f.id).toMatch(/^https?:\/\//);
  });

  it("se encuentran por la página que las enseña, con o sin ancla", () => {
    expect(fuentesDe("/terremotos").map((f) => f.id)).toEqual(["ign-terremotos"]);
    expect(fuentesDe("/embalses/").map((f) => f.id)).toContain("miteco-embalses");
  });
});

describe("lo que cambió anoche, en palabras", () => {
  it("el titular cuenta las cifras ya publicadas que cambian, no lo nuevo", () => {
    expect(titular(noche, "anoche")).toBe("Anoche cambió una cifra ya publicada");
    expect(titular({ ...noche, movidas: noche.movidas.slice(1) }, "anoche")).toBe("Anoche no cambió ninguna cifra ya publicada");
    expect(titular({ ...noche, movidas: [{ ...noche.movidas[0], n: 1200 }] }, "anoche")).toBe("Anoche cambiaron 1.200 cifras ya publicadas");
    expect(vistazo(noche)).toBe("De 50 fuentes, 47 dicen lo mismo que la noche anterior, 2 traen algo distinto y 1 no respondió.");
    // Las recién añadidas se dicen: si no, la cuenta no cuadra con las que se miran cada noche.
    expect(vistazo({ ...noche, total: 48, nuevas: 6 })).toBe("De 54 fuentes, 45 dicen lo mismo que la noche anterior, 2 traen algo distinto, 1 no respondió y 6 son nuevas y aún no se pueden comparar.");
  });

  it("«anoche» solo si fue anoche: si el servidor se para, dice el día", () => {
    expect(cuandoFue("2026-12-28", "2026-12-28")).toBe("anoche");
    expect(cuandoFue("2026-12-28", "2026-12-29")).toBe("anoche");
    expect(cuandoFue("2026-12-28", "2026-12-31")).toBe("el 28 de diciembre");
  });

  it("el estado de varias fuentes es el que más dice", () => {
    expect(estadoDe(noche, "ine-ipc")).toBe("igual");
    expect(estadoDeVarias(noche, ["ine-ipc", "carburantes", "ign-terremotos"])).toBe("corregida");
    expect(estadoDeVarias(noche, [])).toBeNull();
  });

  it("una fuente recién llegada no se compara hasta su segunda noche", () => {
    const nueva = fuentes.find((f) => f.desde)!;
    expect(comparada({ ...noche, noche: nueva.desde! }, nueva)).toBe(false);
    const siguiente = new Date(Date.parse(nueva.desde!) + 86_400_000).toISOString().slice(0, 10);
    expect(comparada({ ...noche, noche: siguiente }, nueva)).toBe(true);
    expect(comparada(noche, fuentes.find((f) => f.id === "carburantes")!)).toBe(true);
  });

  it("antes y ahora", () => {
    const base = { que: "", periodo: null, antes: "8.069", ahora: "8.297" };
    expect(antesAhora({ ...base, tipo: "corregida", unidad: "%" })).toBe("Antes 8.069 %, ahora 8.297 %");
    expect(antesAhora({ ...base, tipo: "borrada", ahora: null })).toBe("Antes 8.069, ahora en blanco");
    expect(antesAhora({ ...base, tipo: "desaparece", ahora: null })).toBe("Antes 8.069, ahora ya no sale");
    expect(deQue(base, "ine-defunciones")).toBe(fuentes.find((f) => f.id === "ine-defunciones")!.nombre);
    expect(["III", "II-III", "3"].map(esRomano)).toEqual([true, true, false]);
  });

  it("cada cambio tiene un título que cabe en el buscador", () => {
    for (const c of cambios.correcciones) {
      const { titulo, descripcion } = cambioTextos(c.principal, c.id, c.noche);
      expect(titulo.length, titulo).toBeLessThan(MAX_TITLE);
      expect(descripcion).toMatch(/^Antes .+, ahora .+\. Fuente: /);
    }
  });
});

it("cada capa que tenía el mapa lleva a una página", () => {
  const rutas = lista((name) => read(`${name}.json`)).temas.flatMap((t) => t.datos).map((d) => d.ruta.replace(/#.*/, ""));
  for (const ruta of Object.values(CAPAS)) expect(rutas).toContain(ruta);
});

describe("el RSS de los cambios", () => {
  const xml = cambiosFeed(cambios, { siteUrl: "https://ejemplo.es" });

  it("lleva una entrada por corrección, con su página", () => {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    const items = [...doc.querySelectorAll("item")];
    expect(items).toHaveLength(Math.min(50, cambios.correcciones.length));
    const [{ noche, id }] = cambios.correcciones;
    expect(items[0].querySelector("link")?.textContent).toBe(`https://ejemplo.es/cambios/${noche}/${id}`);
    expect(items[0].querySelector("title")?.textContent).toMatch(/: antes .+, ahora /);
  });
});
