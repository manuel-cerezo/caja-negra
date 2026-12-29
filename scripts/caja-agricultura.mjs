// Precios semanales de alimentos frescos (MAPA, OD-108): origen y Mercasa desde 2004.
import { strFromU8, unzipSync } from "fflate";
import { cambio, exige, redondea } from "./caja-comun.mjs";

const dos = (n) => String(n).padStart(2, "0");
const letras = (ref) => ref.match(/^[A-Z]+/)[0];
const sinXml = (t) =>
  t.replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** Lee las hojas anuales (AAAA) del libro Excel del MAPA: { año: [[["C14", valor], …]] }. */
function leerLibroMapa(bytes) {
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
  const hojas = {};
  for (const [h] of lee("xl/workbook.xml").matchAll(/<sheet [^>]*>/g)) {
    const nombre = sinXml(h.match(/ name="([^"]+)"/)[1]);
    if (!/^\d{4}$/.test(nombre)) continue;
    const xml = lee(`xl/${rutas[h.match(/ r:id="([^"]+)"/)[1]]}`);
    hojas[nombre] = [...xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(([, fila]) =>
      [...fila.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap(([, ref, atributos, dentro = ""]) => {
        const v = dentro.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v === undefined) return [];
        return [[ref, / t="s"/.test(atributos) ? textos[+v] : / t="str"/.test(atributos) ? sinXml(v) : Number.isFinite(+v) ? +v : v]];
      }),
    );
  }
  return hojas;
}

const mediana = (valores) => {
  const orden = [...valores].sort((a, b) => a - b);
  if (!orden.length) return null;
  const mitad = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[mitad] : (orden[mitad - 1] + orden[mitad]) / 2;
};

/** Nombres uniformes entre años (espacios, marcas de nota y pequeñas variantes). */
const limpiaProducto = (texto) =>
  texto.replace(/\s*\(\d+\)\s*|\s*\*+\s*/g, "").replace(/\s+/g, " ").trim();

const canonico = (nombre) =>
  nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const etiquetaConUnidad = (nombre, unidad) =>
  unidad.toLowerCase() === "kg" ? nombre : `${nombre} (${unidad.toLowerCase()})`;

/**
 * Extrae las series semanales origen y Mercasa del Excel oficial del MAPA (`cuadro-de-precios-semanales.xlsx`).
 */
export function preciosAlimentos(bytes) {
  const hojas = leerLibroMapa(bytes);
  const anos = Object.keys(hojas).sort();
  exige(anos.length >= 2, "faltan hojas anuales en el fichero del MAPA");

  // origen / mercasa: clave canónica → { nombre, unidad, semanas: Map(AAAA-WNN → valor) }
  const datos = { origen: new Map(), mercasa: new Map() };
  const semanasConOrigen = new Map(); // AAAA-WNN → Set(clave)

  for (const ano of anos) {
    let bloque = "", cols = {};
    for (const fila of hojas[ano]) {
      const de = Object.fromEntries(fila.map(([ref, v]) => [letras(ref), v]));
      const c = typeof de.C === "string" ? de.C.replace(/\s+/g, " ").trim() : "";
      const u = c.toUpperCase();
      if (u.includes("PRECIOS") && u.includes("ORIGEN")) { bloque = "origen"; continue; }
      if (u.includes("PRECIOS") && u.includes("MERCASA")) { bloque = "mercasa"; continue; }
      if (u.includes("PRECIOS") && u.includes("DESTINO")) { bloque = ""; continue; }
      if (u === "PRODUCTOS") {
        cols = {};
        for (const [ref, v] of fila) {
          const s = typeof v === "string" ? /^S\s*(\d+)$/i.exec(v.trim()) : null;
          if (s && +s[1] >= 1 && +s[1] <= 53) cols[letras(ref)] = `${ano}-W${dos(+s[1])}`;
        }
        continue;
      }
      const unidad = typeof de.D === "string" ? de.D.trim() : "";
      if (!bloque || !c || !/^(kg|docena|unidad|l|litro)$/i.test(unidad)) continue;
      const nombre = limpiaProducto(c), clave = canonico(nombre);
      if (!datos[bloque].has(clave)) datos[bloque].set(clave, { nombre, unidad, semanas: new Map() });
      const entrada = datos[bloque].get(clave);
      entrada.nombre = nombre;
      entrada.unidad = unidad;
      for (const [col, semana] of Object.entries(cols)) {
        const valor = de[col];
        if (typeof valor !== "number" || !Number.isFinite(valor) || valor <= 0) continue;
        entrada.semanas.set(semana, redondea(valor, 2));
        if (bloque === "origen") {
          if (!semanasConOrigen.has(semana)) semanasConOrigen.set(semana, new Set());
          semanasConOrigen.get(semana).add(clave);
        }
      }
    }
  }

  const semanasValidas = [...semanasConOrigen.entries()]
    .filter(([, s]) => s.size >= 15)
    .map(([w]) => w)
    .sort();
  const hasta = semanasValidas.at(-1);
  exige(semanasValidas.length >= 52 && hasta, "faltan semanas en el fichero del MAPA");
  const haceUnAno = `${Number(hasta.slice(0, 4)) - 1}${hasta.slice(4)}`;

  const claves = [...new Set([...datos.origen.keys(), ...datos.mercasa.keys()])];
  const filas = [];
  const variaciones = [];
  const brechas = [];

  for (const clave of claves) {
    const o = datos.origen.get(clave), m = datos.mercasa.get(clave);
    const vo = o?.semanas.get(hasta) ?? null;
    const vm = m?.semanas.get(hasta) ?? null;
    if (vo == null && vm == null) continue;
    const vAntes = o?.semanas.get(haceUnAno) ?? null;
    const varAno = cambio(vo, vAntes);
    if (varAno != null) variaciones.push(varAno);
    if (vo != null && vm != null && vo > 0) brechas.push(redondea((vm / vo - 1) * 100, 0));
    const nombre = o?.nombre ?? m.nombre, unidad = o?.unidad ?? m.unidad;
    filas.push([etiquetaConUnidad(nombre, unidad), vo, vm, varAno]);
  }
  exige(filas.length >= 15 && variaciones.length >= 10, "faltan productos en la última semana del MAPA");
  filas.sort((a, b) => (b[3] ?? -Infinity) - (a[3] ?? -Infinity));

  const suben = variaciones.filter((v) => v > 0).length;
  const serie = (bloque, pista) => {
    const encontrada = [...datos[bloque].entries()].find(([k]) => k.startsWith(pista))?.[1];
    exige(encontrada, `falta «${pista}» en ${bloque} del MAPA`);
    return semanasValidas.map((w) => encontrada.semanas.get(w) ?? null);
  };

  return {
    hasta,
    cifras: [
      { valor: redondea(mediana(variaciones), 1), decimales: 1, unidad: "%", texto: "variación mediana en origen frente a hace un año", signo: true },
      { valor: suben, decimales: 0, unidad: "", texto: `de los ${variaciones.length} productos con dato suben en origen respecto al año pasado` },
      { valor: redondea(mediana(brechas), 0), decimales: 0, unidad: "%", texto: "más caro en Mercasa que en origen (mediana de los productos con ambos precios)", signo: true },
    ],
    graficos: [
      {
        titulo: "Carnes en origen, semana a semana",
        nota: "Precio medio percibido por el productor en toda España, en euros por kilo. Son euros de cada año.",
        periodos: semanasValidas, unidad: "€/kg", decimales: 2, desdeCero: true,
        series: [
          { nombre: "Ternera de 1.ª A", valores: serie("origen", "ternera") },
          { nombre: "Pollo fresco", valores: serie("origen", "pollo") },
          { nombre: "Cerdo 1.ª", valores: serie("origen", "cerdo") },
        ],
      },
      {
        titulo: "Origen frente a Mercasa: tomate y patata",
        nota: "Precio en origen comparado con el precio mayorista en la red de Mercas (Mercasa), en euros por kilo.",
        periodos: semanasValidas, unidad: "€/kg", decimales: 2, desdeCero: true,
        series: [
          { nombre: "Tomate (origen)", valores: serie("origen", "tomate") },
          { nombre: "Tomate (Mercasa)", valores: serie("mercasa", "tomate") },
          { nombre: "Patata (origen)", valores: serie("origen", "patata") },
          { nombre: "Patata (Mercasa)", valores: serie("mercasa", "patata") },
        ],
      },
    ],
    tablas: [{
      titulo: "Alimento a alimento",
      nota: "Precios de la última semana publicada, en euros por kilo salvo donde se indica otra unidad. Las carnes y los huevos no se comercializan en Mercasa.",
      columnas: [
        { id: "producto", nombre: "Alimento" },
        { id: "origen", nombre: "En origen", unidad: "€", decimales: 2 },
        { id: "mercasa", nombre: "En Mercasa", unidad: "€", decimales: 2 },
        { id: "ano", nombre: "En un año (origen)", unidad: "%", decimales: 1, signo: true },
      ],
      filas,
      orden: "ano",
    }],
  };
}
