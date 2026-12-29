import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { coberturaEdicion, empleoPublico, leerEfectivosAapp, leerEfectivosCcaa } from "./caja-empleo-publico.mjs";
import { problemaPagina } from "./caja.mjs";

const cel = (ref, v) =>
  v == null ? `<c r="${ref}"/>` : typeof v === "string" ? `<c r="${ref}" t="str"><v>${v}</v></c>` : `<c r="${ref}"><v>${v}</v></c>`;
const fila = (n, celdas) => `<row r="${n}">${celdas.map(([c, v]) => cel(`${c}${n}`, v)).join("")}</row>`;

const TERRITORIOS_EXCEL = [
  "ANDALUCÍA", "ARAGÓN", "C. F. NAVARRA", "C. MADRID", "C. VALENCIANA", "CANARIAS",
  "CANTABRIA", "CASTILLA-LA MANCHA", "CASTILLA Y LEÓN", "CATALUÑA", "EXTREMADURA",
  "GALICIA", "ILLES BALEARS", "LA RIOJA", "P. ASTURIAS", "PAÍS VASCO", "R. MURCIA",
  "CEUTA", "MELILLA",
];

function libroXlsx(hoja, cuerpoXml, modificado = "2026-09-10T13:59:06Z") {
  return zipSync({
    "xl/workbook.xml": strToU8(`<workbook><sheets><sheet name="${hoja}" sheetId="1" r:id="r1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/sharedStrings.xml": strToU8(""),
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${cuerpoXml}</sheetData></worksheet>`),
    "docProps/core.xml": strToU8(`<cp:coreProperties xmlns:cp="c" xmlns:dcterms="d"><dcterms:modified>${modificado}</dcterms:modified></cp:coreProperties>`),
  });
}

function fixtureAapp(anos = [2021, 2022, 2023, 2024, 2025, 2026], ajuste = () => ({})) {
  const cols = anos.map((a, i) => [String.fromCharCode(68 + i), a]);
  const base = (a) => {
    const post = a >= 2023 ? 1000 : 0;
    const step = (a - anos[0]) * 50;
    const ministerios = a >= 2020 ? 100 + step : null;
    const ooaa = a >= 2020 ? 60 : null;
    const epe = 25;
    const agencias = 20;
    const aai = a >= 2020 ? 5 : null;
    const univNoTransf = 3;
    const otrosEntes = a >= 2020 ? 37 : null;
    const admEstado = ministerios != null ? ministerios + ooaa + epe + agencias + aai + univNoTransf + otrosEntes : 250 + step;
    const ffaa = 120;
    const fcse = 160;
    const tribunales = 15;
    const estado = admEstado + ffaa + fcse + tribunales;
    const ccaaGeneral = 19 * 100 + step;
    const docencia = 17 * 300 + step;
    const sanidad = 17 * 400 + post;
    const policia = 4 * 50;
    const justicia = 12 * 30;
    const universidades = 17 * 80;
    const ccaa = ccaaGeneral + docencia + sanidad + policia + justicia + universidades;
    const ayuntamientos = 500 + step;
    const diputaciones = 70;
    const local = ayuntamientos + diputaciones;
    const total = estado + ccaa + local;
    return {
      total, estado, admEstado, ministerios, ooaa, epe, agencias, aai, univNoTransf, otrosEntes, ffaa, fcse, tribunales,
      ccaa, ccaaGeneral, docencia, sanidad, policia, justicia, universidades, local, ayuntamientos, diputaciones,
      ...ajuste(a),
    };
  };
  const porAno = Object.fromEntries(anos.map((a) => [a, base(a)]));
  const serie = (k) => cols.map(([c, a]) => [c, porAno[a][k]]);
  const rows = [
    fila(4, cols.map(([c, a]) => [c, `Enero ${a}${a === 2020 ? " (7)" : ""}`])),
    fila(5, [["B", "Sector Público del Estado"], ...serie("estado")]),
    fila(6, [["B", "Administración del Estado (2) (5) (8)"], ...serie("admEstado")]),
    fila(7, [["C", "Ministerios"], ...serie("ministerios")]),
    fila(8, [["C", "Organismos Autónomos"], ...serie("ooaa")]),
    fila(9, [["C", "Entidades Públicas Empresariales"], ...serie("epe")]),
    fila(10, [["C", "Agencias Estatales (1)"], ...serie("agencias")]),
    fila(11, [["C", "Autoridades Administrativas Independientes"], ...serie("aai")]),
    fila(12, [["C", "Universidades públicas no transferidas (10)"], ...serie("univNoTransf")]),
    fila(13, [["C", "Otros entes de Derecho Público"], ...serie("otrosEntes")]),
    fila(14, [["B", "Fuerzas Armadas"], ...serie("ffaa")]),
    fila(15, [["B", "Fuerzas y Cuerpos de Seguridad del Estado"], ...serie("fcse")]),
    fila(16, [["B", "Administración al servicio de tribunales de instancia"], ...serie("tribunales")]),
    fila(17, [["B", "Sector Público de las Comunidades Autónomas (09) (11)"], ...serie("ccaa")]),
    fila(18, [["B", "Administración General"], ...serie("ccaaGeneral")]),
    fila(19, [["B", "Docencia No Universitaria"], ...serie("docencia")]),
    fila(20, [["B", "Instituciones Sanitarias S.N.S."], ...serie("sanidad")]),
    fila(21, [["B", "Cuerpos de Policía autonómicos"], ...serie("policia")]),
    fila(22, [["B", "Administración de Justicia"], ...serie("justicia")]),
    fila(23, [["B", "Universidades (4) (6) (10)"], ...serie("universidades")]),
    fila(24, [["B", "Sector Público de la Administración Local (3)"], ...serie("local")]),
    fila(25, [["B", "Ayuntamientos y Otras Entidades Locales y sus OOAA"], ...serie("ayuntamientos")]),
    fila(26, [["B", "Diputaciones, Cabildos y Consejos Insulares y sus OOAA"], ...serie("diputaciones")]),
    fila(27, [["B", "TOTAL  . . . ."], ...serie("total")]),
    fila(40, [["B", "(10)"], ["C", "Los datos de Universidades de 2026 están referidos a 31/12/2024."]]),
    fila(41, [["B", "(11)"], ["C", "Datos de la C.A. de Cataluña son a 01/07/2025."]]),
  ];
  return { bytes: libroXlsx("Hoja2", rows.join("")), porAno };
}

function fixtureCcaa(anos = [2021, 2022, 2023, 2024, 2025, 2026]) {
  const cols = anos.map((a, i) => [String.fromCharCode(67 + i), a]);
  const rows = [fila(6, [["A", "Comunidad Autónoma"], ["B", "Área"], ...cols.map(([c, a]) => [c, `Enero ${a}${a === 2026 ? "*" : ""}`])])];
  let r = 7;
  const conPolicia = new Set(["CATALUÑA", "PAÍS VASCO", "C. F. NAVARRA", "CANARIAS"]);
  const sinJusticia = new Set(["CASTILLA-LA MANCHA", "CASTILLA Y LEÓN", "EXTREMADURA", "ILLES BALEARS", "R. MURCIA", "CEUTA", "MELILLA"]);
  const totales = Object.fromEntries(anos.map((a) => [a, 0]));
  for (const [idx, terr] of TERRITORIOS_EXCEL.entries()) {
    const ciudad = terr === "CEUTA" || terr === "MELILLA";
    const gen = (a) => 100 + (idx === 0 ? (a - anos[0]) * 50 : 0);
    const doc = (a) => (ciudad ? null : 300 + (idx === 0 ? (a - anos[0]) * 50 : 0));
    const san = (a) => (ciudad ? null : 400 + (idx === 0 && a >= 2023 ? 1000 : 0));
    const pol = () => (conPolicia.has(terr) ? 50 : null);
    const jus = () => (sinJusticia.has(terr) ? null : 30);
    const uni = () => (ciudad ? null : 80);
    const tot = (a) => gen(a) + (doc(a) ?? 0) + (san(a) ?? 0) + (pol(a) ?? 0) + (jus(a) ?? 0) + (uni(a) ?? 0);
    rows.push(fila(r++, [["A", terr], ["B", "ADMINISTRACION GENERAL"], ...cols.map(([c, a]) => [c, gen(a)])]));
    if (!ciudad) {
      rows.push(fila(r++, [["B", "DOCENCIA NO UNIVERSITARIA"], ...cols.map(([c, a]) => [c, doc(a)])]));
      rows.push(fila(r++, [["B", "INSTITUCIONES SANITARIAS S.N.S"], ...cols.map(([c, a]) => [c, san(a)])]));
      if (conPolicia.has(terr)) rows.push(fila(r++, [["B", "CUERPOS DE POLICIA AUTONOMICOS"], ...cols.map(([c, a]) => [c, pol(a)])]));
      if (!sinJusticia.has(terr)) rows.push(fila(r++, [["B", "ADMINISTRACION DE JUSTICIA"], ...cols.map(([c, a]) => [c, jus(a)])]));
      rows.push(fila(r++, [["B", "UNIVERSIDADES"], ...cols.map(([c, a]) => [c, uni(a)])]));
    }
    rows.push(fila(r++, [["B", "Total"], ...cols.map(([c, a]) => [c, tot(a)])]));
    for (const a of anos) totales[a] += tot(a);
  }
  rows.push(fila(r++, [["B", "TOTAL"], ...cols.map(([c, a]) => [c, totales[a]])]));
  return libroXlsx("CCAA-Evolutivo", rows.join(""), "2026-07-16T14:10:05Z");
}

describe("el empleo público del Registro Central de Personal", () => {
  it("separa la serie tras la ruptura de 2023, conserva huecos y documenta cada edición", () => {
    const { bytes: aapp } = fixtureAapp();
    const ccaa = fixtureCcaa();
    const r = empleoPublico(aapp, ccaa, { modificado: ["Fri, 11 Sep 2026 06:32:09 GMT", "Fri, 17 Jul 2026 11:12:24 GMT"] });

    expect(r.hasta).toBe("2026-01");
    expect(r.actualizado).toBe("2026-09-11");
    // Gráfico 1: corte limpio entre 2022 y 2023.
    expect(r.graficos[0].periodos).toEqual(["2021", "2022", "2023", "2024", "2025", "2026"]);
    expect(r.graficos[0].series[0].valores.slice(0, 2)).toEqual([null, null]);
    expect(r.graficos[0].series[0].valores.slice(2).every((v) => typeof v === "number")).toBe(true);
    expect(r.graficos[0].series[1].valores.slice(2)).toEqual([null, null, null, null]);

    // Tabla territorial: 19 territorios y huecos en null (nunca cero).
    const tablaCcaa = r.tablas[1];
    expect(tablaCcaa.filas).toHaveLength(19);
    const andalucia = tablaCcaa.filas.find(([n]) => n === "Andalucía");
    expect(andalucia[7]).toBeNull(); // Policía autonómica: hueco, no 0
    const ceuta = tablaCcaa.filas.find(([n]) => n === "Ceuta");
    expect(ceuta.slice(2, 8)).toEqual([null, null, null, 100, null, null]);

    // Tabla de ediciones: 2023 sin variación interanual y cobertura documentada en cada fila.
    const tablaEd = r.tablas[2];
    const fila2023 = tablaEd.filas.find(([ed]) => ed === "Enero 2023");
    const fila2026 = tablaEd.filas.find(([ed]) => ed === "Enero 2026");
    expect(fila2023[5]).toBeNull();
    expect(fila2023[6]).toMatch(/Ruptura de serie/);
    expect(fila2026[6]).toContain("31/12/2024");
    expect(fila2026[6]).toContain("01/07/2025");

    expect(problemaPagina({ slug: "empleo-publico", fuentes: ["rcp-empleo-publico", "rcp-empleo-ccaa"], ...r }, null)).toBeNull();
  });

  it("falla si las partes no suman el total o si el territorial no cuadra con el nacional", () => {
    const roto = fixtureAapp([2021, 2022, 2023, 2024, 2025, 2026], (a) => (a === 2026 ? { total: 9_999_999 } : {})).bytes;
    expect(() => leerEfectivosAapp(roto)).toThrow(/no suman el total/);
    const desajustado = fixtureAapp([2021, 2022, 2023, 2024, 2025, 2026], (a) => (a === 2026 ? { ccaaGeneral: 9999, ccaa: 9999 + 17 * 300 + 250 + 17 * 400 + 1000 + 200 + 360 + 17 * 80, total: 9999 + 17 * 300 + 250 + 17 * 400 + 1000 + 200 + 360 + 17 * 80 + 795 + 820 } : {})).bytes;
    expect(() => empleoPublico(desajustado, fixtureCcaa())).toThrow(/no cuadra con el nacional/);
    expect(() => leerEfectivosCcaa(libroXlsx("Vacía", fila(1, [["A", "Nada"]])))).toThrow(/falta la tabla/);
    expect(coberturaEdicion(2012)).toMatch(/universidades/i);
    expect(coberturaEdicion(2015)).toMatch(/Renfe/i);
  });

  it("lo publicado cuadra con las hojas oficiales del Ministerio (enero 2002 a enero 2026)", () => {
    const pub = JSON.parse(readFileSync("public/data/caja/empleo-publico.json", "utf8"));
    expect(pub.slug).toBe("empleo-publico");
    expect(pub.fuentes).toEqual(["rcp-empleo-publico", "rcp-empleo-ccaa"]);
    expect(pub.hasta).toBe("2026-01");
    expect(pub.actualizado).toBe("2026-09-11");
    expect(pub.cifras.map((c) => c.valor)).toEqual([3071725, 1.3, 62.8]);
    expect(pub.graficos[0].periodos[0]).toBe("2002");
    expect(pub.graficos[0].periodos.at(-1)).toBe("2026");
    expect(pub.graficos[0].periodos).toHaveLength(25);
    expect(pub.tablas[0].filas).toHaveLength(12);
    expect(pub.tablas[1].filas).toHaveLength(19);
    expect(pub.tablas[2].filas).toHaveLength(25);
    expect(pub.tablas[2].filas.find(([e]) => e === "Enero 2023")[5]).toBeNull();
    expect(pub.tablas[2].filas.find(([e]) => e === "Enero 2026")[6]).toContain("31/12/2024");
    expect(pub.tablas[2].filas.find(([e]) => e === "Enero 2026")[6]).toContain("01/07/2025");
    expect(problemaPagina(pub, pub)).toBeNull();
  });
});
