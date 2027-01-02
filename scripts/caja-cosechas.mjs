// Avances mensuales de superficies y producciones agrícolas (MAPA, OD-120).
// Junta las ediciones mensuales comparables (.xlsm, desde junio de 2025) y distingue
// siempre la edición (mes en que se publica el cuaderno) de la campaña agrícola.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { CCAA_ORDEN, FUENTE_MAPA_COSECHAS, MESES_MAPA, validarAvanceMapa } from "../grabador/mapa-cosechas.mjs";
import { cambio, exige, redondea } from "./caja-comun.mjs";

export const SLUG_COSECHAS = "cosechas";

/** Cultivos destacados para seguir la revisión mes a mes de una misma campaña y su desglose autonómico. */
export const CULTIVOS_DESTACADOS = [
  ["trigo. resumen general", "Trigo (total)", "Cereales"],
  ["trigo semiduro y blando", "Trigo blando y semiduro", "Cereales"],
  ["trigo duro", "Trigo duro", "Cereales"],
  ["cebada total", "Cebada (total)", "Cereales"],
  ["maiz grano (no incluye forrajero ni dulce)", "Maíz grano", "Cereales"],
  ["avena", "Avena", "Cereales"],
  ["centeno", "Centeno", "Cereales"],
  ["triticale", "Triticale", "Cereales"],
  ["arroz (cascara)", "Arroz cáscara", "Cereales"],
  ["aceite de oliva total", "Aceite de oliva", "Olivar"],
  ["total olivar", "Olivar (aceituna total)", "Olivar"],
  ["olivar de aceituna de almazara", "Aceituna de almazara", "Olivar"],
  ["olivar de aceituna de mesa", "Aceituna de mesa", "Olivar"],
  ["total vinedo", "Viñedo (uva total)", "Viñedo"],
  ["total vino", "Vino", "Viñedo"],
  ["total producto vitivinicolas (vino + mosto)", "Vino y mosto", "Viñedo"],
  ["girasol", "Girasol", "Cultivos industriales"],
  ["remolacha azucarera", "Remolacha azucarera", "Cultivos industriales"],
  ["patata total", "Patata (total)", "Tubérculos"],
  ["tomate.- resumen general", "Tomate (total)", "Hortalizas"],
  ["cebolla.- resumen general", "Cebolla (total)", "Hortalizas"],
  ["sandia", "Sandía", "Hortalizas"],
  ["melon.- resumen general", "Melón", "Hortalizas"],
  ["naranja dulce", "Naranja dulce", "Cítricos"],
  ["total mandarino", "Mandarina (total)", "Cítricos"],
  ["limonero", "Limón", "Cítricos"],
  ["almendro (cascara)", "Almendra (con cáscara)", "Frutales"],
  ["manzano total", "Manzana (total)", "Frutales"],
  ["melocotonero", "Melocotón", "Frutales"],
];

const DESTACADOS_MAP = new Map(CULTIVOS_DESTACADOS.map(([clave, nombre, grupo]) => [clave, { nombre, grupo }]));

const GRUPO_BONITO = new Map([
  ["CEREALES", "Cereales"],
  ["LEGUMINOSAS GRANO", "Leguminosas grano"],
  ["TUBÉRCULOS", "Tubérculos"],
  ["CULTIVOS INDUSTRIALES", "Cultivos industriales"],
  ["CULTIVOS FORRAJEROS", "Cultivos forrajeros"],
  ["HORTALIZAS", "Hortalizas"],
  ["CÍTRICOS", "Cítricos"],
  ["FRUTALES", "Frutales"],
  ["VIÑEDO", "Viñedo"],
  ["OLIVAR", "Olivar"],
]);

const aMilesHa = (valor, unidad) => {
  if (valor == null) return null;
  // 100 áreas = 1 ha → miles de áreas / 100 = miles de ha.
  return unidad === "miles de áreas" ? redondea(valor / 100, 3) : redondea(valor, 2);
};

const edicionTexto = (ed) => {
  const ano = ed.slice(0, 4);
  const mes = MESES_MAPA[Number(ed.slice(5, 7)) - 1];
  return mes ? `${mes} de ${ano}` : ed;
};

const formatoGrupo = (g) => GRUPO_BONITO.get(g) ?? (g ? g[0] + g.slice(1).toLowerCase() : "Otros");
const capitaliza = (t) => (t ? t[0].toUpperCase() + t.slice(1) : "");
const formatoSigno = (v) => `${v > 0 ? "+" : ""}${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v).replace("-", "−")} %`;
const formatoFechaHttp = (mod) => {
  if (!mod) return null;
  if (/^\d{4}-\d\d-\d\d$/.test(mod)) return mod;
  const ms = Date.parse(mod);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
};

/** Extrae el valor nacional [sup (miles de ha), prod] de un cultivo y campaña concretos dentro de una edición. */
function cifraNacional(extracto, clave, campana) {
  // Preferir el cuadro cuya campaña objetivo es exactamente `campana`.
  const exacto = extracto.resumen.find((r) => r.clave === clave && r.campana === campana);
  if (exacto) {
    return {
      sup: aMilesHa(exacto.sup[2], exacto.uSup),
      prod: exacto.prod[2] == null ? null : redondea(exacto.prod[2], 2),
      uProd: exacto.uProd,
    };
  }
  const otro = extracto.resumen.find((r) => r.clave === clave && r.anos.includes(campana));
  if (!otro) return { sup: null, prod: null, uProd: null };
  const idx = otro.anos.indexOf(campana);
  return {
    sup: aMilesHa(otro.sup[idx], otro.uSup),
    prod: otro.prod[idx] == null ? null : redondea(otro.prod[idx], 2),
    uProd: otro.uProd,
  };
}

/** Resume una edición completa en su entrada compacta del histórico incremental. */
function resumirEdicion(extracto) {
  const anoEd = Number(extracto.edicion.slice(0, 4));
  const campanas = [anoEd - 1, anoEd, anoEd + 1];
  const cultivos = {};
  for (const [clave] of CULTIVOS_DESTACADOS) {
    const porCampana = {};
    for (const camp of campanas) {
      const { sup, prod } = cifraNacional(extracto, clave, camp);
      if (sup != null || prod != null) porCampana[String(camp)] = [sup, prod];
    }
    if (Object.keys(porCampana).length) cultivos[clave] = porCampana;
  }
  return {
    edicion: extracto.edicion,
    nResumen: extracto.resumen.length,
    nTerritorios: extracto.territorios.length,
    celdasComprobadas: extracto.comprobacion.celdasComprobadas,
    celdasCuadran: extracto.comprobacion.celdasCuadran,
    ajustes: extracto.comprobacion.ajustesMapa.length,
    cultivos,
  };
}

/**
 * Construye los datos de la página `/cosechas` a partir de uno o varios extractos grabados
 * y, opcionalmente, del histórico ya publicado en `public/data/caja/cosechas.json`.
 */
export function cosechasMapa(extractos, { publicada, modificado } = {}) {
  exige(Array.isArray(extractos) && extractos.length > 0, "no hay ediciones de avances de cosechas");
  const validados = extractos.map(validarAvanceMapa).sort((a, b) => a.edicion.localeCompare(b.edicion));

  const porEdicion = new Map();
  for (const h of publicada?.historico ?? []) {
    if (h?.edicion && /^20\d\d-(?:0[1-9]|1[0-2])$/.test(h.edicion)) porEdicion.set(h.edicion, h);
  }
  for (const ext of validados) porEdicion.set(ext.edicion, resumirEdicion(ext));

  const historico = [...porEdicion.values()].sort((a, b) => a.edicion.localeCompare(b.edicion));
  const ultimo = validados.at(-1);
  const hasta = ultimo.edicion;
  const campanaActual = Number(hasta.slice(0, 4));
  const campanaAnterior = campanaActual - 1;
  const periodos = historico.map((h) => h.edicion);

  // Cifras de portada: trigo, cebada y aceite de oliva de la campaña actual en la última edición.
  const cifraPrincipal = (clave, nombreCorto) => {
    const actual = cifraNacional(ultimo, clave, campanaActual);
    const prev = cifraNacional(ultimo, clave, campanaAnterior);
    exige(actual.prod != null, `falta producción de «${clave}» en ${hasta}`);
    const dif = cambio(actual.prod, prev.prod);
    const comp = dif != null ? ` (${formatoSigno(dif)} frente a ${campanaAnterior})` : "";
    return {
      valor: redondea(actual.prod, 0),
      decimales: 0,
      unidad: actual.uProd,
      texto: `de ${nombreCorto} estimados para la campaña ${campanaActual}${comp}`,
    };
  };

  const cifras = [
    cifraPrincipal("trigo. resumen general", "trigo"),
    cifraPrincipal("cebada total", "cebada"),
    cifraPrincipal("aceite de oliva total", "aceite de oliva"),
  ];

  // Evoluciones seleccionables: producción de campaña actual y campaña anterior en cada edición mensual.
  const uProdDe = (clave) =>
    ultimo.resumen.find((r) => r.clave === clave)?.uProd
    ?? (/^(?:total vino|total en mosto|total producto vitivinicolas)/.test(clave) ? "miles de hl" : "miles de t");

  const evoluciones = [];
  for (const [clave, nombre, grupo] of CULTIVOS_DESTACADOS) {
    const uProd = uProdDe(clave);
    const serieActual = historico.map((h) => h.cultivos[clave]?.[String(campanaActual)]?.[1] ?? null);
    const serieAnterior = historico.map((h) => h.cultivos[clave]?.[String(campanaAnterior)]?.[1] ?? null);
    if (serieActual.every((v) => v == null) && serieAnterior.every((v) => v == null)) continue;
    evoluciones.push({
      id: clave,
      nombre,
      formato: `${grupo} · ${uProd}`,
      unidad: uProd,
      decimales: 1,
      series: [
        { nombre: `Campaña ${campanaActual}`, valores: serieActual },
        { nombre: `Campaña ${campanaAnterior}`, valores: serieAnterior },
      ],
    });
  }
  exige(evoluciones.length >= 3, "faltan series de cultivos destacados");
  const inicial = evoluciones[0];

  const supSerie = (clave, camp) => historico.map((h) => h.cultivos[clave]?.[String(camp)]?.[0] ?? null);

  const graficos = [
    {
      titulo: "Cómo cambia la estimación de una misma campaña, edición a edición",
      nota: `Producción nacional estimada en cada edición mensual (eje horizontal) para la campaña ${campanaActual} y la campaña ${campanaAnterior}. Los huecos indican que en esa edición aún no había avance de producción para esa campaña.`,
      periodos,
      unidad: inicial.unidad,
      decimales: inicial.decimales,
      desdeCero: true,
      series: inicial.series,
    },
    {
      titulo: "Superficie estimada de trigo y cebada, edición a edición",
      nota: `Miles de hectáreas estimadas en cada edición mensual para las campañas ${campanaActual} y ${campanaAnterior}. Los primeros avances de invierno recogen superficie sembrada y los de primavera y verano pasan a superficie cosechada.`,
      periodos,
      unidad: "miles de ha",
      decimales: 1,
      desdeCero: true,
      series: [
        { nombre: `Trigo · campaña ${campanaActual}`, valores: supSerie("trigo. resumen general", campanaActual) },
        { nombre: `Cebada · campaña ${campanaActual}`, valores: supSerie("cebada total", campanaActual) },
        { nombre: `Trigo · campaña ${campanaAnterior}`, valores: supSerie("trigo. resumen general", campanaAnterior) },
        { nombre: `Cebada · campaña ${campanaAnterior}`, valores: supSerie("cebada total", campanaAnterior) },
      ],
    },
  ];

  // Tabla 1: resumen nacional de la campaña actual en la última edición.
  const filasResumen = ultimo.resumen
    .filter((r) => r.campana === campanaActual)
    .map((r) => {
      const bonito = DESTACADOS_MAP.get(r.clave)?.nombre ?? capitaliza(r.nombre);
      const supAct = aMilesHa(r.sup[2], r.uSup);
      const prodAnt = r.prod[1] == null ? null : redondea(r.prod[1], 1);
      const prodAct = r.prod[2] == null ? null : redondea(r.prod[2], 1);
      return [
        bonito,
        formatoGrupo(r.grupo),
        supAct == null ? null : redondea(supAct, 1),
        prodAnt,
        prodAct,
        cambio(prodAct, prodAnt),
        r.uProd === "miles de hl" ? "miles hl" : "miles t",
      ];
    })
    .sort((a, b) => (b[4] ?? -1) - (a[4] ?? -1) || a[0].localeCompare(b[0], "es"));
  exige(filasResumen.length >= 20, "faltan filas en la tabla de resumen nacional");

  // Tabla 2: histórico de ediciones y comprobación de sumas autonómicas.
  const filasEdiciones = [...historico]
    .reverse()
    .map((h) => [
      edicionTexto(h.edicion),
      h.nResumen,
      h.nTerritorios,
      h.celdasCuadran,
      h.celdasComprobadas,
      h.ajustes,
    ]);

  // Desgloses territoriales por comunidad autónoma para los cultivos destacados en la última edición.
  const ajustesPorClave = new Map();
  for (const a of ultimo.comprobacion.ajustesMapa) {
    const lista = ajustesPorClave.get(a.cultivo) ?? [];
    lista.push(a);
    ajustesPorClave.set(a.cultivo, lista);
  }

  const desgloses = {};
  for (const [clave, nombre] of CULTIVOS_DESTACADOS) {
    const terr = ultimo.territorios.find((t) => t.clave === clave && t.campana === campanaActual)
      ?? ultimo.territorios.find((t) => t.clave === clave);
    if (!terr) continue;
    const [a0, a1, a2] = terr.anos;
    const conSup = terr.uSup !== null;
    const ajustes = (ajustesPorClave.get(clave) ?? []).filter((a) => a.ano === a2);
    const notaCuadre = ajustes.length
      ? ` En el cuaderno oficial hay una pequeña diferencia entre la suma de comunidades y la fila ESPAÑA (${ajustes
        .map((a) => `${a.metrica === "s" ? "superficie" : "producción"} ${a.ano}: suma ${a.sumaCcaa.toLocaleString("es-ES")} frente a ${a.espana.toLocaleString("es-ES")} en ESPAÑA`)
        .join("; ")}).`
      : " La suma de las 17 comunidades autónomas cuadra con el total de España del cuaderno oficial.";

    const columnas = conSup
      ? [
          { id: "ccaa", nombre: "Comunidad autónoma" },
          { id: "sup", nombre: `Superficie ${a2}`, unidad: "ha", decimales: 0 },
          { id: "prodAnt", nombre: `Producción ${a1}`, unidad: terr.uProd, decimales: 1 },
          { id: "prodAct", nombre: `Producción ${a2}`, unidad: terr.uProd, decimales: 1 },
          { id: "cambio", nombre: `${a2} / ${a1}`, unidad: "%", decimales: 1, signo: true },
        ]
      : [
          { id: "ccaa", nombre: "Comunidad autónoma" },
          { id: "prodAnt", nombre: `Producción ${a1}`, unidad: terr.uProd, decimales: 1 },
          { id: "prodAct", nombre: `Producción ${a2}`, unidad: terr.uProd, decimales: 1 },
          { id: "cambio", nombre: `${a2} / ${a1}`, unidad: "%", decimales: 1, signo: true },
        ];

    const filas = CCAA_ORDEN.map((nom) => {
      const c = terr.ccaa[nom];
      const s2 = c.s[2] == null ? null : redondea(c.s[2], 0);
      const p1 = c.p[1] == null ? null : redondea(c.p[1], 1);
      const p2 = c.p[2] == null ? null : redondea(c.p[2], 1);
      const dif = cambio(p2, p1);
      return conSup ? [nom, s2, p1, p2, dif] : [nom, p1, p2, dif];
    }).sort((a, b) => {
      const idx = conSup ? 3 : 2;
      return (b[idx] ?? -1) - (a[idx] ?? -1) || a[0].localeCompare(b[0], "es");
    });

    const espS2 = terr.espS[2] == null ? null : redondea(terr.espS[2], 0);
    const espP1 = terr.espP[1] == null ? null : redondea(terr.espP[1], 1);
    const espP2 = terr.espP[2] == null ? null : redondea(terr.espP[2], 1);
    const espDif = cambio(espP2, espP1);
    const pie = conSup ? ["España", espS2, espP1, espP2, espDif] : ["España", espP1, espP2, espDif];

    desgloses[nombre] = [{
      titulo: `${nombre} por comunidad autónoma (${edicionTexto(hasta)})`,
      nota: `Datos de la hoja territorial del cuaderno de ${edicionTexto(hasta)} (campañas ${a0}–${a2}).${conSup ? " Superficie en hectáreas (ha) y producción" : " Producto transformado sin superficie asociada; producción"} en ${terr.uProd}. Las celdas vacías en origen aparecen como «sin dato».${notaCuadre}`,
      columnas,
      filas,
      pie,
      orden: "prodAct",
    }];
  }

  const desgloseClaves = Object.keys(desgloses);
  const actualizado = formatoFechaHttp(modificado) ?? publicada?.actualizado;

  return {
    hasta,
    ...(actualizado ? { actualizado } : {}),
    evoluciones,
    evolucionInicial: inicial.id,
    evolucionEtiqueta: "Cultivo",
    ...(desgloseClaves.length ? { desgloses, desgloseInicial: desgloseClaves[0], desgloseEtiqueta: "Cultivo por comunidad autónoma" } : {}),
    cifras,
    graficos,
    tablas: [
      {
        titulo: `Resumen nacional de la campaña ${campanaActual} (edición ${edicionTexto(hasta)})`,
        nota: `Superficie en miles de hectáreas (sin dato en productos transformados como aceite o vino) y producción en miles de toneladas, salvo vino y mosto (miles de hectolitros, indicado en la columna de unidad). Las cifras de ${campanaAnterior} son provisionales y las de ${campanaActual}, avance.`,
        columnas: [
          { id: "cultivo", nombre: "Cultivo" },
          { id: "grupo", nombre: "Grupo", texto: true },
          { id: "sup", nombre: `Sup. ${campanaActual}`, unidad: "miles ha", decimales: 1 },
          { id: "prodAnt", nombre: `Prod. ${campanaAnterior}`, decimales: 1 },
          { id: "prodAct", nombre: `Prod. ${campanaActual}`, decimales: 1 },
          { id: "cambio", nombre: `${campanaActual} / ${campanaAnterior}`, unidad: "%", decimales: 1, signo: true },
          { id: "unidad", nombre: "Unidad", texto: true },
        ],
        filas: filasResumen,
        orden: "prodAct",
      },
      {
        titulo: "Ediciones mensuales incorporadas y comprobación de sumas",
        nota: "Cada edición comparable (.xlsm, desde junio de 2025) se lee en memoria sin guardar propiedades del archivo. Se comprueba que la suma de las 17 comunidades autónomas cuadre con la fila ESPAÑA del propio cuaderno (margen de 0,1 % o 0,1 unidades por redondeo).",
        columnas: [
          { id: "edicion", nombre: "Edición", texto: true },
          { id: "resumen", nombre: "Filas resumen", decimales: 0 },
          { id: "hojas", nombre: "Hojas CC.AA.", decimales: 0 },
          { id: "cuadran", nombre: "Sumas que cuadran", decimales: 0 },
          { id: "comprobadas", nombre: "Celdas comprobadas", decimales: 0 },
          { id: "ajustes", nombre: "Diferencias en origen", decimales: 0 },
        ],
        filas: filasEdiciones,
      },
    ],
    historico,
  };
}

// Generación reproducible desde una carpeta de extractos JSON ya reducidos (sin acceso de red).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [carpeta, fechaActualizacion] = process.argv.slice(2);
  if (!carpeta) throw new Error("Uso: node scripts/caja-cosechas.mjs <carpeta de extractos> [YYYY-MM-DD]");
  const ficheros = (await readdir(carpeta)).filter((f) => /^20\d\d-\d\d\.json$/.test(f)).sort();
  const extractos = [];
  for (const f of ficheros) {
    extractos.push(JSON.parse(await readFile(join(carpeta, f), "utf8")));
  }
  const pagina = {
    slug: SLUG_COSECHAS,
    fuentes: [FUENTE_MAPA_COSECHAS],
    ...cosechasMapa(extractos, { modificado: fechaActualizacion }),
  };
  await writeFile(new URL(`../public/data/caja/${SLUG_COSECHAS}.json`, import.meta.url), `${JSON.stringify(pagina)}\n`);
  console.log(`${extractos.length} ediciones del MAPA, hasta ${pagina.hasta} (${Object.keys(pagina.desgloses ?? {}).length} desgloses CC.AA.)`);
}
