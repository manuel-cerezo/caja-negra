import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeAll, describe, expect, it } from "vitest";
import { lista } from "../../../scripts/lista.mjs";
import { listaQuery } from "@/lib/queries";
import { Header } from "./Header";

const datos = lista((name) => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8")));

// jsdom no abre diálogos.
beforeAll(async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  Element.prototype.scrollIntoView = () => {};
  // Se descarga aparte: aquí, antes de contar el tiempo de cada prueba.
  await import("./Paleta");
  // Y se abre una vez en frío, que es lo que más tarda.
  abre();
  await userEvent.keyboard("{Control>}k{/Control}");
  await waitFor(() => expect(document.querySelector("dialog")).toHaveAttribute("open"), { timeout: 50_000 });
  cleanup();
}, 60_000);

const Donde = () => {
  const { pathname, hash } = useLocation();
  return <output>{pathname + hash}</output>;
};
function abre() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(listaQuery.queryKey, datos);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Header />
        <Donde />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const vistas = () => [...document.querySelectorAll<HTMLElement>("[role=option]:not([hidden]) .sv-palette__text")].map((e) => e.textContent);

describe("la cabecera", () => {
  it("lleva a Indicadores desde el menú", () => {
    abre();
    const menu = within(screen.getByRole("navigation", { name: "Principal" }));
    expect(menu.getByRole("link", { name: "Indicadores" })).toHaveAttribute("href", "/indicadores");
  });

  it.each(["{Control>}k{/Control}", "{Meta>}k{/Meta}"])("con %s se busca sin tildes, e Intro abre lo primero", async (atajo) => {
    abre();
    await userEvent.keyboard(atajo);
    await waitFor(() => expect(document.querySelector("dialog")).toHaveAttribute("open"));
    // De una vez: letra a letra se filtra en cada una.
    await userEvent.paste("inflacion (");
    expect(vistas()).toEqual(["Inflación (IPC)"]);
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("/indicadores#ipc");
    expect(document.querySelector("dialog")).not.toHaveAttribute("open");
  });

  it("el botón lo abre, y se vuelve a abrir vacío", async () => {
    abre();
    const boton = screen.getByRole("button", { name: "Buscar páginas y datos" });
    await userEvent.click(boton);
    await waitFor(() => expect(document.querySelector("dialog")).toHaveAttribute("open"));
    const campo = document.querySelector<HTMLInputElement>("dialog input")!;
    await userEvent.paste("zzz");
    expect(vistas()).toEqual([]);
    expect(document.querySelector<HTMLElement>(".sv-palette__empty")!.hidden).toBe(false);
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(document.querySelector("dialog")).not.toHaveAttribute("open");
    await userEvent.click(boton);
    expect(campo.value).toBe("");
    expect(vistas().length).toBeGreaterThan(60);
  });
});
