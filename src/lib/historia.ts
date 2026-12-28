import type { GraficoPagina } from "./api/caja";

/** Las páginas con su propio fichero que además enseñan los años de antes (scripts/actualizar-pasado.mjs). */
export const HISTORIAS = ["paro", "carburantes", "terremotos"] as const;
export type Historia = (typeof HISTORIAS)[number];
export const historiaSlug = (cual: Historia) => `historia-${cual}`;

/** El gráfico de los años de antes, seguido de lo que ya tiene la página: los años de antes no se vuelven a traer. */
export function conLoNuevo(grafico: GraficoPagina, nuevo: { periodos: string[]; valores: (number | null)[][] }): GraficoPagina {
  // En los meses que están en los dos, vale lo de la página, que es lo que enseña en sus cifras.
  const primero = nuevo.periodos[0];
  if (!primero) return grafico;
  const hasta = grafico.periodos.filter((p) => p < primero).length;
  return {
    ...grafico,
    periodos: [...grafico.periodos.slice(0, hasta), ...nuevo.periodos],
    series: grafico.series.map((s, i) => ({ ...s, valores: [...s.valores.slice(0, hasta), ...nuevo.valores[i]] })),
  };
}
