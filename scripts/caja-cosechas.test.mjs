import { describe, expect, it } from "vitest";
import { CCAA_ORDEN } from "../grabador/mapa-cosechas.mjs";
import { cosechasMapa } from "./caja-cosechas.mjs";

/** Extracto mínimo e inventado (datos ficticios) para probar la generación de la página. */
function extractoFicticio(edicion, { trigo25 = 8000, trigo26 = 6000, cebada25 = 9000, cebada26 = 7000, aceite25 = 1200, aceite26 = 1500, vino26 = 35000 } = {}) {
  const filasBase = [
    ["trigo. resumen general", "trigo. resumen general", "CEREALES", "miles de ha", "miles de t", [1900, 2000, 1850], [7000, trigo25, trigo26]],
    ["cebada total", "cebada total", "CEREALES", "miles de ha", "miles de t", [2100, 2200, 2150], [7200, cebada25, cebada26]],
    ["aceite de oliva total", "aceite de oliva total", "OLIVAR", null, "miles de t", [null, null, null], [1400, aceite25, aceite26]],
    ["total vino", "total vino", "VIÑEDO", null, "miles de hl", [null, null, null], [30000, 27500, vino26]],
  ];
  for (let i = 1; i <= 18; i++) {
    filasBase.push([`cultivo prueba ${i}`, `cultivo prueba ${i}`, "HORTALIZAS", "miles de ha", "miles de t", [10, 11, 12], [100, 105, 110]]);
  }
  const ccaa = (s, p) => Object.fromEntries(CCAA_ORDEN.map((nom) => [nom, { s: s == null ? [null, null, null] : [s, s, s], p: [p, p, p] }]));
  return {
    version: 1,
    edicion,
    resumen: filasBase.map(([clave, nombre, grupo, uSup, uProd, sup, prod]) => ({
      clave, nombre, grupo, campana: 2026, anos: [2024, 2025, 2026],
      estSup: ["P", "P", "A"], estProd: ["P", "P", "A"], asteriscos: [false, false, false],
      tipoSup: uSup ? "cosechada" : null, mesSup: uSup ? 9 : null, mesProd: 9,
      uSup, uProd, sup, prod,
    })),
    territorios: [
      { clave: "trigo. resumen general", nombre: "trigo. resumen general", campana: 2026, anos: [2024, 2025, 2026], uSup: "ha", uProd: "miles de t", espS: [17000, 17000, 17000], espP: [170, 170, 170], ccaa: ccaa(1000, 10) },
      { clave: "aceite de oliva total", nombre: "aceite de oliva total", campana: 2026, anos: [2024, 2025, 2026], uSup: null, uProd: "miles de t", espS: [null, null, null], espP: [170, 170, 170], ccaa: ccaa(null, 10) },
    ],
    comprobacion: { celdasComprobadas: 9, celdasCuadran: 9, ajustesMapa: [] },
  };
}

describe("cosechasMapa (OD-120)", () => {
  it("distingue edición y campaña, conserva unidades distintas y mezcla con histórico previo", () => {
    const e1 = extractoFicticio("2026-07", { trigo25: 8000, trigo26: 6500 });
    const e2 = extractoFicticio("2026-08", { trigo25: 8000, trigo26: 6200 });
    const inicial = cosechasMapa([e1, e2], { modificado: "2026-11-15" });
    expect(inicial.hasta).toBe("2026-08");
    expect(inicial.actualizado).toBe("2026-11-15");

    // Al incorporar una tercera edición sobre lo ya publicado, se conserva el histórico previo.
    const e3 = extractoFicticio("2026-09", { trigo25: 8000, trigo26: 6000, aceite25: 1200, aceite26: 1560 });
    const pagina = cosechasMapa([e3], { publicada: inicial, modificado: "Mon, 21 Dec 2026 17:55:48 GMT" });

    expect(pagina.hasta).toBe("2026-09");
    expect(pagina.actualizado).toBe("2026-12-21");
    expect(pagina.graficos[0].periodos).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(pagina.graficos[0].series).toEqual([
      { nombre: "Campaña 2026", valores: [6500, 6200, 6000] },
      { nombre: "Campaña 2025", valores: [8000, 8000, 8000] },
    ]);

    // Cifras de portada y unidades: vino en miles de hl, aceite sin superficie (null).
    expect(pagina.cifras[0]).toMatchObject({ valor: 6000, unidad: "miles de t" });
    expect(pagina.cifras[2]).toMatchObject({ valor: 1560, unidad: "miles de t" });
    const vinoEvo = pagina.evoluciones.find((e) => e.id === "total vino");
    expect(vinoEvo?.unidad).toBe("miles de hl");
    const filaAceite = pagina.tablas[0].filas.find((f) => f[0] === "Aceite de oliva");
    expect(filaAceite?.[2]).toBeNull();
    expect(filaAceite?.[6]).toBe("miles t");
    const filaVino = pagina.tablas[0].filas.find((f) => f[0] === "Vino");
    expect(filaVino?.[6]).toBe("miles hl");

    // Desglose por comunidad: aceite no muestra columna de superficie, trigo sí.
    expect(pagina.desgloses["Trigo (total)"][0].columnas).toHaveLength(5);
    expect(pagina.desgloses["Aceite de oliva"][0].columnas).toHaveLength(4);
    expect(pagina.desgloses["Trigo (total)"][0].filas).toHaveLength(17);
  });
});
