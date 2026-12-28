import { Link } from "react-router-dom";
import { Errata } from "@/components/caja/Errata";
import type { Cambios } from "@/lib/api/caja";
import { cambioPath, comparada, correccionesDe, cuandoFue, deQue, DICE, enlaceDe, estadoDe, LICENCIAS, MARCAS, mayuscula, type Fuente } from "@/lib/caja";
import { formatDate } from "@/lib/format";

/** De dónde salen las cifras de una página: quién las publica, qué hizo anoche cada fuente y lo que se le ha visto cambiar. */
export function Ficha({ fuentes, cambios }: { fuentes: Fuente[]; cambios: Cambios }) {
  const correcciones = correccionesDe(cambios, fuentes.map((f) => f.id));
  const varias = fuentes.length > 2;
  return (
    <aside className="ficha" aria-label="De dónde sale">
      {correcciones.length > 0 && (
        <section>
          <h2 className="ficha__titulo">Qué ha cambiado</h2>
          <ul>
            {correcciones.slice(0, 3).map((c) => (
              <li key={cambioPath(c)} className="ficha__cambio">
                <Errata cambio={c.principal} className="text-lg" />
                <p className="text-sm">{mayuscula(deQue(c.principal, c.id))}</p>
                <p className="text-sm">
                  <Link to={cambioPath(c)} className="sv-link">
                    {c.n > 1 ? `Ver las ${c.n} cifras` : "Ver el cambio"}
                  </Link>{" "}
                  <span className="text-muted">del {formatDate(c.noche)}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2 className="ficha__titulo">De dónde sale</h2>
        {fuentes.map((f) =>
          varias ? (
            <details key={f.id} className="ficha__fuente">
              <summary>
                <Marca fuente={f} cambios={cambios} />
                {f.nombre}
              </summary>
              <Datos fuente={f} cambios={cambios} />
            </details>
          ) : (
            <div key={f.id} className="ficha__fuente">
              {fuentes.length > 1 && <h3>{f.nombre}</h3>}
              <Datos fuente={f} cambios={cambios} />
            </div>
          ),
        )}
      </section>
    </aside>
  );
}

const Marca = ({ fuente, cambios }: { fuente: Fuente; cambios: Cambios }) => {
  const estado = estadoDe(cambios.noches[0], fuente.id);
  return <i className={`m-${MARCAS[estado]}`} title={mayuscula(DICE[estado])} />;
};

function Datos({ fuente: f, cambios }: { fuente: Fuente; cambios: Cambios }) {
  const [noche] = cambios.noches;
  const veces = cambios.veces[f.id] ?? 0;
  return (
    <>
      <dl className="datos">
        <div>
          <dt>La publica</dt>
          <dd>{f.quien}</dd>
        </div>
        <div>
          <dt>Sale</dt>
          <dd>{mayuscula(f.sale)}</dd>
        </div>
        <div>
          <dt>{mayuscula(cuandoFue(noche.noche))}</dt>
          <dd>{comparada(noche, f) ? mayuscula(DICE[estadoDe(noche, f.id)]) : "Acabamos de empezar a grabarla"}</dd>
        </div>
        <div>
          <dt>Correcciones</dt>
          <dd>{veces ? `${veces} ${veces === 1 ? "vista" : "vistas"}` : `Ninguna desde el ${formatDate(f.desde ?? cambios.desde)}`}</dd>
        </div>
        <div>
          <dt>Reutilizar</dt>
          <dd>
            <a href={f.condiciones} target="_blank" rel="noreferrer" className="sv-link">
              {LICENCIAS[f.licencia]}
            </a>
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-sm">
        <a href={enlaceDe(f, cambios)} target="_blank" rel="noreferrer" className="sv-link">
          Abrir el original
        </a>
      </p>
    </>
  );
}
