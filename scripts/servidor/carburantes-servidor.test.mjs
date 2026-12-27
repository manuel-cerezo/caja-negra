import { describe, expect, it } from "vitest";
import { balance, faltanLosDeHoy, leerVariable } from "./carburantes-servidor.mjs";

describe("leerVariable", () => {
  it("lee la línea con y sin export, y con y sin comillas", () => {
    expect(leerVariable("export NODE_AUTH_TOKEN=abc\n", "NODE_AUTH_TOKEN")).toBe("abc");
    expect(leerVariable("# nota\r\nOTRA=1\r\n  NODE_AUTH_TOKEN='a=b'\r\n", "NODE_AUTH_TOKEN")).toBe("a=b");
    expect(leerVariable('NODE_AUTH_TOKEN="abc"', "NODE_AUTH_TOKEN")).toBe("abc");
  });

  it("da null si no está, está vacía o está comentada", () => {
    expect(leerVariable("", "NODE_AUTH_TOKEN")).toBeNull();
    expect(leerVariable("export NODE_AUTH_TOKEN=\n", "NODE_AUTH_TOKEN")).toBeNull();
    expect(leerVariable("#NODE_AUTH_TOKEN=abc\nMI_NODE_AUTH_TOKEN=x", "NODE_AUTH_TOKEN")).toBeNull();
  });
});

describe("faltanLosDeHoy", () => {
  it("solo hay que pedirlos si los publicados son de otro día", () => {
    expect(faltanLosDeHoy({ date: "2026-12-26" }, "2026-12-27")).toBe(true);
    expect(faltanLosDeHoy({ date: "2026-12-27" }, "2026-12-27")).toBe(false);
  });
});

describe("balance", () => {
  const dias = (...dates) => ({ dates });

  it("con los precios de hoy, el commit lleva su fecha y no hay fallo", () => {
    expect(balance({ date: "2026-12-27" }, dias("2026-12-25", "2026-12-26", "2026-12-27"), "2026-12-27")).toEqual({
      fallo: null,
      mensaje: "data(carburantes): precios del 2026-12-27 (OD-53)",
      huecos: [],
      recientes: [],
    });
  });

  it("sin los de hoy, el commit es del histórico y la ejecución falla", () => {
    const { fallo, mensaje, huecos } = balance({ date: "2026-12-24" }, dias("2026-12-24", "2026-12-25", "2026-12-26"), "2026-12-27");
    expect(fallo).toMatch(/2026-12-27.*2026-12-24/);
    expect(mensaje).toBe("data(carburantes): histórico hasta el 2026-12-26 (OD-53)");
    // Hoy no es un hueco: el histórico del Ministerio llega hasta ayer.
    expect(huecos).toEqual([]);
  });

  it("cuenta todos los huecos, pero solo son recientes los de los siete días hasta ayer", () => {
    const { huecos, recientes } = balance({ date: "2026-12-27" }, dias("2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-26", "2026-12-27"), "2026-12-27");
    expect(huecos).toEqual(["2026-12-19", "2026-12-20", "2026-12-25"]);
    expect(recientes).toEqual(["2026-12-20", "2026-12-25"]);
  });
});
