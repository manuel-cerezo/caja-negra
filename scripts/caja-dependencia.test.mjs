import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { COMUNIDADES } from "./caja-comun.mjs";
import { dependencia, leerDependencia, leerDependenciaPdf } from "./caja-dependencia.mjs";

const celda = (ref, v) => (typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="str"><v>${v}</v></c>`);
const fila = (n, celdas) => `<row r="${n}">${Object.entries(celdas).map(([col, v]) => celda(`${col}${n}`, v)).join("")}</row>`;

/** Construye un Excel sintético del informe mensual del SAAD con las 19 comunidades y Total Nacional. */
function saadXlsx({ fecha = "Situación a 30 de noviembre de 2026", diasAnd = 250, rotaSuma = false } = {}) {
  const todos = [...COMUNIDADES, "Total Nacional"];
  const n = COMUNIDADES.length;
  const mul = (lugar, v) => (lugar === "Total Nacional" ? v * n : v);
  const filasDe = (haz) => fila(5, { B: fecha }) + todos.map((l, i) => fila(10 + i, { B: l, ...haz(l) })).join("");
  const hojas = {
    "21solsaad": filasDe((l) => ({ D: mul(l, 100) })),
    "31dictsaad": filasDe((l) => ({ D: mul(l, 100), H: mul(l, 90), K: mul(l, 20), N: mul(l, 30), Q: mul(l, 30), T: mul(l, 80), W: mul(l, 10) })),
    "41benpresaad": filasDe((l) => ({
      D: mul(l, 70),
      F: mul(l, 5), H: mul(l, 20), J: mul(l, 15), L: mul(l, 5), N: mul(l, 10), P: mul(l, 10), R: mul(l, 25), T: mul(l, 2),
      V: mul(l, rotaSuma && l === "Total Nacional" ? 99 : 92),
    })),
    "10pendResol": filasDe((l) => ({ C: mul(l, 10), H: mul(l, 4) })),
    "10pendPrest": filasDe((l) => ({ C: mul(l, 10), H: mul(l, 6) })),
    "12BenefEfect": filasDe((l) => ({ D: mul(l, 70), F: mul(l, 65), I: mul(l, 5), P: mul(l, 2) })),
    "9TiempoEspera": filasDe((l) => ({ D: mul(l, 10), E: 120, H: 40, K: l === "Andalucía" ? diasAnd : 180 })),
    EVO:
      fila(7, { D: "31/12/2021", E: "31/12/2022", F: "31/12/2023", G: "31/12/2024", H: "31/12/2025", I: "30/11/2026" }) +
      fila(9, { B: "Solicitudes", D: 1500, E: 1600, F: 1700, G: 1750, H: 1800, I: 1900 }) +
      fila(10, { B: "Resoluciones de grado", D: 1350, E: 1450, F: 1550, G: 1600, H: 1650, I: 1710 }) +
      fila(12, { B: "Personas beneficiarias con derecho", D: 1100, E: 1200, F: 1300, G: 1350, H: 1400, I: 1520 }) +
      fila(16, { B: "Personas beneficiarias con prestación", D: 950, E: 1050, F: 1150, G: 1200, H: 1260, I: 1330 }) +
      fila(20, { B: "Lista de espera", D: 150, E: 150, F: 150, G: 150, H: 140, I: 190 }) +
      fila(28, { B: "Prestaciones", D: 1200, E: 1350, F: 1500, G: 1600, H: 1700, I: 1748 }),
  };
  const nombres = Object.keys(hojas);
  return zipSync({
    "xl/workbook.xml": strToU8(`<workbook><sheets>${nombres.map((nombre, i) => `<sheet name="${nombre}" r:id="r${i + 1}"/>`).join("")}</sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<Relationships>${nombres.map((_, i) => `<Relationship Id="r${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`),
    "xl/sharedStrings.xml": strToU8("<sst/>"),
    ...Object.fromEntries(nombres.map((nombre, i) => [`xl/worksheets/sheet${i + 1}.xml`, strToU8(`<worksheet><sheetData>${hojas[nombre]}</sheetData></worksheet>`)])),
  });
}

describe("dependencia (SAAD)", () => {
  it("lee el informe mensual, cuadra las tres fases de espera y deja los huecos en null", () => {
    const r = leerDependencia(saadXlsx({ diasAnd: "-" }));
    expect(r.hasta).toBe("2026-11");
    expect(r.comunidades).toHaveLength(19);
    expect(r.total).toMatchObject({ solicitudes: 1900, pendValoracion: 190, pendPia: 190, sinEfectiva: 95, atendidas: 1235, prestaciones: 1748, diasTotal: 180 });
    expect(r.comunidades.find((c) => c.lugar === "Andalucía").diasTotal).toBeNull();
    expect(() => leerDependencia(saadXlsx({ rotaSuma: true }))).toThrow(/no suman el total/);
  });

  it("monta la página juntando el pasado con lo grabado sin convertir huecos en cero", () => {
    const antes = { "2009-12": [1000, 400, 500, 100, 200, null], "2025-12": [1800, 1260, 1700, 150, 140, 80] };
    const p = dependencia([saadXlsx()], antes);
    expect(p.hasta).toBe("2026-11");
    expect(p.cifras.map((c) => c.valor)).toEqual([1900, 475, 1235]);
    const [, espera] = p.graficos;
    expect(espera.periodos[0]).toBe("2009-12");
    expect(espera.periodos.at(-1)).toBe("2026-11");
    // Fase 3 («sin prestación efectiva») es null antes de 2023, nunca 0.
    expect(espera.series[2].valores[0]).toBeNull();
    expect(espera.series[2].valores.at(-2)).toBe(80);
    expect(espera.series[2].valores.at(-1)).toBe(95);
  });

  it("los PDF anteriores a expedientes en vigor (2008) devuelven null y los de 2009-2011 se leen", () => {
    const pag = (...lineas) => ({ texts: lineas.map((str, y) => ({ str, x0: 0, y1: y * 10 })) });
    expect(leerDependenciaPdf([pag("Situación a 1 de Diciembre de 2008"), pag("Solicitudes acumuladas")])).toBeNull();
    const ok = leerDependenciaPdf([
      pag("Situación a 1 de Diciembre de 2009."),
      pag("2. INFORMACIÓN INCORPORADA AL SISAAD SOBRE EXPEDIENTES EN VIGOR"),
      pag("2.4. DICTÁMENES", "1.082.414 965.790 717.044 440.736 276.308"),
      pag("2.7. PERSONAS BENEFICIARIAS Y PRESTACIONES", "520.736 463.303 266.398"),
    ]);
    expect(ok).toEqual({ periodo: "2009-12", serie: [1082414, 463303, 520736, 116624, 253741, null] });
  });

  it("el fichero publicado cuadra por comunidades, fases y tipos de prestación", () => {
    const d = JSON.parse(readFileSync("public/data/caja/dependencia.json", "utf8"));
    const col = (t, id) => t.columnas.findIndex((c) => c.id === id);
    const [porComunidad, seisMeses, tipos] = d.tablas;
    expect(porComunidad.filas).toHaveLength(19);
    expect(seisMeses.filas).toHaveLength(19);
    expect(tipos.filas).toHaveLength(8);
    const sumaCol = (t, id) => t.filas.reduce((s, f) => s + f[col(t, id)], 0);
    expect(sumaCol(porComunidad, "solicitudes")).toBe(d.cifras[0].valor);
    expect(sumaCol(porComunidad, "valoracion") + sumaCol(porComunidad, "pia") + sumaCol(porComunidad, "efectiva")).toBe(d.cifras[1].valor);
    expect(sumaCol(porComunidad, "atendidas")).toBe(d.cifras[2].valor);
    expect(sumaCol(tipos, "n")).toBe(tipos.pie[1]);
    // El gráfico de espera empieza en 2009 y conserva null en la fase 3 antes de 2023.
    expect(d.graficos[1].periodos[0]).toBe("2009-12");
    expect(d.graficos[1].series[2].valores[0]).toBeNull();
  });
});
