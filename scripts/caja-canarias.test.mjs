import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canariasAlojamiento, leerAlojamiento } from "./caja-canarias.mjs";
import { problemaPagina } from "./caja.mjs";

const CABECERA = "MEDIDAS#es,MEDIDAS_CODE,TIME_PERIOD#es,TIME_PERIOD_CODE,TERRITORIO#es,TERRITORIO_CODE,OBS_VALUE,ALOJAMIENTO_TURISTICO_CATEGORIA#es,NOTAS_OBSERVACION#es,ESTADO_OBSERVACION#es,ALOJAMIENTO_TURISTICO_TIPO#es,CONFIDENCIALIDAD_OBSERVACION#es";
const ISLAS = [
  ["ES703", "El Hierro"],
  ["ES704", "Fuerteventura"],
  ["ES705", "Gran Canaria"],
  ["ES706", "La Gomera"],
  ["ES707", "La Palma"],
  ["ES708", "Lanzarote"],
  ["ES709", "Tenerife"],
];
const ZONAS = [
  ["ES704B1", "Caleta de Fuste"],
  ["ES705B3", "Maspalomas"],
  ["ES709B1", "Adeje turístico"],
];
// Núcleo turístico de 8 caracteres que repite nombre con su zona: no debe duplicarse en el desglose.
const NUCLEO = ["ES704B10", "Caleta de Fuste"];
const MEDIDAS = [
  "TASA_OCUPACION_PLAZA",
  "TASA_OCUPACION_HABITACION",
  "REVPAR",
  "ADR",
  "INGRESOS_TOTALES",
  "PLAZAS",
  "HABITACIONES",
  "ESTABLECIMIENTOS",
  "EMPLEOS",
  "EMPLEOS_PLAZA",
  "EMPLEOS_PERNOCTACIONES",
  "EMPLEOS_INGRESOS",
  "EMPLEOS_ENTRADOS",
];

function muestra({ incluirSueltos = true, meses = 13, anos = ["2024", "2025"] } = {}) {
  const lineas = [CABECERA];
  const pon = (medida, p, codigo, nombre, valor) => {
    const codeP = p.includes("/") ? `${p.slice(3)}-M${p.slice(0, 2)}` : p;
    lineas.push(`${medida},${medida},${p},${codeP},${nombre},${codigo},${valor ?? ""},,,,,`);
  };
  const territorios = [["ES70", "Canarias"], ...ISLAS, ...ZONAS, NUCLEO];
  // Meses sueltos anteriores a la serie continua, como en el cuadro oficial (2018-11, 2019-03).
  if (incluirSueltos) {
    for (const p of ["11/2018", "03/2019"]) pon("TASA_OCUPACION_PLAZA", p, "ES70", "Canarias", 69.5);
  }
  const periodosMes = [];
  for (let i = 0; i < meses; i++) {
    const ano = 2025 + Math.floor((10 + i) / 12);
    const mes = ((10 + i) % 12) + 1;
    periodosMes.push(`${String(mes).padStart(2, "0")}/${ano}`);
  }
  for (const p of [...anos, ...periodosMes]) {
    for (const [codigo, nombre] of territorios) {
      for (const m of MEDIDAS) {
        let v = 50;
        if (m === "TASA_OCUPACION_PLAZA") v = codigo === "ES70" ? 71.26 : codigo === "ES709B1" ? 76.5 : 70;
        else if (m === "TASA_OCUPACION_HABITACION") v = 85.03;
        else if (m === "ADR") v = codigo === "ES70" ? 143.16 : 150;
        else if (m === "REVPAR") v = codigo === "ES70" ? 121.72 : 125;
        else if (m === "INGRESOS_TOTALES") v = p === "2025" ? 5929406 : 573525;
        else if (m === "PLAZAS") v = codigo === "ES70" ? 371415 : 10000;
        else if (m === "ESTABLECIMIENTOS") v = codigo === "ES70" ? 1308 : 50;
        // Un hueco real en una zona para comprobar que se conserva como null.
        if (codigo === "ES705B3" && m === "ADR" && p === periodosMes[0]) v = null;
        pon(m, p, codigo, nombre, v);
      }
    }
  }
  return Buffer.from(lineas.join("\n"));
}

describe("alojamiento turístico de Canarias (ISTAC)", () => {
  it("separa islas y zonas sin duplicar núcleos, toma el tramo mensual continuo y convierte ingresos a millones", () => {
    const bytes = muestra();
    const leido = leerAlojamiento(bytes);
    expect(leido.islas).toHaveLength(7);
    expect(leido.zonas.map((z) => z.codigo)).toEqual(["ES704B1", "ES705B3", "ES709B1"]);
    expect(leido.meses).toHaveLength(13);
    expect(leido.meses[0]).toBe("2025-11");
    expect(leido.meses.at(-1)).toBe("2026-11");

    const r = canariasAlojamiento(bytes, { modificado: "Tue, 29 Dec 2026 23:58:58 GMT" });
    expect(r.hasta).toBe("2026-11");
    expect(r.actualizado).toBe("2026-12-29");
    expect(r.cifras.map((c) => c.valor)).toEqual([71.3, 143, 122]);
    expect(r.graficos[0].periodos[0]).toBe("2025-11");
    expect(r.graficos[0].nota).toContain("noviembre de 2025");
    expect(r.graficos[2].series).toHaveLength(7);
    expect(r.tablas[2].filas.find((f) => f[0] === "Ingresos totales")).toEqual([
      "Ingresos totales",
      "mill. € (el cuadro viene en miles)",
      "574",
      "5929",
    ]);
    expect(Object.keys(r.desgloses)).toHaveLength(12);
    const [porIsla, porZona] = r.desgloses["2026-11"];
    expect(porIsla.filas).toHaveLength(7);
    expect(porZona.filas).toHaveLength(3);
    expect(porZona.filas.find((f) => f[0] === "Adeje turístico")?.[1]).toBe("Tenerife");
    expect(problemaPagina({ slug: "canarias-alojamiento", fuentes: ["istac-alojamiento"], ...r }, null)).toBeNull();
  });

  it("falla si faltan columnas, medidas desconocidas o menos de 12 meses continuos", () => {
    expect(() => leerAlojamiento(Buffer.from("OTRA,CABECERA\n1,2\n"))).toThrow(/cabecera/);
    expect(() => leerAlojamiento(muestra({ meses: 6 }))).toThrow(/incompleta/);
    const roto = Buffer.from(`${CABECERA}\nDesconocida,OTRA_MEDIDA,11/2026,2026-M11,Canarias,ES70,10,,,,,`);
    expect(() => leerAlojamiento(roto)).toThrow(/inesperado/);
  });

  it("lo publicado cuadra con el cuadro oficial del ISTAC (11/2026 y 2025)", () => {
    const pub = JSON.parse(readFileSync("public/data/caja/canarias-alojamiento.json", "utf8"));
    expect(pub.slug).toBe("canarias-alojamiento");
    expect(pub.fuentes).toEqual(["istac-alojamiento"]);
    expect(pub.hasta).toBe("2026-11");
    expect(pub.cifras.map((c) => c.valor)).toEqual([71.3, 143, 122]);
    expect(pub.graficos[0].periodos[0]).toBe("2021-01");
    expect(pub.graficos[0].periodos.at(-1)).toBe("2026-11");
    expect(pub.graficos[2].periodos[0]).toBe("2009");
    expect(pub.desgloses["2026-11"][0].filas).toHaveLength(7);
    expect(pub.desgloses["2026-11"][1].filas).toHaveLength(20);
    expect(pub.desgloses["2026-11"][0].filas.find((f) => f[0] === "Tenerife")).toEqual(["Tenerife", 71.98, 84.61, 147.98, 125.2, 129481, 331]);
    expect(pub.desgloses["2026-11"][1].filas.find((f) => f[0] === "Adeje turístico")).toEqual(["Adeje turístico", "Tenerife", 76.5, 86.95, 184.41, 160.35, 42682, 83]);
    expect(problemaPagina(pub, null)).toBeNull();
  });
});
