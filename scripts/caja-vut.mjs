// Lógica común para páginas de viviendas de uso turístico inscritas por municipio
// (OD-138 Comunitat Valenciana y OD-139 Andalucía).
import { agrupa, exige, redondea, suma } from "./caja-comun.mjs";

export function fechaCorte(modificado, noche, etiqueta) {
  if (modificado) {
    const ms = Date.parse(modificado);
    if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10);
  }
  if (noche && /^\d{4}-\d{2}-\d{2}$/.test(noche)) return noche;
  throw new Error(`falta la fecha de corte de las viviendas turísticas ${etiqueta}`);
}

export function mediaPlazas(plazas, viviendas, sinPlazas) {
  const conDato = viviendas - sinPlazas;
  return conDato > 0 ? redondea(plazas / conDato, 1) : null;
}

/**
 * Construye una página de viviendas de uso turístico (cifras, evolución desde grabaciones reales,
 * desglose por provincia, 15 municipios con más viviendas y tabla completa).
 */
export function construirPaginaVut(
  bytes,
  { modificado, noche, historial } = {},
  { leer, formatearNombre, territorio, enTerritorio, registro, etiquetaFecha },
) {
  const filas = leer(bytes);
  const hasta = fechaCorte(modificado, noche, etiquetaFecha);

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
        nombre: formatearNombre(grupo[0].provincia),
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
      codigo: `${f.codProvincia}-${f.codMunicipio}`,
      nombre: formatearNombre(f.municipio),
      provincia: formatearNombre(f.provincia),
      viviendas: f.viviendas,
      peso1: redondea((100 * f.viviendas) / totalViviendas, 1),
      peso2: redondea((100 * f.viviendas) / totalViviendas, 2),
      plazas: f.plazas,
      media: mediaPlazas(f.plazas, f.viviendas, f.sinPlazas),
    }))
    .sort((a, b) => b.viviendas - a.viviendas || b.plazas - a.plazas || a.nombre.localeCompare(b.nombre, "es"));

  const top = municipios[0];
  const top15 = municipios.slice(0, 15);

  // La evolución histórica solo se dibuja con días realmente grabados por la caja negra (nunca con fecha de alta).
  const graficos = [];
  if (Array.isArray(historial) && historial.length >= 2) {
    const porDia = new Map();
    for (const h of historial) {
      if (!h?.bytes) continue;
      const diaFilas = leer(h.bytes);
      const provs = new Map();
      for (const f of diaFilas) {
        const nom = formatearNombre(f.provincia);
        provs.set(nom, (provs.get(nom) ?? 0) + f.viviendas);
      }
      porDia.set(fechaCorte(h.modificado, h.noche, etiquetaFecha), {
        total: suma(diaFilas.map((f) => f.viviendas)),
        provs,
      });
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
          { nombre: territorio, valores: periodos.map((p) => porDia.get(p).total) },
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
      { valor: totalViviendas, decimales: 0, unidad: "", texto: `viviendas de uso turístico inscritas ${enTerritorio}` },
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
        pie: [territorio, totalViviendas, 100, totalPlazas, mediaTotal, municipios.length],
        orden: "viviendas",
      },
      {
        titulo: `Los ${top15.length} municipios con más viviendas`,
        nota: `Municipios con mayor número de viviendas de uso turístico inscritas en ${registro}.`,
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
        pie: [territorio, `${porProvincia.length} provincias`, totalViviendas, 100, totalPlazas, mediaTotal],
        orden: "viviendas",
      },
    ],
  };
}
