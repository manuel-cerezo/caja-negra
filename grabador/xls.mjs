// Lee las hojas de un .xls antiguo (Excel 97-2003, BIFF8). Sanidad publica así el gasto sanitario. Solo valores:
// ni fórmulas, ni formatos. Devuelve { hoja: [[celda…]…] }, con huecos en null.

/** El fichero es un disco en miniatura: se busca dentro el flujo «Workbook». */
function flujo(b) {
  if (b.readUInt32BE(0) !== 0xd0cf11e0) throw new Error("no es un .xls");
  const sector = 1 << b.readUInt16LE(30), mini = 1 << b.readUInt16LE(32), corte = b.readUInt32LE(56);
  const FIN = 0xfffffffa, en = (s) => (s + 1) * sector;
  const difat = [];
  for (let i = 0; i < 109; i++) difat.push(b.readUInt32LE(76 + i * 4));
  for (let s = b.readUInt32LE(68), n = b.readUInt32LE(72); n > 0 && s < FIN; n--) {
    for (let i = 0; i < sector / 4 - 1; i++) difat.push(b.readUInt32LE(en(s) + i * 4));
    s = b.readUInt32LE(en(s) + sector - 4);
  }
  const fat = difat.filter((s) => s < FIN).flatMap((s) => Array.from({ length: sector / 4 }, (_, i) => b.readUInt32LE(en(s) + i * 4)));
  const cadena = (tabla, s) => { const l = []; while (s < FIN) { if (l.length > tabla.length) throw new Error("fichero .xls dañado"); l.push(s); s = tabla[s]; } return l; };
  const junta = (s) => Buffer.concat(cadena(fat, s).map((x) => b.subarray(en(x), en(x) + sector)));
  const carpeta = junta(b.readUInt32LE(48));
  const entradas = [];
  for (let i = 0; i + 128 <= carpeta.length; i += 128) {
    const largo = carpeta.readUInt16LE(i + 64);
    if (largo) entradas.push({ nombre: carpeta.toString("utf16le", i, i + largo - 2), inicio: carpeta.readUInt32LE(i + 116), bytes: carpeta.readUInt32LE(i + 120) });
  }
  const libro = entradas.find((e) => e.nombre === "Workbook");
  if (!libro) throw new Error("el .xls no trae un libro de Excel 97 o posterior");
  if (libro.bytes >= corte) return junta(libro.inicio).subarray(0, libro.bytes);
  const minis = junta(entradas[0].inicio), tabla = junta(b.readUInt32LE(60));
  const minifat = Array.from({ length: tabla.length / 4 }, (_, i) => tabla.readUInt32LE(i * 4));
  return Buffer.concat(cadena(minifat, libro.inicio).map((x) => minis.subarray(x * mini, (x + 1) * mini))).subarray(0, libro.bytes);
}

function* registros(b, desde = 0) {
  for (let i = desde; i + 4 <= b.length;) {
    const largo = b.readUInt16LE(i + 2);
    yield [b.readUInt16LE(i), b.subarray(i + 4, i + 4 + largo)];
    i += 4 + largo;
  }
}

/** Los textos del libro van juntos y partidos en trozos; al empezar otro trozo se repite cómo van escritos. */
function textos(trozos) {
  const lista = [];
  let t = 0, i = 8;
  const mas = () => { while (t < trozos.length && i >= trozos[t].length) { i -= trozos[t].length; t++; } };
  const byte = () => { mas(); return trozos[t][i++]; };
  const n16 = () => byte() | (byte() << 8), n32 = () => n16() + n16() * 65536;
  for (let quedan = trozos[0].readUInt32LE(4); quedan > 0; quedan--) {
    let largo = n16(), marca = byte();
    const partes = marca & 8 ? n16() : 0, extra = marca & 4 ? n32() : 0;
    let texto = "";
    while (largo > 0) {
      if (i >= trozos[t].length) { t++; i = 0; marca = trozos[t][i++]; }
      const ancho = marca & 1 ? 2 : 1, caben = Math.min(largo, Math.floor((trozos[t].length - i) / ancho));
      texto += trozos[t].toString(ancho === 2 ? "utf16le" : "latin1", i, i + caben * ancho);
      i += caben * ancho;
      largo -= caben;
    }
    i += partes * 4 + extra;
    lista.push(texto);
  }
  return lista;
}

const rk = (v) => {
  let n;
  if (v & 2) n = v >> 2;
  else { const b = Buffer.alloc(8); b.writeInt32LE(v & ~3, 4); n = b.readDoubleLE(0); }
  return v & 1 ? n / 100 : n;
};

export function leerXls(bytes) {
  const b = flujo(Buffer.from(bytes)), hojas = [], trozos = [];
  let enTextos = false;
  for (const [tipo, d] of registros(b)) {
    if (tipo === 0x85) hojas.push({ inicio: d.readUInt32LE(0), nombre: d.toString(d[7] & 1 ? "utf16le" : "latin1", 8, 8 + d[6] * (d[7] & 1 ? 2 : 1)) });
    if (tipo === 0xfc) { trozos.push(d); enTextos = true; } else if (tipo === 0x3c && enTextos) trozos.push(d); else enTextos = false;
    if (tipo === 0x0a) break;
  }
  const sst = trozos.length ? textos(trozos) : [];
  return Object.fromEntries(hojas.map(({ nombre, inicio }) => {
    const filas = [];
    const pon = (d, valor, columna = d.readUInt16LE(2)) => { const f = (filas[d.readUInt16LE(0)] ??= []); f[columna] = valor; };
    let formula = null;
    for (const [tipo, d] of registros(b, inicio)) {
      if (tipo === 0x0a) break;
      if (tipo === 0xfd) pon(d, sst[d.readUInt32LE(6)] ?? null);
      else if (tipo === 0x203) pon(d, d.readDoubleLE(6));
      else if (tipo === 0x27e) pon(d, rk(d.readInt32LE(6)));
      else if (tipo === 0xbd) for (let c = d.readUInt16LE(2), i = 4; i + 6 <= d.length - 2; c++, i += 6) pon(d, rk(d.readInt32LE(i + 2)), c);
      else if (tipo === 0x06) { if (d.readUInt16LE(12) === 0xffff) formula = d[6] === 0 ? d : null; else pon(d, d.readDoubleLE(6)); }
      else if (tipo === 0x207 && formula) { pon(formula, d.toString(d[2] & 1 ? "utf16le" : "latin1", 3)); formula = null; }
    }
    return [nombre, Array.from(filas, (f) => Array.from(f ?? [], (v) => v ?? null))];
  }));
}
