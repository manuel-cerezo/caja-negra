import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { impuestos, leerRecaudacion } from "./caja-impuestos.mjs";
import { problemaPagina } from "./caja.mjs";

const cel = (ref, v) =>
  v == null ? `<c r="${ref}"/>` : typeof v === "string" ? `<c r="${ref}" t="str"><v>${v}</v></c>` : `<c r="${ref}"><v>${v}</v></c>`;
const fila = (n, celdas) => `<row r="${n}">${celdas.map(([c, v]) => cel(`${c}${n}`, v)).join("")}</row>`;

const CABECERA = [
  fila(2, [
    ["A", "PERIODO"], ["D", "Ingresos tributarios"],
    ["J", "Impuesto sobre la Renta de las Personas Físicas"], ["K", "Impuesto sobre Sociedades"],
    ["L", "Impuesto sobre la Renta de No Residentes"], ["M", "Impuesto sobre el Valor Añadido"],
    ["N", "Impuestos Especiales"], ["O", "Resto de ingresos tributarios"],
  ]),
  fila(3, [
    ["D", "Ingresos brutos"], ["E", "Devoluciones"], ["F", "Ingresos netos"],
    ["J", "Ingresos netos"], ["K", "Ingresos netos"], ["L", "Ingresos netos"],
    ["M", "Ingresos netos"], ["N", "Ingresos netos"], ["O", "Ingresos netos"],
  ]),
  fila(5, [["G", "Estado"], ["H", "AA.TT."]]),
].join("");

/** Construye un Excel mínimo con la hoja «Ingresos tributarios». */
function libro(meses) {
  const cuerpo = meses.map((m, i) => {
    const r = 8 + i;
    if (m.vacio) return fila(r, [["A", m.ano], ["B", m.mes]]);
    const total = m.total ?? (m.irpf + m.sociedades + (m.irnr ?? 0) + m.iva + m.iiee + m.resto);
    const estado = m.estado ?? Math.round(total * 0.6);
    const aatt = m.aatt ?? total - estado;
    return fila(r, [
      ["A", m.ano], ["B", m.mes],
      ["D", total + 500_000], ["E", -500_000], ["F", total],
      ["G", estado], ["H", aatt],
      ["J", m.irpf], ["K", m.sociedades], ["L", m.irnr],
      ["M", m.iva], ["N", m.iiee], ["O", m.resto],
    ]);
  }).join("");
  return zipSync({
    "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="Ingresos tributarios" sheetId="1" r:id="r1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/sharedStrings.xml": strToU8(""),
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${CABECERA}${cuerpo}</sheetData></worksheet>`),
  });
}

function serie(anos, hastaMesUltimo = 11, ajuste = () => ({})) {
  const lista = [];
  for (const ano of anos) {
    const max = ano === anos.at(-1) ? hastaMesUltimo : 12;
    for (let mes = 1; mes <= 12; mes++) {
      if (mes > max) { lista.push({ ano, mes, vacio: true }); continue; }
      const factor = 1 + (ano - anos[0]) * 0.1;
      lista.push({
        // La AEAT guarda los años antiguos como texto y los recientes como número.
        ano: ano === anos[0] ? String(ano) : ano,
        mes,
        irpf: Math.round(10_000_000 * factor),
        sociedades: Math.round(3_000_000 * factor),
        irnr: ano === anos[0] && mes === 1 ? null : Math.round(400_000 * factor),
        iva: Math.round(7_000_000 * factor),
        iiee: Math.round(1_500_000 * factor),
        resto: Math.round(1_000_000 * factor),
        ...ajuste(ano, mes),
      });
    }
  }
  return lista;
}

describe("la recaudación tributaria de la AEAT", () => {
  it("distingue el mes del acumulado, respeta huecos y omite variación en saldos negativos", () => {
    const bytes = libro(serie([2024, 2025, 2026], 11, (ano, mes) => (mes === 11 && ano >= 2025 ? { sociedades: ano === 2025 ? -140_000 : -4_000 } : {})));
    const leidos = leerRecaudacion(bytes);
    expect(leidos).toHaveLength(35);
    expect(leidos[0].irnr).toBeNull();
    expect(leidos.at(-1).periodo).toBe("2026-11");

    const r = impuestos(bytes, { modificado: "Wed, 23 Dec 2026 12:42:08 GMT" });
    expect(r.hasta).toBe("2026-11");
    expect(r.actualizado).toBe("2026-12-23");
    expect(r.graficos[0].periodos).toEqual(["2024", "2025"]);
    expect(r.graficos[2].periodos).toHaveLength(35);
    expect(r.tablas[0].columnas[1].nombre).toBe("Noviembre 2026");
    expect(r.tablas[0].columnas[3].nombre).toBe("Ene–nov 2026");
    const filaIs = r.tablas[0].filas.find(([n]) => n.includes("Sociedades"));
    expect(filaIs[1]).toBe(-4);
    expect(filaIs[2]).toBeNull();
    expect(filaIs[3]).toBeGreaterThan(30_000);
    expect(filaIs[4]).toBeTypeOf("number");
    expect(r.tablas[2].filas[0][0]).toBe("2026 (ene–nov)");
    expect(problemaPagina({ slug: "impuestos", fuentes: ["aeat-recaudacion"], ...r }, null)).toBeNull();
  });

  it("en diciembre el acumulado es el año completo y no duplica la fila en la tabla anual", () => {
    const r = impuestos(libro(serie([2024, 2025, 2026], 12)));
    expect(r.hasta).toBe("2026-12");
    expect(r.tablas[0].columnas[3].nombre).toBe("Todo 2026");
    expect(r.tablas[2].filas.map((f) => f[0])).toEqual(["2026", "2025", "2024"]);
  });

  it("falla si las partes no cuadran con el total o si la serie viene incompleta", () => {
    const roto = libro(serie([2024, 2025, 2026], 11, (a, m) => (a === 2026 && m === 11 ? { total: 99_999_999 } : {})));
    expect(() => leerRecaudacion(roto)).toThrow(/no suman el total/);
    const corto = libro(serie([2026], 6));
    expect(() => leerRecaudacion(corto)).toThrow(/incompleta/);
  });

  it("lo publicado cuadra con la hoja oficial de la AEAT", () => {
    const pub = JSON.parse(readFileSync("public/data/caja/impuestos.json", "utf8"));
    expect(pub.slug).toBe("impuestos");
    expect(pub.fuentes).toEqual(["aeat-recaudacion"]);
    expect(pub.hasta).toBe("2026-11");
    expect(pub.actualizado).toBe("2026-12-23");
    expect(pub.cifras.map((c) => c.valor)).toEqual([24909, 332032, 10.2]);
    expect(pub.graficos[0].periodos[0]).toBe("1995");
    expect(pub.graficos[2].periodos).toHaveLength(383);
    expect(problemaPagina(pub, pub)).toBeNull();
  });
});
