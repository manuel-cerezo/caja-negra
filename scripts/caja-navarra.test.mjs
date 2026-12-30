import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { problemaPagina } from "./caja.mjs";
import { traficoNavarra } from "./caja-navarra.mjs";

function creaDbf(campos, filas) {
  const tamCabecera = 32 + campos.length * 32 + 1;
  const tamRegistro = 1 + campos.reduce((s, c) => s + c.longitud, 0);
  const out = new Uint8Array(tamCabecera + filas.length * tamRegistro + 1);
  const dv = new DataView(out.buffer);
  out[0] = 0x03; out[1] = 126; out[2] = 6; out[3] = 26;
  dv.setUint32(4, filas.length, true); dv.setUint16(8, tamCabecera, true); dv.setUint16(10, tamRegistro, true);
  out[29] = 0x03;
  campos.forEach((c, i) => {
    const p = 32 + i * 32;
    for (let j = 0; j < c.nombre.length && j < 11; j++) out[p + j] = c.nombre.charCodeAt(j);
    out[p + 11] = c.tipo.charCodeAt(0); out[p + 16] = c.longitud;
  });
  out[tamCabecera - 1] = 0x0d;
  filas.forEach((f, idx) => {
    let p = tamCabecera + idx * tamRegistro;
    out[p++] = 0x20;
    for (const c of campos) {
      const val = f[c.nombre] == null ? "" : String(f[c.nombre]);
      const texto = c.tipo === "N" ? val.padStart(c.longitud, " ") : val.padEnd(c.longitud, " ");
      for (let j = 0; j < c.longitud; j++) out[p + j] = texto.charCodeAt(j) & 0xff;
      p += c.longitud;
    }
  });
  out[out.length - 1] = 0x1a;
  return out;
}

const CAMPOS = [
  { nombre: "IDESTACION", tipo: "N", longitud: 6 },
  { nombre: "ESTACION", tipo: "C", longitud: 10 },
  { nombre: "CARRETERA", tipo: "C", longitud: 10 },
  { nombre: "DENOMINACI", tipo: "C", longitud: 32 },
  { nombre: "CATEGORIA", tipo: "C", longitud: 16 },
  { nombre: "IMDTOTAL", tipo: "N", longitud: 8 },
  { nombre: "IMDPESADOS", tipo: "N", longitud: 8 },
  { nombre: "IMDLIGEROS", tipo: "N", longitud: 8 },
  { nombre: "FECHADATE", tipo: "D", longitud: 8 },
];

const XML = `<gmd:MD_Metadata><gmd:CI_Date><gmd:date><gco:Date>2026-06-22</gco:Date></gmd:date><gmd:dateType><gmd:CI_DateTypeCode codeListValue="revision">revision</gmd:CI_DateTypeCode></gmd:dateType></gmd:CI_Date></gmd:MD_Metadata>`;

function muestraZip(filas) {
  return zipSync({
    "INFRAE_Sym_AforoTrafico_DT.dbf": creaDbf(CAMPOS, filas),
    "spaSITNAINFRAE_Sym_AforoTrafico_DT.xml": strToU8(XML),
  });
}

describe("tráfico en carreteras de Navarra (OD-142)", () => {
  it("calcula máximos, porcentaje de pesados y variación solo sobre estaciones comunes", () => {
    const zip = muestraZip([
      // 2024: dos comunes + una que desaparece en 2025
      { IDESTACION: 83, ESTACION: "ETD-083", CARRETERA: "AP-15", DENOMINACI: "Noáin - Tajonar", CATEGORIA: "Permanente", IMDTOTAL: 63310, IMDPESADOS: 7615, IMDLIGEROS: 55695, FECHADATE: "20240601" },
      { IDESTACION: 14, ESTACION: "ETD-014", CARRETERA: "PA-30", DENOMINACI: "Mendillorri Sur", CATEGORIA: "Permanente", IMDTOTAL: 55618, IMDPESADOS: 3191, IMDLIGEROS: 52427, FECHADATE: "20240601" },
      { IDESTACION: 901, ESTACION: "ETD-901", CARRETERA: "NA-9000", DENOMINACI: "Tramo solo 2024", CATEGORIA: "Cobertura", IMDTOTAL: 500, IMDPESADOS: 20, IMDLIGEROS: 480, FECHADATE: "20240601" },
      // 2025: las dos comunes + una nueva local con poco tráfico
      { IDESTACION: 83, ESTACION: "ETD-083", CARRETERA: "AP-15", DENOMINACI: "Noain N - Pamp. S", CATEGORIA: "Permanente", IMDTOTAL: 65429, IMDPESADOS: 7617, IMDLIGEROS: 57812, FECHADATE: "20250601" },
      { IDESTACION: 14, ESTACION: "ETD-014", CARRETERA: "PA-30", DENOMINACI: "Mendillorri", CATEGORIA: "Permanente", IMDTOTAL: 57024, IMDPESADOS: 3148, IMDLIGEROS: 53876, FECHADATE: "20250601" },
      { IDESTACION: 902, ESTACION: "ETD-902", CARRETERA: "NA-9001", DENOMINACI: "Tramo nuevo 2025", CATEGORIA: "Cobertura", IMDTOTAL: 1000, IMDPESADOS: 50, IMDLIGEROS: 950, FECHADATE: "20250601" },
    ]);

    const r = traficoNavarra(zip);
    expect(r.hasta).toBe("2025");
    expect(r.actualizado).toBe("2026-06-22");
    expect(r.graficos).toEqual([]);
    expect(r.cifras[0]).toMatchObject({ valor: 65429, unidad: "veh./día" });
    // Comunes (83 y 14): (65429+57024) / (63310+55618) = 122453 / 118928 = +3.0 %
    expect(r.cifras[1]).toMatchObject({ valor: 3, unidad: "%", signo: true });
    expect(r.cifras[1].texto).toContain("2 estaciones medidas en 2024 y 2025");
    // Pesados 2025: (7617+3148+50) / (65429+57024+1000) = 10815 / 123453 = 8.8 %
    expect(r.cifras[2]).toMatchObject({ valor: 8.8, unidad: "%" });

    // La estación nueva en 2025 no tiene variación interanual (null, no 0)
    const tramos = r.tablas[2];
    const nueva = tramos.filas.find((f) => f[1] === "ETD-902");
    expect(nueva[5]).toBeNull();
    expect(problemaPagina({ slug: "trafico-navarra", fuentes: ["navarra-trafico"], ...r }, null)).toBeNull();
  });

  it("el fichero publicado de /trafico-navarra es válido y refleja las cifras reales de 2025", () => {
    const pub = JSON.parse(readFileSync("public/data/caja/trafico-navarra.json", "utf8"));
    expect(pub.slug).toBe("trafico-navarra");
    expect(pub.fuentes).toEqual(["navarra-trafico"]);
    expect(pub.hasta).toBe("2025");
    expect(pub.actualizado).toBe("2026-06-22");
    expect(pub.cifras[0].valor).toBe(65429);
    expect(pub.cifras[1].valor).toBe(2.5);
    expect(problemaPagina(pub, null)).toBeNull();
  });
});
