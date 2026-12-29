import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLAZO, parada, enCorto, finDe, lista, pasaDePlazo } from "./lista.mjs";

const { fuentes } = JSON.parse(readFileSync("src/data/fuentes.json", "utf8"));
const lee = (nombre) => JSON.parse(readFileSync(`public/data/${nombre}.json`, "utf8"));
const datosDe = (l) => l.temas.flatMap((t) => t.datos);

describe("las fechas", () => {
  it("el último día de cada periodo", () => {
    expect(["2026", "2025-2026", "2026-Q3", "2026-02", "2026-W53", "2026-12-22"].map(finDe)).toEqual(["2026-12-31", "2026-07-31", "2026-09-30", "2026-02-28", "2027-01-03", "2026-12-22"]);
  });
  it("en corto", () => {
    expect(["2026", "2025-2026", "2026-Q3", "2026-11", "2026-12-02"].map(enCorto)).toEqual(["2026", "2025-2026", "3.º trim. 2026", "nov 2026", "2 dic 2026"]);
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

  it("cuenta el motivo solo si se quedó donde sabemos", () => {
    expect(parada("trafico", "2026-12-16", "2026-12-20")).toBeNull();
    expect(parada("trafico", "2026-12-16", "2026-12-28")).toMatchObject({ desde: "16 de diciembre de 2026", dias: 12, porque: expect.stringMatching(/ciberataque/) });
    expect(parada("subterraneas", "2026-08", "2026-12-28")).toMatchObject({ desde: "agosto de 2026", porque: expect.stringMatching(/17 de septiembre/) });
    expect(parada("trafico", "2027-05-02", "2027-06-01").porque).toBe("No sabemos por qué.");
  });

  it("cuenta el plazo hasta el día que se le diga, y cada plazo es de un dato que existe", () => {
    const en = (hoy) => datosDe(lista(lee, hoy)).filter((d) => d.parada).map((d) => d.id);
    expect(en("2000-01-01")).toEqual([]);
    expect(en("2100-01-01").sort()).toEqual(Object.keys(PLAZO).sort());
  });

  it("una tabla que se cierra pasa de su plazo; el retraso normal, no", () => {
    // La inflación de diciembre de 2025 fue la última de prc_hicp_manr; la de enero salió el 25/02/2026.
    expect(pasaDePlazo("inflacion-ue", "2025-12", "2026-02-25")).toBe(false);
    expect(pasaDePlazo("inflacion-ue", "2025-12", "2026-03-17")).toBe(true);
    expect(pasaDePlazo("pib-ue", "2026-Q3", "2026-12-28")).toBe(false);
    expect(pasaDePlazo("elecciones", "1996", "2026-12-28")).toBe(false);
  });
});
