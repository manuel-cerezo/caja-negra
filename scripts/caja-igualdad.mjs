// Cifras mensuales agregadas de violencia contra las mujeres (Ministerio de Igualdad, OD-126):
// llamadas al 016, mujeres víctimas mortales y usuarias de ATENPRO. Junta los extractos grabados
// con el histórico ya publicado, sin descargar nada.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { FUENTE_IGUALDAD, MESES_IGUALDAD, validarResumenIgualdad } from "../grabador/igualdad.mjs";
import { exige } from "./caja-comun.mjs";

export const SLUG_IGUALDAD = "violencia-genero";

const mesLargo = (p) => `${MESES_IGUALDAD[Number(p.slice(5, 7)) - 1]} de ${p.slice(0, 4)}`;
const fechaHttp = (modificado) => {
  if (!modificado) return null;
  if (/^\d{4}-\d\d-\d\d$/.test(modificado)) return modificado;
  const ms = Date.parse(modificado);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
};

/**
 * Construye la página `/violencia-genero` a partir de uno o varios extractos mensuales y,
 * opcionalmente, del JSON ya publicado (que conserva los meses anteriores).
 */
export function violenciaGenero(extractos, { publicada, modificado } = {}) {
  exige(Array.isArray(extractos) && extractos.length > 0, "no hay resúmenes de Igualdad");
  const porMes = new Map();
  for (const anterior of publicada?.mensual ?? []) {
    try { validarResumenIgualdad(anterior); porMes.set(anterior.mes, anterior); } catch { /* se ignora una fila vieja corrupta */ }
  }
  for (const extracto of extractos) {
    validarResumenIgualdad(extracto);
    porMes.set(extracto.mes, extracto);
  }
  const mensual = [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes));
  exige(mensual.length >= 1, "no hay ningún mes válido de Igualdad");
  const ultimo = mensual.at(-1), periodos = mensual.map((m) => m.mes);
  const desde = periodos[0], hasta = ultimo.mes;
  const actualizado = fechaHttp(modificado) ?? publicada?.actualizado;

  const series = (valor) => mensual.map(valor);
  const cifras = [
    { valor: ultimo.llamadas.mes, decimales: 0, unidad: "", texto: "llamadas pertinentes al 016 en el mes" },
    { valor: ultimo.victimas.mes, decimales: 0, unidad: "", texto: "mujeres víctimas mortales por violencia de género en el mes" },
    { valor: ultimo.atenpro.usuariasActivas, decimales: 0, unidad: "", texto: "usuarias activas de ATENPRO a fin de mes" },
  ];
  const graficos = [
    {
      titulo: "Llamadas pertinentes al 016 cada mes",
      nota: "Llamadas pertinentes recibidas o atendidas en el mes, tal como las publica el Ministerio. No incluye correo electrónico, WhatsApp ni chat.",
      periodos, unidad: "llamadas", decimales: 0, desdeCero: true, ejeAnual: true,
      series: [{ nombre: "Llamadas pertinentes al 016", valores: series((m) => m.llamadas.mes) }],
    },
    {
      titulo: "Mujeres víctimas mortales por violencia de género cada mes",
      nota: "Feminicidios en la pareja o expareja confirmados en el mes. El Ministerio solo cuenta casos confirmados: si un caso se confirma más tarde, la cifra de un mes anterior puede cambiar.",
      periodos, unidad: "mujeres", decimales: 0, desdeCero: true, ejeAnual: true,
      series: [{ nombre: "Mujeres víctimas mortales", valores: series((m) => m.victimas.mes) }],
    },
    {
      titulo: "Usuarias activas de ATENPRO a fin de mes",
      nota: "Personas usuarias activas del Servicio Telefónico de Atención y Protección para Víctimas de Violencia contra las Mujeres (ATENPRO) el último día del mes.",
      periodos, unidad: "usuarias", decimales: 0, desdeCero: true, ejeAnual: true,
      series: [{ nombre: "Usuarias activas de ATENPRO", valores: series((m) => m.atenpro.usuariasActivas) }],
    },
  ];
  const filas = [...mensual].reverse();
  const tablas = [
    {
      titulo: "Llamadas al 016, mes a mes",
      nota: "Llamadas pertinentes al 016. El total desde 2007 acumula las llamadas pertinentes desde septiembre de 2007, según el boletín mensual. No incluye los demás canales del 016.",
      columnas: [
        { id: "periodo", nombre: "Mes", texto: true },
        { id: "mes", nombre: "Llamadas del mes", decimales: 0 },
        { id: "total", nombre: "Total desde 2007", decimales: 0 },
      ],
      filas: filas.map((m) => [mesLargo(m.mes), m.llamadas.mes, m.llamadas.desde2007]),
    },
    {
      titulo: "Víctimas mortales por violencia de género, mes a mes",
      nota: "Feminicidios en la pareja o expareja confirmados. «En el año» es el acumulado desde el 1 de enero hasta el mes; «Desde 2003» es el total desde el 1 de enero de 2003. Solo se cuentan casos confirmados: si uno se confirma después, la cifra de un mes anterior puede cambiar y por eso los acumulados pueden no ser la suma exacta de los meses publicados antes.",
      columnas: [
        { id: "periodo", nombre: "Mes", texto: true },
        { id: "mes", nombre: "Víctimas del mes", decimales: 0 },
        { id: "ano", nombre: "En el año", decimales: 0 },
        { id: "total", nombre: "Desde 2003", decimales: 0 },
      ],
      filas: filas.map((m) => [mesLargo(m.mes), m.victimas.mes, m.victimas.ano, m.victimas.desde2003]),
    },
    {
      titulo: "ATENPRO, mes a mes",
      nota: "Usuarias activas el último día del mes, altas y bajas registradas en el mes y total de altas desde 2005. El total de altas desde 2005 es el que publica cada boletín y puede no coincidir con la suma de las altas mensuales si el Ministerio actualiza su serie histórica. Desde el 16 de enero de 2024 el servicio atiende a víctimas de todas las formas de violencia contra las mujeres y, según la nota del boletín, desde febrero de 2024 los datos estadísticos incluyen todas esas formas.",
      columnas: [
        { id: "periodo", nombre: "Mes", texto: true },
        { id: "activas", nombre: "Usuarias activas", decimales: 0 },
        { id: "altas", nombre: "Altas del mes", decimales: 0 },
        { id: "bajas", nombre: "Bajas del mes", decimales: 0 },
        { id: "total", nombre: "Altas desde 2005", decimales: 0 },
      ],
      filas: filas.map((m) => [mesLargo(m.mes), m.atenpro.usuariasActivas, m.atenpro.altasMes, m.atenpro.bajasMes, m.atenpro.altasDesde2005]),
    },
  ];

  return {
    slug: SLUG_IGUALDAD,
    fuentes: [FUENTE_IGUALDAD],
    hasta,
    ...(actualizado ? { actualizado } : {}),
    cifras,
    graficos,
    tablas,
    // Serie desde la que empieza la historia disponible (los últimos 24 resúmenes enlazados al crear la página).
    desde,
    mensual,
  };
}

// Carga inicial reproducible desde una carpeta de extractos JSON ya reducidos (sin acceso de red).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [carpeta, fechaActualizacion] = process.argv.slice(2);
  if (!carpeta) throw new Error("Uso: node scripts/caja-igualdad.mjs <carpeta de extractos> [YYYY-MM-DD]");
  const ficheros = (await readdir(carpeta)).filter((f) => /^20\d\d-\d\d\.json$/.test(f)).sort();
  const extractos = [];
  for (const f of ficheros) extractos.push(JSON.parse(await readFile(join(carpeta, f), "utf8")));
  const pagina = { slug: SLUG_IGUALDAD, fuentes: [FUENTE_IGUALDAD], ...violenciaGenero(extractos, { modificado: fechaActualizacion }) };
  await writeFile(new URL(`../public/data/caja/${SLUG_IGUALDAD}.json`, import.meta.url), `${JSON.stringify(pagina)}\n`);
  console.log(`${extractos.length} resúmenes de Igualdad, de ${pagina.desde} a ${pagina.hasta}`);
}
