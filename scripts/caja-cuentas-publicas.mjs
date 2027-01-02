// Lógica pura de la página /cuentas-publicas (OD-116): ingresos, gastos y saldo no financiero
// de la Administración Central (sector S.1311) en contabilidad nacional, a partir del extracto
// que guarda el grabador desde el portal ARES del Ministerio de Hacienda.
// La fuente publica cada mes acumulado desde enero. La página muestra esos acumulados tal cual
// y calcula el mes suelto por diferencia (enero es el acumulado de enero).
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { FUENTE_CUENTAS_PUBLICAS, leerCuentasPublicasGrabado } from "../grabador/cuentas-publicas.mjs";
import { exige, redondea } from "./caja-comun.mjs";

export const SLUG_CUENTAS_PUBLICAS = "cuentas-publicas";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const r2 = (v) => redondea(v, 2);
const mesLargo = (periodo) => {
  const [ano, mes] = periodo.split("-");
  return `${MESES[Number(mes) - 1]} de ${ano}`;
};

export function cuentasPublicas(bytes) {
  const dato = leerCuentasPublicasGrabado(bytes);
  const meses = dato.meses;
  const periodos = meses.map((m) => m.periodo);

  // Cifras del mes suelto: enero es el acumulado de enero; el resto, acumulado actual menos el del mes anterior.
  const mensuales = meses.map((m, i) => {
    const enero = m.periodo.endsWith("-01");
    const anterior = i > 0 ? meses[i - 1] : null;
    exige(enero || (anterior && anterior.periodo.slice(0, 4) === m.periodo.slice(0, 4)), `no se puede calcular el mes suelto de ${m.periodo}`);
    const base = enero ? { ingresos: 0, gastos: 0, saldo: 0 } : anterior;
    const ingresos = r2(m.ingresos - base.ingresos);
    const gastos = r2(m.gastos - base.gastos);
    const saldo = r2(m.saldo - base.saldo);
    exige(ingresos > 0 && gastos > 0, `la cifra mensual no es positiva en ${m.periodo}`);
    exige(Math.abs(saldo - (ingresos - gastos)) < 0.005, `el saldo mensual no cuadra en ${m.periodo}`);
    return { periodo: m.periodo, ingresos, gastos, saldo };
  });

  const ultimo = mensuales.at(-1);
  const ultimoAcum = meses.at(-1);
  const [anoUltimo, mesUltimo] = ultimo.periodo.split("-");
  const mesFrase = `${MESES[Number(mesUltimo) - 1]} de ${anoUltimo}`;
  const signo = ultimoAcum.saldo < 0 ? "déficit" : ultimoAcum.saldo > 0 ? "superávit" : "equilibrio";

  // Resumen por año: el último acumulado disponible de cada año (diciembre si el año está completo).
  const porAno = new Map();
  for (const m of meses) {
    const ano = m.periodo.slice(0, 4);
    porAno.set(ano, m);
  }
  const filasAnos = [...porAno].map(([ano, m]) => {
    const cuantos = meses.filter((x) => x.periodo.startsWith(ano)).length;
    const etiqueta = cuantos === 12 ? ano : `${ano} (hasta ${MESES[Number(m.periodo.slice(5)) - 1]})`;
    return [etiqueta, cuantos, r2(m.ingresos), r2(m.gastos), r2(m.saldo)];
  }).reverse();

  return {
    hasta: ultimo.periodo,
    cifras: [
      {
        valor: ultimo.ingresos,
        decimales: 0,
        unidad: "millones de €",
        texto: `ingresos de la Administración Central en ${mesFrase} (calculado por diferencia del acumulado)`,
      },
      {
        valor: ultimo.gastos,
        decimales: 0,
        unidad: "millones de €",
        texto: `gastos de la Administración Central en ${mesFrase} (calculado por diferencia del acumulado)`,
      },
      {
        valor: ultimoAcum.saldo,
        decimales: 0,
        unidad: "millones de €",
        texto: `saldo desde enero hasta ${mesFrase}: ${signo} (ingresos menos gastos)`,
        signo: true,
      },
    ],
    graficos: [
      {
        titulo: "Ingresos y gastos cada mes",
        nota: "Cifras de cada mes suelto, en millones de euros, calculadas restando al acumulado desde enero que publica la fuente el del mes anterior. Enero es el acumulado de enero. Si la fuente revisa un mes, los meses posteriores calculados cambian.",
        periodos,
        unidad: "millones de €",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Ingresos no financieros", valores: mensuales.map((m) => m.ingresos) },
          { nombre: "Gastos no financieros", valores: mensuales.map((m) => m.gastos) },
        ],
      },
      {
        titulo: "Saldo no financiero cada mes",
        nota: "Ingresos no financieros menos gastos no financieros de cada mes, en millones de euros. Por debajo de cero es déficit (necesidad de financiación); por encima, superávit (capacidad de financiación). Se calcula igual que el gráfico anterior a partir de los acumulados de la fuente.",
        periodos,
        unidad: "millones de €",
        decimales: 0,
        desdeCero: false,
        series: [{ nombre: "Saldo no financiero (ingresos − gastos)", valores: mensuales.map((m) => m.saldo) }],
      },
    ],
    tablas: [
      {
        titulo: "Mes a mes (calculado por diferencia del acumulado)",
        nota: "La fuente publica cada mes el total acumulado desde el 1 de enero hasta ese mes. Para obtener la cifra del mes suelto restamos el acumulado del mes anterior; enero es el acumulado de enero. Una revisión de la fuente en un mes cambia también los meses posteriores calculados. Millones de euros.",
        columnas: [
          { id: "mes", nombre: "Mes" },
          { id: "ingresos", nombre: "Ingresos", unidad: "mill. €", decimales: 0 },
          { id: "gastos", nombre: "Gastos", unidad: "mill. €", decimales: 0 },
          { id: "saldo", nombre: "Saldo no financiero", unidad: "mill. €", decimales: 0, signo: true },
        ],
        filas: [...mensuales].reverse().map((m) => [mesLargo(m.periodo), m.ingresos, m.gastos, m.saldo]),
      },
      {
        titulo: "Acumulado desde enero, tal como lo publica la fuente",
        nota: "Cifras oficiales del portal ARES en millones de euros, sin restar. El saldo acumulado que publica la fuente coincide mes a mes con ingresos menos gastos; el lector lo comprueba al grabar y falla si no cuadra.",
        columnas: [
          { id: "mes", nombre: "Mes" },
          { id: "ingresos", nombre: "Ingresos acumulados", unidad: "mill. €", decimales: 0 },
          { id: "gastos", nombre: "Gastos acumulados", unidad: "mill. €", decimales: 0 },
          { id: "saldo", nombre: "Saldo acumulado", unidad: "mill. €", decimales: 0, signo: true },
        ],
        filas: [...meses].reverse().map((m) => [mesLargo(m.periodo), r2(m.ingresos), r2(m.gastos), r2(m.saldo)]),
      },
      {
        titulo: "Resumen por año (acumulado hasta el último mes disponible)",
        nota: `Acumulado desde enero hasta diciembre en los años completos y hasta el último mes publicado en el año en curso (${mesLargo(ultimoAcum.periodo)}). Millones de euros.`,
        columnas: [
          { id: "ano", nombre: "Año" },
          { id: "meses", nombre: "Meses", decimales: 0 },
          { id: "ingresos", nombre: "Ingresos", unidad: "mill. €", decimales: 0 },
          { id: "gastos", nombre: "Gastos", unidad: "mill. €", decimales: 0 },
          { id: "saldo", nombre: "Saldo no financiero", unidad: "mill. €", decimales: 0, signo: true },
        ],
        filas: filasAnos,
      },
    ],
  };
}

// Generación reproducible a partir del extracto JSON ya reducido (sin acceso de red).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [entrada] = process.argv.slice(2);
  if (!entrada) throw new Error("Uso: node scripts/caja-cuentas-publicas.mjs <extracto.json>");
  const pagina = { slug: SLUG_CUENTAS_PUBLICAS, fuentes: [FUENTE_CUENTAS_PUBLICAS], ...cuentasPublicas(await readFile(entrada)) };
  await writeFile(new URL(`../public/data/caja/${SLUG_CUENTAS_PUBLICAS}.json`, import.meta.url), `${JSON.stringify(pagina)}\n`);
  console.log(`${SLUG_CUENTAS_PUBLICAS}: hasta ${pagina.hasta}, ${pagina.cifras.map((c) => c.valor).join(" · ")}`);
}
