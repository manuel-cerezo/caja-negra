// Lleva a la web lo que cambió cada noche en las fuentes que graba la caja negra (OD-102): lee lo que ya
// ha apuntado su comparador y escribe public/data/cambios.json y public/data/cambios/<noche>.json. No
// descarga ni compara nada: solo funciona en el servidor de los datos.
// Uso: npm run cambios
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CAMBIOS, ultimoDeCada } from "./caja-grabado.mjs";
import { enlaces, indice, noche } from "./cambios.mjs";

const RAIZ = new URL("../", import.meta.url), json = (ruta) => JSON.parse(readFileSync(new URL(ruta, RAIZ), "utf8"));
if (!existsSync(CAMBIOS)) throw new Error(`No están los cambios de la caja negra en ${CAMBIOS}.`);
const { fuentes } = json("src/data/fuentes.json"), anteriores = json("src/data/cambiosAnteriores.json");
const ultimos = ultimoDeCada();
const noches = readdirSync(CAMBIOS).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().map((f) => noche(JSON.parse(readFileSync(join(CAMBIOS, f), "utf8")), fuentes, ultimos));
if (!noches.length) throw new Error(`No hay ninguna noche en ${CAMBIOS}.`);

const nuevo = { ...indice(noches.map((n) => n.indice), anteriores), enlaces: enlaces(ultimos) }, publicado = new URL("public/data/cambios.json", RAIZ);
if (existsSync(publicado)) {
  const antes = JSON.parse(readFileSync(publicado, "utf8"));
  if (nuevo.noches[0].noche < antes.noches[0].noche || nuevo.cuantas < antes.cuantas) throw new Error(`No se publican los cambios: hay ${nuevo.cuantas} noches y estaban publicadas ${antes.cuantas}.`);
}
function escribe(ruta, contenido) {
  const url = new URL(ruta, RAIZ), texto = `${JSON.stringify(contenido)}\n`;
  if (existsSync(url) && readFileSync(url, "utf8") === texto) return;
  writeFileSync(url, texto);
  console.log(`Escrito ${ruta}.`);
}
mkdirSync(new URL("public/data/cambios/", RAIZ), { recursive: true });
// Las correcciones de antes de la caja negra, con la misma forma: una página por cada una.
for (const n of new Set(anteriores.map((a) => a.noche))) {
  const suyas = anteriores.filter((a) => a.noche === n).map(({ id, n, cambios, notas }) => [id, { n, cambios, notas }]);
  escribe(`public/data/cambios/${n}.json`, { noche: n, anterior: true, fuentes: Object.fromEntries(suyas) });
}
for (const { detalle } of noches) if (Object.keys(detalle.fuentes).length) escribe(`public/data/cambios/${detalle.noche}.json`, detalle);
escribe("public/data/cambios.json", nuevo);
const [ultima] = nuevo.noches;
console.log(`Noche del ${ultima.noche}: ${ultima.movidas.length} de ${ultima.total} fuentes traen algo; ${ultima.movidas.filter((m) => m.n).length} con cifras ya publicadas que cambian.`);
