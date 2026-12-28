import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMUNIDADES } from "./caja-comun.mjs";
import { leerAbortosPdf, leerRecetas, nombrePropio, recetas, tablasHtml } from "./caja-sanidad.mjs";

const nf = (v) => new Intl.NumberFormat("es-ES", { useGrouping: "always" }).format(v);
const COLS = ["MES", "", "", "ACUM", "", "", "DOCE", "", ""];
/** Una página mensual: cada comunidad gasta `mes` y el año pasado gastó la mitad. */
function pagina({ ano = 2026, mes = "NOV", valor = 1000, total = valor * 19 } = {}) {
  const fila = (nombre, v) => `<tr><td>${nombre}</td>${[v, v / 2, "1,00", v * 11, v * 5, "1,00", v * 12, v * 6, "1,00"].map((x) => `<td>${typeof x === "number" ? nf(x) : x}</td>`).join("")}</tr>`;
  const tabla = (titulo) => `<table><tr><th>${titulo}</th></tr><tr><th>COMUNIDAD</th><th>ENERO - ${mes}</th></tr><tr><th>${ano}</th>${COLS.map((c) => `<th>${c}</th>`).join("")}</tr>${COMUNIDADES.map((c) => fila(c, valor)).join("")}${fila("NACIONAL", total)}</table>`;
  return tabla("N&Uacute;MERO DE ENVASES FACTURADOS") + tabla("GASTO MEDIO POR ENVASE") + tabla("GASTO FARMAC&Eacute;UTICO");
}

it("las tablas de una página, sin etiquetas y con sus tildes", () => {
  expect(tablasHtml("<table><tr><th>A&ntilde;o</th><td><b>1.234</b>&nbsp;€</td></tr></table>")).toEqual([[["Año", "1.234 €"]]]);
});

describe("las recetas", () => {
  it("saben de qué mes son y cuadran con su total", () => {
    const r = leerRecetas(pagina());
    expect(r.periodo).toBe("2026-11");
    expect(r.gasto.get("NACIONAL")).toEqual({ mes: 19000, antes: 9500, doce: 228000, doceAntes: 114000 });
    expect(() => leerRecetas(pagina({ total: 25000 }))).toThrow("no suman el total de 2026-11");
    expect(() => leerRecetas("<table></table>")).toThrow("ha cambiado");
  });

  it("juntan lo de antes con lo grabado, y un mes que falta queda en blanco", () => {
    const antes = {};
    for (let a = 2003; a <= 2026; a++) for (let m = 1; m <= 12; m++) if (`${a}-${String(m).padStart(2, "0")}` < "2026-10") antes[`${a}-${String(m).padStart(2, "0")}`] = [2e6, 1e7];
    const gente = Object.fromEntries(["España", ...COMUNIDADES].map((c) => [c, { "2026-07": 1000 }]));
    const p = recetas([pagina({ valor: 1e6, total: 19e6 })], antes, gente);
    expect(p.hasta).toBe("2026-11");
    const [anos, meses] = p.graficos;
    expect(anos.periodos.at(-1)).toBe("2025");
    expect(anos.series[0].valores[0]).toBe(120);
    expect(meses.periodos.slice(-3)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(meses.series[0].valores.slice(-3)).toEqual([2, null, 19]);
    // La página de 2026 se vuelve a grabar después de la de 2027: manda la del mes más nuevo.
    const enero = pagina({ ano: 2027, mes: "ENE", valor: 2e6, total: 38e6 }), dic = pagina({ mes: "DIC", valor: 1e6, total: 19e6 });
    expect(recetas([dic, enero, dic], antes, gente)).toMatchObject({ hasta: "2027-01", cifras: [{ valor: 38 }, {}, {}] });
    expect(() => recetas([pagina()], {}, gente)).toThrow("faltan los meses de antes");
  });
});

it("los hospitales no salen a gritos, pero no les inventamos las tildes", () => {
  expect(nombrePropio("HOSPITAL DE LA SANTA CREU")).toBe("Hospital de la Santa Creu");
  expect(nombrePropio("Hospital HM Norte")).toBe("Hospital HM Norte");
});

describe("lo publicado cuadra", () => {
  const lee = (slug) => JSON.parse(readFileSync(`public/data/caja/${slug}.json`, "utf8"));

  it("los hospitales, sumados por comunidades, son los del total", () => {
    const { cifras, tablas: [porComunidad, uno] } = lee("hospitales");
    const col = (t, id) => t.columnas.findIndex((c) => c.id === id);
    expect(uno.filas).toHaveLength(cifras[0].valor);
    expect(uno.filas.reduce((s, f) => s + f[col(uno, "camas")], 0)).toBe(cifras[1].valor);
    expect(porComunidad.filas.reduce((s, f) => s + f[col(porComunidad, "camas")], 0)).toBe(cifras[1].valor);
  });

  it("el gasto por comunidades no pasa del de España, y las partes sí lo suman", () => {
    const { cifras, tablas: [porComunidad, partes] } = lee("gasto-sanitario");
    const suma = (t) => t.filas.reduce((s, f) => s + f[t.columnas.findIndex((c) => c.id === "total")], 0);
    expect(suma(porComunidad)).toBeLessThan(cifras[0].valor);
    expect(Math.abs(suma(partes) - cifras[0].valor)).toBeLessThan(10);
  });
});

describe("los abortos de los informes en PDF", () => {
  const pagina = (...lineas) => ({ texts: lineas.map((str, y) => ({ str, x0: 0, y1: y * 10 })) });
  const totales = "Abortos realizados 98.462 91.664 88.269 94.796 94.123 93.131";

  it("casan cada año con su total y su tasa", () => {
    const leidos = leerAbortosPdf([pagina("Índice"), pagina("2009 2010 2011 2012 2013 2014", totales, "Tasa por 1.000 mujeres 9,50 8,80 8,60 9,40 9,40 9,40")]);
    expect(leidos["2009"]).toEqual([98462, 9.5]);
    expect(leidos["2014"]).toEqual([93131, 9.4]);
  });

  it("si falta un año o no está la serie, no se inventan nada", () => {
    expect(() => leerAbortosPdf([pagina("2009 2010 2011 2012 2013", totales, "Tasa 9,50 8,80 8,60 9,40 9,40 9,40")])).toThrow("no cuadra");
    expect(leerAbortosPdf([pagina("Índice")])).toBeNull();
  });
});
