import { cambioTextos } from "@/lib/cajaSeo";
import { Link, useParams } from "react-router-dom";
import { Aviso, Errata } from "@/components/caja/Errata";
import { ErrorState, Spinner } from "@/components/ui/States";
import type { Cambio, DetalleNoche } from "@/lib/api/caja";
import { CAMBIOS_PATH, cambioPath, cuenta, deQue, fuente, LICENCIAS, mayuscula, numero, type Fuente } from "@/lib/caja";
import { formatDate } from "@/lib/format";
import { useNoche } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";
import NotFoundPage from "@/pages/NotFoundPage";

type Detalle = DetalleNoche["fuentes"][string];

export default function CambioPage() {
  const { noche = "", fuente: id = "" } = useParams();
  const { data, isError, error, refetch } = useNoche(noche);
  const f = fuente(id);
  const detalle = data?.fuentes[id];
  if (!f || (data && !detalle) || (isError && "status" in error && error.status === 404)) return <NotFoundPage />;
  if (data && detalle) return <Contenido f={f} noche={data} detalle={detalle} />;
  if (isError) return <ErrorState message={error.message} onRetry={() => refetch()} />;
  return <Spinner label="Cargando el cambio…" />;
}

function Contenido({ f, noche, detalle }: { f: Fuente; noche: DetalleNoche; detalle: Detalle }) {
  const [principal] = detalle.cambios;
  const { titulo, descripcion } = cambioTextos(principal, f.id, noche.noche);
  useDocumentMeta(titulo, descripcion, { canonical: cambioPath({ noche: noche.noche, id: f.id }) });
  const avisadas = detalle.cambios.filter((c) => c.avisada).length;
  const sabeAviso = detalle.cambios.some((c) => c.avisada !== undefined);
  return (
    <div className="pagina pagina--junta">
      <section className="grid gap-3">
        <nav className="sv-breadcrumb" aria-label="Migas de pan">
          <ol className="sv-breadcrumb__list">
            <li className="sv-breadcrumb__item">
              <Link className="sv-breadcrumb__link" to="/">
                Portada
              </Link>
            </li>
            <li className="sv-breadcrumb__item">
              <Link className="sv-breadcrumb__link" to={CAMBIOS_PATH}>
                Cambios
              </Link>
            </li>
            <li className="sv-breadcrumb__item">
              <span className="sv-breadcrumb__current" aria-current="page">
                {f.nombre}
              </span>
            </li>
          </ol>
        </nav>
        <Errata cambio={principal} className="py-4 text-[clamp(2.125rem,8vw,5.25rem)] leading-[1.12]" />
        <h1 className="max-w-[24ch] text-[clamp(1.75rem,4.4vw,2.75rem)] leading-[1.1]">{mayuscula(deQue(principal, f.id))}</h1>
        <p className="max-w-[46rem] text-muted">
          {f.nombre}: {f.que.replace(/^./, (c) => c.toLowerCase())}.
          {detalle.n > 1 && ` Esa noche cambiaron ${numero(detalle.n)} cifras de esta fuente.`}
        </p>
      </section>

      <div className="con-ficha con-ficha--ancha">
        <div className="grid min-w-0 gap-12">
          {detalle.notas && (
            <section className="grid max-w-[42rem] gap-3">
              <h2 className="text-xl">Qué se ve</h2>
              {detalle.notas.map((nota) => (
                <p key={nota}>{nota}</p>
              ))}
            </section>
          )}
          <TablaCambios
            titulo={detalle.n > detalle.cambios.length ? `Las primeras ${detalle.cambios.length} cifras, de ${numero(detalle.n)}` : cuenta(detalle.n, "cifra que cambia", "cifras que cambian")}
            cambios={detalle.cambios}
            id={f.id}
          />
          {!!detalle.rellenadas?.length && (
            <TablaCambios titulo="Estaban en blanco y ya tienen dato (no cuentan como cambio)" cambios={detalle.rellenadas} id={f.id} />
          )}
        </div>
        <aside className="grid min-w-0 gap-6">
          <dl className="datos border-t border-foreground">
            <Fila que="La publica">{f.quien}</Fila>
            <Fila que="Antes">{noche.anterior ? "Lo que esta web tenía publicado" : `Lo que grabamos el ${formatDate(detalle.con ?? null)}`}</Fila>
            <Fila que="Ahora">{noche.anterior ? `La versión del ${formatDate(noche.noche)}` : `Lo que grabamos el ${formatDate(noche.noche)}`}</Fila>
            <Fila que="¿Avisado?">
              {!sabeAviso ? "No lo sabemos: la fuente no marca qué cifras son provisionales." : avisadas ? "Sí: la marcaba como provisional." : "No: no la marcaba como provisional."}
            </Fila>
            <Fila que="Cómo lo sabemos">
              {noche.anterior
                ? "Es de antes de grabar cada noche: sale del historial de esta web. El fichero original de entonces no lo tenemos."
                : "Tenemos guardados los dos ficheros, tal como llegaron."}
            </Fila>
            {detalle.huella && (
              <Fila que="Huella">
                <span className="break-all font-mono text-xs">{detalle.huella}</span>
              </Fila>
            )}
            {detalle.huellaAntes && (
              <Fila que="La de antes">
                <span className="break-all font-mono text-xs">{detalle.huellaAntes}</span>
              </Fila>
            )}
            <Fila que="Reutilizar">
              <a href={f.condiciones} target="_blank" rel="noreferrer" className="sv-link">
                {LICENCIAS[f.licencia]}
              </a>
            </Fila>
          </dl>
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <Link to={f.ruta} className="sv-link">
              Ver el dato
            </Link>
            <a href={detalle.enlace ?? f.enlace} target="_blank" rel="noreferrer" className="sv-link">
              Abrir el original
            </a>
          </p>
        </aside>
      </div>
    </div>
  );
}

/** Una cifra no se parte en dos líneas; lo que es un texto largo, sí. */
const corta = (v: string | null) => ((v ?? "").length < 20 ? "whitespace-nowrap" : "");

const Fila = ({ que, children }: { que: string; children: React.ReactNode }) => (
  <div>
    <dt>{que}</dt>
    <dd>{children}</dd>
  </div>
);

function TablaCambios({ titulo, cambios, id }: { titulo: string; cambios: Cambio[]; id: string }) {
  const conDif = cambios.some((c) => c.dif);
  const conAviso = new Set(cambios.map((c) => c.avisada)).size > 1;
  const con = (v: string | null, { unidad }: Cambio) => (v && unidad ? `${v} ${unidad}` : v);
  return (
    <section className="tabla sv-scrollbar--thin">
      <table className="sv-table">
        <caption className="sv-table__caption">{titulo}</caption>
        <thead>
          <tr>
            <th scope="col">Qué</th>
            <th scope="col" className="sv-table__num">
              Antes
            </th>
            <th scope="col" className="sv-table__num">
              Ahora
            </th>
            {conDif && (
              <th scope="col" className="sv-table__num">
                Cambio
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {cambios.map((c, i) => (
            <tr key={i}>
              <th scope="row" className="font-normal">
                {c.que ? mayuscula(deQue(c, id)) : mayuscula(c.periodo ?? deQue(c, id))} {conAviso && <Aviso avisada={c.avisada} />}
              </th>
              <td className={`sv-table__num ${corta(c.antes)}`}>{con(c.antes, c) ?? "en blanco"}</td>
              <td className={`sv-table__num ${corta(c.ahora)}`}>
                <mark>{con(c.ahora, c) ?? (c.tipo === "borrada" ? "en blanco" : "ya no sale")}</mark>
              </td>
              {conDif && <td className="sv-table__num">{c.dif}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
