// Lógica pura de la página /valencia-viviendas-turisticas (OD-138): lee el CSV reducido de
// recuentos municipales de viviendas de uso turístico de la Comunitat Valenciana (Generalitat
// Valenciana) y genera cifras, desglose provincial, ranking y tabla completa por municipio.
import { leerViviendasTuristicasGva } from "../grabador/gva-vut.mjs";
import { construirPaginaVut } from "./caja-vut.mjs";

const MINUSCULAS = new Set(["a", "de", "del", "el", "els", "en", "i", "la", "las", "les", "los", "y"]);

function capitalizarPalabra(palabra, esPrimera) {
  const baja = palabra.toLowerCase();
  if (/^[dl]['’].+/.test(baja)) {
    const prefijo = esPrimera ? baja[0].toUpperCase() : baja[0];
    const resto = baja.slice(2);
    if (resto === "en") return `${prefijo}'en`; // «Canet d'en Berenguer»
    return `${prefijo}'${resto[0].toUpperCase()}${resto.slice(1)}`;
  }
  if (!esPrimera && MINUSCULAS.has(baja)) return baja;
  return baja[0].toUpperCase() + baja.slice(1);
}

function formatearTramo(tramo) {
  let limpio = tramo.replace(/\s+/g, " ").trim();
  // «ALFÀS DEL PI, L'» → «L'ALFÀS DEL PI»; «VILA JOIOSA, LA» → «LA VILA JOIOSA»
  limpio = limpio.replace(/^(.+?)\s*,\s*(l['’]|el|la|los|las|els|les)$/i, (_, base, art) =>
    /['’]$/.test(art) ? `${art}${base}` : `${art} ${base}`,
  );
  const palabras = limpio.split(" ").filter(Boolean);
  return palabras.map((p, i) => capitalizarPalabra(p, i === 0)).join(" ");
}

/** Formatea nombres en mayúsculas de la GVA respetando formas bilingües («ALACANT/ALICANTE» → «Alacant / Alicante»). */
export function nombreValenciano(texto) {
  return String(texto ?? "")
    .split("/")
    .map(formatearTramo)
    .filter(Boolean)
    .join(" / ");
}

/** Construye los datos de /valencia-viviendas-turisticas a partir del CSV reducido del grabador. */
export function viviendasTuristicasValencia(bytes, opciones = {}) {
  return construirPaginaVut(bytes, opciones, {
    leer: leerViviendasTuristicasGva,
    formatearNombre: nombreValenciano,
    territorio: "Comunitat Valenciana",
    enTerritorio: "en la Comunitat Valenciana",
    registro: "el Registro de Turismo",
    etiquetaFecha: "de la Comunitat Valenciana",
  });
}
