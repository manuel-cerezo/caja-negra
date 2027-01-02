// Reducción en memoria y lectura de los avances mensuales de superficies y producciones agrícolas (MAPA, OD-120).
// El cuaderno oficial (.xlsm) contiene nombres personales en las propiedades del fichero (docProps):
// aquí se descomprimen únicamente las hojas de cálculo (xl/*) en memoria y se guarda un extracto JSON
// determinista solo con los datos agregados nacionales y por comunidad autónoma.
import { strFromU8, unzipSync } from "fflate";

export const MAPA_BASE = "https://www.mapa.gob.es";
export const MAPA_AVANCES_PAGINA = `${MAPA_BASE}/es/estadistica/temas/estadisticas-agrarias/agricultura/avances-superficies-producciones-agricolas/`;
export const MAPA_AVISO_LEGAL = `${MAPA_BASE}/es/atencion-al-ciudadano/aviso-legal`;
export const FUENTE_MAPA_COSECHAS = "mapa-cosechas";
export const CITA_MAPA = "Origen de los datos: Ministerio de Agricultura, Pesca y Alimentación.";

export const MESES_MAPA = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export const CCAA_ORDEN = [
  "Andalucía", "Aragón", "Asturias", "Baleares", "Canarias", "Cantabria",
  "Castilla-La Mancha", "Castilla y León", "Cataluña", "Comunitat Valenciana",
  "Extremadura", "Galicia", "La Rioja", "Madrid", "Navarra", "País Vasco",
  "Región de Murcia",
];

const CCAA_ALIAS = new Map([
  ["galicia", "Galicia"],
  ["p. de asturias", "Asturias"],
  ["principado de asturias", "Asturias"],
  ["asturias", "Asturias"],
  ["cantabria", "Cantabria"],
  ["pais vasco", "País Vasco"],
  ["navarra", "Navarra"],
  ["la rioja", "La Rioja"],
  ["aragon", "Aragón"],
  ["cataluna", "Cataluña"],
  ["baleares", "Baleares"],
  ["illes balears", "Baleares"],
  ["castilla y leon", "Castilla y León"],
  ["madrid", "Madrid"],
  ["castilla-mancha", "Castilla-La Mancha"],
  ["castilla-la mancha", "Castilla-La Mancha"],
  ["c. valenciana", "Comunitat Valenciana"],
  ["comunidad valenciana", "Comunitat Valenciana"],
  ["comunitat valenciana", "Comunitat Valenciana"],
  ["r. de murcia", "Región de Murcia"],
  ["region de murcia", "Región de Murcia"],
  ["murcia", "Región de Murcia"],
  ["extremadura", "Extremadura"],
  ["andalucia", "Andalucía"],
  ["canarias", "Canarias"],
]);

const dos = (n) => String(n).padStart(2, "0");
const comprueba = (ok, que) => { if (!ok) throw new Error(`MAPA cosechas: ${que}`); };
const llano = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const sinXml = (t) =>
  t.replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const colNum = (l) => [...l].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const letras = (ref) => ref.match(/^[A-Z]+/)[0];
const redondea = (v, d = 4) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);

/** Quita marcas de nota al pie («(8)», «(11)», «(*)») al final del nombre de un cultivo y normaliza espacios. */
export function limpiarNombreCultivo(texto) {
  return String(texto ?? "")
    .replace(/(?:\s*\((?:\d+|\*)\))+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Clave estable para casar el mismo cultivo entre hojas y ediciones, pese a mayúsculas o notas. */
export function claveCultivo(texto) {
  return llano(limpiarNombreCultivo(texto))
    .replace(/\s*\(\s*/g, " (")
    .replace(/\s*\)\s*/g, ")")
    .replace(/\s*\.\s*-\s*/g, ".- ")
    .replace(/\s+-\s+/g, "-")
    .replace(/\bdrdm\b/g, "drvm")
    .replace(/\s+/g, " ")
    .trim();
}

/** «SEPTIEMBRE 2026» o «2026 SEPTIEMBRE» → «2026-09». */
export function edicionDeTexto(texto) {
  const limpio = llano(texto);
  const m1 = new RegExp(`\\b(${MESES_MAPA.join("|")})\\s+(20\\d\\d)\\b`).exec(limpio);
  if (m1) return `${m1[2]}-${dos(MESES_MAPA.indexOf(m1[1]) + 1)}`;
  const m2 = new RegExp(`\\b(20\\d\\d)\\s+(${MESES_MAPA.join("|")})\\b`).exec(limpio);
  if (m2) return `${m2[1]}-${dos(MESES_MAPA.indexOf(m2[2]) + 1)}`;
  return null;
}

function normalizarCcaa(etiqueta) {
  const sinCod = String(etiqueta ?? "").replace(/^\s*\d{1,2}\s+/, "").trim();
  return CCAA_ALIAS.get(llano(sinCod)) ?? null;
}

/** Valida que el enlace al cuaderno pertenezca al dominio oficial del MAPA bajo /dam/. */
function urlCuadernoValida(href) {
  const url = new URL(href.replaceAll("&amp;", "&"), MAPA_AVANCES_PAGINA);
  comprueba(url.origin === MAPA_BASE, "enlace fuera del dominio oficial del MAPA");
  comprueba(/^\/(?:(?:es|va)\/)?dam\/.+\.xls[xm]$/i.test(url.pathname), "enlace del cuaderno fuera del formato esperado");
  return url.href;
}

/** Lista todas las ediciones .xlsm/.xlsx publicadas en el índice oficial, ordenadas por edición ascendente. */
export function listarAvancesMapa(html) {
  const mesRe = new RegExp(`(${MESES_MAPA.join("|")})[_\\s-]*(20\\d\\d)`, "i");
  const porEdicion = new Map();
  for (const [, href, textoHtml] of String(html ?? "").matchAll(/<a\b[^>]*href="([^"]+\.xls[xm])"[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (!/\.xls[xm]$/i.test(href)) continue;
    let url;
    try { url = urlCuadernoValida(href); } catch { continue; }
    const m = mesRe.exec(decodeURIComponent(href));
    if (!m) continue;
    const mesIdx = MESES_MAPA.indexOf(m[1].toLowerCase()) + 1;
    const edicion = `${m[2]}-${dos(mesIdx)}`;
    const texto = sinXml(textoHtml).replace(/\s+/g, " ").trim();
    porEdicion.set(edicion, { edicion, url, texto });
  }
  const lista = [...porEdicion.values()].sort((a, b) => a.edicion.localeCompare(b.edicion));
  comprueba(lista.length > 0, "no se encuentra ningún cuaderno .xlsm/.xlsx en el índice del MAPA");
  return lista;
}

/** Localiza la última edición .xlsm/.xlsx enlazada en la página índice del MAPA. */
export function localizarUltimoAvanceMapa(html) {
  return listarAvancesMapa(html).at(-1);
}

/** Para `fuente.prepara` en el grabador: lee el índice y devuelve `{ edicion, url }`. */
export async function prepararAvanceMapa(leePagina) {
  const html = await leePagina(MAPA_AVANCES_PAGINA);
  const ultimo = localizarUltimoAvanceMapa(html);
  return { edicion: ultimo.edicion, url: ultimo.url };
}

/**
 * Lee solo los XML de hojas del cuaderno (.xlsm/.xlsx) en memoria.
 * Excluye explícitamente docProps/* y cualquier propiedad de autoría o revisión.
 */
function leerHojasXlsx(bytes) {
  const buf = new Uint8Array(bytes);
  comprueba(buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b, "el cuaderno no es un fichero .xlsm/.xlsx válido");
  const zip = unzipSync(buf, {
    filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name),
  });
  const lee = (n) => (zip[n] ? strFromU8(zip[n]) : "");
  comprueba(Boolean(zip["xl/workbook.xml"] && zip["xl/_rels/workbook.xml.rels"]), "el cuaderno no tiene estructura de Excel");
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
    const target = rutas[h.match(/ r:id="([^"]+)"/)[1]];
    if (!target) continue;
    const xml = lee(`xl/${target}`);
    if (!xml) continue;
    hojas[nombre] = [...xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(([, fila]) =>
      [...fila.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap(([, ref, atributos, dentro = ""]) => {
        if (/ t="inlineStr"/.test(atributos)) {
          const t = [...dentro.matchAll(/<t(?: [^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => sinXml(m[1])).join("").trim();
          return t ? [[ref, t]] : [];
        }
        const v = dentro.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v === undefined) return [];
        return [[ref, / t="s"/.test(atributos) ? textos[+v] : / t="str"/.test(atributos) ? sinXml(v) : Number.isFinite(+v) ? +v : v]];
      }),
    );
  }
  return hojas;
}

const ES_VINO_HL = (clave) => /^(?:total vino|total en mosto equivalente|total producto vitivinicolas)/.test(clave);
const ES_SOLO_PRODUCCION = (clave) =>
  ES_VINO_HL(clave) || clave.startsWith("aceite de oliva") || clave.includes(" destino ");

const GRUPO_ALIAS = new Map([
  ["industriales", "CULTIVOS INDUSTRIALES"],
  ["leguminosas", "LEGUMINOSAS GRANO"],
]);

function normalizarGrupo(texto) {
  const limpio = limpiarNombreCultivo(texto).toUpperCase();
  return GRUPO_ALIAS.get(llano(limpio)) ?? limpio;
}
function estadoCodigo(texto) {
  const l = llano(texto);
  if (l.startsWith("definit")) return "D";
  if (l.startsWith("provis")) return "P";
  if (l.startsWith("avanc")) return "A";
  return null;
}

function parseResumenNacional(rows) {
  comprueba(Array.isArray(rows) && rows.length > 10, "falta la hoja «resumen nacional»");
  const grid = new Map();
  let maxRow = 0;
  for (const row of rows) {
    for (const [ref, val] of row) {
      const m = /^([A-Z]+)(\d+)$/.exec(ref);
      if (!m) continue;
      const r = +m[2], c = colNum(m[1]);
      if (r > maxRow) maxRow = r;
      if (!grid.has(r)) grid.set(r, new Map());
      grid.get(r).set(c, val);
    }
  }
  const get = (r, c) => grid.get(r)?.get(c);

  // Nota al pie (7) o (9): «La superficie se expresa en miles de áreas».
  const notasMilesAreas = new Set();
  for (const [, map] of grid) {
    for (const [, v] of map) {
      if (typeof v !== "string") continue;
      const m = /^\((\d+)\)\s+La superficie se expresa en miles de [áa]reas/i.exec(v.trim());
      if (m) notasMilesAreas.add(m[1]);
    }
  }

  // Cada cuadro del resumen empieza por la celda «CULTIVOS» seguida en la fila siguiente de tres años (20XX).
  // Buscar por «CULTIVOS» + fila de años evita depender del título superior, que el MAPA a veces omite o varía.
  const panels = [];
  for (const [r, map] of grid) {
    for (const [c, v] of map) {
      if (typeof v !== "string" || llano(v) !== "cultivos") continue;
      let yearRow = null;
      for (let rr = r + 1; rr <= r + 3; rr++) {
        const ys = [4, 5, 6].map((off) => String(get(rr, c + off) ?? "").replace(/\*$/, "").trim());
        if (ys.every((y) => /^20\d\d$/.test(y))) { yearRow = rr; break; }
      }
      if (yearRow !== null) panels.push({ r, c, yearRow });
    }
  }
  panels.sort((a, b) => a.c - b.c || a.r - b.r);
  comprueba(panels.length > 0, "no se encuentran cuadros en «resumen nacional»");

  // La edición principal es la del cuadro izquierdo (el primero); el MAPA deja a veces sin actualizar el rótulo en cuadros laterales.
  let edicion = null;
  for (const { r, c } of panels) {
    for (let rr = Math.max(1, r - 4); rr < r; rr++) {
      for (let off = 8; off <= 13; off++) {
        const ed = edicionDeTexto(get(rr, c + off));
        if (ed) { edicion = ed; break; }
      }
      if (edicion) break;
    }
    if (edicion) break;
  }

  const filas = [];

  for (let i = 0; i < panels.length; i++) {
    const { r, c, yearRow } = panels[i];
    const nextInCol = panels.find((p, j) => j > i && p.c === c);
    const endRow = nextInCol ? nextInCol.r - 4 : maxRow;

    const statusRow = yearRow - 1;
    const anos = [4, 5, 6].map((off) => Number(String(get(yearRow, c + off)).replace(/\*$/, "").trim()));
    const asteriscos = [4, 5, 6].map((off) => String(get(yearRow, c + off) ?? "").trim().endsWith("*"));
    const estSup = [4, 5, 6].map((off) => estadoCodigo(get(statusRow, c + off)));
    const estProd = [10, 11, 12].map((off) => estadoCodigo(get(statusRow, c + off)));

    let grupo = "";
    for (let rr = yearRow + 1; rr <= endRow; rr++) {
      const raw = typeof get(rr, c) === "string" ? get(rr, c).replace(/\s+/g, " ").trim() : "";
      if (!raw) continue;
      if (/^\(\*\)|^\(\d+\)|^Nota:|^20\d\d\*:|^comparativas/i.test(raw)) break;
      if (/^RESUMEN DE LOS AVANCES|^CULTIVOS$/i.test(raw)) continue;
      const tieneNum = [4, 5, 6, 10, 11, 12].some((off) => typeof get(rr, c + off) === "number");
      if (!tieneNum && raw === raw.toUpperCase() && !get(rr, c + 2) && !get(rr, c + 3) && !get(rr, c + 9)) {
        grupo = normalizarGrupo(raw);
        continue;
      }
      if (!tieneNum && !get(rr, c + 3) && !get(rr, c + 9)) continue;

      const nombre = limpiarNombreCultivo(raw);
      const clave = claveCultivo(nombre);
      if (!clave) continue;

      const notasFila = [...raw.matchAll(/\((\d+)\)/g)].map((m) => m[1]);
      const enMilesAreas = notasFila.some((n) => notasMilesAreas.has(n));
      const uSup = ES_SOLO_PRODUCCION(clave) ? null : enMilesAreas ? "miles de áreas" : "miles de ha";
      const uProd = ES_VINO_HL(clave) ? "miles de hl" : "miles de t";

      const numO = (off) => {
        const v = get(rr, c + off);
        if (v === undefined || v === null || v === "") return null;
        if (typeof v === "number") {
          comprueba(Number.isFinite(v) && v >= 0, `valor negativo o inválido en «${nombre}»`);
          return redondea(v, 4);
        }
        return null;
      };

      const sup = [4, 5, 6].map(numO);
      const prod = [10, 11, 12].map(numO);
      const mesSup = typeof get(rr, c + 3) === "number" ? Math.round(get(rr, c + 3)) : null;
      const mesProd = typeof get(rr, c + 9) === "number" ? Math.round(get(rr, c + 9)) : null;
      const tipoSup = typeof get(rr, c + 2) === "string" && get(rr, c + 2).trim() ? get(rr, c + 2).trim().toLowerCase() : null;

      filas.push({
        clave,
        nombre,
        grupo: grupo || "OTROS",
        campana: anos[2],
        anos,
        estSup,
        estProd,
        asteriscos,
        tipoSup,
        mesSup,
        mesProd,
        uSup,
        uProd,
        sup: ES_SOLO_PRODUCCION(clave) ? [null, null, null] : sup,
        prod,
      });
    }
  }

  comprueba(Boolean(edicion), "no se reconoce el mes y año de edición en «resumen nacional»");
  comprueba(filas.length >= 20, `faltan cultivos en «resumen nacional» (${filas.length})`);

  // Orden determinista por (campana, clave) sin duplicados idénticos.
  const mapa = new Map();
  for (const f of filas) {
    const k = `${f.campana}|${f.clave}`;
    const prev = mapa.get(k);
    if (!prev) {
      mapa.set(k, f);
    } else {
      // Si un cultivo apareciera repetido en el mismo panel/campaña, prevalece la fila con más cifras.
      const cuenta = (x) => [...x.sup, ...x.prod].filter((v) => v != null).length;
      if (cuenta(f) > cuenta(prev)) mapa.set(k, f);
    }
  }
  const resumen = [...mapa.values()].sort((a, b) => a.campana - b.campana || a.clave.localeCompare(b.clave, "es"));
  return { edicion, resumen };
}

function parseHojasTerritoriales(hojas, edicionResumen) {
  const ignorar = new Set(["portada", "índice", "indice", "resumen nacional", "hoja_del_programa"]);
  const territorios = [];
  let celdasComprobadas = 0;
  let celdasCuadran = 0;
  const ajustesMapa = [];

  for (const [nombreHoja, rows] of Object.entries(hojas)) {
    const nl = llano(nombreHoja);
    if (ignorar.has(nl) || /^\d+$/.test(nl) || nl.endsWith("-srt")) continue;
    const m = rows.map((f) => Object.fromEntries(f.map(([ref, v]) => [letras(ref), v])));
    const tituloRaw = typeof m[1]?.A === "string" ? m[1].A.replace(/\s+/g, " ").trim() : "";
    if (!tituloRaw) continue;
    const nombre = limpiarNombreCultivo(tituloRaw);
    const clave = claveCultivo(nombre);

    const edHoja = edicionDeTexto(m[1]?.J ?? m[1]?.K ?? "");
    if (edHoja) comprueba(edHoja === edicionResumen, `la hoja «${nombreHoja}» es de ${edHoja} y el resumen de ${edicionResumen}`);

    const idxAnos = m.findIndex((r, idx) =>
      idx >= 2 && idx <= 10 && [r.C, r.D, r.E].every((y) => /^20\d\d\*?$/.test(String(y ?? "").trim())),
    );
    comprueba(idxAnos >= 0, `faltan años en la hoja «${nombreHoja}»`);
    const filaAnos = m[idxAnos];
    const anos = [filaAnos.C, filaAnos.D, filaAnos.E].map((y) => Number(String(y).replace(/\*$/, "").trim()));
    const esp = m.find((r) => typeof r.A === "string" && /^ESPA[ÑN]A$/i.test(r.A.trim()));
    comprueba(Boolean(esp), `falta la fila ESPAÑA en la hoja «${nombreHoja}»`);

    const numO = (val) => {
      if (val === undefined || val === null || val === "") return null;
      if (typeof val === "number") {
        comprueba(Number.isFinite(val) && val >= 0, `valor negativo o inválido en «${nombreHoja}»`);
        return redondea(val, 4);
      }
      return null;
    };

    const ccaa = {};
    for (const r of m.slice(idxAnos + 1)) {
      const a = typeof r.A === "string" ? r.A.replace(/\s+/g, " ").trim() : "";
      if (!a || /^ESPA[ÑN]A$/i.test(a) || /^\(\*\)/.test(a)) continue;
      const nomCcaa = normalizarCcaa(a);
      if (!nomCcaa) continue;
      comprueba(!(nomCcaa in ccaa), `comunidad repetida (${nomCcaa}) en la hoja «${nombreHoja}»`);
      ccaa[nomCcaa] = {
        s: [numO(r.C), numO(r.D), numO(r.E)],
        p: [numO(r.H), numO(r.I), numO(r.J)],
      };
    }
    comprueba(Object.keys(ccaa).length === 17, `faltan comunidades en la hoja «${nombreHoja}» (${Object.keys(ccaa).length})`);

    let espS = [numO(esp.C), numO(esp.D), numO(esp.E)];
    const espP = [numO(esp.H), numO(esp.I), numO(esp.J)];

    // En productos transformados o de destino (aceite, vino, mosto, DRCF/DRVM/DAAD/DACE) no existe superficie:
    // la hoja pone 0 en superficie pero el resumen la deja en blanco; se guarda como null para no confundir con 0 ha.
    const soloProd = ES_SOLO_PRODUCCION(clave) && espS.every((v) => v === null || v === 0);
    if (soloProd) {
      espS = [null, null, null];
      for (const nom of CCAA_ORDEN) ccaa[nom].s = [null, null, null];
    }

    // Comprobación de que la suma de las 17 comunidades cuadra con la fila ESPAÑA del cuaderno.
    // En algún avance mensual el MAPA ajusta o estima el total nacional cuando alguna comunidad aún no remite cifra;
    // se registra cualquier diferencia >0,1 % en `ajustesMapa` y se falla si el desajuste supera el 15 % o afecta a >5 % de las celdas.
    for (const [metrica, espArr] of [["s", espS], ["p", espP]]) {
      for (let k = 0; k < 3; k++) {
        if (espArr[k] == null) continue;
        const vals = CCAA_ORDEN.map((nom) => ccaa[nom][metrica][k]).filter((v) => v != null);
        if (!vals.length && espArr[k] === 0) continue;
        celdasComprobadas++;
        const sumaCcaa = vals.reduce((a, b) => a + b, 0);
        const dif = Math.abs(sumaCcaa - espArr[k]);
        const tolExacta = Math.max(0.1, Math.abs(espArr[k]) * 0.001);
        const tolMax = Math.max(2, Math.abs(espArr[k]) * 0.15);
        comprueba(
          dif <= tolMax,
          `la suma de comunidades discrepa gravemente de ESPAÑA en «${nombre}» (${metrica}, ${anos[k]}): suma ${redondea(sumaCcaa, 3)} frente a ${espArr[k]}`,
        );
        if (dif <= tolExacta) {
          celdasCuadran++;
        } else {
          ajustesMapa.push({
            cultivo: clave,
            metrica,
            ano: anos[k],
            espana: espArr[k],
            sumaCcaa: redondea(sumaCcaa, 3),
          });
        }
      }
    }

    const ccaaOrdenadas = Object.fromEntries(CCAA_ORDEN.map((nom) => [nom, ccaa[nom]]));
    territorios.push({
      clave,
      nombre,
      campana: anos[2],
      anos,
      uSup: soloProd ? null : "ha",
      uProd: ES_VINO_HL(clave) ? "miles de hl" : "miles de t",
      espS,
      espP,
      ccaa: ccaaOrdenadas,
    });
  }

  if (celdasComprobadas >= 20) {
    comprueba(
      ajustesMapa.length / celdasComprobadas <= 0.05,
      `demasiadas discrepancias entre comunidades y ESPAÑA (${ajustesMapa.length} de ${celdasComprobadas})`,
    );
  }
  territorios.sort((a, b) => a.campana - b.campana || a.clave.localeCompare(b.clave, "es"));
  ajustesMapa.sort((a, b) => a.ano - b.ano || a.cultivo.localeCompare(b.cultivo, "es") || a.metrica.localeCompare(b.metrica));
  return {
    territorios,
    comprobacion: { celdasComprobadas, celdasCuadran, ajustesMapa },
  };
}

/** Extrae y valida a partir de las hojas ya leídas en memoria. */
export function extraerDesdeHojas(hojas, { edicionEsperada } = {}) {
  const { edicion, resumen } = parseResumenNacional(hojas["resumen nacional"]);
  if (edicionEsperada) comprueba(edicion === edicionEsperada, `el cuaderno es de ${edicion} y se esperaba ${edicionEsperada}`);
  const { territorios, comprobacion } = parseHojasTerritoriales(hojas, edicion);
  return validarAvanceMapa({
    version: 1,
    edicion,
    resumen,
    territorios,
    comprobacion,
  });
}

/**
 * Extrae y valida los datos agregados de un cuaderno oficial (.xlsm/.xlsx) en memoria.
 * No lee propiedades del fichero (docProps) ni incluye fecha de descarga ni direcciones.
 */
export function extraerAvanceMapa(bytes, { edicionEsperada } = {}) {
  return extraerDesdeHojas(leerHojasXlsx(bytes), { edicionEsperada });
}

/** Comprueba la integridad de un extracto ya reducido antes de guardarlo o leerlo. */
export function validarAvanceMapa(dato) {
  comprueba(dato && typeof dato === "object" && dato.version === 1, "extracto sin versión válida");
  comprueba(typeof dato.edicion === "string" && /^20\d\d-(?:0[1-9]|1[0-2])$/.test(dato.edicion), "edición inválida");
  comprueba(Array.isArray(dato.resumen) && dato.resumen.length >= 20, "faltan filas en el resumen nacional");
  const clavesResumen = new Set();
  for (const r of dato.resumen) {
    comprueba(typeof r.clave === "string" && r.clave.length > 0 && Number.isInteger(r.campana), "fila de resumen inválida");
    const k = `${r.campana}|${r.clave}`;
    comprueba(!clavesResumen.has(k), `cultivo repetido en el resumen (${k})`);
    clavesResumen.add(k);
    comprueba(Array.isArray(r.anos) && r.anos.length === 3 && Array.isArray(r.sup) && r.sup.length === 3 && Array.isArray(r.prod) && r.prod.length === 3, "columnas incompletas en el resumen");
    for (const v of [...r.sup, ...r.prod]) {
      comprueba(v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0), "cifra inválida en el resumen");
    }
  }
  comprueba(Array.isArray(dato.territorios), "faltan datos territoriales");
  for (const t of dato.territorios) {
    comprueba(typeof t.clave === "string" && t.clave.length > 0 && Number.isInteger(t.campana), "hoja territorial inválida");
    comprueba(t.ccaa && CCAA_ORDEN.every((c) => t.ccaa[c] && Array.isArray(t.ccaa[c].s) && Array.isArray(t.ccaa[c].p)), "faltan comunidades en una hoja territorial");
  }
  return dato;
}

/** Función `reducir` para el grabador: convierte el .xlsm en memoria en un JSON determinista. */
export function reducirAvanceMapa(bytes, { contexto } = {}) {
  return JSON.stringify(extraerAvanceMapa(bytes, { edicionEsperada: contexto?.edicion }));
}

/** Lee y valida el extracto JSON guardado por el grabador. */
export function leerAvanceMapaGrabado(bytes) {
  let dato;
  try { dato = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("MAPA cosechas: extracto JSON incompleto"); }
  return validarAvanceMapa(dato);
}
