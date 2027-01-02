// Pruebas de la página /cuentas-publicas (OD-116). Los datos de las pruebas unitarias son mínimos e INVENTADOS.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cuentasPublicas, SLUG_CUENTAS_PUBLICAS } from "./caja-cuentas-publicas.mjs";

const inventado = (extra = false) => {
  const meses = [];
  for (let i = 0; i < 24 + (extra ? 1 : 0); i++) {
    const ano = 2025 + Math.floor(i / 12), mes = (i % 12) + 1;
    const ingresos = mes * 1000 + (ano - 2025) * 200;
    const gastos = mes * 1200 + (ano - 2025) * 200;
    meses.push({ periodo: `${ano}-${String(mes).padStart(2, "0")}`, ingresos, gastos, saldo: ingresos - gastos });
  }
  return JSON.stringify({
    fuente: "hacienda-cuentas-publicas", materia: "Datos mensuales. Capacidad/Necesidad de Financiación",
    materiaCodigo: "CNFRE2024", sector: "S.1311", sectorNombre: "Administración Central",
    unidad: "millones de euros", acumuladoDesdeEnero: true, meses,
  });
};

describe("cuentas públicas: cálculo de la página (datos inventados)", () => {
  it("calcula el mes suelto por diferencia y reinicia en enero sin restar el año anterior", () => {
    const pagina = cuentasPublicas(Buffer.from(inventado(true)));
    expect(pagina.hasta).toBe("2027-01");
    // Enero de 2027 es el acumulado de enero, no la diferencia con diciembre de 2026.
    expect(pagina.cifras[0]).toMatchObject({ valor: 1400, unidad: "millones de €" });
    expect(pagina.cifras[1]).toMatchObject({ valor: 1600 });
    expect(pagina.cifras[2]).toMatchObject({ valor: -200, signo: true });
    expect(pagina.cifras[2].texto).toContain("déficit");
    const mensual = pagina.tablas[0].filas;
    expect(mensual[0]).toEqual(["enero de 2027", 1400, 1600, -200]);
    expect(mensual[1]).toEqual(["diciembre de 2026", 1000, 1200, -200]);
    const acumulado = pagina.tablas[1].filas;
    expect(acumulado[0]).toEqual(["enero de 2027", 1400, 1600, -200]);
    expect(acumulado[1]).toEqual(["diciembre de 2026", 12200, 14600, -2400]);
    const anos = pagina.tablas[2].filas;
    expect(anos.map((f) => f[0])).toEqual(["2027 (hasta enero)", "2026", "2025"]);
    expect(anos[1]).toEqual(["2026", 12, 12200, 14600, -2400]);
    expect(anos[2]).toEqual(["2025", 12, 12000, 14400, -2400]);
    // Todos los gráficos tienen la misma longitud que los periodos y tres decimales de control.
    for (const g of pagina.graficos) {
      expect(g.periodos).toHaveLength(25);
      for (const s of g.series) expect(s.valores).toHaveLength(25);
    }
    expect(pagina.graficos[0].series[0].valores.at(-1)).toBe(1400);
    expect(pagina.graficos[1].series[0].valores.at(-1)).toBe(-200);
  });

  it("falla si el extracto no cuadra o no es de la Administración Central", () => {
    expect(() => cuentasPublicas(Buffer.from("{}"))).toThrow(/Cuentas públicas/);
    const mal = JSON.parse(inventado());
    mal.sector = "S.1314";
    expect(() => cuentasPublicas(Buffer.from(JSON.stringify(mal)))).toThrow(/Administración Central/);
    const raro = JSON.parse(inventado());
    raro.meses[3].saldo = 123;
    expect(() => cuentasPublicas(Buffer.from(JSON.stringify(raro)))).toThrow(/saldo no cuadra/);
  });
});

describe("public/data/caja/cuentas-publicas.json publicado", () => {
  const pub = JSON.parse(readFileSync("public/data/caja/cuentas-publicas.json", "utf8"));
  it("tiene la estructura de la página y cifras coherentes con sus tablas", () => {
    expect(pub.slug).toBe(SLUG_CUENTAS_PUBLICAS);
    expect(pub.fuentes).toEqual(["hacienda-cuentas-publicas"]);
    expect(pub.hasta).toMatch(/^20\d\d-\d\d$/);
    expect(pub.cifras).toHaveLength(3);
    expect(pub.graficos).toHaveLength(2);
    expect(pub.tablas).toHaveLength(3);
    const mes = pub.tablas[0].filas[0], acum = pub.tablas[1].filas[0];
    expect(mes[1]).toBe(pub.cifras[0].valor);
    expect(mes[2]).toBe(pub.cifras[1].valor);
    expect(acum[3]).toBe(pub.cifras[2].valor);
    expect(acum[1] - acum[2]).toBe(acum[3]);
    for (const fila of pub.tablas[0].filas) expect(fila[1] - fila[2]).toBe(fila[3]);
  });
});
