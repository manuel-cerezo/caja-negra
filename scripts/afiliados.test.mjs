import { describe, expect, it } from "vitest";
import { KEEP_MONTHS, LIST_URL, PROVINCE_CODES, SOURCE, TABLE_URL, buildSelection, buildSeries, cell, findProblem, parsePx, placeOf, readAffiliates, serialize, updatedOf } from "./afiliados.mjs";

const PLACES = ["Total Nacional", "1. Araba/Álava", "11. Cádiz", "51. Ceuta"];

/**
 * Una tabla PC-Axis como la de la Seguridad Social, con las mismas variables pero menos valores:
 * cada fila es un mes y un lugar; cada columna, un régimen y un sexo. El valor de «todos los
 * regímenes, total» es `value(mes, lugar)`; los demás, basura que no debe leerse.
 */
function pxText(periods, value, places = PLACES) {
  const rows = [];
  periods.forEach((period, p) =>
    places.forEach((_, i) => {
      const total = value(p, i);
      rows.push([total, 1, 2, 3, 4, 5].join(" "));
    }),
  );
  const list = (values) => values.map((v) => `"${v}"`).join(",");
  return [
    'CHARSET="ANSI";',
    'TITLE="03m. Por sexo, provincia y regimen";',
    'STUB="Periodo","Provincia";',
    'HEADING="Regímenes","Sexo";',
    `VALUES("Periodo")=${list(periods)};`,
    // Los valores largos se parten en varias líneas, como en la tabla de verdad.
    `VALUES("Provincia")=${list(places.slice(0, 2))},\r\n${list(places.slice(2))};`,
    'VALUES("Regímenes")="TODOS LOS REGÍMENES","REGIMEN GENERAL";',
    'VALUES("Sexo")="Total Sexo","Mujer","Varón";',
    "DECIMALS=6;",
    'NOTE=" ";',
    "DATA=",
    `${rows.join("\r\n")};`,
    "",
  ].join("\r\n");
}

const periodsFrom = (year, month, n) =>
  Array.from({ length: n }, (_, i) => new Date(Date.UTC(year, month - 1 + i, 1)).toISOString().slice(0, 7).replace("-", ""));

/** El formulario de la tabla en el PX-Web, con sus nombres de verdad, pero menos valores. */
function formHtml({ sex = "Total Sexo", button = true } = {}) {
  const field = (n) => `ctl00$VariableSelectorValueSelectRepeater$ctl0${n}$VariableValueSelect`;
  const list = (n, texts) =>
    `<select size="6" name="${field(n)}$ValuesListBox" multiple="multiple">${texts
      .map((text, i) => `\r\n\t<option value="${i}">${text}</option>`)
      .join("")}\r\n</select>`;
  return [
    '<form method="post" action="./" id="aspnetForm">',
    '<input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="/wEP+a=" />',
    `<input name="${field(1)}$SearchValuesTextbox" type="text" />`,
    `<input type="submit" name="${field(1)}$SelectAllButton" value="Selecciona&#32;todo" />`,
    list(1, ["202610", "202611"]),
    list(2, ["Total Nacional", "1. Araba/Álava", "11. C&#225;diz"]),
    list(3, ["REGIMEN GENERAL", "TODOS LOS REGÍMENES"]),
    list(4, ["Mujer", sex, "Varón"]),
    button ? '<input type="submit" name="ctl00$ButtonViewTable" value="Continuar" class="pxweb-btn&#32;primary-btn" />' : "",
    "</form>",
  ].join("\r\n");
}

describe("buildSelection", () => {
  it("chooses every month and province, every regime together and both sexes", () => {
    const fields = [...new URLSearchParams(buildSelection(formHtml()))].map(([name, value]) => [name.replace(/^.*Repeater\$/, ""), value]);
    const list = (n) => `ctl0${n}$VariableValueSelect$ValuesListBox`;
    expect(fields).toEqual([
      ["__VIEWSTATE", "/wEP+a="],
      [list(1), "0"],
      [list(1), "1"],
      [list(2), "0"],
      [list(2), "1"],
      [list(2), "2"],
      [list(3), "1"],
      [list(4), "1"],
      ["ctl00$ButtonViewTable", "Continuar"],
    ]);
  });

  it("fails when the form is not the one of the table", () => {
    expect(() => buildSelection(formHtml({ sex: "No consta" }))).toThrow(/total sexo/);
    expect(() => buildSelection(formHtml({ button: false }))).toThrow(/Continuar/);
    expect(() => buildSelection(formHtml().replace("</form>", '<select name="x$ValuesListBox"><option value="0">Otra</option></select></form>'))).toThrow(/5 variables/);
    expect(() => buildSelection("<p>Sitio en mantenimiento</p>")).toThrow(/los meses/);
  });
});

describe("updatedOf", () => {
  const row = (file, date) =>
    `<a href="/PXWeb/pxweb/es/Afiliados en alta laboral/Afiliados en alta laboral__Afiliados Medios/${file}.px/">\r\n<span>${file}<img alt='Tamaño: 2481 Kb' /><img title='Actualizado: ${date} ' /></span></a>`;

  it("reads the day of its own table, not of the others", () => {
    const html = [row("01m. Por sexo, edad y regimen", "05/11/2026"), row("03m. Por sexo, provincia y regimen", "01/12/2026"), row("03mb. Por sexo, CC.AA y regimen", "02/12/2026")].join("");
    expect(updatedOf(html)).toBe("2026-12-01");
  });

  it("fails when the list doesn't say it", () => {
    expect(() => updatedOf(row("01m. Por sexo, edad y regimen", "05/11/2026"))).toThrow(/cuándo se actualizó/);
  });
});

describe("the addresses", () => {
  it("cites the page the table is downloaded from", () => {
    expect(SOURCE.url).toBe(TABLE_URL);
    expect(LIST_URL).toMatch(/Afiliados%20Medios\/$/);
  });
});

describe("parsePx", () => {
  it("reads the variables, their values and the data, across lines", () => {
    const px = parsePx(pxText(["202610", "202611"], (p, i) => 100 * p + i + 0.4));
    expect(px.stub).toEqual(["Periodo", "Provincia"]);
    expect(px.heading).toEqual(["Regímenes", "Sexo"]);
    expect(px.values.Provincia).toEqual(PLACES);
    expect(px.data).toHaveLength(2 * 4 * 2 * 3);
    expect(cell(px, { Periodo: 1, Provincia: 2, Regímenes: 0, Sexo: 0 })).toBe(102.4);
    expect(cell(px, { Periodo: 1, Provincia: 2, Regímenes: 1, Sexo: 2 })).toBe(5);
  });

  it("reads the missing values of PC-Axis as null", () => {
    const text = pxText(["202611"], () => 7).replace("DATA=\r\n7 ", 'DATA=\r\n".." ');
    expect(parsePx(text).data[0]).toBeNull();
  });

  it("fails when the data don't fill the table", () => {
    expect(() => parsePx(pxText(["202611"], () => 7).replace(/ 5;/, ";"))).toThrow(/debería traer/);
    expect(() => parsePx("TITLE=\"x\";")).toThrow(/DATA/);
  });
});

describe("placeOf", () => {
  it("reads the INE code of the province, and the total of Spain", () => {
    expect(placeOf("1. Araba/Álava")).toBe("01");
    expect(placeOf("11. Cádiz")).toBe("11");
    expect(placeOf("52. Melilla")).toBe("52");
    expect(placeOf("Total Nacional")).toBe("total");
    expect(placeOf("99. Extranjero")).toBeNull();
    expect(placeOf("No consta")).toBeNull();
  });
});

describe("readAffiliates", () => {
  it("keeps every regime and both sexes, rounded, by month and place", () => {
    const px = parsePx(pxText(["202610", "202611"], (p, i) => [22_000_000.4, 200_000.6, 400_000.2, 27_000][i] + p));
    expect(readAffiliates(px)).toEqual({
      "2026-10": { total: 22_000_000, "01": 200_001, "11": 400_000, "51": 27_000 },
      "2026-11": { total: 22_000_001, "01": 200_002, "11": 400_001, "51": 27_001 },
    });
  });
});

/** Todas las provincias con los mismos afiliados cada mes, y España, su suma. */
function everyProvince(months, count) {
  return Object.fromEntries(
    months.map((month) => {
      const provinces = Object.fromEntries(PROVINCE_CODES.map((code) => [code, count(month, code)]));
      return [month, { ...provinces, total: Object.values(provinces).reduce((a, b) => a + b, 0) }];
    }),
  );
}

const monthsFrom = (year, month, n) => periodsFrom(year, month, n).map((code) => `${code.slice(0, 4)}-${code.slice(4)}`);

describe("buildSeries", () => {
  it("keeps the last KEEP_MONTHS complete months, with the total of the table for Spain", () => {
    const months = everyProvince(monthsFrom(2023, 1, 47), () => 400_000);
    months["2026-12"] = { total: 21_000_000 }; // Incompleto: sin provincias.
    const series = buildSeries(months, "2026-12-16");
    expect(series.months).toHaveLength(KEEP_MONTHS);
    expect(series.months.at(-1)).toBe("2026-11");
    expect(series.spain.at(-1)).toBe(52 * 400_000);
    expect(series.provinces["11"]).toHaveLength(KEEP_MONTHS);
    expect(series.updated).toBe("2026-12-16");
    expect(series.source.author).toMatch(/Seguridad Social/);
  });
});

describe("findProblem", () => {
  const good = buildSeries(everyProvince(monthsFrom(2024, 11, 25), (month) => 420_000 + Number(month.slice(5))), "2026-12-16");

  it("lets a plausible table through", () => {
    expect(findProblem(good, null)).toBeNull();
    expect(findProblem(good, { months: ["2026-10"] })).toBeNull();
  });

  it("stops a table without a year of months", () => {
    expect(findProblem({ ...good, months: good.months.slice(-12), spain: good.spain.slice(-12) }, null)).toMatch(/13/);
  });

  it("stops an implausible total, or one that jumps", () => {
    expect(findProblem({ ...good, spain: [...good.spain.slice(0, -1), 1_000] }, null)).toMatch(/verosímil/);
    expect(findProblem({ ...good, spain: [...good.spain.slice(0, -1), good.spain.at(-1) * 1.2] }, null)).toMatch(/demasiado/);
  });

  it("stops provinces that don't add up to Spain", () => {
    const provinces = { ...good.provinces, "28": [...good.provinces["28"].slice(0, -1), 4_000_000] };
    expect(findProblem({ ...good, provinces }, null)).toMatch(/suman/);
  });

  it("stops a table older than the one already published", () => {
    expect(findProblem(good, { months: ["2026-12"] })).toMatch(/ya se había publicado/);
  });
});

describe("serialize", () => {
  it("writes valid JSON, a province per line", () => {
    const series = buildSeries(everyProvince(monthsFrom(2025, 11, 13), () => 400_000), "2026-12-16");
    const text = serialize(series);
    expect(JSON.parse(text)).toEqual(series);
    expect(text.split("\n").filter((line) => /^ {2}"\d\d": \[/.test(line))).toHaveLength(52);
  });
});
