// Las tres páginas de Vivienda (MIVAU, OD-108): compraventas, precio del suelo y construcción.
import { PROVINCIAS, cambio, conCabecera, exige, haceUnAno, numero, redondea, suma } from "./caja-comun.mjs";

const provinciaDe = (codigo) => PROVINCIAS[Number(String(codigo ?? "").trim()) - 1] ?? null;
const trimestreDe = (anio, trim) => `${String(anio).trim()}-Q${String(trim).trim()}`;
const mesDe = (anio, mes) => `${String(anio).trim()}-${String(mes).trim().padStart(2, "0")}`;
const precioO = (celda) => {
  const s = String(celda ?? "").trim();
  if (!s || /^n[.,]?s[.,]?$/i.test(s)) return null;
  const v = numero(s);
  return v != null && v > 0 ? v : null;
};

/* ---------- Compraventas de viviendas (VDP003_01.csv) ---------- */

export function compraventasVivienda(texto) {
  const filas = conCabecera(texto, ";", [
    "NIVEL_TERRITORIAL", "COD_PROV", "TIPO_TRANSACCION", "REGIMEN_VIVIENDA",
    "ANIO", "TRIMESTRE", "NUM_TRANSACCIONES", "IMPORTE_TRANSACCIONES_EUR",
  ]);
  const porPeriodo = new Map(); // periodo → { nueva, segunda, precioNueva, precioSegunda }
  const porProv = new Map(); // periodo → Map(provincia → { total, nueva, precioSegunda })

  for (const f of filas) {
    const nivel = f.NIVEL_TERRITORIAL.trim();
    const periodo = trimestreDe(f.ANIO, f.TRIMESTRE);
    if (!/^\d{4}-Q[1-4]$/.test(periodo)) continue;
    const tipo = f.TIPO_TRANSACCION.trim();
    const regimen = f.REGIMEN_VIVIENDA.trim();
    const n = numero(f.NUM_TRANSACCIONES) ?? 0;
    const importe = precioO(f.IMPORTE_TRANSACCIONES_EUR);

    if (!porPeriodo.has(periodo)) porPeriodo.set(periodo, { nueva: 0, segunda: 0, precioNueva: null, precioSegunda: null });
    const p = porPeriodo.get(periodo);
    if (nivel === "NACIONAL") {
      if (regimen === "Libre" && tipo === "Nueva" && importe != null) p.precioNueva = redondea(importe, 0);
      if (regimen === "Libre" && tipo === "Segunda_Mano" && importe != null) p.precioSegunda = redondea(importe, 0);
      continue;
    }
    if (nivel !== "PROVINCIAL") continue;
    const prov = provinciaDe(f.COD_PROV);
    exige(prov, `provincia desconocida en compraventas: ${f.COD_PROV}`);
    if (tipo === "Nueva") p.nueva += n;
    else if (tipo === "Segunda_Mano") p.segunda += n;

    if (!porProv.has(periodo)) porProv.set(periodo, new Map());
    const mapa = porProv.get(periodo);
    if (!mapa.has(prov)) mapa.set(prov, { total: 0, nueva: 0, precioSegunda: null });
    const item = mapa.get(prov);
    item.total += n;
    if (tipo === "Nueva") item.nueva += n;
    if (regimen === "Libre" && tipo === "Segunda_Mano" && importe != null) item.precioSegunda = redondea(importe, 0);
  }

  const periodos = [...porPeriodo.keys()].sort(), hasta = periodos.at(-1), antes = haceUnAno(hasta);
  exige(periodos.length >= 20, "faltan trimestres en compraventas de vivienda");
  const ult = porPeriodo.get(hasta), prev = porPeriodo.get(antes);
  const total = ult.nueva + ult.segunda, totalAntes = prev ? prev.nueva + prev.segunda : null;
  const provUlt = porProv.get(hasta), provAntes = porProv.get(antes) ?? new Map();
  exige(provUlt?.size >= 50 && total > 0 && ult.precioSegunda != null, "faltan datos del último trimestre de compraventas");

  const tabla = [...provUlt.entries()]
    .map(([prov, d]) => [
      prov,
      d.total,
      cambio(d.total, provAntes.get(prov)?.total ?? null),
      d.total ? redondea((100 * d.nueva) / d.total) : null,
      d.precioSegunda,
    ])
    .sort((a, b) => b[1] - a[1]);

  return {
    hasta,
    cifras: [
      { valor: total, decimales: 0, unidad: "", texto: "viviendas vendidas en el último trimestre" },
      { valor: redondea((100 * ult.segunda) / total), decimales: 1, unidad: "%", texto: "fueron de segunda mano; el resto, obra nueva" },
      { valor: ult.precioSegunda, decimales: 0, unidad: "€", texto: "precio medio de una vivienda libre de segunda mano" },
    ],
    graficos: [
      {
        titulo: "Compraventas, trimestre a trimestre",
        nota: "Operaciones inscritas ante notario en toda España, sumando las 52 provincias.",
        periodos, unidad: "", decimales: 0, desdeCero: true,
        series: [
          { nombre: "Segunda mano", valores: periodos.map((q) => porPeriodo.get(q).segunda) },
          { nombre: "Obra nueva", valores: periodos.map((q) => porPeriodo.get(q).nueva) },
        ],
      },
      {
        titulo: "Precio medio de la vivienda libre",
        nota: "Importe medio declarado por vivienda en España. Son euros de cada año, sin descontar la inflación.",
        periodos, unidad: "€", decimales: 0, desdeCero: true,
        series: [
          { nombre: "Segunda mano", valores: periodos.map((q) => porPeriodo.get(q).precioSegunda) },
          { nombre: "Obra nueva", valores: periodos.map((q) => porPeriodo.get(q).precioNueva) },
        ],
      },
    ],
    tablas: [{
      titulo: "Provincia a provincia",
      nota: "Compraventas totales (libres y protegidas) del último trimestre y precio medio de la vivienda libre de segunda mano.",
      columnas: [
        { id: "provincia", nombre: "Provincia" },
        { id: "n", nombre: "Compraventas", decimales: 0 },
        { id: "ano", nombre: "En un año", unidad: "%", decimales: 1, signo: true },
        { id: "nueva", nombre: "Obra nueva", unidad: "%", decimales: 1 },
        { id: "precio", nombre: "Precio medio (2.ª mano)", unidad: "€", decimales: 0 },
      ],
      filas: tabla,
      pie: ["España", total, cambio(total, totalAntes), redondea((100 * ult.nueva) / total), ult.precioSegunda],
      orden: "n",
    }],
  };
}

/* ---------- Precio medio del suelo urbano (VDP004_01.csv) ---------- */

const TRAMOS = [
  ["Mayor 50000 hab", "Más de 50.000 habitantes"],
  ["Entre 10000 y 50000 hab", "Entre 10.000 y 50.000 habitantes"],
  ["Entre 5000 y 10000 hab", "Entre 5.000 y 10.000 habitantes"],
  ["Entre 1000 y 5000 hab", "Entre 1.000 y 5.000 habitantes"],
  ["Menor de 1000 hab", "Menos de 1.000 habitantes"],
];

export function precioSuelo(texto) {
  const filas = conCabecera(texto, ";", [
    "NIVEL_TERRITORIAL", "COD_PROV", "ANIO", "TRIMESTRE", "TRAMO_POBLACION", "PRECIO_MEDIO_SUELO_EUR_M2",
  ]);
  const nacional = new Map(); // tramo → Map(periodo → valor)
  const provincial = new Map(); // periodo → Map(provincia → valor)

  for (const f of filas) {
    const nivel = f.NIVEL_TERRITORIAL.trim();
    const periodo = trimestreDe(f.ANIO, f.TRIMESTRE);
    if (!/^\d{4}-Q[1-4]$/.test(periodo)) continue;
    const tramo = f.TRAMO_POBLACION.trim();
    const valor = precioO(f.PRECIO_MEDIO_SUELO_EUR_M2);

    if (nivel === "NACIONAL") {
      if (!nacional.has(tramo)) nacional.set(tramo, new Map());
      if (valor != null) nacional.get(tramo).set(periodo, redondea(valor, 1));
    } else if (nivel === "PROVINCIA" && tramo === "General") {
      const prov = provinciaDe(f.COD_PROV);
      if (!prov) continue;
      if (!provincial.has(periodo)) provincial.set(periodo, new Map());
      provincial.get(periodo).set(prov, valor == null ? null : redondea(valor, 1));
    }
  }

  const general = nacional.get("General") ?? new Map();
  const grandes = nacional.get("Mayor 50000 hab") ?? new Map();
  const pequenos = nacional.get("Entre 1000 y 5000 hab") ?? new Map();
  const periodos = [...general.keys()].sort(), hasta = periodos.at(-1), antes = haceUnAno(hasta);
  exige(periodos.length >= 20 && general.has(hasta) && grandes.has(hasta), "faltan trimestres en el precio del suelo");

  const provUlt = provincial.get(hasta) ?? new Map(), provAntes = provincial.get(antes) ?? new Map();
  exige(provUlt.size >= 40, "faltan provincias en el precio del suelo");

  const tablaTramos = TRAMOS.map(([clave, nombre]) => {
    const serie = nacional.get(clave) ?? new Map();
    const v = serie.get(hasta) ?? null, prev = serie.get(antes) ?? null;
    return [nombre, v, prev, cambio(v, prev)];
  });

  const tablaProv = PROVINCIAS.filter((p) => provUlt.has(p)).map((p) => {
    const v = provUlt.get(p) ?? null, prev = provAntes.get(p) ?? null;
    return [p, v, prev, cambio(v, prev)];
  }).sort((a, b) => (b[1] ?? -1) - (a[1] ?? -1));

  return {
    hasta,
    cifras: [
      { valor: general.get(hasta), decimales: 1, unidad: "€/m²", texto: "precio medio del suelo urbano en España" },
      { valor: grandes.get(hasta), decimales: 1, unidad: "€/m²", texto: "en ciudades de más de 50.000 habitantes" },
      { valor: cambio(general.get(hasta), general.get(antes)), decimales: 1, unidad: "%", texto: "frente al mismo trimestre del año anterior", signo: true },
    ],
    graficos: [{
      titulo: "Precio del suelo urbano, desde 2004",
      nota: "Euros por metro cuadrado en transacciones de suelo urbano. Son euros de cada año, sin descontar la inflación.",
      periodos, unidad: "€/m²", decimales: 0, desdeCero: true,
      series: [
        { nombre: "Media nacional", valores: periodos.map((q) => redondea(general.get(q) ?? null, 0)) },
        { nombre: "Ciudades (> 50.000 hab.)", valores: periodos.map((q) => redondea(grandes.get(q) ?? null, 0)) },
        { nombre: "Pueblos (1.000–5.000 hab.)", valores: periodos.map((q) => redondea(pequenos.get(q) ?? null, 0)) },
      ],
    }],
    tablas: [
      {
        titulo: "Según el tamaño del municipio",
        nota: "Precio medio del suelo urbano en el último trimestre por población del municipio.",
        columnas: [
          { id: "tramo", nombre: "Tamaño del municipio" },
          { id: "precio", nombre: "Precio", unidad: "€/m²", decimales: 1 },
          { id: "antes", nombre: "Hace un año", unidad: "€/m²", decimales: 1 },
          { id: "ano", nombre: "En un año", unidad: "%", decimales: 1, signo: true },
        ],
        filas: tablaTramos,
        pie: ["Total nacional", general.get(hasta), general.get(antes) ?? null, cambio(general.get(hasta), general.get(antes))],
      },
      {
        titulo: "Provincia a provincia",
        nota: "Precio medio general del suelo urbano. Donde hay pocas compraventas, el Ministerio marca el dato como no significativo y aquí queda sin dato.",
        columnas: [
          { id: "provincia", nombre: "Provincia" },
          { id: "precio", nombre: "Precio", unidad: "€/m²", decimales: 1 },
          { id: "antes", nombre: "Hace un año", unidad: "€/m²", decimales: 1 },
          { id: "ano", nombre: "En un año", unidad: "%", decimales: 1, signo: true },
        ],
        filas: tablaProv,
        pie: ["España", general.get(hasta), general.get(antes) ?? null, cambio(general.get(hasta), general.get(antes))],
        orden: "precio",
      },
    ],
  };
}

/* ---------- Viviendas iniciadas y terminadas (VDP005_01.csv) ---------- */

export function construccionVivienda(texto) {
  const filas = conCabecera(texto, ";", [
    "COD_PROV", "ANIO", "MES", "REGIMEN_VIVIENDA", "ESTADO_CONSTRUCCION", "NUM_VIVIENDAS",
  ]);
  const porMes = new Map(); // YYYY-MM → { iniciadas, terminadas, protegidasInic }
  const porProvMes = new Map(); // YYYY-MM → Map(provincia → { iniciadas, terminadas, protegidasInic })

  for (const f of filas) {
    const periodo = mesDe(f.ANIO, f.MES);
    if (!/^\d{4}-\d{2}$/.test(periodo)) continue;
    const prov = provinciaDe(f.COD_PROV);
    exige(prov, `provincia desconocida en construcción: ${f.COD_PROV}`);
    const estado = f.ESTADO_CONSTRUCCION.trim();
    const regimen = f.REGIMEN_VIVIENDA.trim();
    const n = numero(f.NUM_VIVIENDAS) ?? 0;

    if (!porMes.has(periodo)) porMes.set(periodo, { iniciadas: 0, terminadas: 0, protegidasInic: 0 });
    const m = porMes.get(periodo);
    if (!porProvMes.has(periodo)) porProvMes.set(periodo, new Map());
    const pm = porProvMes.get(periodo);
    if (!pm.has(prov)) pm.set(prov, { iniciadas: 0, terminadas: 0, protegidasInic: 0 });
    const p = pm.get(prov);

    if (estado === "Iniciada") {
      m.iniciadas += n;
      p.iniciadas += n;
      if (regimen === "Protegida") { m.protegidasInic += n; p.protegidasInic += n; }
    } else if (estado === "Terminada") {
      m.terminadas += n;
      p.terminadas += n;
    }
  }

  const periodos = [...porMes.keys()].sort(), hasta = periodos.at(-1);
  exige(periodos.length >= 24, "faltan meses en construcción de viviendas");
  const ult12 = periodos.slice(-12), prev12 = periodos.slice(-24, -12);
  const sumaPeriodo = (lista, campo) => suma(lista.map((m) => porMes.get(m)[campo]));
  const inic12 = sumaPeriodo(ult12, "iniciadas"), term12 = sumaPeriodo(ult12, "terminadas"), prot12 = sumaPeriodo(ult12, "protegidasInic");
  const inicPrev12 = sumaPeriodo(prev12, "iniciadas");
  exige(inic12 > 0 && term12 > 0, "faltan cifras en los últimos doce meses de construcción");

  const sumaProv = (lista, prov, campo) => suma(lista.map((m) => porProvMes.get(m)?.get(prov)?.[campo] ?? 0));
  const tabla = PROVINCIAS.map((prov) => {
    const inic = sumaProv(ult12, prov, "iniciadas");
    const term = sumaProv(ult12, prov, "terminadas");
    const prot = sumaProv(ult12, prov, "protegidasInic");
    const antesInic = sumaProv(prev12, prov, "iniciadas");
    return [prov, inic, term, inic ? redondea((100 * prot) / inic) : null, cambio(inic, antesInic)];
  }).sort((a, b) => b[1] - a[1]);

  return {
    hasta,
    cifras: [
      { valor: inic12, decimales: 0, unidad: "", texto: "viviendas iniciadas en los últimos doce meses" },
      { valor: term12, decimales: 0, unidad: "", texto: "viviendas terminadas en los últimos doce meses" },
      { valor: redondea((100 * prot12) / inic12), decimales: 1, unidad: "%", texto: "de las iniciadas fueron protegidas" },
    ],
    graficos: [{
      titulo: "Viviendas iniciadas y terminadas, mes a mes",
      nota: "Suma de viviendas libres y protegidas en toda España, a partir de los visados y certificaciones de obra.",
      periodos, unidad: "", decimales: 0, desdeCero: true,
      series: [
        { nombre: "Iniciadas", valores: periodos.map((m) => porMes.get(m).iniciadas) },
        { nombre: "Terminadas", valores: periodos.map((m) => porMes.get(m).terminadas) },
      ],
    }],
    tablas: [{
      titulo: "Provincia a provincia (últimos doce meses)",
      nota: "Suma de los últimos doce meses para evitar los saltos de un mes suelto. «En un año» compara las iniciadas con los doce meses anteriores.",
      columnas: [
        { id: "provincia", nombre: "Provincia" },
        { id: "iniciadas", nombre: "Iniciadas", decimales: 0 },
        { id: "terminadas", nombre: "Terminadas", decimales: 0 },
        { id: "protegidas", nombre: "Protegidas", unidad: "%", decimales: 1 },
        { id: "ano", nombre: "En un año", unidad: "%", decimales: 1, signo: true },
      ],
      filas: tabla,
      pie: ["España", inic12, term12, redondea((100 * prot12) / inic12), cambio(inic12, inicPrev12)],
      orden: "iniciadas",
    }],
  };
}
