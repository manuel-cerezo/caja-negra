// Lógica pura de la lista de todos los datos (OD-102): de los ficheros de public/data a una ficha por dato,
// con su última cifra, su fecha y su línea. No se guarda en el repo: vite.config.ts la calcula al servir y
// al construir (/data/lista.json) y src/prerender.tsx la usa para el HTML.

import { FUENTES_COMERCIO } from "../grabador/comercio-fuentes.mjs";

const nf = (d) => new Intl.NumberFormat("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" });
const n = (v, d = 0) => nf(d).format(v).replace("-", "−");
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ult = (s) => s.at(-1);
const suma = (a) => a.reduce((x, y) => x + (y ?? 0), 0);
const media = (a) => suma(a) / a.length;
const DIA = 86400000;

/** El último día de un periodo: «2026», «2025-2026», «2026-Q3», «2026-11», «2026-W47» o un día. */
export function finDe(p) {
  let m;
  if (/^\d{4}$/.test(p)) return `${p}-12-31`;
  if ((m = /^(\d{4})-(\d{4})$/.exec(p))) return `${m[2]}-07-31`;
  if ((m = /^(\d{4})-Q(\d)$/.exec(p))) return new Date(Date.UTC(+m[1], m[2] * 3, 0)).toISOString().slice(0, 10);
  if ((m = /^(\d{4})-(\d\d)$/.exec(p))) return new Date(Date.UTC(+m[1], +m[2], 0)).toISOString().slice(0, 10);
  if ((m = /^(\d{4})-W(\d\d)$/.exec(p))) {
    const cuatro = Date.UTC(+m[1], 0, 4), lunes = cuatro - ((new Date(cuatro).getUTCDay() + 6) % 7) * DIA;
    return new Date(lunes + (m[2] * 7 - 1) * DIA).toISOString().slice(0, 10);
  }
  return p.slice(0, 10);
}
/** Un periodo en corto, para la columna de la fecha. */
export function enCorto(p) {
  let m;
  if (/^\d{4}(?:-\d{4})?$/.test(p)) return p;
  if ((m = /^(\d{4})-Q(\d)$/.exec(p))) return `${m[2]}.º trim. ${m[1]}`;
  if ((m = /^(\d{4})-(\d\d)$/.exec(p))) return `${MES[m[2] - 1]} ${m[1]}`;
  const d = finDe(p);
  return `${+d.slice(8)} ${MES[d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
}
const largo = (d, conDia) => `${conDia ? `${+d.slice(8)} de ` : ""}${MESES[d.slice(5, 7) - 1]} de ${d.slice(0, 4)}`;
const redondo = (s, k) => s.slice(-k).map((v) => (v == null ? null : +v.toPrecision(5)));
/** Quita del final lo que aún no se ha publicado. */
const hastaDato = (periodos, valores) => {
  let i = valores.length - 1;
  while (i >= 0 && valores[i] == null) i--;
  return [periodos[i], valores[i], valores.slice(0, i + 1)];
};

/**
 * Cuántos días puede tardar un dato, desde el último que hay, antes de decir que está parado: lo que suele
 * tardar en salir más un margen. Lo que no está aquí no se vigila (sale una vez al año o sin fecha).
 */
export const PLAZO = {
  ipc: 60, comida: 80, "precios-alimentos": 75, gasolina: 4, aceite: 45, vivienda: 220, "vivienda-comunidades": 220, metro: 260, "compraventas-vivienda": 260, "precio-suelo": 260, "construccion-vivienda": 260, hipotecas: 130, euribor: 60, alquiler: 330,
  "problemas-espana": 70, "violencia-genero": 70, "valencia-viviendas-turisticas": 14, "andalucia-viviendas-turisticas": 14,
  epa: 170, apuntados: 60, contratos: 60, afiliados: 60, pensiones: 60, pib: 200, "pib-ue": 200, "paro-ue": 110, "inflacion-ue": 75, impuestos: 140, "cuentas-publicas": 120, "comercio-exterior": 100, cosechas: 140, "ingreso-minimo-vital": 60, "canarias-alojamiento": 100, "cine-espanol": 21, turistas: 100, pasajeros: 270, internet: 130,
  poblacion: 270, "baleares-poblacion": 150, defunciones: 90, nacimientos: 14, matrimonios: 14, nacionalidades: 14, trafico: 7, delitos: 200, "delitos-cataluna": 110, espera: 330, "espera-comunidades": 330, recetas: 130, dependencia: 75,
  embalses: 21, lluvia: 21, rios: 21, subterraneas: 100, escasez: 75, baleares: 100, "ceuta-melilla": 7, "gran-canaria": 75,
  electricidad: 21, hidraulica: 21, temperatura: 21, incendios: 21, "aire-cataluna": 14, "aire-euskadi": 14, terremotos: 7,
};
/** Los días desde el final de un periodo, y si pasan del plazo de ese dato. */
export const diasDesde = (periodo, hoy) => Math.round((Date.parse(hoy) - Date.parse(finDe(periodo))) / DIA);
export const pasaDePlazo = (id, periodo, hoy) => diasDesde(periodo, hoy) > (PLAZO[id] ?? Infinity);
/** Lo que se sabe de por qué está parado un dato, con el último que había: si se para en otro, ya será por otra cosa. */
const PORQUE = {
  "inflacion-ue": ["2025-12", "Avisado: Eurostat archivó esta tabla y publica otra, con una clasificación nueva."],
  subterraneas: ["2026-08", "El Ministerio no ha puesto al día sus paneles del agua bajo tierra desde el 17 de septiembre, aunque el resto del boletín sale cada semana. No sabemos si han avisado."],
  trafico: ["2026-12-16", "El informe salía cada día, pero el último es del 17 de diciembre. El 21, la DGT anunció un ciberataque que tumbó su web. No sabemos si dejó de salir por eso."],
};
const porque = (id, hasta) => (PORQUE[id]?.[0] === hasta ? PORQUE[id][1] : "No sabemos por qué.");
/** Si un dato está parado: { desde, corto, dias, porque }; null si va en plazo. */
export function parada(id, hasta, hoy) {
  const fin = finDe(hasta);
  return pasaDePlazo(id, fin, hoy) ? { desde: largo(fin, /^\d{4}-\d\d-\d\d/.test(hasta)), corto: enCorto(hasta), dias: diasDesde(fin, hoy), porque: porque(id, hasta) } : null;
}

/**
 * `lee(nombre)` devuelve un JSON de public/data («caja/comida»). Sale { hoy, temas: [{ tema, datos }] }.
 * Sin `hoy`, los plazos se cuentan hasta la última noche grabada.
 */
export function lista(lee, hoy = lee("cambios").noches[0].noche) {
  const ind = lee("indicadores"), caja = Object.fromEntries(["comida", "vivienda-comunidades", "alquiler-cataluna", "alquiler-euskadi", "contratos", "deuda-publica", "impuestos", "cuentas-publicas", "comercio-exterior", "cosechas", "emisiones", "canarias-alojamiento", "cine-espanol", "empleo-publico", "delitos-cataluna", "problemas-espana", "violencia-genero", "trafico-navarra", "fgc-viajeros", "baleares-poblacion", "valencia-viviendas-turisticas", "andalucia-viviendas-turisticas", "traspasos-comunidades", "aguas-de-bano", "lista-de-espera", "lista-de-espera-comunidades", "calidad-aire", "aire-cataluna", "aire-euskadi", "recetas", "abortos", "hospitales", "gasto-sanitario", "compraventas-vivienda", "precio-suelo", "construccion-vivienda", "precios-alimentos", "nacimientos", "matrimonios", "nacionalidades", "dependencia", "pensiones", "ingreso-minimo-vital", "universidades", "cifras"].map((f) => [f, lee(`caja/${f}`)]));
  /** De una serie [[periodo, valor]]. */
  const de = (serie, d, k = 48, por = 1) => { const [p, v] = ult(serie); return { cifra: n(v / por, d), hasta: p, serie: redondo(serie.map((x) => x[1]), k) }; };
  /** De dos listas a la par. */
  const deListas = (periodos, valores, d, k = 48, por = 1) => { const [p, v, s] = hastaDato(periodos, valores); return { cifra: n(v / por, d), hasta: p, serie: redondo(s, k) }; };
  /** La cifra `i` de una página de la caja negra, con una serie de su primer gráfico. */
  const deCaja = (f, i = 0, cual = 0, k = 48) => {
    const { cifras, graficos: [g], hasta } = caja[f];
    return { cifra: n(cifras[i].valor, cifras[i].decimales), hasta, serie: g ? redondo(hastaDato(g.periodos, g.series[cual].valores)[2], k) : null };
  };
  const emb = lee("embalses"), carb = lee("carburantes"), carbH = lee("carburantes-historico"), ace = lee("aceite"), viv = lee("vivienda"), hip = lee("hipotecas");
  const paro = lee("paro-registrado"), afi = lee("afiliados"), aer = lee("aeropuertos"), fib = lee("banda-ancha"), pad = lee("padron"), def = lee("defunciones"), tra = lee("trafico"), cri = lee("criminalidad");
  const llu = lee("lluvia-acumulada"), rio = lee("rios").stations.filter((s) => s.flow != null && s.normal != null), sub = lee("subterraneas"), esc = lee("escasez"), bal = lee("baleares").reserves, ceu = lee("ceuta-melilla"), gc = lee("presas-gran-canaria"), can = lee("agua-canarias"), ten = lee("captaciones-tenerife");
  const ele = lee("electricidad"), hid = lee("hidraulica"), tem = lee("temperatura"), inc = lee("incendios"), cip = lee("cipaj");

  const donde = caja["vivienda-comunidades"].cifras[1], espera = caja["lista-de-espera-comunidades"].cifras[0], { catalogo, pib, paro: paroUE, inflacion, terremotos: ter } = caja.cifras;
  const pozos = sub.stations.filter((s) => s.level), grados = tem.places.filter((p) => p.temp != null && p.normal != null).map((p) => p.temp - p.normal), calor = media(grados);
  const mesEnCurso = finDe(tra.until.slice(0, 7)) === tra.until ? null : `${tra.year}-${+tra.until.slice(5, 7)}`;
  const carretera = Object.entries(tra.months).flatMap(([a, m]) => m.map((v, i) => [`${a}-${i + 1}`, v])).filter(([p, v]) => v != null && p !== mesEnCurso).map((x) => x[1]);
  const quemadas = suma(inc.weeks), pozosTf = suma(Object.values(ten.counts));

  const TEMAS = [
    ["Precios y vivienda", [
      ["ipc", "Subida de los precios (IPC)", "Cuánto han subido en un año", "INE", de(ind.IPC290750, 1), "%", ["ine-ipc", "ine-tablas-ipc"], "/indicadores"],
      ["comida", "Precio de la comida", "Cuánto han subido la comida y la bebida en un año", "INE", deCaja("comida"), "%", ["ine-ipc-grupos"], "/comida"],
      ["precios-alimentos", "Precios de alimentos frescos", "Variación mediana en origen frente a hace un año", "Ministerio de Agricultura", deCaja("precios-alimentos", 0, 0, 104), "%", ["mapa-precios-alimentos"], "/precios-alimentos"],
      ["gasolina", "Gasolina y diésel", "El litro de gasolina 95, de media", "Transición Ecológica", { ...deListas(carbH.dates, carbH.spain.g95, 3, 120), cifra: n(carb.spain.g95, 3), hasta: carb.date }, "€/l", ["carburantes"], "/carburantes"],
      ["aceite", "Aceite de oliva", "El kilo de virgen extra al salir de la almazara", "Comisión Europea", deListas(ace.weeks, ace.spain.extra, 2, 104, 100), "€/kg", [], "/aceite"],
      ["vivienda", "Precio de la vivienda", "Cuánto han subido las casas en un año", "INE", de(ind.IPV1376, 1), "%", ["ine-precio-vivienda"], "/indicadores"],
      ["vivienda-comunidades", "Precio de la vivienda por comunidades", `Donde más sube, ${donde.texto.split(",")[0]}`, "INE", deCaja("vivienda-comunidades", 1, 1), "%", ["ine-vivienda-comunidades"], "/vivienda-comunidades"],
      ["metro", "Valor del metro cuadrado", "A cuánto se tasa, de media", "Ministerio de Vivienda", deListas(viv.quarters, viv.spain, 0, 80), "€/m²", ["mivau-valor-tasado"], "/vivienda"],
      ["compraventas-vivienda", "Compraventas de viviendas", "Viviendas vendidas en un trimestre", "Ministerio de Vivienda", deCaja("compraventas-vivienda", 0, 0, 80), "", ["mivau-compraventas"], "/compraventas-vivienda"],
      ["precio-suelo", "Precio del suelo urbano", "El metro cuadrado, de media", "Ministerio de Vivienda", deCaja("precio-suelo", 0, 0, 80), "€/m²", ["mivau-precio-suelo"], "/precio-suelo"],
      ["construccion-vivienda", "Viviendas en construcción", "Iniciadas en los últimos doce meses", "Ministerio de Vivienda", deCaja("construccion-vivienda", 0, 0, 72), "", ["mivau-construccion"], "/construccion-vivienda"],
      ["hipotecas", "Hipotecas firmadas", "Hipotecas de vivienda en un mes", "INE", de(ind.HPT34618, 0, 72), "", ["ine-hipotecas"], "/indicadores"],
      ["euribor", "Euríbor", "El interés que mueve las hipotecas", "Banco de España", de(hip.D_1NBAF472, 3, 120), "%", [], "/euribor"],
      ["alquiler-euskadi", "Alquiler en Euskadi", "Renta mensual media de los contratos iniciados en Euskadi", "Gobierno Vasco", deCaja("alquiler-euskadi"), "€/mes", ["euskadi-alquiler-territorios", "euskadi-alquiler-municipios"], "/alquiler-euskadi"],
      ["alquiler", "Alquiler en Cataluña", "Lo que se paga al mes en Barcelona", "Generalitat", deCaja("alquiler-cataluna"), "€", ["cat-alquiler"], "/alquiler-cataluna"],
      ["valencia-viviendas-turisticas", "Viviendas turísticas en la Comunitat Valenciana", "Viviendas de uso turístico inscritas en el registro, por municipio", "Generalitat Valenciana", deCaja("valencia-viviendas-turisticas"), "", ["gva-viviendas-turisticas"], "/valencia-viviendas-turisticas"],
      ["andalucia-viviendas-turisticas", "Viviendas turísticas en Andalucía", "Viviendas de uso turístico inscritas en OpenRTA, por municipio", "Junta de Andalucía", deCaja("andalucia-viviendas-turisticas"), "", ["andalucia-viviendas-turisticas"], "/andalucia-viviendas-turisticas"],
    ]],
    ["Trabajo", [
      ["epa", "Tasa de paro (EPA)", "Quien busca trabajo y no lo tiene", "INE", de(ind.EPA452434, 2), "%", ["ine-tasa-paro", "ine-paro-provincias"], "/paro"],
      ["apuntados", "Parados apuntados", "Personas en las oficinas de empleo", "SEPE", deListas(paro.months, paro.spain, 0), "", ["sepe-paro", "sepe-paro-antes"], "/paro"],
      ["contratos", "Contratos firmados", "Contratos en un mes", "SEPE", (() => { const { graficos: [g] } = caja.contratos; return { ...deCaja("contratos"), serie: g.periodos.map((_, i) => suma(g.series.map((s) => s.valores[i]))).slice(-60) }; })(), "", ["sepe-contratos"], "/contratos"],
      ["afiliados", "Afiliados a la Seguridad Social", "Gente trabajando dada de alta", "Seguridad Social", deListas(afi.months, afi.spain, 0), "", ["ss-afiliados"], "/paro"],
      ["pensiones", "Pensiones contributivas", "Pensión media al mes en el conjunto del sistema", "Seguridad Social", deCaja("pensiones", 0, 0), "€/mes", ["ss-pensiones-provincias", "ss-pensiones-mensual", "ss-pensionistas"], "/pensiones"],
      ["empleo-publico", "Empleo público", "Personal al servicio de todas las administraciones públicas", "Función Pública", (() => { const { cifras, graficos: [g], hasta } = caja["empleo-publico"]; return { cifra: n(cifras[0].valor, cifras[0].decimales), hasta, serie: redondo([...g.series[1].valores.filter((v) => v != null), null, ...g.series[0].valores.filter((v) => v != null)], 48) }; })(), "", ["rcp-empleo-publico", "rcp-empleo-ccaa"], "/empleo-publico"],
    ]],
    ["Economía", [
      ["pib", "Crecimiento de la economía (PIB)", "Cuánto crece en un año", "INE", de(ind.CNTR6723, 1), "%", ["ine-pib"], "/indicadores"],
      ["pib-ue", "PIB, comparado con la UE", "España, con la cuenta de Eurostat", "Eurostat", de(pib, 1), "%", ["eurostat-pib"], "/europa"],
      ["paro-ue", "Paro, comparado con la UE", "España, con la cuenta de Eurostat", "Eurostat", de(paroUE, 1, 72), "%", ["eurostat-paro"], "/europa"],
      ["inflacion-ue", "Inflación, comparada con la UE", "España, con la cuenta de Eurostat", "Eurostat", de(inflacion, 1, 72), "%", ["eurostat-inflacion"], "/europa"],
      ["deuda", "Deuda pública", "Lo que deben todas las administraciones, frente a lo que produce el país", "Eurostat", deCaja("deuda-publica"), "% del PIB", ["eurostat-deficit-deuda"], "/deuda-publica"],
      ["comercio-exterior", "Comercio exterior de bienes", "Exportaciones, importaciones y saldo por país y capítulo de producto", "Agencia Tributaria", deCaja("comercio-exterior"), "mill. €", FUENTES_COMERCIO, "/comercio-exterior"],
      ["cosechas", "Avances de cosechas", "Producción estimada de trigo en la última edición (y evolución por campaña)", "Ministerio de Agricultura", deCaja("cosechas"), "miles de t", ["mapa-cosechas"], "/cosechas"],
      ["impuestos", "Recaudación de impuestos", "Lo que recauda la Agencia Tributaria en un mes (IVA, IRPF, Sociedades…)", "Agencia Tributaria", deCaja("impuestos"), "mill. €", ["aeat-recaudacion"], "/impuestos"],
      ["cuentas-publicas", "Cuentas públicas de la Administración Central", "Saldo no financiero de cada mes en contabilidad nacional (ingresos menos gastos)", "Ministerio de Hacienda", (() => { const { graficos: [, g], hasta } = caja["cuentas-publicas"]; return { cifra: n(g.series[0].valores.at(-1), 0), hasta, serie: redondo(hastaDato(g.periodos, g.series[0].valores)[2], 48) }; })(), "mill. €", ["hacienda-cuentas-publicas"], "/cuentas-publicas"],
      ["canarias-alojamiento", "Turismo en Canarias", "Ocupación y tarifa media del alojamiento, por isla y zona", "ISTAC", deCaja("canarias-alojamiento"), "%", ["istac-alojamiento"], "/canarias-alojamiento"],
      ["ingreso-minimo-vital", "Ingreso mínimo vital", "Hogares con prestación en vigor en un mes", "Seguridad Social (INSS)", deCaja("ingreso-minimo-vital"), "", ["ss-imv"], "/ingreso-minimo-vital"],
      ["turistas", "Turistas extranjeros", "Los que entran en un mes", "INE", de(ind.FREG337, 0, 72), "", ["ine-turistas"], "/indicadores"],
      ["pasajeros", "Pasajeros de avión", "Los que embarcan en un mes", "Eurostat", { cifra: n(aer.total.passengers), hasta: aer.month }, "", ["eurostat-aeropuertos"], "/aviones"],
      ["fgc-viajeros", "Viajeros de FGC", "Viajeros en el último mes publicado (actualización anual)", "Generalitat (FGC)", deCaja("fgc-viajeros", 0, 0, 48), "", ["cat-fgc"], "/fgc-viajeros"],
      ["cine-espanol", "Cine español en taquilla", "Espectadores acumulados en el año", "Ministerio de Cultura (ICAA)", deCaja("cine-espanol", 0, 0, 20), "", ["icaa-taquilla"], "/cine-espanol"],
      ["internet", "Internet en casa", "Líneas de fibra", "CNMC", deListas(fib.months, fib.spain.fibre, 0, 120), "", ["cnmc-banda-ancha"], "/banda-ancha"],
      ["traspasos-comunidades", "Traspasos a las comunidades", "Traspasos aprobados por comunidad y año desde 1978", "Política Territorial", deCaja("traspasos-comunidades", 0, 0, 60), "", ["mpt-traspasos"], "/traspasos-comunidades"],
    ]],
    ["Población y muertes", [
      ["poblacion", "Población de España", "Cuántos vivimos aquí", "INE", de(ind.ECP320, 0), "", ["ine-poblacion", "ine-poblacion-provincias"], "/indicadores"],
      ["baleares-poblacion", "Población presente en Baleares (IPH)", "Personas presentes estimadas cada día, por isla", "IBESTAT", deCaja("baleares-poblacion", 0, 0, 90), "", ["ibestat-iph"], "/baleares-poblacion"],
      ["padron", "Población de cada municipio", `Los ${n(pad.spain.municipalities)} municipios, en el padrón`, "INE", { ...deListas(pad.years.map((a) => `${a}-01-01`), pad.spain.population, 0) }, "", ["ine-tablas-padron"], "/padron"],
      // Las dos últimas semanas del INE se quedan muy cortas y luego suben: la página tampoco las cuenta.
      ["defunciones", "Defunciones de cada semana", "Cuántas personas mueren en una semana", "INE", (() => { const [, , s] = hastaDato(def.weeks, def.spain), fin = s.length - 2; return deListas(def.weeks.slice(0, fin), s.slice(0, fin), 0, 104); })(), "", ["ine-defunciones"], "/defunciones"],
    ]],
    ["Registro Civil", [
      ["nacimientos", "Nacimientos inscritos", "Inscripciones en el último mes completo", "Ministerio de Justicia", deCaja("nacimientos"), "", ["justicia-nacimientos"], "/nacimientos"],
      ["matrimonios", "Matrimonios inscritos", "Inscripciones en el último mes completo", "Ministerio de Justicia", deCaja("matrimonios"), "", ["justicia-matrimonios"], "/matrimonios"],
      ["nacionalidades", "Nacionalidades españolas", "Adquisiciones inscritas en el último mes completo", "Ministerio de Justicia", deCaja("nacionalidades"), "", ["justicia-nacionalidades"], "/nacionalidades"],
    ]],
    ["Carretera y delitos", [
      ["trafico", "Muertos en carretera", "En lo que va de año", "DGT", { cifra: n(tra.spain.deaths.current), hasta: tra.until, serie: redondo(carretera, 60) }, "", ["dgt-24h", "dgt-24h-provincias", "dgt-anuario"], "/trafico"],
      ["trafico-navarra", "Tráfico en carreteras de Navarra", "Intensidad media diaria en el tramo más transitado", "Gobierno de Navarra", deCaja("trafico-navarra"), "veh./día", ["navarra-trafico"], "/trafico-navarra"],
      ["delitos", "Delitos por provincia", `Los conocidos de enero a ${MESES[cri.until.slice(5, 7) - 1]}`, "Interior", deListas(cri.years.map(() => cri.until), cri.spain.total, 0), "", ["interior-delitos"], "/criminalidad"],
      ["delitos-cataluna", "Delitos en Cataluña", "Los que conocen los Mossos en un mes", "Generalitat", deCaja("delitos-cataluna"), "", ["cat-delitos"], "/delitos-cataluna"],
      ["violencia-genero", "Violencia de género en cifras", "Llamadas al 016, víctimas mortales y usuarias de ATENPRO cada mes", "Ministerio de Igualdad", deCaja("violencia-genero", 0, 0, 24), "", ["igualdad-violencia-genero"], "/violencia-genero"],
    ]],
    ["Sanidad", [
      ["espera", "Lista de espera para operarse", "Personas esperando", "Ministerio de Sanidad", deCaja("lista-de-espera"), "", ["sanidad-espera"], "/lista-de-espera"],
      ["espera-comunidades", "Lista de espera por comunidades", `La más larga, ${espera.texto.replace(/^de media para operarse /, "").split(",")[0]}`, "Ministerio de Sanidad", deCaja("lista-de-espera-comunidades"), "días", ["sanidad-espera-comunidades"], "/lista-de-espera-comunidades"],
      ["recetas", "Gasto en recetas", "Lo que paga la sanidad pública en un mes", "Ministerio de Sanidad", deCaja("recetas"), "mill. €", ["sanidad-recetas"], "/recetas"],
      ["abortos", "Abortos voluntarios", "Los de un año", "Ministerio de Sanidad", deCaja("abortos"), "", ["sanidad-abortos"], "/abortos"],
      ["hospitales", "Hospitales", "Camas, públicas y privadas", "Ministerio de Sanidad", deCaja("hospitales", 1), "", ["sanidad-hospitales"], "/hospitales"],
      ["gasto-sanitario", "Gasto en sanidad pública", "Todas las administraciones, en un año", "Ministerio de Sanidad", deCaja("gasto-sanitario"), "mill. €", ["sanidad-gasto"], "/gasto-sanitario"],
      ["dependencia", "Dependencia (SAAD)", "Personas atendidas con prestación efectiva", "Imserso", deCaja("dependencia", 2, 1), "", ["imserso-dependencia"], "/dependencia"],
    ]],
    ["Educación", [
      ["universidades", "Estudiantes universitarios", "Matriculados en grado, máster y doctorado", "Ministerio de Ciencia", deCaja("universidades"), "", ["siiu-matriculados", "siiu-egresados"], "/universidades"],
    ]],
    ["Agua", [
      ["embalses", "Embalses", "Cómo de llenos están", "Transición Ecológica", { ...de(emb.history, 1, 156), hasta: emb.date }, "%", ["miteco-embalses", "miteco-embalses-historico"], "/embalses"],
      ["lluvia", "Lluvia", "Litros por metro cuadrado desde octubre, en la Península", "Transición Ecológica", { cifra: n(llu.peninsula.rain), hasta: llu.date }, "l/m²", ["miteco-lluvia"], "/lluvia"],
      ["rios", "Caudal de los ríos", `Puntos con menos agua de lo normal, de ${rio.length}`, "Transición Ecológica", { cifra: n(rio.filter((s) => s.flow < s.normal).length), hasta: lee("rios").date }, "", ["miteco-rios"], "/rios"],
      ["subterraneas", "Agua bajo tierra", `Pozos con el nivel bajo, de ${pozos.length}`, "Transición Ecológica", { cifra: n(pozos.filter((s) => s.level === "bajo").length), hasta: sub.month, serie: redondo(sub.history.map((h) => h[1]), 60) }, "", ["miteco-subterraneas"], "/embalses#aguas-subterraneas"],
      ["escasez", "Escasez de agua", `Zonas en alerta o emergencia, de ${n(suma(Object.values(esc.count)))}`, "Transición Ecológica", { cifra: n(esc.count.alerta + esc.count.emergencia), hasta: esc.date.slice(0, 7) }, "", ["miteco-escasez"], "/embalses#escasez"],
      ["baleares", "Reservas de Baleares", "Cómo de llenos están los acuíferos", "Govern balear", { cifra: n(bal.total), hasta: bal.month }, "%", ["baleares-reservas"], "/embalses/cuenca/mallorca"],
      ["ceuta-melilla", "Embalses de Ceuta y Melilla", "Lo que guardan los tres", "C. H. del Guadalquivir", { cifra: n(suma(ceu.reservoirs.map((r) => r.volume)), 2), hasta: ceu.updated.slice(0, 10) }, "hm³", ["chg-ceuta-melilla"], "/embalses/cuenca/ceuta"],
      ["gran-canaria", "Presas de Gran Canaria", "Cómo de llenas están", "Consejo Insular de Aguas", deListas(gc.months.map((m) => m.month), gc.months.map((m) => m.percent), 1), "%", ["gran-canaria-presas"], "/embalses/cuenca/gran-canaria"],
      ["desalada", "Agua desalada en Canarias", "La que sale de las desaladoras en un año, sin La Palma", "Transición Ecológica", { cifra: n(suma(Object.values(can.islands).map((i) => ult(i.desalinated)))), cuando: ult(can.years) }, "hm³", [], "/embalses/cuenca/tenerife"],
      ["tenerife", "Pozos y galerías de Tenerife", "Obras para sacar agua del subsuelo, una a una", "Consejo Insular de Aguas", { cifra: n(pozosTf), hasta: ten.updated.slice(0, 10) }, "", [], "/embalses/cuenca/tenerife"],
      ["aguas-de-bano", "Aguas de baño", "Puntos de muestreo con calidad excelente, playas y ríos", "Ministerio de Sanidad", deCaja("aguas-de-bano", 0, 0, 20), "%", ["sanidad-aguas-bano"], "/aguas-de-bano"],
    ]],
    ["Energía, tiempo y tierra", [
      ["electricidad", "Electricidad", "La que sale de fuentes renovables", "Red Eléctrica", { cifra: n(ult(ele.weeks).renewable, 1), hasta: ult(ele.weeks).end, serie: redondo(ele.weeks.map((w) => w.renewable), 52) }, "%", [], "/electricidad"],
      ["hidraulica", "Electricidad de los embalses", "La que se saca del agua, del total", "Red Eléctrica", { cifra: n(hid.week.share, 1), hasta: hid.week.end, serie: redondo(hid.months.map((m) => m.share), 12) }, "%", [], "/embalses"],
      ["temperatura", "Temperatura", "Diferencia con lo normal, de media, en una semana", "AEMET", { cifra: `${calor > 0 ? "+" : ""}${n(calor, 1)}`, hasta: tem.to }, "°C", [], "/temperatura"],
      ["incendios", "Superficie quemada", "Hectáreas en lo que va de año", "Copernicus", { cifra: n(quemadas), hasta: inc.until, serie: redondo([...Object.values(inc.history).map((h) => h.total), quemadas], 40) }, "ha", ["effis-totales", "effis-semanas"], "/incendios"],
      ["calidad-aire", "Calidad del aire en España (anual)", "Evaluación anual validada: media de NO₂ en estaciones fijas", "Transición Ecológica", deCaja("calidad-aire"), "µg/m³", ["miteco-aire-evaluacion", "miteco-aire-estaciones"], "/calidad-aire"],
      ["aire-cataluna", "Aire de Cataluña", "Dióxido de nitrógeno, media de un día", "Generalitat", deCaja("aire-cataluna"), "µg/m³", ["cat-aire"], "/aire-cataluna"],
      ["aire-euskadi", "Aire de Euskadi", "Dióxido de nitrógeno, media de un día", "Gobierno Vasco", deCaja("aire-euskadi"), "µg/m³", ["euskadi-aire"], "/aire-euskadi"],
      ["terremotos", "Terremotos", "Los de los últimos 30 días", "Instituto Geográfico Nacional", { cifra: n(ter.cuantos), hasta: ter.hasta, serie: ter.porDia }, "", ["ign-terremotos"], "/terremotos"],
      ["emisiones", "Emisiones de gases de efecto invernadero", "Emisiones brutas por año y sector, y revisión entre ediciones", "MITECO", deCaja("emisiones", 0, 0, 48), "miles de t", ["miteco-emisiones-gei", "miteco-emisiones-gei-avance"], "/emisiones"],
    ]],
    ["Opinión pública", [
      ["problemas-espana", "Principales problemas de España", `Menciones: ${caja["problemas-espana"].cifras[0].texto}`, "CIS", deCaja("problemas-espana", 0, 0, 48), "%", ["cis-problemas"], "/problemas-espana"],
    ]],
    ["Catálogo y elecciones", [
      ["organismos", "Datos que publica cada organismo", "Conjuntos de datos en el catálogo", "datos.gob.es", { cifra: n(catalogo.conjuntos), hasta: hoy }, "", ["catalogo-organismos"], "/datos-gob-es"],
      ["catalogo", "Buscador del catálogo", "Fichas del Estado, sin las del INE", "datos.gob.es", { cifra: n(catalogo.estado), hasta: hoy }, "", ["catalogo-estado"], "/datasets"],
      ["cipaj", "Anuncios del CIPAJ de Zaragoza", "Anuncios para jóvenes, ahora mismo", "Ayuntamiento de Zaragoza", { cifra: n(cip.total), hasta: cip.checked }, "", [], "/datasets/l01502973-anuncios-para-jovenes-del-cipaj"],
      ["elecciones", "Elecciones generales", "Dónde están los resultados oficiales", "Interior y otros", { cifra: "1996 – 2026", cuando: "" }, "", [], "/elecciones"],
    ]],
  ];

  return {
    hoy,
    temas: TEMAS.map(([tema, datos]) => ({
      tema,
      datos: datos.map(([id, nombre, que, quien, { cifra, hasta, cuando, serie = null }, unidad, fuentes, ruta]) => {
        const quieta = hasta && parada(id, hasta, hoy);
        return {
          id, nombre, que, quien, cifra, unidad, fecha: cuando ?? enCorto(hasta), serie, fuentes, ruta,
          ...(quieta ? { parada: quieta } : {}),
        };
      }),
    })),
  };
}
