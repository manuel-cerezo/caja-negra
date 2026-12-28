import { PAGINAS_MAPA } from "@/lib/cajaSeo";
import { AirportTable } from "@/components/map/MapTable";
import { TablaPagina } from "@/components/map/TablaPagina";
import { Cifra, Cifras } from "@/components/ui/Cifra";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorState, Spinner } from "@/components/ui/States";
import { formatChange, formatMonth } from "@/lib/airports";
import { cuenta, numero } from "@/lib/caja";
import { useAirports } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

export default function AvionesPage() {
  useDocumentMeta(PAGINAS_MAPA.aviones.titulo, PAGINAS_MAPA.aviones.descripcion);
  const { data, isError, error, refetch } = useAirports();
  if (!data) return isError ? <ErrorState message={error.message} onRetry={() => refetch()} /> : <Spinner label="Cargando los aeropuertos…" />;
  const { total, airports, month, previousMonth } = data;
  const [mas] = [...airports].sort((a, b) => b.passengers - a.passengers);
  const suben = airports.filter((a) => a.change !== null && a.change > 0).length;
  return (
    <div>
      <PageHeader
        title="Pasajeros de avión"
        description={`Quien llega y quien sale en cada aeropuerto, en ${formatMonth(month)}. Es el último mes completo que da Eurostat.`}
      />
      <Cifras>
        <Cifra
          valor={numero(total.passengers)}
          texto={`pasajeros en ${cuenta(airports.length, "aeropuerto", "aeropuertos")}`}
          nota={total.change !== null && `${formatChange(total.change)} frente a ${formatMonth(previousMonth)}`}
        />
        <Cifra valor={numero(mas.passengers)} texto={`en ${mas.name}, el que más`} />
        <Cifra valor={String(suben)} unidad={`de ${airports.length}`} texto="aeropuertos con más gente que hace un año" />
      </Cifras>
      <TablaPagina titulo="Aeropuerto a aeropuerto">
        <AirportTable title="Pasajeros por aeropuerto" />
      </TablaPagina>
      <p className="mt-6 max-w-2xl text-[15px] text-muted">
        Quien hace escala o vuela entre dos aeropuertos españoles cuenta en los dos. No es el número de viajeros distintos.
      </p>
    </div>
  );
}
