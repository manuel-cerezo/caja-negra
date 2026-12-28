import { COMO } from "@/lib/cajaSeo";
import { Link } from "react-router-dom";
import { Seccion } from "@/components/caja/Seccion";
import { CAMBIOS_PATH, COMO_PATH, DATOS_PATH, fuente, fuentes, LICENCIAS, mayuscula, TEMAS } from "@/lib/caja";
import { CAMBIOS_FEED_PATH } from "@/lib/cambiosFeed";
import { formatDate } from "@/lib/format";
import { useCambios } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

export default function ComoPage() {
  useDocumentMeta(COMO.titulo, COMO.descripcion, { canonical: COMO_PATH });
  const { data } = useCambios();
  return (
    <div className="pagina">
      <section className="grid gap-5">
        <h1 className="grande">Cómo se hace</h1>
        <p className="nota">
          Las cifras públicas cambian después de publicarse, casi siempre sin que nadie se entere. Guardamos una copia cada noche para poder
          decir qué ponía antes.
        </p>
      </section>

      <Seccion titulo="Cada noche">
        <Fila que="Pedimos">Una vez cada una de las {fuentes.length} fuentes, de madrugada. Ni una petición más: son servicios públicos.</Fila>
        <Fila que="Guardamos">
          La respuesta tal como llega, con su huella: un código que cambia si cambia una sola letra. Así se puede comprobar que no la hemos
          tocado.{data && ` La primera noche fue la del ${formatDate(data.desde)}.`}
        </Fila>
        <Fila que="Comparamos">Cifra a cifra con la noche anterior. No vale con mirar si el fichero es distinto: a veces solo cambia una línea en blanco.</Fila>
        <Fila que="Si algo falla">Esa noche queda en blanco y se ve en la portada. No rellenamos huecos.</Fila>
      </Seccion>

      <Seccion titulo="Qué cuenta como cambio">
        <Fila que="Cuenta">Una cifra que ya estaba publicada y ahora dice otra cosa, se borra o desaparece.</Fila>
        <Fila que="No cuenta">
          Los datos nuevos, los huecos que se rellenan, las medidas del día que se acaban de calcular y lo que cambia por sí solo, como el
          precio de una gasolinera.
        </Fila>
        <Fila que="Avisado">
          Algunas fuentes marcan qué cifras son provisionales. Cuando lo hacen, lo decimos. Cuando no, no sabemos si el cambio estaba previsto.
        </Fila>
        <Fila que="El porqué">Solo lo sabe quien publica la cifra. Corregir es normal y es bueno: no quiere decir que hubiera un error.</Fila>
        <Fila que="Paradas">Un dato está parado cuando tarda bastante más de lo que suele tardar en salir. Es una cuenta nuestra.</Fila>
      </Seccion>

      <Seccion titulo="Lo que aún no tiene copia">
        <p className="max-w-[46rem] pt-4 text-sm">
          La web enseña más datos de los que se graban: el aceite de oliva, el euríbor, la electricidad, la temperatura, el agua desalada de
          Canarias, los pozos de Tenerife, los anuncios del CIPAJ y las elecciones. Tienen su página y su última cifra, pero de ellos no podemos
          decir si algo cambió anoche.
        </p>
      </Seccion>

      <Seccion id="condiciones" titulo="Las fuentes y sus condiciones" cuenta={fuentes.length}>
        <div className="tabla sv-scrollbar--thin">
          <table className="sv-table">
            <caption className="sr-only">Fuentes que se graban cada noche, quién las publica y si se pueden reutilizar</caption>
            <thead>
              <tr>
                <th scope="col">Fuente</th>
                <th scope="col">La publica</th>
                <th scope="col">Sale</th>
                <th scope="col">¿Se puede reutilizar?</th>
              </tr>
            </thead>
            {TEMAS.map(([tema, ids]) => (
              <tbody key={tema}>
                <tr>
                  <th scope="rowgroup" colSpan={4} className="pt-6 text-xs font-normal text-muted">
                    {tema}
                  </th>
                </tr>
                {ids.map((id) => {
                  const f = fuente(id)!;
                  return (
                    <tr key={id}>
                      <th scope="row" className="font-medium">
                        <Link to={f.ruta} className="sv-link sv-link--quiet">
                          {f.nombre}
                        </Link>
                      </th>
                      <td>{f.quien}</td>
                      <td>{mayuscula(f.sale)}</td>
                      <td>
                        <a href={f.condiciones} target="_blank" rel="noreferrer" className="sv-link">
                          {LICENCIAS[f.licencia]}
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
        <p className="max-w-[46rem] pt-4 text-sm text-muted">
          Ninguna de estas instituciones participa en esta web ni la respalda. Las cifras de las demás páginas llevan su fuente y sus
          condiciones al final de cada una.
        </p>
      </Seccion>

      <Seccion titulo="Llévatelo">
        <Fila que="Los cambios">
          <a href="/data/cambios.json" download className="sv-link">
            Fichero JSON
          </a>
          ,{" "}
          <a href={CAMBIOS_FEED_PATH} className="sv-link">
            RSS
          </a>{" "}
          o{" "}
          <Link to={CAMBIOS_PATH} className="sv-link">
            la página de cambios
          </Link>
          .
        </Fila>
        <Fila que="Todos los datos">
          <Link to={DATOS_PATH} className="sv-link">
            La lista
          </Link>
          , y en{" "}
          <a href="/data/lista.json" download className="sv-link">
            un fichero JSON
          </a>{" "}
          con la última cifra de cada uno.
        </Fila>
        <Fila que="Para tu asistente">
          <Link to="/mcp" className="sv-link">
            Conéctalo a Claude, ChatGPT u otro
          </Link>{" "}
          y pregúntale con estos datos.
        </Fila>
      </Seccion>
    </div>
  );
}

const Fila = ({ que, children }: { que: string; children: React.ReactNode }) => (
  <div className="fila">
    <h3>{que}</h3>
    <p>{children}</p>
  </div>
);
