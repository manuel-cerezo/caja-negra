import { PAGINAS_MAPA } from "@/lib/cajaSeo";
import { Link } from "react-router-dom";
import { RainTable } from "@/components/map/MapTable";
import { TablaPagina } from "@/components/map/TablaPagina";
import { Cifra, Cifras } from "@/components/ui/Cifra";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorState, Spinner } from "@/components/ui/States";
import { formatDate } from "@/lib/format";
import { useRainYear, useWeeklyRain } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";
import { formatMm, rainClass } from "@/lib/weeklyRain";

export default function LluviaPage() {
  useDocumentMeta(PAGINAS_MAPA.lluvia.titulo, PAGINAS_MAPA.lluvia.descripcion);
  const semana = useWeeklyRain();
  const ano = useRainYear();
  const falla = [semana, ano].find((q) => q.isError && !q.data);
  if (falla) return <ErrorState message={falla.error?.message} onRetry={() => falla.refetch()} />;
  if (!semana.data || !ano.data) return <Spinner label="Cargando la lluvia…" />;
  const { peninsula, start } = ano.data;
  const conNormal = semana.data.stations.filter((s) => rainClass(s) !== null);
  const menos = conNormal.filter((s) => rainClass(s) === "less").length;
  const [mas] = [...semana.data.stations].sort((a, b) => b.rain - a.rain);
  return (
    <div>
      <PageHeader title="Cuánto ha llovido" description={`Litros por metro cuadrado, frente a lo normal de estas fechas. Boletín del ${formatDate(semana.data.date)}.`} />
      <Cifras>
        {peninsula.rain !== null && (
          <Cifra
            valor={formatMm(peninsula.rain)}
            texto={`en la Península desde el ${formatDate(start)}`}
            nota={peninsula.normal !== null && `Lo normal son ${formatMm(peninsula.normal)}`}
          />
        )}
        <Cifra valor={formatMm(mas.rain)} texto={`en la última semana en ${mas.name}, donde más`} />
        <Cifra valor={String(menos)} unidad={`de ${conNormal.length}`} texto="estaciones con menos lluvia de lo normal en la semana" />
      </Cifras>
      <TablaPagina titulo="Estación a estación">
        <RainTable title="Lluvia de la semana por estaciones" />
      </TablaPagina>
      <p className="mt-6 max-w-2xl text-[15px] text-muted">
        La lluvia de cada zona desde octubre está en{" "}
        <Link to="/embalses" className="sv-link">
          Embalses
        </Link>
        .
      </p>
    </div>
  );
}
