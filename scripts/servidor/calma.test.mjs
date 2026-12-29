import { describe, expect, it } from "vitest";
import { esperaCalma } from "./calma.mjs";

/** Un servidor con esas cargas, una por mirada; la última se queda. */
function servidor(...cargas) {
  const dormidos = [];
  const dicho = [];
  let i = 0;
  return {
    dormidos,
    dicho,
    ajustes: {
      limite: 5,
      minutos: 10,
      carga: () => cargas[Math.min(i, cargas.length - 1)],
      duerme: async (segundos) => {
        dormidos.push(segundos);
        i++;
      },
      log: (texto) => dicho.push(texto),
    },
  };
}

describe("esperaCalma", () => {
  it("con el servidor tranquilo sigue sin esperar ni decir nada", async () => {
    const { ajustes, dormidos, dicho } = servidor(4.9);
    expect(await esperaCalma(ajustes)).toBe(true);
    expect(dormidos).toEqual([]);
    expect(dicho).toEqual([]);
  });

  it("cargado, espera a que baje y sigue en cuanto baja", async () => {
    const { ajustes, dormidos, dicho } = servidor(12, 9, 4);
    expect(await esperaCalma(ajustes)).toBe(true);
    expect(dormidos).toHaveLength(2);
    expect(dicho).toEqual(["El servidor va cargado (12.0): espero a que baje de 5.0, hasta 10 minutos."]);
  });

  it("si no baja, al cumplirse el tope sigue igual y lo dice", async () => {
    const { ajustes, dormidos, dicho } = servidor(12);
    expect(await esperaCalma(ajustes)).toBe(false);
    expect(dormidos.reduce((a, b) => a + b)).toBe(600);
    expect(dicho.at(-1)).toBe("Sigue cargado (12.0): sigo igualmente.");
  });

  it("con 0 minutos no espera", async () => {
    const { ajustes, dormidos } = servidor(12);
    expect(await esperaCalma({ ...ajustes, minutos: 0 })).toBe(false);
    expect(dormidos).toEqual([]);
  });
});
