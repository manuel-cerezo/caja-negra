import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Caso } from "@/components/caja/Caso";
import { Destacadas } from "@/components/caja/Destacadas";
import { Errata } from "@/components/caja/Errata";
import { Seccion } from "@/components/caja/Seccion";
import { Traza } from "@/components/caja/Traza";
import { ErrorState, Spinner } from "@/components/ui/States";
import type { Cambios, Dato, Lista, Movida, Noche } from "@/lib/api/caja";
import { cambioPath, CAMBIOS_PATH, CAPAS, COMO_PATH, cuandoFue, DATOS_PATH, deQue, diaDe, fuente, MARCAS, mayuscula, titular } from "@/lib/caja";
import { formatDate } from "@/lib/format";
import { useCambios, useLista } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

export default function PortadaPage() {
  const [params] = useSearchParams();
  const lista = useLista();
  const cambios = useCambios();
  useDocumentMeta("", undefined, { canonical: "/" });
  // El mapa está aparcado (OD-102): las direcciones de sus capas llevan a la página de cada dato.
  const capa = params.get("capa");
  if (capa) return <Navigate to={CAPAS[capa] ?? "/"} replace />;
  if (lista.data && cambios.data) return <Contenido lista={lista.data} cambios={cambios.data} />;
  const falla = [lista, cambios].find((q) => q.isError);
  if (falla) return <ErrorState message={falla.error?.message} onRetry={() => falla.refetch()} />;
  return <Spinner label="Cargando lo que cambió anoche…" />;
}

function Contenido({ lista, cambios }: { lista: Lista; cambios: Cambios }) {
  const [noche] = cambios.noches;
  const datos = lista.temas.flatMap((t) => t.datos);
  const paradas = datos.filter((d) => d.parada);
  return (
    <div className="pagina">
      <section className="noche">
        <p className="max-w-[46rem] text-[1.0625rem]">
          Los datos públicos de España, y lo que cambia en ellos cada noche.{" "}
          <span className="text-muted">Última revisión: {formatDate(noche.noche)}.</span>
        </p>
        <h1 className="titular">{titular(noche)}</h1>
        <Principal cambios={cambios} />
        <Traza noche={noche} />
      </section>

      <Movidas noche={noche} />

      <Seccion titulo="Para mirar con calma">
        <Destacadas lista={lista} />
      </Seccion>

      <Seccion
        id="datos"
        titulo="Todos los datos"
        cuenta={datos.length}
        meta={
          <Link to={DATOS_PATH} className="sv-link">
            Ver la lista entera
          </Link>
        }
      >
        {lista.temas.map(({ tema, datos }) => (
          <Link key={tema} to={`${DATOS_PATH}?tema=${encodeURIComponent(tema)}`} className="tema">
            <h3>
              {tema}
              <sup>{datos.length}</sup>
            </h3>
            <p>
              {(DESTACADAS[tema] ?? []).map(([rotulo, id]) => {
                const d = datos.find((x) => x.id === id);
                return (
                  d && (
                    <span key={id}>
                      {rotulo} <b>{conUnidad(d)}</b>
                    </span>
                  )
                );
              })}
            </p>
          </Link>
        ))}
      </Seccion>

      <Seccion
        id="cambios"
        titulo="Cifras que han cambiado"
        cuenta={cambios.correcciones.length}
        meta={
          <Link to={CAMBIOS_PATH} className="sv-link">
            Ver todas
          </Link>
        }
      >
        {cambios.correcciones.slice(0, 5).map((c) => (
          <Caso key={cambioPath(c)} correccion={c} />
        ))}
      </Seccion>

      {paradas.length > 0 && <Paradas datos={paradas} />}

      <section className="grid gap-3">
        <p className="nota">
          Cambiar una cifra es normal. Muchas salen como provisionales y se corrigen cuando llegan más datos. Aquí apuntamos qué ponía antes,
          qué pone ahora y si se avisó. El porqué solo lo sabe quien la publica.
        </p>
        <p className="max-w-[42rem] text-sm text-muted">
          Cada noche pedimos una vez cada fuente, guardamos la respuesta tal cual y la comparamos con la anterior. Si una noche fallamos, el
          hueco se queda a la vista.{" "}
          <Link to={COMO_PATH} className="sv-link">
            Cómo se hace
          </Link>
        </p>
      </section>
    </div>
  );
}

const conUnidad = ({ cifra, unidad }: Dato) => (unidad ? `${cifra} ${unidad}` : cifra);

/** Las cifras de cada tema en la portada. */
const DESTACADAS: Record<string, [string, string][]> = {
  "Precios y vivienda": [["Precios", "ipc"], ["gasolina", "gasolina"], ["euríbor", "euribor"]],
  Trabajo: [["Paro", "epa"], ["afiliados", "afiliados"]],
  Economía: [["PIB", "pib"], ["turistas en un mes", "turistas"]],
  "Población y muertes": [["Población", "poblacion"], ["defunciones en una semana", "defunciones"]],
  "Registro Civil": [["Nacimientos en un mes", "nacimientos"], ["matrimonios", "matrimonios"]],
  "Carretera y delitos": [["Muertos en carretera este año", "trafico"]],
  Sanidad: [["En lista de espera para operarse", "espera"]],
  Educación: [["Estudiantes universitarios", "universidades"]],
  Agua: [["Embalses", "embalses"], ["lluvia desde octubre", "lluvia"]],
  "Energía, tiempo y tierra": [["Electricidad renovable", "electricidad"], ["temperatura sobre lo normal", "temperatura"]],
  "Catálogo y elecciones": [["Conjuntos de datos públicos", "organismos"]],
};

/** Lo más importante que cambió anoche; o, si no cambió nada, lo último que lo hizo. */
function Principal({ cambios }: { cambios: Cambios }) {
  const [noche] = cambios.noches;
  const [ultima] = cambios.correcciones;
  if (!ultima) return null;
  const deAnoche = ultima.noche === noche.noche;
  const f = fuente(ultima.id);
  return (
    <div className="bajo">
      {!deAnoche && <p className="text-muted">Es lo más habitual. La última que cambió fue {diaDe(ultima.noche)}:</p>}
      <Errata cambio={ultima.principal} />
      <p className="max-w-[46rem] text-muted">
        {mayuscula(deQue(ultima.principal, ultima.id))}. Fuente: {f?.quien}.{" "}
        <Link to={cambioPath(ultima)} className="sv-link">
          {ultima.n > 1 ? `Ver las ${ultima.n} cifras` : "Ver el cambio"}
        </Link>
      </p>
    </div>
  );
}

function Movidas({ noche }: { noche: Noche }) {
  const { movidas, total } = noche;
  if (!movidas.length) return null;
  const iguales = total - movidas.length;
  return (
    <Seccion titulo={`Lo que se movió ${cuandoFue(noche.noche)}`} cuenta={movidas.length} meta={`las otras ${iguales} fuentes, igual`}>
      {movidas.map((m) => (
        <Fila key={m.id} movida={m} noche={noche.noche} />
      ))}
    </Seccion>
  );
}

function Fila({ movida, noche }: { movida: Movida; noche: string }) {
  const f = fuente(movida.id);
  if (!f) return null;
  return (
    <div className="fila fila--marca">
      <i className={`m-${MARCAS[movida.estado]}`} />
      <h3>
        <Link to={f.ruta} className="sv-link sv-link--quiet">
          {f.nombre}
        </Link>
      </h3>
      <p>
        {movida.texto}{" "}
        {movida.n && (
          <Link to={cambioPath({ noche, id: movida.id })} className="sv-link">
            {movida.n > 1 ? "Ver los cambios" : "Ver el cambio"}
          </Link>
        )}
      </p>
    </div>
  );
}

function Paradas({ datos }: { datos: Dato[] }) {
  return (
    <Seccion id="paradas" titulo="Paradas" cuenta={datos.length} meta="tardan más de lo normal">
      {datos.map(({ id, nombre, ruta, parada }) => (
        <div key={id} className="fila">
          <h3>
            <Link to={ruta} className="sv-link sv-link--quiet">
              {nombre}
            </Link>
          </h3>
          <p>
            Se quedó en <b className="font-medium">{parada!.desde}</b>. {parada!.porque}
          </p>
        </div>
      ))}
    </Seccion>
  );
}
