import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fichaBarometroCis, leerPreguntaCis, localizarBarometroCis } from "../grabador/cis.mjs";
import { problemasCis } from "./caja-cis.mjs";

const datos = JSON.parse(readFileSync("public/data/caja/problemas-espana.json", "utf8"));

describe("la serie de problemas del CIS", () => {
  it("presenta el último barómetro y conserva los meses sin dato", () => {
    expect(datos.hasta).toBe("2026-11");
    expect(datos.cifras.map(({ texto, valor }) => [texto, valor])).toEqual([
      ["La vivienda", 59.5], ["La crisis económica, los problemas de índole económica", 24.7],
      ["Los problemas relacionados con la calidad del empleo", 23.9],
    ]);
    expect(datos.barometros).toHaveLength(32);
    expect(datos.desgloses["2024-08"]).toEqual([]);
    expect(datos.desgloses["2026-12"]).toEqual([]);
    const serie = datos.evoluciones.find((s) => s.id === datos.evolucionInicial);
    expect(serie.valores.slice(-2)).toEqual([59.5, null]);
    expect(serie.valores[0]).toBeNull();
    expect(datos.tablas[0].filas.find(([mes]) => mes === "2025-02").slice(1, 3)).toEqual(["2025-01-31", "2025-02-06"]);
  });

  it("incorpora un mes sin perder fechas ni barómetros anteriores", () => {
    const ultimo = datos.barometros.at(-1);
    const nueva = problemasCis([{ ...ultimo, inicio: "2026-11-10", fin: undefined }], { publicada: datos });
    expect(nueva.barometros).toHaveLength(32);
    expect(nueva.barometros.at(-1).fin).toBe("2026-11-17");
    expect(nueva.corte).toBe("2026-12");
  });

  it("no interpreta una tabla truncada como un mes válido ni copia sus valores en el error", () => {
    const textos = [
      ["¿Cuál es, a su juicio, el principal problema que existe actualmente en España? ¿Y el segundo? ¿Y el tercero?", 30],
      ["Primer", 330], ["problema", 330], ["Segundo", 370], ["problema", 370], ["Tercer", 410], ["problema", 410], ["TOTAL", 450],
      ["Etiqueta del fichero", 48], ["2,1", 335], ["3,5", 375],
    ].map(([str, x0]) => ({ str, x0 }));
    expect(() => leerPreguntaCis([{ texts: textos }])).toThrow("CIS: la página termina en mitad de una fila");
  });

  it("sigue la ficha a la muestra nacional cuando hay varias muestras", async () => {
    const mes = "2024-12", ficha = fichaBarometroCis(mes);
    const intermedio = "https://www.cis.es/documents/20117/10000/es1234mar-PDF_enlace.html";
    const pdf = "https://www.cis.es//documents/20117/10000/es1234mar-pdf.pdf/1234-abcd?version=1.0&t=12345678&download=true";
    const dataset = { "@type": "Dataset", "@id": `${ficha}#dataset`, identifier: "1234", isAccessibleForFree: true,
      distribution: [{ name: "Resultados PDF", encodingFormat: "text/html", contentUrl: intermedio }] };
    const paginas = new Map([
      [ficha, `<script type="application/ld+json">${JSON.stringify({ "@graph": [dataset] })}</script>\n<p>Fecha de estudio</p>\n<p class="fecha">02/12/2024</p>`],
      [intermedio, `<a title="Muestra 00. Total nacional. Resultados en pdf del estudio 1234." href="${pdf.replaceAll("&", "&amp;")}">PDF</a>`],
    ]);
    expect(await localizarBarometroCis(mes, (url) => paginas.get(url))).toMatchObject({ pdf, inicio: "2024-12-02" });
  });
});
