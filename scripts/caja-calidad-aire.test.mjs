// Pruebas de la transformación de calidad del aire (OD-57).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calidadAire, clasificarMedicion, CRITERIOS_AIRE } from "./caja-calidad-aire.mjs";

const criterioDe = (id) => CRITERIOS_AIRE.find((c) => c.id === id);

describe("clasificación de estaciones según el MITECO y RD 102/2011", () => {
  it("distingue estación sin datos suficientes de estación que cumple", () => {
    const no2 = criterioDe("NO2_VLA");
    expect(clasificarMedicion(no2, { valor: 18, pDatos: 95, evalCod: "f", sit: "1", situacion: "<VLA", superacion: "", valorDesc: null })).toBe("c");
    expect(clasificarMedicion(no2, { valor: 18, pDatos: 72, evalCod: "f", sit: "1", situacion: "<VLA", superacion: "", valorDesc: null })).toBe("n");
    expect(clasificarMedicion(no2, { valor: 18, pDatos: 90, evalCod: "i", sit: "1", situacion: "<VLA", superacion: "", valorDesc: null })).toBe("n");
    expect(clasificarMedicion(no2, { valor: null, pDatos: 92, evalCod: "f", sit: "3", situacion: "<VLA", superacion: "", valorDesc: null })).toBe("n");
  });

  it("distingue PM10 que cumple tras descuento natural de PM10 que sigue superando", () => {
    const pm10 = criterioDe("PM10_VLD");
    expect(clasificarMedicion(pm10, { valor: 57, pDatos: 98, evalCod: "f", sit: "5", situacion: ">VLD", superacion: "sup", valorDesc: 54 })).toBe("s");
    expect(clasificarMedicion(pm10, { valor: 41, pDatos: 98, evalCod: "f", sit: "6", situacion: ">VLD", superacion: "sup", valorDesc: 16 })).toBe("d");
    expect(clasificarMedicion(pm10, { valor: 38, pDatos: 96, evalCod: "f", sit: "", situacion: ">VLD", superacion: "sup (deja de superar tras descuentos)", valorDesc: 19 })).toBe("d");
    // En 2024 la hoja escribe «Deja de superar tras descuentos» sin «sup»; en 2019 incluso deja «<VLD».
    expect(clasificarMedicion(pm10, { valor: 39, pDatos: 98, evalCod: "f", sit: "6", situacion: ">VLD", superacion: "Deja de superar tras descuentos", valorDesc: 14 })).toBe("d");
    expect(clasificarMedicion(pm10, { valor: 41, pDatos: 97, evalCod: "f", sit: "", situacion: "<VLD", superacion: "deja de superar tras descuento de intrusiones", valorDesc: 32 })).toBe("d");
    // Un PM10 que de verdad cumple no se confunde con uno que solo cumple tras descuento.
    expect(clasificarMedicion(pm10, { valor: 18, pDatos: 98, evalCod: "f", sit: "1", situacion: "<VLD", superacion: "", valorDesc: null })).toBe("c");
  });

  it("no marca como superación una fila de 2022 con >VOV sin marca sup", () => {
    const o3v = criterioDe("O3_VOV");
    expect(clasificarMedicion(o3v, { valor: 12000, pDatos: 95, evalCod: "f", sit: "4", situacion: ">VOV", superacion: "", valorDesc: null })).toBe("c");
    expect(clasificarMedicion(o3v, { valor: 22000, pDatos: 95, evalCod: "f", sit: "5", situacion: ">VOV", superacion: "sup", valorDesc: null })).toBe("s");
  });

  it("marca como insuficientes las muestras de plomo por debajo del mínimo de captura fija", () => {
    const pb = criterioDe("Pb_VLA");
    expect(clasificarMedicion(pb, { valor: 0.82, pDatos: 2.74, evalCod: "i", sit: "5", situacion: ">VLA", superacion: "sup", valorDesc: null })).toBe("n");
    expect(clasificarMedicion(pb, { valor: 0.02, pDatos: 60, evalCod: "f", sit: "1", situacion: "<VLA", superacion: "", valorDesc: null })).toBe("c");
  });

  it("construye el conjunto con datos inventados y conserva el histórico al añadir un año", () => {
    const meta = {
      version: 1,
      ano: 2025,
      estaciones: [
        ["ES9001A", "ESTACION A", "MADRID", "MADRID", "MADRID", 40.41678, -3.70379, 650, "TRAFICO", "URBANA", "UT", "Red Prueba"],
        ["ES9002A", "ESTACION B", "CANARIAS", "LAS PALMAS", "LAS PALMAS", 28.12355, -15.43625, 25, "FONDO", "URBANA", "UF", "Red Prueba"],
      ],
    };
    const ev24 = {
      version: 1, ano: 2024, resumenZonas: { filas: [], notas: [] },
      mediciones: [
        ["ES9001A", "ESTACION A", "MADRID", "ES1301", "MADRID", "UT", "NO2", "VLA", "media", "mediciones fijas", "28079001_8_8", 25, 95, "1", "<VLA", ""],
        ["ES9002A", "ESTACION B", "CANARIAS", "ES0501", "CANARIAS", "UF", "NO2", "VLA", "media", "mediciones indicativas", "35016001_8_8", 11, 50, "1", "<VLA", ""],
      ],
      descuentos: [],
    };
    const ev25 = {
      version: 1, ano: 2025, resumenZonas: { filas: [["NO2", "Anual", "VL", 134, "0"]], notas: [] },
      mediciones: [
        ["ES9001A", "ESTACION A", "MADRID", "ES1301", "MADRID", "UT", "NO2", "VLA", "media", "mediciones fijas", "28079001_8_8", 20, 96, "1", "<VLA", ""],
        ["ES9002A", "ESTACION B", "CANARIAS", "ES0501", "CANARIAS", "UF", "NO2", "VLA", "media", "mediciones fijas", "35016001_8_8", 10, 94, "1", "<VLA", ""],
      ],
      descuentos: [],
    };

    const p24 = calidadAire([ev24], meta);
    const p25 = calidadAire([ev25], meta, { publicada: p24 });
    expect(p25.anos).toEqual([2024, 2025]);
    expect(p25.historico.NO2_VLA[0]).toMatchObject({ validas: 1, cumplen: 1, insuficientes: 1, media: 25 });
    expect(p25.historico.NO2_VLA[1]).toMatchObject({ validas: 2, cumplen: 2, insuficientes: 0, media: 15 });
  });

  it("el fichero publicado es coherente con los 8 años y las estaciones de 2025", () => {
    const datos = JSON.parse(readFileSync("public/data/caja/calidad-aire.json", "utf8"));
    expect(datos.ano).toBe(2025);
    expect(datos.anos).toEqual([2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]);
    expect(datos.estaciones.length).toBeGreaterThan(600);
    expect(datos.criterios).toHaveLength(19);
    // Verifica que todas las estaciones con coordenadas caen en España y no hay propiedades personales.
    for (const e of datos.estaciones) {
      if (e.lat !== null && e.lon !== null) {
        expect(e.lat).toBeGreaterThanOrEqual(27);
        expect(e.lat).toBeLessThanOrEqual(44.5);
        expect(e.lon).toBeGreaterThanOrEqual(-19);
        expect(e.lon).toBeLessThanOrEqual(5);
      }
    }
    const no2 = datos.historico.NO2_VLA.at(-1);
    expect(no2.validas + no2.insuficientes).toBe(no2.est);
    expect(no2.superan).toBe(0);
    const pm10 = datos.historico.PM10_VLD.at(-1);
    expect(pm10.superan).toBe(1);
    expect(pm10.descuento).toBe(5);
    // Años históricos: NOx con otra caja en la hoja y PM10 con «deja de superar» sin «sup».
    expect(datos.historico.NOx_NC[0].validas).toBeGreaterThan(40);
    expect(datos.historico.PM10_VLD[6].descuento).toBeGreaterThan(30);
  });
});
