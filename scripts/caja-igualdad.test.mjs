import { describe, expect, it } from "vitest";
import { violenciaGenero } from "./caja-igualdad.mjs";

/** Extracto mínimo e inventado (cifras ficticias) para probar la página. */
function extracto(mes, { victimasMes = 2, victimasAno = 2, desde2003 = 1400, llamadasMes = 8000, llamadasTotal = 1400000, activas = 20000, altas = 900, bajas = 800, altasTotal = 160000 } = {}) {
  return {
    version: 1, mes,
    victimas: { mes: victimasMes, ano: victimasAno, desde2003 },
    llamadas: { mes: llamadasMes, desde2007: llamadasTotal },
    atenpro: { usuariasActivas: activas, altasMes: altas, bajasMes: bajas, altasDesde2005: altasTotal },
  };
}

describe("violenciaGenero (OD-126)", () => {
  it("pone cada serie en su gráfico y su tabla, con el último mes en las cifras", () => {
    const enero = extracto("2026-01", { victimasMes: 3, victimasAno: 3, llamadasMes: 8200, llamadasTotal: 1400200, activas: 19800, altas: 850, bajas: 900, altasTotal: 160050 });
    const febrero = extracto("2026-02", { victimasMes: 2, victimasAno: 5, llamadasMes: 7900, llamadasTotal: 1408100, activas: 20100, altas: 920, bajas: 820, altasTotal: 160970 });
    const pagina = violenciaGenero([enero, febrero], { modificado: "Mon, 02 Mar 2026 08:00:00 GMT" });

    expect(pagina.slug).toBe("violencia-genero");
    expect(pagina.hasta).toBe("2026-02");
    expect(pagina.desde).toBe("2026-01");
    expect(pagina.actualizado).toBe("2026-03-02");
    expect(pagina.cifras.map((c) => c.valor)).toEqual([7900, 2, 20100]);
    expect(pagina.graficos).toHaveLength(3);
    expect(pagina.graficos.map((g) => g.series.length)).toEqual([1, 1, 1]);
    expect(pagina.graficos[1]).toMatchObject({
      periodos: ["2026-01", "2026-02"],
      series: [{ nombre: "Mujeres víctimas mortales", valores: [3, 2] }],
    });
    expect(pagina.graficos[2].series[0].valores).toEqual([19800, 20100]);

    expect(pagina.tablas).toHaveLength(3);
    expect(pagina.tablas[0].columnas.map((c) => c.id)).toEqual(["periodo", "mes", "total"]);
    expect(pagina.tablas[0].filas[0]).toEqual(["febrero de 2026", 7900, 1408100]);
    expect(pagina.tablas[1].filas[0]).toEqual(["febrero de 2026", 2, 5, 1400]);
    expect(pagina.tablas[2].filas[0]).toEqual(["febrero de 2026", 20100, 920, 820, 160970]);
    // Las tablas salen del mes más nuevo al más viejo.
    expect(pagina.tablas[0].filas.map((f) => f[0])).toEqual(["febrero de 2026", "enero de 2026"]);
  });

  it("conserva los meses publicados antes y deja que el extracto nuevo corrija el mismo mes", () => {
    const inicial = violenciaGenero([extracto("2026-01"), extracto("2026-02", { llamadasMes: 7900 })]);
    const corregido = extracto("2026-02", { llamadasMes: 7950 });
    const marzo = extracto("2026-03", { victimasMes: 1, victimasAno: 6, llamadasMes: 8100, llamadasTotal: 1416200, activas: 20200, altas: 930, bajas: 830, altasTotal: 161900 });
    const pagina = violenciaGenero([corregido, marzo], { publicada: inicial });
    expect(pagina.desde).toBe("2026-01");
    expect(pagina.hasta).toBe("2026-03");
    expect(pagina.mensual.map((m) => m.mes)).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(pagina.mensual[1].llamadas.mes).toBe(7950);
    expect(pagina.graficos[0].series[0].valores).toEqual([8000, 7950, 8100]);
    // Si un mes nuevo no trae dato, no se inventa: la serie siguiente sigue siendo la del último publicado.
    expect(pagina.tablas[1].filas[0][2]).toBe(6);
  });

  it("falla si no hay extractos o si una cifra no es verosímil", () => {
    expect(() => violenciaGenero([])).toThrow("no hay resúmenes");
    expect(() => violenciaGenero([extracto("2026-01", { llamadasMes: 9999999, llamadasTotal: 9999999 })])).toThrow("llamadas");
  });
});
