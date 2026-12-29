// Las piezas que comparten las páginas de la caja negra: leer un CSV, un número, una comunidad.
const BOM = /^\uFEFF/;
export const utf8 = (bytes) => new TextDecoder().decode(bytes).replace(BOM, "");
export const latin1 = (bytes) => new TextDecoder("latin1").decode(bytes);

/** Un CSV con comillas o sin ellas, como lista de filas. */
export function leerCsv(texto, separador = ",") {
  const filas = [];
  let fila = [], celda = "", dentro = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (dentro) {
      if (c !== '"') celda += c;
      else if (texto[i + 1] === '"') { celda += '"'; i++; }
      else dentro = false;
    } else if (c === '"') dentro = true;
    else if (c === separador) { fila.push(celda); celda = ""; }
    else if (c === "\n") { fila.push(celda.replace(/\r$/, "")); if (fila.length > 1 || fila[0]) filas.push(fila); fila = []; celda = ""; }
    else celda += c;
  }
  if (celda || fila.length) filas.push([...fila, celda]);
  return filas;
}

/** Las filas de un CSV con cabecera, como objetos. Falla si falta una columna de `columnas`. */
export function conCabecera(texto, separador, columnas) {
  const [cabecera, ...filas] = leerCsv(texto, separador);
  const nombres = cabecera.map((c) => c.trim());
  for (const c of columnas) if (!nombres.includes(c)) throw new Error(`falta la columna «${c}»`);
  return filas.map((f) => Object.fromEntries(nombres.map((n, i) => [n, f[i] ?? ""])));
}

/** «1.234,5» o «4,10» → número; lo que no lo es, null. */
export function numero(texto) {
  const t = String(texto ?? "").trim();
  return /^-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(t) ? Number(t.replaceAll(".", "").replace(",", ".")) : null;
}
export const suma = (lista) => lista.reduce((a, b) => a + (b ?? 0), 0);
export const media = (lista) => (lista.length ? suma(lista) / lista.length : null);
export const redondea = (v, d = 1) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
export const agrupa = (filas, clave) => Map.groupBy(filas, clave);
export const exige = (vale, que) => { if (!vale) throw new Error(que); };
export const cambio = (ahora, antes) => (ahora == null || !antes ? null : redondea((ahora / antes - 1) * 100));

export const COMUNIDADES = ["Andalucía", "Aragón", "Asturias", "Baleares", "Canarias", "Cantabria", "Castilla y León", "Castilla-La Mancha", "Cataluña", "Comunitat Valenciana", "Extremadura", "Galicia", "Madrid", "Murcia", "Navarra", "País Vasco", "La Rioja", "Ceuta", "Melilla"];
/** Por su código del INE, de 01 a 52, como en src/constants/provinces.ts. */
export const PROVINCIAS = ["Álava", "Albacete", "Alicante", "Almería", "Ávila", "Badajoz", "Islas Baleares", "Barcelona", "Burgos", "Cáceres", "Cádiz", "Castellón", "Ciudad Real", "Córdoba", "A Coruña", "Cuenca", "Girona", "Granada", "Guadalajara", "Gipuzkoa", "Huelva", "Huesca", "Jaén", "León", "Lleida", "La Rioja", "Lugo", "Madrid", "Málaga", "Murcia", "Navarra", "Ourense", "Asturias", "Palencia", "Las Palmas", "Pontevedra", "Salamanca", "Santa Cruz de Tenerife", "Cantabria", "Segovia", "Sevilla", "Soria", "Tarragona", "Teruel", "Toledo", "Valencia", "Valladolid", "Bizkaia", "Zamora", "Zaragoza", "Ceuta", "Melilla"];
export const llano = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Los nombres de los ministerios («PDO DE ASTURIAS», «Rioja, La») con los nuestros. */
const PISTAS = ["andalucia", "aragon", "asturias", "bale", "canarias", "cantabria", "leon", "mancha", "catalu", "valencia", "extremadura", "galicia", "madrid", "murcia", "navarra", "vasco", "rioja", "ceuta", "melilla"];
export function comunidad(texto) {
  const i = PISTAS.findIndex((p) => llano(texto).includes(p));
  return i < 0 ? null : COMUNIDADES[i];
}

export const periodoIne = (p) => p.replace(/^(\d{4})M(\d\d)$/, "$1-$2").replace(/^(\d{4})T(\d)$/, "$1-Q$2");
/** El mismo periodo, un año antes: 2026-11 → 2025-11. */
export const haceUnAno = (p) => p.replace(/^\d{4}/, (a) => String(a - 1));

/** Los textos de una página del PDF, en líneas de arriba abajo y de izquierda a derecha. */
export function lineasDe({ texts }) {
  const lineas = [];
  for (const t of [...texts].sort((a, b) => a.y1 - b.y1 || a.x0 - b.x0)) {
    const l = lineas.at(-1);
    if (l && Math.abs(l.y - t.y1) < 3) l.trozos.push(t);
    else lineas.push({ y: t.y1, trozos: [t] });
  }
  return lineas.map((l) => l.trozos.sort((a, b) => a.x0 - b.x0).map((t) => t.str).join(" ").replace(/\s+/g, " "));
}
