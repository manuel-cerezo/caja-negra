// Ingreso Mínimo Vital (OD-115): lectura del dosier mensual del INSS (Excel) y construcción de la página.
// Distingue siempre prestaciones en vigor (nómina mensual) de altas acumuladas desde junio de 2020.
import { COMUNIDADES, cambio, comunidad, exige, haceUnAno, redondea, suma } from "./caja-comun.mjs";
import { readWorkbook } from "./presas-gran-canaria.mjs";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const dos = (n) => String(n).padStart(2, "0");
const entero = (n) => new Intl.NumberFormat("es-ES", { useGrouping: "always" }).format(n);

/** Agrupa las celdas de una hoja («A14» → valor) por número de fila: [{ A, B, C… }]. */
function filasDe(celdas) {
  const porFila = new Map();
  for (const [ref, v] of Object.entries(celdas)) {
    const [, col, num] = /^([A-Z]+)(\d+)$/.exec(ref);
    if (!porFila.has(+num)) porFila.set(+num, {});
    porFila.get(+num)[col] = v;
  }
  return [...porFila.keys()].sort((a, b) => a - b).map((n) => porFila.get(n));
}

/** Extrae el total nacional y las 19 comunidades (17 + Ceuta y Melilla) de una hoja del dosier. */
function leerBloque(filas, lee) {
  let total = null;
  const comunidades = new Map();
  for (const r of filas) {
    if (typeof r.C !== "number") continue;
    if (r.A === "Total") total = lee(r);
    else if (r.A && r.B === "Total") {
      const c = comunidad(String(r.A));
      exige(c, `no conocemos la comunidad «${r.A}» en el dosier del IMV`);
      comunidades.set(c, lee(r));
    }
  }
  exige(total && comunidades.size === COMUNIDADES.length, "faltan comunidades o el total en el dosier del IMV");
  return { total, comunidades };
}

/**
 * Lee un dosier mensual del IMV (`.xlsx`). Devuelve { periodo, enVigor, tipos, haceUnAno, acumulado }
 * comprobando que la suma de las 19 comunidades cuadra con el total nacional.
 */
export function leerImv(bytes) {
  const hojas = readWorkbook(bytes, /^IMV\.\s*(1\.1|1\.2|1\.3|2\.1|2\.2|2\.5|3\.1|3\.3)\./i);
  const hoja = (prefijo) => {
    const nombre = Object.keys(hojas).find((n) => new RegExp(`^IMV\\.\\s*${prefijo}\\.`, "i").test(n));
    exige(nombre, `falta la hoja IMV ${prefijo}`);
    return filasDe(hojas[nombre]);
  };
  const f11 = hoja("1\\.1"), f12 = hoja("1\\.2"), f13 = hoja("1\\.3");
  const f21 = hoja("2\\.1"), f22 = hoja("2\\.2"), f25 = hoja("2\\.5");
  const f31 = hoja("3\\.1"), f33 = hoja("3\\.3");

  const titulo = f11.flatMap((r) => Object.values(r)).map((v) => String(v ?? "")).find((t) => /N[oó]mina de\s+\p{L}+\s+de\s+20\d\d/iu.test(t));
  const [, mesTxt, ano] = /N[oó]mina de\s+(\p{L}+)\s+de\s+(20\d\d)/iu.exec(titulo ?? "") ?? [];
  const mes = MESES.indexOf(mesTxt?.toLowerCase()) + 1;
  exige(mes && ano, "el dosier del IMV no indica el mes de la nómina");
  const periodo = `${ano}-${dos(mes)}`;

  const enVigor = leerBloque(f11, (r) => ({
    prestaciones: r.C,
    beneficiarios: r.D,
    importeBruto: r.F,
    cuantiaHogar: r.G,
    cuantiaBenef: r.H,
  }));
  exige(suma([...enVigor.comunidades.values()].map((x) => x.prestaciones)) === enVigor.total.prestaciones, `las prestaciones en vigor no suman el total de ${periodo}`);
  exige(suma([...enVigor.comunidades.values()].map((x) => x.beneficiarios)) === enVigor.total.beneficiarios, `los beneficiarios en vigor no suman el total de ${periodo}`);

  const t12 = leerBloque(f12, (r) => ({ basico: r.D, completo: r.E, capi: r.F, cuantiaBasico: r.H, cuantiaCompleto: r.I, cuantiaCapi: r.J })).total;
  const t13 = leerBloque(f13, (r) => ({ basico: r.D, completo: r.E, capi: r.F })).total;
  exige(t12.basico + t12.completo + t12.capi === enVigor.total.prestaciones, `los tipos de prestación no suman el total de ${periodo}`);
  exige(t13.basico + t13.completo + t13.capi === enVigor.total.beneficiarios, `los beneficiarios por tipo no suman el total de ${periodo}`);
  const tipos = {
    basico: { prestaciones: t12.basico, beneficiarios: t13.basico, cuantiaHogar: t12.cuantiaBasico },
    completo: { prestaciones: t12.completo, beneficiarios: t13.completo, cuantiaHogar: t12.cuantiaCompleto },
    capi: { prestaciones: t12.capi, beneficiarios: t13.capi, cuantiaHogar: t12.cuantiaCapi },
  };

  const b21 = leerBloque(f21, (r) => r.C), b22 = leerBloque(f22, (r) => r.C), b25 = leerBloque(f25, (r) => r.C);
  const anterior = {
    periodo: haceUnAno(periodo),
    total: { prestaciones: b21.total, beneficiarios: b22.total, cuantiaHogar: b25.total },
    comunidades: new Map(COMUNIDADES.map((c) => [c, { prestaciones: b21.comunidades.get(c), beneficiarios: b22.comunidades.get(c), cuantiaHogar: b25.comunidades.get(c) }])),
  };

  const b31 = leerBloque(f31, (r) => r.C);
  const b33 = leerBloque(f33, (r) => ({ beneficiarios: r.C, adultos: r.D, menores: r.E }));
  exige(suma([...b31.comunidades.values()]) === b31.total, `las altas acumuladas no suman el total de ${periodo}`);
  exige(suma([...b33.comunidades.values()].map((x) => x.beneficiarios)) === b33.total.beneficiarios, `los beneficiarios acumulados no suman el total de ${periodo}`);
  const acumulado = {
    total: { prestaciones: b31.total, ...b33.total },
    comunidades: new Map(COMUNIDADES.map((c) => [c, { prestaciones: b31.comunidades.get(c), ...b33.comunidades.get(c) }])),
  };

  return { periodo, enVigor, tipos, haceUnAno: anterior, acumulado };
}

/**
 * Extrae el histórico mensual para scripts/datos/pasado.json a partir de los dosieres de años anteriores:
 * { "2023-01": [prestEnVigor, benefEnVigor, cuantiaHogar, acumPrest | null, acumBenef | null], … }.
 * En 2023 no había dosier propio: solo se rellenan los datos en vigor que da el dosier de 2024; acumulados va en null.
 */
export function seriePasadoImv(libros) {
  const leidos = libros.map(leerImv).sort((a, b) => (a.periodo < b.periodo ? -1 : a.periodo > b.periodo ? 1 : 0));
  const meses = {};
  for (const l of leidos) {
    const p = l.haceUnAno.periodo;
    if (!(p in meses)) {
      meses[p] = [l.haceUnAno.total.prestaciones, l.haceUnAno.total.beneficiarios, redondea(l.haceUnAno.total.cuantiaHogar, 2), null, null];
    }
    meses[l.periodo] = [l.enVigor.total.prestaciones, l.enVigor.total.beneficiarios, redondea(l.enVigor.total.cuantiaHogar, 2), l.acumulado.total.prestaciones, l.acumulado.total.beneficiarios];
  }
  return Object.fromEntries(Object.entries(meses).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * Página del Ingreso Mínimo Vital.
 * `libros`: dosieres grabados por la caja negra (del más viejo al más nuevo).
 * `antes`: histórico mensual de scripts/datos/pasado.json.
 */
export function imv(libros, antes = {}) {
  const leidos = libros.map(leerImv).sort((a, b) => (a.periodo < b.periodo ? -1 : a.periodo > b.periodo ? 1 : 0));
  exige(leidos.length, "no hay ningún dosier del IMV");
  const ultima = leidos.at(-1), hasta = ultima.periodo;

  const meses = new Map(Object.entries(antes));
  for (const l of leidos) {
    if (!meses.has(l.haceUnAno.periodo)) {
      meses.set(l.haceUnAno.periodo, [l.haceUnAno.total.prestaciones, l.haceUnAno.total.beneficiarios, redondea(l.haceUnAno.total.cuantiaHogar, 2), null, null]);
    }
    meses.set(l.periodo, [l.enVigor.total.prestaciones, l.enVigor.total.beneficiarios, redondea(l.enVigor.total.cuantiaHogar, 2), l.acumulado.total.prestaciones, l.acumulado.total.beneficiarios]);
  }
  // Mes a mes, sin saltarse ninguno: un mes sin dato queda en null, nunca en cero.
  const [primero] = [...meses.keys()].sort(), periodos = [];
  for (let [a, m] = primero.split("-").map(Number), p = primero; p <= hasta; [a, m] = m === 12 ? [a + 1, 1] : [a, m + 1], p = `${a}-${dos(m)}`) periodos.push(p);
  const v = (p, i) => meses.get(p)?.[i] ?? null;

  const { total } = ultima.enVigor, { total: acum } = ultima.acumulado, { total: prev } = ultima.haceUnAno;
  const filaVigor = (nombre, d, ant) => [nombre, d.prestaciones, d.beneficiarios, redondea(d.cuantiaHogar, 0), redondea(d.cuantiaBenef, 0), cambio(d.prestaciones, ant?.prestaciones)];
  const filaAcum = (nombre, d) => [nombre, d.prestaciones, d.beneficiarios, d.adultos, d.menores];
  const filaTipo = (nombre, d) => [nombre, d.prestaciones, d.beneficiarios, redondea(d.cuantiaHogar, 0), redondea((100 * d.prestaciones) / total.prestaciones, 1)];

  return {
    hasta,
    cifras: [
      { valor: total.prestaciones, decimales: 0, unidad: "", texto: "hogares con prestación en vigor en la nómina del último mes" },
      { valor: total.beneficiarios, decimales: 0, unidad: "", texto: `beneficiarios en vigor (${entero(acum.beneficiarios)} acumulados desde junio de 2020)` },
      { valor: redondea(total.cuantiaHogar, 0), decimales: 0, unidad: "€", texto: "de cuantía media al mes por hogar, sin atrasos" },
    ],
    graficos: [
      {
        titulo: "Hogares en vigor frente a acumulados",
        nota: "No son lo mismo: los hogares en vigor cobran en la nómina de ese mes; los acumulados suman todos los que han entrado alguna vez en nómina desde junio de 2020, aunque ya hayan salido. De 2023 solo hay datos de los activos.",
        periodos,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Hogares en vigor (nómina)", valores: periodos.map((p) => v(p, 0)) },
          { nombre: "Hogares acumulados (desde 2020)", valores: periodos.map((p) => v(p, 3)) },
        ],
      },
      {
        titulo: "Beneficiarios en vigor frente a acumulados",
        nota: "Personas en hogares que cobran la nómina de cada mes frente al total de personas que la han percibido alguna vez desde junio de 2020.",
        periodos,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Beneficiarios en vigor", valores: periodos.map((p) => v(p, 1)) },
          { nombre: "Beneficiarios acumulados (desde 2020)", valores: periodos.map((p) => v(p, 4)) },
        ],
      },
      {
        titulo: "Cuantía media mensual por hogar",
        nota: "Media por prestación en vigor, sin atrasos. Cambia tanto con las revalorizaciones como con el peso de los hogares que solo cobran el complemento de ayuda para la infancia (IMV-CAPI).",
        periodos,
        unidad: "€",
        decimales: 0,
        desdeCero: true,
        series: [{ nombre: "Cuantía media por hogar", valores: periodos.map((p) => (v(p, 2) == null ? null : redondea(v(p, 2), 0))) }],
      },
    ],
    tablas: [
      {
        titulo: "Comunidad a comunidad, prestaciones en vigor",
        nota: "Nómina del último mes (hogares y beneficiarios activos). La cuantía media no incluye atrasos. Incluye la gestión asumida por País Vasco, Navarra y, desde octubre de 2026, Cataluña.",
        columnas: [
          { id: "lugar", nombre: "Comunidad" },
          { id: "hogares", nombre: "Hogares activos", decimales: 0 },
          { id: "beneficiarios", nombre: "Beneficiarios en vigor", decimales: 0 },
          { id: "cuantia", nombre: "Cuantía / hogar", unidad: "€", decimales: 0 },
          { id: "porBenef", nombre: "Por beneficiario", unidad: "€", decimales: 0 },
          { id: "ano", nombre: "Hogares en un año", unidad: "%", decimales: 1, signo: true },
        ],
        filas: COMUNIDADES.map((c) => filaVigor(c, ultima.enVigor.comunidades.get(c), ultima.haceUnAno.comunidades.get(c))).sort((a, b) => b[1] - a[1]),
        pie: filaVigor("España", total, prev),
        orden: "hogares",
      },
      {
        titulo: "Acumulado desde junio de 2020, por comunidad",
        nota: "Todas las altas iniciales que han figurado alguna vez en nómina desde que arrancó el IMV, incluidas las que ya no están activas. No se puede sumar a los datos en vigor.",
        columnas: [
          { id: "lugar", nombre: "Comunidad" },
          { id: "hogares", nombre: "Hogares acumulados", decimales: 0 },
          { id: "beneficiarios", nombre: "Beneficiarios acumulados", decimales: 0 },
          { id: "adultos", nombre: "Adultos", decimales: 0 },
          { id: "menores", nombre: "Menores", decimales: 0 },
        ],
        filas: COMUNIDADES.map((c) => filaAcum(c, ultima.acumulado.comunidades.get(c))).sort((a, b) => b[1] - a[1]),
        pie: filaAcum("España", acum),
        orden: "hogares",
      },
      {
        titulo: "Según el tipo de prestación (en vigor)",
        nota: "Nómina del último mes. Cuatro de cada diez hogares activos solo cobran el complemento de ayuda para la infancia (IMV-CAPI), con una cuantía menor que baja la media general.",
        columnas: [
          { id: "tipo", nombre: "Tipo de prestación" },
          { id: "hogares", nombre: "Hogares activos", decimales: 0 },
          { id: "beneficiarios", nombre: "Beneficiarios en vigor", decimales: 0 },
          { id: "cuantia", nombre: "Cuantía / hogar", unidad: "€", decimales: 0 },
          { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
        ],
        filas: [
          filaTipo("IMV Completo (IMV + complemento infantil)", ultima.tipos.completo),
          filaTipo("IMV Básico (sin complemento infantil)", ultima.tipos.basico),
          filaTipo("Solo complemento infantil (IMV-CAPI)", ultima.tipos.capi),
        ].sort((a, b) => b[1] - a[1]),
        pie: ["Total en vigor", total.prestaciones, total.beneficiarios, redondea(total.cuantiaHogar, 0), 100],
        orden: "hogares",
      },
    ],
  };
}
