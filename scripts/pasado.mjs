// Los años de antes de lo que se graba (OD-103). Lógica pura: actualizar-pasado.mjs lee lo que la caja negra
// trajo una sola vez de cada organismo y con esto hace dos cosas:
//   scripts/datos/pasado.json              lo que las páginas de la caja negra ponen delante de lo suyo
//   public/data/caja/historia-<cual>.json  gráficos sueltos, para páginas que tienen su propio fichero
import { unzipSync } from "fflate";
import { parseCount } from "./paro-registrado.mjs";
import { agrupa, conCabecera, exige, latin1, leerCsv, media, numero, redondea, suma } from "./caja-comun.mjs";

/**
 * Una página con el pasado delante. `pasado` es { título del gráfico: gráfico }: si la página ya tiene ese gráfico, solo se
 * añaden los periodos anteriores al primero suyo, y su nota detrás de la que hay; si no, el gráfico va entero, al final.
 */
export function conPasado(pagina, pasado = {}) {
  const graficos = pagina.graficos.map((g) => {
    const p = pasado[g.titulo];
    if (!p) return g;
    const cuantos = p.periodos.filter((x) => x < g.periodos[0]).length;
    const series = g.series.map((s) => ({ ...s, valores: [...(p.series.find((x) => x.nombre === s.nombre)?.valores.slice(0, cuantos) ?? Array(cuantos).fill(null)), ...s.valores] }));
    return { ...g, nota: p.nota ? `${g.nota} ${p.nota}` : g.nota, periodos: [...p.periodos.slice(0, cuantos), ...g.periodos], series };
  });
  const nuevos = Object.entries(pasado).filter(([t]) => !pagina.graficos.some((g) => g.titulo === t)).map(([titulo, g]) => ({ titulo, ...g }));
  return { ...pagina, graficos: [...graficos, ...nuevos] };
}
/** Solo lo que hace falta de un gráfico para ponerlo delante de otro. */
export const soloSerie = ({ periodos, series }) => ({ periodos, series: series.map(({ nombre, valores }) => ({ nombre, valores })) });

/* ---------- Alquiler: la media de cada año ---------- */

export function alquilerAnos(texto) {
  const filas = conCabecera(texto, ",", ["ambit_territorial", "codi_territorial", "any", "periode", "habitatges", "renda"]).filter((f) => f.ambit_territorial === "Municipi" && f.periode === "gener-desembre" && f.renda !== "");
  const anos = [...agrupa(filas, (f) => f.any)].sort(([a], [b]) => (a < b ? -1 : 1));
  exige(anos.length > 10, "faltan años del alquiler");
  return {
    nota: "Alquiler medio al mes en los contratos firmados cada año. Son los euros de entonces: no se ha descontado la subida de los precios.", periodos: anos.map(([a]) => a), unidad: "€", decimales: 0,
    series: [
      { nombre: "Barcelona", valores: anos.map(([, l]) => redondea(Number(l.find((f) => f.codi_territorial === "08019")?.renda) || null, 0)) },
      { nombre: "Municipios con dato", valores: anos.map(([, l]) => redondea(suma(l.map((f) => f.renda * f.habitatges)) / suma(l.map((f) => Number(f.habitatges))), 0)) },
    ],
  };
}

/* ---------- Aire: la media de cada año ---------- */

const HORAS = Array.from({ length: 24 }, (_, i) => `h${String(i + 1).padStart(2, "0")}`);
const DIAS_MINIMOS = 270;
/** De los días válidos de cada estación, su media del año; y de las estaciones, la de todas. */
class Aire {
  sumas = new Map();
  dia(gas, estacion, valores) {
    if (valores.length < 18) return;
    const k = `${gas}|${estacion}`, s = this.sumas.get(k) ?? [0, 0];
    this.sumas.set(k, [s[0] + suma(valores) / valores.length, s[1] + 1]);
  }
  /** { gas: [media, estaciones] }, solo con las que tienen tres cuartas partes del año. */
  cierra() {
    const r = {};
    for (const [k, [s, n]] of this.sumas) if (n >= DIAS_MINIMOS) (r[k.split("|")[0]] ??= []).push(s / n);
    return Object.fromEntries(Object.entries(r).map(([g, l]) => [g, [redondea(media(l)), l.length]]));
  }
}
/** Un fichero anual de Cataluña trae hasta 50 MB: se lee línea a línea, sin guardar las filas. */
export function anoAireCataluna(texto, gases) {
  const aire = new Aire(), lineas = texto.split("\n"), [cabecera] = leerCsv(lineas[0]), col = (n) => cabecera.indexOf(n);
  const [gas, estacion, primera, ultima] = [col("contaminant"), col("codi_eoi"), col("h01"), col("h24")];
  exige(gas >= 0 && ultima - primera === 23, "el aire de Cataluña ha cambiado de columnas");
  for (const l of lineas.slice(1)) {
    if (!gases.some((g) => l.includes(`"${g}"`))) continue;
    const [f] = leerCsv(l);
    if (f && gases.includes(f[gas])) aire.dia(f[gas], f[estacion], f.slice(primera, ultima + 1).filter((v) => v !== "").map(Number));
  }
  return aire.cierra();
}
export function anoAireEuskadi(zip, gases) {
  const aire = new Aire();
  for (const [fichero, bytes] of Object.entries(unzipSync(zip, { filter: (f) => f.name.startsWith("datos_horarios/") }))) {
    const [cabecera, ...lineas] = latin1(bytes).split(/\r?\n/).filter(Boolean).map((l) => l.split(";"));
    const cols = gases.map((g) => [g, cabecera.findIndex((c) => c.trim().startsWith(`${g.replace(".", ",")} (`))]).filter(([, i]) => i > 0);
    if (cols.length) for (const [, filas] of agrupa(lineas, (l) => l[0])) for (const [g, i] of cols) aire.dia(g, fichero, filas.map((f) => numero(f[i])).filter((v) => v != null));
  }
  return aire.cierra();
}
/** `anos` es { año: { gas: [media, estaciones] } }. Con menos de cinco estaciones, la media sería la de unas pocas calles. */
export function graficoAire(anos, nombres) {
  const periodos = Object.keys(anos).sort(), series = Object.entries(nombres).map(([g, nombre]) => ({ nombre, valores: periodos.map((a) => ((anos[a][g]?.[1] ?? 0) >= 5 ? anos[a][g][0] : null)) }));
  const desde = periodos.findIndex((_, i) => series.some((s) => s.valores[i] != null));
  return { nota: "Media del año de todas las estaciones que midieron al menos nueve meses. Cada año hay más y no siempre en el mismo sitio. Donde falta la línea, midieron menos de cinco.", periodos: periodos.slice(desde), unidad: "µg/m³", decimales: 1, desdeCero: true, series: series.map((s) => ({ ...s, valores: s.valores.slice(desde) })).filter((s) => s.valores.some((v) => v != null)) };
}

/* ---------- SEPE: el paro de cada mes ---------- */

/** Desde 2022 los municipios con menos de cinco van tapados: cuentan como en paro-registrado.mjs. */
export function paroMeses(texto) {
  const lineas = leerCsv(texto, ";"), cabecera = lineas.find((l) => /^C[oó]digo mes/i.test(l[0].trim())).map((c) => c.trim().toLowerCase()), total = cabecera.indexOf("total paro registrado");
  exige(total > 0, "el paro del SEPE ha cambiado de columnas");
  const meses = {}, cuantos = {};
  for (const f of lineas) if (/^\d{6}$/.test(f[0].trim())) { const m = `${f[0].trim().slice(0, 4)}-${f[0].trim().slice(4)}`; meses[m] = (meses[m] ?? 0) + (parseCount(f[total].trim()) ?? 0); cuantos[m] = (cuantos[m] ?? 0) + 1; }
  for (const [m, n] of Object.entries(cuantos)) exige(n > 8000, `a ${m} le faltan municipios`);
  return meses;
}

/* ---------- Carburantes: la media de un día ---------- */

/** Como en carburantes.mjs: cada gasolinera abierta al público cuenta una vez, venda lo que venda. */
export function mediaCarburante(json) {
  const precios = json.ListaEESSPrecio.filter((e) => e["Tipo Venta"] !== "R").map((e) => numero(e.PrecioProducto)).filter((p) => p > 0.5 && p < 3);
  exige(precios.length > 3000, `solo hay ${precios.length} gasolineras`);
  return redondea(media(precios), 3);
}

/* ---------- IGN: el catálogo de terremotos ---------- */

/** El .txt del catálogo, con columnas de ancho fijo: [{ fecha, magnitud, lugar }]. */
export function leerCatalogo(texto) {
  const [cabecera, ...lineas] = texto.split(/\r?\n/), fin = (n) => { const i = cabecera.indexOf(n); exige(i > 0, `falta la columna «${n}» en el catálogo`); return i + n.length; };
  const [finFecha, finInten, finMag, finTipo] = [fin("Fecha"), fin("Inten."), fin("Mag."), fin("Tipo Mag.")];
  return lineas.filter((l) => l.trim()).map((l) => {
    const fecha = /(\d\d)\/(\d\d)\/(\d{4})/.exec(l.slice(0, finFecha + 2));
    exige(fecha, `línea del catálogo sin fecha: ${l.slice(0, 60)}`);
    return { fecha: `${fecha[3]}-${fecha[2]}-${fecha[1]}`, magnitud: Number(l.slice(finInten, finMag).trim()) || null, lugar: l.slice(finTipo).trim() };
  });
}

const DONDE = { ARG: "Argelia", MAC: "Marruecos", POR: "Portugal", GR: "Granada", FRA: "Francia" };
const MENUDAS = new Set(["de", "del", "la", "las", "los", "el", "y", "en"]);
/** «SW CABO DE SAN VICENTE» → «Cabo de San Vicente»; «EL ASNAM.ARG» → «El Asnam (Argelia)». */
export function lugarClaro(lugar) {
  const [, nombre, siglas] = /^(?:[NSEW]{1,3} )?(.*?)(?:\.([A-Z]{1,3}))?$/.exec(lugar.replace(/^MOROCCO$/, "MARRUECOS"));
  const claro = nombre.toLowerCase().replace(/[\p{L}\d]+/gu, (p, i) => (i && MENUDAS.has(p) ? p : p[0].toUpperCase() + p.slice(1))).replace(/-/g, " – ").replace("Oceano Atlantico", "Océano Atlántico").replace("Durcal", "Dúrcal");
  return siglas ? `${claro} (${DONDE[siglas] ?? siglas})` : claro;
}
