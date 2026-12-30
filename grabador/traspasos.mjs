// Lector puro del PDF «Traspasos aprobados para las Comunidades Autónomas y las Ciudades de Ceuta
// y Melilla (1978 a …)» del Ministerio de Política Territorial y Memoria Democrática
// (https://mptmd.gob.es/portal/politica-territorial/autonomica/traspasos/est_traspasos).
//
// El PDF está girado 90 grados: en las coordenadas de pdf.js (`readPdf`), las filas (comunidades,
// ciudades y totales) avanzan en `x0` y las columnas (años y `TOTAL`) avanzan en `y0` decreciente.
// Las celdas vacías no traen texto en el PDF, así que cada cifra se coloca por su posición (x0, y0)
// y se comprueban todas las sumas (cada fila, cada año, total de CC.AA., total de ciudades y total).

const llano = (t) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const CCAA = [
  ["andalucia", "Andalucía"],
  ["aragon", "Aragón"],
  ["asturias", "Asturias"],
  ["baleares", "Baleares"],
  ["canarias", "Canarias"],
  ["cantabria", "Cantabria"],
  ["castilla-la mancha", "Castilla-La Mancha"],
  ["castilla y leon", "Castilla y León"],
  ["cataluna", "Cataluña"],
  ["valenciana", "Comunitat Valenciana"],
  ["extremadura", "Extremadura"],
  ["galicia", "Galicia"],
  ["rioja", "La Rioja"],
  ["madrid", "Madrid"],
  ["murcia", "Murcia"],
  ["navarra", "Navarra"],
  ["pais vasco", "País Vasco"],
];

const CIUDADES = [
  ["ceuta", "Ceuta"],
  ["melilla", "Melilla"],
];

const exige = (ok, msg) => {
  if (!ok) throw new Error(msg);
};

/** «2.049» o «-2» → entero; null si no encaja. */
export function numeroTraspasos(texto) {
  const m = /^(-?(?:\d{1,3}(?:\.\d{3})*|\d+))$/.exec(String(texto ?? "").trim());
  return m ? Number(m[1].replaceAll(".", "")) : null;
}

/** Extrae la fecha de «Última actualización: DD/MM/AAAA» → «AAAA-MM-DD». */
export function fechaActualizacionTraspasos(texts) {
  const todos = (texts ?? []).map((t) => String(t.str ?? "").trim()).filter(Boolean);
  const unido = todos.join(" ");
  const m = /[uú]ltima\s+actualizaci[oó]n\s*:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(unido);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const ano = Number(m[3]);
  if (ano < 1978 || ano > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const fecha = new Date(Date.UTC(ano, mes - 1, dia));
  if (fecha.getUTCFullYear() !== ano || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) return null;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Identifica una fila de la tabla por su rótulo normalizado. */
function clasificarFila(rotulo) {
  const s = llano(rotulo).replace(/[*]/g, "").trim();
  const sinEspacios = s.replace(/\s+/g, "");
  if (sinEspacios === "totalcc.aa." || sinEspacios === "totalccaa") return { clave: "total_ccaa", tipo: "total_ccaa", nombre: "Total CC.AA." };
  if (sinEspacios === "totalciudades") return { clave: "total_ciudades", tipo: "total_ciudades", nombre: "Total ciudades" };
  if (sinEspacios === "total") return { clave: "total_general", tipo: "total_general", nombre: "Total" };
  for (const [pista, nombre] of CIUDADES) {
    if (s.includes(pista)) return { clave: nombre, tipo: "ciudad", nombre };
  }
  for (const [pista, nombre] of CCAA) {
    if (s.includes(pista)) return { clave: nombre, tipo: "ccaa", nombre };
  }
  return null;
}

/**
 * Lee el PDF oficial de traspasos aprobados por comunidad y año (1978..último año).
 * Valida todas las filas, columnas y sumas (por fila, por año, CC.AA., ciudades y total).
 */
export function leerTraspasos(pages) {
  exige(Array.isArray(pages) && pages.length >= 1, "el PDF de traspasos está vacío");
  const texts = pages[0]?.texts ?? [];
  exige(texts.length >= 100, "el PDF de traspasos viene incompleto");

  const actualizacion = fechaActualizacionTraspasos(texts);
  exige(actualizacion, "no se encuentra la fecha de última actualización en el PDF de traspasos");

  // Cabecera de años: piezas de 4 dígitos (1978..20xx) alineadas en el mismo eje x0.
  const candidatosAno = texts
    .filter((t) => /^(?:19[7-9]\d|20\d\d)$/.test(t.str.trim()))
    .map((t) => ({ ano: Number(t.str.trim()), x0: t.x0, y0: t.y0 }));
  exige(candidatosAno.length >= 40, "no se reconoce la cabecera de años en el PDF de traspasos");

  // Busca el grupo de x0 con más años (la fila de cabecera de la tabla).
  const gruposX = [];
  for (const c of candidatosAno) {
    const g = gruposX.find((x) => Math.abs(x.x0 - c.x0) <= 4);
    if (g) g.items.push(c);
    else gruposX.push({ x0: c.x0, items: [c] });
  }
  gruposX.sort((a, b) => b.items.length - a.items.length);
  const cabeceraAnos = gruposX[0].items.sort((a, b) => a.ano - b.ano);
  const cabX = gruposX[0].x0;

  exige(cabeceraAnos.length >= 40 && cabeceraAnos[0].ano === 1978, "la serie de años de traspasos no empieza en 1978 o viene cortada");
  for (let i = 1; i < cabeceraAnos.length; i++) {
    exige(cabeceraAnos[i].ano === cabeceraAnos[i - 1].ano + 1, `falta o se repite un año en la cabecera de traspasos (${cabeceraAnos[i].ano})`);
    exige(cabeceraAnos[i].y0 < cabeceraAnos[i - 1].y0, "las columnas de años de traspasos no están ordenadas");
  }

  const anos = cabeceraAnos.map((c) => c.ano);
  const primerAnoY = cabeceraAnos[0].y0;
  const ultimoAnoY = cabeceraAnos.at(-1).y0;

  // Columna TOTAL, en la misma cabecera y más allá del último año.
  const colTotal = texts.find(
    (t) => /^TOTAL$/i.test(t.str.trim()) && Math.abs(t.x0 - cabX) <= 6 && t.y0 < ultimoAnoY - 6,
  );
  exige(colTotal, "no se encuentra la columna TOTAL en el PDF de traspasos");

  // Etiquetas de filas: a la izquierda de los años (y0 > primerAnoY + 20) y por debajo de la cabecera.
  const umbralEtiquetasY = primerAnoY + 20;
  const etiquetas = texts
    .filter((t) => t.y0 > umbralEtiquetasY && t.x0 > cabX + 8 && !t.str.trim().startsWith("*"))
    .sort((a, b) => a.x0 - b.x0 || b.y0 - a.y0);

  const filasCrudas = [];
  for (const e of etiquetas) {
    const ult = filasCrudas.at(-1);
    if (ult && Math.abs(ult.x0 - e.x0) <= 4) {
      ult.partes.push(e.str.trim());
    } else {
      filasCrudas.push({ x0: e.x0, partes: [e.str.trim()] });
    }
  }

  const filas = [];
  const vistas = new Set();
  for (const fc of filasCrudas) {
    const rotulo = fc.partes.join(" ");
    const info = clasificarFila(rotulo);
    exige(info, `fila inesperada en el PDF de traspasos: «${rotulo}»`);
    exige(!vistas.has(info.clave), `fila duplicada en el PDF de traspasos: «${info.nombre}»`);
    vistas.add(info.clave);
    filas.push({ ...info, x0: fc.x0, valores: new Map(), total: null });
  }

  const filasCcaa = filas.filter((f) => f.tipo === "ccaa");
  const filasCiudades = filas.filter((f) => f.tipo === "ciudad");
  const totalCcaa = filas.find((f) => f.tipo === "total_ccaa");
  const totalCiudades = filas.find((f) => f.tipo === "total_ciudades");
  const totalGeneral = filas.find((f) => f.tipo === "total_general");

  exige(filasCcaa.length === 17, `faltan comunidades autónomas en el PDF de traspasos (${filasCcaa.length} de 17)`);
  exige(filasCiudades.length === 2, `faltan Ceuta o Melilla en el PDF de traspasos (${filasCiudades.length} de 2)`);
  exige(totalCcaa && totalCiudades && totalGeneral, "faltan filas de totales en el PDF de traspasos");

  for (let i = 1; i < filas.length; i++) {
    exige(filas[i].x0 - filas[i - 1].x0 > 6, "las filas de la tabla de traspasos están solapadas");
  }

  const minFilaX = filas[0].x0 - 5;
  const maxFilaX = filas.at(-1).x0 + 5;
  const maxDatoY = primerAnoY + 12;

  // Asigna cada cifra del cuerpo a su fila (x0) y a su columna (año o TOTAL por y0).
  const negativos = [];
  for (const t of texts) {
    if (t.x0 < minFilaX || t.x0 > maxFilaX || t.y0 > maxDatoY) continue;
    const val = numeroTraspasos(t.str);
    exige(val !== null, `celda no numérica en la tabla de traspasos: «${t.str}»`);

    const fila = filas.reduce((a, b) => (Math.abs(b.x0 - t.x0) < Math.abs(a.x0 - t.x0) ? b : a));
    exige(Math.abs(fila.x0 - t.x0) <= 5, `cifra fuera de fila en traspasos: «${t.str}» (x0=${t.x0})`);

    if (Math.abs(t.y0 - colTotal.y0) <= 6) {
      exige(fila.total === null, `total duplicado en la fila «${fila.nombre}»`);
      fila.total = val;
    } else {
      const col = cabeceraAnos.reduce((a, b) => (Math.abs(b.y0 - t.y0) < Math.abs(a.y0 - t.y0) ? b : a));
      exige(Math.abs(col.y0 - t.y0) <= 6, `cifra fuera de columna en traspasos: «${t.str}» (y0=${t.y0})`);
      exige(!fila.valores.has(col.ano), `celda duplicada en «${fila.nombre}» para ${col.ano}`);
      fila.valores.set(col.ano, val);
      if (val < 0 && (fila.tipo === "ccaa" || fila.tipo === "ciudad")) {
        negativos.push({ territorio: fila.nombre, ano: col.ano, valor: val });
      }
    }
  }

  // Comprueba las sumas de cada fila contra su columna TOTAL.
  for (const f of filas) {
    exige(f.total !== null, `falta el total de la fila «${f.nombre}»`);
    const sumaFila = anos.reduce((s, a) => s + (f.valores.get(a) ?? 0), 0);
    exige(sumaFila === f.total, `la fila «${f.nombre}» suma ${sumaFila} y su total dice ${f.total}`);
  }

  // Comprueba las sumas de cada año: CC.AA., ciudades y total general.
  for (const a of anos) {
    const sCcaa = filasCcaa.reduce((s, f) => s + (f.valores.get(a) ?? 0), 0);
    const sCiu = filasCiudades.reduce((s, f) => s + (f.valores.get(a) ?? 0), 0);
    const tCcaa = totalCcaa.valores.get(a) ?? 0;
    const tCiu = totalCiudades.valores.get(a) ?? 0;
    const tGen = totalGeneral.valores.get(a) ?? 0;
    exige(sCcaa === tCcaa, `en ${a}, las CC.AA. suman ${sCcaa} y TOTAL CC.AA. dice ${tCcaa}`);
    exige(sCiu === tCiu, `en ${a}, Ceuta y Melilla suman ${sCiu} y TOTAL CIUDADES dice ${tCiu}`);
    exige(tCcaa + tCiu === tGen, `en ${a}, CC.AA. (${tCcaa}) + ciudades (${tCiu}) no cuadra con TOTAL (${tGen})`);
  }

  // Comprueba los totales acumulados entre sí.
  const sumaTotalCcaa = filasCcaa.reduce((s, f) => s + f.total, 0);
  const sumaTotalCiudades = filasCiudades.reduce((s, f) => s + f.total, 0);
  exige(sumaTotalCcaa === totalCcaa.total, `los totales de CC.AA. suman ${sumaTotalCcaa} y TOTAL CC.AA. dice ${totalCcaa.total}`);
  exige(sumaTotalCiudades === totalCiudades.total, `los totales de ciudades suman ${sumaTotalCiudades} y TOTAL CIUDADES dice ${totalCiudades.total}`);
  exige(
    totalCcaa.total + totalCiudades.total === totalGeneral.total && totalGeneral.total > 0,
    `TOTAL CC.AA. (${totalCcaa.total}) + TOTAL CIUDADES (${totalCiudades.total}) no cuadra con TOTAL (${totalGeneral.total})`,
  );

  const aSerie = (f) => ({
    nombre: f.nombre,
    tipo: f.tipo,
    porAno: anos.map((a) => f.valores.get(a) ?? 0),
    total: f.total,
  });

  const notaEstatuto = texts.find((t) => /^\*\s*El Estatuto/i.test(t.str.trim()))?.str.trim() ?? null;

  return {
    actualizacion,
    anos,
    comunidades: filasCcaa.map(aSerie),
    ciudades: filasCiudades.map(aSerie),
    totales: {
      ccaa: { porAno: anos.map((a) => totalCcaa.valores.get(a) ?? 0), total: totalCcaa.total },
      ciudades: { porAno: anos.map((a) => totalCiudades.valores.get(a) ?? 0), total: totalCiudades.total },
      general: { porAno: anos.map((a) => totalGeneral.valores.get(a) ?? 0), total: totalGeneral.total },
    },
    negativos,
    notaEstatuto,
  };
}
