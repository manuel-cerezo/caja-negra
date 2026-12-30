import { describe, expect, it } from "vitest";
import { fechaActualizacionTraspasos, leerTraspasos, numeroTraspasos } from "../grabador/traspasos.mjs";
import { problemaPagina } from "./caja.mjs";
import { traspasosComunidades } from "./caja-traspasos.mjs";

const NOMBRES_PDF = [
  "ANDALUCÍA",
  "CANARIAS",
  "CATALUÑA",
  "GALICIA",
  "NAVARRA",
  "PAÍS VASCO",
  "C. VALENCIANA",
  "ARAGÓN",
  "ASTURIAS",
  "BALEARES",
  "CANTABRIA",
  "CASTILLA-LA MANCHA",
  "CASTILLA Y LEÓN",
  "EXTREMADURA",
  "MADRID",
  "MURCIA",
  "LA RIOJA",
];

const CIUDADES_PDF = ["CIUDAD DE CEUTA *", "CIUDAD DE MELILLA *"];

/** Construye una página sintética con la geometría girada (x0=fila, y0=columna) del PDF del MPTMD. */
function paginaTraspasos({
  hastaAno = 2026,
  actualizacion = "02/12/2026",
  datos = {
    "ANDALUCÍA": { 1979: 2, 2011: -2, 2025: 10 },
    "CATALUÑA": { 1978: 7, 2011: 2, 2026: 2 },
    "PAÍS VASCO": { 2011: 12, 2026: 8 },
    "CIUDAD DE CEUTA *": { 1996: 15, 2006: 1 },
    "CIUDAD DE MELILLA *": { 1995: 1, 2006: 3 },
  },
  alterar = null,
} = {}) {
  const texts = [];
  const pon = (str, x0, y0) => texts.push({ str, x0, x1: x0 + 10, y0, y1: y0 + 5 });

  pon("TRASPASOS APROBADOS PARA LAS COMUNIDADES AUTÓNOMAS", 74.4, 527.6);
  pon("Y LAS CIUDADES DE CEUTA Y MELILLA", 82.8, 481);
  pon(`- 1978 A ${hastaAno} -`, 91.2, 438.7);

  const anos = Array.from({ length: hastaAno - 1978 + 1 }, (_, i) => 1978 + i);
  const yDe = new Map();
  anos.forEach((a, i) => {
    const y = 725.5 - i * 13.68;
    yDe.set(a, y);
    pon(String(a), 122, y);
  });
  const totalY = yDe.get(hastaAno) - 17.7;
  pon("TOTAL", 124.3, totalY);

  const sumaCcaa = new Map(anos.map((a) => [a, 0]));
  const sumaCiudades = new Map(anos.map((a) => [a, 0]));

  const fmt = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  let x = 139.1;
  for (const nombre of NOMBRES_PDF) {
    pon(nombre, x, 814.2);
    const mapa = datos[nombre] ?? {};
    let total = 0;
    for (const a of anos) {
      const v = mapa[a] ?? 0;
      if (v !== 0) {
        pon(fmt(v), x, yDe.get(a));
        total += v;
        sumaCcaa.set(a, sumaCcaa.get(a) + v);
      }
    }
    pon(fmt(total), x + 0.2, totalY);
    x += 11.4;
  }

  // TOTAL CC.AA.
  x += 1.3;
  pon("TOTAL", x, 794.4);
  pon("CC.AA.", x, 773.8);
  let totalCcaa = 0;
  for (const a of anos) {
    const v = sumaCcaa.get(a);
    if (v !== 0) pon(fmt(v), x, yDe.get(a));
    totalCcaa += v;
  }
  pon(fmt(totalCcaa), x + 0.1, totalY);

  // Ceuta y Melilla
  x += 12.6;
  for (const nombre of CIUDADES_PDF) {
    pon(nombre, x, 814.2);
    const mapa = datos[nombre] ?? {};
    let total = 0;
    for (const a of anos) {
      const v = mapa[a] ?? 0;
      if (v !== 0) {
        pon(fmt(v), x, yDe.get(a));
        total += v;
        sumaCiudades.set(a, sumaCiudades.get(a) + v);
      }
    }
    pon(fmt(total), x + 0.2, totalY);
    x += 11.4;
  }

  // TOTAL CIUDADES
  x += 1.3;
  pon("TOTAL", x, 798.6);
  pon("CIUDADES", x, 778);
  let totalCiudades = 0;
  for (const a of anos) {
    const v = sumaCiudades.get(a);
    if (v !== 0) pon(fmt(v), x, yDe.get(a));
    totalCiudades += v;
  }
  pon(fmt(totalCiudades), x + 0.1, totalY);

  // T O T A L
  x += 14.1;
  pon("T O T A L", x, 790.2);
  let totalGeneral = 0;
  for (const a of anos) {
    const v = sumaCcaa.get(a) + sumaCiudades.get(a);
    if (v !== 0) pon(fmt(v), x, yDe.get(a));
    totalGeneral += v;
  }
  pon(fmt(totalGeneral), x, totalY);

  pon("* El Estatuto de Autonomía se publica en el año 1995.", x + 15.8, 813.3);
  if (actualizacion) {
    pon("(Última actualización:", 553.1, 98.1);
    pon(`${actualizacion})`, 559.4, 76.3);
  }

  if (alterar) alterar(texts);
  return [{ texts, rects: [] }];
}

describe("lector del PDF de traspasos (MPTMD)", () => {
  it("convierte enteros con puntos de miles y signo negativo", () => {
    expect(numeroTraspasos("2.049")).toBe(2049);
    expect(numeroTraspasos("-2")).toBe(-2);
    expect(numeroTraspasos("0")).toBe(0);
    expect(numeroTraspasos("abc")).toBeNull();
  });

  it("extrae la fecha de última actualización", () => {
    expect(fechaActualizacionTraspasos([{ str: "(Última actualización:" }, { str: "02/12/2026)" }])).toBe("2026-12-02");
    expect(fechaActualizacionTraspasos([{ str: "sin fecha" }])).toBeNull();
    expect(fechaActualizacionTraspasos([{ str: "Última actualización: 31/02/2026" }])).toBeNull();
  });

  it("lee comunidades, ciudades, totales y negativos por coordenadas y comprueba todas las sumas", () => {
    const d = leerTraspasos(paginaTraspasos());
    expect(d.actualizacion).toBe("2026-12-02");
    expect(d.anos[0]).toBe(1978);
    expect(d.anos.at(-1)).toBe(2026);
    expect(d.comunidades).toHaveLength(17);
    expect(d.ciudades).toHaveLength(2);
    expect(d.totales.ccaa.total).toBe(41);
    expect(d.totales.ciudades.total).toBe(20);
    expect(d.totales.general.total).toBe(61);
    expect(d.negativos).toEqual([{ territorio: "Andalucía", ano: 2011, valor: -2 }]);
    const andalucia = d.comunidades.find((c) => c.nombre === "Andalucía");
    expect(andalucia.total).toBe(10);
    expect(andalucia.porAno[d.anos.indexOf(2011)]).toBe(-2);
    expect(d.totales.general.porAno[d.anos.indexOf(2011)]).toBe(12);
  });

  it("falla si el PDF está vacío, cortado, sin fecha o con sumas o columnas rotas", () => {
    expect(() => leerTraspasos([])).toThrow(/vacío/);
    expect(() => leerTraspasos([{ texts: [{ str: "1978", x0: 122, y0: 700 }] }])).toThrow(/incompleto/);
    expect(() => leerTraspasos(paginaTraspasos({ actualizacion: null }))).toThrow(/actualización/);
    expect(() => leerTraspasos(paginaTraspasos({ hastaAno: 2000 }))).toThrow(/incompleto|cabecera de años/);

    // Si falta una comunidad, falla.
    expect(() =>
      leerTraspasos(paginaTraspasos({ alterar: (ts) => ts.splice(ts.findIndex((t) => t.str === "LA RIOJA"), 1) })),
    ).toThrow(/faltan comunidades/);

    // Si una suma de fila no cuadra, falla.
    expect(() =>
      leerTraspasos(
        paginaTraspasos({
          alterar: (ts) => {
            const t = ts.find((x) => x.str === "61");
            t.str = "62";
          },
        }),
      ),
    ).toThrow(/no cuadra|suma/);

    // Si una cifra cae fuera de columna (columnas cambiadas), falla.
    expect(() =>
      leerTraspasos(
        paginaTraspasos({
          alterar: (ts) => {
            const t = ts.find((x) => x.str === "-2");
            t.y0 += 7;
          },
        }),
      ),
    ).toThrow(/fuera de columna/);
  });
});

describe("página /traspasos-comunidades", () => {
  it("genera cifras, gráfico y tablas con el último año marcado como sin cerrar", () => {
    const out = traspasosComunidades(paginaTraspasos());
    expect(problemaPagina(out, null)).toBeNull();
    expect(out.hasta).toBe("2026-12-02");
    expect(out.cifras).toHaveLength(3);
    expect(out.cifras[0].valor).toBe(61);
    expect(out.cifras[1].valor).toBe(20);
    expect(out.cifras[1].texto).toContain("País Vasco");
    expect(out.cifras[2].valor).toBe(10);
    expect(out.cifras[2].texto).toContain("sin cerrar");

    expect(out.graficos).toHaveLength(1);
    expect(out.graficos[0].periodos[0]).toBe("1978");
    expect(out.graficos[0].periodos.at(-1)).toBe("2026");

    expect(out.tablas).toHaveLength(2);
    expect(out.tablas[0].filas).toHaveLength(19);
    expect(out.tablas[0].nota).toContain("−2 en Andalucía en 2011");
    expect(out.tablas[1].filas[0][0]).toBe("2026 (sin cerrar)");
    expect(out.tablas[1].filas.at(-1)[0]).toBe("1978");
  });

  it("no marca el último año como sin cerrar si la fecha es 31 de diciembre", () => {
    const out = traspasosComunidades(paginaTraspasos({ actualizacion: "31/12/2026" }));
    expect(out.cifras[2].texto).not.toContain("sin cerrar");
    expect(out.tablas[1].filas[0][0]).toBe("2026");
  });
});
