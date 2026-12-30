import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { leerAforoNavarra, leerDbf } from "./dbf.mjs";

/** Construye un DBF mínimo válido (dBASE III, Windows-1252) para pruebas. */
function creaDbf(campos, filas, { fecha = [126, 6, 26] } = {}) {
  const tamCabecera = 32 + campos.length * 32 + 1;
  const tamRegistro = 1 + campos.reduce((s, c) => s + c.longitud, 0);
  const out = new Uint8Array(tamCabecera + filas.length * tamRegistro + 1);
  const dv = new DataView(out.buffer);
  out[0] = 0x03;
  out[1] = fecha[0];
  out[2] = fecha[1];
  out[3] = fecha[2];
  dv.setUint32(4, filas.length, true);
  dv.setUint16(8, tamCabecera, true);
  dv.setUint16(10, tamRegistro, true);
  out[29] = 0x03; // Windows-1252

  campos.forEach((c, i) => {
    const p = 32 + i * 32;
    for (let j = 0; j < c.nombre.length && j < 11; j++) out[p + j] = c.nombre.charCodeAt(j);
    out[p + 11] = c.tipo.charCodeAt(0);
    out[p + 16] = c.longitud;
  });
  out[tamCabecera - 1] = 0x0d;

  filas.forEach((f, idx) => {
    let p = tamCabecera + idx * tamRegistro;
    out[p++] = f._borrado ? 0x2a : 0x20;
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

describe("leerDbf y leerAforoNavarra", () => {
  const campos = [
    { nombre: "IDESTACION", tipo: "N", longitud: 6 },
    { nombre: "ESTACION", tipo: "C", longitud: 10 },
    { nombre: "CARRETERA", tipo: "C", longitud: 10 },
    { nombre: "DENOMINACI", tipo: "C", longitud: 30 },
    { nombre: "CATEGORIA", tipo: "C", longitud: 16 },
    { nombre: "IMDTOTAL", tipo: "N", longitud: 8 },
    { nombre: "IMDPESADOS", tipo: "N", longitud: 8 },
    { nombre: "IMDLIGEROS", tipo: "N", longitud: 8 },
    { nombre: "FECHADATE", tipo: "D", longitud: 8 },
  ];

  it("lee campos numéricos, texto en Windows-1252, huecos y salta registros borrados", () => {
    const dbf = creaDbf(campos, [
      { IDESTACION: 83, ESTACION: "ETD-083", CARRETERA: "AP-15", DENOMINACI: "Noáin - Tajonar", CATEGORIA: "Permanente", IMDTOTAL: 63310, IMDPESADOS: 7615, IMDLIGEROS: 55695, FECHADATE: "20240601" },
      { IDESTACION: 99, ESTACION: "ETD-099", CARRETERA: "NA-100", DENOMINACI: "Borrada", CATEGORIA: "Cobertura", IMDTOTAL: 100, IMDPESADOS: 10, IMDLIGEROS: 90, FECHADATE: "20240601", _borrado: true },
      { IDESTACION: 76, ESTACION: "ETD-076", CARRETERA: "AP-15", DENOMINACI: "Castejón", CATEGORIA: "Permanente", IMDTOTAL: 5058, IMDPESADOS: null, IMDLIGEROS: 5058, FECHADATE: "20250601" },
    ]);
    const r = leerDbf(dbf);
    expect(r.fecha).toBe("2026-06-26");
    expect(r.filas).toHaveLength(2);
    expect(r.filas[0]).toMatchObject({ IDESTACION: 83, DENOMINACI: "Noáin - Tajonar", IMDTOTAL: 63310, IMDPESADOS: 7615 });
    expect(r.filas[1]).toMatchObject({ IDESTACION: 76, DENOMINACI: "Castejón", IMDPESADOS: null });
  });

  it("extrae el DBF y la fecha de revisión del XML desde el ZIP", () => {
    const dbf = creaDbf(campos, [
      { IDESTACION: 83, ESTACION: "ETD-083", CARRETERA: "AP-15", DENOMINACI: "Noain N - Pamp. S", CATEGORIA: "Permanente", IMDTOTAL: 65429, IMDPESADOS: 7617, IMDLIGEROS: 57812, FECHADATE: "20250601" },
    ]);
    const xml = `<gmd:MD_Metadata><gmd:CI_Date><gmd:date><gco:Date>2026-06-22</gco:Date></gmd:date><gmd:dateType><gmd:CI_DateTypeCode codeListValue="revision">revision</gmd:CI_DateTypeCode></gmd:dateType></gmd:CI_Date></gmd:MD_Metadata>`;
    const zip = zipSync({ "INFRAE_Sym_AforoTrafico_DT.dbf": dbf, "spaSITNAINFRAE_Sym_AforoTrafico_DT.xml": strToU8(xml) });
    const r = leerAforoNavarra(zip);
    expect(r.fechaRevision).toBe("2026-06-22");
    expect(r.fechaDbf).toBe("2026-06-26");
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0].IMDTOTAL).toBe(65429);
  });
});
