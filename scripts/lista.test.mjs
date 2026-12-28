import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { enCorto, finDe, lista } from "./lista.mjs";

const { fuentes } = JSON.parse(readFileSync("src/data/fuentes.json", "utf8"));
const lee = (nombre) => JSON.parse(readFileSync(`public/data/${nombre}.json`, "utf8"));
const datosDe = (l) => l.temas.flatMap((t) => t.datos);

describe("las fechas", () => {
  it("el último día de cada periodo", () => {
    expect(["2026", "2026-Q3", "2026-02", "2026-W53", "2026-12-22"].map(finDe)).toEqual(["2026-12-31", "2026-09-30", "2026-02-28", "2027-01-03", "2026-12-22"]);
  });
  it("en corto", () => {
    expect(["2026", "2026-Q3", "2026-11", "2026-12-02"].map(enCorto)).toEqual(["2026", "3.º trim. 2026", "nov 2026", "2 dic 2026"]);
  });
});

describe("la lista de todos los datos", () => {
  const publicada = lista(lee);
  const datos = datosDe(publicada);

  it("tiene todas las fuentes que se graban, y ningún dato repetido", () => {
    const suyas = new Set(datos.flatMap((d) => d.fuentes));
    expect(fuentes.map((f) => f.id).filter((id) => !suyas.has(id))).toEqual([]);
    expect([...suyas].filter((id) => !fuentes.some((f) => f.id === id))).toEqual([]);
    expect(new Set(datos.map((d) => d.id)).size).toBe(datos.length);
  });

  it("cada dato lleva su cifra, quién lo publica y una página de esta web", () => {
    for (const d of datos) {
      expect(d.cifra, d.id).toMatch(/\d/);
      expect(`${d.cifra} ${d.fecha} ${d.unidad}`, d.id).not.toMatch(/NaN|undefined|null|Infinity/);
      expect(d.quien, d.id).not.toBe("");
      expect(d.ruta, d.id).toMatch(/^\/[a-z]/);
    }
  });

  it("dice que un dato está parado cuando pasa de su plazo, y solo entonces", () => {
    const con = (until) => datosDe(lista((n) => (n === "trafico" ? { ...lee(n), until } : lee(n)))).find((d) => d.id === "trafico");
    const { noche } = lee("cambios").noches[0];
    const antes = (dias) => new Date(Date.parse(noche) - dias * 86_400_000).toISOString().slice(0, 10);
    expect(con(antes(3)).parada).toBeUndefined();
    expect(con(antes(20)).parada).toMatchObject({ dias: 20 });
  });
});
