// Lógica pura de los datos que salen de la caja negra (OD-102): los ficheros que se graban cada noche
// tal como los publica cada organismo. Aquí no se pide nada a nadie: actualizar-caja.mjs lee lo grabado
// y esto lo convierte en lo que enseña cada página (public/data/caja/<slug>.json).
//
// Cada página es { slug, fuentes, hasta, cifras, graficos, tablas }:
//   cifras    [{ valor, decimales, unidad, texto, nota }]
//   graficos  [{ titulo, nota, periodos, unidad, decimales, desdeCero, series: [{ nombre, valores }] }]
//   tablas    [{ titulo, nota, columnas: [{ id, nombre, unidad, decimales }], filas: [[…]], orden, pie }]
// Los periodos van como en el resto de la web: 2026-11, 2026-Q3, 2026, 2026-12-22.
import { FUENTE_AGUAS_BANO } from "../grabador/aguas-bano.mjs";
import { aguasDeBano, SLUG_AGUAS_BANO } from "./caja-aguas-bano.mjs";
import { FUENTE_CUENTAS_PUBLICAS } from "../grabador/cuentas-publicas.mjs";
import { cuentasPublicas, SLUG_CUENTAS_PUBLICAS } from "./caja-cuentas-publicas.mjs";
import { FUENTE_CIS, leerBarometroGrabado } from "../grabador/cis.mjs";
import { FUENTE_IGUALDAD, leerResumenIgualdadGrabado } from "../grabador/igualdad.mjs";
import { problemasCis, SLUG_CIS } from "./caja-cis.mjs";
import { FUENTE_MAPA_COSECHAS, leerAvanceMapaGrabado } from "../grabador/mapa-cosechas.mjs";
import { cosechasMapa, SLUG_COSECHAS } from "./caja-cosechas.mjs";
import { FUENTE_EMISIONES, FUENTE_EMISIONES_AVANCE, leerAvanceGeiGrabado, leerEmisionesGeiGrabado } from "../grabador/emisiones-gei.mjs";
import { emisionesGei, SLUG_EMISIONES } from "./caja-emisiones.mjs";
import { violenciaGenero, SLUG_IGUALDAD } from "./caja-igualdad.mjs";
import { FUENTE_AIRE_ESTACIONES, FUENTE_AIRE_EVAL } from "../grabador/miteco-aire.mjs";
import { calidadAire, SLUG_AIRE } from "./caja-calidad-aire.mjs";
import { FUENTES_EMAL } from "../grabador/emal.mjs";
import { alquilerEuskadi } from "./caja-emal.mjs";
import { unzipSync } from "fflate";
import { utf8, latin1, leerCsv, conCabecera, numero, suma, media, redondea, agrupa, exige, cambio, COMUNIDADES, PROVINCIAS, llano, comunidad, periodoIne, haceUnAno, lineasDe } from "./caja-comun.mjs";

import { imv } from "./caja-imv.mjs";
import { abortos, cuentaHospitales, gastoSanitario, hospitales, leerHospitales, poblacion, recetas } from "./caja-sanidad.mjs";
import { compraventasVivienda, construccionVivienda, precioSuelo } from "./caja-vivienda.mjs";
import { preciosAlimentos } from "./caja-agricultura.mjs";
import { matrimonios, nacimientos, nacionalidades } from "./caja-justicia.mjs";
import { dependencia } from "./caja-dependencia.mjs";
import { pensiones } from "./caja-pensiones.mjs";
import { comercioExterior } from "./caja-comercio.mjs";
import { FUENTES_COMERCIO } from "../grabador/comercio-fuentes.mjs";
import { impuestos } from "./caja-impuestos.mjs";
import { canariasAlojamiento } from "./caja-canarias.mjs";
import { empleoPublico } from "./caja-empleo-publico.mjs";
import { universidades } from "./caja-universidades.mjs";
import { traficoNavarra } from "./caja-navarra.mjs";
import { fgcViajeros } from "./caja-fgc.mjs";
import { cineEspanol } from "./caja-cine.mjs";
import { traspasosComunidades } from "./caja-traspasos.mjs";
import { balearesPoblacion } from "./caja-baleares-iph.mjs";
import { viviendasTuristicasAndalucia } from "./caja-andalucia-vut.mjs";
import { viviendasTuristicasValencia } from "./caja-valencia-vut.mjs";

export { PROVINCIAS, comunidad, latin1, leerCsv, lineasDe, numero, utf8 };

/* ---------- INE: precio de la comida ---------- */

/** Los trece grupos, por su número (01…13), y delante el total. */
const GRUPOS = ["Todo", "Comida y bebidas sin alcohol", "Alcohol y tabaco", "Ropa y calzado", "Vivienda, agua y luz", "Muebles y cosas de casa", "Sanidad", "Transporte", "Teléfono e internet", "Ocio y cultura", "Enseñanza", "Restaurantes y hoteles", "Seguros y bancos", "Cuidado personal y otros"];

export function comida(texto) {
  const filas = conCabecera(texto, ";", ["Tipo de dato", "Periodo", "Total"]);
  const [columna] = Object.keys(filas[0]);
  const serie = (tipo, grupo) => new Map(filas.filter((f) => f["Tipo de dato"] === tipo && (f[columna] === grupo || f[columna].startsWith(`${grupo} `))).map((f) => [periodoIne(f.Periodo), numero(f.Total)]).filter(([, v]) => v != null));
  const [anual, todo, mensual] = [serie("Variación anual", "01"), serie("Variación anual", "Índice general"), serie("Variación mensual", "01")];
  const periodos = [...anual.keys()].sort(), hasta = periodos.at(-1);
  exige(anual.size > 24 && todo.has(hasta), "la tabla del IPC por grupos viene incompleta");
  const grupos = GRUPOS.map((nombre, i) => {
    const codigo = i ? String(i).padStart(2, "0") : "Índice general";
    const [a, m] = [serie("Variación anual", codigo), serie("Variación mensual", codigo)];
    return [nombre, a.get(hasta) ?? null, a.get(haceUnAno(hasta)) ?? null, m.get(hasta) ?? null];
  });
  return {
    hasta,
    cifras: [
      { valor: anual.get(hasta), decimales: 1, unidad: "%", texto: "más cara la comida que hace un año", signo: true },
      { valor: todo.get(hasta), decimales: 1, unidad: "%", texto: "han subido todos los precios juntos (IPC)", signo: true },
      { valor: mensual.get(hasta), decimales: 1, unidad: "%", texto: "ha cambiado la comida en el último mes", signo: true },
    ],
    graficos: [{ titulo: "La comida y el resto, año a año", nota: "Cuánto han subido los precios frente al mismo mes del año anterior.", periodos, unidad: "%", decimales: 1, series: [{ nombre: "Comida y bebidas sin alcohol", valores: periodos.map((p) => anual.get(p)) }, { nombre: "Todos los precios", valores: periodos.map((p) => todo.get(p) ?? null) }] }],
    tablas: [{ titulo: "Todos los grupos", nota: "Los trece grupos en que el INE reparte lo que compramos.", columnas: [{ id: "grupo", nombre: "Grupo" }, { id: "anual", nombre: "En un año", unidad: "%", decimales: 1, signo: true }, { id: "antes", nombre: "Hace un año", unidad: "%", decimales: 1, signo: true }, { id: "mes", nombre: "En un mes", unidad: "%", decimales: 1, signo: true }], filas: grupos.slice(1), pie: grupos[0], orden: "anual" }],
  };
}

/* ---------- INE: precio de la vivienda por comunidades ---------- */

export function viviendaComunidades(texto) {
  const filas = leerCsv(texto, ";").slice(1).map(([, lugar, clase, tipo, periodo, valor]) => ({ lugar: lugar ? comunidad(lugar) : "España", clase, tipo, periodo: periodoIne(periodo), valor: numero(valor) }));
  exige(filas.every((f) => f.lugar), "hay una comunidad que no conocemos");
  const anual = filas.filter((f) => f.tipo === "Variación anual" && f.valor != null);
  const serie = (lugar, clase = "General") => new Map(anual.filter((f) => f.lugar === lugar && f.clase === clase).map((f) => [f.periodo, f.valor]));
  const espana = serie("España"), periodos = [...espana.keys()].sort(), hasta = periodos.at(-1);
  exige(periodos.length > 20, "la tabla de la vivienda viene incompleta");
  const fila = (lugar) => [lugar, serie(lugar).get(hasta) ?? null, serie(lugar, "Vivienda nueva").get(hasta) ?? null, serie(lugar, "Vivienda segunda mano").get(hasta) ?? null, serie(lugar).get(haceUnAno(hasta)) ?? null];
  const tabla = COMUNIDADES.map(fila).filter((f) => f[1] != null).sort((a, b) => b[1] - a[1]);
  exige(tabla.length >= 17, "faltan comunidades");
  // Ceuta y Melilla son muy pequeñas y sus precios saltan: salen en la tabla, pero no de extremo.
  const grandes = tabla.filter(([l]) => l !== "Ceuta" && l !== "Melilla"), [mas, menos] = [grandes[0], grandes.at(-1)];
  return {
    hasta,
    cifras: [
      { valor: espana.get(hasta), decimales: 1, unidad: "%", texto: "han subido las casas en España en un año", signo: true },
      { valor: mas[1], decimales: 1, unidad: "%", texto: `en ${mas[0]}, donde más`, signo: true },
      { valor: menos[1], decimales: 1, unidad: "%", texto: `en ${menos[0]}, donde menos`, signo: true },
    ],
    graficos: [{ titulo: `España, ${mas[0]} y ${menos[0]}`, nota: "Cuánto ha subido el precio de las casas frente al mismo trimestre del año anterior: España y las dos comunidades que hoy están en los extremos.", periodos, unidad: "%", decimales: 1, series: ["España", mas[0], menos[0]].map((l) => ({ nombre: l, valores: periodos.map((p) => serie(l).get(p) ?? null) })) }],
    tablas: [{ titulo: "Las comunidades, una a una", nota: "Subida en un año, con las casas nuevas y las de segunda mano por separado.", columnas: [{ id: "lugar", nombre: "Comunidad" }, { id: "anual", nombre: "En un año", unidad: "%", decimales: 1, signo: true }, { id: "nueva", nombre: "Nuevas", unidad: "%", decimales: 1, signo: true }, { id: "usada", nombre: "Segunda mano", unidad: "%", decimales: 1, signo: true }, { id: "antes", nombre: "Hace un año", unidad: "%", decimales: 1, signo: true }], filas: tabla, pie: fila("España"), orden: "anual" }],
  };
}

/* ---------- Generalitat: alquiler ---------- */

const TRIMESTRES = ["gener-març", "abril-juny", "juliol-setembre", "octubre-desembre"];
/** «2026-Q1» → «primer trimestre de 2026» */
const trimestre = (p) => `${["primer", "segundo", "tercer", "cuarto"][p.at(-1) - 1]} trimestre de ${p.slice(0, 4)}`;
/** «Hospitalet de Llobregat, l' → «l'Hospitalet de Llobregat». */
export const nombreCatalan = (n) => n.replace(/^(.*), (l'|el|la|els|les|l’)$/i, (_, resto, articulo) => (/['’]$/.test(articulo) ? articulo + resto : `${articulo} ${resto}`)).replace(/^./, (c) => c.toUpperCase());

export function alquilerCataluna(texto) {
  const filas = conCabecera(texto, ",", ["ambit_territorial", "codi_territorial", "nom_territori", "any", "periode", "habitatges", "renda"])
    .filter((f) => f.ambit_territorial === "Municipi" && TRIMESTRES.includes(f.periode))
    .map((f) => ({ codigo: f.codi_territorial, nombre: nombreCatalan(f.nom_territori), periodo: `${f.any}-Q${TRIMESTRES.indexOf(f.periode) + 1}`, contratos: Number(f.habitatges) || 0, renta: f.renda === "" ? null : Number(f.renda) }));
  const periodos = [...new Set(filas.map((f) => f.periodo))].sort(), hasta = periodos.at(-1);
  exige(periodos.length >= 4, "faltan trimestres del alquiler");
  const de = agrupa(filas, (f) => f.codigo);
  const en = (codigo, p) => de.get(codigo)?.find((f) => f.periodo === p);
  const ultimas = filas.filter((f) => f.periodo === hasta);
  const contratos = suma(ultimas.map((f) => f.contratos));
  const tabla = ultimas.filter((f) => f.renta != null).map((f) => { const antes = en(f.codigo, haceUnAno(hasta))?.renta ?? null; return [f.nombre, redondea(f.renta, 0), cambio(f.renta, antes), f.contratos]; }).sort((a, b) => b[3] - a[3]);
  const bcn = en("08019", hasta);
  exige(bcn?.renta && tabla.length > 100, "faltan municipios del alquiler");
  // La media de Cataluña no viene en el fichero: se pesa cada municipio por sus contratos.
  // Un trimestre a medias no se dibuja: el primero de 2026 vino solo con los municipios de la A a la B, casi
  // todos los contratos eran de Barcelona y la media subía 200 euros de golpe.
  const conDato = new Map(periodos.map((p) => [p, filas.filter((f) => f.periodo === p && f.renta != null)]));
  const lleno = Math.max(...[...conDato.values()].map((con) => con.length)) / 2;
  const aMedias = periodos.filter((p) => conDato.get(p).length < lleno);
  const mediaDe = (p) => { const con = conDato.get(p); if (con.length < lleno) return null; return redondea(suma(con.map((f) => f.renta * f.contratos)) / suma(con.map((f) => f.contratos)), 0); };
  return {
    hasta,
    cifras: [
      { valor: redondea(bcn.renta, 0), decimales: 0, unidad: "€", texto: "al mes, de media, en los contratos firmados en Barcelona" },
      { valor: mediaDe(hasta), decimales: 0, unidad: "€", texto: "al mes, de media, en los municipios con dato" },
      { valor: contratos, decimales: 0, unidad: "", texto: "contratos firmados en el trimestre en toda Cataluña" },
    ],
    graficos: [{ titulo: "Barcelona y el conjunto", nota: ["Alquiler medio al mes en los contratos firmados cada trimestre.", ...aMedias.map((p) => `El ${trimestre(p)} falta en la línea de los municipios: la Generalitat solo dio el alquiler de ${conDato.get(p).length}.`)].join(" "), periodos, unidad: "€", decimales: 0, series: [{ nombre: "Barcelona", valores: periodos.map((p) => redondea(en("08019", p)?.renta ?? null, 0)) }, { nombre: "Municipios con dato", valores: periodos.map(mediaDe) }] }],
    tablas: [{ titulo: "Municipio a municipio", nota: `Los ${tabla.length} municipios con dato este trimestre. Donde se firman muy pocos contratos, la Generalitat no da la media.`, columnas: [{ id: "municipio", nombre: "Municipio" }, { id: "renta", nombre: "Alquiler al mes", unidad: "€", decimales: 0 }, { id: "ano", nombre: "En un año", unidad: "%", decimales: 1, signo: true }, { id: "contratos", nombre: "Contratos", decimales: 0 }], filas: tabla, orden: "contratos" }],
  };
}

/* ---------- Generalitat: delitos ---------- */

/** Del catalán del fichero al castellano. Lo que no esté aquí sale como viene. */
const DELITOS = {
  Furt: "Hurtos", Estafes: "Estafas", Danys: "Daños", Lesions: "Lesiones", "Robatori amb força": "Robos con fuerza", "Robatori amb força interior vehicle": "Robos dentro de vehículos",
  "Robatori amb violència i/o intimidació": "Robos con violencia o amenazas", Amenaces: "Amenazas", "Conduir sense permís": "Conducir sin carné", "Apropiació indeguda": "Quedarse con lo ajeno (apropiación indebida)",
  "Conduir sota els efectes d'alcohol i drogues": "Conducir bebido o drogado", "Robatori i furt d'us de vehicle": "Robos de vehículos", "Trencament de condemna": "Quebrantar una condena",
  "Altres delictes contra l'ordre públic": "Otros contra el orden público", "Contra la salut pública": "Contra la salud pública (drogas)", "Ocupació immobles": "Ocupación de inmuebles", Coaccions: "Coacciones",
  "Agressions sexuals i Abusos sexuals": "Agresiones y abusos sexuales", "De la usurpació de l'estat civil": "Suplantar a otra persona", "Descobriment i revelació de secrets": "Descubrir y contar secretos", "Falsedats documentals": "Documentos falsos",
};
const REGIONES = { "Regió Virtual": "Denuncias por internet", "RP Metropolitana Barcelona": "Barcelona", "RP Metropolitana Nord": "Metropolitana Norte", "RP Metropolitana Sud": "Metropolitana Sur", "RP Central": "Central", "RP Ponent": "Ponent (Lleida)", "RP Terres de l'Ebre": "Terres de l'Ebre" };

export function delitosCataluna(texto) {
  const filas = conCabecera(texto, ",", ["mes", "any", "regi_policial_rp", "tipus_de_fet", "coneguts"])
    .map((f) => ({ periodo: `${f.any}-${f.mes.padStart(2, "0")}`, region: f.regi_policial_rp.replace(/\s+/g, " ").trim(), tipo: f.tipus_de_fet.trim(), n: Number(f.coneguts) || 0 }));
  const meses = [...agrupa(filas, (f) => f.periodo)].map(([p, l]) => [p, suma(l.map((f) => f.n))]).sort(([a], [b]) => (a < b ? -1 : 1));
  const hasta = meses.at(-1)?.[0], ano = hasta?.slice(0, 4), mes = hasta?.slice(5);
  exige(meses.length >= 12, "faltan meses de los delitos");
  // Lo que va de año, frente a los mismos meses del anterior.
  const [este, otro] = [ano, String(ano - 1)].map((a) => filas.filter((f) => f.periodo.startsWith(a) && f.periodo.slice(5) <= mes));
  const total = (l) => suma(l.map((f) => f.n));
  const compara = (clave) => { const antes = agrupa(otro, clave); return [...agrupa(este, clave)].map(([k, l]) => [k, total(l), cambio(total(l), total(antes.get(k) ?? []))]).sort((a, b) => b[1] - a[1]); };
  const tipos = compara((f) => f.tipo).filter((f) => f[1] >= 500).map(([k, ...r]) => [DELITOS[k] ?? k, ...r]);
  const zonas = compara((f) => f.region).map(([k, ...r]) => [REGIONES[k] ?? k.replace(/^RP /, ""), ...r]);
  const columnas = (primera) => [{ id: "que", nombre: primera }, { id: "n", nombre: "Este año", decimales: 0 }, { id: "ano", nombre: "Frente al anterior", unidad: "%", decimales: 1, signo: true }];
  const pie = ["Todos", total(este), cambio(total(este), total(otro))];
  return {
    hasta,
    cifras: [
      { valor: meses.at(-1)[1], decimales: 0, unidad: "", texto: "delitos conocidos en el último mes" },
      { valor: total(este), decimales: 0, unidad: "", texto: `en lo que va de ${ano}` },
      { valor: pie[2], decimales: 1, unidad: "%", texto: `frente a los mismos meses de ${ano - 1}`, signo: true },
    ],
    graficos: [{ titulo: "Mes a mes", nota: "Delitos que conocieron los Mossos cada mes, por denuncia o por su propio trabajo.", periodos: meses.map(([p]) => p), unidad: "", decimales: 0, desdeCero: true, series: [{ nombre: "Delitos conocidos", valores: meses.map(([, n]) => n) }] }],
    tablas: [
      { titulo: "Qué delitos", nota: `Los que pasan de 500 en lo que va de ${ano}.`, columnas: columnas("Delito"), filas: tipos, pie, orden: "n" },
      { titulo: "Dónde", nota: "Por región policial. Las denuncias por internet van aparte: el fichero no dice de dónde son.", columnas: columnas("Zona"), filas: zonas, pie, orden: "n" },
    ],
  };
}

/* ---------- SEPE: contratos ---------- */

/** Un fichero por año, del más viejo al más nuevo: en enero, el mes anterior está en el del año pasado. */
export function contratos(...textos) {
  const leidos = textos.map((t) => leerCsv(t, ";")), lineas = leidos.at(-1);
  const cabecera = lineas[1].map((c) => c.replace(/\s+/g, " ").trim());
  const col = (nombre) => { const i = cabecera.indexOf(nombre); exige(i >= 0, `falta la columna «${nombre}»`); return i; };
  exige(leidos.every((l) => l[1].length === lineas[1].length && l[1].every((c, i) => c.replace(/\s+/g, " ").trim() === cabecera[i])), "los contratos cambian de columnas de un año a otro");
  const TOTAL = col("Total Contratos"), PROVINCIA = col("Codigo Provincia");
  const sexos = ["hombres", "mujeres"];
  const grupos = {
    Indefinidos: sexos.map((s) => col(`Contratos iniciales indefinidos ${s}`)),
    Temporales: sexos.map((s) => col(`Contratos iniciales temporales ${s}`)),
    "Pasados a indefinidos": sexos.map((s) => col(`Contratos convertidos en indefinidos ${s}`)),
  };
  const sectores = { Servicios: col("Contratos Servicios"), Industria: col("Contratos Industria"), Agricultura: col("Contratos Agricultura"), Construcción: col("Contratos Construcción") };
  // Donde hay de uno a cuatro, el SEPE escribe «<5»: no se suman y se cuenta cuántos son.
  const v = (f, i) => (f[i] === "<5" ? 0 : Number(f[i]) || 0);
  const filas = leidos.flatMap((l) => l.slice(2)).filter((f) => /^\d{6}$/.test(f[0].trim()));
  const porMes = [...agrupa(filas, (f) => `${f[0].slice(0, 4)}-${f[0].slice(4, 6)}`)].sort(([a], [b]) => (a < b ? -1 : 1));
  exige(porMes.length, "no hay ningún mes de contratos");
  const periodos = porMes.map(([p]) => p), hasta = periodos.at(-1), [previo, ultimo] = [porMes.at(-2)?.[1], porMes.at(-1)[1]];
  exige(filas.every((f) => PROVINCIAS[f[PROVINCIA] - 1]), "hay una provincia que no conocemos");
  exige(ultimo.length > 8000, "faltan municipios en los contratos");
  const de = (l, cols) => suma(l.map((f) => suma(cols.map((c) => v(f, c)))));
  const total = de(ultimo, [TOTAL]);
  const tapados = ultimo.filter((f) => f[TOTAL] === "<5").length;
  const antes = agrupa(previo ?? [], (f) => PROVINCIAS[f[PROVINCIA] - 1]);
  const provincias = [...agrupa(ultimo, (f) => PROVINCIAS[f[PROVINCIA] - 1])].map(([p, l]) => { const n = de(l, [TOTAL]); return [p, n, cambio(n, de(antes.get(p) ?? [], [TOTAL])), redondea((100 * de(l, [...grupos.Indefinidos, ...grupos["Pasados a indefinidos"]])) / n)]; }).sort((a, b) => b[1] - a[1]);
  const fijos = (l) => redondea((100 * de(l, [...grupos.Indefinidos, ...grupos["Pasados a indefinidos"]])) / de(l, [TOTAL]));
  return {
    hasta, tapados,
    cifras: [
      { valor: total, decimales: 0, unidad: "", texto: "contratos firmados en el último mes" },
      { valor: fijos(ultimo), decimales: 1, unidad: "%", texto: "son indefinidos, contando los que pasan a serlo" },
      { valor: suma(porMes.filter(([p]) => p.startsWith(hasta.slice(0, 4))).map(([, l]) => de(l, [TOTAL]))), decimales: 0, unidad: "", texto: `en lo que va de ${hasta.slice(0, 4)}` },
    ],
    graficos: [{ titulo: "Indefinidos y temporales", nota: "Contratos firmados cada mes, según de qué tipo son.", periodos, unidad: "", decimales: 0, desdeCero: true, series: Object.entries(grupos).map(([nombre, cols]) => ({ nombre, valores: porMes.map(([, l]) => de(l, cols)) })) }],
    tablas: [
      { titulo: "En qué trabajan", nota: "Los contratos del último mes, por sector.", columnas: [{ id: "sector", nombre: "Sector" }, { id: "n", nombre: "Contratos", decimales: 0 }, { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 }], filas: Object.entries(sectores).map(([s, c]) => [s, de(ultimo, [c]), redondea((100 * de(ultimo, [c])) / total)]), orden: "n" },
      { titulo: "Provincia a provincia", nota: "Contratos del último mes, cuánto cambian frente al mes anterior y qué parte son indefinidos.", columnas: [{ id: "provincia", nombre: "Provincia" }, { id: "n", nombre: "Contratos", decimales: 0 }, { id: "mes", nombre: "En un mes", unidad: "%", decimales: 1, signo: true }, { id: "fijos", nombre: "Indefinidos", unidad: "%", decimales: 1 }], filas: provincias, pie: ["España", total, previo ? cambio(total, de(previo, [TOTAL])) : null, fijos(ultimo)], orden: "n" },
    ],
  };
}

/* ---------- Eurostat ---------- */

/** Una serie de un JSON-stat, con las dimensiones de `fijo` elegidas: [[periodo, valor]]. */
export function eurostat(json, fijo) {
  const orden = json.id.map((k) => Object.entries(json.dimension[k].category.index).sort((a, b) => a[1] - b[1]).map(([c]) => c));
  return orden[json.id.indexOf("time")].map((t, i) => {
    let k = 0;
    json.id.forEach((dim, j) => { k = k * json.size[j] + (dim === "time" ? i : dim in fijo ? orden[j].indexOf(fijo[dim]) : 0); });
    return [t, json.value[k] ?? null];
  });
}

export function deuda(json) {
  const s = (geo, na_item) => new Map(eurostat(json, { geo, na_item }).filter(([, v]) => v != null));
  const [es, ue, saldo, saldoUe] = [s("ES", "GD"), s("EU27_2020", "GD"), s("ES", "B9"), s("EU27_2020", "B9")];
  const periodos = [...es.keys()].sort(), hasta = periodos.at(-1);
  exige(periodos.length > 20 && saldo.has(hasta), "la tabla de la deuda viene incompleta");
  const maximo = Math.max(...es.values()), cuando = periodos.find((p) => es.get(p) === maximo);
  return {
    hasta,
    cifras: [
      { valor: es.get(hasta), decimales: 1, unidad: "% del PIB", texto: `debían todas las administraciones al acabar ${hasta}` },
      { valor: saldo.get(hasta), decimales: 1, unidad: "% del PIB", texto: saldo.get(hasta) < 0 ? "faltó ese año entre lo que ingresaron y lo que gastaron (déficit)" : "sobró ese año", signo: true },
      { valor: maximo, decimales: 1, unidad: "% del PIB", texto: `fue el máximo de la serie, en ${cuando}` },
    ],
    graficos: [
      { titulo: "La deuda, España y la Unión Europea", nota: "Deuda de todas las administraciones, en porcentaje de lo que produce el país en un año (PIB).", periodos, unidad: "%", decimales: 1, desdeCero: true, series: [{ nombre: "España", valores: periodos.map((p) => es.get(p)) }, { nombre: "Unión Europea", valores: periodos.map((p) => ue.get(p) ?? null) }] },
      { titulo: "El saldo de cada año", nota: "Lo que sobra o, con signo menos, lo que falta (déficit), en porcentaje del PIB.", periodos, unidad: "%", decimales: 1, series: [{ nombre: "España", valores: periodos.map((p) => saldo.get(p) ?? null) }, { nombre: "Unión Europea", valores: periodos.map((p) => saldoUe.get(p) ?? null) }] },
    ],
    tablas: [{ titulo: "Año a año", nota: "En porcentaje del PIB.", columnas: [{ id: "ano", nombre: "Año" }, { id: "es", nombre: "Deuda, España", unidad: "%", decimales: 1 }, { id: "ue", nombre: "Deuda, UE", unidad: "%", decimales: 1 }, { id: "saldo", nombre: "Saldo, España", unidad: "%", decimales: 1, signo: true }], filas: periodos.map((p) => [p, es.get(p), ue.get(p) ?? null, saldo.get(p) ?? null]).reverse() }],
  };
}

/** Los terremotos de los últimos 30 días del fichero del IGN: cuántos, hasta qué día y los de cada día completo. */
export function sismos(texto) {
  const lista = [...(texto.split("dias30")[1] ?? "").matchAll(/"evid":"(\w+)".*?"fecha":"(\d{4}-\d\d-\d\d)/g)];
  const dias = {};
  for (const [, , dia] of new Map(lista.map((m) => [m[1], m])).values()) dias[dia] = (dias[dia] ?? 0) + 1;
  const orden = Object.entries(dias).sort(([a], [b]) => (a < b ? -1 : 1));
  if (orden.length < 25) throw new Error(`el fichero de terremotos solo trae ${orden.length} días`);
  return { cuantos: suma(orden.map((x) => x[1])), hasta: orden.at(-1)[0], porDia: orden.slice(1).map((x) => x[1]) };
}

/** Las cifras de la lista que no están en otros ficheros de la web: Eurostat y el catálogo. */
export function cifrasSueltas({ pib, paro, inflacion, organismos, estado, terremotos }) {
  const con = (json, fijo) => eurostat(json, fijo).filter(([, v]) => v != null);
  const filas = leerCsv(organismos).slice(1);
  return {
    pib: con(pib, { geo: "ES" }).slice(-80), paro: con(paro, { geo: "ES", age: "TOTAL" }).slice(-72), inflacion: con(inflacion, { geo: "ES" }).slice(-72),
    catalogo: { conjuntos: suma(filas.map((f) => Number(f.at(-1)) || 0)), organismos: filas.length, estado: leerCsv(estado).length - 1 },
    terremotos: sismos(terremotos),
  };
}

/* ---------- Ministerio de Sanidad: listas de espera ---------- */

const NUMEROS = /((?:\s-?[\d.]+(?:,\d+)?|\s-)+)$/;
/** «Oftalmología 181.488 11.392 …» → [nombre, números]. */
function filaDe(linea) {
  const m = NUMEROS.exec(linea);
  return m && m.index ? [linea.slice(0, m.index).trim(), m[1].trim().split(/\s+/).map(numero)] : null;
}
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** «Situación a 30 de Junio de 2026» → 2026-06-30. */
function fechaInforme(paginas) {
  const m = /Situaci[oó]n a (\d+) de (\w+) de (\d{4})/i.exec(lineasDe(paginas[0]).join(" "));
  exige(m && MESES.includes(m[2].toLowerCase()), "el informe no dice su fecha");
  return `${m[3]}-${String(MESES.indexOf(m[2].toLowerCase()) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}
const pagina = (paginas, ...pistas) => {
  const l = paginas.map(lineasDe).find((lineas) => pistas.every((p) => lineas.join("\n").includes(p)));
  exige(l, `no encuentro la página de «${pistas[0]}»`);
  return l;
};
const ESPECIALIDADES = { "Cirugía General y de Digestivo": "Cirugía general y digestivo", "Angiología /Cir. Vascular": "Cirugía vascular", "C.Gral y A.Digestivo": "Cirugía general", ORL: "Garganta, nariz y oído", Traumatología: "Traumatología (huesos)", Dermatología: "Dermatología (piel)", Oftalmología: "Oftalmología (ojos)" };
const especialidad = (n) => ESPECIALIDADES[n] ?? n;

/**
 * Las fotos del gráfico de la evolución: cada fecha, con la cifra de la barra que tiene encima. En algún informe viejo la
 * página está girada y las fechas van de arriba abajo. Se comprueba que la barra más alta lleva la cifra más alta;
 * `holgura` son los puntos que puede bailar un rótulo, que en los informes viejos están puestos a mano.
 */
export function evolucionEspera(pagina, holgura = 0.5) {
  const fechas = pagina.texts.filter((t) => /^(Jun|Dic) \d\d$/.test(t.str)), ancho = (eje) => Math.max(...fechas.map((t) => t[eje])) - Math.min(...fechas.map((t) => t[eje]));
  const [alo, alto] = ancho("y1") > ancho("x0") ? ["y1", "x0"] : ["x0", "y1"];
  // Los del eje son números redondos (400.000, 450.000…).
  const barras = pagina.texts.filter((t) => /^\d{3}\.\d{3}$/.test(t.str) && numero(t.str) % 50_000).map((t) => ({ donde: t[alo], alto: t[alto], valor: numero(t.str) })), deSobra = new Set(barras);
  exige(fechas.length >= 5 && barras.length === fechas.length, "el gráfico de la evolución no se deja leer");
  const parejas = fechas.map((t) => {
    const b = barras.reduce((a, x) => (Math.abs(x.donde - t[alo]) < Math.abs(a.donde - t[alo]) ? x : a));
    deSobra.delete(b);
    return [`20${t.str.slice(4)}-${t.str.startsWith("Jun") ? "06" : "12"}`, b.valor];
  });
  const porValor = [...barras].sort((a, b) => b.valor - a.valor);
  exige(!deSobra.size && porValor.every((b, i) => !i || b.alto >= porValor[i - 1].alto - holgura), "las barras de la evolución no cuadran con sus cifras");
  return parejas.sort(([a], [b]) => (a < b ? -1 : 1));
}

/** La evolución de un informe de otros años, o null si no trae ese gráfico. */
export function leerEvolucionEspera(paginas) {
  for (const p of paginas) {
    if (!/tiempo medio de espera/i.test(lineasDe(p).join("\n"))) continue;
    try { return evolucionEspera(p, 20); } catch { /* en otra página, quizá */ }
  }
  return null;
}

export function listaEspera(paginas) {
  const hasta = fechaInforme(paginas);
  const quirurgica = pagina(paginas, "SITUACIÓN DE LA LISTA DE ESPERA QUIRÚRGICA EN EL SNS", "Distribución por especialidades").map(filaDe).filter((f) => f?.[1].length === 8);
  const total = quirurgica.find(([n]) => n === "TOTAL")?.[1];
  const especialidades = quirurgica.filter(([n]) => n !== "TOTAL").map(([n, v]) => [especialidad(n), v[0], v[6 - 1], v[4], v[1]]);
  exige(total && especialidades.length >= 12, "faltan especialidades en el informe");
  // Los pacientes suman el total, salvo los que vienen sin codificar.
  exige(Math.abs(suma(especialidades.map((e) => e[1])) - total[0]) <= total[0] * 0.01, "las especialidades no suman el total");
  const consultas = pagina(paginas, "SITUACIÓN DE LA LISTA DE ESPERA DE CONSULTAS EXTERNAS EN EL SNS", "Total primeras consultas").map(filaDe).filter((f) => f?.[1].length === 3).map(([n, v]) => [especialidad(n), v[2], v[1], v[0]]);
  exige(consultas.length >= 8, "faltan las consultas del informe");
  const deConsultas = pagina(paginas, "SITUACIÓN DE LA LISTA DE ESPERA DE CONSULTAS DEL SNS", "Tasa por 1000").map(filaDe).find((f) => f?.[0] === "TOTAL")?.[1];
  exige(deConsultas?.length === 3, "falta el total de las consultas");
  const evolucion = evolucionEspera(paginas.find((p) => { const t = lineasDe(p).join("\n"); return t.includes("Pacientes en espera estructural, tiempo medio de espera"); }) ?? { texts: [] });
  exige(evolucion.at(-1)[1] === total[0], "la evolución no acaba en el total");
  return {
    hasta,
    cifras: [
      { valor: total[0], decimales: 0, unidad: "", texto: "personas esperan para operarse" },
      { valor: total[5], decimales: 0, unidad: "días", texto: "llevan esperando de media" },
      { valor: deConsultas[1], decimales: 0, unidad: "días", texto: "de media, para la primera consulta con el especialista" },
    ],
    graficos: [{ titulo: "Quien espera una operación", nota: "Personas en la lista en cada foto, a finales de junio y de diciembre.", periodos: evolucion.map(([p]) => p), unidad: "", decimales: 0, desdeCero: true, series: [{ nombre: "Personas en espera", valores: evolucion.map(([, v]) => v) }] }],
    tablas: [
      { titulo: "Para operarse, por especialidad", nota: "La media de días es la de quienes siguen esperando, no lo que tardó quien ya se ha operado.", columnas: [{ id: "que", nombre: "Especialidad" }, { id: "n", nombre: "Personas", decimales: 0 }, { id: "dias", nombre: "Espera media", unidad: "días", decimales: 0 }, { id: "seis", nombre: "Más de 6 meses", unidad: "%", decimales: 1 }, { id: "ano", nombre: "En un año", decimales: 0, signo: true }], filas: especialidades, pie: ["Todas", total[0], total[5], total[4], total[1]], orden: "n" },
      { titulo: "Para la primera consulta", nota: "El especialista al que manda el médico de cabecera. Se cuenta también a quien aún no tiene cita.", columnas: [{ id: "que", nombre: "Especialidad" }, { id: "dias", nombre: "Espera media", unidad: "días", decimales: 0 }, { id: "sesenta", nombre: "Más de 60 días", unidad: "%", decimales: 1 }, { id: "tasa", nombre: "Por mil habitantes", decimales: 1 }], filas: consultas, pie: ["Todas", deConsultas[1], deConsultas[2], deConsultas[0]], orden: "dias" },
    ],
  };
}

export function listaEsperaComunidades(paginas) {
  const hasta = fechaInforme(paginas);
  // Son varias tablas seguidas con las mismas filas: cada una empieza en su título.
  const tablas = new Map();
  for (const lineas of paginas.map(lineasDe)) {
    const consultas = lineas.some((l) => l.includes("LISTA DE ESPERA DE CONSULTAS")), procesos = lineas.some((l) => /procesos seleccionados/i.test(l));
    if (procesos) continue;
    let titulo = null;
    for (const l of lineas) {
      const t = /^(Número de pacientes en espera|Tasas? de pacientes|Pacientes por 1000|Tiempo medio de espera|Porcentaje de)/i.exec(l);
      if (t) { titulo = `${consultas ? "consulta" : "operación"}:${/^Número/i.test(l) ? "n" : /^Tiempo/i.test(l) ? "dias" : /^Porcentaje/i.test(l) ? "tarde" : "tasa"}`; continue; }
      const fila = titulo && filaDe(l), lugar = fila && comunidad(fila[0]);
      if (!lugar || fila[1].length < 9) continue;
      if (!tablas.has(titulo)) tablas.set(titulo, new Map());
      tablas.get(titulo).set(lugar, fila[1].at(-1));
    }
  }
  const v = (tabla, lugar) => tablas.get(tabla)?.get(lugar) ?? null;
  const filas = COMUNIDADES.map((c) => [c, v("operación:dias", c), v("operación:tarde", c), v("operación:tasa", c), v("operación:n", c), v("consulta:dias", c)]);
  exige(filas.every((f) => f.slice(1, 5).every((x) => x != null)), "faltan comunidades en el informe");
  const orden = [...filas].sort((a, b) => b[1] - a[1]), [mas, menos] = [orden[0], orden.at(-1)];
  const consulta = [...filas].filter((f) => f[5] != null).sort((a, b) => b[5] - a[5])[0];
  return {
    hasta,
    cifras: [
      { valor: mas[1], decimales: 0, unidad: "días", texto: `de media para operarse en ${mas[0]}, la espera más larga` },
      { valor: menos[1], decimales: 0, unidad: "días", texto: `en ${menos[0]}, la más corta` },
      ...(consulta ? [{ valor: consulta[5], decimales: 0, unidad: "días", texto: `para la primera consulta en ${consulta[0]}, donde más se tarda` }] : []),
    ],
    graficos: [],
    tablas: [{ titulo: "Las comunidades, una a una", nota: "Cada comunidad manda sus datos, y no todas cuentan igual: compáralas con cuidado.", columnas: [{ id: "lugar", nombre: "Comunidad" }, { id: "dias", nombre: "Para operarse", unidad: "días", decimales: 0 }, { id: "seis", nombre: "Más de 6 meses", unidad: "%", decimales: 1 }, { id: "tasa", nombre: "Por mil habitantes", decimales: 1 }, { id: "n", nombre: "Personas", decimales: 0 }, { id: "consulta", nombre: "Primera consulta", unidad: "días", decimales: 0 }], filas: orden, orden: "dias" }],
  };
}

/* ---------- Aire ---------- */

/** [en el fichero, nombre entero, el corto para la leyenda y las columnas] */
export const GASES = [["NO2", "Dióxido de nitrógeno (NO₂)", "NO₂"], ["PM10", "Partículas PM10", "PM10"], ["PM2.5", "Partículas PM2,5", "PM2,5"], ["O3", "Ozono (O₃)", "O₃"]];
/** Con menos horas, la media de un día no dice nada. */
const HORAS_MINIMAS = 18;

/**
 * De [{ estacion, gas, dia, valores }] a la página. El último día es el último con la mitad de las
 * estaciones, por lo menos, completas: la fuente se graba de madrugada, y el día en curso va a medias.
 * En el gráfico van los últimos `cuantos` días.
 */
function aire(medidas, cuantos, unidad = "µg/m³") {
  const dias = new Map(); // gas → día → [[estación, media]]
  for (const { estacion, gas, dia, valores } of medidas) {
    if (valores.length < HORAS_MINIMAS) continue;
    if (!dias.has(gas)) dias.set(gas, new Map());
    if (!dias.get(gas).has(dia)) dias.get(gas).set(dia, new Map());
    dias.get(gas).get(dia).set(estacion, media(valores));
  }
  const no2 = dias.get("NO2") ?? new Map(), muchas = Math.max(0, ...[...no2.values()].map((d) => d.size)) / 2;
  const periodos = [...no2].filter(([, d]) => d.size > muchas).map(([dia]) => dia).sort().slice(-cuantos), hasta = periodos.at(-1);
  exige(periodos.length, "no hay ningún día completo de medidas");
  const de = (gas, dia) => { const d = dias.get(gas)?.get(dia); return d?.size ? redondea(media([...d.values()])) : null; };
  const ultimo = GASES.map(([gas]) => dias.get(gas)?.get(hasta) ?? new Map());
  const estaciones = [...new Set(ultimo.flatMap((d) => [...d.keys()]))].map((e) => [e, ...ultimo.map((d) => redondea(d.get(e) ?? null))]);
  return {
    hasta,
    cifras: GASES.slice(0, 3).map(([gas, nombre]) => ({ valor: de(gas, hasta), decimales: 1, unidad, texto: `${nombre}, media del último día completo` })).filter((c) => c.valor != null),
    graficos: [{ titulo: "Día a día", nota: "Media de todas las estaciones.", periodos, unidad, decimales: 1, desdeCero: true, series: GASES.map(([gas, , nombre]) => ({ nombre, valores: periodos.map((d) => de(gas, d)) })).filter((s) => s.valores.some((x) => x != null)) }],
    tablas: [{ titulo: "Estación a estación", nota: `Media del día, en ${unidad}. Sin dato, donde no se mide o faltan horas.`, columnas: [{ id: "estacion", nombre: "Estación" }, ...GASES.map(([gas, , nombre]) => ({ id: gas, nombre, decimales: 1 }))], filas: estaciones.sort((a, b) => (b[1] ?? -1) - (a[1] ?? -1)), orden: "NO2" }],
  };
}

/** Un fichero por mes. Con el anterior delante, el gráfico no empieza de cero cada día 1. */
export function aireCataluna(textos, dias = 31) {
  const filas = textos.flatMap((t) => conCabecera(t, ",", ["nom_estacio", "data", "contaminant", "h01", "h24"]));
  const horas = Array.from({ length: 24 }, (_, i) => `h${String(i + 1).padStart(2, "0")}`);
  return aire(filas.map((f) => ({ estacion: f.nom_estacio, gas: f.contaminant, dia: f.data.slice(0, 10), valores: horas.map((h) => f[h]).filter((v) => v !== "").map(Number) })), dias);
}

const ESTACION = { AV: "Av.", ARRAIZ: "Arraiz" };
/** «AV_GASTEIZ» → «Av. Gasteiz». */
export const nombreEstacion = (n) => n.split("_").map((p) => ESTACION[p] ?? (/\d/.test(p) || p.length < 2 ? p : p === "DE" ? "de" : p[0].toUpperCase() + p.slice(1).toLowerCase())).join(" ");

/** Un fichero por año. Solo los últimos `dias`, que en la página es lo que cabe. */
export function aireEuskadi(zips, dias = 90) {
  const medidas = [];
  for (const [fichero, bytes] of zips.flatMap((zip) => Object.entries(unzipSync(zip, { filter: (f) => f.name.startsWith("datos_horarios/") })))) {
    const [cabecera, ...lineas] = latin1(bytes).split(/\r?\n/).filter(Boolean).map((l) => l.split(";"));
    const estacion = nombreEstacion(fichero.replace(/^.*\/|\.csv$/gi, ""));
    const cols = GASES.map(([gas]) => [gas, cabecera.findIndex((c) => c.trim().startsWith(`${gas.replace(".", ",")} (`))]).filter(([, i]) => i > 0);
    for (const [dia, filas] of agrupa(lineas, (l) => l[0].split("/").reverse().join("-"))) {
      for (const [gas, i] of cols) medidas.push({ estacion, gas, dia, valores: filas.map((f) => numero(f[i])).filter((v) => v != null) });
    }
  }
  return aire(medidas, dias);
}

/* ---------- Las páginas ---------- */

const gente = (lee) => poblacion(JSON.parse(utf8(lee("ine-poblacion-provincias"))));
/** De dónde sale cada página: qué fuentes grabadas lee y cómo. `lee(id)` da los bytes; `cada(id)`, sus periodos; `pdf(id)`, sus páginas. */
export const PAGINAS = [
  { slug: SLUG_CIS, fuentes: [FUENTE_CIS], haz: ({ cada, publicada }) => problemasCis(cada(FUENTE_CIS).map((p) => leerBarometroGrabado(p.bytes())), { publicada }) },
  {
    slug: SLUG_IGUALDAD,
    fuentes: [FUENTE_IGUALDAD],
    haz: ({ todos, publicada, modificado }) =>
      violenciaGenero(todos(FUENTE_IGUALDAD).map(leerResumenIgualdadGrabado), {
        publicada,
        modificado: modificado?.(FUENTE_IGUALDAD),
      }),
  },
  {
    slug: SLUG_AIRE,
    fuentes: [FUENTE_AIRE_EVAL, FUENTE_AIRE_ESTACIONES],
    haz: ({ lee, publicada, modificado }) =>
      calidadAire([lee(FUENTE_AIRE_EVAL)], lee(FUENTE_AIRE_ESTACIONES), {
        publicada,
        actualizado: modificado?.(FUENTE_AIRE_EVAL),
      }),
  },
  { slug: "comida", fuentes: ["ine-ipc-grupos"], haz: ({ lee }) => comida(utf8(lee("ine-ipc-grupos"))) },
  { slug: "vivienda-comunidades", fuentes: ["ine-vivienda-comunidades"], haz: ({ lee }) => viviendaComunidades(utf8(lee("ine-vivienda-comunidades"))) },
  { slug: "alquiler-cataluna", fuentes: ["cat-alquiler"], haz: ({ lee }) => alquilerCataluna(utf8(lee("cat-alquiler"))) },
  { slug: "alquiler-euskadi", fuentes: FUENTES_EMAL, haz: ({ lee }) => alquilerEuskadi(...FUENTES_EMAL.map(lee)) },
  { slug: "contratos", fuentes: ["sepe-contratos"], haz: ({ cada }) => contratos(...cada("sepe-contratos").map((p) => latin1(p.bytes()))) },
  { slug: "deuda-publica", fuentes: ["eurostat-deficit-deuda"], haz: ({ lee }) => deuda(JSON.parse(utf8(lee("eurostat-deficit-deuda")))) },
  { slug: "delitos-cataluna", fuentes: ["cat-delitos"], haz: ({ lee }) => delitosCataluna(utf8(lee("cat-delitos"))) },
  { slug: "lista-de-espera", fuentes: ["sanidad-espera"], haz: async ({ pdf }) => listaEspera(await pdf("sanidad-espera")) },
  { slug: "lista-de-espera-comunidades", fuentes: ["sanidad-espera-comunidades"], haz: async ({ pdf }) => listaEsperaComunidades(await pdf("sanidad-espera-comunidades")) },
  { slug: "aire-cataluna", fuentes: ["cat-aire"], haz: ({ cada }) => aireCataluna(cada("cat-aire").slice(-2).map((p) => utf8(p.bytes()))) },
  { slug: "aire-euskadi", fuentes: ["euskadi-aire"], haz: ({ cada }) => aireEuskadi(cada("euskadi-aire").slice(-2).map((p) => p.bytes())) },
  { slug: "recetas", fuentes: ["sanidad-recetas"], haz: ({ lee, todos, antes }) => recetas(todos("sanidad-recetas").map(utf8), antes, gente(lee)) },
  { slug: "abortos", fuentes: ["sanidad-abortos"], haz: ({ lee, antes }) => abortos(utf8(lee("sanidad-abortos")), antes) },
  { slug: "hospitales", fuentes: ["sanidad-hospitales"], haz: ({ lee, cada, antes }) => { const l = cada("sanidad-hospitales"), { ano, bytes } = l.at(-1); return hospitales(bytes(), ano, { ...antes, ...Object.fromEntries(l.slice(0, -1).map((p) => [p.ano, cuentaHospitales(leerHospitales(p.bytes()))])) }, gente(lee)); } },
  { slug: "gasto-sanitario", fuentes: ["sanidad-gasto"], haz: ({ lee }) => gastoSanitario(lee("sanidad-gasto"), gente(lee)) },
  { slug: "compraventas-vivienda", fuentes: ["mivau-compraventas"], haz: ({ lee }) => compraventasVivienda(utf8(lee("mivau-compraventas"))) },
  { slug: "precio-suelo", fuentes: ["mivau-precio-suelo"], haz: ({ lee }) => precioSuelo(utf8(lee("mivau-precio-suelo"))) },
  { slug: "construccion-vivienda", fuentes: ["mivau-construccion"], haz: ({ lee }) => construccionVivienda(utf8(lee("mivau-construccion"))) },
  { slug: "precios-alimentos", fuentes: ["mapa-precios-alimentos"], haz: ({ lee }) => preciosAlimentos(lee("mapa-precios-alimentos")) },
  {
    slug: SLUG_COSECHAS,
    fuentes: [FUENTE_MAPA_COSECHAS],
    haz: ({ todos, publicada, modificado }) =>
      cosechasMapa(todos(FUENTE_MAPA_COSECHAS).map(leerAvanceMapaGrabado), {
        publicada,
        modificado: modificado?.(FUENTE_MAPA_COSECHAS),
      }),
  },
  {
    slug: SLUG_EMISIONES,
    fuentes: [FUENTE_EMISIONES, FUENTE_EMISIONES_AVANCE],
    haz: ({ todos, publicada }) => emisionesGei(todos(FUENTE_EMISIONES).map(leerEmisionesGeiGrabado), {
      avances: todos(FUENTE_EMISIONES_AVANCE).map(leerAvanceGeiGrabado),
      publicada,
    }),
  },
  { slug: "nacimientos", fuentes: ["justicia-nacimientos"], haz: ({ cada }) => nacimientos(...cada("justicia-nacimientos").map((p) => utf8(p.bytes()))) },
  { slug: "matrimonios", fuentes: ["justicia-matrimonios"], haz: ({ cada }) => matrimonios(...cada("justicia-matrimonios").map((p) => utf8(p.bytes()))) },
  { slug: "nacionalidades", fuentes: ["justicia-nacionalidades"], haz: ({ cada }) => nacionalidades(...cada("justicia-nacionalidades").map((p) => utf8(p.bytes()))) },
  { slug: "dependencia", fuentes: ["imserso-dependencia"], haz: ({ todos, antes }) => dependencia(todos("imserso-dependencia"), antes) },
  { slug: "pensiones", fuentes: ["ss-pensiones-provincias", "ss-pensiones-mensual", "ss-pensionistas"], haz: ({ lee }) => pensiones(lee("ss-pensiones-provincias"), lee("ss-pensiones-mensual"), lee("ss-pensionistas")) },
  { slug: "comercio-exterior", fuentes: FUENTES_COMERCIO, haz: ({ cada, publicada }) => comercioExterior(cada, publicada) },
  { slug: "impuestos", fuentes: ["aeat-recaudacion"], haz: ({ lee, modificado }) => impuestos(lee("aeat-recaudacion"), { modificado: modificado?.("aeat-recaudacion") }) },
  { slug: SLUG_CUENTAS_PUBLICAS, fuentes: [FUENTE_CUENTAS_PUBLICAS], haz: ({ lee }) => cuentasPublicas(lee(FUENTE_CUENTAS_PUBLICAS)) },
  { slug: "canarias-alojamiento", fuentes: ["istac-alojamiento"], haz: ({ lee, modificado }) => canariasAlojamiento(lee("istac-alojamiento"), { modificado: modificado?.("istac-alojamiento") }) },
  { slug: "ingreso-minimo-vital", fuentes: ["ss-imv"], haz: ({ cada, antes }) => imv(cada("ss-imv").map((p) => p.bytes()), antes) },
  { slug: "empleo-publico", fuentes: ["rcp-empleo-publico", "rcp-empleo-ccaa"], haz: ({ lee, modificado }) => empleoPublico(lee("rcp-empleo-publico"), lee("rcp-empleo-ccaa"), { modificado: [modificado?.("rcp-empleo-publico"), modificado?.("rcp-empleo-ccaa")] }) },
  { slug: "universidades", fuentes: ["siiu-matriculados", "siiu-egresados"], haz: ({ lee }) => universidades(lee("siiu-matriculados"), lee("siiu-egresados")) },
  { slug: "trafico-navarra", fuentes: ["navarra-trafico"], haz: ({ lee, modificado }) => traficoNavarra(lee("navarra-trafico"), { modificado: modificado?.("navarra-trafico") }) },
  { slug: "fgc-viajeros", fuentes: ["cat-fgc"], haz: ({ lee }) => fgcViajeros(utf8(lee("cat-fgc"))) },
  {
    slug: "cine-espanol",
    fuentes: ["icaa-taquilla"],
    haz: async ({ pdf, cada, modificado }) =>
      cineEspanol(await pdf("icaa-taquilla"), {
        direccion: cada("icaa-taquilla").at(-1)?.direccion,
        modificado: modificado?.("icaa-taquilla"),
      }),
  },
  {
    slug: "traspasos-comunidades",
    fuentes: ["mpt-traspasos"],
    haz: async ({ pdf }) => traspasosComunidades(await pdf("mpt-traspasos")),
  },
  {
    slug: "baleares-poblacion",
    fuentes: ["ibestat-iph"],
    haz: ({ lee, modificado }) => balearesPoblacion(lee("ibestat-iph"), { modificado: modificado?.("ibestat-iph") }),
  },
  {
    slug: "valencia-viviendas-turisticas",
    fuentes: ["gva-viviendas-turisticas"],
    haz: ({ lee, cada, modificado, grabados }) =>
      viviendasTuristicasValencia(lee("gva-viviendas-turisticas"), {
        modificado: modificado?.("gva-viviendas-turisticas"),
        noche: cada("gva-viviendas-turisticas").at(-1)?.noche,
        historial: grabados?.("gva-viviendas-turisticas"),
      }),
  },
  {
    slug: "andalucia-viviendas-turisticas",
    fuentes: ["andalucia-viviendas-turisticas"],
    haz: ({ lee, cada, modificado, grabados }) =>
      viviendasTuristicasAndalucia(lee("andalucia-viviendas-turisticas"), {
        modificado: modificado?.("andalucia-viviendas-turisticas"),
        noche: cada("andalucia-viviendas-turisticas").at(-1)?.noche,
        historial: grabados?.("andalucia-viviendas-turisticas"),
      }),
  },
  {
    slug: SLUG_AGUAS_BANO,
    fuentes: [FUENTE_AGUAS_BANO],
    haz: ({ lee }) => aguasDeBano(lee(FUENTE_AGUAS_BANO)),
  },
];

/** Qué impide publicar una página nueva sobre la que había, o null: que falten cifras o que vaya hacia atrás. */
export function problemaPagina(nueva, publicada) {
  if (!nueva.cifras.length || nueva.cifras.some((c) => !Number.isFinite(c.valor))) return "falta alguna cifra";
  if (nueva.tablas.some((t) => !t.filas.length || t.filas.some((f) => f.length !== t.columnas.length))) return "una tabla no cuadra";
  if (nueva.graficos.some((g) => g.series.some((s) => s.valores.length !== g.periodos.length))) return "un gráfico no cuadra";
  if (publicada && nueva.hasta < publicada.hasta) return `acaba en ${nueva.hasta} y lo publicado llega a ${publicada.hasta}`;
  return null;
}
