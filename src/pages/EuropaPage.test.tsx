import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLAZO } from "../../scripts/lista.mjs";
import { EURO_INDICATORS } from "@/constants/euroIndicators";
import { queryKeys } from "@/lib/queries";
import EuropaPage from "./EuropaPage";

vi.mock("@/components/charts/EuroChart", () => ({ default: () => <p>Gráfico</p> }));

/** The page on a given day, with the inflation of Spain and the EU up to `period`. */
function markup(period: string, today: string) {
  vi.useFakeTimers({ now: new Date(`${today}T12:00:00Z`) });
  const client = new QueryClient();
  client.setQueryData(queryKeys.euroIndicator("inflacion"), [
    { labels: ["2025-10", period, "2099-01"], values: [3.2, 4.1, null] },
    { labels: ["2025-10", period], values: [2.5, 3.7] },
  ]);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <EuropaPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("the tables of Eurostat", () => {
  it("asks the current table of inflation, with its new codes", () => {
    const inflation = EURO_INDICATORS.find((i) => i.id === "inflacion")!;
    expect(inflation.dataset).toBe("prc_hicp_minr");
    // The old `coicop=CP00` is not a dimension of this table.
    expect(inflation.params).toEqual({ coicop18: "TOTAL", unit: "RCH_A" });
  });

  it("cites the table of each indicator, and all have a deadline", () => {
    for (const { id, dataset, source, deadline } of EURO_INDICATORS) {
      expect(source, id).toMatch(new RegExp(`^Eurostat, ${dataset}\\b`));
      expect(PLAZO[deadline], id).toBeGreaterThan(0);
    }
  });
});

describe("the page of Spain and the EU", () => {
  afterEach(() => vi.useRealTimers());

  it("says the last period with a figure", () => {
    const html = markup("2026-11", "2026-12-28");
    expect(html).toContain("4,1 %");
    expect(html).toContain("3,7 %");
    expect(html).toContain("Eurostat, prc_hicp_minr (índice con base 2025 = 100) · Último dato: nov 2026");
    expect(html).not.toContain("Parada");
  });

  it("says that a series has stopped when it is later than usual", () => {
    expect(markup("2025-12", "2026-12-28")).toMatch(/Último dato: dic 2025<span class="sv-badge[^"]*">Parada/);
  });
});
