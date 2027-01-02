// Cuentas públicas de la Administración Central (contabilidad nacional, Ministerio de Hacienda, OD-116).
// El portal ARES devuelve en una sola respuesta todos los sectores y administraciones (unos 90 MB).
// Aquí se reduce en memoria a un extracto JSON estable con la Administración Central (S.1311) y las
// tres series que usa la web: ingresos (TR), gastos (TE) y saldo no financiero (B.9), en millones de euros.
// La fuente publica cada mes acumulado desde enero; el extracto conserva esas cifras oficiales tal cual.

export const FUENTE_CUENTAS_PUBLICAS = "hacienda-cuentas-publicas";
export const URL_CUENTAS_PUBLICAS = "https://serviciostelematicos.hacienda.gob.es/AresPortal.Api.Service/api/ResultadosMaterias/ObtenerDatosResultadoMateria?idResultado=47";
export const PAGINA_CUENTAS_PUBLICAS = "https://buscadorcdi.gob.es/AresPortal/ArbolResultadosMateria/2/47";
export const AVISO_CUENTAS_PUBLICAS = "https://buscadorcdi.gob.es/AresPortal/AvisoLegal";
export const CITA_CUENTAS_PUBLICAS = "Elaboración propia con datos extraídos del sitio web de la Central de Información Económico-Financiera del Ministerio de Hacienda.";

export const MATERIA_CUENTAS_PUBLICAS = "CNFRE2024";
export const SECTOR_CUENTAS_PUBLICAS = "S.1311";
export const SECTOR_NOMBRE = "Administración Central";
export const UNIDAD_CUENTAS_PUBLICAS = "millones de euros";
const BLOQUE_MILLONES = "CN(Millones de Euros)";
const BLOQUE_DESCRIPCION = "Datos mensuales (Millones de Euros)";
const MATERIA_TITULO = "Datos mensuales. Capacidad/Necesidad de Financiación";
const VARIABLES = new Set(["TR", "TE", "B.9"]);
const MAX_MILLONES = 2_000_000;
const MIN_MESES = 24;
const PERIODO = /^(\d{1,2})\/(\d{4})$/;
const NUMERO = /^-?(?:(?:\d{1,3}(?:\.\d{3})+)|(?:\d+))(?:,(\d{1,2}))?$/;

const comprueba = (ok, que) => { if (!ok) throw new Error(`Cuentas públicas: ${que}`); };
const dos = (n) => String(n).padStart(2, "0");

/** «16.010,00» → 1601000 (centavos), sin pasar por coma flotante. */
function aCentavos(texto) {
  const s = String(texto ?? "").trim();
  const m = NUMERO.exec(s);
  comprueba(Boolean(m), `valor no reconocido: ${s.slice(0, 40)}`);
  const [entera, decimales = ""] = s.replace("-", "").split(",");
  const centavos = Number(entera.replaceAll(".", "")) * 100 + Number(decimales.padEnd(2, "0"));
  comprueba(Number.isSafeInteger(centavos), `valor fuera de rango: ${s.slice(0, 40)}`);
  return s.startsWith("-") ? -centavos : centavos;
}

/** «1/2024» o «05/2026» → «2024-01» o «2026-05». */
function aPeriodo(texto) {
  const m = PERIODO.exec(String(texto ?? "").trim());
  if (!m) return null;
  const mes = Number(m[1]), ano = Number(m[2]);
  if (!Number.isInteger(mes) || mes < 1 || mes > 12 || ano < 2000 || ano > 2100) return null;
  return `${ano}-${dos(mes)}`;
}

const mesSiguiente = (periodo) => {
  const [ano, mes] = periodo.split("-").map(Number);
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${dos(mes + 1)}`;
};

/** Comprueba que los meses están completos, ordenados, siguen desde enero y cuadran. */
function validarMeses(meses) {
  comprueba(Array.isArray(meses) && meses.length >= MIN_MESES, "faltan meses en la serie");
  const periodos = meses.map((m) => m?.periodo);
  for (const p of periodos) comprueba(/^20\d\d-(?:0[1-9]|1[0-2])$/.test(p), `periodo inesperado: ${p}`);
  comprueba(new Set(periodos).size === periodos.length, "hay meses repetidos");
  comprueba(periodos[0].endsWith("-01"), "la serie no empieza en enero");
  for (let i = 1; i < meses.length; i++) {
    comprueba(periodos[i] === mesSiguiente(periodos[i - 1]), `falta el mes ${mesSiguiente(periodos[i - 1])}`);
  }
  for (let i = 0; i < meses.length; i++) {
    const { periodo, ingresos, gastos, saldo } = meses[i];
    for (const [nombre, valor] of [["ingresos", ingresos], ["gastos", gastos], ["saldo", saldo]]) {
      comprueba(typeof valor === "number" && Number.isFinite(valor) && Math.abs(valor * 100 - Math.round(valor * 100)) < 1e-6, `${nombre} no es un número válido en ${periodo}`);
    }
    const ing = Math.round(ingresos * 100), gas = Math.round(gastos * 100), sal = Math.round(saldo * 100);
    comprueba(ing > 0 && gas > 0, `ingresos o gastos no positivos en ${periodo}`);
    comprueba(ing < MAX_MILLONES * 100 && gas < MAX_MILLONES * 100 && Math.abs(sal) < MAX_MILLONES * 100, `cifra fuera de rango en ${periodo}`);
    comprueba(sal === ing - gas, `el saldo no cuadra con ingresos menos gastos en ${periodo}`);
    if (!periodo.endsWith("-01")) {
      const anterior = meses[i - 1];
      comprueba(Math.round((ingresos - anterior.ingresos) * 100) > 0 && Math.round((gastos - anterior.gastos) * 100) > 0, `la cifra del mes no es positiva en ${periodo}`);
    }
  }
  return meses;
}

/** Valida un extracto ya grabado y lo devuelve. */
export function validarCuentasPublicas(dato) {
  comprueba(dato && typeof dato === "object" && !Array.isArray(dato), "grabación sin datos");
  comprueba(dato.fuente === FUENTE_CUENTAS_PUBLICAS, "la grabación es de otra fuente");
  comprueba(dato.materia === MATERIA_TITULO && dato.materiaCodigo === MATERIA_CUENTAS_PUBLICAS, "la grabación no es de la materia esperada");
  comprueba(dato.sector === SECTOR_CUENTAS_PUBLICAS && dato.sectorNombre === SECTOR_NOMBRE, "la grabación no es de la Administración Central");
  comprueba(dato.unidad === UNIDAD_CUENTAS_PUBLICAS && dato.acumuladoDesdeEnero === true, "unidad o criterio inesperados");
  validarMeses(dato.meses);
  return dato;
}

export function leerCuentasPublicasGrabado(bytes) {
  let dato;
  try { dato = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("Cuentas públicas: grabación JSON incompleta"); }
  return validarCuentasPublicas(dato);
}

/** Reduce en memoria la respuesta completa del portal ARES al extracto estable de la web. */
export function reducirCuentasPublicas(bytes) {
  let datos;
  try { datos = JSON.parse(Buffer.from(bytes).toString("utf8").replace(/^\uFEFF/, "")); }
  catch { throw new Error("Cuentas públicas: la respuesta no es un JSON completo"); }
  comprueba(Array.isArray(datos), "la respuesta no es una lista de bloques");
  const bloques = datos.filter((b) => b?.nombre === BLOQUE_MILLONES && b?.descripcion === BLOQUE_DESCRIPCION);
  comprueba(bloques.length === 1, "no se encuentra el bloque de millones de euros");
  const filas = bloques[0].datos;
  comprueba(Array.isArray(filas) && filas.length > 0, "el bloque de millones de euros no trae filas");
  const porPeriodo = new Map();
  for (const r of filas) {
    if (r?.administracion !== SECTOR_CUENTAS_PUBLICAS || !VARIABLES.has(r?.codVariable)) continue;
    comprueba(r.administracionDescripcion === SECTOR_NOMBRE, "el sector no es la Administración Central");
    comprueba(r.periodicidad === "M", "la serie no es mensual");
    comprueba(r.unidad === "EUROS", "la unidad de la fuente ha cambiado");
    comprueba(r.codMateria === MATERIA_CUENTAS_PUBLICAS, "la materia de contabilidad nacional ha cambiado");
    const periodo = aPeriodo(r.periodo);
    comprueba(Boolean(periodo), `periodo inesperado: ${String(r.periodo).slice(0, 20)}`);
    if (!porPeriodo.has(periodo)) porPeriodo.set(periodo, {});
    const fila = porPeriodo.get(periodo);
    comprueba(!(r.codVariable in fila), `fila repetida de ${r.codVariable} en ${periodo}`);
    fila[r.codVariable] = aCentavos(r.valor);
  }
  comprueba(porPeriodo.size >= MIN_MESES, "faltan meses de la Administración Central");
  const meses = [...porPeriodo.keys()].sort().map((periodo) => {
    const f = porPeriodo.get(periodo);
    comprueba(["TR", "TE", "B.9"].every((c) => c in f), `faltan cifras en ${periodo}`);
    return { periodo, ingresos: f.TR / 100, gastos: f.TE / 100, saldo: f["B.9"] / 100 };
  });
  const dato = {
    fuente: FUENTE_CUENTAS_PUBLICAS,
    materia: MATERIA_TITULO,
    materiaCodigo: MATERIA_CUENTAS_PUBLICAS,
    sector: SECTOR_CUENTAS_PUBLICAS,
    sectorNombre: SECTOR_NOMBRE,
    unidad: UNIDAD_CUENTAS_PUBLICAS,
    acumuladoDesdeEnero: true,
    meses,
  };
  return JSON.stringify(validarCuentasPublicas(dato));
}
