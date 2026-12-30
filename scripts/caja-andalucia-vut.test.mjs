import { describe, expect, it } from "vitest";
import { leerViviendasTuristicasAndalucia, reducirViviendasTuristicasAndalucia } from "../grabador/andalucia-vut.mjs";
import { nombreAndaluz, viviendasTuristicasAndalucia } from "./caja-andalucia-vut.mjs";

const CAB_72 = [
  "active_tourism_activities", "activity_start_date", "block", "catastral_ref", "categories", "category_id",
  "coord_x", "coord_y", "core_id", "description", "domicile_complement", "door", "email", "establishment_address",
  "father_id", "fixed_mobile_ind", "floor", "group", "group_id", "holder", "id", "ind_office_tour_integrated_network",
  "ind_pub_open_rta", "km", "km_num", "languages", "locality", "maximum_capacity_camp", "mobile", "modalities",
  "modality_id", "municipalities", "municipality_id", "name", "np_camping_plots", "np_fixed_installations",
  "num_camping_plots", "num_fixed_installations", "numbering_type", "object_type_id", "objects_type_id",
  "online_ind", "phone", "portal", "postal_code", "private_use_ind", "province_id", "provinces", "rating_num",
  "registration_code", "registration_date", "rental_type_ind", "road_code", "road_name", "road_type_id",
  "rtadseg_presentation_date", "rtadseg_verif_result", "rtadseg_verification_date", "shared_ind", "spec_list",
  "specialties", "srid", "staircase", "state_present_rtadseg", "state_verif_rtadseg", "surface_fixed_installations",
  "tot_gen_places", "tot_gen_ua", "total_camp_sites", "tourism_office_ownership", "url", "zonal_specific_ind",
];

function filaOpenRta({
  tipoId = "46",
  tipoNombre = "Vivienda de uso turístico",
  codProv = "10",
  prov = "MÁLAGA",
  codMun = "4721",
  mun = "MARBELLA",
  plazas = "4",
  pub = "S",
  extra20 = false,
} = {}) {
  const base = Array(72).fill("");
  base[1] = "2024-05-01";
  base[3] = "0000000XX0000X0000XX";
  base[6] = "330000.0";
  base[7] = "4040000.0";
  base[12] = "ejemplo@correo.invalid";
  base[13] = "CALLE INVENTADA 99";
  base[17] = "Completa";
  base[19] = "TITULAR FICTICIO";
  base[20] = "999999";
  base[22] = pub;
  base[31] = mun;
  base[32] = codMun;
  base[33] = "ALOJAMIENTO PRUEBA";
  base[39] = tipoId;
  base[40] = tipoNombre;
  base[42] = "900000000";
  base[46] = codProv;
  base[47] = prov;
  base[49] = "VUT/XX/00000";
  base[50] = "2024-05-01";
  base[66] = plazas;
  if (extra20) {
    // Simula un bloque de 10.000 filas con 20 subcampos extra de titular antes de ind_pub_open_rta.
    base.splice(20, 0, ...Array(20).fill(""));
  }
  return base.join("|");
}

describe("nombreAndaluz", () => {
  it("formatea artículos pospuestos, preposiciones y guiones", () => {
    expect(nombreAndaluz("LINEA DE LA CONCEPCION, LA")).toBe("La Linea de la Concepcion");
    expect(nombreAndaluz("PUERTO DE SANTA MARIA, EL")).toBe("El Puerto de Santa Maria");
    expect(nombreAndaluz("PALACIOS Y VILLAFRANCA, LOS")).toBe("Los Palacios y Villafranca");
    expect(nombreAndaluz("VELEZ-MALAGA")).toBe("Velez-Malaga");
    expect(nombreAndaluz("BENALUP-CASAS VIEJAS")).toBe("Benalup-Casas Viejas");
    expect(nombreAndaluz("MÁLAGA")).toBe("Málaga");
  });
});

describe("reducirViviendasTuristicasAndalucia", () => {
  it("filtra solo VUT, soporta bloques de 72 y 92 columnas e IDs con .0, y no guarda datos personales", () => {
    const csv = [
      CAB_72.join("|"),
      filaOpenRta({ codProv: "10", prov: "MÁLAGA", codMun: "4721", mun: "MARBELLA", plazas: "4" }),
      filaOpenRta({ codProv: "10.0", prov: "MÁLAGA", codMun: "4721.0", mun: "MARBELLA", plazas: "6.0", extra20: true }),
      filaOpenRta({ codProv: "11", prov: "SEVILLA", codMun: "6372", mun: "SEVILLA", plazas: "" }),
      // Otros tipos de alojamiento que NO deben contarse:
      filaOpenRta({ tipoId: "1", tipoNombre: "Establecimiento Hotelero", plazas: "120" }),
      filaOpenRta({ tipoId: "11", tipoNombre: "Vivienda turística de alojamiento rural", plazas: "8", extra20: true }),
      filaOpenRta({ tipoId: "2", tipoNombre: "Apartamento turístico", plazas: "20" }),
    ].join("\n");

    const reducido = reducirViviendasTuristicasAndalucia(csv);
    const texto = reducido.toString("utf8");
    expect(texto).toBe([
      "cod_provincia;provincia;cod_municipio;municipio;viviendas;plazas;sin_plazas",
      "10;MÁLAGA;4721;MARBELLA;2;10;0",
      "11;SEVILLA;6372;SEVILLA;1;0;1",
      "",
    ].join("\n"));

    for (const prohibido of ["CALLE INVENTADA", "TITULAR FICTICIO", "VUT/XX/00000", "0000000XX0000X0000XX", "correo.invalid", "900000000", "330000.0"]) {
      expect(texto).not.toContain(prohibido);
    }

    const filas = leerViviendasTuristicasAndalucia(reducido);
    expect(filas).toHaveLength(2);
  });

  it("falla ante fichero vacío, cortado, paginado a medias o columnas cambiadas, sin copiar valores al error", () => {
    expect(() => reducirViviendasTuristicasAndalucia("")).toThrow(/vacío/);
    expect(() => reducirViviendasTuristicasAndalucia(`${CAB_72.join("|")}\n`)).toThrow(/filas de datos/);
    expect(() => reducirViviendasTuristicasAndalucia("col1|col2\n1|2\n")).toThrow(/cambiado las columnas/);
    expect(() => reducirViviendasTuristicasAndalucia(`${CAB_72.join("|")}\n1|2|3\n`)).toThrow(/cortada/);

    // Paginado a medias (por debajo de minimoViviendas).
    const corto = [CAB_72.join("|"), filaOpenRta()].join("\n");
    expect(() => reducirViviendasTuristicasAndalucia(corto, { minimoViviendas: 1000 })).toThrow(/incompleto|paginado/);

    // Plazas inválidas: el mensaje de error no debe filtrar el contenido de la celda.
    const conDatoPrivado = [CAB_72.join("|"), filaOpenRta({ plazas: "CALLE SECRETA 123" })].join("\n");
    expect(() => reducirViviendasTuristicasAndalucia(conDatoPrivado)).toThrow(/plazas no válidas/);
    try {
      reducirViviendasTuristicasAndalucia(conDatoPrivado);
    } catch (e) {
      expect(e.message).not.toContain("CALLE SECRETA");
    }

    // Cambio en el código de VUT.
    const tipoCambiado = [CAB_72.join("|"), filaOpenRta({ tipoId: "99", tipoNombre: "Vivienda de uso turístico" })].join("\n");
    expect(() => reducirViviendasTuristicasAndalucia(tipoCambiado)).toThrow(/cambiado el código/);
  });
});

describe("viviendasTuristicasAndalucia", () => {
  it("genera totales, desglose por provincia, ranking y tabla completa sin serie falsa", () => {
    const csv = [
      CAB_72.join("|"),
      filaOpenRta({ codProv: "10", prov: "MÁLAGA", codMun: "4721", mun: "MARBELLA", plazas: "4" }),
      filaOpenRta({ codProv: "10.0", prov: "MÁLAGA", codMun: "4721.0", mun: "MARBELLA", plazas: "6.0", extra20: true }),
      filaOpenRta({ codProv: "11", prov: "SEVILLA", codMun: "6372", mun: "SEVILLA", plazas: "5" }),
      filaOpenRta({ codProv: "11", prov: "SEVILLA", codMun: "6372", mun: "SEVILLA", plazas: "" }),
      filaOpenRta({ codProv: "5", prov: "CÁDIZ", codMun: "1791", mun: "CONIL DE LA FRONTERA", plazas: "4" }),
    ].join("\n");

    const reducido = reducirViviendasTuristicasAndalucia(csv);
    const pagina = viviendasTuristicasAndalucia(reducido, { modificado: "Wed, 30 Dec 2026 00:30:30 GMT" });

    expect(pagina.hasta).toBe("2026-12-30");
    expect(pagina.graficos).toEqual([]);
    expect(pagina.cifras.map((c) => c.valor)).toEqual([5, 19, 3, 2]);
    expect(pagina.cifras[3].texto).toContain("Marbella");

    const [tProv, tTop, tTodos] = pagina.tablas;
    expect(tProv.filas).toHaveLength(3);
    expect(tProv.filas[0]).toEqual(["Málaga", 2, 40, 10, 5, 1]);
    expect(tProv.filas[1]).toEqual(["Sevilla", 2, 40, 5, 5, 1]);
    expect(tProv.filas[2]).toEqual(["Cádiz", 1, 20, 4, 4, 1]);
    expect(tProv.pie).toEqual(["Andalucía", 5, 100, 19, 4.8, 3]);

    expect(tTop.filas).toHaveLength(3);
    expect(tTop.filas[0][0]).toBe("Marbella");
    expect(tTodos.filas).toHaveLength(3);
    expect(tTodos.pie).toEqual(["Andalucía", "3 provincias", 5, 100, 19, 4.8]);
  });

  it("dibuja evolución diaria solo cuando hay al menos dos fechas grabadas", () => {
    const d1 = Buffer.from(
      "cod_provincia;provincia;cod_municipio;municipio;viviendas;plazas;sin_plazas\n10;MÁLAGA;4721;MARBELLA;10;50;0\n",
      "utf8",
    );
    const d2 = Buffer.from(
      "cod_provincia;provincia;cod_municipio;municipio;viviendas;plazas;sin_plazas\n10;MÁLAGA;4721;MARBELLA;12;60;0\n",
      "utf8",
    );
    const pagina = viviendasTuristicasAndalucia(d2, {
      modificado: "2026-12-31T00:30:30Z",
      historial: [
        { noche: "2026-12-30", bytes: d1 },
        { noche: "2027-01-01", modificado: "2026-12-31T00:30:30Z", bytes: d2 },
      ],
    });
    expect(pagina.graficos).toHaveLength(1);
    expect(pagina.graficos[0].periodos).toEqual(["2026-12-30", "2026-12-31"]);
    expect(pagina.graficos[0].series[0].valores).toEqual([10, 12]);
  });
});
