// Lógica pura de la página /valencia-viviendas-turisticas (OD-138): lee el CSV reducido de
// recuentos municipales de viviendas de uso turístico de la Comunitat Valenciana (Generalitat
// Valenciana) y genera cifras, desglose provincial, ranking y tabla completa por municipio.
import { leerViviendasTuristicasGva } from "../grabador/gva-vut.mjs";
import { agrupa, exige, redondea, suma } from "./caja-comun.mjs";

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

function fechaCorte(modificado, noche) {
  if (modificado) {
    const ms = Date.parse(modificado);
    if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10);
  }
  if (noche && /^\d{4}-\d{2}-\d{2}$/.test(noche)) return noche;
  throw new Error("falta la fecha de corte de las viviendas turísticas de la Comunitat Valenciana");
}

function mediaPlazas(plazas, viviendas, sinPlazas) {
  const conDato = viviendas - sinPlazas;
  return conDato > 0 ? redondea(plazas / conDato, 1) : null;
}

/** Construye los datos de /valencia-viviendas-turisticas a partir del CSV reducido del grabador. */
export function viviendasTuristicasValencia(bytes, { modificado, noche, historial } = {}) {
  const filas = leerViviendasTuristicasGva(bytes);
  const hasta = fechaCorte(modificado, noche);

  const totalViviendas = suma(filas.map((f) => f.viviendas));
  const totalPlazas = suma(filas.map((f) => f.plazas));
  const totalSinPlazas = suma(filas.map((f) => f.sinPlazas));
  exige(totalViviendas > 0, "el recuento de viviendas turísticas está vacío");

  const mediaTotal = mediaPlazas(totalPlazas, totalViviendas, totalSinPlazas);

  const porProvincia = [...agrupa(filas, (f) => f.codProvincia).values()]
    .map((grupo) => {
      const viviendas = suma(grupo.map((f) => f.viviendas));
      const plazas = suma(grupo.map((f) => f.plazas));
      const sinPlazas = suma(grupo.map((f) => f.sinPlazas));
      return {
        codigo: grupo[0].codProvincia,
        nombre: nombreValenciano(grupo[0].provincia),
        viviendas,
        peso: redondea((100 * viviendas) / totalViviendas, 1),
        plazas,
        media: mediaPlazas(plazas, viviendas, sinPlazas),
        municipios: grupo.length,
      };
    })
    .sort((a, b) => b.viviendas - a.viviendas || a.nombre.localeCompare(b.nombre, "es"));

  const municipios = filas
    .map((f) => ({
      codigo: `${f.codProvincia}${f.codMunicipio}`,
      nombre: nombreValenciano(f.municipio),
      provincia: nombreValenciano(f.provincia),
      viviendas: f.viviendas,
      peso1: redondea((100 * f.viviendas) / totalViviendas, 1),
      peso2: redondea((100 * f.viviendas) / totalViviendas, 2),
      plazas: f.plazas,
      media: mediaPlazas(f.plazas, f.viviendas, f.sinPlazas),
    }))
    .sort((a, b) => b.viviendas - a.viviendas || b.plazas - a.plazas || a.nombre.localeCompare(b.nombre, "es"));

  const top = municipios[0];
  const top15 = municipios.slice(0, 15);

  // La evolución histórica solo se dibuja con días realmente grabados por la caja negra (nunca con fecha_alta).
  const graficos = [];
  if (Array.isArray(historial) && historial.length >= 2) {
    const porDia = new Map();
    for (const h of historial) {
      if (!h?.bytes) continue;
      const diaFilas = leerViviendasTuristicasGva(h.bytes);
      const provs = new Map();
      for (const f of diaFilas) {
        const nom = nombreValenciano(f.provincia);
        provs.set(nom, (provs.get(nom) ?? 0) + f.viviendas);
      }
      porDia.set(fechaCorte(h.modificado, h.noche), { total: suma(diaFilas.map((f) => f.viviendas)), provs });
    }
    const periodos = [...porDia.keys()].sort();
    if (periodos.length >= 2) {
      graficos.push({
        titulo: "Evolución de viviendas inscritas",
        nota: "Total y por provincia. Un punto por cada recuento distinto que ha guardado la caja negra.",
        periodos,
        unidad: "",
        decimales: 0,
        desdeCero: false,
        series: [
          { nombre: "Comunitat Valenciana", valores: periodos.map((p) => porDia.get(p).total) },
          ...porProvincia.map((pr) => ({
            nombre: pr.nombre,
            valores: periodos.map((p) => porDia.get(p).provs.get(pr.nombre) ?? null),
          })),
        ],
      });
    }
  }

  return {
    hasta,
    cifras: [
      { valor: totalViviendas, decimales: 0, unidad: "", texto: "viviendas de uso turístico inscritas en la Comunitat Valenciana" },
      { valor: totalPlazas, decimales: 0, unidad: "", texto: "plazas en total, según el registro" },
      { valor: municipios.length, decimales: 0, unidad: "", texto: "municipios con alguna vivienda inscrita" },
      { valor: top.viviendas, decimales: 0, unidad: "", texto: `en ${top.nombre}, el municipio con más viviendas` },
    ],
    graficos,
    tablas: [
      {
        titulo: "Por provincia",
        nota: "Viviendas de uso turístico inscritas, peso sobre el total autonómico, plazas y municipios con al menos una vivienda.",
        columnas: [
          { id: "provincia", nombre: "Provincia" },
          { id: "viviendas", nombre: "Viviendas" },
          { id: "peso", nombre: "Del total", unidad: "%", decimales: 1 },
          { id: "plazas", nombre: "Plazas" },
          { id: "media", nombre: "Plazas por vivienda", decimales: 1 },
          { id: "municipios", nombre: "Municipios" },
        ],
        filas: porProvincia.map((p) => [p.nombre, p.viviendas, p.peso, p.plazas, p.media, p.municipios]),
        pie: ["Comunitat Valenciana", totalViviendas, 100, totalPlazas, mediaTotal, municipios.length],
        orden: "viviendas",
      },
      {
        titulo: `Los ${top15.length} municipios con más viviendas`,
        nota: "Municipios con mayor número de viviendas de uso turístico inscritas en el Registro de Turismo.",
        columnas: [
          { id: "municipio", nombre: "Municipio" },
          { id: "provincia", nombre: "Provincia", texto: true },
          { id: "viviendas", nombre: "Viviendas" },
          { id: "peso", nombre: "Del total", unidad: "%", decimales: 1 },
          { id: "plazas", nombre: "Plazas" },
        ],
        filas: top15.map((m) => [m.nombre, m.provincia, m.viviendas, m.peso1, m.plazas]),
        orden: "viviendas",
      },
      {
        titulo: "Todos los municipios",
        nota: "Recuento completo de los municipios con al menos una vivienda de uso turístico inscrita.",
        columnas: [
          { id: "municipio", nombre: "Municipio" },
          { id: "provincia", nombre: "Provincia", texto: true },
          { id: "viviendas", nombre: "Viviendas" },
          { id: "peso", nombre: "Del total", unidad: "%", decimales: 2 },
          { id: "plazas", nombre: "Plazas" },
          { id: "media", nombre: "Plazas por vivienda", decimales: 1 },
        ],
        filas: municipios.map((m) => [m.nombre, m.provincia, m.viviendas, m.peso2, m.plazas, m.media]),
        pie: ["Comunitat Valenciana", `${porProvincia.length} provincias`, totalViviendas, 100, totalPlazas, mediaTotal],
        orden: "viviendas",
      },
    ],
  };
}
