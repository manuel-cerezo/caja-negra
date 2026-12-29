import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { PROVINCIAS } from "./caja.mjs";
import { leerAvanceMensual, leerAvanceProvincial, leerPensionistas, mesEnPalabras, pensiones, provinciaDe } from "./caja-pensiones.mjs";

const celda = (ref, v) => (v === null || v === undefined ? "" : typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="str"><v>${v}</v></c>`);
const fila = (n, vals) => `<row r="${n}">${vals.map((v, i) => celda(`${"ABCDEFGHIJ"[i]}${n}`, v)).join("")}</row>`;
function libro(hojas) {
  const entradas = Object.entries(hojas);
  return zipSync({
    "xl/workbook.xml": strToU8(`<workbook><sheets>${entradas.map(([name], i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join("")}</sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<Relationships>${entradas.map((_, i) => `<Relationship Id="r${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`),
    "xl/sharedStrings.xml": strToU8("<sst/>"),
    ...Object.fromEntries(entradas.map(([, filas], i) => [`xl/worksheets/sheet${i + 1}.xml`, strToU8(`<worksheet><sheetData>${filas.map((f, j) => fila(j + 1, f)).join("")}</sheetData></worksheet>`)])),
  });
}

function avanceProvincialSintetico({ mes = "1 DE DICIEMBRE DE 2026", quitar = 0, descuadre = 0 } = {}) {
  const provs = PROVINCIAS.slice(0, 52 - quitar);
  const p1 = [["NÚMERO"], [], [mes], [], ["COMUNIDADES"], ["", "Número"], ["ANDALUCÍA", 999, 1000, 999000, 999, 1500, 1498500, 999, 900, 899100]];
  const p2 = [["NÚMERO"], [], [mes], [], ["COMUNIDADES"], ["", "Número"], ["ANDALUCÍA", 999, 500, 499500, 999, 800, 799200, 4995, 1100, 5494500]];
  const p3 = [["EVOLUCIÓN"], [], [mes], [], ["COMUNIDADES"], ["", "Número"]];
  provs.forEach((p, i) => {
    const n = 100 + i;
    p1.push([p, n, 1200, n * 1200, n * 6, 1600, n * 6 * 1600, n * 2, 950, n * 2 * 950]);
    p2.push([p, Math.round(n * 0.3), 550, Math.round(n * 0.3) * 550, Math.round(n * 0.1), 820, Math.round(n * 0.1) * 820, n * 9 + Math.round(n * 0.3) + Math.round(n * 0.1), 1380 + i, (n * 9) * (1380 + i)]);
    p3.push([p, n * 9, 0.02, 0.015, 1380 + i, 1, 0.047, n * 9 * 1380, 0.02, 0.062]);
  });
  const tot = (arr, col) => arr.slice(7).reduce((s, r) => s + r[col], 0);
  p1.push(["TOTAL", tot(p1, 1) + descuadre, 1200, tot(p1, 3), tot(p1, 4), 1600, tot(p1, 6), tot(p1, 7), 950, tot(p1, 9)]);
  p2.push(["TOTAL", tot(p2, 1), 550, tot(p2, 3), tot(p2, 4), 820, tot(p2, 6), tot(p2, 7), 1400, tot(p2, 9)]);
  p3.push(["TOTAL", tot(p2, 7), 1, 0.015, 1400, 1, 0.047, tot(p2, 9), 1, 0.062]);
  return libro({ "Página 1": p1, "Página 2": p2, "Página 3": p3 });
}

function avanceMensualSintetico({ ultimoMes = "Dic" } = {}) {
  const meses = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  const idx = meses.indexOf(ultimoMes);
  const bloque = (base) => [
    ["TÍTULO"], [], [], ["PERIODO"],
    ...Array.from({ length: 10 }, (_, i) => [2016 + i, "", base, base + 200, base - 200, base - 400, base - 300, base + 50]),
    ...meses.map((m, i) => [i ? "" : 2025, m, base + 10, base + 210, base - 190, base - 390, base - 290, base + 60]),
    ...meses.slice(0, idx + 1).map((m, i) => [i ? "" : 2026, m, base + 20, base + 220, base - 180, base - 380, base - 280, base + 70]),
    ["", "", "% de variación anual"],
    ...meses.slice(0, idx + 1).map((m, i) => [i ? "" : 2026, m, 3.6, 4.5, 4.3, 5.3, 5.5, 4.7]),
  ];
  return libro({ "Nº Pens. Clases": bloque(1000), "P. Media €": bloque(1300), "Importe €": bloque(10000) });
}

function pensionistasSintetico({ mes = "1 DE NOVIEMBRE DE 2026", descuadre = 0 } = {}) {
  const princ = [[`PENSIONISTAS EN ALTA A ${mes}`], [], ["COMUNIDAD"], ["", "Número"]];
  const sumaPtas = PROVINCIAS.reduce((s, _, i) => s + 1000 + i, 0);
  princ.push(["TOTAL", sumaPtas + descuadre, 1525, 1.11, 72.2]);
  princ.push(["ANDALUCÍA", 999999, 1368, 1.1, 70.6]);
  PROVINCIAS.forEach((p, i) => princ.push([p, 1000 + i, 1500 + i, 1.1 + (i % 5) * 0.01, 72 + (i % 4) * 0.3]));
  const pnes = [
    ["SERIE HISTÓRICA"], [], ["AÑO", "MES", "PENSIONISTAS", "PENSIONES", "RATIO"],
    ...Array.from({ length: 20 }, (_, i) => [2006 + i, "Diciembre", 7_500_000 + i * 100_000, 8_200_000 + i * 110_000, 1.1]),
    [2026, "Noviembre", 9_555_064, 10_568_107, 1.106],
  ];
  return libro({ "Principales datos": princ, "Pnes y ptas": pnes, "Resumen de datos": [["RESUMEN"]] });
}

describe("nombres y fechas de la Seguridad Social", () => {
  it("traduce las provincias y separa los subtotales de comunidad", () => {
    expect(["Araba/Álava", "ASTURIAS (Principado de)", "ILLES BALEARS", "BALEARS (ILLES)", "Coruña (A)", "S.C.Tenerife", "Palmas (Las)", "RIOJA (LA)", "TOTAL"].map(provinciaDe)).toEqual([
      "Álava", "Asturias", "Islas Baleares", "Islas Baleares", "A Coruña", "Santa Cruz de Tenerife", "Las Palmas", "La Rioja", "TOTAL",
    ]);
    expect(["ANDALUCÍA", "PAÍS VASCO", "C. VALENCIANA", "(*) Nota", ""].map(provinciaDe)).toEqual([null, null, null, null, null]);
  });

  it("escribe el mes de referencia en palabras", () => {
    expect(mesEnPalabras("2026-12")).toBe("diciembre de 2026");
    expect(mesEnPalabras("2026-11")).toBe("noviembre de 2026");
  });
});

describe("lectura y validación de los libros", () => {
  it("construye la página completa y comprueba que provincias y meses cuadran", () => {
    const r = pensiones(avanceProvincialSintetico(), avanceMensualSintetico(), pensionistasSintetico());
    expect(r.hasta).toBe("2026-12");
    expect(r.cifras).toHaveLength(3);
    expect(r.cifras[2].texto).toContain("noviembre de 2026");
    expect(r.graficos.map((g) => [g.titulo, g.periodos[0], g.periodos.at(-1)])).toEqual([
      ["Pensión media, año a año", "2016", "2026"],
      ["Pensión media, mes a mes", "2025-01", "2026-12"],
      ["Pensiones y pensionistas desde 2006", "2006", "2026"],
    ]);
    expect(r.tablas.map((t) => t.filas.length)).toEqual([5, 52, 52]);
  });

  it("rechaza ficheros incompletos, descuadrados o de distinto mes", () => {
    expect(() => leerAvanceProvincial(avanceProvincialSintetico({ quitar: 2 }))).toThrow("50 provincias");
    expect(() => leerAvanceProvincial(avanceProvincialSintetico({ descuadre: 500 }))).toThrow("no suman el total");
    expect(() => leerPensionistas(pensionistasSintetico({ descuadre: 500 }))).toThrow("no suman el total");
    expect(() => pensiones(avanceProvincialSintetico(), avanceMensualSintetico({ ultimoMes: "Nov" }), pensionistasSintetico())).toThrow("no son del mismo mes");
    expect(() => leerAvanceMensual(libro({ "Nº Pens. Clases": [["x"]] }))).toThrow("no trae sus hojas");
  });
});

describe("lo publicado en public/data/caja/pensiones.json", () => {
  const publicada = JSON.parse(readFileSync("public/data/caja/pensiones.json", "utf8"));

  it("cuadran las 52 provincias, las 5 clases y la distinción pensiones/pensionistas", () => {
    const [clases, provs, ptas] = publicada.tablas;
    expect(clases.filas).toHaveLength(5);
    expect(provs.filas).toHaveLength(52);
    expect(ptas.filas).toHaveLength(52);
    const totalPensiones = publicada.cifras[1].valor;
    const totalPensionistas = publicada.cifras[2].valor;
    expect(totalPensiones).toBeGreaterThan(totalPensionistas);
    expect(clases.filas.reduce((s, f) => s + f[1], 0)).toBe(totalPensiones);
    expect(provs.filas.reduce((s, f) => s + f[6], 0)).toBe(totalPensiones);
    expect(ptas.filas.reduce((s, f) => s + f[2], 0)).toBe(totalPensionistas);
    expect(publicada.graficos[2].periodos[0]).toBe("2006");
  });
});
