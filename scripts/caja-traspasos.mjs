// Lógica pura de la página /traspasos-comunidades (OD-130): lee el PDF oficial de traspasos
// aprobados para las comunidades autónomas y las ciudades de Ceuta y Melilla (desde 1978)
// publicado por el Ministerio de Política Territorial y Memoria Democrática.
import { leerTraspasos } from "../grabador/traspasos.mjs";
import { exige, redondea } from "./caja-comun.mjs";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const entero = new Intl.NumberFormat("es-ES", { useGrouping: "always" });
const n = (v) => entero.format(v).replace("-", "−");
const fechaEnPalabras = (iso) => `${Number(iso.slice(8, 10))} de ${MESES[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;

/** Construye los datos de /traspasos-comunidades a partir de las páginas del PDF oficial. */
export function traspasosComunidades(pages) {
  const d = leerTraspasos(pages);
  exige(d.totales.general.total > 0, "el total de traspasos no es positivo");

  const primerAno = d.anos[0];
  const ultimoAno = d.anos.at(-1);
  const parcial = d.actualizacion < `${ultimoAno}-12-31`;
  const corte = fechaEnPalabras(d.actualizacion);
  const idxUltimo = d.anos.length - 1;
  const ultimoTotal = d.totales.general.porAno[idxUltimo];

  const todas = [...d.comunidades, ...d.ciudades];
  const ordenadas = [...todas].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, "es"));
  const primeraCcaa = [...d.comunidades].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, "es"))[0];

  const cifras = [
    {
      valor: d.totales.general.total,
      decimales: 0,
      unidad: "",
      texto: `traspasos aprobados de ${primerAno} a ${ultimoAno} (${n(d.totales.ccaa.total)} a comunidades y ${n(d.totales.ciudades.total)} a Ceuta y Melilla)`,
    },
    {
      valor: primeraCcaa.total,
      decimales: 0,
      unidad: "",
      texto: `traspasos aprobados en ${primeraCcaa.nombre}, la comunidad con mayor recuento acumulado`,
    },
    {
      valor: ultimoTotal,
      decimales: 0,
      unidad: "",
      texto: parcial
        ? `traspasos aprobados en ${ultimoAno} hasta el ${corte} (año sin cerrar)`
        : `traspasos aprobados en ${ultimoAno}`,
    },
  ];

  const avisoParcial = parcial ? ` El dato de ${ultimoAno} recoge lo aprobado hasta el ${corte} y el año no está cerrado.` : "";
  const periodos = d.anos.map(String);

  const graficos = [
    {
      titulo: "Traspasos aprobados cada año",
      nota: `Total anual de traspasos aprobados para comunidades autónomas y las ciudades de Ceuta y Melilla, de ${primerAno} a ${ultimoAno}.${avisoParcial}`,
      periodos,
      unidad: "",
      decimales: 0,
      desdeCero: true,
      series: [{ nombre: "Traspasos aprobados", valores: d.totales.general.porAno }],
    },
  ];

  const notaNegativos = d.negativos.length
    ? ` El documento oficial incluye ${d.negativos.length === 1 ? "una cifra negativa" : "cifras negativas"} (${d.negativos.map((x) => `${n(x.valor)} en ${x.territorio} en ${x.ano}`).join(", ")}) que resta en su fila y en el total de ese año, sin nota explicativa en el PDF.`
    : "";

  const primerAnoConDato = (entidad) => {
    const i = entidad.porAno.findIndex((v) => v !== 0);
    return i >= 0 ? String(d.anos[i]) : "";
  };

  const tablaTerritorios = {
    titulo: "Por comunidad y ciudad autónoma",
    nota: `Recuento acumulado de ${primerAno} a ${ultimoAno} y aprobados en ${ultimoAno}${parcial ? ` hasta el ${corte} (sin cerrar)` : ""}. Según la nota del PDF, el Estatuto de Autonomía de Ceuta y Melilla se publica en 1995.${notaNegativos}`,
    columnas: [
      { id: "territorio", nombre: "Comunidad o ciudad", texto: true },
      { id: "total", nombre: "Acumulado", decimales: 0 },
      { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
      { id: "ultimo", nombre: parcial ? `${ultimoAno} (sin cerrar)` : String(ultimoAno), decimales: 0 },
      { id: "primero", nombre: "Primer año", texto: true },
    ],
    filas: ordenadas.map((e) => [
      e.nombre,
      e.total,
      redondea((100 * e.total) / d.totales.general.total, 1),
      e.porAno[idxUltimo],
      primerAnoConDato(e),
    ]),
    pie: ["Total (CC.AA. y ciudades)", d.totales.general.total, 100, ultimoTotal, String(primerAno)],
    orden: "total",
  };

  let acumulado = 0;
  const filasAnos = d.anos.map((ano, i) => {
    const ccaa = d.totales.ccaa.porAno[i];
    const ciudades = d.totales.ciudades.porAno[i];
    const total = d.totales.general.porAno[i];
    acumulado += total;
    return [
      parcial && ano === ultimoAno ? `${ano} (sin cerrar)` : String(ano),
      ccaa,
      ciudades,
      total,
      acumulado,
    ];
  });

  const tablaAnos = {
    titulo: "Año a año",
    nota: `El PDF separa el total de las 17 comunidades autónomas («TOTAL CC.AA.»), el de Ceuta y Melilla («TOTAL CIUDADES») y la suma de ambos («TOTAL»).${avisoParcial}`,
    columnas: [
      { id: "ano", nombre: "Año", texto: true },
      { id: "ccaa", nombre: "Comunidades autónomas", decimales: 0 },
      { id: "ciudades", nombre: "Ceuta y Melilla", decimales: 0 },
      { id: "total", nombre: "Total", decimales: 0 },
      { id: "acumulado", nombre: "Acumulado", decimales: 0 },
    ],
    filas: [...filasAnos].reverse(),
    pie: ["Total", d.totales.ccaa.total, d.totales.ciudades.total, d.totales.general.total, d.totales.general.total],
  };

  return {
    hasta: d.actualizacion,
    cifras,
    graficos,
    tablas: [tablaTerritorios, tablaAnos],
  };
}
