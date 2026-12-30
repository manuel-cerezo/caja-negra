// Utilidades comunes para reducir en memoria y leer CSV de viviendas de uso turístico por municipio
// (OD-138 Comunitat Valenciana y OD-139 Andalucía). Ninguna columna identificativa llega nunca a disco.

export const CABECERA_REDUCIDA = [
  "cod_provincia",
  "provincia",
  "cod_municipio",
  "municipio",
  "viviendas",
  "plazas",
  "sin_plazas",
];

export function exige(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje);
}

export function aTexto(bytes) {
  const texto = typeof bytes === "string" ? bytes : new TextDecoder("utf-8").decode(bytes);
  return texto.replace(/^\uFEFF/, "");
}

/**
 * Recorre un CSV fila a fila, sin tenerlas todas a la vez en memoria (OpenRTA pesa 70 MB).
 * Respeta las comillas dobles y falla al final si queda una sin cerrar.
 */
export function* recorrerCsv(texto, sep = ";") {
  let fila = [];
  let campo = "";
  let enComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (enComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else {
          enComillas = false;
        }
      } else {
        campo += c;
      }
    } else if (c === '"' && campo === "") {
      enComillas = true;
    } else if (c === sep) {
      fila.push(campo);
      campo = "";
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      fila.push(campo);
      if (fila.length > 1 || fila[0] !== "") yield fila;
      fila = [];
      campo = "";
    } else {
      campo += c;
    }
  }
  exige(!enComillas, "el CSV de viviendas turísticas está cortado (comilla sin cerrar)");
  if (campo !== "" || fila.length > 0) {
    fila.push(campo);
    if (fila.length > 1 || fila[0] !== "") yield fila;
  }
}

/** Todas las filas de un CSV pequeño. */
export const parsearCsv = (texto, sep) => [...recorrerCsv(texto, sep)];

export function escaparCsv(valor) {
  const texto = String(valor);
  return /[";\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

/** Serializa en orden estable el mapa de recuentos municipales al CSV reducido común. */
export function serializarVutReducido(porMunicipio) {
  const ordenados = [...porMunicipio.values()].sort(
    (a, b) =>
      a.codProvincia.localeCompare(b.codProvincia, undefined, { numeric: true }) ||
      a.codMunicipio.localeCompare(b.codMunicipio, undefined, { numeric: true }),
  );

  const lineas = [
    CABECERA_REDUCIDA.join(";"),
    ...ordenados.map((m) =>
      [m.codProvincia, m.provincia, m.codMunicipio, m.municipio, m.viviendas, m.plazas, m.sinPlazas]
        .map(escaparCsv)
        .join(";"),
    ),
  ];

  return Buffer.from(`${lineas.join("\n")}\n`, "utf8");
}

/** Lee el CSV reducido guardado por el grabador y valida su formato e integridad. */
export function leerVutReducido(bytes, { etiqueta, patronProvincia, patronMunicipio }) {
  const texto = aTexto(bytes);
  exige(texto.trim().length > 0, `el CSV reducido de viviendas turísticas ${etiqueta} está vacío`);
  const filas = parsearCsv(texto, ";");
  exige(filas.length >= 2, `el CSV reducido de viviendas turísticas ${etiqueta} no trae municipios`);

  const cabecera = filas[0].map((c) => c.trim());
  exige(
    cabecera.length === CABECERA_REDUCIDA.length && CABECERA_REDUCIDA.every((col, i) => cabecera[i] === col),
    `las columnas del CSV reducido de viviendas turísticas ${etiqueta} no coinciden`,
  );

  const vistos = new Set();
  const resultado = [];
  for (let i = 1; i < filas.length; i++) {
    const f = filas[i];
    exige(f.length === CABECERA_REDUCIDA.length, `fila ${i + 1} cortada en el CSV reducido ${etiqueta}`);
    const [codProvincia, provincia, codMunicipio, municipio, vivTxt, plTxt, sinTxt] = f.map((x) => x.trim());
    exige(patronProvincia.test(codProvincia) && provincia, `provincia no válida en la fila ${i + 1}`);
    exige(patronMunicipio.test(codMunicipio) && municipio, `municipio no válido en la fila ${i + 1}`);
    exige(/^\d+$/.test(vivTxt) && /^\d+$/.test(plTxt) && /^\d+$/.test(sinTxt), `recuento no válido en la fila ${i + 1}`);
    const viviendas = Number(vivTxt);
    const plazas = Number(plTxt);
    const sinPlazas = Number(sinTxt);
    exige(viviendas > 0 && sinPlazas <= viviendas, `recuento incoherente en la fila ${i + 1}`);
    const clave = `${codProvincia}-${codMunicipio}`;
    exige(!vistos.has(clave), `municipio repetido (${clave}) en el CSV reducido ${etiqueta}`);
    vistos.add(clave);
    resultado.push({ codProvincia, provincia, codMunicipio, municipio, viviendas, plazas, sinPlazas });
  }
  return resultado;
}
