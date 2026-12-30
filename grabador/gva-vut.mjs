// Reducción en memoria y lectura de las viviendas de uso turístico de la Comunitat Valenciana (OD-138).
// El fichero original de la Generalitat Valenciana trae una fila por vivienda, con dirección, nombre,
// signatura y referencia catastral. Al descargarlo se reduce en memoria a recuentos por municipio y
// solo se guarda ese agregado; ninguna columna identificativa llega nunca a disco.

const CABECERA_REDUCIDA = [
  "cod_provincia",
  "provincia",
  "cod_municipio",
  "municipio",
  "viviendas",
  "plazas",
  "sin_plazas",
];

const COLUMNAS_ORIGEN = ["cod_provincia", "provincia", "cod_municipio", "municipio", "plazas_totales"];

function exige(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje);
}

/** Parsea un CSV con separador `;` respetando comillas. Falla si queda una comilla sin cerrar (fichero cortado). */
function parsearCsv(texto, sep = ";") {
  const filas = [];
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
      if (fila.length > 1 || fila[0] !== "") filas.push(fila);
      fila = [];
      campo = "";
    } else {
      campo += c;
    }
  }
  exige(!enComillas, "el CSV de viviendas turísticas está cortado (comilla sin cerrar)");
  if (campo !== "" || fila.length > 0) {
    fila.push(campo);
    if (fila.length > 1 || fila[0] !== "") filas.push(fila);
  }
  return filas;
}

function escaparCsv(valor) {
  const texto = String(valor);
  return /[";\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

function aTexto(bytes) {
  const texto = typeof bytes === "string" ? bytes : new TextDecoder("utf-8").decode(bytes);
  return texto.replace(/^\uFEFF/, "");
}

/**
 * Reduce en memoria el CSV original de viviendas de uso turístico de la GVA a un CSV agregado
 * por municipio con solo recuentos (viviendas, plazas y viviendas sin dato de plazas).
 */
export function reducirViviendasTuristicasGva(bytes) {
  const texto = aTexto(bytes);
  exige(texto.trim().length > 0, "el CSV de viviendas turísticas de la GVA está vacío");
  const filas = parsearCsv(texto, ";");
  exige(filas.length >= 2, "el CSV de viviendas turísticas de la GVA no trae filas de datos");

  const cabecera = filas[0].map((c) => c.trim());
  const idx = Object.fromEntries(COLUMNAS_ORIGEN.map((col) => [col, cabecera.indexOf(col)]));
  const faltan = COLUMNAS_ORIGEN.filter((col) => idx[col] === -1);
  exige(faltan.length === 0, `han cambiado las columnas del CSV de la GVA (faltan: ${faltan.join(", ")})`);

  const ancho = cabecera.length;
  const porMunicipio = new Map();

  for (let i = 1; i < filas.length; i++) {
    const f = filas[i];
    exige(f.length === ancho, `fila ${i + 1} cortada o descolocada en el CSV de la GVA (${f.length} columnas en vez de ${ancho})`);
    const codProvincia = f[idx.cod_provincia].trim();
    const provincia = f[idx.provincia].trim();
    const codMunicipio = f[idx.cod_municipio].trim();
    const municipio = f[idx.municipio].trim();
    const plazasTxt = f[idx.plazas_totales].trim();

    exige(/^\d{2}$/.test(codProvincia) && provincia, `provincia no válida en la fila ${i + 1} del CSV de la GVA`);
    exige(/^\d{3}$/.test(codMunicipio) && municipio, `municipio no válido en la fila ${i + 1} del CSV de la GVA`);

    let plazas = 0;
    let sinPlaza = 0;
    if (plazasTxt === "") {
      sinPlaza = 1;
    } else {
      // El valor no se copia al mensaje: si las columnas bailan, podría ser una dirección y acabar en el registro.
      exige(/^\d+$/.test(plazasTxt), `plazas no válidas en la fila ${i + 1} del CSV de la GVA`);
      plazas = Number(plazasTxt);
    }

    const clave = `${codProvincia}-${codMunicipio}`;
    let acc = porMunicipio.get(clave);
    if (!acc) {
      acc = { codProvincia, provincia, codMunicipio, municipio, viviendas: 0, plazas: 0, sinPlazas: 0 };
      porMunicipio.set(clave, acc);
    }
    acc.viviendas += 1;
    acc.plazas += plazas;
    acc.sinPlazas += sinPlaza;
  }

  exige(porMunicipio.size >= 1, "no se encontró ningún municipio en el CSV de la GVA");

  const ordenados = [...porMunicipio.values()].sort(
    (a, b) => a.codProvincia.localeCompare(b.codProvincia) || a.codMunicipio.localeCompare(b.codMunicipio),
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
export function leerViviendasTuristicasGva(bytes) {
  const texto = aTexto(bytes);
  exige(texto.trim().length > 0, "el CSV reducido de viviendas turísticas de la GVA está vacío");
  const filas = parsearCsv(texto, ";");
  exige(filas.length >= 2, "el CSV reducido de viviendas turísticas de la GVA no trae municipios");

  const cabecera = filas[0].map((c) => c.trim());
  exige(
    cabecera.length === CABECERA_REDUCIDA.length && CABECERA_REDUCIDA.every((col, i) => cabecera[i] === col),
    "las columnas del CSV reducido de viviendas turísticas de la GVA no coinciden",
  );

  const vistos = new Set();
  const resultado = [];
  for (let i = 1; i < filas.length; i++) {
    const f = filas[i];
    exige(f.length === CABECERA_REDUCIDA.length, `fila ${i + 1} cortada en el CSV reducido de la GVA`);
    const [codProvincia, provincia, codMunicipio, municipio, vivTxt, plTxt, sinTxt] = f.map((x) => x.trim());
    exige(/^\d{2}$/.test(codProvincia) && provincia, `provincia no válida en la fila ${i + 1}`);
    exige(/^\d{3}$/.test(codMunicipio) && municipio, `municipio no válido en la fila ${i + 1}`);
    exige(/^\d+$/.test(vivTxt) && /^\d+$/.test(plTxt) && /^\d+$/.test(sinTxt), `recuento no válido en la fila ${i + 1}`);
    const viviendas = Number(vivTxt);
    const plazas = Number(plTxt);
    const sinPlazas = Number(sinTxt);
    exige(viviendas > 0 && sinPlazas <= viviendas, `recuento incoherente en la fila ${i + 1}`);
    const clave = `${codProvincia}-${codMunicipio}`;
    exige(!vistos.has(clave), `municipio repetido (${clave}) en el CSV reducido de la GVA`);
    vistos.add(clave);
    resultado.push({ codProvincia, provincia, codMunicipio, municipio, viviendas, plazas, sinPlazas });
  }
  return resultado;
}
