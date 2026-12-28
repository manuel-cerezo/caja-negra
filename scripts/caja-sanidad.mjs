// Las cuatro páginas de Sanidad (OD-103): recetas, abortos, hospitales y gasto. Lo grabado cada noche trae lo
// último; los años de antes están en datos/pasado.json, que se hizo una vez con actualizar-pasado.mjs.
import { COMUNIDADES, agrupa, cambio, comunidad, exige, lineasDe, numero, redondea, suma } from "./caja-comun.mjs";
import { readWorkbook } from "./presas-gran-canaria.mjs";
import { leerXls } from "./xls.mjs";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const LETRAS = { nbsp: " ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü", lt: "<", gt: ">", amp: "&" };
const limpia = (t) => t.replace(/<[^>]+>/g, " ").replace(/&([a-z]+);/gi, (todo, n) => { const l = LETRAS[n.toLowerCase()]; return !l ? todo : /^[A-Z]/.test(n) ? l.toUpperCase() : l; }).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/\s+/g, " ").trim();
/** Las tablas de una página, como filas de textos. */
export const tablasHtml = (html) => [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map(([t]) => [...t.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map(([f]) => [...f.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => limpia(c[1]))));

/** Cuánta gente vive en cada comunidad, sumando sus provincias: { lugar: { «2026-01»: n } }. */
export function poblacion(json) {
  const DE = { andalucia: "almeria cadiz cordoba granada huelva jaen malaga sevilla", aragon: "huesca teruel zaragoza", canarias: "palmas tenerife", "castilla y leon": "avila burgos leon palencia salamanca segovia soria valladolid zamora", "castilla-la mancha": "albacete ciudad cuenca guadalajara toledo", cataluna: "barcelona girona lleida tarragona", valenciana: "alicante castellon valencia", extremadura: "badajoz caceres", galicia: "coruna lugo ourense pontevedra", vasco: "alava bizkaia gipuzkoa" };
  const llano = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const cual = (provincia) => { const p = llano(provincia), [c] = Object.entries(DE).find(([, l]) => l.split(" ").some((x) => new RegExp(`\\b${x}\\b`).test(p))) ?? []; return comunidad(c ?? provincia); };
  const r = { España: {} };
  for (const { Nombre, Data } of json) {
    const nacional = Nombre.startsWith("Total Nacional"), lugar = nacional ? "España" : cual(Nombre.split(". ")[2]);
    exige(lugar, `no sabemos de qué comunidad es «${Nombre}»`);
    for (const { T3_Periodo, Anyo, Valor } of Data) {
      const mes = { enero: "01", abril: "04", julio: "07", octubre: "10" }[/de (\p{L}+) de/u.exec(T3_Periodo)?.[1]];
      (r[lugar] ??= {})[`${Anyo}-${mes}`] = (r[lugar][`${Anyo}-${mes}`] ?? 0) + Valor;
    }
  }
  exige(Object.keys(r).length === 20, "faltan provincias en la población");
  for (const p of Object.keys(r.España)) exige(Math.abs(suma(COMUNIDADES.map((c) => r[c][p])) - r.España[p]) <= 60, `las provincias no suman la población de ${p}`);
  return r;
}
/** La de un año: la del 1 de julio, que está en medio. Si aún no la hay, la última. */
const genteEn = (gente, lugar, ano) => gente[lugar][`${ano}-07`] ?? gente[lugar][Object.keys(gente[lugar]).sort().at(-1)];

/* ---------- Recetas ---------- */

const NACIONAL = "NACIONAL";
/** Una página mensual: { periodo, envases, gasto }, y cada uno, lugar → { mes, antes, doce, doceAntes }. */
export function leerRecetas(html) {
  const tablas = tablasHtml(html).filter((t) => t.length > 15), titulo = (t) => t[0].join(" ");
  const [envases, gasto] = [/ENVASES|RECETAS FACTURADAS/i, /^(?!.*MEDIO).*GASTO/i].map((r) => tablas.find((t) => r.test(titulo(t))));
  exige(envases && gasto, "la página de recetas ha cambiado");
  // El mes y el año salen de los rótulos: «ACUMULADO ENERO - NOVIEMBRE» y «2026 | 2025».
  const mes = MESES.indexOf(/ENERO\s*-\s*(\p{L}{3})/iu.exec(envases[1].join(" "))?.[1].toLowerCase()) + 1, ano = envases[2][0];
  exige(mes && /^20\d\d$/.test(ano), "las recetas no dicen de qué mes son");
  const lee = (tabla) => new Map(tabla.slice(3).filter((f) => f.length >= 7).map(([lugar, ...v]) => {
    // En diciembre no hay columna de doce meses: es el año entero.
    const [m, antes, , acumulado, acumuladoAntes, , doce, doceAntes] = v.map(numero);
    return [/^(TOTAL )?NACIONAL/i.test(lugar) ? NACIONAL : comunidad(lugar) ?? lugar, { mes: m, antes, doce: doce ?? (mes === 12 ? acumulado : null), doceAntes: doceAntes ?? (mes === 12 ? acumuladoAntes : null) }];
  }));
  const r = { periodo: `${ano}-${String(mes).padStart(2, "0")}`, envases: lee(envases), gasto: lee(gasto) };
  for (const t of [r.envases, r.gasto]) {
    const total = t.get(NACIONAL)?.mes, partes = suma([...t].filter(([l]) => l !== NACIONAL).map(([, f]) => f.mes));
    exige(total && Math.abs(partes - total) <= total * 0.001, `las comunidades no suman el total de ${r.periodo}`);
  }
  return r;
}

/** `paginas`: los textos grabados, del más viejo al más nuevo. `antes`: { «2003-01»: [envases, gasto] }. */
export function recetas(paginas, antes, gente) {
  // En primavera se graban a la vez la página del año pasado y la del nuevo: manda el mes, no la noche.
  const leidas = paginas.map(leerRecetas).sort((a, b) => (a.periodo < b.periodo ? -1 : a.periodo > b.periodo ? 1 : 0)), ultima = leidas.at(-1), hasta = ultima.periodo;
  const meses = new Map(Object.entries(antes));
  for (const l of leidas) {
    const [e, g] = [l.envases.get(NACIONAL), l.gasto.get(NACIONAL)], hace = `${l.periodo.slice(0, 4) - 1}${l.periodo.slice(4)}`;
    if (!meses.has(hace)) meses.set(hace, [e.antes, g.antes]);
    meses.set(l.periodo, [e.mes, g.mes]);
  }
  exige(meses.size > 200, "faltan los meses de antes de las recetas");
  // Mes a mes, sin saltarse ninguno: si uno no se llegó a grabar, queda en blanco.
  const [primero] = [...meses.keys()].sort(), v = (p, i) => meses.get(p)?.[i] ?? null, periodos = [];
  for (let [a, m] = primero.split("-").map(Number), p = primero; p <= hasta; [a, m] = m === 12 ? [a + 1, 1] : [a, m + 1], p = `${a}-${String(m).padStart(2, "0")}`) periodos.push(p);
  const total = ultima.gasto.get(NACIONAL), envases = ultima.envases.get(NACIONAL);
  const anos = [...agrupa(periodos, (p) => p.slice(0, 4))].filter(([, l]) => l.length === 12 && l.every((p) => meses.has(p))).map(([a, l]) => [a, suma(l.map((p) => v(p, 1)))]);
  const fila = (nombre, lugar, donde) => { const [g, e] = [ultima.gasto.get(lugar), ultima.envases.get(lugar)]; return [nombre, redondea(g.doce / genteEn(gente, donde, hasta.slice(0, 4)), 0), redondea(e.doce / genteEn(gente, donde, hasta.slice(0, 4))), redondea(g.doce / 1e6), cambio(g.doce, g.doceAntes)]; };
  return {
    hasta,
    cifras: [
      { valor: redondea(total.mes / 1e6, 0), decimales: 0, unidad: "millones de €", texto: "pagó la sanidad pública por las recetas del último mes" },
      { valor: redondea(envases.mes / 1e6), decimales: 1, unidad: "millones", texto: "de envases salieron de las farmacias con receta" },
      { valor: redondea(total.doce / genteEn(gente, "España", hasta.slice(0, 4)), 0), decimales: 0, unidad: "€", texto: "por habitante en los últimos doce meses" },
    ],
    graficos: [
      { titulo: "Lo que cuesta cada año", nota: "Lo que paga la sanidad pública por las recetas, sin lo que pone el paciente. Los euros son los de cada año: no se ha descontado la subida de los precios.", periodos: anos.map(([a]) => a), unidad: "millones de €", decimales: 0, desdeCero: true, series: [{ nombre: "Gasto en recetas", valores: anos.map(([, g]) => redondea(g / 1e6, 0)) }] },
      { titulo: "Mes a mes", nota: "Millones de envases con receta. Hasta hace unos años, el Ministerio lo llamaba «recetas».", periodos, unidad: "millones", decimales: 1, desdeCero: true, series: [{ nombre: "Envases", valores: periodos.map((p) => (v(p, 0) == null ? null : redondea(v(p, 0) / 1e6))) }] },
    ],
    tablas: [{ titulo: "Comunidad a comunidad", nota: "Los últimos doce meses. Donde vive más gente mayor se gasta más.", columnas: [{ id: "lugar", nombre: "Comunidad" }, { id: "persona", nombre: "Por habitante", unidad: "€", decimales: 0 }, { id: "envases", nombre: "Envases por habitante", decimales: 1 }, { id: "total", nombre: "En total", unidad: "mill. €", decimales: 1 }, { id: "ano", nombre: "En un año", unidad: "%", decimales: 1, signo: true }], filas: COMUNIDADES.map((c) => fila(c, c, c)), pie: fila("España", NACIONAL, "España"), orden: "persona" }],
  };
}

/* ---------- Abortos ---------- */

export function abortos(html, antes) {
  const tablas = tablasHtml(html), con = (...pistas) => tablas.find((t) => pistas.every((p) => p.test(t.slice(0, 2).flat().join(" · "))));
  const [porAno, porEdad, porLugar, motivos, publicos] = [con(/^Año/, /Total I\.V\.E/, /Tasa/), con(/19 y menos/), con(/^Comunidad Autónoma/, /año 20/), con(/^Año/, /petición/i), con(/Centros públicos/i)];
  exige(porAno && porEdad && porLugar && motivos && publicos, "la página de abortos ha cambiado");
  const filas = (t) => t.filter((f) => /^\d{4}$/.test(f[0])).map((f) => [f[0], ...f.slice(1).map(numero)]).sort(([a], [b]) => (a < b ? -1 : 1));
  const serie = new Map(Object.entries(antes));
  for (const [a, , n, tasa] of filas(porAno)) serie.set(a, [n, tasa]);
  const anos = [...serie.keys()].sort(), hasta = anos.at(-1), [total, tasa] = serie.get(hasta), edades = filas(porEdad), nombres = porEdad.find((f) => /^Año/.test(f[0])).slice(1).map((e) => e.replace("19 y menos años", "Hasta 19 años").replace(/(\d+) - (\d+) años/, "$1 a $2 años").replace("40 y más años", "40 años o más"));
  exige(edades.at(-1)[0] === hasta && nombres.length === 6, "faltan las edades");
  const cabecera = porLugar[0].slice(1).map((c) => /\d{4}/.exec(c)?.[0]), [ahora, haceUno, haceDiez] = [hasta, hasta - 1, hasta - 9].map((a) => cabecera.indexOf(String(a)));
  exige(ahora >= 0 && haceUno >= 0, "faltan años en las comunidades");
  const lugares = porLugar.slice(1).map((f) => [f[0], ...[ahora, haceUno, haceDiez].map((i) => (i < 0 ? null : numero(f[i + 1])))]).filter((f) => f[1] != null);
  const tabla = lugares.filter(([n]) => n !== "Total").map(([n, ...v]) => [/ceuta/i.test(n) ? "Ceuta y Melilla" : comunidad(n), ...v]);
  exige(tabla.length === 18 && tabla.every(([n]) => n), "faltan comunidades");
  const deMotivo = filas(motivos).at(-1), deCentro = filas(publicos).at(-1);
  const pie = lugares.find(([n]) => n === "Total");
  return {
    hasta,
    cifras: [
      { valor: total, decimales: 0, unidad: "", texto: "abortos voluntarios en el último año" },
      { valor: tasa, decimales: 1, unidad: "", texto: "por cada mil mujeres de 15 a 44 años" },
      { valor: redondea(deCentro[1], 0), decimales: 0, unidad: "%", texto: "se hicieron en un centro público; los demás, en uno privado" },
    ],
    graficos: [
      { titulo: "Año a año", nota: "Los que han comunicado los centros, públicos y privados.", periodos: anos, unidad: "", decimales: 0, desdeCero: true, series: [{ nombre: "Abortos voluntarios", valores: anos.map((a) => serie.get(a)[0]) }] },
      ...[["Las menores de 30", 0, 3], ["De 30 en adelante", 3, 6]].map(([titulo, de, a]) => ({ titulo, nota: "Por cada mil mujeres de cada edad.", periodos: edades.map(([x]) => x), unidad: "", decimales: 1, desdeCero: true, series: nombres.slice(de, a).map((nombre, i) => ({ nombre, valores: edades.map((f) => f[1 + de + i]) })) })),
    ],
    tablas: [
      { titulo: "Comunidad a comunidad", nota: "Por cada mil mujeres de 15 a 44 años, según dónde viven y no dónde las atendieron.", columnas: [{ id: "lugar", nombre: "Comunidad" }, { id: "tasa", nombre: hasta, decimales: 1 }, { id: "antes", nombre: String(hasta - 1), decimales: 1 }, { id: "diez", nombre: String(hasta - 9), decimales: 1 }], filas: tabla, pie: ["España", ...pie.slice(1)], orden: "tasa" },
      { titulo: "Por qué motivo legal", nota: "La ley deja abortar sin dar razones hasta la semana 14. Después, solo por motivos médicos.", columnas: [{ id: "motivo", nombre: "Motivo" }, { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 }], filas: ["A petición de la mujer", "Riesgo grave para ella", "Riesgo de anomalías graves en el feto", "Anomalías incompatibles con la vida o enfermedad incurable", "Varios"].map((m, i) => [m, deMotivo[i + 1]]) },
    ],
  };
}

/** Los años de la primera tabla de un informe en PDF: { año: [abortos, tasa] }, o null. */
export function leerAbortosPdf(paginas) {
  for (const p of paginas) {
    const lineas = lineasDe(p), n = lineas.findIndex((l) => /abortos realizados(\s+\d{1,3}\.\d{3}){5,}/i.test(l));
    if (n < 0) continue;
    const totales = lineas[n].match(/\d{1,3}\.\d{3}(?=\s|$)/g).map(numero), cuantos = totales.length;
    const anos = lineas.slice(0, n).findLast((l) => /^(\d{4}\s*)+$/.test(l))?.match(/\d{4}/g);
    const tasas = lineas.slice(n + 1, n + 5).map((l) => l.match(/\d{1,2},\d{1,2}(?=\s|$)/g)).find((l) => l?.length === cuantos)?.map(numero);
    exige(anos?.length === cuantos && tasas, "la serie de abortos no cuadra con sus años");
    return Object.fromEntries(anos.map((a, i) => [a, [totales[i], tasas[i]]]));
  }
  return null;
}

/* ---------- Hospitales ---------- */

const PUBLICO = /servicios?( [oe] institutos)? de salud|p[uú]blic|ministerio|ingesa|municipio|diputaci|cabildo|ayuntamiento/i;
const CLASES = { "Hospitales Generales": "General", "Hospitales de SM y toxicomanías": "Salud mental", "Hospitales especializados": "Especializado", "Hospitales de media y larga estancia": "Media y larga estancia", "Otros Centros con Internamiento": "Otro con camas" };
/** «Coruña, A» → «A Coruña». */
const municipio = (n) => n.replace(/\s+/g, " ").trim().replace(/^(.+?), (A|O|As|Os|El|La|Las|Los|Els|Les|Es|L['’])$/i, (_, resto, articulo) => (/['’]$/.test(articulo) ? articulo + resto : `${articulo} ${resto}`));
/** El directorio: [{ nombre, municipio, lugar, camas, clase, publico }]. Los años de antes cambian de nombre la hoja y alguna columna. */
export function leerHospitales(bytes) {
  const hojas = Object.entries(readWorkbook(bytes, /directorio|cat[aá]logo|cnh|hospital(?!es$)|hoja/i));
  for (const [, celdas] of hojas) {
    const filas = new Map();
    for (const [ref, v] of Object.entries(celdas)) { const [, c, n] = /^([A-Z]+)(\d+)$/.exec(ref); if (!filas.has(+n)) filas.set(+n, {}); filas.get(+n)[c] = v; }
    const orden = [...filas.keys()].sort((a, b) => a - b), cabecera = orden.slice(0, 5).find((n) => Object.values(filas.get(n)).some((v) => /^(n[uú]mero de )?camas$/i.test(String(v).trim())));
    if (!cabecera) continue;
    const col = (...r) => { for (const x of r) { const c = Object.entries(filas.get(cabecera)).find(([, v]) => x.test(String(v).trim())); if (c) return c[0]; } throw new Error(`falta una columna de los hospitales: ${r[0]}`); };
    const c = { nombre: col(/^nombre (del )?(centro|hospital)$/i), municipio: col(/^municipio$/i), lugar: col(/^ccaa$/i, /^comunidad/i), camas: col(/camas$/i), clase: col(/^clase de centro$/i, /^finalidad/i, /clase/i), depende: col(/^dependencia funcional$/i, /dependencia/i) };
    const lista = orden.filter((n) => n > cabecera).map((n) => filas.get(n)).filter((f) => f[c.nombre] && f[c.lugar]).map((f) => ({ nombre: String(f[c.nombre]).replace(/\s+/g, " ").trim(), municipio: municipio(String(f[c.municipio] ?? "")), lugar: comunidad(String(f[c.lugar])), camas: Number(f[c.camas]) || 0, clase: String(f[c.clase] ?? "").trim(), publico: PUBLICO.test(String(f[c.depende] ?? "")) }));
    exige(lista.length > 600 && lista.every((h) => h.lugar), "el catálogo de hospitales viene incompleto");
    return lista;
  }
  throw new Error("no encontramos el directorio de hospitales");
}

const MENUDAS = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "i", "d", "en", "al", "da", "do", "dos", "das"]);
/** «HOSPITAL  SAN AGUSTIN» → «Hospital San Agustin»: solo se le quitan las mayúsculas, no se le ponen tildes. */
export const nombrePropio = (n) => (n !== n.toUpperCase() ? n : n.toLowerCase().replace(/[\p{L}\d]+/gu, (p, i) => (i && MENUDAS.has(p) ? p : p[0].toUpperCase() + p.slice(1))).replace(/\b([SM])\.(\p{Ll})/gu, (_, a, b) => `${a}.${b.toUpperCase()}`));

const camas = (l) => suma(l.map((h) => h.camas));
/** De un catálogo: [hospitales, camas, camas públicas]. */
export const cuentaHospitales = (lista) => [lista.length, camas(lista), camas(lista.filter((h) => h.publico))];
export function hospitales(bytes, ano, antes, gente) {
  const lista = leerHospitales(bytes), publicos = lista.filter((h) => h.publico);
  // El catálogo de 2026 es una foto del 31 de diciembre de 2025: cada uno va en el año en que se hizo.
  const hasta = `${ano - 1}-12-31`, serie = new Map(Object.entries({ ...antes, [ano]: cuentaHospitales(lista) })), anos = [...serie.keys()].sort();
  const repetidos = agrupa(lista, (h) => `${h.nombre}|${h.municipio}`), vistos = new Map();
  const rotulo = (h) => { const k = `${h.nombre}|${h.municipio}`, n = (vistos.get(k) ?? 0) + 1; vistos.set(k, n); return `${nombrePropio(h.nombre)} (${h.municipio})${repetidos.get(k).length > 1 && n > 1 ? `, ${n}` : ""}`; };
  const fila = (nombre, l, lugar) => [nombre, redondea((1000 * camas(l)) / genteEn(gente, lugar, ano - 1), 1), camas(l), l.length, redondea((100 * camas(l.filter((h) => h.publico))) / camas(l), 0)];
  return {
    hasta,
    cifras: [
      { valor: lista.length, decimales: 0, unidad: "", texto: "hospitales y centros con camas" },
      { valor: camas(lista), decimales: 0, unidad: "", texto: "camas, contando públicas y privadas" },
      { valor: redondea((100 * camas(publicos)) / camas(lista), 0), decimales: 0, unidad: "%", texto: "de las camas son de centros públicos" },
    ],
    graficos: anos.length > 2 ? [{ titulo: "Las camas, año a año", nota: "Las de cada catálogo, que cuenta las que había el 31 de diciembre del año anterior.", periodos: anos.map((a) => String(a - 1)), unidad: "", decimales: 0, desdeCero: true, series: [{ nombre: "Todas", valores: anos.map((a) => serie.get(a)[1]) }, { nombre: "Públicas", valores: anos.map((a) => serie.get(a)[2]) }] }] : [],
    tablas: [
      { titulo: "Comunidad a comunidad", nota: "Camas de hospital por cada mil habitantes, cuántas son y qué parte es pública.", columnas: [{ id: "lugar", nombre: "Comunidad" }, { id: "mil", nombre: "Camas por mil hab.", decimales: 1 }, { id: "camas", nombre: "Camas", decimales: 0 }, { id: "centros", nombre: "Centros", decimales: 0 }, { id: "publicas", nombre: "Públicas", unidad: "%", decimales: 0 }], filas: COMUNIDADES.map((c) => fila(c, lista.filter((h) => h.lugar === c), c)), pie: fila("España", lista, "España"), orden: "mil" },
      { titulo: "Hospital a hospital", nota: "Todos los del catálogo, con su municipio. Los nombres van como en el fichero, que no lleva tildes.", columnas: [{ id: "hospital", nombre: "Hospital" }, { id: "camas", nombre: "Camas", decimales: 0 }, { id: "clase", nombre: "Tipo" }, { id: "de", nombre: "Público o privado" }], filas: [...lista].sort((a, b) => b.camas - a.camas).map((h) => [rotulo(h), h.camas, CLASES[h.clase] ?? h.clase, h.publico ? "Público" : "Privado"]), orden: "camas" },
    ],
  };
}

/* ---------- Gasto sanitario ---------- */

/** La serie de antes, de 1988 a 2005, para los dos gráficos: sus cifras no son del todo iguales a las de ahora. */
export function gastoAntiguo(bytes) {
  const filas = leerXls(bytes)["tabla 3"], i = filas.findIndex((f) => f.filter((v) => /^(19|20)\d\d$/.test(String(v))).length > 10);
  exige(i >= 0, "falta la tabla del gasto sanitario de antes");
  const columnas = filas[i].flatMap((v, j) => (/^\d{4}$/.test(String(v)) ? [[String(v), j]] : [])), nota = "Hasta 2001 sale de otra tabla del Ministerio: en los años que están en las dos, se llevan hasta un 5 %.";
  const serie = (nombre, empieza) => {
    // Debajo de cada cantidad va su porcentaje, sin nombre.
    const fila = filas.slice(i).find((f) => f.some((v) => typeof v === "string" && v.trim().startsWith(empieza)) && typeof f[columnas[0][1]] === "number");
    exige(fila, `falta «${empieza}» en el gasto sanitario de antes`);
    return { nombre, valores: columnas.map(([, j]) => redondea(fila[j] / 1000, 0)) };
  };
  const periodos = columnas.map(([a]) => a);
  return {
    "Lo que gasta la sanidad pública": { nota, periodos, series: [serie("Gasto", "GASTO PÚBLICO EN SANIDAD")] },
    "En qué se va": { nota, periodos, series: [serie("Hospitales y especialistas", "Servicios hospitalarios"), serie("Recetas", "Farmacia"), serie("Centros de salud", "Servicios primarios")] },
  };
}

const FUNCIONES = { "Servicios hospitalarios y especializados": "Hospitales y especialistas", "Servicios primarios de salud": "Centros de salud", Farmacia: "Recetas", "Gasto de capital": "Obras y equipos", "Servicios de salud pública": "Salud pública (vacunas, prevención…)", "Servicios colectivos de salud": "Gestión e investigación", "Traslado, prótesis y aparatos terapéuticos": "Ambulancias y prótesis" };
export function gastoSanitario(bytes, gente) {
  const hojas = leerXls(bytes);
  const texto = (v) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
  /** La primera cabecera con los años y, debajo, la fila que se pide: { año: miles de euros }. */
  const serieDe = (filas, vale) => {
    const i = filas.findIndex((f) => f.filter((v) => /^20\d\d/.test(texto(v))).length > 15), anos = (filas[i] ?? []).map((v) => /^20\d\d(?=[a-z]?(\(\*\))?$)/.exec(texto(v))?.[0]);
    const fila = filas.slice(i + 1).find((f) => f.some((v) => typeof v === "string" && vale(texto(v))) && f.some((v) => typeof v === "number"));
    exige(i >= 0 && fila, "falta una fila del gasto sanitario");
    return Object.fromEntries(anos.flatMap((a, j) => (a && typeof fila[j] === "number" ? [[a, fila[j]]] : [])));
  };
  const total = serieDe(hojas["Tabla 1.3"], (t) => t === "GASTO PÚBLICO EN SANIDAD"), anos = Object.keys(total).sort(), hasta = anos.at(-1), previo = String(hasta - 1);
  exige(anos.length > 20, "faltan años del gasto sanitario");
  // En la tabla 1.5 cada sector repite las mismas funciones: el gasto de España es la suma de todos.
  const f15 = hojas["Tabla 1.5"], i = f15.findIndex((f) => f.filter((v) => /^20\d\d/.test(texto(v))).length > 15), columnas = f15[i].map((v) => /^20\d\d/.exec(texto(v))?.[0]);
  const fin = f15.findIndex((f, n) => n > i && f.some((v) => /estructura porcentual|porcentaje/i.test(texto(v)))), porFuncion = {};
  for (const f of f15.slice(i + 1, fin < 0 ? undefined : fin)) {
    const nombre = FUNCIONES[f.map(texto).find((t) => FUNCIONES[t])];
    if (nombre) columnas.forEach((a, j) => { if (a && typeof f[j] === "number") (porFuncion[nombre] ??= {})[a] = (porFuncion[nombre][a] ?? 0) + f[j]; });
  }
  const partes = Object.values(FUNCIONES);
  for (const a of anos) exige(Math.abs(suma(partes.map((p) => porFuncion[p]?.[a])) - total[a]) <= total[a] * 0.001, `las partes no suman el gasto de ${a}`);
  const lugares = Object.keys(hojas).filter((h) => /^Tabla 3\.(4|5)\.\d+$/.test(h)).map((h) => {
    const nombre = hojas[h].slice(0, 14).flat().map(texto).find((t) => /^(COMUNIDAD|COMUNITAT|CIUDAD|REGI[OÓ]N|PRINCIPADO|INGESA|INSTITUTO)|CEUTA|MELILLA/i.test(t));
    return [nombre && comunidad(nombre), serieDe(hojas[h], (t) => /^APORTACI[OÓ]N AL GASTO P[UÚ]BLICO EN SANIDAD/i.test(t))];
  });
  const comunidades = COMUNIDADES.filter((c) => c !== "Ceuta" && c !== "Melilla");
  exige(comunidades.every((c) => lugares.some(([l]) => l === c)), "faltan comunidades en el gasto sanitario");
  const persona = (miles, lugar, a) => redondea((1000 * miles) / genteEn(gente, lugar, a), 0);
  const fila = (nombre, s, lugar) => [nombre, persona(s[hasta], lugar, hasta), redondea(s[hasta] / 1000, 0), cambio(s[hasta], s[previo]), cambio(s[hasta], s[String(hasta - 10)])];
  const linea = (nombre) => ({ nombre, valores: anos.map((a) => redondea(porFuncion[nombre][a] / 1000, 0)) });
  return {
    hasta,
    cifras: [
      { valor: redondea(total[hasta] / 1000, 0), decimales: 0, unidad: "millones de €", texto: `gastó la sanidad pública en ${hasta}` },
      { valor: persona(total[hasta], "España", hasta), decimales: 0, unidad: "€", texto: "por habitante" },
      { valor: redondea((100 * porFuncion["Hospitales y especialistas"][hasta]) / total[hasta], 0), decimales: 0, unidad: "%", texto: "se fue en hospitales y especialistas" },
    ],
    graficos: [
      { titulo: "Lo que gasta la sanidad pública", nota: `Todas las administraciones juntas. Los euros son los de cada año: no se ha descontado la subida de los precios. ${previo} y ${hasta} son provisionales.`, periodos: anos, unidad: "millones de €", decimales: 0, desdeCero: true, series: [{ nombre: "Gasto", valores: anos.map((a) => redondea(total[a] / 1000, 0)) }] },
      { titulo: "En qué se va", nota: "Las tres partes más grandes.", periodos: anos, unidad: "millones de €", decimales: 0, desdeCero: true, series: ["Hospitales y especialistas", "Recetas", "Centros de salud"].map(linea) },
    ],
    tablas: [
      { titulo: "Comunidad a comunidad", nota: `Lo que gastó cada una en ${hasta}. No están Ceuta y Melilla, cuya sanidad lleva el Estado.`, columnas: [{ id: "lugar", nombre: "Comunidad" }, { id: "persona", nombre: "Por habitante", unidad: "€", decimales: 0 }, { id: "total", nombre: "En total", unidad: "mill. €", decimales: 0 }, { id: "ano", nombre: "En un año", unidad: "%", decimales: 1, signo: true }, { id: "diez", nombre: "En diez años", unidad: "%", decimales: 1, signo: true }], filas: comunidades.map((c) => fila(c, lugares.find(([l]) => l === c)[1], c)), orden: "persona" },
      { titulo: "En qué se gasta", nota: `Todas las administraciones, en ${hasta}.`, columnas: [{ id: "que", nombre: "En qué" }, { id: "total", nombre: "Gasto", unidad: "mill. €", decimales: 0 }, { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 }, { id: "diez", nombre: "En diez años", unidad: "%", decimales: 1, signo: true }], filas: partes.map((p) => [p, redondea(porFuncion[p][hasta] / 1000, 0), redondea((100 * porFuncion[p][hasta]) / total[hasta]), cambio(porFuncion[p][hasta], porFuncion[p][String(hasta - 10)])]).sort((a, b) => b[1] - a[1]), orden: "total" },
    ],
  };
}
