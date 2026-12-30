// Lógica pura de la página /cine-espanol (OD-127): lee el PDF acumulado anual del cine español que
// publica el ICAA (elaborado por Rentrak/Comscore) y lo combina con los acumulados anuales cerrados
// de 2016 a 2025 publicados en la misma página oficial.
import { fechaDeEnlaceIcaa, leerAcumuladoIcaa } from "../grabador/icaa.mjs";
import { exige, redondea, suma } from "./caja-comun.mjs";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const coma = (v, d = 2) => v.toFixed(d).replace(".", ",");
const fechaEnPalabras = (iso) => `${Number(iso.slice(8, 10))} de ${MESES[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;
const fechaIso = (dmy) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(dmy ?? "").trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};

/**
 * Acumulados anuales del cine español en territorio español (2016-2025), extraídos de los PDF
 * oficiales enlazados en https://www.cultura.gob.es/cultura/areas/cine/datos/taquilla-espectadores.html
 * (datos elaborados por Comscore/Rentrak con criterio de semanas cinematográficas; no son datos oficiales del ICAA).
 */
export const HISTORICO_ANUAL = [
  { ano: 2016, recaudacion: 109_782_568, espectadores: 18_303_198, titulos: 243, primera: "Un monstruo viene a verme", fichero: "recaudacion-espectadores-cine-espanol-2016.pdf" },
  { ano: 2017, recaudacion: 103_721_266, espectadores: 17_297_886, titulos: 257, primera: "Tadeo Jones 2: El secreto del Rey Midas", fichero: "recaudacion-espectadores-cine-espanol-2017.pdf" },
  { ano: 2018, recaudacion: 103_799_709, espectadores: 17_622_470, titulos: 306, primera: "Campeones", fichero: "recaudaci-n-y-espectadores-cine-espanol-2018-def.pdf" },
  { ano: 2019, recaudacion: 94_115_228, espectadores: 16_050_136, titulos: 304, primera: "Padre no hay mas que uno", fichero: "acumulado-2019-icaa.pdf" },
  { ano: 2020, recaudacion: 43_052_242, espectadores: 7_379_125, titulos: 292, primera: "Padre no hay mas que uno 2: La llegada de la suegra", fichero: "acumulado-2020-icaa-temporal.pdf" },
  { ano: 2021, recaudacion: 42_309_484, espectadores: 7_107_930, titulos: 462, primera: "A todo tren. Destino Asturias", fichero: "acumulado2021-2-enero-2022.pdf" },
  { ano: 2022, recaudacion: 82_715_451, espectadores: 13_806_764, titulos: 498, primera: "Padre no hay mas que uno 3", fichero: "recaudacion-y-espectadores-cine-espanol-2022.pdf" },
  { ano: 2023, recaudacion: 81_528_425, espectadores: 13_197_207, titulos: 568, primera: "Campeonex", fichero: "acumulado-2023.pdf" },
  { ano: 2024, recaudacion: 82_270_231, espectadores: 12_986_185, titulos: 558, primera: "Padre no hay mas que uno 4", fichero: "acumulado-2024.pdf" },
  { ano: 2025, recaudacion: 79_351_796, espectadores: 12_313_318, titulos: 727, primera: "Padre no hay mas que uno 5", fichero: "acumulado-2025.pdf" },
];

/** Determina la fecha de corte (`hasta`) del acumulado a partir de su URL o cabecera Last-Modified. */
function fechaCorte(ano, { direccion, modificado } = {}) {
  const deUrl = fechaDeEnlaceIcaa(direccion);
  if (deUrl) return deUrl;
  if (modificado) {
    const d = new Date(modificado);
    if (!Number.isNaN(d.getTime()) && d.getUTCFullYear() === ano) return d.toISOString().slice(0, 10);
  }
  return String(ano);
}

/** Construye los datos de /cine-espanol a partir de las páginas del PDF acumulado del año en curso. */
export function cineEspanol(pages, opciones = {}) {
  const { ano, fuente, totalRecaudacion, totalEspectadores, peliculas } = leerAcumuladoIcaa(pages);
  exige(totalRecaudacion > 0 && totalEspectadores > 0, "los totales de taquilla del cine español no son positivos");

  const hasta = fechaCorte(ano, opciones);
  const conDia = /^\d{4}-\d{2}-\d{2}$/.test(hasta);
  const corte = conDia ? `hasta el ${fechaEnPalabras(hasta)}` : `en ${ano}`;
  const parcial = conDia && hasta < `${ano}-12-28`;
  const origenDatos = fuente || "Rentrak";

  const ordenadas = [...peliculas].sort((a, b) => b.recaudacion - a.recaudacion || b.espectadores - a.espectadores);
  const precioMedio = totalRecaudacion / totalEspectadores;
  const nTop = Math.min(10, ordenadas.length);
  const cuotaTop = redondea((100 * suma(ordenadas.slice(0, nTop).map((p) => p.recaudacion))) / totalRecaudacion, 1);
  const primeraActual = ordenadas[0]?.titulo ?? "";

  const cifras = [
    {
      valor: totalEspectadores,
      decimales: 0,
      unidad: "",
      texto: `espectadores de cine español ${corte} (acumulado de ${origenDatos})`,
    },
    {
      valor: redondea(totalRecaudacion / 1_000_000, 1),
      decimales: 1,
      unidad: "mill. €",
      texto: `recaudados en taquilla ${corte} (${coma(precioMedio, 2)} € por entrada de media)`,
    },
    {
      valor: peliculas.length,
      decimales: 0,
      unidad: "",
      texto:
        nTop === 1
          ? `película española con recaudación en ${ano}`
          : `películas españolas con recaudación en ${ano} (las ${nTop} primeras suman el ${coma(cuotaTop, 1)} %)`,
    },
  ];

  // Serie anual: años cerrados 2016-2025 + año del acumulado grabado.
  const porAno = new Map(HISTORICO_ANUAL.map((h) => [h.ano, { ...h, parcial: false }]));
  porAno.set(ano, {
    ano,
    recaudacion: totalRecaudacion,
    espectadores: totalEspectadores,
    titulos: peliculas.length,
    primera: primeraActual,
    parcial,
  });
  // Un año cerrado que aún no está en el histórico sale como «sin dato»: no se salta sin decirlo.
  for (let a = Math.min(...porAno.keys()); a < ano; a++) if (!porAno.has(a)) porAno.set(a, { ano: a, recaudacion: null, espectadores: null, titulos: null, primera: "", parcial: false });
  const serieAnual = [...porAno.values()].sort((a, b) => a.ano - b.ano);
  const millones = (v, d) => (v == null ? null : redondea(v / 1_000_000, d));
  const periodos = serieAnual.map((x) => String(x.ano));
  const avisoParcial = parcial ? ` El dato de ${ano} es el acumulado ${corte} y seguirá subiendo cada semana.` : "";

  const graficos = [
    {
      titulo: "Recaudación anual del cine español",
      nota: `Recaudación en salas españolas de películas con participación española en la producción, de ${periodos[0]} a ${periodos.at(-1)} (en millones de euros).${avisoParcial}`,
      periodos,
      unidad: "mill. €",
      decimales: 1,
      desdeCero: true,
      series: [{ nombre: "Recaudación", valores: serieAnual.map((x) => millones(x.recaudacion, 2)) }],
    },
    {
      titulo: "Espectadores anuales del cine español",
      nota: `Entradas vendidas en España para películas españolas, de ${periodos[0]} a ${periodos.at(-1)} (en millones de espectadores).${avisoParcial}`,
      periodos,
      unidad: "mill.",
      decimales: 2,
      desdeCero: true,
      series: [{ nombre: "Espectadores", valores: serieAnual.map((x) => millones(x.espectadores, 2)) }],
    },
  ];

  const limite = Math.min(50, ordenadas.length);
  const top = ordenadas.slice(0, limite);
  const tablaPeliculas = {
    titulo: `Películas con más recaudación (${ano})`,
    nota:
      limite < ordenadas.length
        ? `Las ${limite} películas españolas con mayor recaudación ${corte} (de ${ordenadas.length} títulos en lista), según el acumulado de ${origenDatos} publicado por el ICAA. El total al pie recoge todas las películas del año.`
        : `Todas las películas españolas con recaudación ${corte} (${ordenadas.length} títulos), según el acumulado de ${origenDatos} publicado por el ICAA.`,
    columnas: [
      { id: "pelicula", nombre: "Película", texto: true },
      { id: "puesto", nombre: "Puesto", decimales: 0 },
      { id: "distribuidora", nombre: "Distribuidora", texto: true },
      { id: "estreno", nombre: "Estreno", fecha: true },
      { id: "recaudacion", nombre: "Recaudación", unidad: "€", decimales: 0 },
      { id: "espectadores", nombre: "Espectadores", decimales: 0 },
      { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
    ],
    filas: top.map((p) => [
      p.titulo,
      p.puesto,
      p.distribuidora,
      fechaIso(p.estreno),
      p.recaudacion,
      p.espectadores,
      redondea((100 * p.recaudacion) / totalRecaudacion, 1),
    ]),
    pie: ["Total cine español", null, "", "", totalRecaudacion, totalEspectadores, 100],
    orden: "recaudacion",
  };

  const tablaAnos = {
    titulo: "Año a año",
    nota: `Recaudación y espectadores del cine español en territorio español según los acumulados anuales publicados por el ICAA (Comscore/Rentrak, criterio de semanas cinematográficas). El dato de ${ano} corresponde al acumulado ${corte}.`,
    columnas: [
      { id: "ano", nombre: "Año", texto: true },
      { id: "recaudacion", nombre: "Recaudación", unidad: "mill. €", decimales: 1 },
      { id: "espectadores", nombre: "Espectadores", decimales: 0 },
      { id: "precio", nombre: "Precio medio", unidad: "€", decimales: 2 },
      { id: "titulos", nombre: "Títulos", decimales: 0 },
      { id: "primera", nombre: "Más taquillera", texto: true },
    ],
    filas: [...serieAnual].reverse().map((x) => [
      x.parcial ? `${x.ano} (acum.)` : String(x.ano),
      millones(x.recaudacion, 1),
      x.espectadores,
      x.espectadores ? redondea(x.recaudacion / x.espectadores, 2) : null,
      x.titulos,
      x.primera,
    ]),
  };

  return {
    hasta,
    cifras,
    graficos,
    tablas: [tablaPeliculas, tablaAnos],
  };
}
