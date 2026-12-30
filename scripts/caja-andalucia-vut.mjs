// Lógica pura de la página /andalucia-viviendas-turisticas (OD-139): lee el CSV reducido de
// recuentos municipales de viviendas de uso turístico de Andalucía (OpenRTA, Junta de Andalucía)
// y genera cifras, desglose provincial, ranking y tabla completa por municipio.
import { leerViviendasTuristicasAndalucia } from "../grabador/andalucia-vut.mjs";
import { construirPaginaVut } from "./caja-vut.mjs";

const MINUSCULAS = new Set(["a", "de", "del", "el", "en", "la", "las", "los", "y"]);

function capitalizarSegmento(segmento, esPrimera) {
  const baja = segmento.toLowerCase();
  if (!baja) return "";
  if (!esPrimera && MINUSCULAS.has(baja)) return baja;
  return baja[0].toUpperCase() + baja.slice(1);
}

function capitalizarPalabra(palabra, esPrimera) {
  if (palabra.includes("-")) {
    return palabra
      .split("-")
      .map((parte, i) => capitalizarSegmento(parte, esPrimera || i > 0))
      .join("-");
  }
  return capitalizarSegmento(palabra, esPrimera);
}

/** Formatea nombres en mayúsculas de OpenRTA («LINEA DE LA CONCEPCION, LA» → «La Linea de la Concepcion»). */
export function nombreAndaluz(texto) {
  let limpio = String(texto ?? "").replace(/\s+/g, " ").trim();
  limpio = limpio.replace(/^(.+?)\s*,\s*(el|la|los|las)$/i, "$2 $1");
  return limpio
    .split(" ")
    .filter(Boolean)
    .map((p, i) => capitalizarPalabra(p, i === 0))
    .join(" ");
}

/** Construye los datos de /andalucia-viviendas-turisticas a partir del CSV reducido del grabador. */
export function viviendasTuristicasAndalucia(bytes, opciones = {}) {
  return construirPaginaVut(bytes, opciones, {
    leer: leerViviendasTuristicasAndalucia,
    formatearNombre: nombreAndaluz,
    territorio: "Andalucía",
    enTerritorio: "en Andalucía",
    registro: "el Registro de Turismo de Andalucía",
    etiquetaFecha: "de Andalucía",
  });
}
