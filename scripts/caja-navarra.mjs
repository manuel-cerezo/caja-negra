// Lógica pura de la página /trafico-navarra (OD-142): lee el ZIP con shapefile (DBF + XML) de las
// estaciones de aforo de carreteras del Gobierno de Navarra (IDENA) y genera cifras, tablas por año,
// por carretera y por estación/tramo, cuidando la continuidad de estaciones entre años.
import { leerAforoNavarra } from "../grabador/dbf.mjs";
import { agrupa, cambio, exige, media, redondea, suma } from "./caja-comun.mjs";

const nf0 = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0, useGrouping: "always" });
const limpia = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
const mediana = (valores) => {
  const s = [...valores].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Lee y normaliza las filas del ZIP de aforos de Navarra. */
export function leerTraficoNavarra(bytes) {
  const { filas, fechaDbf, fechaRevision } = leerAforoNavarra(bytes);
  const registros = [];
  for (const f of filas) {
    const id = f.IDESTACION == null ? "" : String(f.IDESTACION).trim();
    const ano = String(f.FECHADATE ?? "").slice(0, 4);
    const carretera = limpia(f.CARRETERA);
    const denominacion = limpia(f.DENOMINACI);
    const total = f.IMDTOTAL;
    exige(id && /^\d{4}$/.test(ano) && carretera && total != null && Number.isFinite(total), "fila incompleta en los aforos de Navarra");
    registros.push({
      id,
      estacion: limpia(f.ESTACION) || `ID ${id}`,
      carretera,
      denominacion: denominacion || "Sin denominación",
      categoria: limpia(f.CATEGORIA) || "Sin categoría",
      ano,
      total,
      pesados: f.IMDPESADOS != null && Number.isFinite(f.IMDPESADOS) ? f.IMDPESADOS : null,
      ligeros: f.IMDLIGEROS != null && Number.isFinite(f.IMDLIGEROS) ? f.IMDLIGEROS : null,
    });
  }
  exige(registros.length >= 1, "el fichero de aforos de Navarra no trae registros");
  return { registros, fechaDbf, fechaRevision };
}

/** Construye los datos de /trafico-navarra a partir del ZIP oficial de IDENA. */
export function traficoNavarra(bytes, { modificado } = {}) {
  const { registros, fechaDbf, fechaRevision } = leerTraficoNavarra(bytes);
  const porAno = agrupa(registros, (r) => r.ano);
  const anos = [...porAno.keys()].sort();
  const hasta = anos.at(-1);
  const anterior = anos.length >= 2 ? anos.at(-2) : null;
  const actuales = [...porAno.get(hasta)].sort((a, b) => b.total - a.total);
  const previas = anterior ? porAno.get(anterior) : [];
  const porIdPrev = new Map(previas.map((r) => [r.id, r]));
  const comunes = anterior ? actuales.filter((r) => porIdPrev.has(r.id)) : [];

  const maxTramo = actuales[0];
  const sumaTotal = suma(actuales.map((r) => r.total));
  const sumaPesados = suma(actuales.map((r) => r.pesados ?? 0));
  const pctPesados = sumaTotal > 0 ? redondea((100 * sumaPesados) / sumaTotal, 1) : null;

  const mediaComunesActual = comunes.length ? media(comunes.map((r) => r.total)) : null;
  const mediaComunesPrev = comunes.length ? media(comunes.map((r) => porIdPrev.get(r.id).total)) : null;
  const cambioComunes = comunes.length ? cambio(mediaComunesActual, mediaComunesPrev) : null;

  const actualizado = fechaRevision ?? (modificado ? new Date(Date.parse(modificado)).toISOString().slice(0, 10) : fechaDbf);

  const cifras = [
    {
      valor: maxTramo.total,
      decimales: 0,
      unidad: "veh./día",
      texto: `en el tramo más transitado en ${hasta} (${maxTramo.carretera}, ${maxTramo.denominacion})`,
    },
    cambioComunes != null
      ? {
          valor: cambioComunes,
          decimales: 1,
          unidad: "%",
          signo: true,
          texto: `en las ${comunes.length} estaciones medidas en ${anterior} y ${hasta}`,
        }
      : {
          valor: redondea(media(actuales.map((r) => r.total)), 0),
          decimales: 0,
          unidad: "veh./día",
          texto: `de intensidad media diaria en las ${actuales.length} estaciones de ${hasta}`,
        },
    {
      valor: pctPesados,
      decimales: 1,
      unidad: "%",
      texto: `son vehículos pesados en las ${actuales.length} estaciones de ${hasta}`,
    },
  ];

  // Con tres o más años en el fichero, dibujamos la serie anual; con solo dos, la tabla año a año es más clara.
  const graficos =
    anos.length >= 3
      ? [
          {
            titulo: "Intensidad media diaria, año a año",
            nota: "Media de todas las estaciones con dato cada año. Las altas o bajas de estaciones pueden mover la media general.",
            periodos: anos,
            unidad: "veh./día",
            decimales: 0,
            desdeCero: true,
            series: [
              { nombre: "IMD total (media)", valores: anos.map((a) => redondea(media(porAno.get(a).map((r) => r.total)), 0)) },
              { nombre: "IMD pesados (media)", valores: anos.map((a) => redondea(media(porAno.get(a).map((r) => r.pesados ?? 0)), 0)) },
            ],
          },
        ]
      : [];

  // Tabla 1: Año a año (continuidad de estaciones y resumen de cada año).
  const filasAnos = [...anos].reverse().map((a) => {
    const lista = porAno.get(a);
    const idx = anos.indexOf(a);
    const ant = idx > 0 ? porAno.get(anos[idx - 1]) : null;
    const prevMap = ant ? new Map(ant.map((r) => [r.id, r])) : null;
    const com = prevMap ? lista.filter((r) => prevMap.has(r.id)) : [];
    const sTot = suma(lista.map((r) => r.total));
    const sPes = suma(lista.map((r) => r.pesados ?? 0));
    return [
      a,
      lista.length,
      prevMap ? com.length : null,
      redondea(media(lista.map((r) => r.total)), 0),
      redondea(mediana(lista.map((r) => r.total)), 0),
      Math.max(...lista.map((r) => r.total)),
      sTot > 0 ? redondea((100 * sPes) / sTot, 1) : null,
    ];
  });

  const tablaAnos = {
    titulo: "Año a año",
    nota: anterior
      ? `En ${hasta} hay ${actuales.length} estaciones y en ${anterior} había ${previas.length} (${comunes.length} comunes a ambos años, ${actuales.length - comunes.length} nuevas en ${hasta} y ${previas.length - comunes.length} que solo figuran en ${anterior}). En las ${comunes.length} estaciones comunes la media pasa de ${nf0.format(Math.round(mediaComunesPrev))} a ${nf0.format(Math.round(mediaComunesActual))} veh./día (${cambioComunes > 0 ? "+" : ""}${String(cambioComunes).replace(".", ",")} %); la media general de ${hasta} baja al incorporar nuevas estaciones en carreteras con menos tráfico.`
      : `Resumen de las ${actuales.length} estaciones medidas en ${hasta}.`,
    columnas: [
      { id: "ano", nombre: "Año", texto: true },
      { id: "estaciones", nombre: "Estaciones", decimales: 0 },
      { id: "comunes", nombre: "Comunes con el anterior", decimales: 0 },
      { id: "media", nombre: "IMD media (todas)", unidad: "veh./día", decimales: 0 },
      { id: "mediana", nombre: "Mediana", unidad: "veh./día", decimales: 0 },
      { id: "maximo", nombre: "Máximo", unidad: "veh./día", decimales: 0 },
      { id: "pesados", nombre: "% pesados", unidad: "%", decimales: 1 },
    ],
    filas: filasAnos,
  };

  // Tabla 2: Carreteras con más tráfico en el último año.
  const porCarretera = agrupa(actuales, (r) => r.carretera);
  const filasCarreteras = [...porCarretera.entries()]
    .map(([carretera, tramos]) => {
      const maxTotal = Math.max(...tramos.map((r) => r.total));
      const mediaTotal = redondea(media(tramos.map((r) => r.total)), 0);
      const maxPes = Math.max(...tramos.map((r) => r.pesados ?? 0));
      const com = anterior ? tramos.filter((r) => porIdPrev.has(r.id)) : [];
      const varAno = com.length
        ? cambio(suma(com.map((r) => r.total)), suma(com.map((r) => porIdPrev.get(r.id).total)))
        : null;
      return anterior
        ? [carretera, tramos.length, maxTotal, mediaTotal, maxPes, varAno]
        : [carretera, tramos.length, maxTotal, mediaTotal, maxPes];
    })
    .sort((a, b) => b[2] - a[2]);

  const tablaCarreteras = {
    titulo: `Carreteras con más tráfico (${hasta})`,
    nota: anterior
      ? `Las ${filasCarreteras.length} carreteras con aforos en ${hasta}, ordenadas por su tramo con mayor intensidad media diaria. La variación frente a ${anterior} solo cuenta las estaciones medidas en ambos años.`
      : `Las ${filasCarreteras.length} carreteras con aforos en ${hasta}, ordenadas por su tramo con mayor intensidad media diaria.`,
    columnas: [
      { id: "carretera", nombre: "Carretera", texto: true },
      { id: "estaciones", nombre: "Estaciones", decimales: 0 },
      { id: "maximo", nombre: "Tramo máximo", unidad: "veh./día", decimales: 0 },
      { id: "media", nombre: "Media de tramos", unidad: "veh./día", decimales: 0 },
      { id: "pesados", nombre: "Máximo pesados", unidad: "veh./día", decimales: 0 },
      ...(anterior ? [{ id: "ano", nombre: `Frente a ${anterior}`, unidad: "%", decimales: 1, signo: true }] : []),
    ],
    filas: filasCarreteras,
    orden: "maximo",
  };

  // Tabla 3: Estaciones y tramos del último año.
  const filasTramos = actuales.map((r) => {
    const pct = r.pesados != null && r.total > 0 ? redondea((100 * r.pesados) / r.total, 1) : null;
    const prev = porIdPrev.get(r.id);
    const varAno = prev ? cambio(r.total, prev.total) : null;
    return [
      `${r.carretera} · ${r.denominacion}`,
      r.estacion,
      r.total,
      r.pesados,
      pct,
      ...(anterior ? [varAno] : []),
      r.categoria,
    ];
  });

  const tablaTramos = {
    titulo: `Estaciones y tramos (${hasta})`,
    nota: `Intensidad media diaria anual (vehículos al día) en las ${actuales.length} estaciones de ${hasta}. Es la media del año entero, no una lectura en tiempo real. Las estaciones sin dato en ${anterior ?? "el año anterior"} salen sin variación.`,
    columnas: [
      { id: "tramo", nombre: "Carretera y tramo", texto: true },
      { id: "estacion", nombre: "Estación", texto: true },
      { id: "total", nombre: "IMD total", unidad: "veh./día", decimales: 0 },
      { id: "pesados", nombre: "Pesados", unidad: "veh./día", decimales: 0 },
      { id: "pctPesados", nombre: "% pesados", unidad: "%", decimales: 1 },
      ...(anterior ? [{ id: "ano", nombre: `Frente a ${anterior}`, unidad: "%", decimales: 1, signo: true }] : []),
      { id: "categoria", nombre: "Categoría", texto: true },
    ],
    filas: filasTramos,
    orden: "total",
  };

  return {
    hasta,
    ...(actualizado ? { actualizado } : {}),
    cifras,
    graficos,
    tablas: [tablaAnos, tablaCarreteras, tablaTramos],
  };
}
