// Universidades: estudiantes matriculados y egresados (OD-124), a partir de las tablas PC-Axis
// del Sistema Integrado de Información Universitaria (SIIU).
import { exige, latin1, redondea, suma } from "./caja-comun.mjs";

/**
 * Lee una tabla PC-Axis (.px) y devuelve sus dimensiones, valores, notas, fecha de creación,
 * periodos marcados como provisionales (avance) y un lector O(1) por filtro.
 * Un hueco («..», «.» o «-») devuelve siempre null, nunca cero.
 */
export function leerPcAxis(bytes) {
  const texto = typeof bytes === "string" ? bytes : latin1(bytes);
  const corte = texto.search(/^DATA=/m);
  exige(corte > 0, "la tabla PC-Axis del SIIU no tiene sección DATA");
  const claves = {};
  for (const [, k, v, lista] of texto.slice(0, corte).matchAll(/^([A-Z][A-Z0-9-]*)(?:\("([^"]*)"\))?=((?:"[^"]*"|[^;"])*);/gm)) {
    const valores = [...lista.matchAll(/"([^"]*)"/g)].map((x) => x[1]);
    if (v === undefined) claves[k] = valores;
    else (claves[k] ??= {})[v] = valores;
  }
  const dimensiones = [...(claves.STUB ?? []), ...(claves.HEADING ?? [])];
  exige(dimensiones.length > 0, "la tabla PC-Axis no define dimensiones");
  const valores = Object.fromEntries(dimensiones.map((d) => [d, claves.VALUES?.[d] ?? []]));
  const indices = Object.fromEntries(dimensiones.map((d) => [d, new Map(valores[d].map((v, i) => [v, i]))]));
  const ejes = dimensiones.map((d) => valores[d]);
  const datos = texto.slice(corte + 5).split(";")[0].split(/\s+/).filter(Boolean);
  exige(datos.length === ejes.reduce((n, e) => n * e.length, 1), "la tabla PC-Axis del SIIU no trae tantos datos como dice");

  const saltos = Array(ejes.length).fill(1);
  for (let i = ejes.length - 2; i >= 0; i--) saltos[i] = saltos[i + 1] * ejes[i + 1].length;

  const nota = (claves.NOTE ?? []).join("");
  const provisionales = new Set([...nota.matchAll(/~'Periodo,([^~']+)'~Datos provisionales/gi)].map((x) => x[1]));
  const cr = claves["CREATION-DATE"]?.[0] ?? "";
  const fecha = /^\d{8}$/.test(cr) ? `${cr.slice(0, 4)}-${cr.slice(4, 6)}-${cr.slice(6, 8)}` : null;

  const valor = (filtro) => {
    let idx = 0;
    for (let i = 0; i < dimensiones.length; i++) {
      const d = dimensiones[i], pos = indices[d].get(filtro[d]);
      if (pos === undefined) return null;
      idx += pos * saltos[i];
    }
    const bruto = datos[idx].replace(/^"|"$/g, "").trim();
    return /^-?\d+(?:\.\d+)?$/.test(bruto) ? Number(bruto) : null;
  };

  return { dimensiones, valores, nota, fecha, provisionales, valor };
}

const celda = (cubo, univ, periodo, { nivel = "Total", sexo = "Ambos sexos", rama = "Total" } = {}) =>
  cubo.valor({ Universidad: univ, "Nivel académico": nivel, Sexo: sexo, "Rama de enseñanza": rama, Periodo: periodo });

/**
 * Total nacional de un curso: en las tablas por universidad, entre 1985-1986 y 1991-1992
 * (y en egresados de 1993-1994) el alumnado sin universidad asignada sale aparte en «No consta».
 * Sumarlo al «Total» reproduce el total nacional oficial del SIIU.
 */
const totalNacional = (cubo, periodo, opt) => {
  const t = celda(cubo, "Total", periodo, opt);
  if (t == null) return null;
  const nc = celda(cubo, "No consta", periodo, opt);
  return t + (nc ?? 0);
};

/** Lista las universidades individuales (sin subtotales ni «No consta»), con su titularidad. */
function listarUniversidades(cubo) {
  const lista = [];
  let privada = false;
  for (const u of cubo.valores.Universidad) {
    if (u === "Total Privadas") { privada = true; continue; }
    if (u.startsWith("Total") || u === "No consta") continue;
    lista.push({ nombre: u, tipo: privada ? "Privada" : "Pública" });
  }
  return lista;
}

/** Construye la página /universidades a partir de los ficheros PC-Axis de matriculados y egresados del SIIU. */
export function universidades(matricBytes, egreBytes) {
  const m = leerPcAxis(matricBytes), e = leerPcAxis(egreBytes);
  for (const [nombre, cubo] of [["matriculados", m], ["egresados", e]]) {
    for (const d of ["Universidad", "Nivel académico", "Sexo", "Rama de enseñanza", "Periodo"]) {
      exige(cubo.dimensiones.includes(d), `falta la dimensión «${d}» en ${nombre} del SIIU`);
    }
  }

  const cursosM = m.valores.Periodo.filter((p) => /^\d{4}-\d{4}$/.test(p)).sort();
  const cursosE = e.valores.Periodo.filter((p) => /^\d{4}-\d{4}$/.test(p)).sort();
  exige(cursosM.length >= 20 && cursosE.length >= 20, "faltan cursos en las tablas del SIIU");
  const cursos = [...new Set([...cursosM, ...cursosE])].sort();

  const ultimoM = cursosM.at(-1);
  const esAvance = m.provisionales.has(ultimoM);
  const definitivosM = cursosM.filter((p) => !m.provisionales.has(p));
  const compM = esAvance ? definitivosM.at(-1) : cursosM.at(-2);
  const ultimoE = cursosE.at(-1);
  const egreEsAvance = e.provisionales.has(ultimoE);
  exige(compM && ultimoE, "faltan cursos comparables en el SIIU");

  const totalM = totalNacional(m, ultimoM);
  const totalCompM = totalNacional(m, compM);
  const totalE = totalNacional(e, ultimoE);
  const publicasM = celda(m, "Total Públicas", ultimoM);
  const mujeresM = totalNacional(m, ultimoM, { sexo: "Mujeres" });
  exige(totalM > 0 && totalCompM > 0 && totalE > 0 && publicasM > 0, "faltan totales nacionales en el SIIU");

  const ramas = m.valores["Rama de enseñanza"].filter((r) => r !== "Total");
  exige(ramas.length === 5, "faltan ramas de enseñanza en el SIIU");
  const sumaRamasM = suma(ramas.map((rama) => celda(m, "Total", ultimoM, { rama })));
  const sumaRamasE = suma(ramas.map((rama) => celda(e, "Total", ultimoE, { rama })));
  exige(Math.abs(sumaRamasM - totalM) <= totalM * 0.001, "las ramas no suman el total de matriculados");
  exige(Math.abs(sumaRamasE - totalE) <= totalE * 0.001, "las ramas no suman el total de egresados");

  const listaUnivs = listarUniversidades(m);
  exige(listaUnivs.length >= 50, "faltan universidades en la tabla del SIIU");
  const sumaUnivM = suma(listaUnivs.map((u) => celda(m, u.nombre, ultimoM)));
  const sumaUnivE = suma(listaUnivs.map((u) => celda(e, u.nombre, ultimoE)));
  exige(Math.abs(sumaUnivM - totalM) <= totalM * 0.001, "las universidades no suman el total de matriculados");
  exige(Math.abs(sumaUnivE - totalE) <= totalE * 0.001, "las universidades no suman el total de egresados");

  const ramasOrdenadas = [...ramas].sort((a, b) => (celda(m, "Total", ultimoM, { rama: b }) ?? 0) - (celda(m, "Total", ultimoM, { rama: a }) ?? 0));
  const filasRamas = ramasOrdenadas.map((rama) => {
    const mat = celda(m, "Total", ultimoM, { rama });
    const comp = celda(m, "Total", compM, { rama });
    const egr = celda(e, "Total", ultimoE, { rama });
    const muj = celda(m, "Total", ultimoM, { rama, sexo: "Mujeres" });
    return [rama, mat, comp, egr, mat && muj != null ? redondea((100 * muj) / mat, 1) : null];
  });

  const filasUnivs = listaUnivs
    .map(({ nombre, tipo }) => [nombre, tipo, celda(m, nombre, ultimoM), celda(m, nombre, compM), celda(e, nombre, ultimoE)])
    .sort((a, b) => (b[2] ?? -1) - (a[2] ?? -1) || (b[3] ?? -1) - (a[3] ?? -1) || a[0].localeCompare(b[0], "es"));

  const filasCursos = [...cursos].reverse().map((curso) => [
    curso,
    m.provisionales.has(curso) ? "Avance" : "Definitivo",
    totalNacional(m, curso),
    celda(m, "Total Públicas", curso),
    celda(m, "Total Privadas", curso),
    totalNacional(e, curso),
  ]);

  const actualizado = [m.fecha, e.fecha].filter(Boolean).sort().at(-1) ?? null;
  const colMat = esAvance ? `${ultimoM} (avance)` : `Matriculados ${ultimoM}`;
  const colComp = esAvance ? `${compM} (definitivo)` : `Curso ${compM}`;
  const colEgr = egreEsAvance ? `Egresados ${ultimoE} (avance)` : `Egresados ${ultimoE}`;

  return {
    hasta: ultimoM,
    ...(actualizado ? { actualizado } : {}),
    cifras: [
      { valor: totalM, decimales: 0, unidad: "", texto: `estudiantes matriculados en ${ultimoM}${esAvance ? " (avance)" : ""}` },
      { valor: totalE, decimales: 0, unidad: "", texto: `egresados en ${ultimoE}${egreEsAvance ? " (avance)" : ", último curso definitivo"}` },
      { valor: redondea((100 * publicasM) / totalM, 1), decimales: 1, unidad: "%", texto: `estudian en universidades públicas (${ultimoM})` },
    ],
    graficos: [
      {
        titulo: "Matriculados y egresados, curso a curso",
        nota: `Estudiantes de grado, 1.º y 2.º ciclo, máster y doctorado desde ${cursos[0]}.${esAvance ? ` El curso ${ultimoM} de matrícula es un avance (datos provisionales); en egresados el último curso publicado es ${ultimoE}.` : ""}`,
        periodos: cursos,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Matriculados", valores: cursos.map((p) => totalNacional(m, p)) },
          { nombre: "Egresados", valores: cursos.map((p) => totalNacional(e, p)) },
        ],
      },
      {
        titulo: "Públicas y privadas",
        nota: "Estudiantes matriculados por titularidad de la universidad, curso a curso. Hasta 1991-1992 había además centros sin desglosar por titularidad.",
        periodos: cursosM,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: [
          { nombre: "Universidades públicas", valores: cursosM.map((p) => celda(m, "Total Públicas", p)) },
          { nombre: "Universidades privadas", valores: cursosM.map((p) => celda(m, "Total Privadas", p)) },
        ],
      },
      {
        titulo: "Por rama de enseñanza",
        nota: `Estudiantes matriculados en cada rama de enseñanza, desde el curso ${cursosM[0]}.`,
        periodos: cursosM,
        unidad: "",
        decimales: 0,
        desdeCero: true,
        series: ramasOrdenadas.map((rama) => ({ nombre: rama, valores: cursosM.map((p) => celda(m, "Total", p, { rama })) })),
      },
    ],
    tablas: [
      {
        titulo: "Por rama de enseñanza",
        nota: esAvance
          ? `Matriculados en el avance de ${ultimoM} frente al último curso definitivo (${compM}), egresados de ${ultimoE} y porcentaje de mujeres matriculadas.`
          : `Matriculados en ${ultimoM} y ${compM}, egresados de ${ultimoE} y porcentaje de mujeres matriculadas.`,
        columnas: [
          { id: "rama", nombre: "Rama" },
          { id: "matriculados", nombre: colMat, decimales: 0 },
          { id: "definitivo", nombre: colComp, decimales: 0 },
          { id: "egresados", nombre: colEgr, decimales: 0 },
          { id: "mujeres", nombre: "Mujeres", unidad: "%", decimales: 1 },
        ],
        filas: filasRamas,
        pie: ["Todas las ramas", totalM, totalCompM, totalE, mujeresM != null ? redondea((100 * mujeresM) / totalM, 1) : null],
        orden: "matriculados",
      },
      {
        titulo: "Universidad a universidad",
        nota: `Las ${listaUnivs.length} universidades del sistema, con el avance y el curso definitivo por separado. Donde una universidad no facilitó datos o aún no tenía titulados aparece «sin dato».`,
        columnas: [
          { id: "universidad", nombre: "Universidad" },
          { id: "tipo", nombre: "Tipo" },
          { id: "matriculados", nombre: colMat, decimales: 0 },
          { id: "definitivo", nombre: colComp, decimales: 0 },
          { id: "egresados", nombre: colEgr, decimales: 0 },
        ],
        filas: filasUnivs,
        pie: ["Todas las universidades", "", totalM, totalCompM, totalE],
        orden: "matriculados",
      },
      {
        titulo: "Curso a curso",
        nota: `Serie histórica completa desde ${cursos[0]}. El curso marcado como avance es provisional hasta que el Ministerio publique el definitivo.`,
        columnas: [
          { id: "curso", nombre: "Curso" },
          { id: "estado", nombre: "Matrícula" },
          { id: "matriculados", nombre: "Matriculados", decimales: 0 },
          { id: "publicas", nombre: "Públicas", decimales: 0 },
          { id: "privadas", nombre: "Privadas", decimales: 0 },
          { id: "egresados", nombre: "Egresados", decimales: 0 },
        ],
        filas: filasCursos,
      },
    ],
  };
}
