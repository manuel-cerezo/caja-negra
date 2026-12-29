// Tablas de vivienda habitual colectiva por trimestre de inicio del contrato.
export const FICHA_EMAL = "https://opendata.euskadi.eus/estadistica/tablas-estadisticas-de-la-estadistica-del-mercado-de-alquiler-emal-2016-2020-hasta-el-2-trimestre-de-2020/webopd00-dataset/es/";
export const FUENTES_EMAL = ["euskadi-alquiler-territorios", "euskadi-alquiler-municipios"];
const TRIMESTRES = ["I", "II", "III", "IV"];
const columnas = (fila) => Object.fromEntries(fila.map(([ref, valor]) => [ref.replace(/\d+$/, ""), valor]));

const territorio = ({ A, B }) => A === "Euskadi" ? ["euskadi", A] : B && [B, B];
const zona = (longitud) => ({ B, C }) => new RegExp(`^\\d{${longitud}}$`).test(String(B)) && C && [B, C];
const municipio = ({ A, B }) => {
  if (!/^\d{4,5}$/.test(String(A)) || typeof B !== "string") return null;
  const codigo = String(A).padStart(5, "0");
  if (codigo === "48036") {
    const anterior = B.endsWith("(2)");
    return [anterior ? "48036-con-usansolo" : codigo, anterior ? "Galdakao con Usansolo" : "Galdakao sin Usansolo"];
  }
  return [codigo, B];
};

function leeHoja(filas, identifica, metrica) {
  if (!filas?.[0]?.[0]?.[1]?.includes("según trimestre de inicio del contrato")) {
    throw new Error("Falta una tabla trimestral de contratos iniciados de la EMAL");
  }
  const anos = columnas(filas[1]);
  const periodos = new Map();
  let ano;
  for (const [col, etiqueta] of Object.entries(columnas(filas[2]))) {
    if (anos[col] != null) ano = Number(anos[col]);
    const trimestre = TRIMESTRES.indexOf(etiqueta) + 1;
    if (trimestre && Number.isInteger(ano)) periodos.set(col, `${ano}-Q${trimestre}`);
  }
  const fechas = [...periodos.values()];
  if (!fechas.length || fechas.some((p, i) => p !== `${2016 + Math.floor(i / 4)}-Q${i % 4 + 1}`)) {
    throw new Error("Los trimestres de la EMAL no son consecutivos desde 2016");
  }
  const lugares = new Map();
  for (const fila of filas.slice(3).map(columnas)) {
    const lugar = identifica(fila);
    if (!lugar) continue;
    const [id, nombre] = lugar;
    if (lugares.has(id)) throw new Error(`La EMAL repite ${nombre}`);
    const valores = [...periodos.keys()].map((col) => {
      const valor = fila[col];
      if (valor == null || valor === "-") return null;
      if (metrica === "contratos" && valor === "<5") return valor;
      if (Number.isFinite(valor) && valor >= 0 && (metrica === "renta" || Number.isInteger(valor))) return valor;
      throw new Error(`Valor inesperado en la EMAL: ${nombre}, ${col}: ${valor}`);
    });
    lugares.set(id, { nombre, valores });
  }
  const fecha = filas.flat().map(([, valor]) => typeof valor === "string" && valor.match(/contratos registrados a fecha (\d\d)\/(\d\d)\/(\d{4})/i)).find(Boolean);
  if (!fecha) throw new Error("Falta la fecha de registro de la EMAL");
  return { fechas, lugares, registro: `${fecha[3]}-${fecha[2]}-${fecha[1]}` };
}

export function tablasEmal(hojas, municipal) {
  const tablas = municipal
    ? [["municipios", "Municipios de más de 20.000 habitantes", "T1", municipio]]
    : [["territorios", "Territorios históricos y tamaños de municipio", "T1", territorio], ["areas", "Áreas funcionales", "T3", zona(2)], ["comarcas", "Comarcas", "T5", zona(4)]];
  return tablas.map(([id, titulo, hoja, identifica]) => {
    const contratos = leeHoja(hojas[`${hoja}.1`], identifica, "contratos");
    const renta = leeHoja(hojas[`${hoja}.2`], identifica, "renta");
    if (contratos.fechas.join() !== renta.fechas.join() || contratos.registro !== renta.registro ||
        !contratos.lugares.size || contratos.lugares.size !== renta.lugares.size ||
        [...contratos.lugares.keys()].some((codigo) => !renta.lugares.has(codigo))) {
      throw new Error(`Las tablas de contratos y renta no coinciden: ${titulo}`);
    }
    return {
      id, titulo, periodos: contratos.fechas, registro: contratos.registro,
      lugares: [...contratos.lugares].map(([codigo, { nombre, valores }]) => ({
        codigo, nombre, contratos: valores, renta: renta.lugares.get(codigo).valores,
      })),
    };
  });
}
