import { PAGINAS_MAPA } from "@/lib/cajaSeo";
import { useState } from "react";
import { Historia } from "@/components/caja/Historia";
import { EarthquakeTable } from "@/components/map/MapTable";
import { TablaPagina } from "@/components/map/TablaPagina";
import { Cifra, Cifras } from "@/components/ui/Cifra";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorState, Spinner } from "@/components/ui/States";
import { track } from "@/lib/analytics";
import type { EarthquakeWindowDays } from "@/lib/api/terremotos";
import { numero } from "@/lib/caja";
import { formatMagnitude, formatQuakeTime, largestQuake, resolveWindow, windowOf } from "@/lib/earthquakes";
import { useEarthquakes } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

export default function TerremotosPage() {
  useDocumentMeta(PAGINAS_MAPA.terremotos.titulo, PAGINAS_MAPA.terremotos.descripcion);
  const [dias, setDias] = useState<EarthquakeWindowDays>(3);
  const { data, isError, error, refetch } = useEarthquakes();
  if (!data) return isError ? <ErrorState message={error.message} onRetry={() => refetch()} /> : <Spinner label="Cargando los terremotos…" />;
  const vistos = resolveWindow(data.windows, dias);
  const lista = windowOf(data, vistos)?.earthquakes ?? [];
  const mayor = largestQuake(lista);
  return (
    <div>
      <PageHeader title="Terremotos de los últimos días" description="En España y su entorno. Casi todos son tan pequeños que nadie los nota." />
      <Cifras>
        <Cifra valor={numero(lista.length)} texto={`terremotos en los últimos ${vistos ?? dias} días`} />
        {mayor && <Cifra valor={formatMagnitude(mayor.magnitude)} texto={`de magnitud el más fuerte, en ${mayor.place}`} nota={formatQuakeTime(mayor.time)} />}
        <Cifra valor={numero(lista.filter((q) => (q.magnitude ?? 0) >= 3).length)} texto="de magnitud 3 o más, que ya se suelen notar cerca" />
      </Cifras>
      <TablaPagina titulo="Uno a uno">
        <EarthquakeTable
          title="Terremotos de los últimos días"
          days={dias}
          onDaysChange={(d) => {
            setDias(d);
            track("quake_window_changed", { days: d });
          }}
        />
      </TablaPagina>
      <Historia cual="terremotos" />
    </div>
  );
}
