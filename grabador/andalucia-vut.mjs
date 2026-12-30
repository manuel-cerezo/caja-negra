// Reducción en memoria y lectura de las viviendas de uso turístico de Andalucía (OpenRTA, OD-139).
// El fichero completo de OpenRTA trae una fila por establecimiento o servicio turístico, con dirección,
// titular, referencia catastral, código de registro y coordenadas. Al descargarlo se filtra en memoria
// por el tipo «Vivienda de uso turístico» (object_type_id = 46) y se reduce a recuentos por municipio;
// ninguna columna identificativa llega nunca a disco.
import { aTexto, exige, leerVutReducido, parsearCsv, serializarVutReducido } from "./vut.mjs";

const COLUMNAS_ORIGEN = [
  "ind_pub_open_rta",
  "municipalities",
  "municipality_id",
  "object_type_id",
  "objects_type_id",
  "province_id",
  "provinces",
  "tot_gen_places",
];

// OpenRTA exporta el CSV concatenando bloques de 10.000 filas; los bloques con subcampos de titular
// insertan 20 columnas opcionales antes de ind_pub_open_rta (92 columnas frente a 72), desplazando
// todas las columnas posteriores exactamente en +20 (o -20 si la cabecera trajera las 92).
const DESPLAZAMIENTO_BLOQUE = 20;
const TIPO_VUT_ID = "46";
const TIPO_VUT_NOMBRE = "Vivienda de uso turístico";

/** Normaliza identificadores enteros que OpenRTA escribe a veces con «.0» (por ejemplo «10.0» → «10»). */
function normalizarEntero(texto) {
  const limpio = texto.trim();
  if (/^\d+\.0$/.test(limpio)) return limpio.slice(0, -2);
  return limpio;
}

/**
 * Reduce en memoria el CSV completo de OpenRTA a un CSV agregado por municipio con solo recuentos
 * de viviendas de uso turístico (viviendas, plazas y viviendas sin dato de plazas).
 */
export function reducirViviendasTuristicasAndalucia(bytes, { minimoViviendas = 1 } = {}) {
  const texto = aTexto(bytes);
  exige(texto.trim().length > 0, "el CSV de OpenRTA está vacío");
  const filas = parsearCsv(texto, "|");
  exige(filas.length >= 2, "el CSV de OpenRTA no trae filas de datos");

  const cabecera = filas[0].map((c) => c.trim());
  const idx = Object.fromEntries(COLUMNAS_ORIGEN.map((col) => [col, cabecera.indexOf(col)]));
  const faltan = COLUMNAS_ORIGEN.filter((col) => idx[col] === -1);
  exige(faltan.length === 0, `han cambiado las columnas del CSV de OpenRTA (faltan: ${faltan.join(", ")})`);

  const ancho = cabecera.length;
  const porMunicipio = new Map();
  let totalViviendas = 0;

  for (let i = 1; i < filas.length; i++) {
    const f = filas[i];
    const desplazamiento = f.length - ancho;
    exige(
      desplazamiento === 0 || Math.abs(desplazamiento) === DESPLAZAMIENTO_BLOQUE,
      `fila ${i + 1} cortada o descolocada en el CSV de OpenRTA (${f.length} columnas en vez de ${ancho})`,
    );

    const col = (nombre) => {
      const pos = idx[nombre] + desplazamiento;
      exige(pos >= 0 && pos < f.length, `columnas descolocadas en la fila ${i + 1} del CSV de OpenRTA`);
      return f[pos];
    };

    // Comprobación de anclaje en cada fila: si el desplazamiento no cuadrara, fallan estas columnas.
    const pub = col("ind_pub_open_rta").trim();
    exige(pub === "S" || pub === "N", `indicador de publicación no válido en la fila ${i + 1} del CSV de OpenRTA`);

    const tipoId = normalizarEntero(col("object_type_id"));
    const tipoNombre = col("objects_type_id").trim();
    exige(/^\d+$/.test(tipoId) && tipoNombre, `tipo de alojamiento no válido en la fila ${i + 1} del CSV de OpenRTA`);

    if (tipoId !== TIPO_VUT_ID) {
      exige(
        tipoNombre !== TIPO_VUT_NOMBRE,
        `ha cambiado el código de «${TIPO_VUT_NOMBRE}» en la fila ${i + 1} del CSV de OpenRTA`,
      );
      continue;
    }
    exige(
      tipoNombre === TIPO_VUT_NOMBRE,
      `el código ${TIPO_VUT_ID} ya no corresponde a «${TIPO_VUT_NOMBRE}» en la fila ${i + 1} del CSV de OpenRTA`,
    );

    const codProvincia = normalizarEntero(col("province_id"));
    const provincia = col("provinces").trim();
    const codMunicipio = normalizarEntero(col("municipality_id"));
    const municipio = col("municipalities").trim();
    const plazasTxt = normalizarEntero(col("tot_gen_places"));

    exige(/^\d+$/.test(codProvincia) && provincia, `provincia no válida en la fila ${i + 1} del CSV de OpenRTA`);
    exige(/^\d+$/.test(codMunicipio) && municipio, `municipio no válido en la fila ${i + 1} del CSV de OpenRTA`);

    let plazas = 0;
    let sinPlaza = 0;
    if (plazasTxt === "") {
      sinPlaza = 1;
    } else {
      // El valor no se copia al mensaje: si las columnas bailan, podría ser una dirección y acabar en el registro.
      exige(/^\d+$/.test(plazasTxt), `plazas no válidas en la fila ${i + 1} del CSV de OpenRTA`);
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
    totalViviendas += 1;
  }

  exige(porMunicipio.size >= 1, "no se encontró ningún municipio con viviendas de uso turístico en OpenRTA");
  exige(
    totalViviendas >= minimoViviendas,
    `el CSV de OpenRTA parece incompleto o paginado a medias (${totalViviendas} viviendas frente al mínimo de ${minimoViviendas})`,
  );

  return serializarVutReducido(porMunicipio);
}

/** Lee el CSV reducido guardado por el grabador y valida su formato e integridad. */
export function leerViviendasTuristicasAndalucia(bytes) {
  return leerVutReducido(bytes, {
    etiqueta: "de Andalucía (OpenRTA)",
    patronProvincia: /^\d+$/,
    patronMunicipio: /^\d+$/,
  });
}
