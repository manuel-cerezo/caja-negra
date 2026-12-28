import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAGINAS } from "./caja.mjs";
import { alquilerAnos, anoAireCataluna, conPasado, graficoAire, leerCatalogo, lugarClaro, mediaCarburante, paroMeses } from "./pasado.mjs";

const pagina = { hasta: "2026", cifras: [], tablas: [], graficos: [{ titulo: "Mes a mes", nota: "n", periodos: ["2025", "2026"], unidad: "", decimales: 0, series: [{ nombre: "A", valores: [5, 6] }, { nombre: "Nueva", valores: [1, 2] }] }] };

describe("poner el pasado delante", () => {
  it("solo añade los años anteriores: lo grabado manda", () => {
    const [g] = conPasado(pagina, { "Mes a mes": { periodos: ["2023", "2024", "2025"], series: [{ nombre: "A", valores: [1, 2, 99] }] } }).graficos;
    expect(g).toMatchObject({ nota: "n", periodos: ["2023", "2024", "2025", "2026"] });
    expect(g.series.map((s) => s.valores)).toEqual([[1, 2, 5, 6], [null, null, 1, 2]]);
  });

  it("un gráfico que la página no tiene va detrás, y sin pasado no cambia nada", () => {
    expect(conPasado(pagina, { "Año a año": { periodos: ["2020"], series: [] } }).graficos.map((g) => g.titulo)).toEqual(["Mes a mes", "Año a año"]);
    expect(conPasado(pagina)).toEqual(pagina);
  });
});

describe("leer los ficheros de antes", () => {
  it("el paro: suma los municipios de cada mes, y avisa si faltan", () => {
    const filas = (n) => Array.from({ length: n }, (_, i) => `202512;x;${i};2`).join("\n");
    const texto = (n) => `Paro registrado;;;\nCódigo mes;mes;municipio; total Paro Registrado\n${filas(n)}`;
    expect(paroMeses(texto(8100))).toEqual({ "2025-12": 16200 });
    expect(() => paroMeses(texto(10))).toThrow("a 2025-12 le faltan municipios");
  });

  it("los carburantes: solo las abiertas al público y con un precio posible", () => {
    const e = (PrecioProducto, tipo = "P") => ({ PrecioProducto, "Tipo Venta": tipo });
    const muchas = Array.from({ length: 4000 }, () => e("1,500"));
    expect(mediaCarburante({ ListaEESSPrecio: [...muchas, e("0,900", "R"), e("99,0"), e("")] })).toBe(1.5);
    expect(() => mediaCarburante({ ListaEESSPrecio: muchas.slice(0, 5) })).toThrow("solo hay 5 gasolineras");
  });

  it("el alquiler de cada año pesa cada municipio por sus contratos", () => {
    const anos = Array.from({ length: 12 }, (_, i) => 2010 + i).flatMap((a) => [`Municipi,08019,${a},gener-desembre,300,900`, `Municipi,17079,${a},gener-desembre,100,500`, `Municipi,99999,${a},gener-desembre,3,`]);
    const g = alquilerAnos(["ambit_territorial,codi_territorial,any,periode,habitatges,renda", ...anos].join("\n"));
    expect(g.series.map((s) => s.valores[0])).toEqual([900, 800]);
  });

  it("el aire: una estación cuenta si midió nueve meses, y un año, si hay cinco estaciones", () => {
    const horas = Array.from({ length: 24 }, (_, i) => `h${String(i + 1).padStart(2, "0")}`);
    const dias = (estacion, n, valor) => Array.from({ length: n }, () => `"${estacion}","NO2",${horas.map(() => valor).join(",")}`);
    const texto = [`codi_eoi,contaminant,${horas.join(",")}`, ...dias("a", 300, 10), ...dias("b", 300, 20), ...dias("c", 100, 90)].join("\n");
    expect(anoAireCataluna(texto, ["NO2"])).toEqual({ NO2: [15, 2] });
    const g = graficoAire({ 2000: { NO2: [15, 2] }, 2001: { NO2: [14, 5] }, 2002: { NO2: [13, 6] } }, { NO2: "NO₂", O3: "O₃" });
    expect(g).toMatchObject({ periodos: ["2001", "2002"], series: [{ nombre: "NO₂", valores: [14, 13] }] });
  });

  it("los terremotos: columnas de ancho fijo, y los sitios en claro", () => {
    const linea = (...c) => c.map((x, i) => x.padStart([14, 12, 8, 6, 11][i])).join("");
    const texto = [linea("Evento", "Fecha", "Inten.", "Mag.", "Tipo Mag."), `${linea("es1", "29/03/1954", "V", "7.8", "4")}  DURCAL.GR`].join("\n");
    expect(leerCatalogo(texto)).toEqual([{ fecha: "1954-03-29", magnitud: 7.8, lugar: "DURCAL.GR" }]);
    expect(["DURCAL.GR", "SW CABO DE SAN VICENTE", "EL ASNAM.ARG"].map(lugarClaro)).toEqual(["Dúrcal (Granada)", "Cabo de San Vicente", "El Asnam (Argelia)"]);
  });
});

describe("el pasado guardado", () => {
  const pasado = JSON.parse(readFileSync("scripts/datos/pasado.json", "utf8"));
  const publicada = (slug) => JSON.parse(readFileSync(`public/data/caja/${slug}.json`, "utf8"));

  it("cada uno es de una página que existe, con las mismas series", () => {
    for (const [slug, graficos] of Object.entries(pasado)) {
      expect(PAGINAS.map((p) => p.slug)).toContain(slug);
      for (const [titulo, g] of Object.entries(graficos).filter(([, g]) => g.series)) {
        for (const s of g.series) expect(s.valores, `${slug}: ${titulo}`).toHaveLength(g.periodos.length);
        expect([...g.periodos].sort(), `${slug}: ${titulo}`).toEqual(g.periodos);
        expect(publicada(slug).graficos.find((x) => x.titulo === titulo).periodos[0], `${slug}: ${titulo}`).toBe(g.periodos[0]);
      }
    }
  });

  it.each(["paro", "carburantes", "terremotos"])("la historia de %s está entera", (cual) => {
    const h = publicada(`historia-${cual}`);
    for (const g of h.graficos) {
      expect(g.periodos.length).toBeGreaterThan(30);
      for (const s of g.series) expect(s.valores).toHaveLength(g.periodos.length);
    }
    for (const t of h.tablas) for (const f of t.filas) expect(f).toHaveLength(t.columnas.length);
  });
});
