// Lector pequeño de ficheros DBF (dBASE III/IV) y del ZIP de aforos de tráfico de Navarra (IDENA),
// sin dependencias fuera de fflate. Lo usan el comparador (grabador/lectores.mjs) y la página (/trafico-navarra).
import { unzipSync } from "fflate";

const utf8 = (b) => new TextDecoder().decode(b);
const cp1252 = (b) => new TextDecoder("windows-1252").decode(b);

/** Lee un DBF (dBASE III/IV) y devuelve { fecha, campos, filas }. Los registros borrados (*) se saltan. */
export function leerDbf(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 32) throw new Error("el DBF es demasiado corto");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const ano = 1900 + b[1], mes = String(b[2]).padStart(2, "0"), dia = String(b[3]).padStart(2, "0");
  const numRegistros = dv.getUint32(4, true);
  const tamCabecera = dv.getUint16(8, true);
  const tamRegistro = dv.getUint16(10, true);
  if (tamCabecera < 33 || tamRegistro < 2 || b.length < tamCabecera) throw new Error("cabecera DBF no válida");

  const campos = [];
  for (let p = 32; p + 32 <= tamCabecera && b[p] !== 0x0d; p += 32) {
    let fin = p;
    while (fin < p + 11 && b[fin] !== 0) fin++;
    const nombre = cp1252(b.subarray(p, fin)).trim();
    const tipo = String.fromCharCode(b[p + 11]);
    const longitud = b[p + 16];
    campos.push({ nombre, tipo, longitud });
  }
  if (!campos.length) throw new Error("el DBF no tiene columnas");

  const filas = [];
  for (let i = 0; i < numRegistros; i++) {
    const inicio = tamCabecera + i * tamRegistro;
    if (inicio + tamRegistro > b.length) break;
    if (b[inicio] === 0x2a) continue; // borrado
    const fila = {};
    let p = inicio + 1;
    for (const { nombre, tipo, longitud } of campos) {
      const texto = cp1252(b.subarray(p, p + longitud)).trim();
      p += longitud;
      if (tipo === "N" || tipo === "F") {
        if (texto === "") fila[nombre] = null;
        else {
          const n = Number(texto);
          fila[nombre] = Number.isFinite(n) ? n : null;
        }
      } else {
        fila[nombre] = texto;
      }
    }
    filas.push(fila);
  }
  return { fecha: `${ano}-${mes}-${dia}`, campos, filas };
}

/** Extrae la fecha de revisión del XML ISO 19115 que acompaña al shapefile de IDENA, si existe. */
function fechaDeXml(xml) {
  const rev = /<gco:Date>(\d{4}-\d{2}-\d{2})<\/gco:Date>[\s\S]{0,250}?codeListValue="revision"/i.exec(xml);
  if (rev) return rev[1];
  const stamp = /<gmd:dateStamp>[\s\S]{0,120}?<gco:Date(?:Time)?>(\d{4}-\d{2}-\d{2})/i.exec(xml);
  return stamp ? stamp[1] : null;
}

/** Descomprime el ZIP de IDENA y devuelve { filas, fechaDbf, fechaRevision }. */
export function leerAforoNavarra(zipBytes) {
  const archivos = unzipSync(zipBytes instanceof Uint8Array ? zipBytes : new Uint8Array(zipBytes));
  const nombres = Object.keys(archivos);
  const dbfNombre = nombres.find((n) => /INFRAE_Sym_AforoTrafico_DT\.dbf$/i.test(n)) ?? nombres.find((n) => /\.dbf$/i.test(n));
  if (!dbfNombre) throw new Error("el ZIP de Navarra no contiene ningún DBF");
  const { fecha, filas } = leerDbf(archivos[dbfNombre]);
  const xmlNombre = nombres.find((n) => /\.xml$/i.test(n));
  const fechaRevision = xmlNombre ? fechaDeXml(utf8(archivos[xmlNombre])) : null;
  return { filas, fechaDbf: fecha, fechaRevision };
}
