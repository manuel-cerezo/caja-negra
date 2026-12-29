import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { enClaro } from "../scripts/cambios.mjs";
import { comercioExterior } from "../scripts/caja-comercio.mjs";
import { leerComercio } from "./comercio.mjs";
import { compararLecturas } from "./comparar.mjs";
import { fuentesDe } from "./fuentes.mjs";
import { LECTORES } from "./lectores.mjs";

const cabecera = "AA MM PA POSICION PESO IMP(KG) VALOR IMP (CEU) UNIDADES IMP PESO EXP(KG) VALOR EXP (CEU) UNIDADES EXP";
const linea = (pais, codigo, imp) => `26 10 ${pais} ${codigo} 000000000000 ${String(imp).padStart(15, "0")} 000000000000 000000000000 000000000000011 000000000000`;
const zip = (...lineas) => zipSync({ be26oc99: strToU8([cabecera, ...lineas, ""].join("\r\n")) });

describe("Resúmenes mensuales de Aduanas", () => {
  it("compara valores por país y producto sin contar posiciones alfabéticas ni duplicar el saldo", () => {
    const lee = (imp, estimado) => LECTORES["aeat-comercio-99"](zip(linea("FR", "80011000", imp), linea("QV", "YYYYYYYY", estimado)), { fuente: "aeat-comercio-99-2026-10" });
    const cambio = compararLecturas(lee(0, 100), lee(5, 120));
    expect(cambio.recuentos).toEqual({ corregida: 1 });
    expect(cambio.cambios).toEqual([{
      tipo: "corregida", clave: "FR · 80011000", periodo: "2026-10",
      columna: "importaciones (céntimos de €)", antes: 0, ahora: 5, avisada: null,
    }]);
    expect(enClaro("aeat-comercio-99", cambio.cambios[0], "céntimos de €")).toMatchObject({
      que: "FR, producto 80011000, importaciones", periodo: "octubre de 2026", unidad: "céntimos de €",
    });
  });

  it("rechaza datos de un periodo o tramo distinto y claves duplicadas", () => {
    const fila = linea("FR", "80011000", 0);
    expect(() => leerComercio(zip(fila), 99, "2026-11")).toThrow(/Periodo/);
    expect(() => leerComercio(zip(linea("FR", "40011000", 0)), 99)).toThrow(/fuera del tramo/);
    expect(() => leerComercio(zip(fila, fila), 99)).toThrow(/repetida/);
  });

  it("graba cada tramo de octubre una vez y solapa noviembre mientras sigue revisándose octubre", () => {
    const aduanas = (dia) => fuentesDe(dia).filter(({ id }) => id.startsWith("aeat-comercio-"));
    expect(aduanas("2026-12-29").map(({ id }) => id)).toEqual([39, 79, 99].map((fin) => `aeat-comercio-${fin}-2026-10`));
    const enero = aduanas("2027-01-18");
    expect(enero).toHaveLength(6);
    expect(enero.find(({ id }) => id === "aeat-comercio-99-2026-11")).toMatchObject({
      esperaHasta: "2027-02-01",
      url: expect.stringMatching(/\/2026\/noviembre\/be26nv99\.zip$/),
    });
  });

  it("conserva los diez meses iniciales y espera los tres tramos para avanzar", () => {
    const inicial = JSON.parse(readFileSync("public/data/caja/comercio-exterior.json", "utf8"));
    const cada = (id) => id.endsWith("99") ? [] : [{ periodo: "2026-11", bytes: () => { throw new Error("Mes aún incompleto"); } }];
    const pagina = comercioExterior(cada, inicial);
    expect(pagina.hasta).toBe("2026-10");
    expect(pagina.graficos[0].periodos).toEqual(Array.from({ length: 10 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`));
    expect(pagina.cifras.map(({ valor }) => valor)).toEqual([36865.3, 44892.816, -8027.516]);
    expect(pagina.desgloses["2026-10"][1].filas.map(([capitulo]) => capitulo)).toEqual(expect.arrayContaining(["01", "40", "80"]));
    expect(pagina.desgloses["2026-10"][1].filas.every(([capitulo]) => /^\d{2}$/.test(capitulo))).toBe(true);
  });
});
