import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lista } from "../../scripts/lista.mjs";
import { INE_INDICATORS, MORTGAGE_INDICATORS } from "@/constants/ineIndicators";
import { matchRoutes } from "react-router-dom";
import { routes } from "@/routes";
import { grupos } from "./buscador";
import { sinAncla } from "./caja";

const datos = lista((name) => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8")));
const todos = grupos(datos);
const opciones = todos.flatMap((g) => g.opciones);

describe("lo que se puede buscar con Ctrl K", () => {
  it("están todos los gráficos de Indicadores y todos los datos, una vez cada uno", () => {
    const graficos = todos.find((g) => g.titulo === "Gráficos de Indicadores")!.opciones;
    expect(graficos).toHaveLength(INE_INDICATORS.length + MORTGAGE_INDICATORS.length);
    expect(new Set(opciones.map((o) => o.id)).size).toBe(opciones.length);
    const textos = opciones.map((o) => `${o.texto} ${o.claves}`).join("\n");
    for (const d of datos.temas.flatMap((t) => t.datos)) expect(textos, d.id).toContain(d.nombre);
  });

  it("los datos que se ven en Indicadores llevan su cifra y van a su gráfico", () => {
    const pib = opciones.find((o) => o.id === "grafico-pib")!;
    const dato = datos.temas.flatMap((t) => t.datos).find((d) => d.id === "pib")!;
    expect(pib).toMatchObject({ ruta: "/indicadores#pib", cifra: `${dato.cifra} %` });
    expect(opciones.some((o) => o.id === "dato-pib")).toBe(false);
  });

  it("los nombres de la calle llevan a datos que existen", () => {
    const con = (q: string) => opciones.filter((o) => o.claves.includes(q)).map((o) => o.id);
    expect(con("sepe")).toEqual(["dato-apuntados"]);
    expect(con("pantanos")).toEqual(["dato-embalses"]);
    expect(con("contaminación")).toEqual(["dato-calidad-aire", "dato-aire-cataluna", "dato-aire-euskadi"]);
  });

  it("cada opción lleva a una página que existe", () => {
    for (const { ruta, texto } of opciones) expect(matchRoutes(routes, sinAncla(ruta))?.at(-1)?.route.path, texto).not.toBe("*");
  });

  it("sin la lista, quedan las páginas y los gráficos", () => {
    expect(grupos().map((g) => g.titulo)).toEqual(["Páginas", "Gráficos de Indicadores"]);
  });
});
