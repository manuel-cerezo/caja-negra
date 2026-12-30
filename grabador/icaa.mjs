// Lector puro de los PDF de taquilla y espectadores del cine español que publica el ICAA
// (https://www.cultura.gob.es/cultura/areas/cine/datos/taquilla-espectadores.html).
// Recibe las páginas que devuelve `readPdf(bytes)` y extrae año, fuente, totales y películas.

const MESES = {
  enero: "01",
  febrero: "02",
  marzo: "03",
  abril: "04",
  mayo: "05",
  junio: "06",
  julio: "07",
  agosto: "08",
  septiembre: "09",
  setiembre: "09",
  octubre: "10",
  noviembre: "11",
  diciembre: "12",
};

const dos = (n) => String(n).padStart(2, "0");

/** «42.104.518 €» o «-7.753 €» o «6.198.652» → entero; null si no encaja. */
export function numeroIcaa(texto) {
  const m = /^(-?(?:\d{1,3}(?:\.\d{3})*|\d+))(?:\s*€)?$/.exec(String(texto ?? "").trim());
  return m ? Number(m[1].replace(/\./g, "")) : null;
}

/**
 * Extrae la fecha de corte (AAAA-MM-DD) de la dirección del PDF cuando la lleva, p. ej.
 * «.../acumulado-2026-a-20-diciembre-2026.pdf» → «2026-12-20».
 */
export function fechaDeEnlaceIcaa(direccion) {
  const nombre = String(direccion ?? "").split("/").pop() ?? "";
  const m = /(?:^|[-_])a[-_](\d{1,2})[-_]([a-záéíóúñ]+)[-_](20\d\d)(?:[-_.]|$)/i.exec(nombre);
  if (!m) return null;
  const mes = MESES[m[2].toLowerCase()];
  const dia = Number(m[1]);
  if (!mes || !Number.isInteger(dia) || dia < 1 || dia > 31) return null;
  return `${m[3]}-${mes}-${dos(dia)}`;
}

/** Agrupa los textos de una página por renglón (y0 dentro de 3 pt), ordenados de izquierda a derecha. */
function renglonesDePagina(page) {
  const ordenados = [...(page.texts ?? [])].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const lineas = [];
  for (const t of ordenados) {
    const ultima = lineas.at(-1);
    if (ultima && Math.abs(t.y0 - ultima.y) <= 3) ultima.items.push(t);
    else lineas.push({ y: t.y0, items: [t] });
  }
  for (const l of lineas) l.items.sort((a, b) => a.x0 - b.x0);
  return lineas;
}

/**
 * Lee un PDF acumulado anual de cine español del ICAA.
 * Devuelve { ano, fuente, totalRecaudacion, totalEspectadores, peliculas: [{ puesto, titulo, distribuidora, estreno, recaudacion, espectadores }] }.
 */
export function leerAcumuladoIcaa(pages) {
  let ano = null;
  let fuente = null;
  let totalRecaudacion = null;
  let totalEspectadores = null;
  const peliculas = [];

  for (const page of pages ?? []) {
    for (const linea of renglonesDePagina(page)) {
      const textos = linea.items.map((i) => i.str.trim()).filter(Boolean);
      if (!textos.length) continue;
      const unido = textos.join(" ");

      const mFuente = /^Fuente:\s*(.+)$/i.exec(unido);
      if (mFuente) {
        fuente = mFuente[1].trim();
        continue;
      }

      if (!ano) {
        const mAno =
          /(?:RECAUDACI[ÓO]N|ESPECTADORES)\s*(20\d\d)\b/i.exec(unido) ||
          /\(\*\)\s*(?:Cine Espa[ñn]ol Acumulado|Top Cine Espa[ñn]ol)\s*(20\d\d)\b/i.exec(unido) ||
          /^(?:ESTRENO\s+)?(20\d\d)\s+\1$/i.exec(unido);
        if (mAno) ano = Number(mAno[1]);
      }

      // Cabeceras y notas al pie.
      if (
        /^RANK\b/i.test(unido) ||
        /^RECAUDACI[ÓO]N\b/i.test(unido) ||
        /^ESPECTADORES\b/i.test(unido) ||
        /^FECHA\b/i.test(unido) ||
        /^ESTRENO\b/i.test(unido) ||
        /^\(\*\)/.test(unido) ||
        /^\*Este c[áa]lculo/i.test(unido) ||
        /^20\d\d(?:\s+20\d\d)?$/.test(unido)
      ) {
        continue;
      }

      // Fila del total: «TOTAL  109.782.568 €  18.303.198» (hasta 2023) o solo las dos cifras a la derecha (desde 2024).
      if (/^TOTAL$/i.test(textos[0]) || (textos.length === 2 && linea.items[0].x0 > 400 && textos[0].includes("€"))) {
        const cifras = textos.filter((s) => !/^TOTAL$/i.test(s));
        if (cifras.length === 2) {
          const rec = numeroIcaa(cifras[0]);
          const esp = numeroIcaa(cifras[1]);
          if (rec != null && esp != null) {
            totalRecaudacion = rec;
            totalEspectadores = esp;
            continue;
          }
        }
      }

      // Fila de película: puesto, título, distribuidora, fecha de estreno (DD/MM/AAAA), recaudación €, espectadores.
      const puesto = /^\d+$/.test(textos[0]) ? Number(textos[0]) : null;
      const espectadores = numeroIcaa(textos.at(-1));
      const recaudacion = textos.length >= 3 && textos.at(-2).includes("€") ? numeroIcaa(textos.at(-2)) : null;
      if (puesto == null || recaudacion == null || espectadores == null) continue;

      const idxFecha = textos.length - 3;
      const tieneFecha = idxFecha >= 1 && /^\d{2}\/\d{2}\/\d{4}$/.test(textos[idxFecha]);
      const estreno = tieneFecha ? textos[idxFecha] : "";
      const medio = textos.slice(1, tieneFecha ? idxFecha : textos.length - 2);
      const distribuidora = medio.length >= 2 ? medio.at(-1) : "";
      const titulo = (medio.length >= 2 ? medio.slice(0, -1) : medio).join(" ").trim();
      if (!titulo) continue;

      peliculas.push({ puesto, titulo, distribuidora, estreno, recaudacion, espectadores });
    }
  }

  if (!ano || !peliculas.length || totalRecaudacion == null || totalEspectadores == null) {
    throw new Error("no se reconoce el acumulado de taquilla del ICAA");
  }
  return { ano, fuente, totalRecaudacion, totalEspectadores, peliculas };
}
