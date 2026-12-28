import { DATOS } from "@/lib/cajaSeo";
import { Link, useSearchParams } from "react-router-dom";
import { Linea } from "@/components/caja/Linea";
import { Seccion } from "@/components/caja/Seccion";
import { ErrorState, Spinner } from "@/components/ui/States";
import { track } from "@/lib/analytics";
import type { Cambios, Dato, Lista } from "@/lib/api/caja";
import { DATOS_PATH, DICE, estadoDeVarias, MARCAS, mayuscula } from "@/lib/caja";
import { normalize } from "@/lib/embalses";
import { useCambios, useLista } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";
import { useTrackSearch } from "@/lib/useTrackSearch";

export default function DatosPage() {
  const lista = useLista();
  const cambios = useCambios();
  useDocumentMeta(DATOS.titulo, DATOS.descripcion, { canonical: DATOS_PATH });
  if (lista.data && cambios.data) return <Contenido lista={lista.data} cambios={cambios.data} />;
  const falla = [lista, cambios].find((q) => q.isError);
  if (falla) return <ErrorState message={falla.error?.message} onRetry={() => falla.refetch()} />;
  return <Spinner label="Cargando todos los datos…" />;
}

function Contenido({ lista, cambios }: { lista: Lista; cambios: Cambios }) {
  const [params, setParams] = useSearchParams();
  const [tema, q, soloMovidos] = [params.get("tema") ?? "", params.get("q") ?? "", params.has("anoche")];
  const [noche] = cambios.noches;
  const total = lista.temas.reduce((n, t) => n + t.datos.length, 0);
  const palabras = normalize(q).split(/\s+/).filter(Boolean);
  const pasa = (d: Dato, suTema: string) =>
    (!tema || suTema === tema) &&
    (!soloMovidos || !["igual", null].includes(estadoDeVarias(noche, d.fuentes))) &&
    palabras.every((p) => normalize(`${d.nombre} ${d.que} ${d.quien} ${suTema}`).includes(p));
  const temas = lista.temas.map((t) => ({ ...t, datos: t.datos.filter((d) => pasa(d, t.tema)) })).filter((t) => t.datos.length);
  const cuantos = temas.reduce((n, t) => n + t.datos.length, 0);
  useTrackSearch("data_searched", q, cuantos);

  function pon(cambia: Record<string, string | null>) {
    const nuevos = new URLSearchParams(params);
    for (const [k, v] of Object.entries(cambia)) if (v) nuevos.set(k, v);
      else nuevos.delete(k);
    setParams(nuevos, { replace: true, preventScrollReset: true });
  }
  function filtra(cambia: Record<string, string | null>) {
    pon(cambia);
    track("data_filtered", { tema: "tema" in cambia ? cambia.tema || "todos" : tema || "todos", anoche: "anoche" in cambia ? Boolean(cambia.anoche) : soloMovidos });
  }

  return (
    <div className="pagina pagina--junta">
      <section className="grid gap-5">
        <h1 className="grande">Todos los datos</h1>
        <div className="sv-search sv-search--lg">
          <svg className="sv-search__icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" />
            <path d="m10.5 10.5 3 3" />
          </svg>
          <input
            className="sv-search__input"
            type="search"
            aria-label="Buscar un dato"
            placeholder="Paro, embalses, gasolina, INE…"
            autoComplete="off"
            value={q}
            onChange={(e) => pon({ q: e.target.value })}
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar">
          {["", ...lista.temas.map((t) => t.tema)].map((t) => (
            <button key={t} type="button" className="sv-chip" aria-pressed={tema === t} onClick={() => filtra({ tema: t })}>
              {t || "Todos"}
            </button>
          ))}
          <button type="button" className="sv-chip" aria-pressed={soloMovidos} onClick={() => filtra({ anoche: soloMovidos ? null : "1" })}>
            Se movió anoche
          </button>
        </div>
        <p className="text-sm text-muted" aria-live="polite">
          {cuantos === total ? `${total} datos, cada uno con su última cifra.` : cuantos === 1 ? "1 dato" : `${cuantos} datos`}
        </p>
      </section>

      {!cuantos && (
        <p className="nota">
          No hay ningún dato con eso.{" "}
          <button type="button" className="sv-link" onClick={() => pon({ q: null, tema: null, anoche: null })}>
            Ver todos
          </button>
          . Si buscas otra cosa, prueba en{" "}
          <Link to={`/datasets?q=${encodeURIComponent(q)}`} className="sv-link">
            el catálogo de datos.gob.es
          </Link>
          .
        </p>
      )}

      {temas.length > 0 && (
        <div className="grid gap-12">
          {temas.map(({ tema: t, datos }) => (
            <Seccion key={t} titulo={t} cuenta={datos.length}>
              {datos.map((d) => (
                <FilaDato key={d.id} dato={d} estado={estadoDeVarias(noche, d.fuentes)} />
              ))}
            </Seccion>
          ))}
        </div>
      )}
    </div>
  );
}

function FilaDato({ dato: d, estado }: { dato: Dato; estado: ReturnType<typeof estadoDeVarias> }) {
  const marca = estado && estado !== "igual" ? estado : null;
  return (
    <Link to={d.ruta} className="dato">
      <i className={`dato__marca ${marca ? `m-${MARCAS[marca]}` : ""}`} title={marca ? `Anoche ${DICE[marca]}` : undefined} />
      <span className="dato__que">
        <b>{d.nombre}</b>
        <span>{mayuscula(d.que)}</span>
      </span>
      <span className="dato__quien">{d.quien}</span>
      <span className="dato__linea">
        <Linea serie={d.serie} />
      </span>
      <span className="dato__cifra">
        {d.cifra}
        {d.unidad && <small> {d.unidad}</small>}
      </span>
      <span className="dato__fecha">{d.parada ? <span className="sv-badge">Parada: {d.parada.corto}</span> : d.fecha}</span>
    </Link>
  );
}
