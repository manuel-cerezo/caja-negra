// Resúmenes mensuales de Aduanas: valores por país y posición estadística en céntimos de euro.
import { strFromU8, unzipSync } from "fflate";

const CABECERA = "AA MM PA POSICION PESO IMP(KG) VALOR IMP (CEU) UNIDADES IMP PESO EXP(KG) VALOR EXP (CEU) UNIDADES EXP";
const LINEA = /^(\d{2}) (0[1-9]|1[0-2]) ([A-Z]{2}) (\d{8}|WWWWWWWW|YYYYYYYY) \d{12} (\d{15}) \d{12} \d{12} (\d{15}) \d{12}$/;

/** Mantiene el código de ocho caracteres y el país, sin redondear para comparar. */
export function leerComercio(bytes, fin, periodoEsperado) {
  const archivos = Object.entries(unzipSync(bytes, { filter: (f) => /^be\d{2}[a-z]{2}\d{2}$/i.test(f.name) && f.originalSize <= 20_000_000 }));
  if (archivos.length !== 1 || !archivos[0][0].endsWith(String(fin))) throw new Error(`ZIP de Aduanas inesperado (tramo ${fin})`);
  const [cabecera, ...lineas] = strFromU8(archivos[0][1]).trimEnd().split(/\r?\n/);
  if (cabecera.trim() !== CABECERA || !lineas.length) throw new Error("Resumen mensual de Aduanas vacío o con otra cabecera");
  const filas = new Map(), inicio = fin === 39 ? 1 : fin === 79 ? 40 : 80;
  let periodo = periodoEsperado;
  for (const linea of lineas) {
    const m = LINEA.exec(linea.trimEnd());
    if (!m) throw new Error("Fila inesperada en el resumen mensual de Aduanas");
    const [, ano, mes, pais, producto, imp, exp] = m;
    const fecha = `20${ano}-${mes}`;
    periodo ??= fecha;
    if (fecha !== periodo) throw new Error(`Periodo de Aduanas inesperado: ${fecha}, se esperaba ${periodo}`);
    const capitulo = Number(producto.slice(0, 2));
    if (!(capitulo >= inicio && capitulo <= fin) && !(fin === 99 && Number.isNaN(capitulo))) {
      throw new Error(`Producto ${producto} fuera del tramo ${fin}`);
    }
    // Las posiciones alfabéticas no son capítulos NC. YY coincide con la estimación
    // por no presentación del cuadro oficial de octubre de 2026.
    if (Number.isNaN(capitulo)) continue;
    const clave = `${pais} · ${producto}`;
    if (filas.has(clave)) throw new Error(`Fila repetida en Aduanas: ${clave}`);
    const importaciones = Number(imp), exportaciones = Number(exp);
    filas.set(clave, [[exportaciones, importaciones], periodo]);
  }
  if (!filas.size) throw new Error("Resumen mensual de Aduanas sin posiciones NC");
  return { periodo, filas, columnas: ["exportaciones (céntimos de €)", "importaciones (céntimos de €)"] };
}
