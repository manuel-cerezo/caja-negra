import { FUENTES_EMAL, tablasEmal } from "../grabador/emal.mjs";
import { xlsx } from "../grabador/lectores.mjs";

const COLUMNAS = [
  { id: "lugar", nombre: "Lugar" },
  { id: "renta", nombre: "Renta media", unidad: "€/mes", decimales: 2 },
  { id: "contratos", nombre: "Contratos" },
];

export function alquilerEuskadi(territorios, municipios) {
  const tablas = [...tablasEmal(xlsx(territorios), false), ...tablasEmal(xlsx(municipios), true)];
  const [principal] = tablas;
  const { periodos, registro } = principal;
  if (tablas.some((t) => t.periodos.join() !== periodos.join() || t.registro !== registro)) {
    throw new Error("Los libros de la EMAL corresponden a ediciones distintas");
  }
  const total = principal.lugares.find((lugar) => lugar.codigo === "euskadi");
  const hasta = periodos.at(-1), renta = total?.renta.at(-1), contratos = total?.contratos.at(-1);
  if (!Number.isFinite(renta) || !Number.isInteger(contratos)) throw new Error("Falta el total de Euskadi");
  // En el gráfico van Euskadi y sus tres territorios; los tamaños de municipio, en la tabla.
  const enGrafico = principal.lugares.filter((l) => !/hab\./.test(l.nombre));
  const nota = "Contratos de vivienda habitual colectiva por trimestre de inicio, según las fianzas depositadas.";
  return {
    slug: "alquiler-euskadi", fuentes: FUENTES_EMAL, hasta, registro,
    cifras: [
      { valor: renta, decimales: 2, unidad: "€/mes", texto: "de renta media en Euskadi" },
      { valor: contratos, decimales: 0, unidad: "contratos", texto: "con fianza depositada en Euskadi" },
    ],
    graficos: [
      { titulo: "Renta mensual media", nota, periodos, unidad: "€/mes", decimales: 2, series: enGrafico.map((l) => ({ nombre: l.nombre, valores: l.renta })) },
      { titulo: "Contratos con fianza", nota, periodos, unidad: "contratos", decimales: 0, desdeCero: true, series: enGrafico.map((l) => ({ nombre: l.nombre, valores: l.contratos.map((v) => typeof v === "number" ? v : null) })) },
    ],
    tablas: tablas.map(({ id, titulo, lugares }) => ({
      titulo,
      nota: id === "municipios" ? "La EMAL publica este desglose trimestral para municipios de más de 20.000 habitantes. La serie histórica distingue Galdakao con y sin Usansolo." : "Último trimestre publicado. «<5» indica un recuento inferior a cinco y «sin dato», un dato sin publicar.",
      columnas: COLUMNAS, orden: "renta",
      filas: lugares.filter((l) => l.codigo !== "euskadi" && (l.renta.at(-1) !== null || l.contratos.at(-1) !== null)).map((l) => [l.nombre, l.renta.at(-1), l.contratos.at(-1)]),
    })),
  };
}
