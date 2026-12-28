import { PAGINAS_MAPA } from "@/lib/cajaSeo";
import { RiverTable } from "@/components/map/MapTable";
import { TablaPagina } from "@/components/map/TablaPagina";
import { Cifra, Cifras } from "@/components/ui/Cifra";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorState, Spinner } from "@/components/ui/States";
import { formatDate } from "@/lib/format";
import { useRiverFlow } from "@/lib/queries";
import { formatFlow } from "@/lib/riverFlow";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

export default function RiosPage() {
  useDocumentMeta(PAGINAS_MAPA.rios.titulo, PAGINAS_MAPA.rios.descripcion);
  const { data, isError, error, refetch } = useRiverFlow();
  if (!data) return isError ? <ErrorState message={error.message} onRetry={() => refetch()} /> : <Spinner label="Cargando los ríos…" />;
  const con = data.stations.filter((s) => s.flow !== null && s.normal !== null);
  const menos = con.filter((s) => s.flow! < s.normal!).length;
  const mitad = con.filter((s) => s.flow! < s.normal! / 2).length;
  const [mas] = data.stations.filter((s) => s.flow !== null).sort((a, b) => b.flow! - a.flow!);
  return (
    <div>
      <PageHeader title="Cuánta agua llevan los ríos" description={`El caudal en cada estación, frente a lo normal de estas fechas. Boletín del ${formatDate(data.date)}.`} />
      <Cifras>
        <Cifra valor={String(menos)} unidad={`de ${con.length}`} texto="puntos con menos agua de lo normal" />
        <Cifra valor={String(mitad)} unidad={`de ${con.length}`} texto="con menos de la mitad de lo normal" />
        {mas && <Cifra valor={formatFlow(mas.flow!)} texto={`lleva el ${mas.river} en ${mas.place}, donde más`} />}
      </Cifras>
      <TablaPagina titulo="Estación a estación">
        <RiverTable title="Caudal de los ríos por estaciones" />
      </TablaPagina>
    </div>
  );
}
