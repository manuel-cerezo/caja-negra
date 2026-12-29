// Lógica pura del empleo público en España (OD-123):
// lee las series históricas oficiales del Boletín/Estadística del Personal al Servicio de las
// Administraciones Públicas (Registro Central de Personal, Ministerio para la Transformación Digital
// y de la Función Pública): efectivos por administración (2002–2026) y por comunidad autónoma y área.
import { strFromU8, unzipSync } from "fflate";
import { cambio, comunidad, exige, llano, redondea, suma } from "./caja-comun.mjs";

const letras = (r) => r.match(/^[A-Z]+/)[0];
const sinXml = (t) =>
  t.replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const sinNotas = (t) =>
  llano(String(t ?? ""))
    .replace(/(?:\s*\(\d+\))+/g, "")
    .replace(/(?:\s*\.)+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
const entero = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

/** Fecha ISO (AAAA-MM-DD) más reciente de una lista de cabeceras HTTP o marcas ISO. */
function fechaMasReciente(lista) {
  const fechas = (Array.isArray(lista) ? lista : [lista])
    .map((v) => {
      if (!v) return null;
      if (/^\d{4}-\d\d-\d\d$/.test(v)) return v;
      const ms = Date.parse(v);
      return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
    })
    .filter(Boolean)
    .sort();
  return fechas.at(-1) ?? null;
}

/** Extrae las filas numeradas, columnas «Enero AAAA» y fecha de modificación interna de un XLSX del RCP. */
function leerHojaRcp(bytes, que) {
  const zip = unzipSync(bytes, {
    filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$|^docProps\/core\.xml$/.test(f.name),
  });
  const lee = (n) => (zip[n] ? strFromU8(zip[n]) : "");
  const modificadoInterno = lee("docProps/core.xml").match(/<dcterms:modified[^>]*>([^<]+)<\/dcterms:modified>/)?.[1] ?? null;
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
    const xml = lee(`xl/${rutas[h.match(/ r:id="([^"]+)"/)[1]]}`);
    const porFila = new Map();
    for (const [, fila] of xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
      const celdas = [...fila.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap(([, col, row, atributos, dentro = ""]) => {
        const v = dentro.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v === undefined) return [];
        const valor = / t="s"/.test(atributos) ? textos[+v] : / t="str"/.test(atributos) ? sinXml(v) : Number.isFinite(+v) ? +v : v;
        return [[col, +row, valor]];
      });
      if (celdas.length) porFila.set(celdas[0][1], Object.fromEntries(celdas.map(([c, , v]) => [c, v])));
    }
    for (const [numFila, d] of [...porFila].sort((a, b) => a[0] - b[0])) {
      const anos = Object.entries(d)
        .map(([col, v]) => [col, Number(/^enero\s+(20\d\d)\b/i.exec(String(v ?? "").trim())?.[1])])
        .filter(([, ano]) => Number.isInteger(ano))
        .sort((a, b) => a[1] - b[1]);
      if (anos.length >= 5) return { porFila, cabecera: numFila, anos, modificadoInterno };
    }
  }
  exige(false, que);
}

const CONCEPTOS_AAPP = [
  ["total", (_, l) => l === "total"],
  ["estado", (_, l) => l === "sector publico del estado"],
  ["admEstado", (ctx, l) => ctx === "estado" && l === "administracion del estado"],
  ["ministerios", (ctx, l) => ctx === "estado" && l === "ministerios"],
  ["ooaa", (ctx, l) => ctx === "estado" && l === "organismos autonomos"],
  ["epe", (ctx, l) => ctx === "estado" && l === "entidades publicas empresariales"],
  ["agencias", (ctx, l) => ctx === "estado" && l === "agencias estatales"],
  ["aai", (ctx, l) => ctx === "estado" && l === "autoridades administrativas independientes"],
  ["univNoTransf", (ctx, l) => ctx === "estado" && /^universidades publicas no transferidas/.test(l)],
  ["otrosEntes", (ctx, l) => ctx === "estado" && l === "otros entes de derecho publico"],
  ["ffaa", (ctx, l) => ctx === "estado" && l === "fuerzas armadas"],
  ["fcse", (ctx, l) => ctx === "estado" && /^fuerzas y cuerpos de seguridad/.test(l)],
  ["tribunales", (ctx, l) => ctx === "estado" && /tribunales|justicia/.test(l)],
  ["ccaa", (_, l) => l === "sector publico de las comunidades autonomas"],
  ["ccaaGeneral", (ctx, l) => ctx === "ccaa" && l === "administracion general"],
  ["docencia", (ctx, l) => ctx === "ccaa" && l === "docencia no universitaria"],
  ["sanidad", (ctx, l) => ctx === "ccaa" && /^instituciones sanitarias/.test(l)],
  ["policia", (ctx, l) => ctx === "ccaa" && /^cuerpos de policia autonomicos/.test(l)],
  ["justicia", (ctx, l) => ctx === "ccaa" && l === "administracion de justicia"],
  ["universidades", (ctx, l) => ctx === "ccaa" && l === "universidades"],
  ["local", (_, l) => l === "sector publico de la administracion local"],
  ["ayuntamientos", (ctx, l) => ctx === "local" && /^ayuntamientos/.test(l)],
  ["diputaciones", (ctx, l) => ctx === "local" && /^diputaciones/.test(l)],
];

/**
 * Lee el Excel oficial «Evolucion_efectivos_AAPP_2002_a_2026.xlsx».
 * Devuelve `{ ediciones, notasTexto, modificadoInterno }`. Los huecos quedan en null, nunca en 0.
 */
export function leerEfectivosAapp(bytes) {
  const { porFila, cabecera, anos, modificadoInterno } = leerHojaRcp(bytes, "falta la tabla de efectivos de las AAPP");
  const filasOrdenadas = [...porFila].filter(([n]) => n > cabecera).sort((a, b) => a[0] - b[0]);
  const halladas = new Map();
  const notasTexto = [];
  let ctx = "";
  for (const [, d] of filasOrdenadas) {
    if (ctx === "total") {
      const texto = [d.B, d.C].filter((x) => typeof x === "string" && x.trim()).join(" ").replace(/\s+/g, " ").trim();
      if (texto) notasTexto.push(texto);
      continue;
    }
    const crudo = String(d.B ?? d.C ?? "").replace(/\s+/g, " ").trim();
    const etiqueta = sinNotas(crudo);
    if (!etiqueta) continue;
    if (etiqueta === "sector publico del estado") ctx = "estado";
    else if (etiqueta === "sector publico de las comunidades autonomas") ctx = "ccaa";
    else if (etiqueta === "sector publico de la administracion local") ctx = "local";
    else if (etiqueta === "total") ctx = "total";
    for (const [clave, encaja] of CONCEPTOS_AAPP) {
      if (!halladas.has(clave) && encaja(ctx, etiqueta)) halladas.set(clave, d);
    }
  }
  const obligatorias = [
    "total", "estado", "admEstado", "ffaa", "fcse", "tribunales",
    "ccaa", "ccaaGeneral", "docencia", "sanidad", "policia", "justicia", "universidades",
    "local", "ayuntamientos", "diputaciones",
  ];
  for (const k of obligatorias) exige(halladas.has(k), `falta la fila «${k}» en el Excel de empleo público`);

  const ediciones = [];
  for (const [col, ano] of anos) {
    const ed = { ano, periodo: `${ano}-01` };
    for (const [k] of CONCEPTOS_AAPP) ed[k] = halladas.has(k) ? entero(halladas.get(k)[col]) : null;
    if (ed.total == null) continue;
    exige(ed.estado + ed.ccaa + ed.local === ed.total, `los sectores no suman el total en enero de ${ano}`);
    exige(ed.admEstado + ed.ffaa + ed.fcse + ed.tribunales === ed.estado, `el Estado no cuadra en enero de ${ano}`);
    exige(
      ed.ccaaGeneral + ed.docencia + ed.sanidad + ed.policia + ed.justicia + ed.universidades === ed.ccaa,
      `las comunidades autónomas no cuadran en enero de ${ano}`,
    );
    exige(ed.ayuntamientos + ed.diputaciones === ed.local, `la administración local no cuadra en enero de ${ano}`);
    if (ed.ministerios != null) {
      const subAdm = suma([ed.ministerios, ed.ooaa, ed.epe, ed.agencias, ed.aai, ed.univNoTransf, ed.otrosEntes]);
      exige(subAdm === ed.admEstado, `el desglose de la Administración del Estado no cuadra en enero de ${ano}`);
    }
    ediciones.push(ed);
  }
  exige(ediciones.length >= 5, "la serie de empleo público viene incompleta");
  return { ediciones, notasTexto, modificadoInterno };
}

const AREAS_CCAA = [
  ["total", (a) => a === "total"],
  ["general", (a) => a === "administracion general"],
  ["docencia", (a) => a === "docencia no universitaria"],
  ["sanidad", (a) => /^instituciones sanitarias/.test(a)],
  ["policia", (a) => /^cuerpos de policia/.test(a)],
  ["justicia", (a) => a === "administracion de justicia"],
  ["universidades", (a) => a === "universidades"],
];

/**
 * Lee el Excel oficial «Evolucion_efectivos_CCAA_areas_de_actividad_2002_2026.xlsx».
 * Devuelve `{ anos, territorios, totales, modificadoInterno }`. Los huecos quedan en null, nunca en 0.
 */
export function leerEfectivosCcaa(bytes) {
  const { porFila, cabecera, anos, modificadoInterno } = leerHojaRcp(bytes, "falta la tabla de efectivos de las CCAA");
  const filasOrdenadas = [...porFila].filter(([n]) => n > cabecera).sort((a, b) => a[0] - b[0]);
  const bloques = new Map();
  let filaTotalGeneral = null;
  let actual = null;
  for (const [, d] of filasOrdenadas) {
    const a = typeof d.A === "string" ? d.A.replace(/\s+/g, " ").trim() : "";
    const areaCruda = typeof d.B === "string" ? sinNotas(d.B) : "";
    if (!areaCruda) continue;
    if (!a && d.B === "TOTAL") {
      filaTotalGeneral = d;
      actual = null;
      continue;
    }
    if (a) {
      actual = comunidad(a);
      exige(actual, `comunidad desconocida en el Excel del RCP: «${a}»`);
    }
    if (!actual) continue;
    const area = AREAS_CCAA.find(([, f]) => f(areaCruda))?.[0];
    if (!area) continue;
    if (!bloques.has(actual)) bloques.set(actual, new Map());
    bloques.get(actual).set(area, d);
  }
  exige(bloques.size >= 17, "faltan comunidades autónomas en el Excel territorial del RCP");
  exige(filaTotalGeneral, "falta la fila TOTAL en el Excel territorial del RCP");

  const anosLista = anos.map(([, a]) => a);
  const territorios = [...bloques].map(([nombre, porArea]) => {
    const porAno = new Map();
    for (const [col, ano] of anos) {
      const reg = Object.fromEntries(AREAS_CCAA.map(([k]) => [k, entero(porArea.get(k)?.[col])]));
      if (reg.total == null) continue;
      const partes = suma([reg.general, reg.docencia, reg.sanidad, reg.policia, reg.justicia, reg.universidades]);
      exige(partes === reg.total, `${nombre} no cuadra en enero de ${ano}`);
      porAno.set(ano, reg);
    }
    return { nombre, porAno };
  });

  const totales = new Map();
  for (const [col, ano] of anos) {
    const total = entero(filaTotalGeneral[col]);
    if (total == null) continue;
    const sumTerr = suma(territorios.map((t) => t.porAno.get(ano)?.total));
    const tolerancia = ano === anosLista.at(-1) ? 0 : Math.max(500, total * 0.001);
    exige(Math.abs(sumTerr - total) <= tolerancia, `las comunidades no suman el total territorial en enero de ${ano}`);
    totales.set(ano, total);
  }
  return { anos: anosLista, territorios, totales, modificadoInterno };
}

/** Cobertura documentada por el Ministerio para cada edición anual a 1 de enero. */
export function coberturaEdicion(ano, notasTexto = []) {
  const joined = notasTexto.join(" ");
  if (ano >= 2026) {
    const extras = [];
    const univ = new RegExp(`universidades de ${ano}[^.]*?(\\d\\d/\\d\\d/\\d{4})`, "i").exec(joined)?.[1];
    const cat = /catalu[ñn]a[^.]*?(\d\d\/\d\d\/\d{4})/i.exec(joined)?.[1];
    if (univ) extras.push(`universidades a ${univ}`);
    if (cat) extras.push(`Cataluña a ${cat}`);
    return extras.length ? `Serie desde 2023 (${extras.join("; ")})` : "Serie desde 2023";
  }
  if (ano >= 2024) return "Serie desde 2023";
  if (ano === 2023) return "Ruptura de serie: entran formación y prácticas, contratos <6 meses en CCAA y SIIU en universidades";
  if (ano >= 2021) return "Estructura Ley 40/2015";
  if (ano === 2020) return "Adaptación a Ley 40/2015 (desde jul. 2019; desglose de Ministerios y OOAA)";
  if (ano >= 2016) return "Cobertura 2015–2019";
  if (ano === 2015) return "Salen 14.133 efectivos de Renfe-Operadora (sociedades mercantiles)";
  if (ano >= 2013) return "Cobertura 2012–2014";
  if (ano === 2012) return "Entra todo el personal de universidades (antes solo inscrito en RCP); sale Aena (−8.579 en jul. 2011)";
  if (ano >= 2010) return "Cobertura 2009–2011";
  if (ano === 2009) return "Agencias Estatales en epígrafe propio";
  if (ano >= 2003) return "Cobertura 2002–2008";
  return "Se incorporan Diputaciones, Cabildos y Consejos Insulares";
}

const fmt = (n) => new Intl.NumberFormat("es-ES", { useGrouping: "always" }).format(n);

/** Construye los datos de /empleo-publico a partir de los dos Excel oficiales del RCP. */
export function empleoPublico(aappBytes, ccaaBytes, { modificado } = {}) {
  const aapp = leerEfectivosAapp(aappBytes);
  const ccaa = leerEfectivosCcaa(ccaaBytes);
  const { ediciones, notasTexto } = aapp;
  const porAno = new Map(ediciones.map((e) => [e.ano, e]));
  const ultimo = ediciones.at(-1);
  const ano = ultimo.ano;
  const anterior = porAno.get(ano - 1) ?? null;
  const base2023 = porAno.get(2023) ?? null;
  exige(anterior && anterior.ano >= 2023, "faltan dos ediciones comparables desde 2023");
  exige(ccaa.totales.get(ano) === ultimo.ccaa, `el total autonómico territorial (${ccaa.totales.get(ano)}) no cuadra con el nacional (${ultimo.ccaa}) en enero de ${ano}`);

  const periodos = ediciones.map((e) => String(e.ano));
  const varAno = cambio(ultimo.total, anterior.total);
  const pesoCcaa = redondea((100 * ultimo.ccaa) / ultimo.total);
  const actualizado = fechaMasReciente([...(Array.isArray(modificado) ? modificado : [modificado]), aapp.modificadoInterno, ccaa.modificadoInterno]);

  // Tabla 1: 12 ámbitos no solapados que suman el total exacto de las AAPP.
  const ambitos = [
    ["CCAA · Sanidad (SNS)", "sanidad"],
    ["CCAA · Docencia no universitaria", "docencia"],
    ["Local · Ayuntamientos y otras entidades locales", "ayuntamientos"],
    ["Estado · Administración del Estado", "admEstado"],
    ["CCAA · Administración general", "ccaaGeneral"],
    ["CCAA · Universidades", "universidades"],
    ["Estado · Fuerzas y Cuerpos de Seguridad", "fcse"],
    ["Estado · Fuerzas Armadas", "ffaa"],
    ["Local · Diputaciones, cabildos y consejos insulares", "diputaciones"],
    ["CCAA · Administración de Justicia", "justicia"],
    ["CCAA · Policía autonómica", "policia"],
    ["Estado · Tribunales de instancia", "tribunales"],
  ];
  const filasAmbitos = ambitos
    .map(([nombre, k]) => [
      nombre,
      ultimo[k],
      redondea((100 * ultimo[k]) / ultimo.total),
      cambio(ultimo[k], anterior[k]),
      base2023 ? cambio(ultimo[k], base2023[k]) : null,
    ])
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  const pieAmbitos = [
    "Total Administraciones Públicas",
    ultimo.total,
    100,
    varAno,
    base2023 ? cambio(ultimo.total, base2023.total) : null,
  ];

  const detalleEstado = ultimo.ministerios != null
    ? ` Dentro de Administración del Estado (${fmt(ultimo.admEstado)}): Ministerios (${fmt(ultimo.ministerios)}), Organismos Autónomos (${fmt(ultimo.ooaa)}), Otros entes de Derecho Público (${fmt(ultimo.otrosEntes)}), Entidades Públicas Empresariales (${fmt(ultimo.epe)}), Agencias Estatales (${fmt(ultimo.agencias)}), universidades públicas no transferidas (${fmt(ultimo.univNoTransf)}) y Autoridades Administrativas Independientes (${fmt(ultimo.aai)}).`
    : "";

  // Tabla 2: desglose territorial de las comunidades y ciudades autónomas.
  const filasCcaa = ccaa.territorios
    .map(({ nombre, porAno: tAnos }) => {
      const act = tAnos.get(ano);
      const ant = tAnos.get(ano - 1);
      exige(act, `falta ${nombre} en enero de ${ano}`);
      return [
        nombre,
        act.total,
        act.sanidad,
        act.docencia,
        act.universidades,
        act.general,
        act.justicia,
        act.policia,
        ant ? cambio(act.total, ant.total) : null,
      ];
    })
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  const pieCcaa = [
    "Total comunidades y ciudades",
    ultimo.ccaa,
    ultimo.sanidad,
    ultimo.docencia,
    ultimo.universidades,
    ultimo.ccaaGeneral,
    ultimo.justicia,
    ultimo.policia,
    cambio(ultimo.ccaa, anterior.ccaa),
  ];

  // Tabla 3: edición a edición desde 2002 con su cobertura documentada.
  // En 2023 la variación interanual queda en null por la ruptura metodológica oficial.
  const filasEdiciones = [...ediciones].reverse().map((e) => {
    const prev = porAno.get(e.ano - 1);
    const comparable = prev && e.ano !== 2023;
    return [
      `Enero ${e.ano}`,
      e.total,
      e.ccaa,
      e.local,
      e.estado,
      comparable ? cambio(e.total, prev.total) : null,
      coberturaEdicion(e.ano, notasTexto),
    ];
  });

  return {
    hasta: ultimo.periodo,
    ...(actualizado ? { actualizado } : {}),
    cifras: [
      { valor: ultimo.total, decimales: 0, unidad: "", texto: `personas trabajan en las administraciones públicas en enero de ${ano}` },
      { valor: varAno, decimales: 1, unidad: "%", texto: `frente a enero de ${ano - 1} (misma cobertura metodológica)`, signo: true },
      { valor: pesoCcaa, decimales: 1, unidad: "%", texto: "dependen de las comunidades autónomas (con sus universidades)" },
    ],
    graficos: [
      {
        titulo: "Total de empleados públicos, año a año",
        nota: `A 1 de enero de cada año (${periodos[0]}–${periodos.at(-1)}). La línea se corta entre 2022 y 2023 por el cambio metodológico del Ministerio: desde enero de 2023 entran el personal en formación y prácticas, los contratos de menos de seis meses en las CCAA y la fuente universitaria SIIU.`,
        periodos,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Desde 2023 (nueva cobertura)", valores: ediciones.map((e) => (e.ano >= 2023 ? e.total : null)) },
          { nombre: "2002–2022 (cobertura anterior)", valores: ediciones.map((e) => (e.ano < 2023 ? e.total : null)) },
        ],
      },
      {
        titulo: "Por administración: CCAA, Local, Estado y Universidades",
        nota: `A 1 de enero (${periodos[0]}–${periodos.at(-1)}). Las universidades transferidas (${fmt(ultimo.universidades)}) se suman dentro de las comunidades autónomas en la serie oficial; aparte hay ${fmt(ultimo.univNoTransf)} en universidades públicas no transferidas dentro del Estado. En 2012 y 2023 cambió la cobertura.`,
        periodos,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Comunidades autónomas", valores: ediciones.map((e) => e.ccaa) },
          { nombre: "Administración local", valores: ediciones.map((e) => e.local) },
          { nombre: "Estado", valores: ediciones.map((e) => e.estado) },
          { nombre: "Universidades (en CCAA)", valores: ediciones.map((e) => e.universidades) },
        ],
      },
      {
        titulo: "Las grandes áreas de las comunidades autónomas",
        nota: `Sanidad y docencia no universitaria concentran casi tres de cada cuatro empleos autonómicos. La subida de 2023 refleja el cambio de cobertura (contratos cortos, formación y SIIU).`,
        periodos,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Sanidad (SNS)", valores: ediciones.map((e) => e.sanidad) },
          { nombre: "Docencia no universitaria", valores: ediciones.map((e) => e.docencia) },
          { nombre: "Administración general", valores: ediciones.map((e) => e.ccaaGeneral) },
          { nombre: "Universidades", valores: ediciones.map((e) => e.universidades) },
        ],
      },
    ],
    tablas: [
      {
        titulo: `Por administración y ámbito (enero de ${ano})`,
        nota: `Resumen por sector: Comunidades autónomas ${fmt(ultimo.ccaa)} (${redondea((100 * ultimo.ccaa) / ultimo.total)} %), Administración local ${fmt(ultimo.local)} (${redondea((100 * ultimo.local) / ultimo.total)} %) y Estado ${fmt(ultimo.estado)} (${redondea((100 * ultimo.estado) / ultimo.total)} %).${detalleEstado} Las variaciones frente a ${ano - 1} y 2023 comparan ediciones con la misma metodología.`,
        columnas: [
          { id: "ambito", nombre: "Administración y ámbito" },
          { id: "actual", nombre: `Enero ${ano}`, decimales: 0 },
          { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
          { id: "ano", nombre: `Vs ${ano - 1}`, unidad: "%", decimales: 1, signo: true },
          { id: "desde2023", nombre: "Vs 2023", unidad: "%", decimales: 1, signo: true },
        ],
        filas: filasAmbitos,
        pie: pieAmbitos,
        orden: "actual",
      },
      {
        titulo: `Por comunidad autónoma: efectivos autonómicos (enero de ${ano})`,
        nota: `Personal del sector público de cada comunidad o ciudad autónoma (incluye sus universidades públicas; no incluye efectivos del Estado ni de la administración local en ese territorio). «sin dato» indica que la competencia no está transferida o no existe en ese territorio, nunca cero. En enero de ${ano}, los datos de Cataluña corresponden al 1 de julio de ${ano - 1} y los de universidades al 31 de diciembre de ${ano - 2}.`,
        columnas: [
          { id: "comunidad", nombre: "Comunidad o ciudad" },
          { id: "total", nombre: "Total CCAA", decimales: 0 },
          { id: "sanidad", nombre: "Sanidad", decimales: 0 },
          { id: "docencia", nombre: "Docencia", decimales: 0 },
          { id: "universidades", nombre: "Universidades", decimales: 0 },
          { id: "general", nombre: "Adm. general", decimales: 0 },
          { id: "justicia", nombre: "Justicia", decimales: 0 },
          { id: "policia", nombre: "Policía", decimales: 0 },
          { id: "ano", nombre: `Vs ${ano - 1}`, unidad: "%", decimales: 1, signo: true },
        ],
        filas: filasCcaa,
        pie: pieCcaa,
        orden: "total",
      },
      {
        titulo: `Edición a edición, desde ${periodos[0]} (y cambios de cobertura)`,
        nota: "Efectivos a 1 de enero de cada edición del Boletín/Estadística del Personal al Servicio de las Administraciones Públicas. En enero de 2023 no se calcula la variación interanual porque el cambio metodológico rompe la comparación con 2022.",
        columnas: [
          { id: "edicion", nombre: "Edición" },
          { id: "total", nombre: "Total", decimales: 0 },
          { id: "ccaa", nombre: "CCAA", decimales: 0 },
          { id: "local", nombre: "Local", decimales: 0 },
          { id: "estado", nombre: "Estado", decimales: 0 },
          { id: "anoVar", nombre: "En un año", unidad: "%", decimales: 1, signo: true },
          { id: "cobertura", nombre: "Cobertura y notas", texto: true },
        ],
        filas: filasEdiciones,
      },
    ],
  };
}
