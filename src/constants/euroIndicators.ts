import type { SeriesColor } from "@/components/charts/options";

export interface EuroGeo {
  code: string;
  label: string;
  color: SeriesColor;
}

/** España vs. UE-27 across every Eurostat indicator. */
export const EURO_GEOS: EuroGeo[] = [
  { code: "ES", label: "España", color: 1 },
  { code: "EU27_2020", label: "UE-27", color: 4 },
];

export interface EuroIndicator {
  id: string;
  title: string;
  description: string;
  unit: string;
  decimals: number;
  dataset: string;
  /** Eurostat query params fixing every dimension except geo and time. */
  params: Record<string, string>;
  lastN: number;
  source: string;
  /** Its id in PLAZO (scripts/lista.mjs): how many days it can go without new data before it is late. */
  deadline: string;
}

/** Headline España-vs-UE indicators, all validated against the Eurostat API. */
export const EURO_INDICATORS: EuroIndicator[] = [
  {
    id: "paro",
    title: "Tasa de paro",
    description: "Tasa de desempleo mensual, ajustada estacionalmente, sobre población activa.",
    unit: "%",
    decimals: 1,
    dataset: "une_rt_m",
    params: { sex: "T", age: "TOTAL", unit: "PC_ACT", s_adj: "SA" },
    lastN: 60,
    source: "Eurostat, une_rt_m",
    deadline: "paro-ue",
  },
  {
    id: "paro-juvenil",
    title: "Paro juvenil (<25)",
    description: "Tasa de desempleo de menores de 25 años, ajustada estacionalmente.",
    unit: "%",
    decimals: 1,
    dataset: "une_rt_m",
    params: { sex: "T", age: "Y_LT25", unit: "PC_ACT", s_adj: "SA" },
    lastN: 60,
    source: "Eurostat, une_rt_m",
    deadline: "paro-ue",
  },
  {
    id: "inflacion",
    title: "Inflación (IPCA)",
    description: "Variación anual del Índice de Precios de Consumo Armonizado (IPCA / HICP).",
    unit: "%",
    decimals: 1,
    // Replaces prc_hicp_manr, which Eurostat closed with December 2025: new classification (ECOICOP 2)
    // and index with 2025 = 100. Before 2026 a few months differ by 0.1, only because of the rounding.
    dataset: "prc_hicp_minr",
    params: { coicop18: "TOTAL", unit: "RCH_A" },
    lastN: 60,
    source: "Eurostat, prc_hicp_minr (índice con base 2025 = 100)",
    deadline: "inflacion-ue",
  },
  {
    id: "pib",
    title: "PIB (variación anual)",
    description: "Crecimiento interanual del PIB en volumen, datos trimestrales ajustados.",
    unit: "%",
    decimals: 1,
    dataset: "namq_10_gdp",
    params: { na_item: "B1GQ", unit: "CLV_PCH_SM", s_adj: "SCA" },
    lastN: 40,
    source: "Eurostat, namq_10_gdp",
    deadline: "pib-ue",
  },
];
