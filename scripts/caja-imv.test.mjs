import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { imv, leerImv, seriePasadoImv } from "./caja-imv.mjs";

const CCAA_INSS = [
  "ANDALUCÍA", "ARAGÓN", "ASTURIAS (PRINCIPADO DE)", "BALEARS (ILLES)", "CANARIAS", "CANTABRIA",
  "CASTILLA Y LEÓN", "CASTILLA - LA MANCHA", "CATALUÑA", "COMUNITAT VALENCIANA", "EXTREMADURA",
  "GALICIA", "MADRID (COMUNIDAD DE)", "MURCIA (REGIÓN DE)", "NAVARRA (COMUNIDAD FORAL DE)",
  "PAÍS VASCO", "RIOJA (LA)", "CEUTA", "MELILLA",
];

const celda = (ref, v) => (typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="str"><v>${v}</v></c>`);
const fila = (n, vals) => `<row r="${n}">${Object.entries(vals).map(([col, v]) => celda(`${col}${n}`, v)).join("")}</row>`;

function dosier({ mes = "noviembre", ano = 2026, base = 1000, cuantia = 520, prevBase = 900, acumBase = 1600, descuadra = 0 } = {}) {
  const total = CCAA_INSS.reduce((s, _, i) => s + base + i * 10, 0) + descuadra;
  const totalBenef = total * 3;
  const prevTotal = CCAA_INSS.reduce((s, _, i) => s + prevBase + i * 10, 0);
  const acumTotal = CCAA_INSS.reduce((s, _, i) => s + acumBase + i * 10, 0);
  const acumBenefTotal = acumTotal * 3;

  const bloque = (totCols, ccaaCols) =>
    fila(14, { A: "Total", ...totCols }) +
    CCAA_INSS.map((nombre, i) => fila(15 + i, { A: nombre, B: "Total", ...ccaaCols(i) })).join("");

  const s11 =
    fila(11, { A: `1.1. IMV. Principales datos según comunidad autónoma y provincia. Nómina de ${mes} de ${ano}.` }) +
    bloque(
      { C: total, D: totalBenef, E: 3, F: total * cuantia, G: cuantia, H: cuantia / 3 },
      (i) => ({ C: base + i * 10, D: (base + i * 10) * 3, E: 3, F: (base + i * 10) * cuantia, G: cuantia + i, H: (cuantia + i) / 3 }),
    );
  const bas = Math.floor(total * 0.3), com = Math.floor(total * 0.3), cap = total - bas - com;
  const s12 = bloque(
    { C: total, D: bas, E: com, F: cap, G: cuantia, H: 620, I: 940, J: 124 },
    (i) => ({ C: base + i * 10, D: 100, E: 100, F: base + i * 10 - 200, G: cuantia, H: 620, I: 940, J: 124 }),
  );
  const s13 = bloque(
    { C: totalBenef, D: bas * 2, E: com * 3, F: totalBenef - bas * 2 - com * 3 },
    (i) => ({ C: (base + i * 10) * 3, D: 200, E: 300, F: (base + i * 10) * 3 - 500 }),
  );
  const s21 = bloque({ C: prevTotal, E: total }, (i) => ({ C: prevBase + i * 10, E: base + i * 10 }));
  const s22 = bloque({ C: prevTotal * 3, E: totalBenef }, (i) => ({ C: (prevBase + i * 10) * 3, E: (base + i * 10) * 3 }));
  const s25 = bloque({ C: cuantia - 20, E: cuantia }, () => ({ C: cuantia - 20, E: cuantia }));
  const s31 = bloque({ C: acumTotal }, (i) => ({ C: acumBase + i * 10 }));
  const s33 = bloque(
    { C: acumBenefTotal, D: acumTotal * 2, E: acumTotal },
    (i) => ({ C: (acumBase + i * 10) * 3, D: (acumBase + i * 10) * 2, E: acumBase + i * 10 }),
  );

  const sheets = [
    ["IMV. 1.1. Principales datos", s11],
    ["IMV. 1.2. Hogares y cuantías", s12],
    ["IMV. 1.3. Benef, cuant. y ratio", s13],
    ["IMV. 2.1. Ev. Prestaciones", s21],
    ["IMV. 2.2. Ev. Beneficiarios", s22],
    ["IMV. 2.5. Ev. Cuantía hogar", s25],
    ["IMV. 3.1. Altas prest sexo", s31],
    ["IMV. 3.3. Altas beneficiarios", s33],
  ];
  return zipSync({
    "xl/workbook.xml": strToU8(`<workbook><sheets>${sheets.map(([name], i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join("")}</sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<Relationships>${sheets.map((_, i) => `<Relationship Id="r${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`),
    "xl/sharedStrings.xml": strToU8("<sst/>"),
    ...Object.fromEntries(sheets.map(([, xml], i) => [`xl/worksheets/sheet${i + 1}.xml`, strToU8(`<worksheet><sheetData>${xml}</sheetData></worksheet>`)])),
  });
}

describe("Ingreso Mínimo Vital (OD-115)", () => {
  it("lee un dosier mensual y comprueba que las comunidades suman el total", () => {
    const d = leerImv(dosier({ mes: "noviembre", ano: 2026, base: 1000, cuantia: 518.93, acumBase: 1600 }));
    expect(d.periodo).toBe("2026-11");
    expect(d.enVigor.total.prestaciones).toBe(20710);
    expect(d.acumulado.total.prestaciones).toBe(32110);
    expect(d.haceUnAno.periodo).toBe("2025-11");
    expect(() => leerImv(dosier({ descuadra: 5 }))).toThrow(/no suman el total/);
  });

  it("distingue hogares en vigor de acumulados y deja huecos en null, nunca en cero", () => {
    const antes = seriePasadoImv([dosier({ mes: "enero", ano: 2024, base: 800, prevBase: 700, cuantia: 500, acumBase: 1100 })]);
    expect(antes["2023-01"]).toEqual([15010, 45030, 480, null, null]);
    expect(antes["2024-01"]).toEqual([16910, 50730, 500, 22610, 67830]);

    const pagina = imv([dosier({ mes: "marzo", ano: 2024, base: 820, prevBase: 710, cuantia: 510, acumBase: 1150 })], antes);
    expect(pagina.hasta).toBe("2024-03");
    // 2024-02 no estaba: debe quedar en null, no en 0.
    const iFeb = pagina.graficos[0].periodos.indexOf("2024-02");
    expect(iFeb).toBeGreaterThan(0);
    expect(pagina.graficos[0].series[0].valores[iFeb]).toBeNull();
    expect(pagina.graficos[0].series[1].valores[0]).toBeNull();
    // Cifras en vigor y mención clara del acumulado.
    expect(pagina.cifras[0].valor).toBe(17290);
    expect(pagina.cifras[1].texto).toContain("acumulados");
    expect(pagina.cifras[2]).toMatchObject({ valor: 510, unidad: "€" });
    // Tres tablas: en vigor por comunidad, acumulado por comunidad y por tipo.
    expect(pagina.tablas).toHaveLength(3);
    expect(pagina.tablas[0].filas).toHaveLength(19);
    expect(pagina.tablas[1].filas).toHaveLength(19);
    expect(pagina.tablas[2].filas).toHaveLength(3);
    expect(pagina.tablas[0].pie[1]).toBe(17290);
    expect(pagina.tablas[1].pie[1]).toBe(23560);
  });
});
