// Pruebas del extractor y validador de cuentas públicas de la Administración Central (OD-116).
// Todos los datos de estas pruebas son mínimos e INVENTADOS, no salen de ninguna fuente real.
import { describe, expect, it } from "vitest";
import {
  FUENTE_CUENTAS_PUBLICAS,
  leerCuentasPublicasGrabado,
  reducirCuentasPublicas,
  validarCuentasPublicas,
} from "./cuentas-publicas.mjs";

const esNumero = (centavos) => {
  const neg = centavos < 0;
  const abs = Math.abs(centavos);
  const entera = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}${entera},${String(abs % 100).padStart(2, "0")}`;
};

/** Respuesta sintética con la forma del portal ARES y 25 meses inventados (2025-01 a 2027-01). */
function respuestaInventada({ meses = 25, desdeEnero = true } = {}) {
  const datos = [];
  let ano = 2025, mes = 1;
  if (!desdeEnero) { mes = 2; }
  let acumIng = 0, acumGas = 0;
  const periodos = [];
  let anteriorMes = 0;
  for (let i = 0; i < meses; i++) {
    if (mes === 1 || i === 0) { acumIng = 0; acumGas = 0; }
    // Cifras mensuales inventadas, en millones de euros enteros.
    const ing = 1000 + (mes - 1) * 50 + (ano - 2025) * 100;
    const gas = 1200 + (mes - 1) * 60 + (ano - 2025) * 100;
    acumIng += ing; acumGas += gas;
    // El formato real mezcla meses con y sin cero delante: aquí también.
    const periodo = ano >= 2026 && mes >= 5 ? `${String(mes).padStart(2, "0")}/${ano}` : `${mes}/${ano}`;
    const fila = (codVariable, valor) => ({
      administracion: "S.1311", administracionDescripcion: "Administración Central",
      codMateria: "CNFRE2024", nombreMateria: "CNFRE2024 Cuentas No Financieras. Revisión Estadística 2024(SEC2010)",
      periodicidad: "M", unidad: "EUROS", periodo, codVariable, valor: esNumero(valor),
    });
    datos.push(
      fila("TR", acumIng * 100),
      fila("TE", acumGas * 100),
      fila("B.9", (acumIng - acumGas) * 100),
      // Otra administración y otra variable que el extractor debe ignorar.
      { ...fila("TR", 99999900), administracion: "S.1311-1", administracionDescripcion: "Estado" },
      { ...fila("TR", 88888800), administracion: "S.1314", administracionDescripcion: "Seguridad Social" },
      fila("D.41r", 123400),
    );
    periodos.push(`${ano}-${String(mes).padStart(2, "0")}`);
    anteriorMes = mes;
    mes++;
    if (mes > 12) { mes = 1; ano++; }
  }
  return {
    periodos,
    bloques: [
      { nombre: "(% sobre PIB)", descripcion: "Datos mensuales (% sobre PIB)", datos: [] },
      { nombre: "CN(Millones de Euros)", descripcion: "Datos mensuales (Millones de Euros)", datos },
      { nombre: "Tabla.", descripcion: "Datos mensuales. Tabla.", datos: [] },
    ],
  };
}

const cifrasPorPeriodo = (datos) => {
  const por = new Map();
  for (const r of datos) if (r.administracion === "S.1311" && ["TR", "TE", "B.9"].includes(r.codVariable)) {
    if (!por.has(r.periodo)) por.set(r.periodo, {});
    por.get(r.periodo)[r.codVariable] = r;
  }
  return por;
};

describe("cuentas públicas: extracto en memoria (datos inventados)", () => {
  it("reduce a la Administración Central, conserva los acumulados y es estable si cambia el orden", () => {
    const { bloques, periodos } = respuestaInventada();
    const extracto = reducirCuentasPublicas(JSON.stringify(bloques));
    const dato = leerCuentasPublicasGrabado(Buffer.from(extracto));
    expect(dato).toMatchObject({
      fuente: FUENTE_CUENTAS_PUBLICAS,
      materiaCodigo: "CNFRE2024",
      sector: "S.1311",
      sectorNombre: "Administración Central",
      unidad: "millones de euros",
      acumuladoDesdeEnero: true,
    });
    expect(dato.meses.map((m) => m.periodo)).toEqual(periodos);
    expect(dato.meses[0]).toEqual({ periodo: "2025-01", ingresos: 1000, gastos: 1200, saldo: -200 });
    // El año nuevo vuelve a empezar en enero y el saldo publicado cuadra.
    expect(dato.meses.at(-1)).toEqual({ periodo: "2027-01", ingresos: 1200, gastos: 1400, saldo: -200 });
    // Mismo contenido en otro orden de filas: mismos bytes.
    const otro = JSON.parse(JSON.stringify(bloques));
    otro[1].datos.reverse();
    expect(reducirCuentasPublicas(JSON.stringify(otro))).toBe(extracto);
    // Sin fecha de descarga ni campos de la respuesta original.
    expect(extracto).not.toMatch(/observaciones|S\.1311-1|Seguridad Social|2027-0\d-\d\dT/);
  });

  it("falla si falta el bloque, cambia la materia, el sector o la unidad", () => {
    const malBloque = respuestaInventada();
    malBloque.bloques[1].nombre = "CN(Otra cosa)";
    expect(() => reducirCuentasPublicas(JSON.stringify(malBloque.bloques))).toThrow(/bloque de millones/);

    const malMateria = respuestaInventada();
    malMateria.bloques[1].datos[0].codMateria = "CNFRE2020";
    expect(() => reducirCuentasPublicas(JSON.stringify(malMateria.bloques))).toThrow(/materia/);

    const malSector = respuestaInventada();
    malSector.bloques[1].datos[0].administracionDescripcion = "Estado";
    expect(() => reducirCuentasPublicas(JSON.stringify(malSector.bloques))).toThrow(/sector/);

    const malUnidad = respuestaInventada();
    malUnidad.bloques[1].datos[0].unidad = "MILES";
    expect(() => reducirCuentasPublicas(JSON.stringify(malUnidad.bloques))).toThrow(/unidad/);

    const malPeriodicidad = respuestaInventada();
    malPeriodicidad.bloques[1].datos[0].periodicidad = "T";
    expect(() => reducirCuentasPublicas(JSON.stringify(malPeriodicidad.bloques))).toThrow(/mensual/);
  });

  it("falla si faltan filas, hay duplicados, el saldo no cuadra o la serie no sigue desde enero", () => {
    const faltaB9 = respuestaInventada();
    const iB9 = faltaB9.bloques[1].datos.findIndex((r) => r.administracion === "S.1311" && r.periodo === "2/2025" && r.codVariable === "B.9");
    faltaB9.bloques[1].datos.splice(iB9, 1);
    expect(() => reducirCuentasPublicas(JSON.stringify(faltaB9.bloques))).toThrow(/faltan cifras/);

    const duplicado = respuestaInventada();
    const fila = duplicado.bloques[1].datos.find((r) => r.administracion === "S.1311" && r.periodo === "3/2025" && r.codVariable === "TR");
    duplicado.bloques[1].datos.push({ ...fila });
    expect(() => reducirCuentasPublicas(JSON.stringify(duplicado.bloques))).toThrow(/repetida/);

    const descuadre = respuestaInventada();
    const b9 = descuadre.bloques[1].datos.find((r) => r.administracion === "S.1311" && r.periodo === "4/2025" && r.codVariable === "B.9");
    b9.valor = "0,00";
    expect(() => reducirCuentasPublicas(JSON.stringify(descuadre.bloques))).toThrow(/saldo no cuadra/);

    const sinMes = respuestaInventada();
    const iMes = sinMes.bloques[1].datos.findIndex((r) => r.administracion === "S.1311" && r.periodo === "6/2025");
    sinMes.bloques[1].datos.splice(iMes, 1); // quitamos solo una fila de ese mes: faltan cifras
    expect(() => reducirCuentasPublicas(JSON.stringify(sinMes.bloques))).toThrow(/faltan cifras/);

    const mesEntero = respuestaInventada();
    mesEntero.bloques[1].datos = mesEntero.bloques[1].datos.filter((r) => !(r.administracion === "S.1311" && r.periodo === "6/2025"));
    expect(() => reducirCuentasPublicas(JSON.stringify(mesEntero.bloques))).toThrow(/falta el mes 2025-06/);

    const sinEnero = respuestaInventada({ desdeEnero: false });
    expect(() => reducirCuentasPublicas(JSON.stringify(sinEnero.bloques))).toThrow(/no empieza en enero/);

    const corta = respuestaInventada({ meses: 12 });
    expect(() => reducirCuentasPublicas(JSON.stringify(corta.bloques))).toThrow(/faltan meses/);

    const mesNoPositivo = respuestaInventada();
    const por = cifrasPorPeriodo(mesNoPositivo.bloques[1].datos);
    const ene = por.get("1/2025"), feb = por.get("2/2025");
    // Febrero con el mismo acumulado que enero: el mes suelto daría cero, no es verosímil.
    feb.TR.valor = ene.TR.valor;
    feb.TE.valor = ene.TE.valor;
    feb["B.9"].valor = ene["B.9"].valor;
    expect(() => reducirCuentasPublicas(JSON.stringify(mesNoPositivo.bloques))).toThrow(/no es positiva/);
  });

  it("valida también un extracto grabado y falla si está incompleto o no cuadra", () => {
    const valido = JSON.parse(reducirCuentasPublicas(JSON.stringify(respuestaInventada().bloques)));
    expect(validarCuentasPublicas(valido)).toBe(valido);
    expect(() => validarCuentasPublicas({ ...valido, sector: "S.1314" })).toThrow(/Administración Central/);
    expect(() => validarCuentasPublicas({ ...valido, meses: valido.meses.map((m, i) => (i === 3 ? { ...m, saldo: 123 } : m)) })).toThrow(/saldo no cuadra/);
    expect(() => leerCuentasPublicasGrabado(Buffer.from('{"fuente":'))).toThrow("Cuentas públicas: grabación JSON incompleta");
  });
});
