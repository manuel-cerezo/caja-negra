// Lógica pura de la recaudación tributaria mensual de la AEAT (OD-114):
// lee la hoja «Ingresos tributarios» de Cuadros_estadisticos_series_es_es.xlsx (miles de euros,
// territorio de régimen fiscal común, criterio de caja) y genera la página /impuestos.
import { strFromU8, unzipSync } from "fflate";
import { agrupa, cambio, exige, llano, redondea, suma } from "./caja-comun.mjs";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dos = (n) => String(n).padStart(2, "0");
const letras = (r) => r.match(/^[A-Z]+/)[0];
const colIndice = (l) => [...l].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const sinXml = (t) =>
  t.replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const limpia = (t) => llano(String(t ?? "")).replace(/\s+/g, " ").trim();
const mill = (miles) => (miles == null ? null : redondea(miles / 1000, 0));
/** Variación porcentual solo cuando el año anterior es positivo y el actual no es negativo. */
const variacion = (ahora, antes) => (ahora == null || antes == null || antes <= 0 || ahora < 0 ? null : cambio(ahora, antes));

/** Extrae solo la hoja pedida de un XLSX, sin límite artificial de tamaño por hoja. */
function leerHojaXlsx(bytes, nombreHoja) {
  const zip = unzipSync(bytes, {
    filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name),
  });
  const lee = (n) => (zip[n] ? strFromU8(zip[n]) : "");
  const textos = [...lee("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?: [^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => sinXml(t[1])).join("").trim(),
  );
  const rutas = Object.fromEntries(
    [...lee("xl/_rels/workbook.xml.rels").matchAll(/<Relationship [^>]*>/g)].map(([r]) => [
      r.match(/ Id="([^"]+)"/)[1],
      r.match(/ Target="([^"]+)"/)[1].replace(/^\/?xl\//, ""),
    ]),
  );
  for (const [h] of lee("xl/workbook.xml").matchAll(/<sheet [^>]*>/g)) {
    const nombre = sinXml(h.match(/ name="([^"]+)"/)[1]);
    if (!nombreHoja.test(nombre)) continue;
    const xml = lee(`xl/${rutas[h.match(/ r:id="([^"]+)"/)[1]]}`);
    return [...xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(([, fila]) =>
      [...fila.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap(([, ref, atributos, dentro = ""]) => {
        const v = dentro.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v === undefined) return [];
        return [[ref, / t="s"/.test(atributos) ? textos[+v] : / t="str"/.test(atributos) ? sinXml(v) : Number.isFinite(+v) ? +v : v]];
      }),
    );
  }
  return null;
}

/**
 * Lee la serie mensual de la hoja «Ingresos tributarios» del Excel oficial de la AEAT.
 * Devuelve [{ periodo, ano, mes, total, brutos, devoluciones, estado, aatt, irpf, sociedades, irnr, iva, iiee, resto }]
 * en miles de euros. Los huecos quedan en null, nunca en 0.
 */
export function leerRecaudacion(bytes) {
  const filas = leerHojaXlsx(bytes, /^Ingresos tributarios$/i);
  exige(filas?.length > 10, "falta la hoja «Ingresos tributarios» en el Excel de la AEAT");
  const porFila = new Map();
  for (const f of filas) {
    const n = Number(f[0]?.[0].match(/\d+$/)?.[0]);
    if (n) porFila.set(n, f.map(([ref, v]) => [letras(ref), v]));
  }
  const bloques = (porFila.get(2) ?? [])
    .filter(([, v]) => typeof v === "string" && limpia(v) !== "periodo")
    .map(([col, v]) => ({ col, idx: colIndice(col), nombre: limpia(v) }))
    .sort((a, b) => a.idx - b.idx);
  const rango = (pista, que) => {
    const i = bloques.findIndex((x) => pista.test(x.nombre));
    exige(i >= 0, `falta el bloque «${que}» en el Excel de la AEAT`);
    return [bloques[i].idx, bloques[i + 1]?.idx ?? Infinity];
  };
  const busca = (filaNum, [desde, hasta], pista, que) => {
    const c = (porFila.get(filaNum) ?? []).find(([col, v]) => colIndice(col) >= desde && colIndice(col) < hasta && typeof v === "string" && pista.test(limpia(v)))?.[0];
    exige(c, `falta la columna «${que}» en el Excel de la AEAT`);
    return c;
  };
  const rTotal = rango(/^ingresos tributarios$/, "Ingresos tributarios");
  const rIrpf = rango(/renta de las personas fisicas/, "IRPF");
  const rIs = rango(/sociedades/, "Sociedades");
  const rIrnr = rango(/no residentes/, "IRNR");
  const rIva = rango(/valor anadido/, "IVA");
  const rIiee = rango(/impuestos especiales/, "Impuestos Especiales");
  const rResto = rango(/^resto de ingresos tributarios$/, "Resto");
  const col = {
    total: busca(3, rTotal, /^ingresos netos$/, "Ingresos netos"),
    brutos: busca(3, rTotal, /^ingresos brutos$/, "Ingresos brutos"),
    devoluciones: busca(3, rTotal, /^devoluciones$/, "Devoluciones"),
    estado: busca(5, rTotal, /^estado$/, "Estado"),
    aatt: busca(5, rTotal, /^aa\.?tt\.?$/, "AA.TT."),
    irpf: busca(3, rIrpf, /^ingresos netos$/, "IRPF neto"),
    sociedades: busca(3, rIs, /^ingresos netos$/, "Sociedades neto"),
    irnr: busca(3, rIrnr, /^ingresos netos$/, "IRNR neto"),
    iva: busca(3, rIva, /^ingresos netos$/, "IVA neto"),
    iiee: busca(3, rIiee, /^ingresos netos$/, "IIEE neto"),
    resto: busca(3, rResto, /^ingresos netos$/, "Resto neto"),
  };
  const num = (d, c) => (typeof d[c] === "number" && Number.isFinite(d[c]) ? d[c] : null);
  const meses = [];
  for (const [, celdas] of [...porFila].sort((a, b) => a[0] - b[0])) {
    const d = Object.fromEntries(celdas);
    const ano = Number(String(d.A ?? "").trim()), mes = Number(String(d.B ?? "").trim());
    if (!Number.isInteger(ano) || ano < 1990 || ano > 2100) continue;
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) continue;
    const total = num(d, col.total);
    // Los meses futuros del año en curso aparecen vacíos: se omiten, nunca cuentan como 0.
    if (total == null) continue;
    const fila = {
      periodo: `${ano}-${dos(mes)}`, ano, mes, total,
      brutos: num(d, col.brutos), devoluciones: num(d, col.devoluciones),
      estado: num(d, col.estado), aatt: num(d, col.aatt),
      irpf: num(d, col.irpf), sociedades: num(d, col.sociedades), irnr: num(d, col.irnr),
      iva: num(d, col.iva), iiee: num(d, col.iiee), resto: num(d, col.resto),
    };
    const partes = suma([fila.irpf, fila.sociedades, fila.irnr, fila.iva, fila.iiee, fila.resto]);
    exige(Math.abs(partes - fila.total) <= Math.max(5, Math.abs(fila.total) * 0.001), `los impuestos no suman el total en ${fila.periodo}`);
    const adm = suma([fila.estado, fila.aatt]);
    exige(Math.abs(adm - fila.total) <= Math.max(5, Math.abs(fila.total) * 0.001), `Estado y AA.TT. no suman el total en ${fila.periodo}`);
    meses.push(fila);
  }
  meses.sort((a, b) => (a.periodo < b.periodo ? -1 : a.periodo > b.periodo ? 1 : 0));
  exige(meses.length >= 24, "la serie de recaudación tributaria viene incompleta");
  return meses;
}

const fechaIso = (v) => {
  if (!v) return null;
  if (/^\d{4}-\d\d-\d\d$/.test(v)) return v;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
};

const sumaCampo = (lista, campo) => (lista.length && lista.some((f) => f[campo] != null) ? suma(lista.map((f) => f[campo])) : null);

/** Construye los datos de /impuestos a partir del Excel oficial de la AEAT. */
export function impuestos(bytes, { modificado } = {}) {
  const meses = leerRecaudacion(bytes);
  const porPeriodo = new Map(meses.map((m) => [m.periodo, m]));
  const ultimo = meses.at(-1), hasta = ultimo.periodo, { ano, mes } = ultimo;
  const anteriorMes = porPeriodo.get(`${ano - 1}-${dos(mes)}`) ?? null;
  const esteAno = meses.filter((m) => m.ano === ano && m.mes <= mes);
  const otroAno = meses.filter((m) => m.ano === ano - 1 && m.mes <= mes);
  exige(esteAno.length === mes && otroAno.length === mes, `faltan meses en el acumulado de ${ano} o ${ano - 1}`);

  // Serie mensual continua: si faltase algún mes intermedio, queda null y no se salta ni pasa a cero.
  const periodosMes = [];
  for (let [a, m] = [meses[0].ano, meses[0].mes]; a < ano || (a === ano && m <= mes); [a, m] = m === 12 ? [a + 1, 1] : [a, m + 1]) {
    periodosMes.push(`${a}-${dos(m)}`);
  }

  // Años completos para la serie anual.
  const porAno = [...agrupa(meses, (m) => m.ano)].sort((a, b) => a[0] - b[0]);
  const completos = porAno.filter(([, l]) => l.length === 12);
  exige(completos.length >= 2, "faltan años completos de recaudación");
  const anosCompletos = completos.map(([a]) => String(a));
  const anualDe = (campo) => completos.map(([, l]) => mill(sumaCampo(l, campo)));

  const mesNombre = `${MESES[mes - 1][0].toUpperCase()}${MESES[mes - 1].slice(1)} ${ano}`;
  const mesFrase = `${MESES[mes - 1]} de ${ano}`;
  const acumCol = mes === 12 ? `Todo ${ano}` : mes === 1 ? `Ene ${ano}` : `Ene–${MESES_CORTO[mes - 1]} ${ano}`;
  const acumFrase = mes === 12 ? `en todo ${ano}` : mes === 1 ? `en enero de ${ano}` : `de enero a ${MESES[mes - 1]} de ${ano}`;

  const totalAcum = sumaCampo(esteAno, "total"), totalAcumAntes = sumaCampo(otroAno, "total");
  const varAcum = variacion(totalAcum, totalAcumAntes);

  const conceptos = [
    ["irpf", "IRPF (Renta de las Personas Físicas)"],
    ["iva", "IVA (Valor Añadido)"],
    ["sociedades", "Impuesto sobre Sociedades"],
    ["iiee", "Impuestos Especiales (hidrocarburos, tabaco, alcohol…)"],
    ["irnr", "Renta de No Residentes (IRNR)"],
    ["resto", "Resto de ingresos tributarios"],
  ];
  const filaImpuesto = (clave, nombre) => {
    const mAct = ultimo[clave], mAnt = anteriorMes?.[clave] ?? null;
    const aAct = sumaCampo(esteAno, clave), aAnt = sumaCampo(otroAno, clave);
    return [
      nombre,
      mill(mAct),
      variacion(mAct, mAnt),
      mill(aAct),
      variacion(aAct, aAnt),
      aAct == null || !totalAcum ? null : redondea((100 * aAct) / totalAcum),
    ];
  };
  const filasImpuestos = conceptos.map(([k, n]) => filaImpuesto(k, n)).sort((a, b) => (b[3] ?? -Infinity) - (a[3] ?? -Infinity));
  const pieImpuestos = [
    "Total ingresos tributarios",
    mill(ultimo.total),
    variacion(ultimo.total, anteriorMes?.total ?? null),
    mill(totalAcum),
    varAcum,
    100,
  ];

  const filaAdm = (clave, nombre) => {
    const mAct = ultimo[clave], aAct = sumaCampo(esteAno, clave);
    return [nombre, mill(mAct), mill(aAct), aAct == null || !totalAcum ? null : redondea((100 * aAct) / totalAcum)];
  };
  const filasAdm = [
    filaAdm("estado", "Estado"),
    filaAdm("aatt", "Comunidades y ayuntamientos (régimen común)"),
  ];
  const pieAdm = ["Total régimen común", mill(ultimo.total), mill(totalAcum), 100];

  // Tabla año a año: años completos y, arriba del todo si el año en curso está a medias, su acumulado.
  const filasAnos = [];
  for (let i = 0; i < completos.length; i++) {
    const [a, l] = completos[i], prev = i > 0 ? completos[i - 1][1] : null;
    const t = sumaCampo(l, "total"), tPrev = prev ? sumaCampo(prev, "total") : null;
    filasAnos.push([
      String(a),
      mill(t),
      mill(sumaCampo(l, "irpf")),
      mill(sumaCampo(l, "iva")),
      mill(sumaCampo(l, "sociedades")),
      variacion(t, tPrev),
    ]);
  }
  if (mes < 12) {
    filasAnos.push([
      `${ano} (${mes === 1 ? "ene" : `ene–${MESES_CORTO[mes - 1]}`})`,
      mill(totalAcum),
      mill(sumaCampo(esteAno, "irpf")),
      mill(sumaCampo(esteAno, "iva")),
      mill(sumaCampo(esteAno, "sociedades")),
      varAcum,
    ]);
  }
  filasAnos.reverse();

  const actualizado = fechaIso(modificado);

  return {
    hasta,
    ...(actualizado ? { actualizado } : {}),
    cifras: [
      { valor: mill(ultimo.total), decimales: 0, unidad: "millones de €", texto: `recaudó la Agencia Tributaria en ${mesFrase} (caja)` },
      { valor: mill(totalAcum), decimales: 0, unidad: "millones de €", texto: `acumulados ${acumFrase} en régimen común` },
      { valor: varAcum, decimales: 1, unidad: "%", texto: `en el acumulado de ${ano} frente a los mismos meses de ${ano - 1}`, signo: true },
    ],
    graficos: [
      {
        titulo: "Lo que recauda cada año",
        nota: `Ingresos tributarios netos de años completos (${anosCompletos[0]}–${anosCompletos.at(-1)}), en territorio de régimen común. Son euros de cada año, sin descontar la inflación.`,
        periodos: anosCompletos,
        unidad: "millones de €",
        decimales: 0,
        desdeCero: true,
        series: [{ nombre: "Total recaudado", valores: anualDe("total") }],
      },
      {
        titulo: "IRPF, IVA y Sociedades, año a año",
        nota: `Los tres impuestos principales en años completos (${anosCompletos[0]}–${anosCompletos.at(-1)}), en millones de euros líquidos.`,
        periodos: anosCompletos,
        unidad: "millones de €",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "IRPF", valores: anualDe("irpf") },
          { nombre: "IVA", valores: anualDe("iva") },
          { nombre: "Sociedades", valores: anualDe("sociedades") },
        ],
      },
      {
        titulo: "Mes a mes: IRPF, IVA y Sociedades",
        nota: "Recaudación líquida de cada mes (ingresos brutos menos devoluciones). Sube en los meses de pagos trimestrales y puede ser negativa cuando dominan las devoluciones.",
        periodos: periodosMes,
        unidad: "millones de €",
        decimales: 0,
        desdeCero: false,
        series: [
          { nombre: "IRPF", valores: periodosMes.map((p) => mill(porPeriodo.get(p)?.irpf ?? null)) },
          { nombre: "IVA", valores: periodosMes.map((p) => mill(porPeriodo.get(p)?.iva ?? null)) },
          { nombre: "Sociedades", valores: periodosMes.map((p) => mill(porPeriodo.get(p)?.sociedades ?? null)) },
        ],
      },
    ],
    tablas: [
      {
        titulo: "Por impuesto: el último mes y el acumulado del año",
        nota: `Recaudación líquida en millones de euros (criterio de caja, régimen común). En un mes con saldo negativo no se calcula variación porcentual.`,
        columnas: [
          { id: "impuesto", nombre: "Impuesto" },
          { id: "mes", nombre: mesNombre, unidad: "mill. €", decimales: 0 },
          { id: "mesAno", nombre: `Mes vs ${ano - 1}`, unidad: "%", decimales: 1, signo: true },
          { id: "acumulado", nombre: acumCol, unidad: "mill. €", decimales: 0 },
          { id: "acumuladoAno", nombre: `Acum. vs ${ano - 1}`, unidad: "%", decimales: 1, signo: true },
          { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
        ],
        filas: filasImpuestos,
        pie: pieImpuestos,
        orden: "acumulado",
      },
      {
        titulo: "Reparto entre Estado y administraciones territoriales",
        nota: "Territorio de régimen fiscal común: Estado y participación de comunidades autónomas y corporaciones locales. País Vasco y Navarra tienen hacienda foral propia y no entran aquí (salvo ajustes).",
        columnas: [
          { id: "adm", nombre: "Administración" },
          { id: "mes", nombre: mesNombre, unidad: "mill. €", decimales: 0 },
          { id: "acumulado", nombre: acumCol, unidad: "mill. €", decimales: 0 },
          { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
        ],
        filas: filasAdm,
        pie: pieAdm,
      },
      {
        titulo: `Año a año, desde ${anosCompletos[0]}`,
        nota: mes < 12
          ? `Millones de euros líquidos. ${ano} recoge lo acumulado ${acumFrase} y su variación compara esos mismos meses con ${ano - 1}.`
          : "Millones de euros líquidos en cada año completo.",
        columnas: [
          { id: "ano", nombre: "Año" },
          { id: "total", nombre: "Total", unidad: "mill. €", decimales: 0 },
          { id: "irpf", nombre: "IRPF", unidad: "mill. €", decimales: 0 },
          { id: "iva", nombre: "IVA", unidad: "mill. €", decimales: 0 },
          { id: "sociedades", nombre: "Sociedades", unidad: "mill. €", decimales: 0 },
          { id: "anoVar", nombre: "En un año", unidad: "%", decimales: 1, signo: true },
        ],
        filas: filasAnos,
      },
    ],
  };
}
