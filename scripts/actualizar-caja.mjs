// Rehace public/data/caja/*.json con lo último que ha grabado la caja negra (OD-102): los datos de las
// páginas que no tienen otro fichero, unas cifras sueltas para la lista y public/data/terremotos.json,
// la copia de los terremotos de esa noche. No descarga nada: solo
// funciona donde está lo grabado, en el servidor de los datos.
// Uso: npm run caja
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DATOS, leerGrabado, periodosDe, todosDe, ultimoDeCada } from "./caja-grabado.mjs";
import { PAGINAS, cifrasSueltas, problemaPagina, utf8 } from "./caja.mjs";
import { conPasado } from "./pasado.mjs";
import { readPdf } from "./pdf.mjs";
import { EARTHQUAKE_WINDOWS, findSnapshotProblem, parseIgnSource, serializeEarthquakeSnapshot } from "./terremotos.mjs";

const SALIDA = new URL("../public/data/caja/", import.meta.url);
if (!existsSync(DATOS)) throw new Error(`No está lo grabado por la caja negra en ${DATOS}.`);
const ultimos = ultimoDeCada();
/** Los periodos grabados de una fuente, en orden: { ano, bytes() }. Los que no llevan año en el nombre son los de 2026. */
const cada = (id) => { const l = periodosDe(id, ultimos); if (!l.length) throw new Error(`«${id}» no está grabada`); return l.map((x) => ({ periodo: x.fuente.match(/\d{4}-\d{2}$/)?.[0], ano: Number(/-(20\d\d)\b/.exec(x.fuente)?.[1] ?? 2026), noche: x.noche ?? null, modificado: x.modificado ?? null, direccion: x.direccion ?? null, bytes: () => leerGrabado(x) })); };
/** Lo último de una fuente: el periodo más nuevo que ya ha salido. */
const lee = (id) => cada(id).at(-1).bytes();
const modificado = (id) => cada(id).at(-1).modificado;
// Los años de antes de grabar, que se trajeron una vez (npm run pasado).
const PASADO = JSON.parse(readFileSync(new URL("./datos/pasado.json", import.meta.url), "utf8"));
mkdirSync(SALIDA, { recursive: true });

function escribe(nombre, contenido, resumen) {
  const fichero = new URL(`${nombre}.json`, SALIDA), texto = `${JSON.stringify(contenido)}\n`;
  if (existsSync(fichero) && readFileSync(fichero, "utf8") === texto) return;
  writeFileSync(fichero, texto);
  console.log(`${nombre}: ${resumen}`);
}

// Una página que no se deja leer no estropea las demás: se queda la que había y se avisa.
for (const { slug, fuentes, haz } of PAGINAS) {
  try {
    const todos = (id) => todosDe(id).map((l) => leerGrabado(l));
    /** Como «todos», pero cada versión con su fecha. */
    const grabados = (id) => todosDe(id).map((l) => ({ noche: l.noche, modificado: l.modificado ?? null, bytes: leerGrabado(l) }));
    const fichero = new URL(`${slug}.json`, SALIDA);
    const publicada = existsSync(fichero) ? JSON.parse(readFileSync(fichero, "utf8")) : null;
    const hecha = await haz({ lee, cada, todos, grabados, modificado, publicada, pdf: async (id) => readPdf(lee(id)), antes: PASADO[slug] });
    // En las de Sanidad el pasado son cifras sueltas y ya lo pone la propia página.
    const nueva = { slug, fuentes, ...(Object.values(PASADO[slug] ?? {})[0]?.series ? conPasado(hecha, PASADO[slug]) : hecha) };
    const problema = problemaPagina(nueva, publicada);
    if (problema) throw new Error(problema);
    escribe(slug, nueva, `hasta ${nueva.hasta}, ${nueva.cifras.map((c) => c.valor).join(" · ")}`);
  } catch (error) {
    console.log(`::warning::Caja negra, ${slug}: ${error.message}. Se conserva lo publicado.`);
  }
}

try {
  const json = (id) => JSON.parse(utf8(lee(id)));
  const cifras = cifrasSueltas({ pib: json("eurostat-pib"), paro: json("eurostat-paro"), inflacion: json("eurostat-inflacion"), organismos: utf8(lee("catalogo-organismos")), estado: utf8(lee("catalogo-estado")), terremotos: utf8(lee("ign-terremotos")) });
  escribe("cifras", cifras, `${cifras.catalogo.conjuntos} conjuntos en el catálogo`);
} catch (error) {
  console.log(`::warning::Caja negra, cifras de la lista: ${error.message}. Se conservan las publicadas.`);
}

// La copia de los terremotos que llevan el HTML y quien no puede preguntar al IGN: la de esta noche.
try {
  const { hora, modificado } = ultimos.get("ign-terremotos") ?? {};
  const terremotos = parseIgnSource(utf8(lee("ign-terremotos")), { lastModified: modificado ?? null, now: Date.parse(hora) });
  const problema = EARTHQUAKE_WINDOWS.some((dias) => !terremotos.windows[dias]) ? "falta alguna ventana de días" : findSnapshotProblem(terremotos);
  if (problema) throw new Error(problema);
  const fichero = new URL("../terremotos.json", SALIDA), texto = serializeEarthquakeSnapshot(terremotos);
  if (!existsSync(fichero) || (JSON.parse(readFileSync(fichero, "utf8")).updated <= terremotos.updated && readFileSync(fichero, "utf8") !== texto)) {
    writeFileSync(fichero, texto);
    console.log(`terremotos: ${terremotos.windows[3].earthquakes.length} en 3 días, a ${terremotos.updated}`);
  }
} catch (error) {
  console.log(`::warning::Caja negra, terremotos: ${error.message}. Se conservan los publicados.`);
}
