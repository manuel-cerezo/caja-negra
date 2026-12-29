import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { compraventasVivienda, construccionVivienda, precioSuelo } from "./caja-vivienda.mjs";
import { preciosAlimentos } from "./caja-agricultura.mjs";
import { matrimonios, nacimientos, nacionalidades } from "./caja-justicia.mjs";
import { COMUNIDADES, PROVINCIAS } from "./caja-comun.mjs";

const publicada = (slug) => JSON.parse(readFileSync(`public/data/caja/${slug}.json`, "utf8"));

describe("Vivienda (MIVAU)", () => {
  it("compraventas: suma las 52 provincias y toma el precio medio nacional", () => {
    const cab = "COD_CCAA;NOM_CCAA;COD_PROV;NOM_PROV;TIPO_TRANSACCION;REGIMEN_VIVIENDA;ANIO;TRIMESTRE;NUM_TRANSACCIONES;IMPORTE_TRANSACCIONES_EUR;NIVEL_TERRITORIAL";
    const filas = [];
    for (let a = 2021; a <= 2026; a++) {
      for (let t = 1; t <= 4; t++) {
        if (a === 2026 && t > 2) continue;
        filas.push(`00;Nacional;00;Nacional;Segunda_Mano;Libre;${a};${t};0;${a === 2026 ? "220000" : "200000"};NACIONAL`);
        filas.push(`00;Nacional;00;Nacional;Nueva;Libre;${a};${t};0;290000;NACIONAL`);
        for (let p = 1; p <= 52; p++) {
          const cod = String(p).padStart(2, "0");
          const mult = a === 2026 && t === 2 ? 2 : 1;
          filas.push(`01;X;${cod};P${cod};Segunda_Mano;Libre;${a};${t};${90 * mult};210000;PROVINCIAL`);
          filas.push(`01;X;${cod};P${cod};Nueva;Libre;${a};${t};${10 * mult};280000;PROVINCIAL`);
        }
      }
    }
    const r = compraventasVivienda([cab, ...filas].join("\n"));
    expect(r.hasta).toBe("2026-Q2");
    expect(r.cifras.map((c) => c.valor)).toEqual([10_400, 90, 220_000]);
    expect(r.tablas[0].filas).toHaveLength(52);
    expect(r.tablas[0].pie).toEqual(["España", 10_400, 100, 10, 220_000]);
    expect(() => compraventasVivienda("otra;cabecera\n1;2")).toThrow(/falta la columna/);
  });

  it("precio del suelo: limpia espacios en el año y deja «n.s.» sin dato", () => {
    const cab = "NIVEL_TERRITORIAL;COD_CCAA;NOM_CCAA;COD_PROV;NOM_PROV;ANIO;TRIMESTRE;TRAMO_POBLACION;PRECIO_MEDIO_SUELO_EUR_M2";
    const filas = [];
    for (let a = 2021; a <= 2026; a++) {
      for (let t = 1; t <= 4; t++) {
        if (a === 2026 && t > 3) continue;
        const anio = a === 2021 ? "2021 " : String(a);
        const gen = a === 2026 && t === 3 ? "220,0" : "200,0";
        filas.push(`NACIONAL;00;TOTAL;00;TOTAL;${anio};${t};General;${gen}`);
        filas.push(`NACIONAL;00;TOTAL;00;TOTAL;${anio};${t};Mayor 50000 hab;400,0`);
        filas.push(`NACIONAL;00;TOTAL;00;TOTAL;${anio};${t};Entre 1000 y 5000 hab;120,0`);
        if (a === 2026 && t === 3) {
          for (let p = 1; p <= 50; p++) {
            const cod = String(p).padStart(2, "0");
            filas.push(`PROVINCIA;01;X;${cod};P;${anio};${t};General;${p === 1 ? "n.s." : "150,5"}`);
          }
        }
      }
    }
    const r = precioSuelo([cab, ...filas].join("\n"));
    expect(r.hasta).toBe("2026-Q3");
    expect(r.cifras.map((c) => c.valor)).toEqual([220, 400, 10]);
    const alava = r.tablas[1].filas.find((f) => f[0] === "Álava");
    expect(alava[1]).toBeNull();
  });

  it("construcción: suma los últimos doce meses y calcula las protegidas", () => {
    const cab = "COD_CCAA;NOM_CCAA;COD_PROV;NOM_PROV;ANIO;MES;REGIMEN_VIVIENDA;ESTADO_CONSTRUCCION;NUM_VIVIENDAS";
    const filas = [];
    for (const a of [2024, 2025, 2026]) {
      for (let m = 1; m <= 12; m++) {
        if (a === 2026 && m > 6) continue;
        for (let p = 1; p <= 52; p++) {
          const cod = String(p).padStart(2, "0");
          filas.push(`01;X;${cod};P;${a};${m};Libre;Iniciada;9`);
          filas.push(`01;X;${cod};P;${a};${m};Protegida;Iniciada;1`);
          filas.push(`01;X;${cod};P;${a};${m};Libre;Terminada;8`);
          filas.push(`01;X;${cod};P;${a};${m};Protegida;Terminada;0`);
        }
      }
    }
    const r = construccionVivienda([cab, ...filas].join("\n"));
    expect(r.hasta).toBe("2026-06");
    expect(r.cifras.map((c) => c.valor)).toEqual([52 * 12 * 10, 52 * 12 * 8, 10]);
    expect(r.tablas[0].filas).toHaveLength(PROVINCIAS.length);
  });
});

describe("Agricultura (MAPA)", () => {
  it("lee origen y Mercasa de varias hojas y calcula la variación mediana", () => {
    const productos = [
      "Ternera de 1ª A", "Pollo fresco", "Cerdo 1ª", "Tomate redondo liso", "Patata",
      "Cebolla", "Zanahoria", "Acelga", "Calabacín", "Pimiento verde",
      "Limón", "Naranja tipo Navel", "Manzana golden", "Pera de agua", "Plátano",
      "Merluza", "Sardinas", "Gallo",
    ];
    const fila = (n, celdas) => `<row r="${n}">${celdas.map(([c, v]) => typeof v === "number" ? `<c r="${c}${n}"><v>${v}</v></c>` : `<c r="${c}${n}" t="str"><v>${v}</v></c>`).join("")}</row>`;
    const col = (i) => {
      let s = "", n = i;
      while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
      return s;
    };
    const hoja = (mult, semanas) => {
      const cols = Array.from({ length: semanas }, (_, i) => [col(5 + i), `S ${i + 1}`]);
      const origen = productos.map((p, idx) => fila(14 + idx, [["C", p], ["D", "kg"], ...Array.from({ length: semanas }, (_, i) => [col(5 + i), (idx + 1) * mult])]));
      const merca = productos.slice(3).map((p, idx) => fila(42 + idx, [["C", p], ["D", "kg"], ...Array.from({ length: semanas }, (_, i) => [col(5 + i), (idx + 4) * mult * 2])]));
      return [
        fila(12, [["C", "PRECIOS EN ORIGEN"]]),
        fila(13, [["C", "productos"], ["D", "Unidades"], ...cols]),
        ...origen,
        fila(40, [["C", "PRECIOS MERCASA"]]),
        fila(41, [["C", "productos"], ["D", "Unidades"], ...cols]),
        ...merca,
      ].join("");
    };
    const libro = zipSync({
      "xl/workbook.xml": strToU8('<sheets><sheet name="2025" r:id="r1"/><sheet name="2026" r:id="r2"/></sheets>'),
      "xl/_rels/workbook.xml.rels": strToU8('<Relationship Id="r1" Target="worksheets/s1.xml"/><Relationship Id="r2" Target="worksheets/s2.xml"/>'),
      "xl/sharedStrings.xml": strToU8(""),
      "xl/worksheets/s1.xml": strToU8(hoja(1, 52)),
      "xl/worksheets/s2.xml": strToU8(hoja(1.1, 10)),
    });
    const r = preciosAlimentos(libro);
    expect(r.hasta).toBe("2026-W10");
    expect(r.cifras.map((c) => c.valor)).toEqual([10, 18, 100]);
    expect(r.graficos[0].periodos).toHaveLength(62);
    expect(r.tablas[0].filas).toHaveLength(18);
  });
});

describe("Justicia (Registro Civil)", () => {
  const ccaas = [...COMUNIDADES, "Registros Civiles Consulares"];

  it("nacimientos: deja fuera del gráfico el mes en curso y suma el acumulado del año", () => {
    const cab = "Año;Fecha;CCAA;Provincia;Registro civil;País nacimiento;Sexo;Inscripciones";
    const filas = [
      ...ccaas.map((c) => `2026;15/11/2026;${c};X;Y;${c.includes("Consular") ? "Argentina" : "España"};Hombre;10`),
      ...ccaas.map((c) => `2026;15/11/2026;${c};X;Y;${c.includes("Consular") ? "Argentina" : "España"};Mujer;10`),
      "2026;20/12/2026;Andalucía;Sevilla;Sevilla;España;Hombre;5",
    ];
    const r = nacimientos([cab, ...filas].join("\n"));
    expect(r.hasta).toBe("2026-12-20");
    expect(r.graficos[0].periodos).toEqual(["2026-11"]);
    expect(r.cifras[0].valor).toBe(400);
    expect(r.cifras[1].valor).toBe(405);
    expect(r.tablas[0].filas).toHaveLength(20);
    expect(r.tablas[1].filas[0]).toEqual(["Argentina", 20]);
  });

  it("matrimonios y nacionalidades: separan civiles/religiosos y España/consulados", () => {
    const cabM = "Año;Fecha;CCAA;Provincia;Registro civil;Tipo de matrimonio;Nacionalidad conyugal;Tipo pareja;Matrimonios";
    const filasM = ccaas.flatMap((c) => [
      `2026;30/11/2026;${c};X;Y;Civil;Nacionales;De distinto sexo;8`,
      `2026;30/11/2026;${c};X;Y;Religioso;Internacionales;Del mismo sexo;2`,
    ]);
    const m = matrimonios([cabM, ...filasM].join("\n"));
    expect(m.cifras.map((c) => c.valor)).toEqual([200, 200, 80]);

    const cabN = "Año;Fecha;CCAA;Provincia;Registro civil;Nacionalidad;Sexo;Adquisición de nacionalidad";
    const filasN = ccaas.map((c) => `2026;30/11/2026;${c};X;Y;;Mujer;${c.includes("Consular") ? 20 : 1}`);
    const n = nacionalidades([cabN, ...filasN].join("\n"));
    expect(n.cifras.map((c) => c.valor)).toEqual([39, 39, 51.3]);
    expect(n.graficos[0].series.map((s) => s.valores[0])).toEqual([19, 20]);
  });
});

describe("lo publicado de OD-108 cuadra", () => {
  it("las compraventas por provincia suman el total de España", () => {
    const p = publicada("compraventas-vivienda");
    const suma = p.tablas[0].filas.reduce((s, f) => s + f[1], 0);
    expect(suma).toBe(p.cifras[0].valor);
  });

  it("las viviendas iniciadas por provincia suman el total nacional", () => {
    const p = publicada("construccion-vivienda");
    const suma = p.tablas[0].filas.reduce((s, f) => s + f[1], 0);
    expect(suma).toBe(p.cifras[0].valor);
  });

  it("nacimientos, matrimonios y nacionalidades llevan el histórico desde 2024", () => {
    for (const slug of ["nacimientos", "matrimonios", "nacionalidades"]) {
      const p = publicada(slug);
      expect(p.graficos[0].periodos[0]).toBe("2024-01");
      expect(p.graficos[0].periodos.length).toBeGreaterThanOrEqual(30);
    }
  });
});
