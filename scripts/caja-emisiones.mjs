// Inventario Nacional de Gases de Efecto Invernadero (MITECO, OD-122).
// Convierte los extractos anuales y el avance en la página /emisiones, conservando las ediciones
// comparables y separando los totales con y sin LULUCF. Muestra la revisión de un mismo año entre
// ediciones solo si los potenciales de calentamiento no cambian.
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { FUENTE_EMISIONES, FUENTE_EMISIONES_AVANCE, validarAvanceGei, validarEmisionesGei } from "../grabador/emisiones-gei.mjs";
import { exige, redondea } from "./caja-comun.mjs";

export const SLUG_EMISIONES = "emisiones";
const NOMBRE_SECTOR = new Map([[1, "Energía"], [2, "Industria"], [3, "Agricultura"], [5, "Residuos"], [4, "Bosques y suelos"]]);
const ORDEN_SECTORES = [1, 2, 3, 5, 4];

const totales = (e) => {
  const n = e.anios.length;
  const sin = Array.from({ length: n }, (_, i) => redondea(e.sectores.filter((s) => s.seccion === "INV").reduce((a, s) => a + s.co2eq[i], 0), 1));
  const lulu = e.sectores.find((s) => s.seccion === "LULUCF").co2eq;
  const con = sin.map((v, i) => redondea(v + lulu[i], 1));
  return { sin, lulu, con };
};
const clavePotenciales = (e) => JSON.stringify(Object.keys(e.potenciales).sort().map((g) => [g, e.potenciales[g]]));
const mismosPotenciales = (a, b) => clavePotenciales(a) === clavePotenciales(b);
const diffPotenciales = (a, b) => {
  const cambios = [];
  for (const gas of [...new Set([...Object.keys(a.potenciales), ...Object.keys(b.potenciales)])].sort()) {
    const x = a.potenciales[gas] ?? null, y = b.potenciales[gas] ?? null;
    if (x !== y) cambios.push({ gas, antes: x, ahora: y });
  }
  return cambios;
};
const aniosComunes = (a, b) => a.anios.filter((y) => b.anios.includes(y));

/** Construye los datos de /emisiones a partir de extractos ya validados y, si existe, del avance anual. */
export function emisionesGei(extractos, { avances = [], publicada } = {}) {
  exige(Array.isArray(extractos) && extractos.length > 0, "no hay ediciones del inventario de GEI");
  const porEdicion = new Map();
  for (const e of publicada?.ediciones ?? []) {
    const validado = validarEmisionesGei(e);
    porEdicion.set(validado.edicion, validado);
  }
  for (const e of extractos) {
    const validado = validarEmisionesGei(e);
    porEdicion.set(validado.edicion, validado);
  }
  const ediciones = [...porEdicion.values()].sort((a, b) => a.edicion - b.edicion);
  exige(ediciones.length > 0, "no hay ediciones válidas del inventario");
  const ultima = ediciones.at(-1), anterior = ediciones.at(-2) ?? null;
  const tUltima = totales(ultima);
  const iUlt = ultima.anios.length - 1, ultimoAnio = ultima.anios[iUlt];

  // El avance solo se enseña si es del año siguiente al último de la edición y coincide con su año de referencia.
  const avancesValidos = [...(publicada?.avance ? [publicada.avance] : []), ...avances].map(validarAvanceGei);
  const compatible = avancesValidos
    .filter((a) => a.anio === ultimoAnio + 1 && a.brutas[String(ultimoAnio)] != null)
    .sort((a, b) => a.anio - b.anio)
    .at(-1);
  const avance = compatible
    && Math.abs(tUltima.sin[iUlt] - compatible.brutas[String(ultimoAnio)]) <= 1
    && Math.abs(tUltima.lulu[iUlt] - compatible.lulu[String(ultimoAnio)]) <= 1
    && Math.abs(tUltima.con[iUlt] - compatible.netas[String(ultimoAnio)]) <= 1
    ? compatible : null;

  const millones = (v) => redondea(v / 1000, 1);
  const cifras = [
    { valor: millones(tUltima.sin[iUlt]), decimales: 1, unidad: "millones de t", texto: `de gases de efecto invernadero emitidos en ${ultimoAnio}, sin contar bosques y suelos` },
    { valor: millones(-tUltima.lulu[iUlt]), decimales: 1, unidad: "millones de t", texto: tUltima.lulu[iUlt] < 0 ? `absorbidos por bosques y suelos en ${ultimoAnio}` : `de balance de bosques y suelos en ${ultimoAnio}; en negativo, emiten` },
    { valor: millones(tUltima.con[iUlt]), decimales: 1, unidad: "millones de t", texto: `netos en ${ultimoAnio}, descontado lo que absorben` },
  ];

  const periodos = ultima.anios.map(String);
  const graficos = [
    {
      titulo: "Emisiones por año, brutas y netas",
      nota: `Miles de toneladas de CO₂ equivalente. Las netas descuentan lo que absorben los bosques y los suelos. El eje no empieza en cero. Edición ${ultima.edicion}.`,
      periodos, unidad: "miles de t", decimales: 0, desdeCero: false,
      series: [
        { nombre: "Brutas", valores: tUltima.sin },
        { nombre: "Netas", valores: tUltima.con },
      ],
    },
    {
      titulo: "Emisiones por sector",
      nota: `Miles de toneladas de CO₂ equivalente, edición ${ultima.edicion}. Bosques y suelos salen en negativo porque absorben más de lo que emiten.`,
      periodos, unidad: "miles de t", decimales: 0, desdeCero: false,
      series: ORDEN_SECTORES.map((codigo) => {
        const s = ultima.sectores.find((x) => x.codigo === codigo);
        return { nombre: NOMBRE_SECTOR.get(codigo) ?? s.nombre, valores: s.co2eq };
      }),
    },
  ];

  const tablas = [];
  // Tabla de años y sectores, con los totales aparte.
  const sector = (codigo) => ultima.sectores.find((s) => s.codigo === codigo).co2eq;
  tablas.push({
    titulo: `Emisiones por año y sector (edición ${ultima.edicion})`,
    nota: "Miles de toneladas de CO₂ equivalente. Energía, industria, agricultura y residuos suman las emisiones brutas. Con bosques y suelos (sector LULUCF del inventario) salen las netas.",
    columnas: [
      { id: "ano", nombre: "Año", texto: true },
      { id: "energia", nombre: "Energía", decimales: 0 },
      { id: "industria", nombre: "Industria", decimales: 0 },
      { id: "agricultura", nombre: "Agricultura", decimales: 0 },
      { id: "residuos", nombre: "Residuos", decimales: 0 },
      { id: "sinLulu", nombre: "Brutas", decimales: 0 },
      { id: "lulu", nombre: "Bosques y suelos", decimales: 0 },
      { id: "conLulu", nombre: "Netas", decimales: 0 },
    ],
    filas: ultima.anios.map((ano, i) => [
      String(ano), sector(1)[i], sector(2)[i], sector(3)[i], sector(5)[i], tUltima.sin[i], tUltima.lulu[i], tUltima.con[i],
    ]).reverse(),
    orden: "ano",
  });

  // Por gas en el último año de la edición, sin LULUCF.
  const gasesUltimo = Object.entries(ultima.gases)
    .map(([gas, valores]) => [gas, valores[iUlt], tUltima.sin[iUlt] ? redondea((valores[iUlt] / tUltima.sin[iUlt]) * 100, 1) : null])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));
  tablas.push({
    titulo: `Emisiones por gas (${ultimoAnio}, edición ${ultima.edicion})`,
    nota: "Emisiones brutas en miles de toneladas de CO₂ equivalente. Los gases fluorados van por compuesto.",
    columnas: [
      { id: "gas", nombre: "Gas", texto: true },
      { id: "valor", nombre: "Emisiones", decimales: 1 },
      { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
    ],
    filas: gasesUltimo,
    pie: ["Total bruto", tUltima.sin[iUlt], tUltima.sin[iUlt] ? 100 : null],
    orden: "valor",
  });

  // Potenciales de calentamiento de cada edición, deducidos del cociente CO2EQ/EM.
  let textoPotenciales = "Cuántas toneladas de CO₂ calientan lo mismo que una tonelada de cada gas. Las calculamos con el cociente entre las columnas CO2EQ y EM del libro oficial. HFC-PFC es una fila agregada que repite la misma cifra en ambas columnas: no tiene un potencial único y sale como «sin dato».";
  let hayCambioPotenciales = false;
  for (let i = 1; i < ediciones.length; i++) {
    const cambios = diffPotenciales(ediciones[i - 1], ediciones[i]);
    if (cambios.length) {
      hayCambioPotenciales = true;
      textoPotenciales += ` Los potenciales de calentamiento cambian entre la edición ${ediciones[i - 1].edicion} y la ${ediciones[i].edicion} (${cambios.map((c) => `${c.gas}: ${c.antes ?? "sin dato"} → ${c.ahora ?? "sin dato"}`).join("; ")}): por eso no se presenta la diferencia de sus cifras como una revisión real de emisiones.`;
    }
  }
  const gasesPot = [...new Set(ediciones.flatMap((e) => Object.keys(e.potenciales)))].sort((a, b) => {
    const va = ultima.potenciales[a] ?? -1, vb = ultima.potenciales[b] ?? -1;
    return vb - va || a.localeCompare(b, "es");
  });
  tablas.push({
    titulo: "Potenciales de calentamiento por edición",
    nota: textoPotenciales,
    columnas: [{ id: "gas", nombre: "Gas", texto: true }, ...ediciones.map((e) => ({ id: `e${e.edicion}`, nombre: `Edición ${e.edicion}`, decimales: 0 }))],
    filas: gasesPot.map((gas) => [gas, ...ediciones.map((e) => e.potenciales[gas] ?? null)]),
    orden: null,
  });

  // Comparación de un mismo año entre las dos últimas ediciones, solo si son comparables.
  let comparables = false;
  if (anterior && mismosPotenciales(anterior, ultima)) {
    const comunes = aniosComunes(anterior, ultima);
    if (comunes.length) {
      comparables = true;
      const tAnt = totales(anterior);
      const iAnt = (ano) => anterior.anios.indexOf(ano), iUltAno = (ano) => ultima.anios.indexOf(ano);
      const difsSin = comunes.map((ano) => redondea(tUltima.sin[iUltAno(ano)] - tAnt.sin[iAnt(ano)], 1));
      graficos.push({
        titulo: `Revisión de un mismo año entre las ediciones ${anterior.edicion} y ${ultima.edicion}`,
        nota: `Diferencia en miles de toneladas de CO₂ equivalente de las emisiones brutas de cada año entre la última edición y la anterior. Positiva significa que la edición nueva publica más emisiones para ese mismo año. Ambas ediciones usan los mismos potenciales de calentamiento.`,
        periodos: comunes.map(String), unidad: "miles de t", decimales: 0, desdeCero: true,
        series: [{ nombre: `Diferencia (${ultima.edicion} − ${anterior.edicion})`, valores: difsSin }],
      });
      tablas.push({
        titulo: `Cambio de un mismo año entre las ediciones ${anterior.edicion} y ${ultima.edicion}`,
        nota: `Miles de toneladas de CO₂ equivalente. La diferencia es la edición ${ultima.edicion} menos la ${anterior.edicion}; el porcentaje se calcula sobre la cifra de la edición anterior. Solo se muestran los años presentes en las dos ediciones y los potenciales de calentamiento son iguales.`,
        columnas: [
          { id: "ano", nombre: "Año", texto: true },
          { id: "antes", nombre: `Brutas (${anterior.edicion})`, decimales: 1 },
          { id: "ahora", nombre: `Brutas (${ultima.edicion})`, decimales: 1 },
          { id: "dif", nombre: "Diferencia", decimales: 1 },
          { id: "difpct", nombre: "Diferencia", unidad: "%", decimales: 2, signo: true },
          { id: "luluDif", nombre: "Diferencia en bosques y suelos", decimales: 1 },
        ],
        filas: [...comunes].reverse().map((ano) => {
          const ia = iAnt(ano), iu = iUltAno(ano), antes = tAnt.sin[ia], ahora = tUltima.sin[iu], dif = redondea(ahora - antes, 1);
          return [
            String(ano), antes, ahora, dif,
            antes ? redondea((dif / antes) * 100, 2) : null,
            redondea(tUltima.lulu[iu] - tAnt.lulu[ia], 1),
          ];
        }),
        orden: "ano",
      });
    }
  }

  // Ediciones incorporadas.
  tablas.push({
    titulo: "Ediciones incorporadas",
    nota: "Cada edición anual reestima toda la serie histórica; se conservan las ediciones comparables. La fecha es la de publicación que consta en la hoja «Intro» del libro oficial.",
    columnas: [
      { id: "edicion", nombre: "Edición", texto: true },
      { id: "publicacion", nombre: "Publicación", fecha: true },
      { id: "serie", nombre: "Serie", texto: true },
      { id: "filas", nombre: "Filas", decimales: 0 },
    ],
    filas: [...ediciones].reverse().map((e) => [String(e.edicion), e.publicacion, `${e.anios[0]}-${e.anios.at(-1)}`, e.control.filas]),
    orden: null,
  });

  // Avance anual aparte, marcado como avance.
  if (avance) {
    const ref = ultimoAnio, anioNuevo = avance.anio;
    tablas.push({
      titulo: `Avance anual de ${anioNuevo}`,
      nota: `En miles de toneladas de CO₂ equivalente. El avance anual es provisional y se publica antes de la edición del inventario. Solo mostramos los totales, porque su desglose por sectores usa una agrupación distinta a la de la tabla del inventario. Los valores de ${ref} coinciden con los de la edición ${ultima.edicion}.`,
      columnas: [
        { id: "ano", nombre: "Año", texto: true },
        { id: "tipo", nombre: "Origen", texto: true },
        { id: "sinLulu", nombre: "Brutas", decimales: 0 },
        { id: "lulu", nombre: "Bosques y suelos", decimales: 0 },
        { id: "conLulu", nombre: "Netas", decimales: 0 },
      ],
      filas: [
        [String(ref), `Edición ${ultima.edicion}`, tUltima.sin[iUlt], tUltima.lulu[iUlt], tUltima.con[iUlt]],
        [String(anioNuevo), "Avance", avance.brutas[String(anioNuevo)], avance.lulu[String(anioNuevo)], avance.netas[String(anioNuevo)]],
      ],
      orden: null,
    });
  }

  return {
    hasta: String(ultimoAnio),
    actualizado: ultima.publicacion,
    ...(avance ? { avance } : {}),
    ediciones,
    cifras,
    graficos,
    tablas,
    ...(hayCambioPotenciales ? { potencialesCambian: true } : {}),
    ...(comparables ? { comparacion: { anterior: anterior.edicion, ultima: ultima.edicion } } : {}),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [rutaExtracto, rutaAvance] = process.argv.slice(2);
  if (!rutaExtracto) throw new Error("Uso: node scripts/caja-emisiones.mjs <extracto.json> [avance.json]");
  const extracto = JSON.parse(await readFile(rutaExtracto, "utf8"));
  const avances = rutaAvance ? [JSON.parse(await readFile(rutaAvance, "utf8"))] : [];
  const pagina = { slug: SLUG_EMISIONES, fuentes: [FUENTE_EMISIONES, FUENTE_EMISIONES_AVANCE], ...emisionesGei([extracto], { avances }) };
  await writeFile(new URL(`../public/data/caja/${SLUG_EMISIONES}.json`, import.meta.url), `${JSON.stringify(pagina)}\n`);
  console.log(`${pagina.ediciones.length} edición(es), hasta ${pagina.hasta}, ${pagina.tablas.length} tablas`);
}
