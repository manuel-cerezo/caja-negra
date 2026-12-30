import { describe, expect, it } from "vitest";
import { fechaDeEnlaceIcaa, leerAcumuladoIcaa, numeroIcaa } from "../grabador/icaa.mjs";
import { cineEspanol } from "./caja-cine.mjs";

const item = (x0, y0, str) => ({ str, x0, x1: x0 + 40, y0, y1: y0 + 9 });

function paginaMuestra({ ano = 2026, fuente = "Rentrak", filas, totalRec, totalEsp, conPalabraTotal = false }) {
  const texts = [
    item(36, 82, "RANK"), item(160, 82, "TÍTULO"), item(315, 82, "DISTRIBUIDORA"),
    item(405, 78, "FECHA"), item(400, 86, "ESTRENO"),
    item(442, 78, "RECAUDACIÓN"), item(459, 86, String(ano)),
    item(501, 78, "ESPECTADORES"), item(521, 86, String(ano)),
  ];
  let y = 96;
  for (const [puesto, titulo, dist, fecha, rec, esp] of filas) {
    texts.push(
      item(43, y, String(puesto)),
      item(58, y, titulo),
      item(320, y, dist),
      item(400, y, fecha),
      item(455, y, rec),
      item(530, y, esp),
    );
    y += 11;
  }
  if (conPalabraTotal) texts.push(item(380, y, "TOTAL"));
  texts.push(item(451, y, totalRec), item(526, y, totalEsp));
  texts.push(item(58, y + 12, `(*) Cine Español Acumulado ${ano}`), item(58, y + 24, `Fuente: ${fuente}`));
  return [{ texts, rects: [] }];
}

describe("ICAA cine español", () => {
  it("lee números con puntos, símbolo de euro y signo negativo", () => {
    expect(numeroIcaa("42.104.518 €")).toBe(42_104_518);
    expect(numeroIcaa("-7.753 €")).toBe(-7_753);
    expect(numeroIcaa("6.198.652")).toBe(6_198_652);
    expect(numeroIcaa("texto")).toBeNull();
  });

  it("extrae la fecha de corte de la dirección del PDF cuando la lleva", () => {
    expect(fechaDeEnlaceIcaa("https://www.cultura.gob.es/dam/jcr:abc/acumulado-2026-a-20-diciembre-2026.pdf")).toBe("2026-12-20");
    expect(fechaDeEnlaceIcaa("/dam/jcr:xyz/acumulado-2027-a-3-enero-2027.pdf")).toBe("2027-01-03");
    expect(fechaDeEnlaceIcaa("/dam/jcr:xyz/acumulado-2025.pdf")).toBeNull();
  });

  it("construye cifras, gráficos anuales y tablas a partir de una muestra real de 2026", () => {
    const pages = paginaMuestra({
      ano: 2026,
      fuente: "Rentrak",
      filas: [
        [1, "Bola negra, La", "Elastica", "25/09/2026", "42.104.518 €", "6.198.652"],
        [2, "Torrente, presidente", "Sony", "13/03/2026", "28.136.127 €", "3.788.211"],
        [3, "Tadeo Jones y la lámpara maravillosa", "Paramount Int'l", "26/08/2026", "8.195.400 €", "1.239.140"],
      ],
      totalRec: "135.410.819 €",
      totalEsp: "19.934.778",
    });

    const leido = leerAcumuladoIcaa(pages);
    expect(leido.ano).toBe(2026);
    expect(leido.fuente).toBe("Rentrak");
    expect(leido.totalRecaudacion).toBe(135_410_819);
    expect(leido.totalEspectadores).toBe(19_934_778);
    expect(leido.peliculas).toHaveLength(3);

    const out = cineEspanol(pages, { direccion: "/dam/jcr:abc/acumulado-2026-a-20-diciembre-2026.pdf" });
    expect(out.hasta).toBe("2026-12-20");
    expect(out.cifras).toHaveLength(3);
    expect(out.cifras[0].valor).toBe(19_934_778);
    expect(out.cifras[1].valor).toBe(135.4);
    expect(out.cifras[2].valor).toBe(3);

    expect(out.graficos).toHaveLength(2);
    expect(out.graficos[0].periodos.at(0)).toBe("2016");
    expect(out.graficos[0].periodos.at(-1)).toBe("2026");

    expect(out.tablas).toHaveLength(2);
    expect(out.tablas[0].filas[0][0]).toBe("Bola negra, La");
    expect(out.tablas[0].filas[0][3]).toBe("2026-09-25");
    expect(out.tablas[0].pie).toEqual(["Total cine español", null, "", "", 135_410_819, 19_934_778, 100]);
    expect(out.tablas[1].filas[0][0]).toBe("2026 (acum.)");
    expect(out.tablas[1].filas.at(-1)[0]).toBe("2016");
  });

  it("no se rompe al empezar un año nuevo en enero con pocas películas", () => {
    const pages = paginaMuestra({
      ano: 2027,
      fuente: "Rentrak",
      filas: [[1, "Estreno de enero", "Sony", "01/01/2027", "850.000 €", "120.000"]],
      totalRec: "850.000 €",
      totalEsp: "120.000",
      conPalabraTotal: true,
    });
    const out = cineEspanol(pages, { direccion: "/dam/jcr:xyz/acumulado-2027-a-3-enero-2027.pdf" });
    expect(out.hasta).toBe("2027-01-03");
    expect(out.cifras[0].valor).toBe(120_000);
    expect(out.cifras[2].texto).toContain("película española");
    expect(out.tablas[0].filas).toHaveLength(1);
    expect(out.tablas[1].filas[0][0]).toBe("2027 (acum.)");
    // 2026 aún no está en el histórico: sale sin dato, ni a cero ni saltado.
    expect(out.tablas[1].filas[1]).toEqual(["2026", null, null, null, null, ""]);
    expect(out.graficos[0].periodos.slice(-3)).toEqual(["2025", "2026", "2027"]);
    expect(out.graficos[0].series[0].valores.at(-2)).toBeNull();
  });
});
