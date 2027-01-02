import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import {
  CCAA_ORDEN,
  extraerAvanceMapa,
  leerAvanceMapaGrabado,
  listarAvancesMapa,
  localizarUltimoAvanceMapa,
  prepararAvanceMapa,
  reducirAvanceMapa,
  validarAvanceMapa,
} from "./mapa-cosechas.mjs";

const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function colLetra(idx) {
  let n = idx + 1, s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Construye un cuaderno .xlsm mínimo e inventado en memoria (datos ficticios de prueba). */
function cuadernoFicticio({
  edicion = "SEPTIEMBRE 2026",
  cultivosResumen = 22,
  desajusteEspana = 0,
  propiedadOculta = "SENTINEL_DATO_FICTICIO_NO_EXTRAER",
} = {}) {
  const filasResumen = [
    ["RESUMEN DE LOS AVANCES DE SUPERFICIES Y PRODUCCIONES AGRÍCOLAS", ...Array(11).fill(null), edicion],
    [],
    [null, null, null, "SUPERFICIES (Miles de Hectáreas)", null, null, null, null, null, "PRODUCCIONES (Miles de Toneladas)"],
    ["CULTIVOS", null, null, null, "PROVIS.", "PROVIS.", "AVANCE", 2026, null, null, "PROVIS.", "PROVIS.", "AVANCE", 2026],
    [null, null, "TIPO SUPERFICIE(*)", "MES (*)", 2024, 2025, 2026, "2025=100", null, "MES (*)", 2024, 2025, 2026, "2025=100"],
    ["CEREALES"],
    ["trigo. resumen general", null, "cosechada", 9, 100, 110, 95, 86.36, null, 9, 300, 350, 280, 80],
    ["cebada total", null, "cosechada", 9, 200, 210, 190, 90.48, null, 9, 500, 520, 440, 84.62],
    ["VIÑEDO"],
    ["total vino", null, null, null, null, null, null, null, null, 9, 1000, 950, 1100, 115.79],
    ["OLIVAR"],
    ["aceite de oliva total", null, null, null, null, null, null, null, null, 9, 50, 40, 60, 150],
  ];
  // Relleno mínimo e inventado hasta alcanzar el número mínimo exigido por el validador.
  for (let i = 1; i <= cultivosResumen - 4; i++) {
    filasResumen.push([`cultivo ficticio ${i}`, null, "cosechada", 9, 10 + i, 11 + i, 12 + i, 100, null, 9, 20 + i, 21 + i, 22 + i, 100]);
  }

  const hojaCcaa = (titulo, sCada, pCada, { soloProd = false, ajuste = 0 } = {}) => {
    const filas = [
      ["AVANCES DE SUPERFICIE Y PRODUCCIÓN"],
      [titulo, ...Array(8).fill(null), edicion],
      [soloProd ? null : "SUPERFICIE COSECHADA(*)"],
      ["PROVINCIAS", null, "SUPERFICIES (HA)", null, null, null, null, "PRODUCCIONES (1000 TM)"],
      ["Y"],
      ["CC-AA", null, 2024, 2025, 2026, 2026, null, 2024, 2025, 2026, 2026],
      [],
      [],
    ];
    for (const ccaa of CCAA_ORDEN) {
      const s = soloProd ? 0 : sCada;
      filas.push([ccaa.toUpperCase(), null, s, s, s, 100, null, pCada, pCada, pCada, 100]);
    }
    const n = CCAA_ORDEN.length;
    filas.push([
      "ESPAÑA", null,
      soloProd ? 0 : sCada * n, soloProd ? 0 : sCada * n, soloProd ? 0 : sCada * n, 100,
      null, pCada * n, pCada * n, pCada * n + ajuste, 100,
    ]);
    return filas;
  };

  const sheetXml = (filas) =>
    `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${filas
      .map((fila, r) => {
        const celdas = fila
          .map((v, c) => {
            if (v === null || v === undefined) return "";
            const ref = `${colLetra(c)}${r + 1}`;
            return typeof v === "number"
              ? `<c r="${ref}"><v>${v}</v></c>`
              : `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
          })
          .join("");
        return celdas ? `<row r="${r + 1}">${celdas}</row>` : "";
      })
      .join("")}</sheetData></worksheet>`;

  const hojas = [
    ["resumen nacional", filasResumen],
    ["Tri6ral", hojaCcaa("TRIGO. RESUMEN GENERAL", 1000, 10, { ajuste: desajusteEspana })],
    ["Ace146tal", hojaCcaa("ACEITE DE OLIVA TOTAL", 0, 2, { soloProd: true })],
    ["TOT139ino", hojaCcaa("TOTAL VINO", 0, 50, { soloProd: true })],
  ];

  const wb = `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hojas
    .map(([name], i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join("")}</sheets></workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas
    .map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join("")}</Relationships>`;

  const archivos = {
    // Propiedades ficticias que nunca deben leerse ni aparecer en el extracto.
    "docProps/core.xml": strToU8(`<cp:coreProperties><dc:creator>${propiedadOculta}</dc:creator><cp:lastModifiedBy>${propiedadOculta}</cp:lastModifiedBy></cp:coreProperties>`),
    "xl/workbook.xml": strToU8(wb),
    "xl/_rels/workbook.xml.rels": strToU8(rels),
  };
  hojas.forEach(([, filas], i) => {
    archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(filas));
  });
  return Buffer.from(zipSync(archivos));
}

describe("avances mensuales de cosechas del MAPA (OD-120)", () => {
  it("localiza las ediciones .xlsm del índice y elige la más reciente", async () => {
    const html = `
      <a href="/dam/mapa/contenido/2026/cuaderno_abril2026.xlsm">Avances abril (Excel)</a>
      <a href="/es/dam/jcr:1111/cuaderno_Agosto2026.aaaa.xlsm">Avances agosto (Excel)</a>
      <a href="/es/dam/jcr:2222/cuaderno_Septiembre2026.bbbb.xlsm">Avances septiembre (Excel)</a>
      <a href="/dam/mapa/contenido/2024/cuaderno_enero2024.xls">Avances enero 2024</a>
      <a href="https://ejemplo.externo/cuaderno_diciembre2026.xlsm">Externo</a>
    `;
    expect(listarAvancesMapa(html).map((e) => e.edicion)).toEqual(["2026-04", "2026-08", "2026-09"]);
    expect(localizarUltimoAvanceMapa(html)).toMatchObject({
      edicion: "2026-09",
      url: "https://www.mapa.gob.es/es/dam/jcr:2222/cuaderno_Septiembre2026.bbbb.xlsm",
    });
    const prep = await prepararAvanceMapa(async () => html);
    expect(prep).toEqual({
      edicion: "2026-09",
      url: "https://www.mapa.gob.es/es/dam/jcr:2222/cuaderno_Septiembre2026.bbbb.xlsm",
    });
  });

  it("reduce en memoria a JSON determinista sin filtrar docProps ni confundir sin dato con cero", () => {
    const sentinel = "SENTINEL_PROPIEDAD_OCULTA_999";
    const bytes1 = cuadernoFicticio({ propiedadOculta: sentinel });
    const bytes2 = cuadernoFicticio({ propiedadOculta: "OTRA_PROPIEDAD_DISTINTA" });

    const out1 = reducirAvanceMapa(bytes1, { contexto: { edicion: "2026-09" } });
    const out2 = reducirAvanceMapa(bytes2, { contexto: { edicion: "2026-09" } });

    expect(out1).toBe(out2);
    expect(out1).not.toContain(sentinel);
    expect(out1).not.toContain("OTRA_PROPIEDAD_DISTINTA");

    const dato = leerAvanceMapaGrabado(Buffer.from(out1, "utf8"));
    expect(dato.edicion).toBe("2026-09");
    expect(dato.comprobacion).toEqual({ celdasComprobadas: 12, celdasCuadran: 12, ajustesMapa: [] });

    // Aceite y vino: superficie es null (no existe), nunca 0; vino en miles de hl.
    const aceite = dato.territorios.find((t) => t.clave === "aceite de oliva total");
    expect(aceite.uSup).toBeNull();
    expect(aceite.uProd).toBe("miles de t");
    expect(aceite.espS).toEqual([null, null, null]);
    expect(aceite.ccaa["Andalucía"].s).toEqual([null, null, null]);

    const vino = dato.territorios.find((t) => t.clave === "total vino");
    expect(vino.uProd).toBe("miles de hl");
    expect(vino.espS).toEqual([null, null, null]);
  });

  it("falla en voz alta si cambia la edición esperada, faltan cultivos o las sumas discrepan gravemente", () => {
    expect(() => extraerAvanceMapa(cuadernoFicticio(), { edicionEsperada: "2026-10" })).toThrow(/esperaba 2026-10/);
    expect(() => extraerAvanceMapa(cuadernoFicticio({ cultivosResumen: 5 }))).toThrow(/faltan cultivos/);
    expect(() => extraerAvanceMapa(cuadernoFicticio({ desajusteEspana: 500 }))).toThrow(/discrepa gravemente/);
    expect(() => validarAvanceMapa({ version: 1, edicion: "mal", resumen: [], territorios: [] })).toThrow(/edición inválida/);
  });
});
