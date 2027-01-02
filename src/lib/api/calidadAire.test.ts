import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  aireDescription,
  aireTitle,
  colorMedida,
  CRITERIO_INICIAL,
  etiquetaEstado,
  filasDeCriterio,
  formatValorAire,
  puntosEstaciones,
  type CalidadAire,
} from "./calidadAire";

const datos: CalidadAire = JSON.parse(readFileSync("public/data/caja/calidad-aire.json", "utf8"));

describe("calidad del aire (evaluación anual MITECO)", () => {
  it("proyecta las estaciones con coordenadas en Península y Canarias y pone superaciones encima", () => {
    const criterio = datos.criterios.find((c) => c.id === "PM10_VLD")!;
    const filas = filasDeCriterio(datos, criterio.id);
    const puntos = puntosEstaciones(filas, { x: 674, y: 472 });
    expect(puntos.length).toBeGreaterThan(400);
    // El último punto dibujado debe ser la superación (estado "s"), para que quede arriba.
    expect(puntos.at(-1)!.item.estado).toBe("s");
    // Los puntos de Canarias deben quedar dentro del recuadro del inset.
    const canarias = puntos.filter((p) => p.item.estacion.ccaa === "Canarias");
    expect(canarias.length).toBeGreaterThan(15);
    for (const p of canarias) {
      expect(p.x).toBeGreaterThan(670);
      expect(p.y).toBeGreaterThan(470);
    }
  });

  it("usa solo tokens de Savia para colorear estados y nunca mezcla parcial con cumple", () => {
    expect(colorMedida({ estado: "s", valor: 57 }, 35)).toBe("var(--sv-diverging-5)");
    expect(colorMedida({ estado: "d", valor: 41 }, 35)).toBe("var(--sv-diverging-4)");
    expect(colorMedida({ estado: "n", valor: 10 }, 40)).toBe("var(--sv-background)");
    expect(colorMedida({ estado: "c", valor: 5 }, 40)).toBe("var(--sv-ramp-1)");
    expect(colorMedida({ estado: "c", valor: 35 }, 40)).toBe("var(--sv-ramp-4)");
  });

  it("nombra la medición parcial con la marca oficial del Ministerio, sin esconderla", () => {
    expect(etiquetaEstado({ estado: "n", marcaParcial: "b" })).toBe("Medición parcial: por debajo del valor legal");
    expect(etiquetaEstado({ estado: "n", marcaParcial: "a" })).toBe("Medición parcial: por encima del valor legal");
    expect(etiquetaEstado({ estado: "n", marcaParcial: "nc" })).toBe("Medición parcial: el Ministerio no la califica");
    expect(etiquetaEstado({ estado: "n", marcaParcial: null })).toBe("Medición parcial: el Ministerio no la califica");
    expect(etiquetaEstado({ estado: "c", marcaParcial: null })).toBe("Cumple el valor legal");
    const filas = filasDeCriterio(datos, "Pb_VLA");
    const arriba = filas.filter((f) => f.estado === "n" && f.marcaParcial === "a");
    expect(arriba).toHaveLength(3);
    expect(arriba.every((f) => etiquetaEstado(f) === "Medición parcial: por encima del valor legal")).toBe(true);
  });

  it("formatea valores con unidad y escribe títulos y descripciones que aclaran que es año cerrado", () => {
    const no2 = datos.criterios.find((c) => c.id === CRITERIO_INICIAL)!;
    expect(formatValorAire(12.1, no2)).toBe("12,1 µg/m³");
    expect(formatValorAire(null, no2)).toBe("sin dato");
    expect(aireTitle(datos.ano)).toContain("2025");
    expect(aireDescription(datos)).toMatch(/No es el aire de hoy/);
  });
});
