import { useMemo } from "react";
import EChart from "@/components/charts/EChart";
import { chartTheme, timeSeriesOption, type SeriesColor } from "@/components/charts/options";
import type { GraficoPagina } from "@/lib/api/caja";
import { formatEuroPeriod } from "@/lib/api/eurostat";
import { fechaCorta } from "@/lib/format";
import { useTheme } from "@/lib/useTheme";

/** «2026-12-22» → «22 dic 2026»; los demás periodos, como en el resto de la web. */
export const periodo = (p: string) =>
  /^\d{4}-\d\d-\d\d$/.test(p) ? fechaCorta(p) : formatEuroPeriod(p);

/** Un gráfico de líneas de una página de la caja negra. La primera serie es la de la página: va en el acento. */
export default function GraficoCaja({ grafico }: { grafico: GraficoPagina }) {
  const { theme } = useTheme();
  const option = useMemo(() => {
    const t = chartTheme();
    const colores = [t.accent, t.other, ...([1, 3, 4] as SeriesColor[]).map((c) => t.series[c])];
    const eje = grafico.ejeAnual ? {
      labelWhen: (i: number) => grafico.periodos[i].endsWith("-01") || i === grafico.periodos.length - 1,
      axisLabel: (etiqueta: string) => etiqueta.replace(/^ene /, ""),
    } : {};
    return timeSeriesOption(
      grafico.periodos.map(periodo),
      grafico.series.map((s, i) => ({ name: s.nombre, values: s.valores, color: grafico.series.length > 2 ? [t.accent, t.series[1], t.series[3], t.other][i] ?? colores[i] : colores[i] })),
      t,
      { unit: grafico.unidad, decimals: grafico.decimales, fromZero: grafico.desdeCero, smooth: false, gaps: true, zoom: grafico.periodos.length > 60, zoomStart: grafico.periodos.length > 400 ? 60 : 0, ...eje },
    );
  }, [grafico, theme]);
  return <EChart option={option} height={grafico.periodos.length > 60 ? 340 : 300} ariaLabel={`${grafico.titulo}. ${grafico.nota}`} />;
}
