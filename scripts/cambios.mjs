// Lógica pura de los cambios de cada noche (OD-102): de lo que apunta el comparador de la caja negra
// (<noche>.json) a lo que enseña la web. Sale en dos sitios:
//   public/data/cambios.json           el índice: las últimas noches, todas las correcciones y cuántas lleva cada fuente
//   public/data/cambios/<noche>.json   el detalle de las noches en que cambió alguna cifra ya publicada
import { familia } from "./caja-grabado.mjs";
import { PROVINCIAS, comunidad, nombreCatalan, nombreEstacion } from "./caja.mjs";

/** Los tipos de cambio que tocan algo ya publicado. El resto es lo normal: datos nuevos, huecos rellenados… */
export const CORRECCIONES = ["corregida", "borrada", "desaparece"];
/** Cuántas noches enteras lleva el índice, y cuántas filas el detalle de una fuente. */
const NOCHES = 45, FILAS = 200;

const nf = (d) => new Intl.NumberFormat("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" });
const FORMATOS = Array.from({ length: 7 }, (_, d) => nf(d));
export const cifra = (v, d = 0) => FORMATOS[d].format(v).replace("-", "−");

const decimalesDe = (v) => (String(v).split(".")[1] ?? "").length;
/** Los decimales con que se escriben dos cifras: los suyos si son pocos, y los que hagan falta para que no parezcan iguales. */
export function decimalesPara(a, b) {
  const nums = [a, b].filter((v) => typeof v === "number"), suyos = Math.max(0, ...nums.map(decimalesDe));
  let d = Math.max(...nums.map(Math.abs)) >= 1000 ? 0 : suyos <= 3 ? suyos : 2;
  while (nums.length === 2 && d < 6 && cifra(a, d) === cifra(b, d) && a !== b) d++;
  return d;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ORDINAL = ["1.er", "2.º", "3.er", "4.º"];
/** «2026-T3», «2026M11», «202611», «2026-S44», «2026-12-26 11:32:17»… en palabras, o null si no es una fecha. */
export function cuando(p) {
  let m;
  if ((m = /^(\d{4})-?[TQ](\d)$/.exec(p))) return `${ORDINAL[m[2] - 1]} trimestre de ${m[1]}`;
  if ((m = /^(\d{4})-T(\d)-T(\d)$/.exec(p))) return m[3] === "4" ? `${m[1]}, el año entero` : `${m[1]}, hasta el ${ORDINAL[m[3] - 1]} trimestre`;
  if ((m = /^(\d{4})-S(\d\d)$/.exec(p))) return `semana ${+m[2]} de ${m[1]}`;
  if ((m = /^(\d{4})(?:-|M)?(0[1-9]|1[0-2])$/.exec(p))) return `${MESES[m[2] - 1]} de ${m[1]}`;
  if ((m = /^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d:\d\d).*)?$/.exec(p))) return `${+m[3]} de ${MESES[m[2] - 1]} de ${m[1]}${m[4] ? `, ${m[4]}` : ""}`;
  if (/^\d{4}-\d{4}$/.test(p)) return `curso ${p}`;
  return /^\d{4}$/.test(p) ? p : null;
}

const LUGARES = { ES: "España", Nacional: "España", "Total Nacional": "España", EU27_2020: "Unión Europea", "Ambos sexos": null, TOTAL: null, Total: null, General: null, PROVINCIA: null, CCAA: null, GD: "deuda", B9: "saldo", "Y25-74": "de 25 a 74 años", Y_LT25: "menores de 25", "provincia total": "España" };
const COLUMNAS = { valor: null, texto: null, intensidad: "lo que se notó, en una escala del I al XII", magnitud: "fuerza", "€/m²": null, índice: "índice de escasez, de 0 a 1", Volumen: "agua", "%": "cómo de lleno", lugar: "lugar", "total Paro Registrado": "parados en total", "Total Contratos": "contratos en total" };
const PROVINCIA = { A: "Alicante", AB: "Albacete", AL: "Almería", AV: "Ávila", B: "Barcelona", BA: "Badajoz", BI: "Bizkaia", BU: "Burgos", C: "A Coruña", CA: "Cádiz", CC: "Cáceres", CE: "Ceuta", CO: "Córdoba", CR: "Ciudad Real", CS: "Castellón", CU: "Cuenca", GC: "Gran Canaria", GI: "Girona", GR: "Granada", GU: "Guadalajara", H: "Huelva", HU: "Huesca", J: "Jaén", L: "Lleida", LE: "León", LO: "La Rioja", LU: "Lugo", M: "Madrid", MA: "Málaga", ML: "Melilla", MU: "Murcia", NA: "Navarra", O: "Asturias", OR: "Ourense", P: "Palencia", PM: "Baleares", PO: "Pontevedra", S: "Cantabria", SA: "Salamanca", SE: "Sevilla", SG: "Segovia", SO: "Soria", SS: "Gipuzkoa", T: "Tarragona", TE: "Teruel", TF: "Tenerife", TO: "Toledo", V: "Valencia", VA: "Valladolid", VI: "Álava", Z: "Zaragoza", ZA: "Zamora" };
const PEQUENAS = new Set(["de", "del", "la", "las", "el", "los", "y", "i", "en", "da", "do"]);
/** «PRIARANZA DEL BIERZO» → «Priaranza del Bierzo». */
export const titulo = (t) => t.toLowerCase().split(" ").map((p, i) => (i && PEQUENAS.has(p) ? p : p.replace(/(^|[-(/'])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()))).join(" ");
/** «SE PRIARANZA DEL BIERZO.LE» → «Priaranza del Bierzo (León)»: el rumbo del principio dice poco. */
export function lugarSismo(texto) {
  const [, , sitio, codigo] = /^((?:N|S|E|W|NE|NW|SE|SW) )?(.+?)(?:\.([A-Z]{1,3}))?$/.exec(texto.trim());
  return `${titulo(sitio)}${PROVINCIA[codigo] ? ` (${PROVINCIA[codigo]})` : ""}`;
}

/** Un trozo de la clave del comparador, sin códigos ni mayúsculas sostenidas. */
function trozo(id, p) {
  if (Object.hasOwn(LUGARES, p)) return LUGARES[p];
  if (/^datos_(horarios|diarios)\//.test(p)) return nombreEstacion(p.replace(/^.*\//, ""));
  if (/^provincia \d+$/.test(p)) return PROVINCIAS[p.slice(10) - 1] ?? p;
  if (id === "catalogo-organismos") return p.replace(/^.*\//, "Organismo ");
  if (id === "catalogo-estado") return `«${p.replace(/^catalogo\/[a-z0-9]+-/, "").replaceAll("-", " ")}»`;
  if (id.startsWith("cat-")) return nombreCatalan(p);
  return p.replace(/^\d{2,5} (?=\p{L})/u, "").replace(/^(?:[IVX]+|\d+)\. /, "").replace(/^Total\. |Todas las edades\. |\. (?:Total\. )?Población\. Número/g, "")
    .replace(/\p{Lu}{4,}(?: \p{Lu}{2,})*/gu, titulo).replace(/\.$/, "");
}

/** De qué dato es un cambio, en palabras: el sitio, la columna y la fecha. */
export function deQueEs(id, { clave, rotulo, columna, periodo }) {
  if (id === "ign-terremotos") {
    const [lugar] = (rotulo ?? clave).split(/, (?=\d{4}-)/);
    return { que: [`Terremoto en ${lugarSismo(lugar)}`, columna in COLUMNAS ? COLUMNAS[columna] : columna].filter(Boolean).join(": "), periodo: cuando(String(periodo).slice(0, 10)) };
  }
  const fecha = cuando(String(periodo ?? ""));
  const partes = (rotulo ?? clave).split(" · ").map((p) => p.trim())
    .map((p) => id.startsWith("aeat-comercio-") && /^\d{8}$/.test(p) ? `producto ${p}` : p)
    .filter((p) => cuando(p) === null && !/^\d{5,9}$/.test(p))
    .map((p) => trozo(id, p)).filter(Boolean);
  // «España, Aragón»: con la comunidad basta.
  if (partes[0] === "España" && partes[1] && comunidad(partes[1])) partes.shift();
  const [, col, unidad] = /^(.*?)(?: \((.+)\))?$/.exec(columna ?? "");
  const medida = !columna ? null : Object.hasOwn(COLUMNAS, columna) ? COLUMNAS[columna] : col.replace(/\s+/g, " ");
  return { que: [...new Set(partes), medida].filter(Boolean).join(", ").replace(/\s+/g, " "), periodo: partes.some((p) => p.includes(periodo)) ? null : fecha, ...(unidad && unidad !== "Núm" ? { unidad: unidad.replace("m3", "m³").replace("m2", "m²") } : {}) };
}

const corta = (t, n = 90) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
/** Lo que ponía una fila entera: sus tres primeras cifras, con nombre. */
const fila = (v) => (v && typeof v === "object" ? Object.entries(v).slice(0, 3).map(([k, x]) => `${k} ${typeof x === "number" ? cifra(x, Math.min(decimalesDe(x), 3)) : x}`).join(", ") : v);

/** Un cambio del comparador, listo para enseñar: { tipo, que, periodo, antes, ahora, unidad, dif, avisada }. */
export function enClaro(id, c, unidadFuente = "") {
  const { unidad = c.columna && c.columna !== "valor" ? (/^%/.test(c.columna) ? "%" : "") : unidadFuente, ...que } = deQueEs(id, c);
  const d = decimalesPara(c.antes, c.ahora), dice = (v) => (v == null ? null : typeof v === "number" ? cifra(v, d) : corta(String(fila(v))));
  const numeros = typeof c.antes === "number" && typeof c.ahora === "number", dif = numeros ? c.ahora - c.antes : null;
  return {
    tipo: c.tipo, ...que, antes: dice(c.antes), ahora: dice(c.ahora), ...(unidad ? { unidad } : {}),
    ...(numeros ? { dif: `${dif > 0 ? "+" : "−"}${cifra(Math.abs(dif), d)}` } : {}),
    ...(typeof c.avisada === "boolean" ? { avisada: c.avisada } : {}),
  };
}

const cuenta = (n, uno, varios) => `${cifra(n)} ${n === 1 ? uno : varios}`;
const mayus = (t) => t.replace(/^./, (c) => c.toUpperCase());
/** Lo que se movió en una fuente, en una o dos frases. */
export function resumen({ estado, recuentos = {}, error, aviso }, { nombres = [] } = {}) {
  if (estado === "sin respuesta") return `No respondió${/404/.test(error ?? "") ? ": la dirección del fichero ya no existe" : ""}. Esa noche queda en blanco.`;
  if (estado === "sin leer") return "Llegó, pero no hemos sabido leerlo.";
  if (estado === "sin pedir") return "Esa noche no se llegó a pedir.";
  if (estado === "sin importancia") return "Ha cambiado el fichero, pero todas las cifras dicen lo mismo.";
  if (estado === "por mirar") return `${mayus(aviso ?? "Ha cambiado de forma")}. Hay que mirarlo a mano.`;
  const [una = "dato", varias = "datos", c = "cifra", cs = "cifras"] = nombres;
  const o = (palabra) => (/^(?!día)\S*a\b/.test(palabra) ? "a" : "o"); // «hora de medidas» → a; «día», no
  const frases = [
    [recuentos.corregida, (n) => `${cuenta(n, `${c} ya publicad${o(c)} cambia`, `${cs} ya publicad${o(c)}s cambian`)}`],
    [recuentos.borrada, (n) => `${cuenta(n, `${c} se borra`, `${cs} se borran`)}`],
    [recuentos.desaparece, (n) => `${cuenta(n, `${una} desaparece`, `${varias} desaparecen`)}`],
    [recuentos.nueva, (n) => `${cuenta(n, `${una} nuev${o(una)}`, `${varias} nuev${o(una)}s`)}`],
    [recuentos.actualizada, (n) => `${cuenta(n, `${c} puest${o(c)} al día`, `${cs} puest${o(c)}s al día`)}`],
    [recuentos.rellenada, (n) => `${cuenta(n, "hueco rellenado", "huecos rellenados")}`],
    [recuentos.completada, (n) => `${cuenta(n, "cifra que estaba a medias, acabada", "cifras que estaban a medias, acabadas")}`],
    [recuentos.baja, (n) => `${cuenta(n, `${una} deja de salir`, `${varias} dejan de salir`)}`],
    [recuentos.fuera, (n) => `${cuenta(n, `${una} ya no sale`, `${varias} ya no salen`)} porque la lista solo llega hasta unos días atrás`],
  ].filter(([n]) => n).map(([n, frase]) => frase(n));
  return frases.length ? `${frases.join(". ")}.` : "Datos nuevos.";
}

/** Cuántas cifras ya publicadas cambian en una fuente. */
const correcciones = ({ recuentos = {} }) => CORRECCIONES.reduce((n, t) => n + (recuentos[t] ?? 0), 0);

const PESO = ["corregida", "por mirar", "con datos nuevos", "sin importancia", "sin respuesta", "sin leer", "sin pedir", "igual", "primera"];
/** Los periodos de una misma fuente, en una sola: las cifras se suman y manda el estado que más dice. */
function junta(partes) {
  const [una, ...otras] = partes.filter((f) => f.estado !== "aún no").sort((a, b) => PESO.indexOf(a.estado) - PESO.indexOf(b.estado) || correcciones(b) - correcciones(a));
  if (!una) return { estado: "aún no" };
  const suman = una.recuentos && una.estado !== "por mirar" ? otras.filter((f) => f.recuentos && f.estado !== "por mirar") : [];
  if (!suman.length) return una;
  const recuentos = { ...una.recuentos };
  for (const f of suman) for (const [t, n] of Object.entries(f.recuentos)) recuentos[t] = (recuentos[t] ?? 0) + n;
  return { ...una, recuentos, cambios: [una, ...suman].flatMap((f) => f.cambios) };
}
/**
 * De las fuentes grabadas, que van por periodos, a las de la web, que no: «cat-aire» y «cat-aire-2027-01» son una. Del
 * paro se graban siempre dos años, y en la web son dos: el último y el anterior.
 */
export function porFuente(grabadas) {
  const paro = Object.keys(grabadas).filter((id) => familia(id) === "sepe-paro").sort().reverse();
  const cual = (id) => (paro.indexOf(id) > 0 ? "sepe-paro-antes" : familia(id));
  return Object.fromEntries([...Map.groupBy(Object.entries(grabadas), ([id]) => cual(id))].map(([id, l]) => [id, junta(l.map(([grabada, f]) => ({ ...f, grabada })))]));
}
const original = (l) => l?.pagina ?? l?.direccion;
/** Dónde está ahora el original de las fuentes que ya van por otro periodo que el de src/data/fuentes.json. */
export function enlaces(ultimos) {
  const orden = [...ultimos.keys()].filter((id) => familia(id) !== id).sort(), r = {};
  for (const id of orden) r[familia(id)] = original(ultimos.get(id));
  const paro = orden.filter((id) => familia(id) === "sepe-paro");
  if (paro.length > 1) r["sepe-paro-antes"] = original(ultimos.get(paro.at(-2)));
  return r;
}

/** Una noche del comparador → { indice, detalle }. `fuentes` es la lista de src/data/fuentes.json, y `ultimos`, lo último grabado. */
export function noche(datos, fuentes, ultimos = new Map()) {
  const grabadas = porFuente(datos.fuentes);
  const ficha = new Map(fuentes.map((f) => [f.id, f]));
  const movidas = Object.entries(grabadas).filter(([id, f]) => ficha.has(id) && !["igual", "primera", "aún no"].includes(f.estado));
  const detalle = {};
  const lista = movidas.map(([id, f]) => {
    const n = f.estado === "corregida" ? correcciones(f) : 0;
    if (n) {
      const { unidad } = ficha.get(id);
      const cambios = f.cambios.filter((c) => CORRECCIONES.includes(c.tipo)).slice(0, FILAS).map((c) => enClaro(id, c, unidad));
      // Las filas rellenadas ayudan a entender la corrección: van detrás y no cuentan.
      const rellenadas = f.cambios.filter((c) => c.tipo === "rellenada").map((c) => enClaro(id, c, unidad));
      detalle[id] = { n, con: f.con, texto: resumen(f, ficha.get(id)), huella: f.huella, huellaAntes: f.huellaAntes, ...(f.grabada !== id && ultimos.has(f.grabada) ? { enlace: original(ultimos.get(f.grabada)) } : {}), cambios, rellenadas };
    }
    return { id, estado: f.estado, texto: resumen(f, ficha.get(id)), ...(n ? { n, principal: detalle[id].cambios[0] } : {}) };
  });
  lista.sort((a, b) => PESO.indexOf(a.estado) - PESO.indexOf(b.estado) || ficha.get(b.id).peso - ficha.get(a.id).peso);
  const primera = Object.values(grabadas).every((f) => ["primera", "sin respuesta", "aún no"].includes(f.estado));
  // Una fuente recién añadida no tiene con qué compararse: esa noche va aparte.
  const nuevas = primera ? 0 : Object.values(grabadas).filter((f) => f.estado === "primera").length;
  return { indice: { noche: datos.noche, total: Object.keys(grabadas).length - nuevas, ...(nuevas ? { nuevas } : {}), ...(primera ? { primera } : {}), movidas: lista }, detalle: { noche: datos.noche, fuentes: detalle } };
}

/** El índice de todas las noches, de la más nueva a la más vieja. */
export function indice(noches, anteriores = []) {
  const orden = [...noches].sort((a, b) => (a.noche < b.noche ? 1 : -1));
  const correccion = [...orden.flatMap(({ noche, movidas }) => movidas.filter((m) => m.n).map(({ id, n, principal }) => ({ noche, id, n, principal }))),
    ...anteriores.map(({ noche, id, n, principal }) => ({ noche, id, n, principal, anterior: true }))].sort((a, b) => (a.noche < b.noche ? 1 : a.noche > b.noche ? -1 : 0));
  const veces = {};
  for (const { id } of correccion) veces[id] = (veces[id] ?? 0) + 1;
  return { desde: orden.at(-1)?.noche ?? null, cuantas: orden.length, noches: orden.slice(0, NOCHES), correcciones: correccion, veces };
}
