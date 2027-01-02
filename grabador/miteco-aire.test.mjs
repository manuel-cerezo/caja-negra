// Pruebas del reductor en memoria y lector de calidad del aire del MITECO (OD-57).
// Todos los libros .xlsx de este fichero son mínimos e INVENTADOS para pruebas; nunca incluyen datos reales ni nombres reales.
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { compararLecturas } from "./comparar.mjs";
import {
  compararEstacionesAire,
  compararEvaluacionAire,
  ENLACE_EVALUACION,
  ENLACES_ESTACIONES,
  leerEstacionesReducidas,
  leerEvaluacionReducida,
  reducirEstacionesAire,
  reducirEvaluacionAire,
} from "./miteco-aire.mjs";

const xmlEscape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function colLetra(i) {
  let n = i + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Construye en memoria un .xlsx mínimo de prueba (incluye docProps/core.xml ficticio para verificar que nunca se lee ni se conserva). */
function libroInventado(hojas) {
  const strings = [];
  const strIdx = new Map();
  const sId = (t) => {
    const s = String(t);
    if (!strIdx.has(s)) {
      strIdx.set(s, strings.length);
      strings.push(s);
    }
    return strIdx.get(s);
  };

  const archivos = {
    "docProps/core.xml": strToU8(
      '<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>AUTOR_FICTICIO_PRUEBA</dc:creator><cp:lastModifiedBy>EDITOR_FICTICIO_PRUEBA</cp:lastModifiedBy></cp:coreProperties>',
    ),
  };

  const sheetTags = [];
  const relTags = [];
  hojas.forEach(({ nombre, filas }, idx) => {
    const n = idx + 1;
    sheetTags.push(`<sheet name="${xmlEscape(nombre)}" sheetId="${n}" r:id="rId${n}"/>`);
    relTags.push(
      `<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`,
    );
    const rowXml = filas
      .map((fila, rIdx) => {
        const celdas = fila
          .map((val, cIdx) => {
            if (val === null || val === undefined || val === "") return "";
            const ref = `${colLetra(cIdx)}${rIdx + 1}`;
            if (typeof val === "number") return `<c r="${ref}"><v>${val}</v></c>`;
            return `<c r="${ref}" t="s"><v>${sId(val)}</v></c>`;
          })
          .filter(Boolean)
          .join("");
        return `<row r="${rIdx + 1}">${celdas}</row>`;
      })
      .join("");
    archivos[`xl/worksheets/sheet${n}.xml`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXml}</sheetData></worksheet>`,
    );
  });

  archivos["xl/workbook.xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetTags.join("")}</sheets></workbook>`,
  );
  archivos["xl/_rels/workbook.xml.rels"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relTags.join("")}</Relationships>`,
  );
  archivos["xl/sharedStrings.xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${strings.map((s) => `<si><t>${xmlEscape(s)}</t></si>`).join("")}</sst>`,
  );
  return zipSync(archivos);
}

const CAB_EVAL = [
  "CCAA", "CODIGO_ZONA", "MAGNITUD", "EOI_STATION_CODE", "TIPO_EVAL", "PUNTO_MUESTREO",
  "VALOR_LEGISLADO", "ESTADISTICO", "VALOR", "SIT", "SITUACION", "COMENTARIOS",
  "P_DATOS", "ESTACION", "TIPO_ESTA", "NOMBRE_ZONA", "SUPERACION",
];
const CAB_DESC = [
  "cod_nacional", "cod_europeo", "es_ccaa", "nombre", "tipo", "magni", "punto_muestreo",
  "unidad", "n_datos", "n_datos_v", "MEDIA", "MEDIA_DESC", "P_90.4", "P_90.4_DESC", "SUP_50", "SUP_50_DESC",
];
const CAB_META = [
  "COD_LOCAL", "PROVINCIA", "MUNICIPIO", "ESTACION", "COD_ESTACION_DEM", "N_RED", "NOMBRE",
  "FECHA_INI", "FECHA_FIN", "LATITUD_G", "LONGITUD_G", "ALTITUD", "N_CCAA", "N_PROVINCIA",
  "N_MUNICIPIO", "TIPO_ESTACION", "TIPO_AREA", "TIPO_SUBAREA_RURAL", "EST", "ZONA", "DIRECCION",
];

describe("MITECO calidad del aire: reducción en memoria y lectura", () => {
  it("reduce la evaluación anual en memoria, descarta docProps y comentarios, y produce bytes estables", () => {
    const filaA = ["MADRID", "ES1301", "NO2", "ES9001A", "mediciones fijas", "28079001_8_8", "VLA", "media", 22.400000000000002, 1, "<VLA", "Nota inventada privada", 96.5, "ESTACION PRUEBA A", "UT", "MADRID", ""];
    const filaB = ["ASTURIAS", "ES0309", "PM10", "ES9002A", "mediciones fijas", "33024001_10_49", "VLD", "sup50", 41, 6, ">VLD", "P90.4 : 52", 97.2, "ESTACION PRUEBA B", "UI", "ZONA PRUEBA", "sup"];
    const filaModelo = ["MADRID", "ES1301", "NO2", "", "modelos/est. objetiva", "", "VLA", "media", "", 0, "<VLA", "Modelo", "", "", "", "MADRID", ""];

    const libro1 = libroInventado([
      { nombre: "Comentarios", filas: [["Versiones", "Fecha", "Comentario"], [1, 46295, "Texto interno de prueba"]] },
      { nombre: "C_F_Reg_eval", filas: [CAB_EVAL, filaB, filaModelo, filaA] },
      { nombre: "2025_resumen", filas: [[], ["", "Contaminante", "", "Total zonas", "Zonas >VL"], ["", "NO2", "Anual", 134, 0], ["", "PM10", "Diario", 138, "1(*)"], ["", "(*): Nota de descuento inventada"]] },
      { nombre: "Descuentos_2025", filas: [CAB_DESC, ["33024001", "ES9002A", "ASTURIAS", "ESTACION PRUEBA B", "UI", "PM10", "33024001_10_49", "µg/m3", 365, 355, 29, 23, 52, 40, 41, 16]] },
    ]);
    // Mismo contenido con filas en otro orden: debe generar exactamente los mismos bytes.
    const libro2 = libroInventado([
      { nombre: "C_F_Reg_eval", filas: [CAB_EVAL, filaA, filaB, filaModelo] },
      { nombre: "2025_resumen", filas: [[], ["", "Contaminante", "", "Total zonas", "Zonas >VL"], ["", "NO2", "Anual", 134, 0], ["", "PM10", "Diario", 138, "1(*)"], ["", "(*): Nota de descuento inventada"]] },
      { nombre: "Descuentos_2025", filas: [CAB_DESC, ["33024001", "ES9002A", "ASTURIAS", "ESTACION PRUEBA B", "UI", "PM10", "33024001_10_49", "µg/m3", 365, 355, 29, 23, 52, 40, 41, 16]] },
    ]);

    const json1 = reducirEvaluacionAire(libro1, { minimoEstaciones: 2 });
    const json2 = reducirEvaluacionAire(libro2, { minimoEstaciones: 2 });
    expect(json1).toBe(json2);
    expect(json1).not.toContain("AUTOR_FICTICIO_PRUEBA");
    expect(json1).not.toContain("EDITOR_FICTICIO_PRUEBA");
    expect(json1).not.toContain("Nota inventada privada");
    expect(json1).not.toContain("Texto interno de prueba");

    const parsed = leerEvaluacionReducida(json1);
    expect(parsed.ano).toBe(2025);
    expect(parsed.mediciones).toHaveLength(2);
    expect(parsed.mediciones[0][11]).toBe(22.4);
    expect(parsed.descuentos).toHaveLength(1);
    expect(parsed.descuentos[0][8]).toBe(16);
    expect(parsed.resumenZonas.filas).toHaveLength(2);
    expect(parsed.resumenZonas.notas).toEqual(["(*): Nota de descuento inventada"]);
  });

  it("reduce la metainformación de estaciones descartando docProps y dirección postal", () => {
    const libro = libroInventado([
      {
        nombre: "METAINFORMACIÓN_2025",
        filas: [
          CAB_META,
          ["28079001", 28, 79, 1, "ES9001A", "Red Prueba", "ESTACION PRUEBA A", "2000-01-01", "", 40.416779999999999, -3.70379, 650, "MADRID", "MADRID", "MADRID", "TRAFICO", "URBANA", "", "UT", "RESIDENCIAL", "CALLE SECRETA 123"],
          ["35016001", 35, 16, 1, "ES9002A", "Red Prueba", "ESTACION PRUEBA B", "2005-01-01", "", 28.12355, -15.43625, 25, "CANARIAS", "LAS PALMAS", "LAS PALMAS", "FONDO", "URBANA", "", "UF", "RESIDENCIAL", "AVENIDA PRIVADA 45"],
        ],
      },
    ]);

    const json = reducirEstacionesAire(libro, { minimoEstaciones: 2 });
    expect(json).not.toContain("AUTOR_FICTICIO_PRUEBA");
    expect(json).not.toContain("CALLE SECRETA 123");
    expect(json).not.toContain("AVENIDA PRIVADA 45");

    const parsed = leerEstacionesReducidas(json);
    expect(parsed.ano).toBe(2025);
    expect(parsed.estaciones).toHaveLength(2);
    expect(parsed.estaciones[0]).toEqual(["ES9001A", "ESTACION PRUEBA A", "MADRID", "MADRID", "MADRID", 40.41678, -3.70379, 650, "TRAFICO", "URBANA", "UT", "Red Prueba"]);
  });

  it("falla en voz alta ante formato cambiado, pocas estaciones o coordenadas fuera de España", () => {
    const sinHoja = libroInventado([{ nombre: "Otra", filas: [["A"], [1]] }]);
    expect(() => reducirEvaluacionAire(sinHoja, { minimoEstaciones: 1 })).toThrow(/C_F_Reg_eval/);
    expect(() => reducirEstacionesAire(sinHoja, { minimoEstaciones: 1 })).toThrow(/METAINFORMACI/);

    const malCoord = libroInventado([
      {
        nombre: "METAINFORMACIÓN_2025",
        filas: [
          CAB_META,
          ["28079001", 28, 79, 1, "ES9001A", "Red", "A", "", "", 55.0, 20.0, 10, "MADRID", "MADRID", "MADRID", "FONDO", "URBANA", "", "UF", "", ""],
        ],
      },
    ]);
    expect(() => reducirEstacionesAire(malCoord, { minimoEstaciones: 1 })).toThrow(/coordenadas fuera de rango/);
    expect(() => reducirEvaluacionAire(new Uint8Array([1, 2, 3]))).toThrow(/xlsx/);
  });

  it("detecta correcciones de cifras en el comparador", () => {
    const base = (val, descSup) =>
      reducirEvaluacionAire(
        libroInventado([
          {
            nombre: "C_F_Reg_eval",
            filas: [
              CAB_EVAL,
              ["MADRID", "ES1301", "NO2", "ES9001A", "mediciones fijas", "28079001_8_8", "VLA", "media", val, 1, "<VLA", "", 95.5, "ESTACION A", "UT", "MADRID", ""],
              ["ASTURIAS", "ES0309", "PM10", "ES9002A", "mediciones fijas", "33024001_10_49", "VLD", "sup50", 41, 6, ">VLD", "", 97.2, "ESTACION B", "UI", "ZONA B", "sup"],
            ],
          },
          { nombre: "2025_resumen", filas: [[], ["", "Contaminante", "", "Total zonas", "Zonas >VL"], ["", "NO2", "Anual", 134, 0]] },
          { nombre: "Descuentos_2025", filas: [CAB_DESC, ["33024001", "ES9002A", "ASTURIAS", "ESTACION B", "UI", "PM10", "33024001_10_49", "µg/m3", 365, 355, 29, 23, 52, 40, 41, descSup]] },
        ]),
        { minimoEstaciones: 2 },
      );

    const antes = compararEvaluacionAire(Buffer.from(base(22.4, 16)));
    const ahora = compararEvaluacionAire(Buffer.from(base(24.1, 16)));
    const diff = compararLecturas(antes, ahora);
    expect(diff.recuentos).toEqual({ corregida: 1 });
    expect(diff.cambios[0]).toMatchObject({ tipo: "corregida", columna: "valor", antes: 22.4, ahora: 24.1, periodo: "2025" });

    const meta1 = compararEstacionesAire(Buffer.from(JSON.stringify({ version: 1, ano: 2025, estaciones: [["ES9001A", "ESTACION A", "MADRID", "MADRID", "MADRID", 40.41, -3.7, 650, "TRAFICO", "URBANA", "UT", "Red"]] })));
    const meta2 = compararEstacionesAire(Buffer.from(JSON.stringify({ version: 1, ano: 2025, estaciones: [["ES9001A", "ESTACION A", "MADRID", "MADRID", "MADRID", 40.41, -3.7, 650, "FONDO", "URBANA", "UF", "Red"]] })));
    const meta3 = compararEstacionesAire(Buffer.from(JSON.stringify({ version: 1, ano: 2026, estaciones: [["ES9001A", "ESTACION A", "MADRID", "MADRID", "MADRID", 40.41, -3.7, 650, "FONDO", "URBANA", "UF", "Red"]] })));
    expect(compararLecturas(meta1, meta2).recuentos).toEqual({ corregida: 1 });
    expect(compararLecturas(meta1, meta3).recuentos).toEqual({ actualizada: 1 });
  });

  it("reconoce los enlaces oficiales de evaluación y metainformación en el HTML del MITECO", () => {
    const htmlDatos = '<a href="/content/dam/miteco/es/calidad-y-evaluacion-ambiental/sgalsi/atm%C3%B3sfera-y-calidad-del-aire/evaluaci%C3%B3n-2025/evaluacion_calidad_aire_espa%C3%B1a_2025.xlsx">Eval</a><a href="/es/calidad-y-evaluacion-ambiental/temas/atmosfera-y-calidad-del-aire/evaluacion-y-datos-de-calidad-del-aire/datos/datos-oficiales-2025.html">Datos 2025</a>';
    const htmlAnio = '<a href="/content/dam/miteco/es/calidad-y-evaluacion-ambiental/sgalsi/atm%c3%b3sfera-y-calidad-del-aire/evaluaci%c3%b3n-2025/Metainformaci%c3%b3n_2025.xlsx">Meta</a>';
    expect(ENLACE_EVALUACION.exec(htmlDatos)?.[1]).toMatch(/evaluacion_calidad_aire_espa%C3%B1a_2025\.xlsx$/);
    expect(ENLACES_ESTACIONES[0].exec(htmlDatos)?.[1]).toMatch(/datos-oficiales-2025\.html$/);
    expect(ENLACES_ESTACIONES[1].exec(htmlAnio)?.[1]).toMatch(/Metainformaci%c3%b3n_2025\.xlsx$/);
  });
});
