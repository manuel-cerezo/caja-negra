// Las tres páginas del Registro Civil (Ministerio de Justicia, OD-108): nacimientos, matrimonios y nacionalidades.
import { COMUNIDADES, comunidad, conCabecera, exige, numero, redondea } from "./caja-comun.mjs";

const dos = (n) => String(n).padStart(2, "0");
const CONSULARES = "Registros consulares";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const lugarDe = (texto) => {
  const s = String(texto ?? "").trim();
  if (/consular/i.test(s)) return CONSULARES;
  return comunidad(s);
};

/** «27/12/2026» → «2026-12-27». */
const fechaIso = (texto) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(texto ?? "").trim());
  return m ? `${m[3]}-${dos(m[2])}-${dos(m[1])}` : null;
};

/** Último día de «AAAA-MM». */
const finDeMes = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);
const nombreMes = (ym) => `${MESES[+ym.slice(5, 7) - 1]} de ${ym.slice(0, 4)}`;

/** Lee uno o varios CSV anuales del Registro Civil y devuelve filas válidas + última fecha + meses completos. */
function leerRegistro(textos, columnas) {
  const filas = [];
  let hasta = "";
  for (const texto of textos) {
    for (const f of conCabecera(texto, ";", ["Fecha", "CCAA", ...columnas])) {
      const fecha = fechaIso(f.Fecha);
      const lugar = lugarDe(f.CCAA);
      const n = numero(f[columnas.at(-1)]);
      if (!fecha || !lugar || n == null || n < 0) continue;
      if (fecha > hasta) hasta = fecha;
      filas.push({ fecha, mes: fecha.slice(0, 7), ano: fecha.slice(0, 4), lugar, n, raw: f });
    }
  }
  exige(filas.length > 0 && hasta, "el fichero del Registro Civil no trae inscripciones");
  const ultimoMes = hasta.slice(0, 7);
  const completo = hasta === finDeMes(ultimoMes);
  const meses = [...new Set(filas.map((f) => f.mes))]
    .filter((m) => completo || m < ultimoMes)
    .sort();
  exige(meses.length >= 1, "no hay ningún mes completo en el Registro Civil");
  return { filas, hasta, ano: hasta.slice(0, 4), meses };
}

/* ---------- Nacimientos ---------- */

export function nacimientos(...textos) {
  const { filas, hasta, ano, meses } = leerRegistro(textos, ["País nacimiento", "Sexo", "Inscripciones"]);
  const porMes = new Map(meses.map((m) => [m, 0]));
  const delAno = new Map(); // lugar → { total, ninos, espana }
  const paises = new Map();
  let totalAno = 0, espanaAno = 0, ninosAno = 0;

  for (const f of filas) {
    if (porMes.has(f.mes)) porMes.set(f.mes, porMes.get(f.mes) + f.n);
    if (f.ano !== ano) continue;
    const pais = f.raw["País nacimiento"].trim();
    const sexo = f.raw.Sexo.trim();
    const esEspana = /^españa$/i.test(pais);
    const esNino = /^hombre$/i.test(sexo);
    totalAno += f.n;
    if (esEspana) espanaAno += f.n;
    if (esNino) ninosAno += f.n;
    if (!delAno.has(f.lugar)) delAno.set(f.lugar, { total: 0, ninos: 0, espana: 0 });
    const d = delAno.get(f.lugar);
    d.total += f.n;
    if (esNino) d.ninos += f.n;
    if (esEspana) d.espana += f.n;
    if (pais && !esEspana) paises.set(pais, (paises.get(pais) ?? 0) + f.n);
  }
  exige(totalAno > 0 && delAno.size >= 17, "faltan comunidades en nacimientos");

  const ultMes = meses.at(-1);
  const lugares = [...COMUNIDADES, CONSULARES].filter((l) => delAno.has(l)).map((l) => {
    const d = delAno.get(l);
    return [l, d.total, redondea((100 * d.ninos) / d.total), redondea((100 * d.espana) / d.total)];
  }).sort((a, b) => b[1] - a[1]);

  const topPaises = [...paises.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);

  return {
    hasta,
    cifras: [
      { valor: porMes.get(ultMes), decimales: 0, unidad: "", texto: `nacimientos inscritos en ${nombreMes(ultMes)}` },
      { valor: totalAno, decimales: 0, unidad: "", texto: `inscritos en lo que va de ${ano}` },
      { valor: redondea((100 * espanaAno) / totalAno), decimales: 1, unidad: "%", texto: "nacieron en España; el resto, en el extranjero" },
    ],
    graficos: [{
      titulo: "Mes a mes",
      nota: "Inscripciones de nacimiento en los Registros Civiles en cada mes completo (sin incluir el mes en curso).",
      periodos: meses, unidad: "", decimales: 0, desdeCero: true,
      series: [{ nombre: "Nacimientos", valores: meses.map((m) => porMes.get(m)) }],
    }],
    tablas: [
      {
        titulo: "Comunidad a comunidad",
        nota: `Inscripciones en lo que va de ${ano}, incluyendo los registros consulares en el extranjero.`,
        columnas: [
          { id: "lugar", nombre: "Comunidad" },
          { id: "n", nombre: "Inscripciones", decimales: 0 },
          { id: "ninos", nombre: "Niños", unidad: "%", decimales: 1 },
          { id: "espana", nombre: "Nacidos en España", unidad: "%", decimales: 1 },
        ],
        filas: lugares,
        pie: ["Total", totalAno, redondea((100 * ninosAno) / totalAno), redondea((100 * espanaAno) / totalAno)],
        orden: "n",
      },
      ...(topPaises.length ? [{
        titulo: "Nacidos fuera de España, por país",
        nota: `Los veinte países de nacimiento más frecuentes fuera de España en lo que va de ${ano}.`,
        columnas: [
          { id: "pais", nombre: "País" },
          { id: "n", nombre: "Inscripciones", decimales: 0 },
        ],
        filas: topPaises,
        orden: "n",
      }] : []),
    ],
  };
}

/* ---------- Matrimonios ---------- */

export function matrimonios(...textos) {
  const { filas, hasta, ano, meses } = leerRegistro(textos, ["Tipo de matrimonio", "Nacionalidad conyugal", "Tipo pareja", "Matrimonios"]);
  const porMes = new Map(meses.map((m) => [m, { civil: 0, religioso: 0 }]));
  const delAno = new Map();
  let totalAno = 0, civilAno = 0, mismoSexoAno = 0, extranjeroAno = 0;

  for (const f of filas) {
    const esCivil = /^civil$/i.test(f.raw["Tipo de matrimonio"].trim());
    const esReligioso = /^religioso$/i.test(f.raw["Tipo de matrimonio"].trim());
    if (porMes.has(f.mes)) {
      const pm = porMes.get(f.mes);
      if (esCivil) pm.civil += f.n;
      else if (esReligioso) pm.religioso += f.n;
    }
    if (f.ano !== ano) continue;
    const mismoSexo = /mismo sexo/i.test(f.raw["Tipo pareja"].trim());
    const conExtranjero = !/^nacionales$/i.test(f.raw["Nacionalidad conyugal"].trim());
    totalAno += f.n;
    if (esCivil) civilAno += f.n;
    if (mismoSexo) mismoSexoAno += f.n;
    if (conExtranjero) extranjeroAno += f.n;
    if (!delAno.has(f.lugar)) delAno.set(f.lugar, { total: 0, civil: 0, mismoSexo: 0, conExtranjero: 0 });
    const d = delAno.get(f.lugar);
    d.total += f.n;
    if (esCivil) d.civil += f.n;
    if (mismoSexo) d.mismoSexo += f.n;
    if (conExtranjero) d.conExtranjero += f.n;
  }
  exige(totalAno > 0 && delAno.size >= 17, "faltan comunidades en matrimonios");

  const ultMes = meses.at(-1), ult = porMes.get(ultMes);
  const lugares = [...COMUNIDADES, CONSULARES].filter((l) => delAno.has(l)).map((l) => {
    const d = delAno.get(l);
    return [l, d.total, redondea((100 * d.civil) / d.total), redondea((100 * d.mismoSexo) / d.total), redondea((100 * d.conExtranjero) / d.total)];
  }).sort((a, b) => b[1] - a[1]);

  return {
    hasta,
    cifras: [
      { valor: ult.civil + ult.religioso, decimales: 0, unidad: "", texto: `matrimonios inscritos en ${nombreMes(ultMes)}` },
      { valor: totalAno, decimales: 0, unidad: "", texto: `inscritos en lo que va de ${ano}` },
      { valor: redondea((100 * civilAno) / totalAno), decimales: 1, unidad: "%", texto: "fueron civiles; el resto, religiosos" },
    ],
    graficos: [{
      titulo: "Mes a mes",
      nota: "Matrimonios inscritos cada mes completo en los Registros Civiles, civiles y religiosos.",
      periodos: meses, unidad: "", decimales: 0, desdeCero: true,
      series: [
        { nombre: "Civiles", valores: meses.map((m) => porMes.get(m).civil) },
        { nombre: "Religiosos", valores: meses.map((m) => porMes.get(m).religioso) },
      ],
    }],
    tablas: [{
      titulo: "Comunidad a comunidad",
      nota: `Inscripciones en lo que va de ${ano}. «Con cónyuge extranjero» suma las parejas internacionales y aquellas en las que ambos cónyuges son extranjeros.`,
      columnas: [
        { id: "lugar", nombre: "Comunidad" },
        { id: "n", nombre: "Matrimonios", decimales: 0 },
        { id: "civil", nombre: "Civiles", unidad: "%", decimales: 1 },
        { id: "mismo", nombre: "Mismo sexo", unidad: "%", decimales: 1 },
        { id: "extranjero", nombre: "Con cónyuge extranjero", unidad: "%", decimales: 1 },
      ],
      filas: lugares,
      pie: ["Total", totalAno, redondea((100 * civilAno) / totalAno), redondea((100 * mismoSexoAno) / totalAno), redondea((100 * extranjeroAno) / totalAno)],
      orden: "n",
    }],
  };
}

/* ---------- Adquisiciones de nacionalidad ---------- */

export function nacionalidades(...textos) {
  const { filas, hasta, ano, meses } = leerRegistro(textos, ["Sexo", "Adquisición de nacionalidad"]);
  const porMes = new Map(meses.map((m) => [m, { espana: 0, consulados: 0 }]));
  const delAno = new Map();
  let totalAno = 0, consuladosAno = 0, mujeresAno = 0;

  for (const f of filas) {
    const esConsulado = f.lugar === CONSULARES;
    if (porMes.has(f.mes)) {
      const pm = porMes.get(f.mes);
      if (esConsulado) pm.consulados += f.n;
      else pm.espana += f.n;
    }
    if (f.ano !== ano) continue;
    const esMujer = /^mujer$/i.test(f.raw.Sexo.trim());
    totalAno += f.n;
    if (esConsulado) consuladosAno += f.n;
    if (esMujer) mujeresAno += f.n;
    if (!delAno.has(f.lugar)) delAno.set(f.lugar, { total: 0, mujeres: 0 });
    const d = delAno.get(f.lugar);
    d.total += f.n;
    if (esMujer) d.mujeres += f.n;
  }
  exige(totalAno > 0 && delAno.size >= 17, "faltan comunidades en nacionalidades");

  const ultMes = meses.at(-1), ult = porMes.get(ultMes);
  const lugares = [...COMUNIDADES, CONSULARES].filter((l) => delAno.has(l)).map((l) => {
    const d = delAno.get(l);
    return [l, d.total, redondea((100 * d.total) / totalAno), redondea((100 * d.mujeres) / d.total)];
  }).sort((a, b) => b[1] - a[1]);

  return {
    hasta,
    cifras: [
      { valor: ult.espana + ult.consulados, decimales: 0, unidad: "", texto: `adquisiciones de nacionalidad en ${nombreMes(ultMes)}` },
      { valor: totalAno, decimales: 0, unidad: "", texto: `inscritas en lo que va de ${ano}` },
      { valor: redondea((100 * consuladosAno) / totalAno), decimales: 1, unidad: "%", texto: "se inscribieron en registros consulares fuera de España" },
    ],
    graficos: [{
      titulo: "Mes a mes",
      nota: "Adquisiciones de nacionalidad española inscritas cada mes completo, en España y en consulados.",
      periodos: meses, unidad: "", decimales: 0, desdeCero: true,
      series: [
        { nombre: "En España", valores: meses.map((m) => porMes.get(m).espana) },
        { nombre: "En consulados", valores: meses.map((m) => porMes.get(m).consulados) },
      ],
    }],
    tablas: [{
      titulo: "Comunidad a comunidad",
      nota: `Inscripciones en lo que va de ${ano}, incluyendo los registros consulares en el extranjero.`,
      columnas: [
        { id: "lugar", nombre: "Comunidad" },
        { id: "n", nombre: "Inscripciones", decimales: 0 },
        { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
        { id: "mujeres", nombre: "Mujeres", unidad: "%", decimales: 1 },
      ],
      filas: lugares,
      pie: ["Total", totalAno, 100, redondea((100 * mujeresAno) / totalAno)],
      orden: "n",
    }],
  };
}
