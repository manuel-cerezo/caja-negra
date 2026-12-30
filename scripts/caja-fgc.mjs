// Lógica pura de la página /fgc-viajeros (OD-141): lee el CSV oficial de la Generalitat de Catalunya
// (4z2p-zzwm, Ferrocarrils de la Generalitat de Catalunya) y genera cifras, gráficos mensuales y tablas
// por año completo, por línea, por mes y por estación.
import { agrupa, cambio, conCabecera, exige, haceUnAno, redondea, suma } from "./caja-comun.mjs";

const MESES_CAT = {
  gener: "01",
  febrer: "02",
  "març": "03",
  abril: "04",
  maig: "05",
  juny: "06",
  juliol: "07",
  agost: "08",
  setembre: "09",
  octubre: "10",
  novembre: "11",
  desembre: "12",
};
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const mesEnPalabras = (p) => `${MESES[Number(p.slice(5, 7)) - 1]} de ${p.slice(0, 4)}`;
const mesCorto = (p) => `${MESES_CORTOS[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
const limpia = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
const nombreCatalan = (n) =>
  n
    .replace(/^(.*), (l'|el|la|els|les|l’)$/i, (_, resto, articulo) => (/['’]$/.test(articulo) ? articulo + resto : `${articulo} ${resto}`))
    .replace(/^./, (c) => c.toUpperCase());
const signoPct = (v) => `${v > 0 ? "+" : ""}${String(v).replace(".", ",")} %`;

/** Lee y valida las filas del CSV de demanda mensual de viajeros de FGC. */
export function leerViajerosFgc(texto) {
  const filas = conCabecera(texto, ",", ["l_nia_fgc", "any", "mes", "estaci", "municipi_de_l_estaci", "viatgers"]);
  const registros = [];
  const vistas = new Set();
  for (const f of filas) {
    const linea = limpia(f.l_nia_fgc);
    const ano = limpia(f.any);
    const numMes = MESES_CAT[limpia(f.mes).toLowerCase()];
    const estacion = limpia(f.estaci);
    const municipio = nombreCatalan(limpia(f.municipi_de_l_estaci));
    const bruto = limpia(f.viatgers);
    const viajeros = /^\d+$/.test(bruto) ? Number(bruto) : null;
    exige(linea && /^\d{4}$/.test(ano) && numMes && estacion && viajeros != null, `fila incompleta o inesperada en FGC: ${linea} ${ano} ${f.mes} ${estacion}`);
    const periodo = `${ano}-${numMes}`;
    const clave = `${linea}|${estacion}|${periodo}`;
    exige(!vistas.has(clave), `fila repetida en FGC: ${clave}`);
    vistas.add(clave);
    registros.push({ linea, ano, periodo, estacion, municipio, viajeros });
  }
  exige(registros.length > 0, "el fichero de viajeros de FGC viene vacío");
  return registros;
}

/** Construye los datos de /fgc-viajeros a partir del CSV oficial de la Generalitat. */
export function fgcViajeros(texto) {
  const registros = leerViajerosFgc(texto);

  const meses = [...new Set(registros.map((r) => r.periodo))].sort();
  const hasta = meses.at(-1);
  exige(meses.length >= 12, "la serie de viajeros de FGC trae menos de doce meses");

  const porMes = new Map();
  const porLineaMes = new Map();
  const mesesPorAno = new Map();
  const totalPorLinea = new Map();

  for (const r of registros) {
    porMes.set(r.periodo, (porMes.get(r.periodo) ?? 0) + r.viajeros);
    const lm = `${r.linea}|${r.periodo}`;
    porLineaMes.set(lm, (porLineaMes.get(lm) ?? 0) + r.viajeros);
    totalPorLinea.set(r.linea, (totalPorLinea.get(r.linea) ?? 0) + r.viajeros);
    if (!mesesPorAno.has(r.ano)) mesesPorAno.set(r.ano, new Set());
    mesesPorAno.get(r.ano).add(r.periodo.slice(5, 7));
  }

  const lineas = [...totalPorLinea.entries()].sort((a, b) => b[1] - a[1]).map(([nombre]) => nombre);
  const anosCompletos = [...mesesPorAno.entries()]
    .filter(([, s]) => s.size === 12)
    .map(([a]) => a)
    .sort();
  exige(anosCompletos.length >= 1, "no hay ningún año completo en la serie de FGC");

  const ultimoAno = anosCompletos.at(-1);
  const anoAnterior = anosCompletos.length >= 2 ? anosCompletos.at(-2) : null;

  const sumaAno = (ano, linea = null) =>
    suma(
      registros
        .filter((r) => r.ano === ano && (linea == null || r.linea === linea))
        .map((r) => r.viajeros),
    );

  const totalUltimoMes = porMes.get(hasta);
  const mismoMesAnterior = haceUnAno(hasta);
  const totalMismoMesAnterior = porMes.get(mismoMesAnterior) ?? null;
  const varMesAnual = cambio(totalUltimoMes, totalMismoMesAnterior);

  const totalUltimoAno = sumaAno(ultimoAno);
  const totalAnoAnterior = anoAnterior ? sumaAno(anoAnterior) : null;
  const varAnual = cambio(totalUltimoAno, totalAnoAnterior);

  const cifras = [
    {
      valor: totalUltimoMes,
      decimales: 0,
      unidad: "",
      texto: `viajeros en ${mesEnPalabras(hasta)} (último mes publicado; actualización anual)`,
    },
    ...(varMesAnual != null
      ? [
          {
            valor: varMesAnual,
            decimales: 1,
            unidad: "%",
            signo: true,
            texto: `frente a ${mesEnPalabras(mismoMesAnterior)}`,
          },
        ]
      : []),
    {
      valor: totalUltimoAno,
      decimales: 0,
      unidad: "",
      texto: varAnual != null ? `viajeros en todo ${ultimoAno} (${signoPct(varAnual)} frente a ${anoAnterior})` : `viajeros en todo ${ultimoAno}`,
    },
  ];

  const graficos = [
    {
      titulo: "Viajeros mes a mes",
      nota: `Total mensual de viajeros en las líneas ferroviarias de FGC (${lineas.join(", ")}), de ${mesEnPalabras(meses[0])} a ${mesEnPalabras(hasta)}.`,
      periodos: meses,
      unidad: "",
      decimales: 0,
      desdeCero: true,
      series: [{ nombre: "Total FGC", valores: meses.map((p) => porMes.get(p) ?? null) }],
    },
    {
      titulo: "Mes a mes, por línea",
      nota: `Viajeros mensuales en cada línea de FGC, de ${mesEnPalabras(meses[0])} a ${mesEnPalabras(hasta)}.`,
      periodos: meses,
      unidad: "",
      decimales: 0,
      desdeCero: true,
      series: lineas.map((linea) => ({
        nombre: linea,
        valores: meses.map((p) => porLineaMes.get(`${linea}|${p}`) ?? null),
      })),
    },
  ];

  const colLineas = lineas.map((l, i) => ({ id: `linea_${i}`, nombre: l, decimales: 0 }));

  // Tabla 1: Total por año completo.
  const filasAnos = [...anosCompletos].reverse().map((ano) => {
    const idx = anosCompletos.indexOf(ano);
    const total = sumaAno(ano);
    const previo = idx > 0 ? sumaAno(anosCompletos[idx - 1]) : null;
    return [ano, total, cambio(total, previo), ...lineas.map((l) => sumaAno(ano, l))];
  });
  const tablaAnos = {
    titulo: "Año a año",
    nota: "Total de viajeros de cada año completo (doce meses publicados), con la variación frente al año anterior y el reparto por línea.",
    columnas: [
      { id: "ano", nombre: "Año", texto: true },
      { id: "total", nombre: "Total", decimales: 0 },
      { id: "varAno", nombre: "Frente al anterior", unidad: "%", decimales: 1, signo: true },
      ...colLineas,
    ],
    filas: filasAnos,
  };

  // Tabla 2: Por línea (último año completo y último mes).
  const filasLineas = lineas
    .map((linea) => {
      const anual = sumaAno(ultimoAno, linea);
      const anualPrev = anoAnterior ? sumaAno(anoAnterior, linea) : null;
      const mesAct = porLineaMes.get(`${linea}|${hasta}`) ?? null;
      const mesPrev = porLineaMes.get(`${linea}|${mismoMesAnterior}`) ?? null;
      return [
        linea,
        anual,
        redondea((100 * anual) / totalUltimoAno, 1),
        ...(anoAnterior ? [cambio(anual, anualPrev)] : []),
        mesAct,
        cambio(mesAct, mesPrev),
      ];
    })
    .sort((a, b) => b[1] - a[1]);

  const tablaLineas = {
    titulo: `Por línea (${ultimoAno})`,
    nota: `Viajeros de cada línea en ${ultimoAno}, su peso sobre el total y el detalle del último mes publicado (${mesEnPalabras(hasta)}) frente al mismo mes del año anterior.`,
    columnas: [
      { id: "linea", nombre: "Línea", texto: true },
      { id: "anual", nombre: `Total ${ultimoAno}`, decimales: 0 },
      { id: "parte", nombre: "Del total", unidad: "%", decimales: 1 },
      ...(anoAnterior ? [{ id: "varAnual", nombre: `Frente a ${anoAnterior}`, unidad: "%", decimales: 1, signo: true }] : []),
      { id: "mes", nombre: `Último mes (${mesCorto(hasta)})`, decimales: 0 },
      { id: "varMes", nombre: "Mismo mes año ant.", unidad: "%", decimales: 1, signo: true },
    ],
    filas: filasLineas,
    pie: [
      "Todas las líneas",
      totalUltimoAno,
      100,
      ...(anoAnterior ? [varAnual] : []),
      totalUltimoMes,
      varMesAnual,
    ],
    orden: "anual",
  };

  // Tabla 3: Mes a mes (últimos 24 meses).
  const ultimosMeses = meses.slice(-24).reverse();
  const tablaMeses = {
    titulo: "Mes a mes",
    nota: "Los últimos meses publicados, con la comparación frente al mismo mes del año anterior y el desglose por línea.",
    columnas: [
      { id: "mes", nombre: "Mes", texto: true },
      { id: "total", nombre: "Total", decimales: 0 },
      { id: "interanual", nombre: "Mismo mes año ant.", unidad: "%", decimales: 1, signo: true },
      ...colLineas,
    ],
    filas: ultimosMeses.map((p) => {
      const total = porMes.get(p);
      const prev = porMes.get(haceUnAno(p)) ?? null;
      return [mesEnPalabras(p), total, cambio(total, prev), ...lineas.map((l) => porLineaMes.get(`${l}|${p}`) ?? null)];
    }),
  };

  // Tabla 4: Estaciones del último año completo.
  const claveEst = (r) => `${r.linea}|${r.estacion}`;
  const estActuales = agrupa(registros.filter((r) => r.ano === ultimoAno), claveEst);
  const estPrevias = anoAnterior ? agrupa(registros.filter((r) => r.ano === anoAnterior), claveEst) : new Map();
  const estUltimoMes = new Map(registros.filter((r) => r.periodo === hasta).map((r) => [claveEst(r), r.viajeros]));

  const filasEstaciones = [...estActuales.entries()]
    .map(([clave, lista]) => {
      const { estacion, linea, municipio } = lista[0];
      const anual = suma(lista.map((r) => r.viajeros));
      const prevLista = estPrevias.get(clave);
      const anualPrev = prevLista ? suma(prevLista.map((r) => r.viajeros)) : null;
      const mesAct = estUltimoMes.get(clave) ?? null;
      return [
        estacion,
        linea,
        municipio,
        anual,
        ...(anoAnterior ? [cambio(anual, anualPrev)] : []),
        mesAct,
      ];
    })
    .sort((a, b) => b[3] - a[3]);

  const tablaEstaciones = {
    titulo: `Estaciones (${ultimoAno})`,
    nota: `Las ${filasEstaciones.length} estaciones con dato en ${ultimoAno}, ordenadas por viajeros anuales. Los viajeros se asignan a la estación de inicio del trayecto.`,
    columnas: [
      { id: "estacion", nombre: "Estación", texto: true },
      { id: "linea", nombre: "Línea", texto: true },
      { id: "municipio", nombre: "Municipio", texto: true },
      { id: "anual", nombre: `Viajeros ${ultimoAno}`, decimales: 0 },
      ...(anoAnterior ? [{ id: "varAnual", nombre: `Frente a ${anoAnterior}`, unidad: "%", decimales: 1, signo: true }] : []),
      { id: "mes", nombre: `Último mes (${mesCorto(hasta)})`, decimales: 0 },
    ],
    filas: filasEstaciones,
    orden: "anual",
  };

  return {
    hasta,
    cifras,
    graficos,
    tablas: [tablaAnos, tablaLineas, tablaMeses, tablaEstaciones],
  };
}
