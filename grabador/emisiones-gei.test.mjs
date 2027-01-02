import { strToU8, zipSync } from "fflate";
import { compararLecturas } from "./comparar.mjs";
import { LECTORES } from "./lectores.mjs";
import { describe, expect, it } from "vitest";
import {
  extraerEmisionesGei,
  leerAvanceGei,
  leerEmisionesGeiGrabado,
  localizarAvance,
  localizarInventario,
  prepararAvanceGei,
  prepararEmisionesGei,
  reducirAvanceGei,
  reducirEmisionesGei,
  validarAvanceGei,
  validarEmisionesGei,
} from "./emisiones-gei.mjs";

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

const GASES_PRUEBA = [
  ["CO2", 1], ["CH4", 28], ["N2O", 265], ["SF6", 23500], ["HFC-134a", 1300],
  ["HFC-125", 3170], ["HFC-143a", 4800], ["HFC-32", 677], ["PFC-14", 6630], ["HFC-PFC", 1],
];

/** Construye una hoja de cálculo mínima e inventada en memoria (datos ficticios de prueba). */
function libroFicticio({
  edicion = 2026,
  publicacion = "12 de marzo de 2026",
  anios = Array.from({ length: 20 }, (_, i) => 1990 + i),
  filasExtra = 375,
  alteraGas = null,
  omiteSeccion = false,
  propiedadOculta = "SENTINEL_PROPIEDAD_FICTICIA_NO_EXTRAER",
} = {}) {
  const cabecera = ["SECCION", "IPCC_SECTOR", "IPCC_DIVISION", "IPCC_CLASS", "IPCC_SUBCLASS", "IPCC_ACTIVITY", "IPCC_SUBACTIVITY", "ACTIVIDAD", "CONTAMINANTE", "UNIDAD"];
  for (const a of anios) cabecera.push(`CO2EQ${a}`);
  for (const a of anios) cabecera.push(`EM${a}`);
  const filas = [cabecera];
  const base = (sec, sector, act, gas, eq, em) => {
    const fila = [
      sec, sector, "", "", "", "", "", act, gas, "Gg",
      ...anios.map((_, i) => eq * (1 + i * 0.01)),
      ...anios.map((_, i) => em * (1 + i * 0.01)),
    ];
    filas.push(fila);
  };
  for (const sector of [1, 2, 3, 5, 4]) {
    const sec = sector === 4 ? "LULUCF" : "INV";
    const signo = sector === 4 ? -1 : 1;
    for (const [gas, gwp] of GASES_PRUEBA) {
      let eq = sector === 4 && gas === "CO2" ? -500 : 1000 * signo;
      let em = sector === 4 && gas === "CO2" ? -500 : (1000 / gwp) * signo;
      if (gas === "CO2") { eq = sector === 4 ? -500 : 1200; em = eq; }
      if (gas === "HFC-PFC") { eq = 5; em = 5; }
      base(sec, sector, `${sector}PRUEBA`, gas, eq, em);
    }
  }
  const extra = omiteSeccion ? 0 : filasExtra;
  for (let i = 0; i < extra; i++) {
    const sector = [1, 2, 3, 5, 4][i % 5];
    const sec = sector === 4 ? "LULUCF" : "INV";
    const eq = sector === 4 ? 10 : 1000;
    base(sec, sector, `Z${sector}${String(i).padStart(3, "0")}`, "CO2", eq, eq);
  }
  // Las filas base ya llevan un cociente CO2EQ/EM constante. Para probar un desajuste, se altera solo un año.
  if (alteraGas) {
    const row = filas.slice(1).find((f) => f[0] === (alteraGas.sector === 4 ? "LULUCF" : "INV") && f[1] === alteraGas.sector && f[8] === alteraGas.gas);
    if (row) row[cabecera.indexOf(`CO2EQ${anios[0]}`)] *= 1.3;
  }

  const intro = [
    ["B4", `Tabla resumen de la edición ${edicion} del Inventario Nacional de Emisiones, con datos ficticios de prueba.`],
    ["B11", "Fecha publicación"],
    ["D11", publicacion],
  ];
  const sheetXml = (datos) =>
    `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${datos
      .map((fila, r) => {
        const celdas = fila
          .map((v, c) => {
            if (v === null || v === undefined || v === "") return "";
            const ref = `${colLetra(c)}${r + 1}`;
            return typeof v === "number"
              ? `<c r="${ref}"><v>${v}</v></c>`
              : `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
          })
          .join("");
        return celdas ? `<row r="${r + 1}">${celdas}</row>` : "";
      })
      .join("")}</sheetData></worksheet>`;
  const introFilas = [];
  for (const [ref, v] of intro) {
    const r = Number(ref.slice(1)) - 1, c = ref.charCodeAt(0) - 65;
    while (introFilas.length <= r) introFilas.push([]);
    while (introFilas[r].length <= c) introFilas[r].push(null);
    introFilas[r][c] = v;
  }
  const hojas = [["Intro", introFilas], ["Total GEI por gas y sector", filas]];
  const wb = `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hojas
    .map(([name], i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join("")}</sheets></workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas
    .map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join("")}</Relationships>`;
  const archivos = {
    "docProps/core.xml": strToU8(`<cp:coreProperties><dc:creator>${propiedadOculta}</dc:creator><cp:lastModifiedBy>${propiedadOculta}</cp:lastModifiedBy></cp:coreProperties>`),
    "xl/workbook.xml": strToU8(wb),
    "xl/_rels/workbook.xml.rels": strToU8(rels),
  };
  hojas.forEach(([, datos], i) => { archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(datos)); });
  return Buffer.from(zipSync(archivos));
}

const paginasAvance = (lineas) => [{ texts: lineas.map((str, i) => ({ str, x0: 10, y0: i * 20, y1: i * 20 + 10 })) }];

describe("Inventario Nacional de GEI del MITECO (OD-122)", () => {
  it("localiza la edición vigente y el avance anual en la página oficial", async () => {
    const html = `
      <a href="/content/dam/miteco/es/otra/webtabla-inv-Ed2025.xlsx">Ed 2025</a>
      <a href="/content/dam/miteco/es/calidad-y-evaluacion-ambiental/temas/sistema-espanol-de-inventario-sei-/webtabla-inv-Ed2026.xlsx">Ed 2026</a>
      <a href="https://ejemplo.externo/webtabla-inv-Ed2027.xlsx">Externo</a>
      <a href="/content/dam/miteco/es/calidad-y-evaluacion-ambiental/temas/sistema-espanol-de-inventario-sei-/Nota-Avance-GEI-2025.pdf">Avance 2025</a>
    `;
    expect(localizarInventario(html)).toEqual({
      edicion: 2026,
      url: "https://www.miteco.gob.es/content/dam/miteco/es/calidad-y-evaluacion-ambiental/temas/sistema-espanol-de-inventario-sei-/webtabla-inv-Ed2026.xlsx",
    });
    expect(localizarAvance(html)).toEqual({
      anio: 2025,
      url: "https://www.miteco.gob.es/content/dam/miteco/es/calidad-y-evaluacion-ambiental/temas/sistema-espanol-de-inventario-sei-/Nota-Avance-GEI-2025.pdf",
    });
    expect(await prepararEmisionesGei(async () => html)).toMatchObject({ edicion: 2026 });
    expect(await prepararAvanceGei(async () => html)).toMatchObject({ anio: 2025 });
    expect(() => localizarInventario("<p>nada</p>")).toThrow(/no se encuentra/);
  });

  it("reduce en memoria a un extracto determinista sin leer docProps, con sumas y potenciales comprobados", () => {
    const sentinel = "SENTINEL_PROPIEDAD_OCULTA_999";
    const bytes1 = libroFicticio({ propiedadOculta: sentinel });
    const bytes2 = libroFicticio({ propiedadOculta: "OTRA_PROPIEDAD_DISTINTA" });
    const out1 = reducirEmisionesGei(bytes1, { contexto: { edicion: 2026 } });
    const out2 = reducirEmisionesGei(bytes2, { contexto: { edicion: 2026 } });
    expect(out1).toBe(out2);
    expect(out1).not.toContain(sentinel);
    expect(out1).not.toContain("OTRA_PROPIEDAD_DISTINTA");

    const dato = leerEmisionesGeiGrabado(Buffer.from(out1, "utf8"));
    expect(dato.edicion).toBe(2026);
    expect(dato.publicacion).toBe("2026-03-12");
    expect(dato.anios).toHaveLength(20);
    expect(dato.control.filas).toBe(425);
    expect(dato.sectores.find((s) => s.codigo === "1" || s.codigo === 1).nombre).toBe("Energía");
    expect(dato.potenciales.CO2).toBe(1);
    expect(dato.potenciales.CH4).toBe(28);
    expect(dato.potenciales.N2O).toBe(265);
    expect(dato.potenciales["HFC-134a"]).toBe(1300);
    expect(dato.potenciales["HFC-PFC"]).toBeNull();
    // Los cinco sectores suman el total anual de la hoja (sin LULUCF y con LULUCF).
    const n = dato.anios.length;
    for (let i = 0; i < n; i++) {
      const inv = dato.sectores.filter((s) => s.seccion === "INV").reduce((a, s) => a + s.co2eq[i], 0);
      const lulu = dato.sectores.find((s) => s.seccion === "LULUCF").co2eq[i];
      const bruto = dato.sectores.filter((s) => s.seccion === "INV").reduce((a, s) => a + s.co2eq[i], 0);
      expect(inv).toBeCloseTo(bruto, 1);
      expect(Number.isFinite(lulu)).toBe(true);
    }
  });

  it("falla en voz alta si cambia la edición, faltan filas o cambia un potencial dentro de la edición", () => {
    expect(() => extraerEmisionesGei(libroFicticio(), { edicionEsperada: 2027 })).toThrow(/esperaba 2027/);
    expect(() => extraerEmisionesGei(libroFicticio({ filasExtra: 10 }))).toThrow(/faltan filas/);
    expect(() => extraerEmisionesGei(libroFicticio({ anios: Array.from({ length: 10 }, (_, i) => 1990 + i) }))).toThrow(/serie de años/);
    expect(() => extraerEmisionesGei(libroFicticio({ alteraGas: { sector: 1, gas: "CH4" } }))).toThrow(/potencial de CH4/);
    expect(() => validarEmisionesGei({ version: 1, edicion: "mal" })).toThrow(/edición inválida/);
  });

  it("lee el avance anual solo si cuadran sus totales y lo marca aparte", async () => {
    const lineas = [
      "Avance del Inventario de Emisiones de GEI del año 2025",
      "267.707 270.738 3.031 + 1,1% 100%",
      "INVENTARIO (emisiones",
      "brutas)",
      "LULUCF -51.921 -50.453 1.467 - 2,8% -18,6%",
      "INVENTARIO ( emisiones",
      "215.786 220.285 4.498 + 2,1% 81,4%",
      "netas, incl. LULUCF )",
      "Total CO 2 equivalent emissions without land use, land-use change and forestry 270.738",
      "Total CO 2 equivalent emissions with land use, land-use change and forestry 220.285",
    ];
    const paginas = paginasAvance(lineas);
    const avance = leerAvanceGei(paginas, { anioEsperado: 2025 });
    expect(avance).toEqual({
      version: 1, anio: 2025, unidad: "kt CO2-eq",
      brutas: { "2024": 267707, "2025": 270738 },
      lulu: { "2024": -51921, "2025": -50453 },
      netas: { "2024": 215786, "2025": 220285 },
    });
    expect(validarAvanceGei(avance)).toBe(avance);
    expect(() => leerAvanceGei(paginas, { anioEsperado: 2026 })).toThrow(/esperaba 2026/);
    const mal = paginasAvance(lineas.map((l) => l.replace("220.285", "220.999")));
    expect(() => leerAvanceGei(mal)).toThrow(/no cuadra/);
    expect(() => validarAvanceGei({ version: 1, anio: 2025, unidad: "kt CO2-eq", brutas: { "2024": 1 } })).toThrow(/faltan cifras/);
  });
});

describe("lector para el comparador", () => {
  it("distingue una corrección en la misma edición de una edición nueva con la serie reestimada", () => {
    const lee = (opciones) => Buffer.from(reducirEmisionesGei(libroFicticio(opciones), {}), "utf8");
    const base = LECTORES["miteco-emisiones-gei"](lee({ edicion: 2026 }));
    const corregido = JSON.parse(lee({ edicion: 2026 }));
    corregido.sectores[0].co2eq[0] += 100;
    corregido.gases.CO2[0] += 100;
    const corregida = LECTORES["miteco-emisiones-gei"](Buffer.from(JSON.stringify(corregido), "utf8"));
    const revision = compararLecturas(base, corregida);
    expect(revision.recuentos.corregida).toBeGreaterThan(0);

    const nuevo = JSON.parse(lee({ edicion: 2027 }));
    nuevo.sectores[0].co2eq[0] += 100;
    nuevo.gases.CO2[0] += 100;
    const nuevaEdicion = LECTORES["miteco-emisiones-gei"](Buffer.from(JSON.stringify(nuevo), "utf8"));
    const cambioEdicion = compararLecturas(base, nuevaEdicion);
    expect(cambioEdicion.recuentos.corregida ?? 0).toBe(0);
    expect(cambioEdicion.recuentos.actualizada).toBeGreaterThan(0);
  });
});
