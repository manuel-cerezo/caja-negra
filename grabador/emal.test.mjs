import { strToU8, zipSync } from "fflate";
import { expect, test } from "vitest";
import { compararLecturas } from "./comparar.mjs";
import { LECTORES } from "./lectores.mjs";

function libro({ renta = 800, trimestre = "I", fecha = "29/09/2016" } = {}) {
  const hoja = (valor, vigente) => `<worksheet><sheetData>
    <row r="1"><c r="A1" t="str"><v>Contratos según trimestre de inicio del contrato</v></c></row>
    <row r="2"><c r="C2"><v>2016</v></c></row>
    <row r="3"><c r="C3" t="str"><v>${trimestre}</v></c><c r="D3" t="str"><v>31/03/2016</v></c></row>
    <row r="4"><c r="A4"><v>1059</v></c><c r="B4" t="str"><v>Vitoria-Gasteiz</v></c><c r="C4"${typeof valor === "string" ? ' t="str"' : ""}><v>${valor}</v></c><c r="D4"><v>${vigente}</v></c></row>
    <row r="5"><c r="A5" t="str"><v>Datos provisionales de contratos registrados a fecha ${fecha}</v></c></row>
  </sheetData></worksheet>`;
  return zipSync({
    "xl/workbook.xml": strToU8('<workbook><sheet name="T1.1" r:id="r1"/><sheet name="T1.2" r:id="r2"/></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="r1" Target="worksheets/1.xml"/><Relationship Id="r2" Target="worksheets/2.xml"/></Relationships>'),
    "xl/worksheets/1.xml": strToU8(hoja(12, 300)),
    "xl/worksheets/2.xml": strToU8(hoja(renta, 730)),
  });
}

const leer = LECTORES["euskadi-alquiler-municipios"];

test("la EMAL compara valores del mismo trimestre e ignora la fecha de edición", () => {
  const antes = leer(libro());
  expect(compararLecturas(antes, leer(libro({ fecha: "30/09/2016" }))).recuentos).toEqual({});
  const cambio = compararLecturas(antes, leer(libro({ renta: 825 })));
  expect(cambio.recuentos).toEqual({ corregida: 1 });
  expect(cambio.cambios).toMatchObject([{ rotulo: "Vitoria-Gasteiz", periodo: "2016-Q1", antes: 800, ahora: 825, avisada: true }]);
});

test("la EMAL conserva las rentas sin publicar como huecos y exige trimestres consecutivos", () => {
  expect([...leer(libro({ renta: "-" })).filas.values()]).toEqual([[[12, null], "2016-Q1", "provisional", false]]);
  expect(() => leer(libro({ trimestre: "II" }))).toThrow("no son consecutivos");
});
