import { describe, expect, it } from "vitest";
import { emisionesGei } from "./caja-emisiones.mjs";

const ANIOS = Array.from({ length: 20 }, (_, i) => 1990 + i);
const VACIO = () => ANIOS.map(() => 0);

/** Extracto mínimo e inventado (datos ficticios) para probar la página. */
function extracto(edicion, { sin = 1, lulu = 1, potCH4 = 28, publicacion = "2026-03-12" } = {}) {
  const serie = (base) => ANIOS.map((_, i) => Math.round(base * (1 + i * 0.01) * 10) / 10);
  const energia = serie(100000 * sin), industria = serie(20000 * sin), agricultura = serie(10000 * sin), residuos = serie(5000 * sin), lulucf = ANIOS.map((_, i) => Math.round(-30000 * lulu * (1 + i * 0.01) * 10) / 10);
  const gases = {
    CO2: energia.map((v, i) => Math.round((v + industria[i]) * 10) / 10),
    CH4: agricultura.map((v, i) => Math.round((v * 0.4 + residuos[i] * 0.1) * 10) / 10),
    N2O: agricultura.map((v, i) => Math.round((v * 0.3) * 10) / 10),
    SF6: serie(1), "HFC-134a": serie(2), "HFC-125": serie(3), "HFC-143a": serie(4),
    "HFC-32": serie(5), "PFC-14": serie(6), "HFC-PFC": serie(7),
  };
  return {
    version: 1, edicion, publicacion,
    anios: [...ANIOS], unidad: "kt CO2-eq",
    sectores: [
      { codigo: 1, nombre: "Energía", seccion: "INV", co2eq: energia },
      { codigo: 2, nombre: "Procesos industriales", seccion: "INV", co2eq: industria },
      { codigo: 3, nombre: "Agricultura", seccion: "INV", co2eq: agricultura },
      { codigo: 5, nombre: "Residuos", seccion: "INV", co2eq: residuos },
      { codigo: 4, nombre: "Usos de la tierra y selvicultura (LULUCF)", seccion: "LULUCF", co2eq: lulucf },
    ],
    gases,
    potenciales: {
      CO2: 1, CH4: potCH4, N2O: 265, SF6: 23500, "HFC-134a": 1300, "HFC-125": 3170,
      "HFC-143a": 4800, "HFC-32": 677, "PFC-14": 6630, "HFC-PFC": null,
    },
    control: { filas: 425, filasInv: 320, filasLulu: 105 },
  };
}

function avanceCompatible(e, extra = 1000) {
  const ult = e.anios.at(-1), ref = String(ult), nuevo = String(ult + 1);
  const sin = e.sectores.filter((s) => s.seccion === "INV").reduce((a, s) => a + s.co2eq.at(-1), 0);
  const lulu = e.sectores.find((s) => s.seccion === "LULUCF").co2eq.at(-1);
  const br = Math.round(sin), nl = br + extra, lul = Math.round(lulu);
  return {
    version: 1, anio: ult + 1, unidad: "kt CO2-eq",
    brutas: { [ref]: br, [nuevo]: nl },
    lulu: { [ref]: lul, [nuevo]: lul - 5 },
    netas: { [ref]: br + lul, [nuevo]: nl + lul - 5 },
  };
}

describe("emisionesGei (OD-122)", () => {
  it("presenta totales con y sin LULUCF, sectores, gases y potenciales de una sola edición", () => {
    const e = extracto(2026);
    const pagina = emisionesGei([e], { avances: [avanceCompatible(e)] });
    expect(pagina.hasta).toBe("2009");
    expect(pagina.actualizado).toBe("2026-03-12");
    expect(pagina.cifras.map((c) => [c.unidad, c.valor])).toEqual([
      ["kt CO2-eq", 160650], ["kt CO2-eq", -35700], ["kt CO2-eq", 124950],
    ]);
    expect(pagina.graficos).toHaveLength(2);
    expect(pagina.graficos[0].series.map((s) => s.nombre)).toEqual(["Sin LULUCF (brutas)", "Con LULUCF (netas)"]);
    expect(pagina.graficos[1].series).toHaveLength(5);
    expect(pagina.tablas.map((t) => t.titulo)).toEqual([
      "Emisiones por año y sector (edición 2026)",
      "Emisiones por gas (2009, edición 2026)",
      "Potenciales de calentamiento por edición",
      "Ediciones incorporadas",
      "Avance anual de 2010",
    ]);
    const sectores = pagina.tablas[0];
    // La suma de los cuatro sectores sin LULUCF coincide con el total sin LULUCF; con LULUCF, con el neto.
    const fila = sectores.filas.find((f) => f[0] === "2009");
    expect(fila[1] + fila[2] + fila[3] + fila[4]).toBeCloseTo(fila[5], 1);
    expect(fila[5] + fila[6]).toBeCloseTo(fila[7], 1);
    const pot = pagina.tablas.find((t) => t.titulo === "Potenciales de calentamiento por edición");
    expect(pot.columnas.map((c) => c.id)).toEqual(["gas", "e2026"]);
    expect(pot.filas.find((f) => f[0] === "CH4")).toEqual(["CH4", 28]);
    expect(pagina.avance).toMatchObject({ anio: 2010, brutas: { "2009": 160650, "2010": 161650 } });
  });

  it("no enseña un avance que no coincide con el año de referencia de la edición", () => {
    const e = extracto(2026);
    const malo = avanceCompatible(e);
    malo.brutas["2009"] += 50;
    malo.netas["2009"] += 50;
    const pagina = emisionesGei([e], { avances: [malo] });
    expect(pagina.avance).toBeUndefined();
    expect(pagina.tablas.some((t) => /Avance anual/.test(t.titulo))).toBe(false);
  });

  it("compara un mismo año entre dos ediciones con los mismos potenciales y conserva las anteriores", () => {
    const e1 = extracto(2026);
    const p1 = emisionesGei([e1]);
    const e2 = extracto(2027, { sin: 1.1, lulu: 0.9, publicacion: "2027-03-11" });
    const p2 = emisionesGei([e2], { publicada: p1 });
    expect(p2.ediciones.map((e) => e.edicion)).toEqual([2026, 2027]);
    expect(p2.comparacion).toEqual({ anterior: 2026, ultima: 2027 });
    expect(p2.graficos).toHaveLength(3);
    expect(p2.graficos[2].titulo).toMatch(/Revisión de un mismo año/);
    const tabla = p2.tablas.find((t) => /Cambio de un mismo año/.test(t.titulo));
    expect(tabla).toBeTruthy();
    expect(tabla.filas).toHaveLength(20);
    const fila2009 = tabla.filas.find((f) => f[0] === "2009");
    expect(fila2009[2]).toBeGreaterThan(fila2009[1]);
    expect(fila2009[3]).toBeCloseTo(fila2009[2] - fila2009[1], 1);
    const pot = p2.tablas.find((t) => t.titulo === "Potenciales de calentamiento por edición");
    expect(pot.columnas.map((c) => c.id)).toEqual(["gas", "e2026", "e2027"]);
  });

  it("si cambian los potenciales de calentamiento no presenta la diferencia como una revisión real", () => {
    const e1 = extracto(2026);
    const e2 = extracto(2027, { sin: 1.1, potCH4: 25 });
    const p = emisionesGei([e1, e2]);
    expect(p.potencialesCambian).toBe(true);
    expect(p.comparacion).toBeUndefined();
    expect(p.graficos.some((g) => /Revisión/.test(g.titulo))).toBe(false);
    expect(p.tablas.some((t) => /Cambio de un mismo año/.test(t.titulo))).toBe(false);
    const pot = p.tablas.find((t) => t.titulo === "Potenciales de calentamiento por edición");
    expect(pot.nota).toMatch(/potenciales de calentamiento cambian/);
    expect(pot.filas.find((f) => f[0] === "CH4")).toEqual(["CH4", 28, 25]);
  });
});
