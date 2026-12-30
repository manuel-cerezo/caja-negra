import { describe, expect, it } from "vitest";
import { balearesPoblacion, leerIphBaleares } from "./caja-baleares-iph.mjs";

const CABECERA =
  "TIME_PERIOD#ca,TIME_PERIOD#es,TIME_PERIOD_CODE,TERRITORIO#ca,TERRITORIO#es,TERRITORIO_CODE,MEDIDAS#ca,MEDIDAS#es,MEDIDAS_CODE,OBS_VALUE,FECHA_MAXIMO_MINIMO#ca,FECHA_MAXIMO_MINIMO#es,NOTAS_OBSERVACION#ca,NOTAS_OBSERVACION#es,CONFIDENCIALIDAD_OBSERVACION#ca,CONFIDENCIALIDAD_OBSERVACION#es,ESTADO_OBSERVACION#ca,ESTADO_OBSERVACION#es,ESTADO_OBSERVACION_CODE";

const TERRITORIOS = [
  ["ES53", "Illes Balears"],
  ["ES532", "Mallorca"],
  ["ES533", "Menorca"],
  ["ES531", "Eivissa y Formentera"],
  ["ES531_072", "Eivissa"],
  ["ES531_071", "Formentera"],
];

function filaCsv(fecha, codigo, nombre, valor, estado = "A") {
  const dmy = fecha.split("-").reverse().join("/");
  return `${dmy},${dmy},${fecha},${nombre},${nombre},${codigo},Indicador de Pressió Humana,Indicador de Presión Humana,IPH,${valor ?? ""},,,,,,,,,${estado}`;
}

/** Genera una serie diaria sintética de 2025 entero (365 días) y enero-septiembre de 2026 (273 días). */
function muestraCsv({ incluirHuecos = false } = {}) {
  const lineas = [CABECERA];
  const inicio = Date.UTC(2025, 0, 1);
  const fin = Date.UTC(2026, 8, 30);
  for (let t = inicio; t <= fin; t += 86400000) {
    const fecha = new Date(t).toISOString().slice(0, 10);
    const ano = Number(fecha.slice(0, 4));
    const mes = Number(fecha.slice(5, 7));
    const dia = Number(fecha.slice(8, 10));
    const esPico = mes === 8 && dia === 11;
    const esMinimo = mes === 1 && dia === 4;
    const factor = esPico ? 1.65 : esMinimo ? 0.95 : 1 + 0.4 * Math.sin(((mes - 1) / 11) * Math.PI);
    const extraAno = ano === 2026 ? 20000 : 0;
    const mallorca = Math.round(950000 * factor) + extraAno;
    const menorca = Math.round(100000 * factor);
    const eivissa = Math.round(160000 * factor);
    const formentera = Math.round(12000 * factor);
    const pitiusas = eivissa + formentera;
    const balears = mallorca + menorca + pitiusas;
    const estado = ano === 2026 ? "E" : "P";
    const valores = { ES53: balears, ES532: mallorca, ES533: menorca, ES531: pitiusas, ES531_072: eivissa, ES531_071: formentera };
    for (const [codigo, nombre] of TERRITORIOS) {
      const hueco = incluirHuecos && ano === 2025 && mes === 1 && dia === 1 && (codigo === "ES531_072" || codigo === "ES531_071");
      lineas.push(filaCsv(fecha, codigo, nombre, hueco ? "" : valores[codigo], hueco ? "O" : estado));
    }
  }
  return lineas.join("\n");
}

describe("leerIphBaleares y balearesPoblacion", () => {
  it("lee la serie diaria, conserva huecos como null y calcula picos, medias y tablas", () => {
    const csv = muestraCsv({ incluirHuecos: true });
    const leido = leerIphBaleares(csv);
    expect(leido.fechasBalears).toHaveLength(638);
    expect(leido.porTerritorio.get("ES531_071").get("2025-01-01").valor).toBeNull();
    expect(leido.porTerritorio.get("ES53").get("2026-09-30").estado).toBe("E");

    const pagina = balearesPoblacion(csv, { modificado: "Tue, 22 Dec 2026 10:48:18 GMT" });
    expect(pagina.hasta).toBe("2026-09-30");
    expect(pagina.actualizado).toBe("2026-12-22");
    expect(pagina.cifras).toHaveLength(3);
    expect(pagina.cifras[0].texto).toContain("30 de septiembre de 2026 (avance)");
    expect(pagina.cifras[1].texto).toContain("11 de agosto");
    expect(pagina.cifras[2].texto).toContain("4 de enero");

    // Gráfico diario acotado a los últimos 365 días con 5 series (Baleares + 4 islas).
    expect(pagina.graficos[0].periodos).toHaveLength(365);
    expect(pagina.graficos[0].series).toHaveLength(5);
    expect(pagina.graficos[0].periodos.at(-1)).toBe("2026-09-30");
    // Gráfico mensual con todos los meses (21 meses: 12 de 2025 + 9 de 2026).
    expect(pagina.graficos[1].periodos).toHaveLength(21);
    // Gráfico anual con 2 años.
    expect(pagina.graficos[2].periodos).toEqual(["2025", "2026"]);

    // Cuatro tablas: por isla, año a año, mes a mes y últimos 31 días.
    expect(pagina.tablas).toHaveLength(4);
    expect(pagina.tablas[0].filas).toHaveLength(5);
    expect(pagina.tablas[0].pie[0]).toBe("Illes Balears");
    expect(pagina.tablas[1].filas[0][0]).toBe("2026 (hasta sep)");
    expect(pagina.tablas[1].filas[1][0]).toBe("2025");
    expect(pagina.tablas[3].filas).toHaveLength(31);
    expect(pagina.tablas[3].filas[0][0]).toBe("30 sep 2026");
  });

  it("rechaza un fichero incompleto o con filas inválidas", () => {
    expect(() => leerIphBaleares("otra,cabecera\n1,2")).toThrow(/cabecera/);
    expect(() => leerIphBaleares(`${CABECERA}\n${filaCsv("2026-09-30", "ES53", "Illes Balears", 1000)}`)).toThrow(/incompleta/);
  });
});
