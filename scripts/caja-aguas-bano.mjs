// Lógica pura de la página /aguas-de-bano (OD-63): convierte el extracto reducido del Informe
// Nacional de Calidad de Aguas de Baño (Ministerio de Sanidad) en cifras, evolución histórica
// (2008–2025 en censo y 2015–2025 en calificación), desglose por comunidad y provincia, y tabla
// completa de los puntos de muestreo con buscador y filtros.
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  CATEGORIAS_CALIDAD,
  FUENTE_AGUAS_BANO,
  leerAguasBanoGrabado,
  nombreProvinciaDe,
  reducirAguasBano,
} from "../grabador/aguas-bano.mjs";
import { agrupa, exige, redondea, suma } from "./caja-comun.mjs";

export const SLUG_AGUAS_BANO = "aguas-de-bano";

const fmtInt = (n) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0, useGrouping: "always" }).format(n);
const TIPO_ETIQUETA = { M: "Marítima", C: "Continental" };

function contarCategorias(lista) {
  const rec = Object.fromEntries(CATEGORIAS_CALIDAD.map((c) => [c, 0]));
  for (const p of lista) rec[p.calidad]++;
  return CATEGORIAS_CALIDAD.map((c) => rec[c]);
}

export function aguasDeBano(bytes) {
  const datos = leerAguasBanoGrabado(bytes);
  const ano = datos.temporada;

  const totalZonasM = suma(datos.zonasPorProvincia.map((z) => z.maritimas));
  const totalZonasC = suma(datos.zonasPorProvincia.map((z) => z.continentales));
  const totalZonas = totalZonasM + totalZonasC;

  const puntosM = datos.puntos.filter((p) => p.tipo === "M");
  const puntosC = datos.puntos.filter((p) => p.tipo === "C");
  const catsM = contarCategorias(puntosM);
  const catsC = contarCategorias(puntosC);
  const catsTot = catsM.map((v, i) => v + catsC[i]);
  const totalPuntos = datos.puntos.length;
  exige(totalPuntos > 0 && totalZonas > 0, "el extracto de aguas de baño está vacío");

  const pct = (parte, total) => (total > 0 ? redondea((100 * parte) / total, 1) : null);
  const pctExc = pct(catsTot[0], totalPuntos);

  // Evolución porcentual de calidad excelente (2015–último año)
  const anosClas = datos.evolucionClasificacion.map((e) => String(e.ano));
  const pctSerie = (vec) => {
    const t = suma(vec);
    return t > 0 ? redondea((100 * vec[0]) / t, 1) : null;
  };

  // Evolución del censo (2008–último año)
  const anosCenso = datos.evolucionCenso.map((e) => String(e.ano));

  // Zonas de baño por CCAA y provincia
  const zbPorCcaa = new Map();
  const zbPorProv = new Map();
  for (const z of datos.zonasPorProvincia) {
    const tot = z.maritimas + z.continentales;
    zbPorCcaa.set(z.ccaa, (zbPorCcaa.get(z.ccaa) ?? 0) + tot);
    zbPorProv.set(z.provCodigo, { ccaa: z.ccaa, zonas: tot });
  }

  // Tabla por comunidad autónoma
  const porCcaa = [...agrupa(datos.puntos, (p) => p.ccaa)]
    .map(([ccaa, lista]) => {
      const cats = contarCategorias(lista);
      const zonas = zbPorCcaa.get(ccaa) ?? 0;
      return [ccaa, zonas, lista.length, ...cats, pct(cats[0], lista.length)];
    })
    .sort((a, b) => b[2] - a[2] || a[0].localeCompare(b[0], "es"));

  // Tabla por provincia
  const porProv = [...agrupa(datos.puntos, (p) => p.provCodigo)]
    .map(([cod, lista]) => {
      const cats = contarCategorias(lista);
      const info = zbPorProv.get(cod);
      const nombre = nombreProvinciaDe(cod);
      exige(nombre && info, `falta información de zonas de baño para la provincia ${cod}`);
      return [nombre, info.ccaa, info.zonas, lista.length, ...cats];
    })
    .sort((a, b) => b[3] - a[3] || a[0].localeCompare(b[0], "es"));

  // Tabla completa de puntos de muestreo (con buscador por punto, municipio, provincia y código)
  const filasPuntos = [...datos.puntos]
    .map((p) => [
      p.nombre,
      p.municipio,
      nombreProvinciaDe(p.provCodigo),
      TIPO_ETIQUETA[p.tipo],
      p.calidad,
      p.codigo,
    ])
    .sort((a, b) =>
      a[2].localeCompare(b[2], "es") ||
      a[1].localeCompare(b[1], "es") ||
      a[0].localeCompare(b[0], "es"),
    );

  return {
    hasta: String(ano),
    ...(datos.fechaInforme ? { actualizado: datos.fechaInforme } : {}),
    cifras: [
      {
        valor: pctExc,
        decimales: 1,
        unidad: "%",
        texto: `de los ${fmtInt(totalPuntos)} puntos de muestreo en ${ano} tienen calidad excelente (${fmtInt(catsTot[0])} puntos)`,
      },
      {
        valor: totalZonas,
        decimales: 0,
        unidad: "",
        texto: `zonas de baño censadas (${fmtInt(totalZonasM)} marítimas y ${fmtInt(totalZonasC)} continentales)`,
      },
      {
        valor: catsTot[3],
        decimales: 0,
        unidad: "",
        texto: `puntos con calidad insuficiente (${catsM[3]} marítimos y ${catsC[3]} continentales) y ${catsTot[4]} sin calificar`,
      },
    ],
    graficos: [
      {
        titulo: "Calidad excelente, marítimas y continentales",
        nota: "Porcentaje de puntos de muestreo clasificados como «Excelente» en cada temporada (criterio del RD 1341/2007, cuatro temporadas).",
        periodos: anosClas,
        unidad: "%",
        decimales: 1,
        desdeCero: true,
        series: [
          { nombre: "Total", valores: datos.evolucionClasificacion.map((e) => pctSerie(e.total)) },
          { nombre: "Aguas marítimas", valores: datos.evolucionClasificacion.map((e) => pctSerie(e.maritimas)) },
          { nombre: "Aguas continentales", valores: datos.evolucionClasificacion.map((e) => pctSerie(e.continentales)) },
        ],
      },
      {
        titulo: "Puntos insuficientes, suficientes y sin calificar",
        nota: "Evolución del número de puntos de muestreo en las tres categorías más bajas o sin calificación oficial.",
        periodos: anosClas,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Insuficiente", valores: datos.evolucionClasificacion.map((e) => e.total[3]) },
          { nombre: "Suficiente", valores: datos.evolucionClasificacion.map((e) => e.total[2]) },
          { nombre: "Sin calificar", valores: datos.evolucionClasificacion.map((e) => e.total[4]) },
        ],
      },
      {
        titulo: "Zonas de baño y puntos de muestreo censados",
        nota: "Una misma zona de baño puede tener varios puntos de muestreo. La calificación sanitaria se asigna a cada punto de muestreo.",
        periodos: anosCenso,
        unidad: "",
        decimales: 0,
        desdeCero: false,
        series: [
          { nombre: "Puntos de muestreo", valores: datos.evolucionCenso.map((e) => e.puntosTotal) },
          { nombre: "Zonas de baño", valores: datos.evolucionCenso.map((e) => e.zonasTotal) },
        ],
      },
    ],
    tablas: [
      {
        titulo: `Resumen por tipo de agua (${ano})`,
        nota: "Zonas de baño censadas y puntos de muestreo según su calificación oficial. Las sumas coinciden con las tablas 1, 9 y 39 del informe.",
        columnas: [
          { id: "tipo", nombre: "Tipo de agua" },
          { id: "zonas", nombre: "Zonas" },
          { id: "puntos", nombre: "Puntos" },
          { id: "excelente", nombre: "Excelente" },
          { id: "buena", nombre: "Buena" },
          { id: "suficiente", nombre: "Suficiente" },
          { id: "insuficiente", nombre: "Insuficiente" },
          { id: "sinCalificar", nombre: "Sin calificar" },
          { id: "pctExc", nombre: "% exc.", unidad: "%", decimales: 1 },
        ],
        filas: [
          ["Aguas marítimas", totalZonasM, puntosM.length, ...catsM, pct(catsM[0], puntosM.length)],
          ["Aguas continentales", totalZonasC, puntosC.length, ...catsC, pct(catsC[0], puntosC.length)],
        ],
        pie: ["Total", totalZonas, totalPuntos, ...catsTot, pctExc],
      },
      {
        titulo: `Por comunidad autónoma (${ano})`,
        nota: "Zonas de baño censadas y puntos de muestreo por comunidad y ciudad autónoma (tablas 1, 9, 37 y 38 del informe).",
        columnas: [
          { id: "ccaa", nombre: "Comunidad" },
          { id: "zonas", nombre: "Zonas" },
          { id: "puntos", nombre: "Puntos" },
          { id: "excelente", nombre: "Excelente" },
          { id: "buena", nombre: "Buena" },
          { id: "suficiente", nombre: "Suficiente" },
          { id: "insuficiente", nombre: "Insuficiente" },
          { id: "sinCalificar", nombre: "Sin calificar" },
          { id: "pctExc", nombre: "% exc.", unidad: "%", decimales: 1 },
        ],
        filas: porCcaa,
        pie: ["España", totalZonas, totalPuntos, ...catsTot, pctExc],
        orden: "puntos",
      },
      {
        titulo: `Por provincia (${ano})`,
        nota: `Las ${porProv.length} provincias y ciudades autónomas con zonas de baño censadas en ${ano}.`,
        columnas: [
          { id: "provincia", nombre: "Provincia" },
          { id: "ccaa", nombre: "Comunidad", texto: true },
          { id: "zonas", nombre: "Zonas" },
          { id: "puntos", nombre: "Puntos" },
          { id: "excelente", nombre: "Excelente" },
          { id: "buena", nombre: "Buena" },
          { id: "suficiente", nombre: "Suficiente" },
          { id: "insuficiente", nombre: "Insuficiente" },
          { id: "sinCalificar", nombre: "Sin calificar" },
        ],
        filas: porProv,
        pie: ["España", `${porProv.length} provincias`, totalZonas, totalPuntos, ...catsTot],
        orden: "puntos",
      },
      {
        titulo: `Todos los puntos de muestreo (${ano})`,
        nota: `Los ${fmtInt(totalPuntos)} puntos de muestreo del Anexo I del informe oficial. Busca por punto, municipio, provincia o código europeo, o filtra por provincia, tipo de agua y calificación.`,
        columnas: [
          { id: "punto", nombre: "Punto de muestreo", texto: true },
          { id: "municipio", nombre: "Municipio", texto: true },
          { id: "provincia", nombre: "Provincia", texto: true },
          { id: "tipo", nombre: "Tipo", texto: true },
          { id: "calidad", nombre: "Calificación", texto: true },
          { id: "codigo", nombre: "Código europeo", texto: true },
        ],
        filas: filasPuntos,
        buscarEn: [0, 1, 2, 5],
        filtros: [2, 3, 4],
      },
    ],
  };
}

// Generación reproducible a partir del extracto JSON o de un PDF leído en memoria.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [entrada, salidaExtracto] = process.argv.slice(2);
  if (!entrada) throw new Error("Uso: node scripts/caja-aguas-bano.mjs <extracto.json | informe.pdf> [extracto-salida.json]");
  const bruto = await readFile(entrada);
  const bytesExtracto = bruto.subarray(0, 5).toString("latin1") === "%PDF-"
    ? Buffer.from(await reducirAguasBano(bruto), "utf8")
    : bruto;
  if (salidaExtracto) await writeFile(salidaExtracto, bytesExtracto);
  const pagina = { slug: SLUG_AGUAS_BANO, fuentes: [FUENTE_AGUAS_BANO], ...aguasDeBano(bytesExtracto) };
  await writeFile(new URL(`../public/data/caja/${SLUG_AGUAS_BANO}.json`, import.meta.url), `${JSON.stringify(pagina)}\n`);
  console.log(`${SLUG_AGUAS_BANO}: temporada ${pagina.hasta}, ${pagina.tablas[3].filas.length} puntos de muestreo`);
}
