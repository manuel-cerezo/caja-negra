import { CAMBIOS } from "@/lib/cajaSeo";
import { Caso } from "@/components/caja/Caso";
import { Seccion } from "@/components/caja/Seccion";
import { Traza } from "@/components/caja/Traza";
import { ErrorState, Spinner } from "@/components/ui/States";
import type { Cambios, Correccion, Noche } from "@/lib/api/caja";
import { CAMBIOS_PATH, cambioPath, cuenta, MARCAS, numero } from "@/lib/caja";
import { CAMBIOS_FEED_PATH } from "@/lib/cambiosFeed";
import { formatDate } from "@/lib/format";
import { periodText } from "@/lib/pagesSeo";
import { useCambios } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

export default function CambiosPage() {
  const { data, isError, error, refetch } = useCambios();
  useDocumentMeta(CAMBIOS.titulo, CAMBIOS.descripcion, { canonical: CAMBIOS_PATH });
  if (data) return <Contenido cambios={data} />;
  if (isError) return <ErrorState message={error.message} onRetry={() => refetch()} />;
  return <Spinner label="Cargando los cambios…" />;
}

function Contenido({ cambios }: { cambios: Cambios }) {
  const meses = new Map<string, Correccion[]>();
  for (const c of cambios.correcciones) meses.set(c.noche.slice(0, 7), [...(meses.get(c.noche.slice(0, 7)) ?? []), c]);
  const anteriores = cambios.correcciones.some((c) => c.anterior);
  return (
    <div className="pagina">
      <section className="grid gap-5">
        <h1 className="grande">Cambios</h1>
        <p className="nota">
          Cifras que ya estaban publicadas y después cambiaron. Lo normal es que se corrijan cuando llegan más datos: aquí solo apuntamos qué
          ponía y qué pone.
        </p>
        <p className="max-w-[42rem] text-sm text-muted">
          {cambios.cuantas === 1 ? "Llevamos una noche grabada" : `Llevamos ${numero(cambios.cuantas)} noches grabadas`}, desde el{" "}
          {formatDate(cambios.desde)}.{anteriores && " Los cambios de antes de ese día salen del historial de esta web."} También por{" "}
          <a href={CAMBIOS_FEED_PATH} className="sv-link">
            RSS
          </a>{" "}
          y en un fichero{" "}
          <a href="/data/cambios.json" download className="sv-link">
            (JSON)
          </a>
          .
        </p>
      </section>
      {[...meses].map(([mes, suyos]) => (
        <Seccion key={mes} titulo={periodText(mes).replace(/^./, (c) => c.toUpperCase())} cuenta={suyos.length}>
          {suyos.map((c) => (
            <Caso key={cambioPath(c)} correccion={c} />
          ))}
        </Seccion>
      ))}
      <Seccion id="noches" titulo="Noche a noche" cuenta={cambios.noches.length} meta="las últimas">
        <div className="pt-6">
          <Traza noche={cambios.noches[0]} />
        </div>
        <div className="mt-6 border-t border-border">
          {cambios.noches.map((n) => (
            <div key={n.noche} className="fila">
              <h3>{formatDate(n.noche)}</h3>
              <p>{resumenNoche(n)}</p>
            </div>
          ))}
        </div>
      </Seccion>
    </div>
  );
}

/** «1 fuente con cifras corregidas, 3 con datos nuevos, 1 sin respuesta y 45 iguales». */
function resumenNoche({ movidas, total, primera }: Noche): string {
  const son = (marca: string) => movidas.filter((m) => MARCAS[m.estado] === marca).length;
  if (primera) return `La primera noche. ${cuenta(total - son("sin-respuesta"), "fuente guardada", "fuentes guardadas")}: aún no había con qué comparar.`;
  const partes = [
    [son("corregida"), "con cifras corregidas"],
    [son("nuevo"), "con datos nuevos"],
    [son("sin-importancia"), "con cambios sin importancia"],
    [son("sin-respuesta"), "sin respuesta"],
    [total - movidas.length, "sin cambios"],
  ].flatMap(([n, que]) => (n ? [`${n} ${que}`] : []));
  return `De ${total} fuentes: ${partes.join(", ").replace(/, ([^,]*)$/, " y $1")}.`;
}
