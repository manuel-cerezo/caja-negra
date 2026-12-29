import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { lista } from "../../scripts/lista.mjs";
import type { Cambios } from "@/lib/api/caja";
import { CAPAS, titular } from "@/lib/caja";
import { PAGINAS_CAJA, TEXTOS } from "@/lib/cajaPaginas";
import { cambiosQuery, listaQuery, nocheQuery, paginaCajaQuery } from "@/lib/queries";
import { routes } from "@/routes";

const read = (file: string) => JSON.parse(readFileSync(`public/data/${file}`, "utf8"));
const cambios: Cambios = read("cambios.json");
const datos = lista((name) => read(`${name}.json`));

// jsdom no tiene scroll, y los gráficos necesitan un canvas.
vi.stubGlobal("scrollTo", vi.fn());
vi.mock("@/components/charts/EChart", () => ({ default: ({ ariaLabel }: { ariaLabel: string }) => <div role="img" aria-label={ariaLabel} /> }));

// El Request de Node no acepta la señal de jsdom, que el router pone en cada navegación.
const { Request: DeNode } = globalThis;
vi.stubGlobal("Request", function (url: string, { signal: _, ...init }: RequestInit = {}) {
  return new DeNode(url, init);
});

/** La web entera, con los ficheros de anoche ya cargados. */
function abre(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(listaQuery.queryKey, datos);
  client.setQueryData(cambiosQuery.queryKey, cambios);
  for (const { noche } of cambios.correcciones) client.setQueryData(nocheQuery(noche).queryKey, read(`cambios/${noche}.json`));
  for (const slug of PAGINAS_CAJA) client.setQueryData(paginaCajaQuery(slug).queryKey, read(`caja/${slug}.json`));
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return () => router.state.location.pathname;
}
// Por etiqueta: por papel, con cada cambio de la página se vuelve a recorrer entera.
const h1 = (name: string | RegExp) => screen.findByText(name, { selector: "h1" }, { timeout: 10_000 });
// Las páginas se descargan aparte. Antes de empezar, para que la primera prueba no pague lo que tardan.
beforeAll(() => Promise.all([import("./PortadaPage"), import("./DatosPage"), import("./CambioPage"), import("./PaginaCajaPage")]), 60_000);

describe("la portada", () => {
  it("dice qué cambió anoche, lo último que cambió y todos los datos", async () => {
    abre("/");
    await h1(titular(cambios.noches[0]));
    const [ultima] = cambios.correcciones;
    expect(screen.getByRole("main")).toHaveTextContent(`Antes ${ultima.principal.antes}`);
    // Los títulos, de una vez: por cada tema se volvía a recorrer la portada entera.
    const temas = [...document.querySelectorAll("h3")].map((e) => e.textContent);
    expect(temas).toEqual(expect.arrayContaining(["Indicadores", "Embalses", "España y la Unión Europea"]));
    for (const { tema } of datos.temas) expect(temas.filter((t) => new RegExp(`^${tema}\\s?\\d+$`).test(t!)), tema).toHaveLength(1);
  });

  it.each(Object.entries(CAPAS))("la dirección antigua del mapa ?capa=%s lleva a %s", async (capa, ruta) => {
    const donde = abre(`/?capa=${capa}`);
    await expect.poll(donde, { timeout: 5000 }).toBe(ruta);
  });

  it.each([["/embalses/provincia/cadiz", "/embalses"], ["/carburantes/cadiz", "/carburantes"], ["/paro/cadiz", "/paro"], ["/padron/cadiz", "/padron"]])(
    "la provincia aparcada %s lleva a %s, igual que en public/_redirects",
    async (ruta, destino) => {
      const donde = abre(ruta);
      await expect.poll(donde, { timeout: 5000 }).toBe(destino);
      const regla = readFileSync("public/_redirects", "utf8").split(/\r?\n/).find((l) => l.endsWith(`  ${destino}  302`));
      expect(regla?.split(/\s+/)[0]).toMatch(new RegExp(`^${ruta.replace(/cadiz$/, "")}(\\*|:provincia)$`));
    },
  );
});

describe("la lista de todos los datos", () => {
  it("los tiene todos, y se busca sin acentos y por quien los publica", async () => {
    abre("/datos");
    await h1(/datos/i);
    const main = screen.getByRole("main");
    const todos = datos.temas.flatMap((t) => t.datos);
    const textos = new Set([...main.querySelectorAll(".dato b")].map((e) => e.textContent));
    for (const d of todos) expect(textos, d.id).toContain(d.nombre);
    // De una vez: letra a letra se vuelve a pintar la lista entera en cada una.
    await userEvent.click(main.querySelector("input[type=search]")!);
    await userEvent.paste("euribor");
    const aire = todos.find((d) => d.id === "aire-euskadi")!;
    expect(within(main).queryByText(aire.nombre)).not.toBeInTheDocument();
    expect(within(main).getAllByText(todos.find((d) => d.id === "euribor")!.nombre).length).toBeGreaterThan(0);
  });
});

describe("un cambio", () => {
  it.each(cambios.correcciones.map((c) => [`/cambios/${c.noche}/${c.id}`, c] as const))("%s dice qué ponía y qué pone", async (ruta, c) => {
    abre(ruta);
    await screen.findByText(/./, { selector: "h1" }, { timeout: 10_000 });
    const main = screen.getByRole("main");
    if (c.principal.antes) expect(main).toHaveTextContent(c.principal.antes);
    expect(within(main).getByText("¿Avisado?")).toBeInTheDocument();
    expect(main.querySelector("table")).toBeVisible();
  });
});

it.each(PAGINAS_CAJA)("/%s se ve, con su tabla y su fuente", async (slug) => {
  abre(`/${slug}`);
  await h1(TEXTOS[slug].h1);
  const main = screen.getByRole("main");
  expect([...main.querySelectorAll("table")].some((t) => t.closest("details:not([open]), [hidden]") === null)).toBe(true);
  expect(within(main).getAllByText(/condiciones|original|reutilizar|citando/i, { selector: "a[href], a[href] *" }).length).toBeGreaterThan(0);
});
