import { expect, it } from "vitest";
import { leerXls } from "./xls.mjs";

/** Un .xls mínimo: la cabecera, una FAT, el directorio y el libro, que empieza en el sector 2. */
function xls(registros) {
  const reg = (tipo, d) => { const c = Buffer.alloc(4); c.writeUInt16LE(tipo, 0); c.writeUInt16LE(d.length, 2); return Buffer.concat([c, d]); };
  const libro = Buffer.concat([...registros.map(([t, d]) => reg(t, d)), Buffer.alloc(5000)]), n = Math.ceil(libro.length / 512);
  const cabecera = Buffer.alloc(512), fat = Buffer.alloc(512, 0xff), dir = Buffer.alloc(512);
  cabecera.writeUInt32BE(0xd0cf11e0, 0); cabecera.writeUInt16LE(9, 30); cabecera.writeUInt16LE(6, 32);
  cabecera.writeUInt32LE(1, 48); cabecera.writeUInt32LE(4096, 56); cabecera.writeUInt32LE(0xfffffffe, 60); cabecera.writeUInt32LE(0xfffffffe, 68);
  cabecera.fill(0xff, 76); cabecera.writeUInt32LE(0, 76);
  fat.writeUInt32LE(0xfffffffd, 0); fat.writeUInt32LE(0xfffffffe, 4);
  for (let i = 0; i < n; i++) fat.writeUInt32LE(i === n - 1 ? 0xfffffffe : i + 3, 8 + i * 4);
  [["Root Entry", 0xfffffffe, 0], ["Workbook", 2, libro.length]].forEach(([nombre, inicio, bytes], i) => {
    dir.write(nombre, i * 128, "utf16le"); dir.writeUInt16LE(nombre.length * 2 + 2, i * 128 + 64); dir.writeUInt32LE(inicio, i * 128 + 116); dir.writeUInt32LE(bytes, i * 128 + 120);
  });
  return Buffer.concat([cabecera, fat, dir, libro, Buffer.alloc(n * 512 - libro.length)]);
}
const u16 = (...v) => { const b = Buffer.alloc(v.length * 2); v.forEach((x, i) => b.writeUInt16LE(x & 0xffff, i * 2)); return b; };
const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x >>> 0, i * 4)); return b; };
const doble = (x) => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return b; };

it("lee textos partidos en dos trozos, números de las cuatro clases y resultados de fórmulas", () => {
  const texto = (t) => Buffer.concat([u16(t.length), Buffer.from([0]), Buffer.from(t, "latin1")]);
  const largo = Buffer.concat([u16(6), Buffer.from([0]), Buffer.from("Año", "latin1")]); // el resto, en el siguiente trozo y en utf16
  const antes = [
    [0x809, u16(0x600, 5, 0, 0)],
    [0x85, null],
    [0xfc, Buffer.concat([u32(2, 2), texto("Gasto"), largo])],
    [0x3c, Buffer.concat([Buffer.from([1]), Buffer.from("€24", "utf16le")])],
    [0x0a, Buffer.alloc(0)],
  ];
  const hoja = Buffer.concat([u32(0), Buffer.from([0, 0, 2, 0]), Buffer.from("T1")]);
  antes[1][1] = hoja;
  hoja.writeUInt32LE(antes.reduce((s, [, d]) => s + 4 + d.length, 0), 0);
  const r = leerXls(xls([...antes,
    [0x809, u16(0x600, 16, 0, 0)],
    [0xfd, Buffer.concat([u16(0, 0, 0), u32(0)])], [0xfd, Buffer.concat([u16(0, 2, 0), u32(1)])],
    [0x203, Buffer.concat([u16(1, 0, 0), doble(12.5)])],
    [0x27e, Buffer.concat([u16(1, 1, 0), u32((1234 << 2) | 3)])],
    [0xbd, Buffer.concat([u16(2, 0), u16(0), u32((7 << 2) | 2), u16(0), u32((-8 << 2) | 2), u16(1)])],
    [0x06, Buffer.concat([u16(2, 2, 0), doble(0.25), u16(0, 0, 0)])],
    [0x0a, Buffer.alloc(0)]]));
  expect(r).toEqual({ T1: [["Gasto", null, "Año€24"], [12.5, 12.34], [7, -8, 0.25]] });
});
it("dice que no cuando no es un .xls", () => expect(() => leerXls(Buffer.alloc(600))).toThrow(/no es un .xls/));
