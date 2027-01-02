// Pruebas del extractor en memoria y del generador de página de aguas de baño (OD-63).
// Los bloques de pruebas unitarias usan datos mínimos e INVENTADOS, marcados como tales.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ENLACE_AGUAS_BANO,
  comunidadDeProvincia, extraerAguasBano,
  leerAguasBanoGrabado,
  reducirAguasBano,
  validarAguasBano,
} from "../grabador/aguas-bano.mjs";
import { aguasDeBano } from "./caja-aguas-bano.mjs";

const item = (x0, y0, str, x1 = x0 + str.length * 5) => ({ str, x0, x1, y0, y1: y0 + 10 });

/** Construye páginas sintéticas mínimas (datos INVENTADOS para pruebas) con la estructura del informe. */
function paginasInventadas({ romperSuma = false } = {}) {
  const portada = { texts: [item(71, 100, "Informe sintético de prueba (datos inventados)")] };
  const anexoIntro = {
    texts: [
      item(71, 112, "6. Anexos"),
      item(71, 152, "6.1. Anexo I. Calidad de las Aguas de Baño."),
    ],
  };
  const anexoAndaluciaPortada = {
    texts: [
      item(165, 139, "ANDALUCÍA"),
      item(89, 171, "Información Básica"),
    ],
  };
  // Incluye un municipio partido en 3 líneas (como Castellón en el PDF real) y una categoría «Sin Calificar».
  const anexoAndaluciaTabla = {
    texts: [
      item(71, 113, "Almería"),
      item(71, 138, "Marítimas"),
      item(76, 169, "MUNICIPIO"), item(187, 169, "PUNTO DE MUESTREO"), item(375, 169, "PM EUROSTAT"), item(479, 169, "CALIDAD ANUAL"),
      // Fila 1 (envuelta en 3 líneas, datos inventados)
      item(76, 185, "Municipio Largo"), item(492, 185, "Excelente"),
      item(76, 196, "Inventado de"), item(187, 196, "PLAYA PRUEBA UNO PM1"), item(375, 196, "ES61100001M04001A1"),
      item(76, 207, "Prueba"),
      // Fila 2 (segundo punto en la misma zona de baño)
      item(76, 224, "Municipio Dos"), item(187, 224, "PLAYA PRUEBA UNO PM2"), item(375, 224, "ES61100001M04001A2"), item(492, 224, "Buena"),
      // Bloque continental
      item(71, 250, "Continentales"),
      item(76, 270, "MUNICIPIO"), item(187, 270, "PUNTO DE MUESTREO"), item(375, 270, "PM EUROSTAT"), item(479, 270, "CALIDAD ANUAL"),
      item(76, 290, "Pueblo Río"), item(187, 290, "RIO INVENTADO PM1"), item(375, 290, "ES61100002C04002A1"), item(492, 290, "Insuficiente"),
      item(76, 306, "Pueblo Embalse"), item(187, 306, "EMBALSE PRUEBA PM1"), item(375, 306, "ES61100003C04003A1"), item(492, 306, "Sin Calificar"),
    ],
  };
  const anexoII = { texts: [item(71, 112, "6.2. Anexo II. Organismos competentes.")] };
  const anexoIII = {
    texts: [
      item(71, 100, "6.3. Anexo III. Tablas."),
      // Tabla 1 (zonas de baño: 1 zona marítima con 2 PM, 2 zonas continentales con 1 PM cada una)
      item(71, 120, "Tabla 1. N.º de zonas de baño teniendo en cuenta el tipo de agua."),
      item(329, 135, "MARÍTIMAS"), item(449, 135, "CONTINENTALES"),
      item(76, 146, "CCAA"), item(203, 146, "PROVINCIA"),
      item(311, 154, "N.º ZB"), item(389, 154, "%"), item(439, 154, "N.º ZB"), item(506, 154, "%"),
      item(76, 170, "ANDALUCÍA"), item(203, 170, "Almería"), item(318, 170, "1"), item(386, 170, "33,3"), item(448, 170, "2"), item(503, 170, "66,7"),
      item(203, 185, "Total"), item(318, 185, "1"), item(386, 185, "33,3"), item(448, 185, "2"), item(503, 185, "66,7"),
      item(76, 200, "TOTALES"), item(318, 200, "1"), item(386, 200, "33,3"), item(448, 200, "2"), item(503, 200, "66,7"),
      // Tabla 8 (evolución ZB)
      item(71, 225, "Tabla 8. Evolución del número de ZB censadas en España."),
      item(144, 245, "2024"), item(288, 245, "1"), item(409, 245, "2"), item(494, 245, "3"),
      item(144, 260, "2025"), item(288, 260, "1"), item(409, 260, "2"), item(494, 260, "3"),
      // Tabla 9 (puntos de muestreo)
      item(71, 285, "Tabla 9. N.º de puntos de muestreo teniendo en cuenta el tipo de agua."),
      item(329, 300, "MARÍTIMAS"), item(448, 300, "CONTINENTALES"),
      item(76, 312, "CCAA"), item(218, 312, "PROVINCIA"), item(307, 312, "N.º PMS"), item(387, 312, "%"), item(435, 312, "N.º PMS"), item(507, 312, "%"),
      item(76, 328, "ANDALUCÍA"), item(218, 328, "Almería"), item(318, 328, "2"), item(384, 328, "50,0"), item(448, 328, "2"), item(505, 328, "50,0"),
      item(218, 342, "Total"), item(318, 342, "2"), item(384, 342, "50,0"), item(448, 342, "2"), item(505, 342, "50,0"),
      item(76, 356, "TOTALES"), item(318, 356, "2"), item(384, 356, "50,0"), item(448, 356, "2"), item(505, 356, "50,0"),
      // Tabla 12 (evolución PMs)
      item(71, 380, "Tabla 12. Evolución del número de puntos de muestreo (PMs)."),
      item(130, 398, "2024"), item(252, 398, "2"), item(366, 398, "2"), item(473, 398, "4"),
      item(130, 412, "2025"), item(252, 412, "2"), item(366, 412, "2"), item(473, 412, "4"),
    ],
  };
  const anexoIIIClas = {
    texts: [
      // Tabla 37 (continentales por CCAA)
      item(71, 100, "Tabla 37. Clasificación de las aguas de baño continentales distribuida por Autonomía."),
      item(76, 118, "CCAA"), item(218, 118, "EXCELENTE", 268), item(277, 118, "BUENA", 307), item(319, 118, "SUFICIENTE", 369),
      item(375, 118, "INSUFICIENTE", 435), item(440, 118, "SIN CLASIFICAR", 500), item(509, 118, "TOTAL", 539),
      item(76, 136, "ANDALUCÍA"), item(235, 136, "-"), item(288, 136, "-"), item(339, 136, "-"), item(399, 136, "1"), item(466, 136, "1"), item(516, 136, "2"),
      item(76, 152, "TOTAL"), item(235, 152, "-"), item(288, 152, "-"), item(339, 152, "-"), item(399, 152, "1"), item(466, 152, "1"), item(516, 152, "2"),
      // Tabla 38 (marítimas por CCAA)
      item(71, 180, "Tabla 38. Clasificación de las aguas de baño marítimas distribuidas por Autonomía."),
      item(76, 198, "CCAA"), item(218, 198, "EXCELENTE", 268), item(277, 198, "BUENA", 307), item(319, 198, "SUFICIENTE", 369),
      item(375, 198, "INSUFICIENTE", 435), item(440, 198, "SIN CLASIFICAR", 500), item(509, 198, "TOTAL", 539),
      item(76, 216, "ANDALUCÍA"), item(235, 216, "1"), item(288, 216, "1"), item(339, 216, "-"), item(399, 216, "-"), item(466, 216, "-"), item(516, 216, "2"),
      item(76, 232, "TOTAL"), item(235, 232, "1"), item(288, 232, "1"), item(339, 232, "-"), item(399, 232, "-"), item(466, 232, "-"), item(516, 232, "2"),
      // Tabla 39 (resumen)
      item(71, 260, "Tabla 39. Resumen de la clasificación anual de las aguas de baño."),
      item(76, 278, "CLASIFICACIÓN 2025"), item(231, 278, "MARÍTIMAS"), item(338, 278, "CONTINENTALES"), item(468, 278, "TOTAL"),
      item(76, 294, "EXCELENTE"), item(243, 294, romperSuma ? "9" : "1"), item(362, 294, "-"), item(470, 294, romperSuma ? "9" : "1"),
      item(76, 308, "BUENA"), item(243, 308, "1"), item(362, 308, "-"), item(470, 308, "1"),
      item(76, 322, "SUFICIENTE"), item(243, 322, "-"), item(362, 322, "-"), item(470, 322, "-"),
      item(76, 336, "INSUFICIENTE"), item(243, 336, "-"), item(362, 336, "1"), item(470, 336, "1"),
      item(76, 350, "SIN CLASIFICAR"), item(243, 350, "-"), item(362, 350, "1"), item(470, 350, "1"),
      item(76, 364, "TOTAL"), item(243, 364, romperSuma ? "10" : "2"), item(362, 364, "2"), item(470, 364, romperSuma ? "12" : "4"),
      // Tablas 40, 42 y 44 (evolución clasificación)
      item(71, 390, "Tabla 40. Evolución numérica de la clasificación de las aguas de baño."),
      item(76, 408, "CLASIFICACIÓN"), item(180, 408, "2024"), item(240, 408, "2025"),
      item(76, 422, "EXCELENTE"), item(180, 422, "2"), item(240, 422, "1"),
      item(76, 436, "BUENA"), item(180, 436, "1"), item(240, 436, "1"),
      item(76, 450, "SUFICIENTE"), item(180, 450, "1"), item(240, 450, "0"),
      item(76, 464, "INSUFICIENTE"), item(180, 464, "0"), item(240, 464, "1"),
      item(76, 478, "SIN CLASIFICAR"), item(180, 478, "0"), item(240, 478, "1"),
      item(71, 505, "Tabla 42. Evolución numérica de la clasificación de las aguas de baño continentales."),
      item(76, 522, "CLASIFICACIÓN"), item(180, 522, "2024"), item(240, 522, "2025"),
      item(76, 536, "EXCELENTE"), item(180, 536, "1"), item(240, 536, "0"),
      item(76, 550, "BUENA"), item(180, 550, "0"), item(240, 550, "0"),
      item(76, 564, "SUFICIENTE"), item(180, 564, "1"), item(240, 564, "0"),
      item(76, 578, "INSUFICIENTE"), item(180, 578, "0"), item(240, 578, "1"),
      item(76, 592, "SIN CLASIFICAR"), item(180, 592, "0"), item(240, 592, "1"),
      item(71, 618, "Tabla 44. Evolución numérica de la clasificación de las aguas de baño marítimas."),
      item(76, 635, "CLASIFICACIÓN"), item(180, 635, "2024"), item(240, 635, "2025"),
      item(76, 649, "EXCELENTE"), item(180, 649, "1"), item(240, 649, "1"),
      item(76, 663, "BUENA"), item(180, 663, "1"), item(240, 663, "1"),
      item(76, 677, "SUFICIENTE"), item(180, 677, "0"), item(240, 677, "0"),
      item(76, 691, "INSUFICIENTE"), item(180, 691, "0"), item(240, 691, "0"),
      item(76, 705, "SIN CLASIFICAR"), item(180, 705, "0"), item(240, 705, "0"),
      item(150, 750, "Madrid, 31 de julio 2026"),
    ],
  };
  return [portada, anexoIntro, anexoAndaluciaPortada, anexoAndaluciaTabla, anexoII, anexoIII, anexoIIIClas];
}

describe("extractor de aguas de baño (datos sintéticos inventados)", () => {
  it("extrae puntos envueltos en varias líneas, conserva «Sin Calificar» y distingue zonas de puntos", () => {
    const extracto = extraerAguasBano(paginasInventadas());
    expect(extracto.temporada).toBe(2025);
    expect(extracto.fechaInforme).toBe("2026-07-31");
    expect(extracto.zonasPorProvincia).toEqual([{ ccaa: "Andalucía", provCodigo: "04", maritimas: 1, continentales: 2 }]);
    expect(extracto.puntos).toHaveLength(4);
    expect(extracto.puntos.find((p) => p.codigo === "ES61100001M04001A1")).toMatchObject({
      municipio: "Municipio Largo Inventado de Prueba",
      nombre: "PLAYA PRUEBA UNO PM1",
      tipo: "M",
      calidad: "Excelente",
    });
    expect(extracto.puntos.find((p) => p.codigo === "ES61100003C04003A1")?.calidad).toBe("Sin Calificar");

    const pagina = aguasDeBano(Buffer.from(JSON.stringify(extracto), "utf8"));
    expect(pagina.hasta).toBe("2025");
    expect(pagina.actualizado).toBe("2026-07-31");
    expect(pagina.cifras.map((c) => c.valor)).toEqual([25, 3, 1]);
    expect(pagina.tablas[0].pie).toEqual(["Total", 3, 4, 1, 1, 0, 1, 1, 25]);
    expect(pagina.tablas[3].filas).toHaveLength(4);
  });

  it("falla en voz alta si los totales del Anexo I no cuadran con las tablas oficiales o si el PDF está roto", async () => {
    expect(() => extraerAguasBano(paginasInventadas({ romperSuma: true }))).toThrow(/Tabla 39/);
    await expect(reducirAguasBano(Buffer.from("no es un pdf"))).rejects.toThrow(/no es un PDF/);
    expect(() => leerAguasBanoGrabado(Buffer.from("{roto"))).toThrow(/incompleto/);
    expect(() => validarAguasBano({ temporada: 2025, puntos: [] })).toThrow(/Aguas de baño/);
  });

  it("saca la comunidad de la provincia, también cuando su nombre ocupa dos líneas en el informe", () => {
    expect(Array.from({ length: 52 }, (_, i) => comunidadDeProvincia(String(i + 1).padStart(2, "0"))).every(Boolean)).toBe(true);
    expect(["31", "51", "52", "30", "26"].map(comunidadDeProvincia)).toEqual(["Navarra", "Ceuta", "Melilla", "Murcia", "La Rioja"]);
    const extracto = extraerAguasBano(paginasInventadas());
    const cambiada = { ...extracto, zonasPorProvincia: extracto.zonasPorProvincia.map((z) => ({ ...z, ccaa: "Murcia" })) };
    expect(() => validarAguasBano(cambiada)).toThrow(/zonas de baño por provincia/);
  });

  it("reconoce el enlace oficial del informe anual en la página de publicaciones de Sanidad", () => {
    const html = '<a href="./docs/informeAguasBanno2025.pdf">Año 2025</a>';
    expect(ENLACE_AGUAS_BANO.exec(html)?.[1]).toBe("./docs/informeAguasBanno2025.pdf");
  });
});

describe("public/data/caja/aguas-de-bano.json publicado", () => {
  const pub = JSON.parse(readFileSync("public/data/caja/aguas-de-bano.json", "utf8"));

  it("coincide exactamente con los totales oficiales del informe 2025 de Sanidad", () => {
    expect(pub.hasta).toBe("2025");
    expect(pub.actualizado).toBe("2026-07-31");
    // Tabla 0: Resumen por tipo de agua (Tablas 1, 9 y 39 del informe)
    expect(pub.tablas[0].filas).toEqual([
      ["Aguas marítimas", 1775, 2023, 1844, 130, 28, 16, 5, 91.2],
      ["Aguas continentales", 259, 273, 145, 75, 11, 32, 10, 53.1],
    ]);
    expect(pub.tablas[0].pie).toEqual(["Total", 2034, 2296, 1989, 205, 39, 48, 15, 86.6]);
    // 19 comunidades/ciudades, 51 provincias/ciudades, 2.296 puntos de muestreo individuales
    expect(pub.tablas[1].filas).toHaveLength(19);
    expect(pub.tablas[2].filas).toHaveLength(51);
    expect(pub.tablas[3].filas).toHaveLength(2296);
    // Series históricas completas: 2015–2025 (clasificación) y 2008–2025 (censo)
    expect(pub.graficos[0].periodos[0]).toBe("2015");
    expect(pub.graficos[0].periodos.at(-1)).toBe("2025");
    expect(pub.graficos[2].periodos[0]).toBe("2008");
    expect(pub.graficos[2].periodos.at(-1)).toBe("2025");
  });
});
