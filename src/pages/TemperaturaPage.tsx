import { PAGINAS_MAPA } from "@/lib/cajaSeo";
import { TemperatureTable } from "@/components/map/MapTable";
import { TablaPagina } from "@/components/map/TablaPagina";
import { Cifra, Cifras } from "@/components/ui/Cifra";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorState, Spinner } from "@/components/ui/States";
import { useWeeklyTemperature } from "@/lib/queries";
import { difference, formatDifference, formatTemp, temperatureWeek } from "@/lib/temperature";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

export default function TemperaturaPage() {
  useDocumentMeta(PAGINAS_MAPA.temperatura.titulo, PAGINAS_MAPA.temperatura.descripcion);
  const { data, isError, error, refetch } = useWeeklyTemperature();
  if (!data) return isError ? <ErrorState message={error.message} onRetry={() => refetch()} /> : <Spinner label="Cargando la temperatura…" />;
  const con = data.places.flatMap((p) => {
    const d = difference(p);
    return d === null || p.temp === null ? [] : [{ ...p, temp: p.temp, d }];
  });
  const media = con.reduce((s, p) => s + p.d, 0) / con.length;
  const orden = [...con].sort((a, b) => b.temp - a.temp);
  const [calor, frio] = [orden[0], orden.at(-1)];
  return (
    <div>
      <PageHeader title="La temperatura de la semana" description={`La media ${temperatureWeek(data)} en cada capital, frente a lo normal de esos días.`} />
      {calor && frio && (
        <Cifras>
          <Cifra valor={formatDifference(Math.round(media * 10) / 10)} texto={`frente a lo normal, de media en ${con.length} sitios`} />
          <Cifra valor={formatTemp(calor.temp)} texto={`en ${calor.name}, donde más calor`} />
          <Cifra valor={formatTemp(frio.temp)} texto={`en ${frio.name}, donde más frío`} />
        </Cifras>
      )}
      <TablaPagina titulo="Capital a capital">
        <TemperatureTable title="Temperatura de la semana por capitales" />
      </TablaPagina>
    </div>
  );
}
