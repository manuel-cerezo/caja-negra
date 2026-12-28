import { expect, it } from "vitest";
import type { GraficoPagina } from "./api/caja";
import { conLoNuevo } from "./historia";

const grafico: GraficoPagina = { titulo: "t", nota: "", unidad: "", decimales: 0, periodos: ["2025-11", "2025-12"], series: [{ nombre: "Paro", valores: [1, 2] }] };

it("lo de antes sigue con lo que ya tiene la página, sin repetir meses y con sus cifras", () => {
  const g = conLoNuevo(grafico, { periodos: ["2025-12", "2026-01", "2026-02"], valores: [[9, 3, null]] });
  expect(g.periodos).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  expect(g.series[0].valores).toEqual([1, 9, 3, null]);
  expect(conLoNuevo(grafico, { periodos: [], valores: [[]] })).toBe(grafico);
});
