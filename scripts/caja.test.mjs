import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { PAGINAS, aireCataluna, aireEuskadi, alquilerCataluna, comida, comunidad, contratos, deuda, eurostat, evolucionEspera, leerCsv, lineasDe, nombreCatalan, nombreEstacion, numero, problemaPagina, sismos, viviendaComunidades } from "./caja.mjs";

const publicada = (slug) => JSON.parse(readFileSync(`public/data/caja/${slug}.json`, "utf8"));
const meses = (n, hasta = "2026-11") => {
  const [a, m] = hasta.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(a, m - n + i, 1)).toISOString().slice(0, 7));
};

describe("leer los ficheros", () => {
  it("un CSV con comillas, separador dentro y final de línea de Windows", () => {
    expect(leerCsv('a;b\r\n"uno;dos";"di ""hola"""\r\nx;', ";")).toEqual([["a", "b"], ["uno;dos", 'di "hola"'], ["x", ""]]);
    expect(leerCsv("a,b\n1,2\n\n")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("los números a la española; lo que no lo es queda vacío, no en cero", () => {
    expect(["1.234,5", "4,10", "-0,3", "12"].map(numero)).toEqual([1234.5, 4.1, -0.3, 12]);
    expect(["", "..", "<5", "-", "1.23", undefined].map(numero)).toEqual([null, null, null, null, null, null]);
  });

  it("los nombres de cada fuente, con los nuestros", () => {
    expect(["PDO DE ASTURIAS", "Rioja, La", "Balears, Illes", "Castilla - La Mancha", "Marte"].map(comunidad)).toEqual(["Asturias", "La Rioja", "Baleares", "Castilla-La Mancha", null]);
    expect(nombreCatalan("Hospitalet de Llobregat, l'")).toBe("L'Hospitalet de Llobregat");
    expect(nombreCatalan("Bisbal d'Empordà, la")).toBe("La Bisbal d'Empordà");
    expect(nombreEstacion("AV_GASTEIZ")).toBe("Av. Gasteiz");
  });
});

describe("el INE", () => {
  const linea = (grupo, tipo, periodo, valor) => `${grupo};${tipo};${periodo.replace("-", "M")};${valor}`;
  const tabla = (cambia = (p, v) => v) =>
    ["Grupos;Tipo de dato;Periodo;Total", ...meses(30).flatMap((p) => ["Índice general", "01 Alimentos y bebidas no alcohólicas", "02 Bebidas alcohólicas y tabaco"].flatMap((g, i) => [linea(g, "Variación anual", p, cambia(p, `${i + 2},5`)), linea(g, "Variación mensual", p, "-0,1")]))].join("\n");

  it("la comida: el último mes, frente a todos los precios y a hace un año", () => {
    const { hasta, cifras, graficos, tablas } = comida(tabla((p, v) => (p === "2025-11" && v === "3,5" ? "1,9" : v)));
    expect(hasta).toBe("2026-11");
    expect(cifras.map((c) => c.valor)).toEqual([3.5, 2.5, -0.1]);
    expect(graficos[0].series[0].valores).toHaveLength(30);
    expect(tablas[0].filas[0]).toEqual(["Comida y bebidas sin alcohol", 3.5, 1.9, -0.1]);
    expect(tablas[0].pie[0]).toBe("Todo");
  });

  it("si falta una columna o casi todo, falla en vez de publicar a medias", () => {
    expect(() => comida("Grupos;Tipo;Periodo;Total\na;b;c;d")).toThrow("falta la columna «Tipo de dato»");
    expect(() => comida(`Grupos;Tipo de dato;Periodo;Total\n${linea("01 Alimentos", "Variación anual", "2026-11", "3")}`)).toThrow("incompleta");
  });

  it("la vivienda: Ceuta y Melilla salen en la tabla, pero no de extremo", () => {
    const lugares = ["", "01 Andalucía", "02 Aragón", "03 Asturias, Principado de", "04 Balears, Illes", "05 Canarias", "06 Cantabria", "07 Castilla y León", "08 Castilla - La Mancha", "09 Cataluña", "10 Comunitat Valenciana", "11 Extremadura", "12 Galicia", "13 Madrid, Comunidad de", "14 Murcia, Región de", "15 Navarra", "16 País Vasco", "17 Rioja, La", "18 Ceuta", "19 Melilla"];
    const trimestres = Array.from({ length: 24 }, (_, i) => `${2021 + Math.floor(i / 4)}T${(i % 4) + 1}`);
    const texto = ["Total;Comunidades;General;Tipo;Periodo;Total", ...lugares.flatMap((l, i) => trimestres.map((t) => `Nacional;${l};General;Variación anual;${t};${i === 18 ? 40 : i === 19 ? -9 : i || 8},0`))].join("\n");
    const { hasta, cifras, tablas } = viviendaComunidades(texto);
    expect(hasta).toBe("2026-Q4");
    expect(cifras.map((c) => c.valor)).toEqual([8, 17, 1]);
    expect(tablas[0].filas.map((f) => f[0])).toContain("Ceuta");
  });
});

describe("los contratos del SEPE", () => {
  const columnas = ["Código mes", "Codigo Provincia", "Total Contratos", "Contratos iniciales indefinidos hombres", "Contratos iniciales indefinidos mujeres", "Contratos iniciales temporales hombres", "Contratos iniciales temporales mujeres", "Contratos convertidos en indefinidos hombres", "Contratos convertidos en indefinidos mujeres", "Contratos Agricultura", "Contratos Industria", "Contratos Construcción", "Contratos Servicios"];
  const municipios = Array.from({ length: 8100 }, (_, i) => `202611;${(i % 52) + 1};10;2;2;3;2;1;0;1;2;1;6`);

  it("cuenta aparte los municipios tapados con «<5», sin inventarse la cifra", () => {
    const tapado = "202611;28;<5;<5;0;0;0;0;0;0;0;0;<5";
    const r = contratos(["Título", columnas.join(";"), ...municipios, tapado].join("\n"));
    expect(r.hasta).toBe("2026-11");
    expect(r.tapados).toBe(1);
    expect(r.cifras.map((c) => c.valor)).toEqual([81_000, 50, 81_000]);
    expect(r.tablas[1].filas).toHaveLength(52);
  });

  it("en febrero junta el fichero del año nuevo con el del anterior", () => {
    const fichero = (mes, cuantos) => ["Título", columnas.join(";"), ...municipios.map((l) => l.replace("202611", mes).replace(";10;2;2;3;2", `;${cuantos};2;2;3;2`))].join("\n");
    const r = contratos(fichero("202612", 10), fichero("202701", 20));
    expect(r.hasta).toBe("2027-01");
    expect(r.graficos[0].periodos).toEqual(["2026-12", "2027-01"]);
    expect(r.cifras[2]).toMatchObject({ valor: 162_000, texto: "en lo que va de 2027" });
    expect(r.tablas[1].pie[2]).toBe(100);
    expect(() => contratos(fichero("202612", 10).replace("Total Contratos", "Otra"), fichero("202701", 20))).toThrow("cambian de columnas");
  });

  it("no publica un mes al que le faltan municipios", () => {
    expect(() => contratos(["Título", columnas.join(";"), ...municipios.slice(0, 4000)].join("\n"))).toThrow("faltan municipios");
  });
});

describe("Eurostat", () => {
  const anos = Array.from({ length: 25 }, (_, i) => String(2001 + i));
  const json = {
    id: ["na_item", "geo", "time"], size: [2, 2, 25],
    dimension: { na_item: { category: { index: { B9: 0, GD: 1 } } }, geo: { category: { index: { ES: 0, EU27_2020: 1 } } }, time: { category: { index: Object.fromEntries(anos.map((a, i) => [a, i])) } } },
    // Saldo −3 en España y −2 en la UE; la deuda sube un punto al año, y en España es 40 puntos más alta.
    value: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i, i < 25 ? -3 : i < 50 ? -2 : i < 75 ? i - 50 + 80 : i - 75 + 40])),
  };

  it("elige bien la serie en el cubo", () => {
    expect(eurostat(json, { geo: "ES", na_item: "GD" }).at(-1)).toEqual(["2025", 104]);
    expect(eurostat(json, { geo: "EU27_2020", na_item: "B9" })[0]).toEqual(["2001", -2]);
  });

  it("la deuda, el déficit y el máximo", () => {
    const r = deuda(json);
    expect(r.cifras.map((c) => c.valor)).toEqual([104, -3, 104]);
    expect(r.cifras[1].texto).toContain("déficit");
    expect(r.tablas[0].filas[0]).toEqual(["2025", 104, 64, -3]);
  });
});

describe("los PDF de Sanidad", () => {
  const t = (str, x0, y1) => ({ str, x0, y1 });

  it("junta los trozos de cada línea, de izquierda a derecha", () => {
    expect(lineasDe({ texts: [t("mundo", 50, 10.5), t("hola", 10, 11), t("abajo", 10, 30)] })).toEqual(["hola mundo", "abajo"]);
  });

  it("lee la evolución del gráfico y no toma los números del eje por barras", () => {
    const fechas = ["Dic 22", "Jun 23", "Dic 23", "Jun 24", "Dic 24", "Jun 25"].map((f, i) => t(f, i * 50, 200));
    // Cuanto más alta la barra, más arriba su cifra.
    const barras = ["793.521", "820.123", "849.535", "848.340", "846.583", "832.728"].map((v, i) => t(v, i * 50 - 3, 200 - Number(v) / 10));
    const eje = [t("800.000", 0, 90), t("750.000", 0, 110)];
    const bien = [["2022-12", 793521], ["2023-06", 820123], ["2023-12", 849535], ["2024-06", 848340], ["2024-12", 846583], ["2025-06", 832728]];
    expect(evolucionEspera({ texts: [...fechas, ...barras, ...eje] })).toEqual(bien);
    // La misma página, girada: las fechas suben por un lado.
    const girada = [...fechas, ...barras, ...eje].map((x) => t(x.str, x.y1, 600 - x.x0));
    expect(evolucionEspera({ texts: girada })).toEqual(bien);
    // Una cifra en la barra de otra.
    const cambiadas = barras.map((b, i) => ({ ...b, x0: barras[(i + 1) % 6].x0, y1: barras[(i + 1) % 6].y1 }));
    expect(() => evolucionEspera({ texts: [...fechas, ...cambiadas, ...eje] })).toThrow("no cuadran con sus cifras");
    expect(() => evolucionEspera({ texts: fechas })).toThrow("no se deja leer");
  });
});

describe("el alquiler de Cataluña", () => {
  it("no dibuja la media de un trimestre que llegó a medias, y lo dice", () => {
    const trimestres = [["2025", "octubre-desembre"], ["2026", "gener-març"], ["2026", "abril-juny"], ["2025", "juliol-setembre"]];
    const filas = trimestres.flatMap(([any, periode]) => Array.from({ length: 120 }, (_, i) => {
      const renda = periode === "gener-març" && i > 9 ? "" : i ? 500 : 1000;
      return `Municipi,${i ? 10000 + i : "08019"},${i ? `Poble ${i}` : "Barcelona"},${any},${periode},${i ? 10 : 1000},${renda},`;
    }));
    const { graficos: [g], hasta } = alquilerCataluna(["ambit_territorial,codi_territorial,nom_territori,any,periode,habitatges,renda,tram_preus", ...filas].join("\n"));
    expect(hasta).toBe("2026-Q2");
    expect(g.series[0].valores).toEqual([1000, 1000, 1000, 1000]);
    expect(g.series[1].valores.map((v) => v === null)).toEqual([false, false, true, false]);
    expect(g.nota).toContain("El primer trimestre de 2026 falta en la línea de los municipios: la Generalitat solo dio el alquiler de 10.");
  });
});

describe("el aire", () => {
  const horas = Array.from({ length: 24 }, (_, i) => `h${String(i + 1).padStart(2, "0")}`);
  const fila = (estacion, dia, gas, cuantas, valor) => [estacion, `${dia}T00:00:00.000`, gas, ...horas.map((_, i) => (i < cuantas ? valor : ""))].join(",");

  it("Cataluña: el último día es el último completo, no el que está a medias", () => {
    const texto = [`nom_estacio,data,contaminant,${horas.join(",")}`, fila("A", "2026-12-26", "NO2", 24, 10), fila("B", "2026-12-26", "NO2", 24, 30), fila("A", "2026-12-27", "NO2", 5, 90), fila("B", "2026-12-27", "NO2", 5, 90)].join("\n");
    const r = aireCataluna([texto]);
    expect(r.hasta).toBe("2026-12-26");
    expect(r.cifras[0].valor).toBe(20);
    expect(r.tablas[0].filas.map((f) => f[0])).toEqual(["B", "A"]);
  });

  it("Cataluña: en enero sigue la línea de diciembre, y como mucho van 31 días", () => {
    const mes = (m, dias) => [`nom_estacio,data,contaminant,${horas.join(",")}`, ...dias.map((d) => fila("A", `${m}-${String(d).padStart(2, "0")}`, "NO2", 24, d))].join("\n");
    const r = aireCataluna([mes("2026-12", Array.from({ length: 31 }, (_, i) => i + 1)), mes("2027-01", [1, 2])]);
    expect(r.hasta).toBe("2027-01-02");
    expect(r.graficos[0].periodos).toHaveLength(31);
    expect([r.graficos[0].periodos[0], r.graficos[0].periodos.at(-3)]).toEqual(["2026-12-03", "2026-12-31"]);
    expect(r.graficos[0].series[0].valores.slice(-3)).toEqual([31, 1, 2]);
  });

  it("Euskadi: lee los CSV del zip, con el día al revés y la coma decimal", () => {
    const csv = ["Date;Hour;NO2 (µg/m3);PM2,5 (µg/m3)", ...horas.map((_, i) => `27/12/2026;${i}:00;12,5;4`)].join("\n");
    const zip = (texto) => zipSync({ "datos_horarios/AV_GASTEIZ.csv": strToU8(texto), "datos_diarios/OTRA.csv": strToU8("x") });
    const r = aireEuskadi([zip(csv)]);
    expect(aireEuskadi([zip(csv), zip(csv.replaceAll("27/12/2026", "01/01/2027"))]).graficos[0].periodos).toEqual(["2026-12-27", "2027-01-01"]);
    expect(r.hasta).toBe("2026-12-27");
    expect(r.cifras.map((c) => c.valor)).toEqual([12.5, 4]);
    expect(r.tablas[0].filas).toEqual([["Av. Gasteiz", 12.5, null, 4, null]]);
  });
});

it("los terremotos no se cuentan dos veces, y con pocos días no se publica", () => {
  const dia = (i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
  const texto = (n) => `var dias3 = {"evid":"zz","fecha":"2020-01-01"};var dias30 = ${Array.from({ length: n }, (_, i) => `{"evid":"es${i}","x":1,"fecha":"${dia(i)} 10:00"}`).join("")}{"evid":"es0","x":1,"fecha":"${dia(0)} 10:00"}`;
  expect(sismos(texto(26))).toMatchObject({ cuantos: 26, hasta: "2026-12-26" });
  expect(() => sismos(texto(10))).toThrow("solo trae 10 días");
});

describe("lo publicado", () => {
  it.each(PAGINAS.map((p) => p.slug))("%s está completa", (slug) => {
    const p = publicada(slug);
    expect(p.slug).toBe(slug);
    expect(p.fuentes).toEqual(PAGINAS.find((x) => x.slug === slug).fuentes);
    expect(problemaPagina(p, p)).toBeNull();
  });

  it("no deja publicar una página coja ni ir hacia atrás", () => {
    const p = publicada("comida");
    expect(problemaPagina({ ...p, hasta: "2020-01" }, p)).toMatch(/^acaba en 2020-01/);
    expect(problemaPagina({ ...p, cifras: [{ ...p.cifras[0], valor: null }] }, p)).toBe("falta alguna cifra");
    expect(problemaPagina({ ...p, graficos: [{ ...p.graficos[0], periodos: [] }] }, p)).toBe("un gráfico no cuadra");
    expect(problemaPagina({ ...p, tablas: [{ ...p.tablas[0], filas: [] }] }, p)).toBe("una tabla no cuadra");
  });
});
