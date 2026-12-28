import { Suspense } from "react";
import { Link } from "react-router-dom";
import { lazyChart } from "@/lib/lazyChart";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardHeader } from "@/components/ui/Card";
import { Spinner, ErrorState } from "@/components/ui/States";
import { useEuroIndicator } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";
import { formatEuroPeriod, type EuroSeries } from "@/lib/api/eurostat";
import { EURO_GEOS, EURO_INDICATORS, type EuroIndicator } from "@/constants/euroIndicators";
import { pasaDePlazo } from "../../scripts/lista.mjs";

const EuroChart = lazyChart(() => import("@/components/charts/EuroChart"));

/** The last period with a figure. */
function lastOf(serie: EuroSeries | undefined): { value: number; period: string } | null {
  for (let i = (serie?.values.length ?? 0) - 1; i >= 0; i--) {
    const value = serie!.values[i];
    if (value != null) return { value, period: serie!.labels[i] };
  }
  return null;
}

function format(value: number, indicator: EuroIndicator): string {
  const nf = new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: indicator.decimals,
    maximumFractionDigits: indicator.decimals,
  });
  return `${nf.format(value)}${indicator.unit ? ` ${indicator.unit}` : ""}`;
}

function IndicatorCard({ indicator }: { indicator: EuroIndicator }) {
  const { data, isLoading, isError, error, refetch } = useEuroIndicator(indicator);
  // Spain's: the one the page is about. Eurostat can close a table and its chart just stops growing (OD-101).
  const period = lastOf(data?.[0])?.period;
  const late = period != null && pasaDePlazo(indicator.deadline, period, new Date().toISOString().slice(0, 10));

  return (
    <Card>
      <CardHeader title={indicator.title} subtitle={indicator.description} />

      {data && (
        <div className="mb-3 flex flex-wrap gap-4">
          {EURO_GEOS.map((geo, i) => {
            const v = lastOf(data[i])?.value;
            return (
              <div key={geo.code} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: `var(--sv-chart-${geo.color})` }} />
                <span className="text-sm text-muted">{geo.label}</span>
                <span className="text-lg leading-none text-foreground">
                  {v != null ? format(v, indicator) : "—"}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {isLoading && <Spinner label="Cargando serie de Eurostat…" />}
      {isError && <ErrorState message={(error as Error)?.message} onRetry={() => refetch()} />}
      {data && (
        <Suspense fallback={<Spinner />}>
          <EuroChart indicator={indicator} data={data} />
        </Suspense>
      )}

      <p className="mt-3 text-xs text-muted">
        {indicator.source}
        {period && (
          <>
            {" · Último dato: "}
            {formatEuroPeriod(period)}
          </>
        )}
        {late && <span className="sv-badge ml-2">Parada</span>}
      </p>
    </Card>
  );
}

export default function EuropaPage() {
  useDocumentMeta(
    "España frente a la UE: paro, inflación y PIB",
    "Paro, paro juvenil, inflación y PIB de España frente a la media de la Unión Europea, en las series de Eurostat, que se leen al abrir la página.",
  );

  return (
    <div>
      <PageHeader
        title="España y la Unión Europea"
        description="Comparativa de los principales indicadores de España frente a la media de la Unión Europea, con series obtenidas en directo de la API de Eurostat."
      >
          <a
            href="https://ec.europa.eu/eurostat"
            target="_blank"
            rel="noreferrer"
            className="sv-link sv-link--quiet text-sm font-medium text-accent"
          >
            Ver la fuente en Eurostat
          </a>
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-2">
        {EURO_INDICATORS.map((indicator) => (
          <IndicatorCard key={indicator.id} indicator={indicator} />
        ))}
      </div>

      <p className="mt-10 text-xs text-muted">
        Series obtenidas en directo desde la API de difusión de Eurostat (JSON-stat) y cacheadas
        localmente para acelerar visitas posteriores. Más series de España, del INE, en{" "}
        <Link to="/indicadores" className="sv-link">
          Indicadores
        </Link>
        .
      </p>
    </div>
  );
}
