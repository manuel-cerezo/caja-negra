import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TOPES, compararLecturas, compararNoche } from "./comparar.mjs";
import { fuentesDe } from "./fuentes.mjs";
import { fichaBarometroCis } from "./cis.mjs";
import { LECTORES } from "./lectores.mjs";
import { familia, sha256 } from "./nucleo.mjs";

const lectura = (filas, resto = {}) => ({ columnas: ["valor"], ...resto, filas: new Map(Object.entries(filas).map(([k, [v, p = k, marca = null, abierta = false]]) => [k, [Array.isArray(v) ? v : [v], p, marca, abierta]])) });
const tipos = (r) => r.cambios.map((c) => c.tipo);
const lee = (id, texto, noche = "2026-12-28") => (LECTORES[id] ?? LECTORES[familia(id)])(typeof texto === "string" ? Buffer.from(texto) : texto, { noche });
const uno = async (id, a, b) => compararLecturas(await lee(id, a, "2026-12-27"), await lee(id, b));

describe("el barómetro del CIS", () => {
  const muestra = (v, recodificada = true) => JSON.stringify({
    mes: "2026-11", estudio: "1234", ficha: fichaBarometroCis("2026-11"),
    pdf: "https://www.cis.es/documents/20117/10000/es1234mar.pdf", inicio: "2026-11-10",
    recodificada, columnasRecodificadas: false, muestra: 4000,
    filas: [["La vivienda", v], ...Array.from({ length: 19 }, (_, i) => [`Respuesta ${i + 2}`, 0])],
  });
  it("compara el total del mismo mes, etiqueta y recodificación", async () => {
    const antes = await uno("cis-problemas-2026-11", muestra(20.3), muestra(21.3));
    expect(antes.cambios).toMatchObject([{ tipo: "corregida", periodo: "2026-11", antes: 20.3, ahora: 21.3 }]);
    expect((await uno("cis-problemas-2026-11", muestra(20.3), muestra(21.3, false))).recuentos.corregida).toBeUndefined();
  });
  it("avisa con un mensaje claro si la copia quedó a medias", () => {
    expect(() => lee("cis-problemas-2026-11", muestra(20.3).slice(0, -2))).toThrow("CIS: grabación JSON incompleta");
  });
});

describe("qué le ha pasado a cada cifra", () => {
  it("sin cambios no dice nada", () => {
    expect(compararLecturas(lectura({ a: [1], b: [null] }), lectura({ a: [1], b: [""] }))).toEqual({ recuentos: {}, cambios: [], aviso: null });
  });
  it("mismo periodo y otro valor es una corrección, con lo que decía la fuente de ese dato", () => {
    const r = compararLecturas(lectura({ "2026-10": [4.1, "2026-10", "provisional"], "2026-09": [3, "2026-09", "definitivo"], "2026-08": [2] }), lectura({ "2026-10": [4], "2026-09": [3.1], "2026-08": [2.5] }));
    expect(r.recuentos).toEqual({ corregida: 3 });
    expect(Object.fromEntries(r.cambios.map((c) => [c.clave, [c.antes, c.ahora, c.avisada]]))).toEqual({ "2026-10": [4.1, 4, true], "2026-09": [3, 3.1, false], "2026-08": [2, 2.5, null] });
  });
  it("un hueco que se llena, un valor que se borra, una fila nueva y una que desaparece", () => {
    const r = compararLecturas(lectura({ a: [null], b: [2], c: [3], z: [1], y: [1] }), lectura({ a: [1], b: [""], d: [4], e: [null], z: [1], y: [1] }));
    expect(r.recuentos).toEqual({ borrada: 1, desaparece: 1, rellenada: 1, nueva: 1 });
    expect(tipos(r)).toEqual(["borrada", "desaparece", "rellenada", "nueva"]);
  });
  it("un cero no es un hueco", () => {
    expect(compararLecturas(lectura({ a: [0] }), lectura({ a: [3] })).recuentos).toEqual({ corregida: 1 });
    expect(compararLecturas(lectura({ a: [3] }), lectura({ a: [0] })).recuentos).toEqual({ corregida: 1 });
  });
  it("el periodo que no había acabado se completa: no es una corrección", () => {
    expect(compararLecturas(lectura({ a: [10, "2026-12", "provisional", true] }), lectura({ a: [12, "2026-12"] })).recuentos).toEqual({ completada: 1 });
  });
  it("en una foto, otra fecha es dato nuevo y la misma fecha es corrección", () => {
    const foto = { foto: true };
    expect(compararLecturas(lectura({ x: [1, "2026-12-15"] }, foto), lectura({ x: [2, "2026-12-22"] }, foto)).recuentos).toEqual({ actualizada: 1 });
    expect(compararLecturas(lectura({ x: [1, "2026-12-22"] }, foto), lectura({ x: [2, "2026-12-22"] }, foto)).recuentos).toEqual({ corregida: 1 });
    expect(compararLecturas(lectura({ x: [1, ""] }, foto), lectura({ x: [2, ""] }, foto)).recuentos).toEqual({ actualizada: 1 });
  });
  it("lo viejo que se cae de la ventana no cuenta; lo que falta de en medio, sí", () => {
    const v = { ventana: true };
    const r = compararLecturas(lectura({ "2025-10": [1], "2025-11": [1], "2025-12": [1], "2026-01": [1] }, v), lectura({ "2025-11": [1], "2026-01": [1], "2026-02": [1] }, v));
    expect(r.recuentos).toEqual({ desaparece: 1, nueva: 1, fuera: 1 });
    expect(r.cambios.find((c) => c.tipo === "desaparece").clave).toBe("2025-12");
    // Si la fuente no va soltando meses, que falte el principio de la historia es noticia.
    expect(compararLecturas(lectura({ "2025-10": [1], "2025-11": [1] }), lectura({ "2025-11": [1] })).recuentos).toEqual({ desaparece: 1 });
  });
  it("las columnas se emparejan por su nombre, aunque cambien de sitio", () => {
    const r = compararLecturas(lectura({ a: [[1, 2]], b: [[3, 4]] }, { columnas: ["NO", "O3"] }), lectura({ a: [[2, 1, 9]], b: [[4, 5, 9]] }, { columnas: ["O3", "NO", "CO"] }));
    expect(r.recuentos).toEqual({ corregida: 1, rellenada: 2 });
    expect(r.cambios[0]).toMatchObject({ clave: "b", columna: "NO", antes: 3, ahora: 5 });
  });
  it("si casi nada coincide o cambia casi todo, avisa", () => {
    expect(compararLecturas(lectura({ a: [1], b: [1], c: [1] }), lectura({ x: [1], y: [1], z: [1] })).aviso).toMatch(/otro formato/);
    const serie = (k) => lectura(Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`${i}`, [i * k + 1]])));
    expect(compararLecturas(serie(1), serie(2)).aviso).toMatch(/otra base/);
    expect(compararLecturas(serie(1), serie(1)).aviso).toBe(null);
  });
  it("cuenta todos los cambios aunque solo enumere los primeros, y las correcciones más grandes van delante", () => {
    const n = TOPES.nueva + 30, nuevas = Object.fromEntries(Array.from({ length: n }, (_, i) => [`n${i}`, [i]]));
    const base = Object.fromEntries(Array.from({ length: n }, (_, i) => [`v${i}`, [100]]));
    const r = compararLecturas(lectura(base), lectura({ ...base, v3: [101], v7: [200], ...nuevas }));
    expect(r.recuentos).toEqual({ corregida: 2, nueva: n });
    expect(r.cambios.filter((c) => c.tipo === "nueva")).toHaveLength(TOPES.nueva);
    expect(r.cambios.slice(0, 2).map((c) => c.clave)).toEqual(["v7", "v3"]);
  });
});

describe("los lectores", () => {
  it("hay uno por fuente y no sobra ninguno", () => {
    for (const dia of ["2026-12-29", "2027-01-01", "2028-06-15"]) expect(Object.keys(LECTORES).sort()).toEqual([...new Set(fuentesDe(dia).map((f) => familia(f.id)))].sort());
  });
  it("Vivienda: distingue una corrección trimestral de las filas duplicadas y los precios sin dato", async () => {
    const campos = "NIVEL_TERRITORIAL;COD_CCAA;NOM_CCAA;COD_PROV;NOM_PROV;ANIO;TRIMESTRE;TRAMO_POBLACION;PRECIO_MEDIO_SUELO_EUR_M2";
    const suelo = (valor, sinDato) => [campos, `NACIONAL;00;TOTAL NACIONAL;00;TOTAL NACIONAL;2026;3;General;${valor}`, `PROVINCIA;08;Castilla-La Mancha;16;Cuenca;2026;3;General;${sinDato}`];
    const antes = suelo("205,92", "n.s.");
    const despues = suelo("206,10", "75,20");
    const ceutaYMelilla = "CCAA;;Ceuta y Melilla;;;2026;3;General;398,12";
    const r = await uno("mivau-precio-suelo", [...antes, antes[1], ceutaYMelilla].join("\n"), [...despues, ceutaYMelilla].join("\n"));
    expect(r.recuentos).toEqual({ corregida: 1, rellenada: 1 });
    expect(r.cambios[0]).toMatchObject({ periodo: "2026-T3", antes: 205.92, ahora: 206.1 });
    expect(() => lee("mivau-precio-suelo", [...antes, despues[1]].join("\n"))).toThrow(/clave repetida/);
  });
  it("Agricultura (MAPA): distingue precios en origen y en Mercasa y detecta correcciones y semanas nuevas", async () => {
    const fila = (n, celdas) => `<row r="${n}">${celdas.map(([c, v]) => typeof v === "number" ? `<c r="${c}${n}"><v>${v}</v></c>` : `<c r="${c}${n}" t="str"><v>${v}</v></c>`).join("")}</row>`;
    const hoja = (patata1, patata2, tomateMerca) => zipSync({
      "xl/workbook.xml": strToU8('<sheets><sheet name="2026" r:id="r1"/></sheets>'),
      "xl/_rels/workbook.xml.rels": strToU8('<Relationship Id="r1" Target="worksheets/sheet1.xml"/>'),
      "xl/sharedStrings.xml": strToU8(""),
      "xl/worksheets/sheet1.xml": strToU8([
        fila(12, [["C", "PRECIOS EN ORIGEN"]]),
        fila(13, [["C", "productos"], ["D", "Unidades"], ["E", "S 1"], ["F", "S 2"]]),
        fila(14, [["C", "Patata"], ["D", "kg"], ["E", patata1], ...(patata2 == null ? [] : [["F", patata2]])]),
        fila(20, [["C", "PRECIOS MERCASA"]]),
        fila(21, [["C", "productos"], ["D", "Unidades"], ["E", "S 1"]]),
        fila(22, [["C", "Tomate redondo liso"], ["D", "kg"], ["E", tomateMerca]]),
      ].join("")),
    });
    const r = await uno("mapa-precios-alimentos", hoja(0.41, null, 1.6), hoja(0.42, 0.39, 1.6));
    expect(r.recuentos).toEqual({ corregida: 1, nueva: 1 });
    expect(r.cambios[0]).toMatchObject({ clave: "origen · Patata · 2026-S01", periodo: "2026-S01", antes: 0.41, ahora: 0.42 });
    expect(r.cambios[1]).toMatchObject({ clave: "origen · Patata · 2026-S02", periodo: "2026-S02", ahora: 0.39 });
  });
  it("Justicia (Registro Civil): agrupa por día y comunidad, completa el último día y marca correcciones en días anteriores", async () => {
    const cab = "Año;Fecha;CCAA;Provincia;Registro civil;País nacimiento;Sexo;Inscripciones";
    const antes = [cab, "2026;1/9/2026;Andalucía;Sevilla;Sevilla;España;Mujer;10", "2026;2/9/2026;Andalucía;Sevilla;Sevilla;España;Mujer;5"].join("\n");
    const despues = [cab, "2026;1/9/2026;Andalucía;Sevilla;Sevilla;España;Mujer;11", "2026;2/9/2026;Andalucía;Sevilla;Sevilla;España;Mujer;4", "2026;2/9/2026;Andalucía;Málaga;Málaga;España;Mujer;3", "2026;3/9/2026;Andalucía;Sevilla;Sevilla;España;Mujer;6"].join("\n");
    const r = await uno("justicia-nacimientos", antes, despues);
    expect(r.recuentos).toEqual({ corregida: 1, completada: 1, nueva: 1 });
    expect(r.cambios[0]).toMatchObject({ clave: "Andalucía · Mujer · 2026-09-01", periodo: "2026-09-01", antes: 10, ahora: 11 });
  });
  it("INE en JSON: periodo, provisional y ceros que son huecos", async () => {
    const serie = (...d) => JSON.stringify({ Nombre: "x", Data: d.map(([p, v, t = 1]) => ({ Fecha: 0, FK_TipoDato: t, FK_Periodo: p, Anyo: 2026, Valor: v, Secreto: false })) });
    const r = await uno("ine-ipc", serie([10, 4.1, 2], [9, 3]), serie([10, 4.0], [9, 3], [11, 4]));
    expect(r.cambios).toEqual([
      { tipo: "corregida", clave: "2026-10", periodo: "2026-10", antes: 4.1, ahora: 4, avisada: true },
      { tipo: "nueva", clave: "2026-11", periodo: "2026-11", ahora: 4 },
    ]);
    expect((await uno("ine-defunciones", serie([79, 8100, 5], [80, 0, 5]), serie([79, 8287, 5], [80, 7900, 5]))).recuentos).toEqual({ corregida: 1, rellenada: 1 });
    expect([...(await lee("ine-pib", serie([21, 2.7]))).filas.keys()]).toEqual(["2026-T3"]);
  });
  it("Sanidad: recetas, abortos y hospitales", async () => {
    const tabla = (filas) => `<table>${filas.map((f) => `<tr>${f.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`;
    const dato = Array.from({ length: 20 }, (_, i) => [i ? `C${i}` : "ANDALUC&Iacute;A", "1.234", "1.200", "2,8", "9", "8", "1", "20", "19", "1"]);
    const pagina = tabla([["COMUNIDAD", "Envases"], ["DATOS MENSUALES", "ACUMULADO"], ["2026", "2025", "%26/25", "2026", "2025", "%", "DIC 25-NOV 26", "DIC 24-NOV 25", "%"], ...dato]).repeat(3);
    const r = await lee("sanidad-recetas", pagina);
    expect(r.filas.get("envases · ANDALUCÍA · 2026-11")[0]).toEqual([1234]);
    expect(r.filas.get("gasto · ANDALUCÍA · 2025-11")[0]).toEqual([1200]);
    await expect(async () => lee("sanidad-recetas", "<p>nada</p>")).rejects.toThrow(/no se reconoce/);

    const anos = tabla([["A&ntilde;o", "Total I.V.E.", "Tasa"], ["2025", "107.824", "12,48"], ["2024", "106.172", "12,36"]]);
    const comunidades = tabla([["Comunidad", "año 2025"], ["Andaluc&iacute;a", "13,08"]]);
    const dobles = tabla([["Año", "Públicos", "Privados"], ["Total (%)", "Total (%)"], ["2025", "22,03", "77,97"]]);
    const a = await lee("sanidad-abortos", anos + comunidades.repeat(3) + dobles);
    expect(a.filas.get("tabla 1 · 2025 · Total I.V.E.")).toEqual([[107824], "2025", null, false]);
    expect(a.filas.get("tabla 2 · Andalucía · año 2025")).toEqual([[13.08], "2025", null, false]);
    expect(a.filas.get("tabla 5 · 2025 · Total (%) (2)")[0]).toEqual([77.97]);

    const texto = (v) => `<c r="${v[0]}" t="str"><v>${v[1]}</v></c>`;
    const fila = (n, ...v) => `<row r="${n}">${v.map((x, i) => texto([`${"ABCDEFG"[i]}${n}`, x])).join("")}</row>`;
    const libro = (camas) => zipSync({
      "xl/workbook.xml": strToU8('<sheets><sheet name="DIRECTORIO DE HOSPITALES" r:id="r1"/></sheets>'),
      "xl/_rels/workbook.xml.rels": strToU8('<Relationship Id="r1" Target="worksheets/sheet1.xml"/>'), "xl/sharedStrings.xml": strToU8(""),
      "xl/worksheets/sheet1.xml": strToU8(fila(1, "CCN", "CODCNH", "Nombre Centro", "Municipio", "CAMAS", "Clase de Centro", "Dependencia Funcional") + Array.from({ length: 510 }, (_, i) => fila(i + 2, `9${i}`, `${i}`, `H${i}`, "Soria", camas, "General", "Privados")).join("")),
    });
    const h = await uno("sanidad-hospitales", libro(10), libro(12));
    expect(h.recuentos).toEqual({ corregida: 510 });
  });
  it("Imserso (dependencia): distingue un mes nuevo de una corrección y deja los huecos en blanco", async () => {
    const celda = (ref, v) => (typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="str"><v>${v}</v></c>`);
    const fila = (n, celdas) => `<row r="${n}">${Object.entries(celdas).map(([col, v]) => celda(`${col}${n}`, v)).join("")}</row>`;
    const lugares = [
      "Andalucía", "Aragón", "Asturias", "Baleares", "Canarias", "Cantabria", "Castilla y León", "Castilla-La Mancha",
      "Cataluña", "Comunitat Valenciana", "Extremadura", "Galicia", "Madrid", "Murcia", "Navarra", "País Vasco",
      "La Rioja", "Ceuta", "Melilla", "Total Nacional",
    ];
    const saad = ({ fecha = "Situación a 30 de noviembre de 2026", solAnd = 100, diasAnd = 200, evo25 = 900, anos = ["31/12/2022", "31/12/2023", "31/12/2024", "31/12/2025", "30/11/2026"] } = {}) => {
      const filasDe = (haz) => fila(5, { B: fecha }) + lugares.map((l, i) => fila(10 + i, { B: l, ...haz(l, i) })).join("");
      const hojas = {
        "31dictsaad": filasDe((l) => ({ D: l === "Andalucía" ? solAnd : 50, H: 40, T: 30 })),
        "41benpresaad": filasDe(() => ({ D: 25, V: 35 })),
        "10pendResol": filasDe(() => ({ C: 10, H: 4 })),
        "10pendPrest": filasDe(() => ({ C: 5, H: 2 })),
        "12BenefEfect": filasDe(() => ({ D: 25, F: 23, I: 2, P: 1 })),
        "9TiempoEspera": filasDe((l) => ({ D: 10, K: l === "Andalucía" ? diasAnd : 150 })),
        EVO: fila(7, Object.fromEntries(anos.map((a, i) => [String.fromCharCode(68 + i), a]))) + fila(9, { B: "Solicitudes", D: 700, E: 800, F: 850, G: evo25, H: 950 }),
      };
      const nombres = Object.keys(hojas);
      return zipSync({
        "xl/workbook.xml": strToU8(`<sheets>${nombres.map((n, i) => `<sheet name="${n}" r:id="r${i + 1}"/>`).join("")}</sheets>`),
        "xl/_rels/workbook.xml.rels": strToU8(nombres.map((_, i) => `<Relationship Id="r${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")),
        "xl/sharedStrings.xml": strToU8(""),
        ...Object.fromEntries(nombres.map((n, i) => [`xl/worksheets/sheet${i + 1}.xml`, strToU8(hojas[n])])),
      });
    };
    // Mismo mes con una cifra distinta y un hueco rellenado: corrección real + rellenada.
    const mismoMes = await uno("imserso-dependencia", saad({ diasAnd: "-" }), saad({ solAnd: 105, diasAnd: 210 }));
    expect(mismoMes.recuentos).toEqual({ corregida: 1, rellenada: 1 });
    expect(mismoMes.cambios[0]).toMatchObject({ clave: "Andalucía", columna: "solicitudes", antes: 100, ahora: 105 });
    // Mes nuevo: lo territorial se actualiza (no cuenta como corrección), pero un cambio en 2025 de EVO sí se caza.
    const mesNuevo = await uno("imserso-dependencia", saad(), saad({ fecha: "Situación a 31 de diciembre de 2026", solAnd: 120, evo25: 905 }));
    expect(mesNuevo.recuentos).toEqual({ corregida: 1, actualizada: 1 });
    expect(mesNuevo.cambios[0]).toMatchObject({ clave: "evolución · Solicitudes · 2025-12", antes: 900, ahora: 905 });
  });
  it("CSV del INE: miles con punto, decimales con coma y huecos", async () => {
    const cab = "\uFEFFTotal Nacional;Provincias;Indicador;Periodo;Total\r\n";
    const r = await uno("ine-paro-provincias", `${cab};02 Albacete;Tasa;2026T3;12,50\r\n;02 Albacete;Tasa;2026T2;..\r\n`, `${cab};02 Albacete;Tasa;2026T3;12,5\r\n;02 Albacete;Tasa;2026T2;1.234,5\r\n`);
    expect(r.cambios).toEqual([{ tipo: "rellenada", clave: "02 Albacete · Tasa · 2026T2", periodo: "2026T2", antes: null, ahora: 1234.5 }]);
  });
  it("Eurostat: coloca cada valor en su país y su mes", async () => {
    const d = (value, status = {}) => JSON.stringify({ id: ["freq", "geo", "time"], size: [1, 2, 2], value, status, dimension: { freq: { category: { index: { M: 0 } } }, geo: { category: { index: { ES: 0, FR: 1 } } }, time: { category: { index: { "2026-09": 0, "2026-10": 1 } } } } });
    const r = await uno("eurostat-paro", d({ 0: 9.8, 1: 9.6, 2: 7.5 }, { 1: "p" }), d({ 0: 9.8, 1: 9.5, 2: 7.5, 3: 7.6 }));
    expect(r.cambios).toEqual([
      { tipo: "corregida", clave: "ES · 2026-10", periodo: "2026-10", antes: 9.6, ahora: 9.5, avisada: true },
      { tipo: "nueva", clave: "FR · 2026-10", periodo: "2026-10", ahora: 7.6 },
    ]);
  });
  it("embalses: la semana siguiente es dato nuevo; la misma semana, corrección", async () => {
    const d = (fecha, agua) => JSON.stringify({ features: [{ attributes: { EMBALSE_ID: 5, embalse_nombre: "Flix", ambito_nombre: "Ebro", agua_actual: agua, agua_total: 11, fecha: Date.parse(fecha) } }] });
    expect((await uno("miteco-embalses", d("2026-12-22", 10), d("2026-12-29", 11))).recuentos).toEqual({ actualizada: 1 });
    expect((await uno("miteco-embalses", d("2026-12-22", 10), d("2026-12-22", 11))).cambios[0]).toMatchObject({ tipo: "corregida", rotulo: "Flix (Ebro)", columna: "agua (hm³)" });
  });
  it("terremotos: la intensidad que cambia, con un nombre que trae comillas sin escapar", async () => {
    const l = (id, hora, mag, int) => `{"type":"Feature","properties":{"evid":"${id}","fecha":"2026-12-${hora}","mag":"${mag}","intensidad":"${int}","depth":"5","loc":"E "LA ZUBIA".GR","tipoint":"x"},"geometry":{"coordinates":[-3.5, 37.1]}}`;
    const d = (...x) => `var dias3 = {};\nvar dias30 = {"features":[\n${x.join(",\n")}\n]};`;
    const r = await uno("ign-terremotos", d(l("a", "01 10:00:00", 2, ""), l("b", "26 11:32:17", 2.9, "III")), d(l("b", "26 11:32:17", 2.9, "II-III"), l("c", "27 01:00:00", 1.2, "")));
    expect(r.recuentos).toEqual({ corregida: 1, nueva: 1, fuera: 1 });
    expect(r.cambios[0]).toMatchObject({ clave: "b", columna: "intensidad", antes: "III", ahora: "II-III", rotulo: 'E "LA ZUBIA".GR, 2026-12-26 11:32' });
  });
  it("gasolineras: el precio del día es dato nuevo y la que cierra es una baja", async () => {
    const d = (dia, ...e) => JSON.stringify({ Fecha: `${dia}/12/2026 0:00:00`, ListaEESSPrecio: e.map(([id, p]) => ({ IDEESS: id, "Precio Gasoleo A": p, "Precio Biodiesel": "", Horario: "L-D: 24H", "Rótulo": "X", "Dirección": "C", Municipio: "M", Provincia: "P" })) });
    const r = await uno("carburantes", d(27, ["1", "1,489"], ["2", "1,5"], ["3", "1,6"]), d(28, ["1", "1,479"], ["2", "1,5"]));
    expect(r.recuentos).toEqual({ actualizada: 1, baja: 1 });
    expect(r.cambios).toMatchObject([{ antes: 1.489, ahora: 1.479, columna: "Gasoleo A" }, { clave: "3", antes: { "Gasoleo A": 1.6, Horario: "L-D: 24H" } }]);
  });
  it("aire de Euskadi: la última hora se completa y una anterior se corrige; diarios y por horas tienen otra cabecera", async () => {
    const latin1 = (t) => Uint8Array.from(Buffer.from(t, "latin1"));
    const d = (horas, dias) => zipSync({ "datos_horarios/A.csv": latin1(`Date;Hour  (GMT);NO2 (µg/m3);O3 (µg/m3)\r\n${horas}`), "datos_diarios/A.csv": latin1(`Date;NO2 (µg/m3)\r\n${dias}`) });
    const r = await uno("euskadi-aire", d("26/12/2026;22:00;5;60\r\n26/12/2026;21:00;7,5;\r\n26/12/2026;20:00\r\n", "25/12/2026;9\r\n24/12/2026;8"), d("26/12/2026;23:00;4;61\r\n26/12/2026;22:00;5;63\r\n26/12/2026;21:00;7,6;\r\n26/12/2026;20:00\r\n", "25/12/2026;9\r\n24/12/2026;6"));
    expect(r.recuentos).toEqual({ corregida: 2, completada: 1, nueva: 1 });
    expect(r.cambios.map((c) => [c.clave, c.columna, c.antes, c.ahora])).toEqual([
      ["datos_diarios/A · 2026-12-24", undefined, 8, 6],
      ["datos_horarios/A · 2026-12-26 21:00", "NO2 (µg/m3)", 7.5, 7.6],
      ["datos_horarios/A · 2026-12-26 22:00", "O3 (µg/m3)", 60, 63],
      ["datos_horarios/A · 2026-12-26 23:00", undefined, undefined, { "NO2 (µg/m3)": 4, "O3 (µg/m3)": 61 }],
    ]);
  });
  it("SEPE: deja «<5» como está y no confunde municipios", async () => {
    const d = (x) => Buffer.from(`Paro por municipios;;;;;;;;;\r\nCódigo mes ;mes;Código de CA;Comunidad;Codigo Provincia;Provincia;Codigo Municipio; Municipio;total Paro Registrado;Paro hombre\r\n202611;Nov;1;And;4;Almería;4001;Abla;60;${x}\r\n202611;Nov;1;And;4;Almería;4002;Abrucena;1.060;<5\r\n`, "latin1");
    expect((await uno("sepe-paro-2026", d("<5"), d("6"))).cambios).toEqual([{ tipo: "corregida", clave: "4001 Abla (Almería) · 202611", columna: "Paro hombre", periodo: "202611", antes: "<5", ahora: 6, avisada: null }]);
  });
  it("Generalitat: comas dentro de comillas", async () => {
    const d = (n) => `"any","periode","codi_territorial","ambit_territorial","nom_territori","habitatges","renda"\n"2026","gener-març","1","Municipi","Pobla, la","${n}","689.1"\n`;
    expect((await uno("cat-alquiler", d(10), d(12))).cambios).toEqual([{ tipo: "corregida", clave: "Pobla, la · 1 · 2026-T1", columna: "contratos", periodo: "2026-T1", antes: 10, ahora: 12, avisada: null }]);
  });
  it("hojas de cálculo: el número que cambia, con el rótulo de su fila y su columna", async () => {
    const d = (n) => zipSync({
      "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="Víctimas" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="rId1" Type="t" Target="worksheets/sheet1.xml"/></Relationships>'),
      "xl/sharedStrings.xml": strToU8("<sst><si><t>Año</t></si><si><t>Muertos</t></si></sst>"),
      "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2"><v>2025</v></c><c r="B2" s="3"><v>${n}</v></c><c r="C2"/></row></sheetData></worksheet>`),
    });
    expect((await uno("dgt-anuario", d(1700), d(1712))).cambios).toEqual([{ tipo: "corregida", clave: "Víctimas!B2", rotulo: "Víctimas · 2025 · Muertos", periodo: "", antes: 1700, ahora: 1712, avisada: null }]);
  });
  it("AEAT recaudación: lee meses, deja huecos sin convertirlos en cero y detecta correcciones y meses nuevos", async () => {
    const cel = (ref, v) => (v == null ? `<c r="${ref}"/>` : typeof v === "string" ? `<c r="${ref}" t="str"><v>${v}</v></c>` : `<c r="${ref}"><v>${v}</v></c>`);
    const fila = (n, celdas) => `<row r="${n}">${celdas.map(([c, v]) => cel(`${c}${n}`, v)).join("")}</row>`;
    const cab = [
      fila(2, [["A", "PERIODO"], ["D", "Ingresos tributarios"], ["J", "Impuesto sobre la Renta de las Personas Físicas"], ["K", "Impuesto sobre Sociedades"], ["L", "Impuesto sobre la Renta de No Residentes"], ["M", "Impuesto sobre el Valor Añadido"], ["N", "Impuestos Especiales"], ["O", "Resto de ingresos tributarios"]]),
      fila(3, [["D", "Ingresos brutos"], ["E", "Devoluciones"], ["F", "Ingresos netos"], ["J", "Ingresos netos"], ["K", "Ingresos netos"], ["L", "Ingresos netos"], ["M", "Ingresos netos"], ["N", "Ingresos netos"], ["O", "Ingresos netos"]]),
      fila(5, [["G", "Estado"], ["H", "AA.TT."]]),
    ].join("");
    const mes = (r, ano, m, iva, irnr = 100) => fila(r, [["A", ano], ["B", m], ["D", 1200 + iva], ["E", -200], ["F", 1000 + iva], ["G", 600 + iva], ["H", 400], ["J", 500], ["K", 100], ["L", irnr], ["M", iva], ["N", 200], ["O", 100]]);
    const libro = (ivaNov, conDic = false) => zipSync({
      "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="Ingresos tributarios" sheetId="1" r:id="r1"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>'),
      "xl/sharedStrings.xml": strToU8(""),
      "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${cab}${Array.from({ length: 11 }, (_, i) => mes(8 + i, 2026, i + 1, i === 10 ? ivaNov : 300, i === 0 ? null : 100)).join("")}${conDic ? mes(19, 2026, 12, 350) : fila(19, [["A", 2026], ["B", 12]])}${mes(20, "2025", 12, 290)}</sheetData></worksheet>`),
    });
    const lectura1 = await lee("aeat-recaudacion", libro(300, false));
    expect(lectura1.filas.has("2026-12")).toBe(false);
    expect(lectura1.filas.has("2025-12")).toBe(true);
    expect(lectura1.filas.get("2026-01")[0][9]).toBeNull();
    const r = await uno("aeat-recaudacion", libro(300, false), libro(315, true));
    expect(r.recuentos).toEqual({ corregida: 4, nueva: 1 });
    expect(r.cambios.find((c) => c.columna === "IVA (miles de €)")).toEqual({ tipo: "corregida", clave: "2026-11", columna: "IVA (miles de €)", periodo: "2026-11", antes: 300, ahora: 315, avisada: null });
    expect(r.cambios.find((c) => c.tipo === "nueva")?.clave).toBe("2026-12");
  });
  it("ISTAC alojamiento Canarias: lee periodos MM/YYYY y anuales, respeta huecos y detecta correcciones, rellenos y meses nuevos", async () => {
    const cab = "MEDIDAS#es,MEDIDAS_CODE,TIME_PERIOD#es,TIME_PERIOD_CODE,TERRITORIO#es,TERRITORIO_CODE,OBS_VALUE,ALOJAMIENTO_TURISTICO_CATEGORIA#es,NOTAS_OBSERVACION#es,ESTADO_OBSERVACION#es,ALOJAMIENTO_TURISTICO_TIPO#es,CONFIDENCIALIDAD_OBSERVACION#es";
    const islas = [["ES703", "El Hierro"], ["ES704", "Fuerteventura"], ["ES705", "Gran Canaria"], ["ES706", "La Gomera"], ["ES707", "La Palma"], ["ES708", "Lanzarote"], ["ES709", "Tenerife"]];
    const muestra = (adrNov, plazasZona, conDic = false) => [
      cab,
      `Tasa de ocupación por plaza disponible,TASA_OCUPACION_PLAZA,2025,2025,Canarias,ES70,73.83,,,,,`,
      `Tasa de ocupación por plaza disponible,TASA_OCUPACION_PLAZA,11/2026,2026-M11,Canarias,ES70,71.26,,,,,`,
      `Tarifa media diaria,ADR,11/2026,2026-M11,Canarias,ES70,${adrNov},,,,,`,
      `Plazas,PLAZAS,11/2026,2026-M11,Adeje turístico,ES709B1,${plazasZona},,,,,`,
      ...islas.map(([c, n]) => `Tasa de ocupación por plaza disponible,TASA_OCUPACION_PLAZA,11/2026,2026-M11,${n},${c},70,,,,,`),
      ...(conDic ? [`Tarifa media diaria,ADR,12/2026,2026-M12,Canarias,ES70,152.4,,,,,`] : []),
    ].join("\n");
    const l1 = await lee("istac-alojamiento", muestra("143.16", "", false));
    expect(l1.filas.get("ES70 · ADR · 2026-11")).toEqual([[143.16], "2026-11", null, false]);
    expect(l1.filas.get("ES709B1 · PLAZAS · 2026-11")[0]).toEqual([null]);
    expect(l1.rotulos.get("ES70 · ADR · 2026-11")).toBe("Canarias · Tarifa media diaria");
    const r = await uno("istac-alojamiento", muestra("143.16", "", false), muestra("144.05", "42682", true));
    expect(r.recuentos).toEqual({ corregida: 1, rellenada: 1, nueva: 1 });
    expect(r.cambios.find((c) => c.tipo === "corregida")).toMatchObject({ clave: "ES70 · ADR · 2026-11", periodo: "2026-11", antes: 143.16, ahora: 144.05 });
    expect(r.cambios.find((c) => c.tipo === "rellenada")).toMatchObject({ clave: "ES709B1 · PLAZAS · 2026-11", ahora: 42682 });
    expect(r.cambios.find((c) => c.tipo === "nueva")).toMatchObject({ clave: "ES70 · ADR · 2026-12", periodo: "2026-12", ahora: 152.4 });
  });
  it("IBESTAT IPH Baleares: lee serie diaria por isla, respeta huecos, marca estimados/provisionales y detecta cambios", async () => {
    const cab = "TIME_PERIOD#ca,TIME_PERIOD#es,TIME_PERIOD_CODE,TERRITORIO#ca,TERRITORIO#es,TERRITORIO_CODE,MEDIDAS#ca,MEDIDAS#es,MEDIDAS_CODE,OBS_VALUE,FECHA_MAXIMO_MINIMO#ca,FECHA_MAXIMO_MINIMO#es,NOTAS_OBSERVACION#ca,NOTAS_OBSERVACION#es,CONFIDENCIALIDAD_OBSERVACION#ca,CONFIDENCIALIDAD_OBSERVACION#es,ESTADO_OBSERVACION#ca,ESTADO_OBSERVACION#es,ESTADO_OBSERVACION_CODE";
    const fila = (d, t, c, v, est = "E") => `${d.split("-").reverse().join("/")},${d.split("-").reverse().join("/")},${d},${t},${t},${c},Indicador de Pressió Humana,Indicador de Presión Humana,IPH,${v},,,,,,,,,${est}`;
    const muestra = (balSep, balEne, forOld, conOct = false) => [
      cab,
      fila("2026-09-30", "Illes Balears", "ES53", balSep, "E"),
      fila("2026-09-30", "Mallorca", "ES532", "1345100", "E"),
      fila("2026-09-30", "Menorca", "ES533", "150477", "E"),
      fila("2026-09-30", "Eivissa y Formentera", "ES531", "296414", "E"),
      fila("2026-09-30", "Eivissa", "ES531_072", "271953", "E"),
      fila("2026-09-30", "Formentera", "ES531_071", "24461", "E"),
      fila("2025-12-30", "Illes Balears", "ES53", "1240000", "P"),
      fila("2024-01-01", "Illes Balears", "ES53", balEne, "A"),
      fila("1997-01-01", "Formentera", "ES531_071", forOld, forOld ? "A" : "O"),
      fila("1997-01-01", "Illes Balears", "ES53", "764089", "A"),
      ...(conOct ? [fila("2026-10-01", "Illes Balears", "ES53", "1750000", "E")] : []),
    ].join("\n");
    const l1 = await lee("ibestat-iph", muestra("1791991", "1210000", "", false));
    expect(l1.filas.get("ES53 · 2026-09-30")).toEqual([[1791991], "2026-09-30", "estimado", false]);
    expect(l1.filas.get("ES53 · 2025-12-30")).toEqual([[1240000], "2025-12-30", "provisional", false]);
    expect(l1.filas.get("ES53 · 2024-01-01")).toEqual([[1210000], "2024-01-01", null, false]);
    expect(l1.filas.get("ES531_071 · 1997-01-01")[0]).toEqual([null]);
    expect(l1.rotulos.get("ES53 · 2026-09-30")).toBe("Illes Balears");
    const r = await uno("ibestat-iph", muestra("1791991", "1210000", "", false), muestra("1795000", "1210500", "5100", true));
    expect(r.recuentos).toEqual({ corregida: 2, rellenada: 1, nueva: 1 });
    expect(r.cambios.find((c) => c.clave === "ES53 · 2026-09-30")).toMatchObject({ tipo: "corregida", antes: 1791991, ahora: 1795000, avisada: true });
    expect(r.cambios.find((c) => c.clave === "ES53 · 2024-01-01")).toMatchObject({ tipo: "corregida", antes: 1210000, ahora: 1210500, avisada: null });
    expect(r.cambios.find((c) => c.tipo === "rellenada")).toMatchObject({ clave: "ES531_071 · 1997-01-01", ahora: 5100 });
    expect(r.cambios.find((c) => c.tipo === "nueva")).toMatchObject({ clave: "ES53 · 2026-10-01", periodo: "2026-10-01", ahora: 1750000 });
  });
  it("GVA viviendas turísticas: compara recuentos por municipio, ignora orden distinto y rechaza ficheros rotos", async () => {
    const cab = "cod_provincia;provincia;cod_municipio;municipio;viviendas;plazas;sin_plazas";
    const m1 = [
      cab,
      "03;ALICANTE/ALACANT;133;TORREVIEJA;10;42;0",
      "12;CASTELLÓN/CASTELLÓ;089;PENÍSCOLA/PEÑÍSCOLA;5;22;1",
      "46;VALENCIA/VALÈNCIA;250;VALÈNCIA;8;30;0",
    ].join("\n");
    const m1Desordenado = [
      cab,
      "46;VALENCIA/VALÈNCIA;250;VALÈNCIA;8;30;0",
      "03;ALICANTE/ALACANT;133;TORREVIEJA;10;42;0",
      "12;CASTELLÓN/CASTELLÓ;089;PENÍSCOLA/PEÑÍSCOLA;5;22;1",
    ].join("\n");
    const m2 = [
      cab,
      "03;ALICANTE/ALACANT;133;TORREVIEJA;12;50;0",
      "46;VALENCIA/VALÈNCIA;250;VALÈNCIA;8;30;0",
      "46;VALENCIA/VALÈNCIA;131;GANDIA;3;14;0",
    ].join("\n");

    const igual = await uno("gva-viviendas-turisticas", m1, m1Desordenado);
    expect(igual.recuentos).toEqual({});
    expect(igual.cambios).toEqual([]);

    const r = await uno("gva-viviendas-turisticas", m1, m2);
    expect(r.recuentos).toEqual({ actualizada: 2, nueva: 1, baja: 1 });
    expect(r.cambios.find((c) => c.clave === "03133" && c.columna === "viviendas")).toMatchObject({ tipo: "actualizada", antes: 10, ahora: 12 });
    expect(r.cambios.find((c) => c.clave === "03133" && c.columna === "plazas")).toMatchObject({ tipo: "actualizada", antes: 42, ahora: 50 });
    expect(r.cambios.find((c) => c.tipo === "nueva")).toMatchObject({ clave: "46131", ahora: { viviendas: 3, plazas: 14 } });
    expect(r.cambios.find((c) => c.tipo === "baja")).toMatchObject({ clave: "12089", antes: { viviendas: 5, plazas: 22 } });

    expect(() => lee("gva-viviendas-turisticas", "")).toThrow();
    expect(() => lee("gva-viviendas-turisticas", `${cab}\n03;ALICANTE/ALACANT;133;TORREVIEJA\n`)).toThrow();
    expect(() => lee("gva-viviendas-turisticas", "col1;col2\n1;2\n")).toThrow();
  });
  it("Andalucía viviendas turísticas (OpenRTA): compara recuentos por municipio, ignora orden distinto y rechaza ficheros rotos", async () => {
    const cab = "cod_provincia;provincia;cod_municipio;municipio;viviendas;plazas;sin_plazas";
    const m1 = [
      cab,
      "5;CÁDIZ;1791;CONIL DE LA FRONTERA;5;25;0",
      "10;MÁLAGA;4721;MARBELLA;10;55;0",
      "11;SEVILLA;6372;SEVILLA;8;38;1",
    ].join("\n");
    const m1Desordenado = [
      cab,
      "11;SEVILLA;6372;SEVILLA;8;38;1",
      "5;CÁDIZ;1791;CONIL DE LA FRONTERA;5;25;0",
      "10;MÁLAGA;4721;MARBELLA;10;55;0",
    ].join("\n");
    const m2 = [
      cab,
      "10;MÁLAGA;4721;MARBELLA;12;66;0",
      "11;SEVILLA;6372;SEVILLA;8;38;1",
      "7;GRANADA;2877;GRANADA;4;18;0",
    ].join("\n");

    const igual = await uno("andalucia-viviendas-turisticas", m1, m1Desordenado);
    expect(igual.recuentos).toEqual({});
    expect(igual.cambios).toEqual([]);

    const r = await uno("andalucia-viviendas-turisticas", m1, m2);
    expect(r.recuentos).toEqual({ actualizada: 2, nueva: 1, baja: 1 });
    expect(r.cambios.find((c) => c.clave === "10-4721" && c.columna === "viviendas")).toMatchObject({ tipo: "actualizada", antes: 10, ahora: 12 });
    expect(r.cambios.find((c) => c.clave === "10-4721" && c.columna === "plazas")).toMatchObject({ tipo: "actualizada", antes: 55, ahora: 66 });
    expect(r.cambios.find((c) => c.tipo === "nueva")).toMatchObject({ clave: "7-2877", ahora: { viviendas: 4, plazas: 18 } });
    expect(r.cambios.find((c) => c.tipo === "baja")).toMatchObject({ clave: "5-1791", antes: { viviendas: 5, plazas: 25 } });

    expect(() => lee("andalucia-viviendas-turisticas", "")).toThrow();
    expect(() => lee("andalucia-viviendas-turisticas", `${cab}\n10;MÁLAGA;4721;MARBELLA\n`)).toThrow();
    expect(() => lee("andalucia-viviendas-turisticas", "col1;col2\n1;2\n")).toThrow();
  });
  it("Navarra tráfico (IDENA): usa IDESTACION y año como clave estable y detecta correcciones y años nuevos", async () => {
    const campos = [
      { nombre: "IDESTACION", tipo: "N", longitud: 6 },
      { nombre: "ESTACION", tipo: "C", longitud: 10 },
      { nombre: "CARRETERA", tipo: "C", longitud: 10 },
      { nombre: "DENOMINACI", tipo: "C", longitud: 30 },
      { nombre: "IMDTOTAL", tipo: "N", longitud: 8 },
      { nombre: "IMDPESADOS", tipo: "N", longitud: 8 },
      { nombre: "IMDLIGEROS", tipo: "N", longitud: 8 },
      { nombre: "FECHADATE", tipo: "D", longitud: 8 },
    ];
    const creaDbf = (filas) => {
      const tamCab = 32 + campos.length * 32 + 1, tamReg = 1 + campos.reduce((s, c) => s + c.longitud, 0);
      const out = new Uint8Array(tamCab + filas.length * tamReg + 1), dv = new DataView(out.buffer);
      out[0] = 0x03; out[1] = 126; out[2] = 6; out[3] = 26;
      dv.setUint32(4, filas.length, true); dv.setUint16(8, tamCab, true); dv.setUint16(10, tamReg, true); out[29] = 0x03;
      campos.forEach((c, i) => { const p = 32 + i * 32; for (let j = 0; j < c.nombre.length; j++) out[p + j] = c.nombre.charCodeAt(j); out[p + 11] = c.tipo.charCodeAt(0); out[p + 16] = c.longitud; });
      out[tamCab - 1] = 0x0d;
      filas.forEach((f, idx) => {
        let p = tamCab + idx * tamReg; out[p++] = 0x20;
        for (const c of campos) {
          const t = c.tipo === "N" ? String(f[c.nombre] ?? "").padStart(c.longitud, " ") : String(f[c.nombre] ?? "").padEnd(c.longitud, " ");
          for (let j = 0; j < c.longitud; j++) out[p + j] = t.charCodeAt(j) & 0xff;
          p += c.longitud;
        }
      });
      out[out.length - 1] = 0x1a;
      return out;
    };
    const zip = (imd25, con26 = false) => zipSync({
      "INFRAE_Sym_AforoTrafico_DT.dbf": creaDbf([
        { IDESTACION: 83, ESTACION: "ETD-083", CARRETERA: "AP-15", DENOMINACI: "Noain N - Pamp. S", IMDTOTAL: imd25, IMDPESADOS: 7617, IMDLIGEROS: imd25 - 7617, FECHADATE: "20250601" },
        ...(con26 ? [{ IDESTACION: 83, ESTACION: "ETD-083", CARRETERA: "AP-15", DENOMINACI: "Noain N - Pamp. S", IMDTOTAL: 66100, IMDPESADOS: 7700, IMDLIGEROS: 58400, FECHADATE: "20260601" }] : []),
      ]),
    });
    const l1 = await lee("navarra-trafico", zip(65429, false));
    expect(l1.filas.get("83 · 2025")).toEqual([[65429, 7617, 57812], "2025", null, false]);
    expect(l1.rotulos.get("83 · 2025")).toBe("AP-15 · Noain N - Pamp. S (ETD-083)");
    const r = await uno("navarra-trafico", zip(65429, false), zip(65500, true));
    expect(r.recuentos).toEqual({ corregida: 2, nueva: 1 });
    expect(r.cambios.find((c) => c.columna === "IMD total (veh./día)")).toMatchObject({ tipo: "corregida", clave: "83 · 2025", antes: 65429, ahora: 65500 });
    expect(r.cambios.find((c) => c.tipo === "nueva")).toMatchObject({ clave: "83 · 2026", periodo: "2026" });
  });
  it("empleo público (RCP): deja huecos sin convertirlos en cero y detecta correcciones y ediciones nuevas", async () => {
    const cel = (ref, v) => (v == null ? `<c r="${ref}"/>` : typeof v === "string" ? `<c r="${ref}" t="str"><v>${v}</v></c>` : `<c r="${ref}"><v>${v}</v></c>`);
    const fila = (n, celdas) => `<row r="${n}">${celdas.map(([c, v]) => cel(`${c}${n}`, v)).join("")}</row>`;
    const libroAapp = (univ26, con27 = false) => {
      const cols = [["D", 2022], ["E", 2023], ["F", 2024], ["G", 2025], ["H", 2026], ...(con27 ? [["I", 2027]] : [])];
      const serie = (fn) => cols.map(([c, a]) => [c, fn(a)]);
      const datos = [
        fila(4, cols.map(([c, a]) => [c, `Enero ${a}${a === 2022 ? " (7)" : ""}`])),
        fila(5, [["B", "Sector Público del Estado"], ...serie(() => 500)]),
        fila(6, [["B", "Administración del Estado (2)"], ...serie(() => 250)]),
        fila(7, [["C", "Ministerios"], ...serie((a) => (a >= 2023 ? 100 : null))]),
        fila(14, [["B", "Fuerzas Armadas"], ...serie(() => 120)]),
        fila(15, [["B", "Fuerzas y Cuerpos de Seguridad del Estado"], ...serie(() => 130)]),
        fila(17, [["B", "Sector Público de las Comunidades Autónomas (09) (11)"], ...serie((a) => (a === 2026 ? 1800 + univ26 : 1900))]),
        fila(18, [["B", "Administración General"], ...serie(() => 200)]),
        fila(23, [["B", "Universidades (4) (6) (10)"], ...serie((a) => (a === 2026 ? univ26 : 100))]),
        fila(24, [["B", "Sector Público de la Administración Local (3)"], ...serie(() => 600)]),
        fila(27, [["B", "TOTAL . . ."], ...serie((a) => (a === 2026 ? 2900 + univ26 : 3000))]),
      ].join("");
      return zipSync({
        "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="Hoja2" sheetId="1" r:id="r1"/></sheets></workbook>'),
        "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>'),
        "xl/sharedStrings.xml": strToU8(""),
        "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${datos}</sheetData></worksheet>`),
      });
    };
    const l1 = await lee("rcp-empleo-publico", libroAapp(100, false));
    expect(l1.filas.get("2022-01")[0][l1.columnas.indexOf("Estado · Ministerios")]).toBeNull();
    const r = await uno("rcp-empleo-publico", libroAapp(100, false), libroAapp(115, true));
    expect(r.recuentos).toEqual({ corregida: 3, nueva: 1 });
    expect(r.cambios.find((c) => c.columna === "CCAA · Universidades")).toEqual({ tipo: "corregida", clave: "2026-01", columna: "CCAA · Universidades", periodo: "2026-01", antes: 100, ahora: 115, avisada: null });
    expect(r.cambios.find((c) => c.tipo === "nueva")?.clave).toBe("2027-01");
  });
  it("empleo público por CCAA (RCP): conserva huecos en policía y justicia y detecta revisiones territoriales", async () => {
    const cel = (ref, v) => (v == null ? `<c r="${ref}"/>` : typeof v === "string" ? `<c r="${ref}" t="str"><v>${v}</v></c>` : `<c r="${ref}"><v>${v}</v></c>`);
    const fila = (n, celdas) => `<row r="${n}">${celdas.map(([c, v]) => cel(`${c}${n}`, v)).join("")}</row>`;
    const ccaaLista = Array.from({ length: 17 }, (_, i) => `CCAA ${i + 1}`);
    const libroCcaa = (sanidadC1) => {
      const cols = [["C", 2022], ["D", 2023], ["E", 2024], ["F", 2025], ["G", 2026]];
      const rows = [fila(6, [["A", "Comunidad Autónoma"], ["B", "Área"], ...cols.map(([c, a]) => [c, `Enero ${a}${a === 2026 ? "*" : ""}`])])];
      let n = 7;
      for (const [i, nombre] of ccaaLista.entries()) {
        const s26 = i === 0 ? sanidadC1 : 500;
        rows.push(fila(n++, [["A", nombre], ["B", "ADMINISTRACION GENERAL"], ...cols.map(([c]) => [c, 100])]));
        rows.push(fila(n++, [["B", "INSTITUCIONES SANITARIAS S.N.S"], ...cols.map(([c, a]) => [c, a === 2026 ? s26 : 500])]));
        if (i === 0) rows.push(fila(n++, [["B", "CUERPOS DE POLICIA AUTONOMICOS"], ...cols.map(([c]) => [c, 50])]));
        rows.push(fila(n++, [["B", "Total"], ...cols.map(([c, a]) => [c, (a === 2026 ? s26 : 500) + 100 + (i === 0 ? 50 : 0)])]));
      }
      return zipSync({
        "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="CCAA-Evolutivo" sheetId="1" r:id="r1"/></sheets></workbook>'),
        "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>'),
        "xl/sharedStrings.xml": strToU8(""),
        "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${rows.join("")}</sheetData></worksheet>`),
      });
    };
    const l = await lee("rcp-empleo-ccaa", libroCcaa(500));
    expect(l.filas.get("CCAA 2 · 2026-01")[0][l.columnas.indexOf("Policía autonómica")]).toBeNull();
    const r = await uno("rcp-empleo-ccaa", libroCcaa(500), libroCcaa(525));
    expect(r.recuentos).toEqual({ corregida: 2 });
    expect(r.cambios.find((c) => c.columna === "Sanidad (SNS)")).toEqual({ tipo: "corregida", clave: "CCAA 1 · 2026-01", columna: "Sanidad (SNS)", periodo: "2026-01", antes: 500, ahora: 525, avisada: null });
  });
  it("afiliados: tabla PC-Axis", async () => {
    const d = (n) => Buffer.from(`CHARSET="ANSI";\nSTUB="Provincia";\nHEADING="Mes";\nVALUES("Provincia")="Álava","Albacete";\nVALUES("Mes")="202610","202611";\nDATA=\n10 11\n20 ${n};\n`, "latin1");
    expect((await uno("ss-afiliados", d(21), d(22.5))).cambios).toEqual([{ tipo: "corregida", clave: "Albacete · 202611", periodo: "202611", antes: 21, ahora: 22.5, avisada: null }]);
    await expect(async () => lee("ss-afiliados", Buffer.from('STUB="A";\nVALUES("A")="x","y";\nDATA=\n1;\n'))).rejects.toThrow(/tantos datos/);
  });
  it("Seguridad Social: pensiones provinciales, serie mensual y pensionistas", async () => {
    const celda = (ref, v) => (v === null || v === undefined ? "" : typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="str"><v>${v}</v></c>`);
    const fila = (n, vals) => `<row r="${n}">${vals.map((v, i) => celda(`${"ABCDEFGHIJ"[i]}${n}`, v)).join("")}</row>`;
    const libro = (hojas) => {
      const entradas = Object.entries(hojas);
      return zipSync({
        "xl/workbook.xml": strToU8(`<workbook><sheets>${entradas.map(([name], i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join("")}</sheets></workbook>`),
        "xl/_rels/workbook.xml.rels": strToU8(`<Relationships>${entradas.map((_, i) => `<Relationship Id="r${i + 1}" Target="worksheets/s${i + 1}.xml"/>`).join("")}</Relationships>`),
        "xl/sharedStrings.xml": strToU8(""),
        ...Object.fromEntries(entradas.map(([, filas], i) => [`xl/worksheets/s${i + 1}.xml`, strToU8(`<worksheet><sheetData>${filas.map((f, j) => fila(j + 1, f)).join("")}</sheetData></worksheet>`)])),
      });
    };
    const lugares = Array.from({ length: 52 }, (_, i) => (i ? `Prov ${i}` : "TOTAL"));
    const provLibro = (mes, mediaTotal) => {
      const hoja = (m) => [["NÚMERO"], [], [mes], [], ["COMUNIDADES"], ["", "Número"], ...lugares.map((l, i) => [l, 100 + i, m, 1000, 200 + i, 1500, 2000, 300 + i, 900, 3000])];
      return libro({ "Página 1": hoja(1200), "Página 2": hoja(mediaTotal) });
    };
    const revProv = await uno("ss-pensiones-provincias", provLibro("1 DE DICIEMBRE DE 2026", 1379.33), provLibro("1 DE DICIEMBRE DE 2026", 1380.1));
    expect(revProv.recuentos).toEqual({ corregida: 52 });
    expect(revProv.cambios.find((c) => c.clave === "España · Orfandad")).toMatchObject({ columna: "pensión media (€/mes)", periodo: "2026-12", antes: 1379.33, ahora: 1380.1 });
    expect((await uno("ss-pensiones-provincias", provLibro("1 DE DICIEMBRE DE 2026", 1379.33), provLibro("1 DE ENERO DE 2027", 1390))).recuentos).toEqual({ actualizada: 52 });

    const mesesCortos = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
    const mensualLibro = (anos, valorNov) => {
      const filas = (esNum) => [
        ["TÍTULO"], [], [], ["PERIODO"],
        ...anos.flatMap((a) => mesesCortos.map((m, i) => [i ? "" : a, m, 10, 20, 30, 40, 50, a === 2026 && m === "Nov" && esNum ? valorNov : 100])),
        ["", "", "% de variación anual"],
        [2026, "Nov", 1, 2, 3, 4, 5, 999],
      ];
      return libro({ "Nº Pens. Clases": filas(true), "P. Media €": filas(false), "Importe €": filas(false) });
    };
    expect((await uno("ss-pensiones-mensual", mensualLibro([2025, 2026], 100), mensualLibro([2025, 2026], 105))).cambios).toEqual([
      { tipo: "corregida", clave: "Total · 2026-11", columna: "pensiones", periodo: "2026-11", antes: 100, ahora: 105, avisada: null },
    ]);
    // Al cambiar de año, los meses que salen por delante cuentan como «fuera» y los nuevos como «nueva».
    expect((await uno("ss-pensiones-mensual", mensualLibro([2025, 2026], 100), mensualLibro([2026, 2027], 100))).recuentos).toEqual({ nueva: 72, fuera: 72 });

    const ptasLibro = (mes, importe) => libro({
      "Principales datos": [[`PENSIONISTAS EN ALTA A ${mes}`], [], ["COMUNIDAD"], ["", "Número"], ...lugares.map((l, i) => [l, 1000 + i, i ? 1500 : importe, 1.11, 72.2])],
    });
    expect((await uno("ss-pensionistas", ptasLibro("1 DE NOVIEMBRE DE 2026", 1525.26), ptasLibro("1 DE NOVIEMBRE DE 2026", 1526))).cambios).toEqual([
      { tipo: "corregida", clave: "España", columna: "importe medio (€/mes)", periodo: "2026-11", antes: 1525.26, ahora: 1526, avisada: null },
    ]);
    expect((await uno("ss-pensionistas", ptasLibro("1 DE NOVIEMBRE DE 2026", 1525.26), ptasLibro("1 DE DICIEMBRE DE 2026", 1530))).recuentos).toEqual({ actualizada: 1 });
  });
  it("IMV: distingue prestaciones en vigor de altas acumuladas y detecta correcciones", async () => {
    const celda = (ref, v) => (typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="str"><v>${v}</v></c>`);
    const fila = (n, vals) => `<row r="${n}">${Object.entries(vals).map(([col, v]) => celda(`${col}${n}`, v)).join("")}</row>`;
    const filasBase = (extra) => [
      fila(14, { A: "Total", ...extra(879214) }),
      ...Array.from({ length: 19 }, (_, i) => fila(15 + i, { A: `CA${i + 1}`, B: "Total", ...extra(1000 + i) })),
      ...Array.from({ length: 52 }, (_, i) => fila(35 + i, { B: `Prov${i + 1}`, ...extra(100 + i) })),
    ].join("");
    const dosier = (cuantia, acumBenef) => zipSync({
      "xl/workbook.xml": strToU8('<sheets><sheet name="IMV. 1.1. Principales datos" r:id="r1"/><sheet name="IMV. 3.1. Altas prest sexo" r:id="r2"/><sheet name="IMV. 3.3. Altas beneficiarios" r:id="r3"/></sheets>'),
      "xl/_rels/workbook.xml.rels": strToU8('<Relationship Id="r1" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Target="worksheets/sheet2.xml"/><Relationship Id="r3" Target="worksheets/sheet3.xml"/>'),
      "xl/sharedStrings.xml": strToU8(""),
      "xl/worksheets/sheet1.xml": strToU8(fila(11, { A: "1.1. IMV. Principales datos. Nómina de noviembre de 2026." }) + filasBase((n) => ({ C: n, D: n * 3, F: n * 500, G: cuantia, H: 168.28 }))),
      "xl/worksheets/sheet2.xml": strToU8(filasBase((n) => ({ C: n + 500 }))),
      "xl/worksheets/sheet3.xml": strToU8(filasBase((n) => ({ C: n === 879214 ? acumBenef : n * 4, D: n * 2, E: n * 2 }))),
    });
    const r = await uno("ss-imv", dosier(518.93, 4005269), dosier(520.1, 4006000));
    expect(r.recuentos).toEqual({ corregida: 73 });
    expect(r.cambios).toEqual(expect.arrayContaining([
      expect.objectContaining({ clave: "en vigor · España · 2026-11", columna: "cuantía por hogar (€)", periodo: "2026-11", antes: 518.93, ahora: 520.1 }),
      expect.objectContaining({ clave: "acumulado · España · 2026-11", columna: "beneficiarios acumulados", periodo: "2026-11", antes: 4005269, ahora: 4006000 }),
    ]));
  });
  it("SIIU: cursos académicos en PC-Axis, huecos como «..» y aviso de avance provisional", async () => {
    const d = (v25, v24, h25, nota = `NOTE="1) ~'Periodo,2025-2026'~Datos provisionales";\n`) => Buffer.from(
      `CHARSET="ANSI";\n${nota}STUB="Universidad";\nHEADING="Periodo";\nVALUES("Universidad")="Complutense de Madrid","Hespérides";\nVALUES("Periodo")="2025-2026","2024-2025";\nDATA=\n${v25} ${v24}\n${h25} "..";\n`,
      "latin1",
    );
    const r = await uno("siiu-matriculados", d("64099.0", "63553.0", '".."'), d("64200.0", "63500.0", "120.0", 'NOTE="Definitivo";\n'));
    expect(r.recuentos).toEqual({ corregida: 2, rellenada: 1 });
    expect(r.cambios).toEqual([
      { tipo: "corregida", clave: "Complutense de Madrid · 2025-2026", periodo: "2025-2026", antes: 64099, ahora: 64200, avisada: true },
      { tipo: "corregida", clave: "Complutense de Madrid · 2024-2025", periodo: "2024-2025", antes: 63553, ahora: 63500, avisada: null },
      { tipo: "rellenada", clave: "Hespérides · 2025-2026", periodo: "2025-2026", antes: null, ahora: 120 },
    ]);
  });
  it("cuentas públicas: compara acumulados mensuales, detecta correcciones y meses nuevos (datos inventados)", async () => {
    const meses = (extra = false) => {
      const lista = [];
      for (let i = 0; i < 24 + (extra ? 1 : 0); i++) {
        const ano = 2025 + Math.floor(i / 12), mes = (i % 12) + 1;
        const ingresos = mes * 1000 + (ano - 2025) * 200;
        const gastos = mes * 1200 + (ano - 2025) * 200;
        lista.push({ periodo: `${ano}-${String(mes).padStart(2, "0")}`, ingresos, gastos, saldo: ingresos - gastos });
      }
      if (extra) lista[23] = { ...lista[23], ingresos: lista[23].ingresos + 100, saldo: lista[23].saldo + 100 };
      return lista;
    };
    const extracto = (extra) => JSON.stringify({
      fuente: "hacienda-cuentas-publicas", materia: "Datos mensuales. Capacidad/Necesidad de Financiación",
      materiaCodigo: "CNFRE2024", sector: "S.1311", sectorNombre: "Administración Central",
      unidad: "millones de euros", acumuladoDesdeEnero: true, meses: meses(extra),
    });
    const leido = await lee("hacienda-cuentas-publicas", extracto(false));
    expect(leido.filas.get("2025-01")).toEqual([[1000, 1200, -200], "2025-01", null, false]);
    expect(leido.columnas).toEqual(["ingresos acumulados (mill. €)", "gastos acumulados (mill. €)", "saldo acumulado (mill. €)"]);
    const r = await uno("hacienda-cuentas-publicas", extracto(false), extracto(true));
    expect(r.recuentos).toEqual({ corregida: 2, nueva: 1 });
    expect(r.cambios.find((c) => c.tipo === "corregida" && c.columna === "ingresos acumulados (mill. €)")).toMatchObject({
      clave: "2026-12", periodo: "2026-12", antes: 12200, ahora: 12300, avisada: null,
    });
    expect(r.cambios.find((c) => c.tipo === "nueva")).toMatchObject({ clave: "2027-01", periodo: "2027-01", ahora: { "ingresos acumulados (mill. €)": 1400, "gastos acumulados (mill. €)": 1600, "saldo acumulado (mill. €)": -200 } });
  });
  it("una clave repetida es un fallo, no se pisa en silencio", async () => {
    const f = "\uFEFFa;Provincias;Periodo;Total\r\n;x;2026T1;1\r\n;x;2026T1;2\r\n";
    await expect(async () => lee("ine-paro-provincias", f)).rejects.toThrow(/clave repetida/);
  });
  it("FGC (Generalitat): viajeros mensuales por línea y estación, detecta correcciones y meses nuevos", async () => {
    const cab = "l_nia_fgc,any,mes,estaci,municipi_de_l_estaci,codi_municipi_idescat,comarca,codi_comarca_idescat,mbit_funcional,viatgers";
    const antes = [
      cab,
      '"Barcelona-Vallès","2025","Novembre","Pl. Catalunya","Barcelona","080193","Barcelonès","13","Metropolità","1097012"',
      '"Llobregat-Anoia","2025","Novembre","Abrera","Abrera","080018","Baix Llobregat","11","Metropolità","14000"',
    ].join("\n");
    const despues = [
      cab,
      '"Barcelona-Vallès","2025","Novembre","Pl. Catalunya","Barcelona","080193","Barcelonès","13","Metropolità","1098500"',
      '"Llobregat-Anoia","2025","Novembre","Abrera","Abrera","080018","Baix Llobregat","11","Metropolità","14000"',
      '"Barcelona-Vallès","2025","Desembre","Pl. Catalunya","Barcelona","080193","Barcelonès","13","Metropolità","1015434"',
    ].join("\n");
    const r = await uno("cat-fgc", antes, despues);
    expect(r.recuentos).toEqual({ corregida: 1, nueva: 1 });
    expect(r.cambios).toEqual([
      { tipo: "corregida", clave: "Barcelona-Vallès · Pl. Catalunya · 2025-11", periodo: "2025-11", antes: 1097012, ahora: 1098500, avisada: null },
      { tipo: "nueva", clave: "Barcelona-Vallès · Pl. Catalunya · 2025-12", periodo: "2025-12", ahora: 1015434 },
    ]);
  });
  it("ICAA cine español: sumar semanas es completada (no corrección) y el cambio de año en enero no da aviso", async () => {
    // Genera un PDF mínimo con texto posicionado como el acumulado del ICAA.
    const pdfDe = (items) => {
      const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
      const ops = items.map(([x, y, s]) => `BT /F1 9 Tf 1 0 0 1 ${x} ${800 - y} Tm (${esc(s)}) Tj ET`).join("\n");
      const objs = [
        "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
        "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
        "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj",
        "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> endobj",
        `5 0 obj << /Length ${Buffer.byteLength(ops, "latin1")} >> stream\n${ops}\nendstream endobj`,
      ];
      let out = "%PDF-1.4\n";
      const offs = [0];
      for (const o of objs) { offs.push(Buffer.byteLength(out, "latin1")); out += `${o}\n`; }
      const xref = Buffer.byteLength(out, "latin1");
      out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.slice(1).map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("");
      out += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
      return Buffer.from(out, "latin1");
    };
    const cab = (ano) => [
      [36, 82, "RANK"], [160, 82, "TITULO"], [315, 82, "DISTRIBUIDORA"], [400, 82, "ESTRENO"],
      [442, 78, "RECAUDACION"], [459, 86, String(ano)], [501, 78, "ESPECTADORES"], [521, 86, String(ano)],
    ];
    const fila = (y, rank, titulo, dist, fecha, rec, esp) => [
      [40, y, String(rank)], [58, y, titulo], [315, y, dist], [400, y, fecha], [455, y, `${rec} \x80`], [530, y, esp],
    ];
    const sem1 = pdfDe([
      ...cab(2026),
      ...fila(100, 1, "Bola negra, La", "Elastica", "25/09/2026", "40.000.000", "5.900.000"),
      ...fila(112, 2, "Torrente, presidente", "Sony", "13/03/2026", "28.000.000", "3.750.000"),
      [451, 130, "68.000.000 \x80"], [526, 130, "9.650.000"],
      [58, 145, "(*) Cine Espanol Acumulado 2026"], [58, 157, "Fuente: Rentrak"],
    ]);
    const sem2 = pdfDe([
      ...cab(2026),
      ...fila(100, 1, "Bola negra, La", "Elastica", "25/09/2026", "42.104.518", "6.198.652"),
      ...fila(112, 2, "Torrente, presidente", "Sony", "13/03/2026", "28.136.127", "3.788.211"),
      ...fila(124, 3, "Tadeo Jones y la lampara", "Paramount", "26/08/2026", "8.195.400", "1.239.140"),
      [451, 142, "78.436.045 \x80"], [526, 142, "11.226.003"],
      [58, 157, "(*) Cine Espanol Acumulado 2026"], [58, 169, "Fuente: Rentrak"],
    ]);
    const enero2027 = pdfDe([
      ...cab(2027),
      ...fila(100, 1, "Estreno nuevo", "Sony", "01/01/2027", "1.200.000", "180.000"),
      [451, 120, "1.200.000 \x80"], [526, 120, "180.000"],
      [58, 135, "(*) Cine Espanol Acumulado 2027"], [58, 147, "Fuente: Rentrak"],
    ]);
    const rSem = await uno("icaa-taquilla", sem1, sem2);
    expect(rSem.aviso).toBeNull();
    expect(rSem.recuentos).toEqual({ completada: 6, nueva: 1 });
    const rAno = await uno("icaa-taquilla", sem2, enero2027);
    expect(rAno.aviso).toBeNull();
    expect(rAno.recuentos).toEqual({ nueva: 2, fuera: 4 });
  });
  it("MPTMD traspasos: subir el año en curso es completada y cambiar un año cerrado es corrección", async () => {
    const pdfDe = (items) => {
      const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
      const ops = items.map(([x, y, s]) => `BT /F1 5 Tf 1 0 0 1 ${x} ${842 - y} Tm (${esc(s)}) Tj ET`).join("\n");
      const objs = [
        "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
        "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
        "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj",
        "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> endobj",
        `5 0 obj << /Length ${Buffer.byteLength(ops, "latin1")} >> stream\n${ops}\nendstream endobj`,
      ];
      let out = "%PDF-1.4\n";
      const offs = [0];
      for (const o of objs) { offs.push(Buffer.byteLength(out, "latin1")); out += `${o}\n`; }
      const xref = Buffer.byteLength(out, "latin1");
      out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.slice(1).map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("");
      out += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
      return Buffer.from(out, "latin1");
    };
    const ccaa = ["ANDALUCIA", "CANARIAS", "CATALUNA", "GALICIA", "NAVARRA", "PAIS VASCO", "C. VALENCIANA", "ARAGON", "ASTURIAS", "BALEARES", "CANTABRIA", "CASTILLA-LA MANCHA", "CASTILLA Y LEON", "EXTREMADURA", "MADRID", "MURCIA", "LA RIOJA"];
    const ciudades = ["CIUDAD DE CEUTA *", "CIUDAD DE MELILLA *"];
    const hazPdf = (cat2025, cat2026) => {
      const items = [];
      const anos = Array.from({ length: 49 }, (_, i) => 1978 + i);
      const yDe = new Map();
      anos.forEach((a, i) => { const y = 725.5 - i * 13.68; yDe.set(a, y); items.push([122, y, String(a)]); });
      const totalY = yDe.get(2026) - 17.7;
      items.push([124.3, totalY, "TOTAL"]);
      let x = 139.1;
      for (const n of ccaa) {
        items.push([x, 814.2, n]);
        if (n === "CATALUNA") {
          items.push([x, yDe.get(2025), String(cat2025)], [x, yDe.get(2026), String(cat2026)], [x, totalY, String(cat2025 + cat2026)]);
        } else {
          items.push([x, totalY, "0"]);
        }
        x += 11.4;
      }
      x += 1.3;
      items.push([x, 794.4, "TOTAL"], [x, 773.8, "CC.AA."], [x, yDe.get(2025), String(cat2025)], [x, yDe.get(2026), String(cat2026)], [x, totalY, String(cat2025 + cat2026)]);
      x += 12.6;
      for (const n of ciudades) { items.push([x, 814.2, n], [x, totalY, "0"]); x += 11.4; }
      x += 1.3;
      items.push([x, 798.6, "TOTAL"], [x, 778, "CIUDADES"], [x, totalY, "0"]);
      x += 14.1;
      items.push([x, 790.2, "T O T A L"], [x, yDe.get(2025), String(cat2025)], [x, yDe.get(2026), String(cat2026)], [x, totalY, String(cat2025 + cat2026)]);
      items.push([480, 98.1, "(Ultima actualizacion:"], [540, 76.3, "02/12/2026)"]);
      return pdfDe(items);
    };
    const r = await uno("mpt-traspasos", hazPdf(3, 2), hazPdf(4, 3));
    expect(r.aviso).toBeNull();
    // Cataluña 2025 + Total CC.AA. 2025 + Total 2025 = 3 correcciones; 2026 (sin cerrar) = 3 completadas.
    expect(r.recuentos).toEqual({ corregida: 3, completada: 3 });
    expect(r.cambios.find((c) => c.clave === "Cataluña · 2025")).toMatchObject({ tipo: "corregida", antes: 3, ahora: 4 });
    expect(r.cambios.find((c) => c.clave === "Cataluña · 2026")).toMatchObject({ tipo: "completada", antes: 2, ahora: 3 });
  });
  it("aguas de baño: detecta cambios de calificación y bajas en el extracto reducido (datos inventados)", async () => {
    const base = {
      temporada: 2025,
      fechaInforme: "2026-07-31",
      zonasPorProvincia: [{ ccaa: "Andalucía", provCodigo: "04", maritimas: 2, continentales: 1 }],
      evolucionCenso: [{ ano: 2025, zonasMaritimas: 2, zonasContinentales: 1, zonasTotal: 3, puntosMaritimos: 2, puntosContinentales: 1, puntosTotal: 3 }],
      evolucionClasificacion: [{ ano: 2025, total: [2, 0, 0, 0, 1], maritimas: [2, 0, 0, 0, 0], continentales: [0, 0, 0, 0, 1] }],
      puntos: [
        { codigo: "ES61100001M04001A1", ccaa: "Andalucía", provCodigo: "04", tipo: "M", municipio: "Prueba Uno", nombre: "PLAYA UNO PM1", calidad: "Excelente" },
        { codigo: "ES61100002M04002A1", ccaa: "Andalucía", provCodigo: "04", tipo: "M", municipio: "Prueba Dos", nombre: "PLAYA DOS PM1", calidad: "Excelente" },
        { codigo: "ES61100003C04003A1", ccaa: "Andalucía", provCodigo: "04", tipo: "C", municipio: "Prueba Tres", nombre: "RIO TRES PM1", calidad: "Sin Calificar" },
      ],
    };
    const despues = {
      ...base,
      evolucionCenso: [{ ano: 2025, zonasMaritimas: 1, zonasContinentales: 1, zonasTotal: 2, puntosMaritimos: 1, puntosContinentales: 1, puntosTotal: 2 }],
      evolucionClasificacion: [{ ano: 2025, total: [0, 1, 0, 0, 1], maritimas: [0, 1, 0, 0, 0], continentales: [0, 0, 0, 0, 1] }],
      puntos: [
        { ...base.puntos[0], calidad: "Buena" },
        base.puntos[2],
      ],
    };
    const r = await uno("sanidad-aguas-bano", JSON.stringify(base), JSON.stringify(despues));
    expect(r.aviso).toBeNull();
    expect(r.cambios.find((c) => c.clave === "ES61100001M04001A1")).toMatchObject({ tipo: "corregida", columna: "calificación", antes: "Excelente", ahora: "Buena" });
    expect(r.cambios.find((c) => c.clave === "ES61100002M04002A1")).toMatchObject({ tipo: "baja" });
  });
});

describe("una noche entera", () => {
  let datos;
  const hoja = (n) => `{"Data":[{"Anyo":2026,"FK_Periodo":10,"FK_TipoDato":1,"Valor":${n},"Secreto":false}]}`;
  const guarda = (noche, fuente, texto) => {
    const huella = sha256(Buffer.from(texto)), archivo = `contenido/${fuente}/${noche}_${huella.slice(0, 16)}.gz`;
    mkdirSync(dirname(join(datos, archivo)), { recursive: true });
    writeFileSync(join(datos, archivo), gzipSync(texto));
    return { tipo: "intento", noche, hora: `${noche}T03:10:00Z`, fuente, sha256: huella, archivo };
  };
  const registro = (noche, fuentes, lineas) => writeFileSync(join(datos, "registro", `${noche}.jsonl`), [{ tipo: "inicio", noche, fuentes }, ...lineas].map((l) => JSON.stringify(l)).join("\n") + "\n");
  beforeEach(() => { datos = mkdtempSync(join(tmpdir(), "comparar-")); mkdirSync(join(datos, "registro")); });
  afterEach(() => rmSync(datos, { recursive: true, force: true }));

  it("compara con la última respuesta buena y un fichero roto no para a los demás", async () => {
    const f = ["ine-ipc", "ine-pib", "ine-hipotecas", "ine-turistas", "ine-poblacion", "ine-tasa-paro"], fallo = (noche, fuente) => ({ tipo: "intento", noche, hora: "h", fuente, resultado: "fallo", error: "responde 404" });
    registro("2026-12-27", f, [guarda("2026-12-27", f[0], hoja(4.1)), guarda("2026-12-27", f[1], hoja(1)), guarda("2026-12-27", f[2], hoja(5)), fallo("2026-12-27", f[3]), guarda("2026-12-27", f[4], hoja(1))]);
    registro("2026-12-28", f, [fallo("2026-12-28", f[0])]);
    registro("2026-12-29", f, [guarda("2026-12-29", f[0], hoja(4)), guarda("2026-12-29", f[1], hoja(1)), guarda("2026-12-29", f[2], "{}"), guarda("2026-12-29", f[3], hoja(9)), guarda("2026-12-29", f[4], `${hoja(1)}\n`)]);
    const r = await compararNoche(datos, "2026-12-29");
    expect(Object.values(r.fuentes).map((x) => x.estado)).toEqual(["corregida", "igual", "sin leer", "primera", "sin importancia", "sin pedir"]);
    expect(r.fuentes["ine-ipc"]).toMatchObject({ con: "2026-12-27", recuentos: { corregida: 1 } });
    expect((await compararNoche(datos, "2026-12-28")).fuentes["ine-ipc"]).toMatchObject({ estado: "sin respuesta", error: "responde 404" });
    await expect(compararNoche(datos, "2027-01-15")).rejects.toThrow(/no hay nada grabado/);
  });
  it("si pasamos a otra tabla de Eurostat, la primera noche no se compara y las siguientes sí", async () => {
    const id = "eurostat-inflacion", pide = (l, tabla) => ({ ...l, direccion: `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${tabla}?format=JSON` });
    const json = (...v) => JSON.stringify({ id: ["geo", "time"], size: [1, 2], value: v, dimension: { geo: { category: { index: { ES: 0 } } }, time: { category: { index: { "2025-11": 0, "2025-12": 1 } } } } });
    registro("2026-12-28", [id], [pide(guarda("2026-12-28", id, json(3, 2)), "prc_hicp_manr")]);
    registro("2026-12-29", [id], [pide(guarda("2026-12-29", id, json(3.1, 2)), "prc_hicp_minr")]);
    registro("2026-12-30", [id], [pide(guarda("2026-12-30", id, json(3.1, 2.2)), "prc_hicp_minr")]);
    expect((await compararNoche(datos, "2026-12-29")).fuentes[id]).toEqual({ estado: "primera", hora: "2026-12-29T03:10:00Z", huella: expect.any(String) });
    expect((await compararNoche(datos, "2026-12-30")).fuentes[id]).toMatchObject({ estado: "corregida", con: "2026-12-29", recuentos: { corregida: 1 } });
  });
  it("el cambio de mes no es una corrección: enero empieza de cero y diciembre se sigue mirando", async () => {
    const aire = (...dias) => `nom_estacio,codi_eoi,contaminant,data,${Array.from({ length: 24 }, (_, i) => `h${String(i + 1).padStart(2, "0")}`).join()}\n${dias.map(([d, v]) => `Gràcia,1,NO2,${d}T00:00:00,${Array(24).fill(v).join()}\n`).join("")}`;
    const [dic, ene] = ["cat-aire", "cat-aire-2027-01"], aunNo = (noche) => ({ tipo: "intento", noche, hora: "h", fuente: ene, resultado: "aún no", error: "aún no trae ninguna fila" });
    registro("2026-12-31", [dic], [guarda("2026-12-31", dic, aire(["2026-12-29", 5], ["2026-12-30", 7]))]);
    registro("2027-01-01", [dic, ene], [guarda("2027-01-01", dic, aire(["2026-12-29", 5], ["2026-12-30", 7], ["2026-12-31", 9])), aunNo("2027-01-01")]);
    registro("2027-01-02", [dic, ene], [guarda("2027-01-02", dic, aire(["2026-12-29", 6], ["2026-12-30", 7], ["2026-12-31", 9])), guarda("2027-01-02", ene, aire(["2027-01-01", 20]))]);
    registro("2027-01-03", [dic, ene], [guarda("2027-01-03", dic, aire(["2026-12-29", 6], ["2026-12-30", 7], ["2026-12-31", 9])), guarda("2027-01-03", ene, aire(["2027-01-01", 20], ["2027-01-02", 21]))]);
    const de = async (noche) => { const { fuentes } = await compararNoche(datos, noche); return [dic, ene].map((id) => [fuentes[id].estado, fuentes[id].recuentos]); };
    expect(await de("2027-01-01")).toEqual([["con datos nuevos", { nueva: 1 }], ["aún no", undefined]]);
    expect(await de("2027-01-02")).toEqual([["corregida", { corregida: 24 }], ["primera", undefined]]);
    expect(await de("2027-01-03")).toEqual([["igual", undefined], ["con datos nuevos", { nueva: 1 }]]);
  });
  it("un fichero que no es el que se grabó no se da por bueno", async () => {
    registro("2026-12-27", ["ine-ipc"], [guarda("2026-12-27", "ine-ipc", hoja(1))]);
    const l = guarda("2026-12-28", "ine-ipc", hoja(2));
    writeFileSync(join(datos, l.archivo), gzipSync(hoja(3)));
    registro("2026-12-28", ["ine-ipc"], [l]);
    expect((await compararNoche(datos, "2026-12-28")).fuentes["ine-ipc"]).toMatchObject({ estado: "sin leer", error: expect.stringMatching(/huella/) });
  });
  it("--pendientes hace las noches que faltan y avisa si algo no se ha podido leer", () => {
    registro("2026-12-27", ["ine-ipc"], [guarda("2026-12-27", "ine-ipc", hoja(1))]);
    registro("2026-12-28", ["ine-ipc"], [guarda("2026-12-28", "ine-ipc", hoja(2))]);
    const salida = mkdtempSync(join(tmpdir(), "cambios-"));
    const lanza = () => spawnSync(process.execPath, ["comparar.mjs", "--pendientes", "--datos", datos, "--salida", salida], { cwd: import.meta.dirname, encoding: "utf8" });
    try {
      expect(lanza().status).toBe(0);
      expect(readdirSync(salida).sort()).toEqual(["2026-12-27.json", "2026-12-28.json"]);
      writeFileSync(join(salida, "2026-12-27.json"), "tal cual");
      registro("2026-12-29", ["ine-ipc"], [guarda("2026-12-29", "ine-ipc", "{}")]);
      const r = lanza();
      expect([r.status, r.stdout]).toEqual([1, expect.stringMatching(/2026-12-29: 1 sin leer/)]);
      expect(readFileSync(join(salida, "2026-12-27.json"), "utf8")).toBe("tal cual");
      expect(readdirSync(salida)).toContain("2026-12-29.json");
    } finally { rmSync(salida, { recursive: true, force: true }); }
  });
  it("la orden escribe solo en su carpeta y deja los datos como estaban", () => {
    registro("2026-12-27", ["ine-ipc"], [guarda("2026-12-27", "ine-ipc", hoja(1))]);
    registro("2026-12-28", ["ine-ipc"], [guarda("2026-12-28", "ine-ipc", hoja(2))]);
    const foto = () => readdirSync(datos, { recursive: true }).sort().join("\n"), antes = foto(), salida = mkdtempSync(join(tmpdir(), "cambios-"));
    try {
      const dicho = execFileSync(process.execPath, ["comparar.mjs", "--datos", datos, "--salida", salida], { cwd: import.meta.dirname, encoding: "utf8" });
      expect(dicho).toMatch(/2026-12-28: 1 corregida/);
      expect(JSON.parse(readFileSync(join(salida, "2026-12-28.json"), "utf8")).fuentes["ine-ipc"].cambios).toHaveLength(1);
      expect(foto()).toBe(antes);
    } finally { rmSync(salida, { recursive: true, force: true }); }
  });
  it("en avances de cosechas del MAPA distingue una edición nueva de una corrección en la misma edición", () => {
    const extracto = (edicion, trigoProd2026) => Buffer.from(JSON.stringify({
      version: 1,
      edicion,
      resumen: Array.from({ length: 20 }, (_, i) => ({
        clave: i === 0 ? "trigo. resumen general" : `cultivo ficticio ${i}`,
        nombre: i === 0 ? "trigo. resumen general" : `cultivo ficticio ${i}`,
        grupo: "CEREALES",
        campana: 2026,
        anos: [2024, 2025, 2026],
        estSup: ["P", "P", "A"],
        estProd: ["P", "P", "A"],
        asteriscos: [false, false, false],
        tipoSup: "cosechada",
        mesSup: 9,
        mesProd: 9,
        uSup: "miles de ha",
        uProd: "miles de t",
        sup: [100 + i, 110 + i, 95 + i],
        prod: [300 + i, 350 + i, i === 0 ? trigoProd2026 : 280 + i],
      })),
      territorios: [],
      comprobacion: { celdasComprobadas: 0, celdasCuadran: 0, ajustesMapa: [] },
    }));
    const l1 = LECTORES["mapa-cosechas"](extracto("2026-08", 6000));
    const l2MismaEdicion = LECTORES["mapa-cosechas"](extracto("2026-08", 5950));
    const l3NuevaEdicion = LECTORES["mapa-cosechas"](extracto("2026-09", 5998));

    const revision = compararLecturas(l1, l2MismaEdicion);
    expect(revision.aviso).toBeNull();
    expect(revision.recuentos).toEqual({ corregida: 1 });
    expect(revision.cambios[0]).toMatchObject({ tipo: "corregida", periodo: "2026-08", antes: 6000, ahora: 5950, avisada: true });

    const mesNuevo = compararLecturas(l1, l3NuevaEdicion);
    expect(mesNuevo.aviso).toBeNull();
    expect(mesNuevo.recuentos).toEqual({ actualizada: 1 });
    expect(mesNuevo.cambios[0]).toMatchObject({ tipo: "actualizada", periodoAntes: "2026-08", periodo: "2026-09", antes: 6000, ahora: 5998 });
  });
});
