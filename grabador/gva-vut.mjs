// Reducción en memoria y lectura de las viviendas de uso turístico de la Comunitat Valenciana (OD-138).
// El fichero original de la Generalitat Valenciana trae una fila por vivienda, con dirección, nombre,
// signatura y referencia catastral. Al descargarlo se reduce en memoria a recuentos por municipio y
// solo se guarda ese agregado; ninguna columna identificativa llega nunca a disco.
import { aTexto, exige, leerVutReducido, parsearCsv, serializarVutReducido } from "./vut.mjs";

const COLUMNAS_ORIGEN = ["cod_provincia", "provincia", "cod_municipio", "municipio", "plazas_totales"];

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
  return serializarVutReducido(porMunicipio);
}

/** Lee el CSV reducido guardado por el grabador y valida su formato e integridad. */
export function leerViviendasTuristicasGva(bytes) {
  return leerVutReducido(bytes, {
    etiqueta: "de la GVA",
    patronProvincia: /^\d{2}$/,
    patronMunicipio: /^\d{3}$/,
  });
}
