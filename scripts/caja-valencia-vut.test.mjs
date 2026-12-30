import { describe, expect, it } from "vitest";
import { reducirViviendasTuristicasGva } from "../grabador/gva-vut.mjs";
import { nombreValenciano, viviendasTuristicasValencia } from "./caja-valencia-vut.mjs";

const CABECERA_ORIG =
  "cod_municipio;cod_provincia;cp;direccion;dormit_totales;estudio;fecha_alta;habdoble;habindi;municipio;nombre;numplazasdoble;numplazasindi;plazas_totales;provincia;ref_catastral;rural;signatura;superficie;web";

function filaOrig(codProv, prov, codMun, mun, plazas) {
  return [
    codMun,
    codProv,
    "00000",
    "CALLE PRUEBA 1",
    "2",
    "N",
    "01/05/2024",
    "2",
    "0",
    mun,
    "NOMBRE PRUEBA",
    "4",
    "0",
    plazas,
    prov,
    "0000000XX0000X0000XX",
    "N",
    "VT-000000-X",
    "60",
    "",
  ].join(";");
}

describe("nombreValenciano", () => {
  it("formatea artículos pospuestos, apóstrofos y nombres bilingües", () => {
    expect(nombreValenciano("ALICANTE/ALACANT")).toBe("Alicante / Alacant");
    expect(nombreValenciano("ALFÀS DEL PI, L'")).toBe("L'Alfàs del Pi");
    expect(nombreValenciano("VILA JOIOSA, LA/VILLAJOYOSA")).toBe("La Vila Joiosa / Villajoyosa");
    expect(nombreValenciano("RÀFOL D'ALMÚNIA , EL")).toBe("El Ràfol d'Almúnia");
    expect(nombreValenciano("CANET D'EN BERENGUER")).toBe("Canet d'en Berenguer");
    expect(nombreValenciano("ORPESA/OROPESA DEL MAR")).toBe("Orpesa / Oropesa del Mar");
  });
});

describe("viviendasTuristicasValencia", () => {
  it("genera totales, desglose por provincia, ranking y tabla completa sin serie falsa", () => {
    const original = [
      CABECERA_ORIG,
      filaOrig("03", "ALICANTE/ALACANT", "133", "TORREVIEJA", "4"),
      filaOrig("03", "ALICANTE/ALACANT", "133", "TORREVIEJA", "6"),
      filaOrig("46", "VALENCIA/VALÈNCIA", "250", "VALÈNCIA", "5"),
      filaOrig("46", "VALENCIA/VALÈNCIA", "250", "VALÈNCIA", ""),
      filaOrig("12", "CASTELLÓN/CASTELLÓ", "089", "PENÍSCOLA/PEÑÍSCOLA", "4"),
    ].join("\n");

    const reducido = reducirViviendasTuristicasGva(original);
    const pagina = viviendasTuristicasValencia(reducido, { modificado: "2026-12-29T10:22:22Z" });

    expect(pagina.hasta).toBe("2026-12-29");
    expect(pagina.graficos).toEqual([]);
    expect(pagina.cifras.map((c) => c.valor)).toEqual([5, 19, 3, 2]);
    expect(pagina.cifras[3].texto).toContain("Torrevieja");

    const [tProv, tTop, tTodos] = pagina.tablas;
    expect(tProv.filas).toHaveLength(3);
    expect(tProv.filas[0]).toEqual(["Alicante / Alacant", 2, 40, 10, 5, 1]);
    expect(tProv.filas[1]).toEqual(["Valencia / València", 2, 40, 5, 5, 1]);
    expect(tProv.filas[2]).toEqual(["Castellón / Castelló", 1, 20, 4, 4, 1]);
    expect(tProv.pie).toEqual(["Comunitat Valenciana", 5, 100, 19, 4.8, 3]);

    expect(tTop.filas).toHaveLength(3);
    expect(tTop.filas[0][0]).toBe("Torrevieja");
    expect(tTodos.filas).toHaveLength(3);
    expect(tTodos.pie).toEqual(["Comunitat Valenciana", "3 provincias", 5, 100, 19, 4.8]);
  });

  it("dibuja evolución diaria solo cuando hay al menos dos fechas grabadas", () => {
    const d1 = Buffer.from(
      "cod_provincia;provincia;cod_municipio;municipio;viviendas;plazas;sin_plazas\n03;ALICANTE/ALACANT;133;TORREVIEJA;10;40;0\n",
      "utf8",
    );
    const d2 = Buffer.from(
      "cod_provincia;provincia;cod_municipio;municipio;viviendas;plazas;sin_plazas\n03;ALICANTE/ALACANT;133;TORREVIEJA;12;48;0\n",
      "utf8",
    );
    const pagina = viviendasTuristicasValencia(d2, {
      modificado: "2026-12-31T10:00:00Z",
      historial: [
        { noche: "2026-12-30", bytes: d1 },
        { noche: "2027-01-01", modificado: "2026-12-31T10:00:00Z", bytes: d2 },
      ],
    });
    expect(pagina.graficos).toHaveLength(1);
    expect(pagina.graficos[0].periodos).toEqual(["2026-12-30", "2026-12-31"]);
    expect(pagina.graficos[0].series[0].valores).toEqual([10, 12]);
  });
});
