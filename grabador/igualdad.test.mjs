import { describe, expect, it } from "vitest";
import { compararLecturas } from "./comparar.mjs";
import { LECTORES } from "./lectores.mjs";
import {
  FUENTE_IGUALDAD,
  IGUALDAD_BOLETINES,
  listarPaginasIgualdad,
  listarResumenesIgualdad,
  leerResumenIgualdad,
  leerResumenIgualdadGrabado,
  prepararResumenIgualdad,
  reducirResumenIgualdad,
  validarResumenIgualdad,
} from "./igualdad.mjs";

/** Boletín mínimo e inventado (cifras ficticias) con la redacción actual. */
function paginas({ mes = "marzo", ano = 2026, victimasMes = "tres", victimasAno = 10, desde2003 = 1400, llamadasMes = "8.500", llamadasTotal = "1.400.000", activas = "20.000", altas = "900", bajas = "850", altasTotal = "160.000" } = {}) {
  const texto = [
    `PRINCIPALES DATOS SOBRE VIOLENCIA CONTRA LAS MUJERES. ${mes.toUpperCase()} ${ano}.`,
    "VÍCTIMAS MORTALES:",
    `El número de feminicidios en la pareja o expareja confirmados entre el 1 de enero de 2003 y el 28 de ${mes} de ${ano} ha sido de ${desde2003}.`,
    `Desde el 1 de enero hasta el 28 de ${mes} del año ${ano}, se han cometido ${victimasAno} feminicidios en la pareja o expareja.`,
    `Durante el mes de ${mes} de ${ano} se han cometido ${victimasMes} feminicidios en la pareja o expareja.`,
    "CONSULTAS AL SERVICIO 016:",
    `Desde la puesta en marcha del 016 en septiembre de 2007 y hasta el 28 de ${mes} de ${ano}, se han recibido ${llamadasTotal} llamadas pertinentes.`,
    `Durante ${mes} de ${ano} se han atendido ${llamadasMes} llamadas pertinentes.`,
    "ATENPRO:",
    `El número de altas en ATENPRO desde 2005 y hasta el 28 de ${mes} de ${ano} ha sido de ${altasTotal}.`,
    `Durante el mes de ${mes} de ${ano} se han registrado ${altas} altas. En cuanto a las bajas, durante el mes de ${mes} de ${ano} se han registrado ${bajas}, lo que supone un descenso.`,
    `A 28 de ${mes} de ${ano}, el número de usuarias activas es de ${activas}.`,
    "DISPOSITIVOS:",
    "Datos que no se usan.",
  ].join(" ");
  return [{ texts: [{ str: texto, x0: 0, y0: 0, x1: 100, y1: 10 }] }];
}

describe("el resumen mensual de Igualdad (OD-126)", () => {
  it("lee las tres series y sus acumulados con la redacción actual", () => {
    const dato = leerResumenIgualdad(paginas());
    expect(dato).toEqual({
      version: 1, mes: "2026-03",
      victimas: { mes: 3, ano: 10, desde2003: 1400 },
      llamadas: { mes: 8500, desde2007: 1400000 },
      atenpro: { usuariasActivas: 20000, altasMes: 900, bajasMes: 850, altasDesde2005: 160000 },
    });
    // Mismos datos, mismos bytes: sin fecha de descarga dentro.
    expect(JSON.stringify(leerResumenIgualdad(paginas()))).toBe(JSON.stringify(leerResumenIgualdad(paginas())));
  });

  it("entiende la redacción de 2024 y el enero sin línea propia del mes", () => {
    const textos = [
      "PRINCIPALES DATOS SOBRE VIOLENCIA DE GÉNERO. DICIEMBRE 2024.",
      "VÍCTIMAS MORTALES:",
      "El número de casos de mujeres asesinadas por violencia de género confirmados entre el 1 de enero de 2003 y el 31 de diciembre de 2024 ha sido de 1.293.",
      "Desde el 1 de enero y hasta el 31 de diciembre del año 2024, han sido asesinadas 48 mujeres por violencia de género.",
      "Durante el mes de diciembre de 2024 han sido asesinadas cuatro mujeres por violencia de género.",
      "LLAMADAS AL SERVICIO 016:",
      "Desde la puesta en marcha del 016 en septiembre de 2007 y hasta el 31 de diciembre de 2024, se han recibido 1.351.515 llamadas pertinentes.",
      "Durante diciembre de 2024 se han recibido 8.361 llamadas pertinentes.",
      "ATENPRO:",
      "El número de altas en ATENPRO desde 2005 y hasta el 31 de diciembre de 2024 ha sido de 152.887.",
      "Durante el mes de diciembre de 2024 se han registrado 829 altas. En cuanto a las bajas, durante el mes de diciembre de 2024 se han registrado 803, lo que supone un aumento.",
      "A 31 de diciembre de 2024, el número de usuarias activas es de 19.495.",
      "DISPOSITIVOS:",
    ];
    const dato = leerResumenIgualdad([{ texts: textos.map((str, i) => ({ str, x0: 0, y0: i * 12, x1: 100, y1: i * 12 + 10 })) }]);
    expect(dato.mes).toBe("2024-12");
    expect(dato.victimas).toEqual({ mes: 4, ano: 48, desde2003: 1293 });

    const enero = paginas({ mes: "enero", ano: 2025, victimasMes: "un", victimasAno: 1 });
    enero[0].texts[0].str = enero[0].texts[0].str.replace(/Durante el mes de enero de 2025 se han cometido un feminicidios en la pareja o expareja\./, "");
    expect(leerResumenIgualdad(enero).victimas.mes).toBe(1);
  });

  it("falla en voz alta si cambia el formato, el mes no cuadra o las cifras no son verosímiles", () => {
    expect(() => leerResumenIgualdad(paginas(), { mes: "2026-04" })).toThrow("se esperaba 2026-04");
    const sinLlamadas = paginas();
    sinLlamadas[0].texts[0].str = sinLlamadas[0].texts[0].str.replace(/Consultas al servicio 016:/i, "Otra sección:");
    expect(() => leerResumenIgualdad(sinLlamadas)).toThrow("faltan secciones");
    const sinMes = paginas();
    sinMes[0].texts[0].str = sinMes[0].texts[0].str.replace(/Durante el mes de marzo de 2026 se han cometido tres feminicidios en la pareja o expareja\./, "");
    expect(() => leerResumenIgualdad(sinMes)).toThrow("falta la cifra del mes de víctimas");
    const falsa = leerResumenIgualdad(paginas({ llamadasMes: "9.000.000" }));
    expect(() => validarResumenIgualdad(falsa)).toThrow("llamadas fuera de rango");
    expect(() => validarResumenIgualdad({ ...falsa, victimas: { mes: 20, ano: 10, desde2003: 1400 } })).toThrow("no cuadran");
  });

  it("el lector guarda solo el extracto JSON, sin metadatos ni original", async () => {
    await expect(reducirResumenIgualdad(Buffer.from("no es un PDF"))).rejects.toThrow("no es un PDF");
    const dato = leerResumenIgualdad(paginas());
    expect(leerResumenIgualdadGrabado(Buffer.from(JSON.stringify(dato)))).toEqual(dato);
    expect(() => leerResumenIgualdadGrabado(Buffer.from("{"))).toThrow("grabación JSON incompleta");
  });

  it("ignora el número de página al pie y el comparador distingue corrección de mes nuevo", () => {
    const [base] = paginas();
    const [antes, despues] = base.texts[0].str.split("Durante el mes de marzo de 2026 se han cometido");
    const conPie = [
      { texts: [{ str: `${antes}Durante el mes de marzo de 2026 se han`, x0: 0, y0: 0, x1: 100, y1: 10 }, { str: "2", x0: 534, y0: 782, x1: 540, y1: 792 }] },
      { texts: [{ str: `cometido${despues}`, x0: 0, y0: 0, x1: 100, y1: 10 }] },
    ];
    // La sección de víctimas queda partida; el número de página no debe colarse en el texto.
    const dato = leerResumenIgualdad(conPie);
    expect(dato.victimas.mes).toBe(3);

    const lector = LECTORES[FUENTE_IGUALDAD];
    const l1 = lector(Buffer.from(JSON.stringify(dato)));
    expect(l1.foto).toBe(true);
    expect(l1.filas.get("llamadas.mes")).toEqual([[8500], "2026-03", null, false]);
    const corregida = { ...dato, llamadas: { ...dato.llamadas, mes: 8600 } };
    const r1 = compararLecturas(l1, lector(Buffer.from(JSON.stringify(corregida))));
    expect(r1.recuentos).toEqual({ corregida: 1 });
    expect(r1.cambios[0]).toMatchObject({ clave: "llamadas.mes", antes: 8500, ahora: 8600 });
    const nuevoMes = { ...dato, mes: "2026-04", victimas: { mes: 4, ano: 14, desde2003: 1401 }, llamadas: { mes: 9000, desde2007: 1409000 }, atenpro: { ...dato.atenpro, usuariasActivas: 20100 } };
    const r2 = compararLecturas(l1, lector(Buffer.from(JSON.stringify(nuevoMes))));
    expect(Object.keys(r2.recuentos)).toEqual(["actualizada"]);
    expect(r2.recuentos.actualizada).toBe(6);
  });
});

describe("los enlaces del Ministerio de Igualdad", () => {
  const indice = `
    <a href="${IGUALDAD_BOLETINES}boletines_estadisticos_mensuales_ano_2026/">Boletines Estadísticos Mensuales Año 2026</a>
    <a href="${IGUALDAD_BOLETINES}boletines_mensuales_2025/">Boletines Estadísticos Mensuales Año 2025</a>
    <a href="https://otro.example/boletines_mensuales_2027/">Boletines Estadísticos Mensuales Año 2027</a>
  `;
  const pagina2026 = `
    <a href="https://violenciagenero.igualdad.gob.es/wp-content/uploads/BEM_Enero_2026.pdf">Boletín Estadístico Mensual Enero 2026</a>
    <a href="https://violenciagenero.igualdad.gob.es/wp-content/uploads/Principales_datos_Marzo_2026.pdf">Boletín Estadístico Mensual Marzo 2026 (principales datos)</a>
    <a href="https://violenciagenero.igualdad.gob.es/wp-content/uploads/Principales_datos_Enero_2026.pdf">Boletín Estadístico Mensual Enero 2026 (principales datos)</a>
    <a href="https://otro.example/wp-content/uploads/Principales_datos_Abril_2026.pdf">fuera</a>
    <a href="https://violenciagenero.igualdad.gob.es/wp-content/uploads/Otros_datos_Mayo_2026.pdf">no es resumen</a>
  `;
  const pagina2027 = "<p>Aún no hay boletines con resumen.</p>";

  it("ordena las páginas anuales y los resúmenes enlazados, sin adivinar direcciones", () => {
    expect(listarPaginasIgualdad(indice)).toEqual([
      { ano: 2025, url: `${IGUALDAD_BOLETINES}boletines_mensuales_2025/` },
      { ano: 2026, url: `${IGUALDAD_BOLETINES}boletines_estadisticos_mensuales_ano_2026/` },
    ]);
    expect(listarResumenesIgualdad(pagina2026, 2026)).toEqual([
      { mes: "2026-01", url: "https://violenciagenero.igualdad.gob.es/wp-content/uploads/Principales_datos_Enero_2026.pdf" },
      { mes: "2026-03", url: "https://violenciagenero.igualdad.gob.es/wp-content/uploads/Principales_datos_Marzo_2026.pdf" },
    ]);
  });

  it("encuentra el último resumen enlazado y pasa al año anterior si el nuevo aún no tiene", async () => {
    const paginasWeb = {
      [IGUALDAD_BOLETINES]: indice,
      [`${IGUALDAD_BOLETINES}boletines_estadisticos_mensuales_ano_2026/`]: pagina2026,
    };
    const lee = async (url) => {
      if (url in paginasWeb) return paginasWeb[url];
      if (url.includes("2025")) return pagina2026.replaceAll("Marzo_2026", "Diciembre_2025").replaceAll("Marzo 2026", "Diciembre 2025");
      throw new Error("sin página");
    };
    await expect(prepararResumenIgualdad(lee)).resolves.toEqual({ pdf: "https://violenciagenero.igualdad.gob.es/wp-content/uploads/Principales_datos_Marzo_2026.pdf", mes: "2026-03" });

    const indice2027 = indice
      .replace("Año 2026</a>", "Año 2026</a>")
      .replace("<a href=", `<a href="${IGUALDAD_BOLETINES}boletines_estadisticos_mensuales_ano_2027/">Boletines Estadísticos Mensuales Año 2027</a><a href=`);
    const lee2027 = async (url) => url.includes("ano_2027") ? pagina2027 : lee(url);
    await expect(prepararResumenIgualdad(lee2027)).resolves.toMatchObject({ mes: "2026-03" });
    await expect(prepararResumenIgualdad(async () => "<p>vacío</p>")).rejects.toThrow("no se encuentran las páginas anuales");
  });
});
