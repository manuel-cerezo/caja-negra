// RSS de las cifras que cambian (OD-102), escrito al construir por src/prerender.tsx en /cambios.xml.
import type { Cambios } from "./api/caja";
import { antesAhora, cambioPath, CAMBIOS_PATH, cuenta, deQue, fuente, mayuscula } from "./caja";

export const CAMBIOS_FEED_PATH = "/cambios.xml";
export const CAMBIOS_FEED_TITLE = "Cifras oficiales que han cambiado, en Caja negra";
const CUANTAS = 50;

const xml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function cambiosFeed(cambios: Cambios, { siteUrl }: { siteUrl: string }): string {
  const items = cambios.correcciones.slice(0, CUANTAS).map((c) => {
    const url = `${siteUrl}${cambioPath(c)}`;
    const mas = c.n > 1 ? ` Esa noche cambiaron ${cuenta(c.n, "cifra", "cifras")} de esta fuente.` : "";
    return `    <item>
      <title>${xml(`${mayuscula(deQue(c.principal, c.id))}: ${antesAhora(c.principal).replace(/^A/, "a")}`)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(`${c.noche}T07:00:00Z`).toUTCString()}</pubDate>
      <description>${xml(`${antesAhora(c.principal)}. Fuente: ${fuente(c.id)?.quien}.${mas}`)}</description>
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${CAMBIOS_FEED_TITLE}</title>
    <link>${siteUrl}${CAMBIOS_PATH}</link>
    <atom:link href="${siteUrl}${CAMBIOS_FEED_PATH}" rel="self" type="application/rss+xml" />
    <description>Cifras públicas que ya estaban publicadas y después cambiaron. Lo miramos cada noche.</description>
    <language>es</language>
    <lastBuildDate>${new Date(`${cambios.noches[0].noche}T07:00:00Z`).toUTCString()}</lastBuildDate>
${items.join("\n")}
  </channel>
</rss>
`;
}
