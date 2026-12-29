import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leerPcAxis, universidades } from "./caja-universidades.mjs";
import { problemaPagina } from "./caja.mjs";

const lee = (slug) => JSON.parse(readFileSync(`public/data/caja/${slug}.json`, "utf8"));

/** Construye un fichero PC-Axis mínimo con la misma forma que las tablas HIST_SUE del SIIU. */
function pxSiiu({ cursos, provisionales = [], univs, ramas, valores, notaExtra = "", fecha = "20261007" }) {
  const niveles = ["Total"];
  const sexos = ["Ambos sexos", "Mujeres"];
  const datos = [];
  for (const u of univs) {
    for (const n of niveles) {
      for (const s of sexos) {
        for (const r of ramas) {
          for (const p of cursos) {
            const v = valores({ u, n, s, r, p });
            datos.push(v == null ? '".."' : `${v}.0`);
          }
        }
      }
    }
  }
  const notaProv = provisionales.map((p) => `1) ~'Periodo,${p}'~Datos provisionales`).join("#");
  const nota = [notaExtra, notaProv].filter(Boolean).join("#");
  return Buffer.from(
    [
      'CHARSET="ANSI";',
      `CREATION-DATE="${fecha}";`,
      ...(nota ? [`NOTE="${nota}";`] : []),
      'STUB="Universidad","Nivel académico","Sexo";',
      'HEADING="Rama de enseñanza","Periodo";',
      `VALUES("Universidad")=${univs.map((x) => `"${x}"`).join(",")};`,
      `VALUES("Nivel académico")=${niveles.map((x) => `"${x}"`).join(",")};`,
      `VALUES("Sexo")=${sexos.map((x) => `"${x}"`).join(",")};`,
      `VALUES("Rama de enseñanza")=${ramas.map((x) => `"${x}"`).join(",")};`,
      `VALUES("Periodo")=${cursos.map((x) => `"${x}"`).join(",")};`,
      `DATA=\n${datos.join(" ")};`,
    ].join("\n"),
    "latin1",
  );
}

describe("SIIU en PC-Axis", () => {
  const ramas = ["Total", "Ciencias Sociales y Jurídicas", "Ingeniería y Arquitectura", "Artes y Humanidades", "Ciencias de la Salud", "Ciencias"];
  const cursos = Array.from({ length: 22 }, (_, i) => `${2004 + i}-${2005 + i}`).reverse(); // 2025-2026 .. 2004-2005
  const pubs = Array.from({ length: 30 }, (_, i) => `Pública ${i + 1}`);
  const privs = [...Array.from({ length: 20 }, (_, i) => `Privada ${i + 1}`), "Hespérides"];
  const univs = ["Total", "Total Públicas", ...pubs, "Total Privadas", ...privs, "No consta"];

  it("lee valores, fecha, avisos de avance y nunca convierte un hueco en cero", () => {
    const buf = pxSiiu({
      cursos: ["2025-2026", "2024-2025"],
      provisionales: ["2025-2026"],
      univs: ["Total", "Hespérides"],
      ramas: ["Total"],
      valores: ({ u, s, p }) => (u === "Hespérides" ? null : s === "Mujeres" ? 60 : p === "2025-2026" ? 100 : 90),
    });
    const cubo = leerPcAxis(buf);
    expect(cubo.fecha).toBe("2026-10-07");
    expect([...cubo.provisionales]).toEqual(["2025-2026"]);
    expect(cubo.valor({ Universidad: "Total", "Nivel académico": "Total", Sexo: "Ambos sexos", "Rama de enseñanza": "Total", Periodo: "2025-2026" })).toBe(100);
    expect(cubo.valor({ Universidad: "Hespérides", "Nivel académico": "Total", Sexo: "Ambos sexos", "Rama de enseñanza": "Total", Periodo: "2025-2026" })).toBeNull();
  });

  it("separa avance y definitivo, suma «No consta» al total nacional y deja sin dato a quien no reporta", () => {
    const mat = pxSiiu({
      cursos,
      provisionales: ["2025-2026"],
      univs,
      ramas,
      valores: ({ u, s, r, p }) => {
        if (u === "Hespérides") return null;
        if (u === "No consta") return p === "2004-2005" && r === "Total" && s === "Ambos sexos" ? 500 : null;
        const factor = p === "2025-2026" ? 2 : 1;
        const pesoRama = r === "Total" ? 15 : ramas.indexOf(r); // 1+2+3+4+5 = 15
        const base = u === "Total" ? 50 * pesoRama * factor
          : u === "Total Públicas" ? 30 * pesoRama * factor
          : u === "Total Privadas" ? 20 * pesoRama * factor
          : pesoRama * factor;
        return s === "Mujeres" ? Math.round(base * 0.6) : base;
      },
    });
    const egr = pxSiiu({
      cursos: cursos.slice(1), // hasta 2024-2025
      univs,
      ramas,
      valores: ({ u, s, r }) => {
        if (u === "Hespérides" || u === "No consta") return null;
        const pesoRama = r === "Total" ? 15 : ramas.indexOf(r);
        const base = u === "Total" ? 50 * pesoRama
          : u === "Total Públicas" ? 30 * pesoRama
          : u === "Total Privadas" ? 20 * pesoRama
          : pesoRama;
        return s === "Mujeres" ? Math.round(base * 0.5) : base;
      },
    });

    const pagina = universidades(mat, egr);
    expect(pagina.hasta).toBe("2025-2026");
    expect(pagina.actualizado).toBe("2026-10-07");
    expect(pagina.cifras.map((c) => [c.valor, c.texto])).toEqual([
      [1500, "estudiantes matriculados en 2025-2026 (avance)"],
      [750, "egresados en 2024-2025, último curso definitivo"],
      [60, "estudian en universidades públicas (2025-2026)"],
    ]);
    // Egresados de 2025-2026 es null (no 0), y 2004-2005 incluye «No consta» (+500).
    expect(pagina.graficos[0].series[1].valores.at(-1)).toBeNull();
    expect(pagina.graficos[0].series[0].valores[0]).toBe(1250);
    // Ramas y universidades conservan avance y definitivo por separado.
    const [porRama, porUniv, porCurso] = pagina.tablas;
    expect(porRama.columnas.map((c) => c.nombre)).toEqual(["Rama", "2025-2026 (avance)", "2024-2025 (definitivo)", "Egresados 2024-2025", "Mujeres"]);
    expect(porUniv.filas.find((f) => f[0] === "Hespérides")).toEqual(["Hespérides", "Privada", null, null, null]);
    expect(porCurso.filas[0]).toEqual(["2025-2026", "Avance", 1500, 900, 600, null]);
    expect(porCurso.filas[1]).toEqual(["2024-2025", "Definitivo", 750, 450, 300, 750]);
    expect(problemaPagina({ slug: "universidades", fuentes: ["siiu-matriculados", "siiu-egresados"], ...pagina }, null)).toBeNull();
  });

  it("falla si las universidades no cuadran con el total", () => {
    const mat = pxSiiu({
      cursos,
      univs,
      ramas,
      valores: ({ u, r }) => (u === "Total" ? 9999 : u === "Total Públicas" ? 10 : u === "Total Privadas" ? 10 : r === "Total" ? 1 : 0),
    });
    expect(() => universidades(mat, mat)).toThrow(/no suman el total/);
  });
});

describe("la página publicada de universidades", () => {
  it("tiene serie desde 1985-1986, ramas, universidades y avance de 2025-2026", () => {
    const p = lee("universidades");
    expect(p.hasta).toBe("2025-2026");
    expect(p.actualizado).toBe("2026-10-07");
    expect(p.cifras[0].valor).toBe(1_891_286);
    expect(p.cifras[1].valor).toBe(406_822);
    expect(p.graficos).toHaveLength(3);
    expect(p.graficos[0].periodos[0]).toBe("1985-1986");
    expect(p.graficos[0].periodos.at(-1)).toBe("2025-2026");
    expect(p.graficos[0].series[1].valores.at(-1)).toBeNull();
    expect(p.tablas[0].filas).toHaveLength(5);
    expect(p.tablas[1].filas.length).toBeGreaterThan(90);
    // Hespérides no facilitó datos en 2024-2025 ni 2025-2026: debe salir como null, nunca como 0.
    expect(p.tablas[1].filas.find((f) => f[0] === "Hespérides")).toEqual(["Hespérides", "Privada", null, null, null]);
    expect(p.tablas[2].filas[0][1]).toBe("Avance");
    expect(p.tablas[2].filas[1][1]).toBe("Definitivo");
    expect(problemaPagina(p, p)).toBeNull();
  });
});
