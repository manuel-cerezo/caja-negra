import { FUENTES_COMERCIO, TRAMOS_COMERCIO } from "../grabador/comercio-fuentes.mjs";
import { leerComercio } from "../grabador/comercio.mjs";

const FLUJOS = [["exportaciones", "Exportaciones"], ["importaciones", "Importaciones"], ["saldo", "Saldo"]];
const unidad = "mill. €";
const millones = (centimos) => Math.round(centimos / 1e5) / 1000;
const nombres = new Intl.DisplayNames("es", { type: "region", fallback: "none" });
const columnas = FLUJOS.map(([id, nombre]) => ({ id, nombre, decimales: 3, signo: id === "saldo" }));

function suma(mapa, clave, exp, imp) {
  const par = mapa.get(clave) ?? [0, 0];
  par[0] += exp;
  par[1] += imp;
  if (!par.every(Number.isSafeInteger)) throw new Error("Importe de Aduanas fuera del rango exacto");
  mapa.set(clave, par);
}

function resumen(partes, periodo) {
  const paises = new Map(), capitulos = new Map(), total = new Map();
  let filas = 0;
  partes.forEach(({ bytes }, i) => {
    const lectura = leerComercio(bytes(), TRAMOS_COMERCIO[i], periodo);
    if (lectura.filas.size < 10_000) throw new Error(`Resumen de Aduanas incompleto: ${periodo}, tramo ${TRAMOS_COMERCIO[i]}`);
    filas += lectura.filas.size;
    for (const [clave, [[exp, imp]]] of lectura.filas) {
      const [pais, producto] = clave.split(" · ");
      suma(paises, pais, exp, imp);
      suma(capitulos, producto.slice(0, 2), exp, imp);
      suma(total, "", exp, imp);
    }
  });
  const valores = ([exp, imp]) => [exp, imp, exp - imp].map(millones);
  const totales = valores(total.get(""));
  const tabla = (titulo, etiqueta, mapa, rotulo, nota) => ({
    titulo, nota, columnas: [{ id: "grupo", nombre: etiqueta, texto: true }, ...columnas],
    filas: [...mapa].map(([k, v]) => [rotulo(k), ...valores(v)]), orden: "exportaciones",
    pie: ["Total con código de producto", ...totales],
  });
  return {
    totales,
    desgloses: [
      tabla("Por país o territorio", "Socio comercial", paises, (k) => {
        const nombre = nombres.of(k);
        return nombre && nombre !== "Región desconocida" ? `${nombre} (${k})` : k;
      }, `En millones de euros. Este mes se suman ${filas.toLocaleString("es-ES")} combinaciones de país y código de producto. Los códigos sin nombre se muestran tal como aparecen en el fichero.`),
      tabla("Por capítulo de producto", "Capítulo", capitulos, (k) => k, "En millones de euros. Los capítulos son los dos primeros dígitos de la Nomenclatura Combinada."),
    ],
  };
}

/** Un mes entra cuando están sus tres tramos. Conserva los meses publicados cuyo ZIP ya no está grabado. */
export function comercioExterior(cada, publicada) {
  const tramos = FUENTES_COMERCIO.map((id) => new Map(cada(id).map((parte) => [parte.periodo, parte])));
  const desgloses = { ...publicada?.desgloses };
  for (const periodo of tramos[0].keys()) {
    const partes = tramos.map((tramo) => tramo.get(periodo));
    if (partes.every(Boolean)) desgloses[periodo] = resumen(partes, periodo).desgloses;
  }
  const meses = Object.keys(desgloses).sort(), hasta = meses.at(-1);
  if (!hasta) throw new Error("Faltan meses con los tres tramos de Aduanas");
  const totales = (mes) => desgloses[mes]?.[0].pie.slice(1);
  const actualizacion = tramos.map((t) => t.get(hasta)?.modificado).filter(Boolean).map(Date.parse).filter(Number.isFinite);
  const actualizado = actualizacion.length ? new Date(Math.max(...actualizacion)).toISOString().slice(0, 10) : publicada?.hasta === hasta ? publicada.actualizado : undefined;
  const periodos = [];
  const cursor = new Date(`${meses[0]}-01T00:00:00Z`);
  while (cursor.toISOString().slice(0, 7) <= hasta) {
    periodos.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return {
    hasta, actualizado, desgloses,
    cifras: FLUJOS.map(([id, texto], i) => ({ texto, valor: totales(hasta)[i], unidad, decimales: 1, signo: id === "saldo" })),
    graficos: [{
      titulo: "Comercio con código de producto, mes a mes", nota: "Saldo = exportaciones menos importaciones. Valores mensuales, en millones de euros corrientes.",
      periodos, unidad, decimales: 1, desdeCero: true,
      series: FLUJOS.map(([, nombre], i) => ({ nombre, valores: periodos.map((mes) => totales(mes)?.[i] ?? null) })),
    }],
    tablas: [],
  };
}
