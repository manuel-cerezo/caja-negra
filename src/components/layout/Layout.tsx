import { Link, Outlet, ScrollRestoration, useLocation } from "react-router-dom";
import { Ficha } from "@/components/caja/Ficha";
import { CAMBIOS_PATH, COMO_PATH, DATOS_PATH, datosDe, fuentesDe, sinAncla } from "@/lib/caja";
import { CAMBIOS_FEED_PATH } from "@/lib/cambiosFeed";
import { useCambios, useLista } from "@/lib/queries";
import { useAncla } from "@/lib/useAncla";
import { Header } from "./Header";

/** Las páginas propias de la caja negra ocupan todo el ancho y ponen ellas sus piezas. */
const esPropia = (ruta: string) => ruta === "/" || ruta === DATOS_PATH || ruta === COMO_PATH || ruta === CAMBIOS_PATH || ruta.startsWith(`${CAMBIOS_PATH}/`);

export function Layout() {
  const { pathname } = useLocation();
  useAncla();
  return (
    <div className="flex min-h-dvh w-full flex-col">
      <Header />
      <main className={`ancho flex-1 ${esPropia(pathname) ? "pt-10 pb-16" : "py-8 md:py-12"}`}>
        {esPropia(pathname) ? <Outlet /> : <PaginaDeDato ruta={sinAncla(pathname)} />}
      </main>
      <Pie />
      <ScrollRestoration />
    </div>
  );
}

/** La página de un dato, con las migas y, al lado, la ficha de las fuentes que se graban cada noche. */
function PaginaDeDato({ ruta }: { ruta: string }) {
  const { data: lista } = useLista();
  const { data: cambios } = useCambios();
  const datos = lista ? datosDe(lista, ruta) : [];
  const fuentes = fuentesDe(ruta);
  const esDato = datos.length > 0 || fuentes.length > 0;
  return (
    <>
      {esDato && (
        <nav className="sv-breadcrumb mb-6" aria-label="Migas de pan">
          <ol className="sv-breadcrumb__list">
            <li className="sv-breadcrumb__item">
              <Link className="sv-breadcrumb__link" to="/">
                Portada
              </Link>
            </li>
            <li className="sv-breadcrumb__item">
              <Link className="sv-breadcrumb__link" to={DATOS_PATH}>
                Todos los datos
              </Link>
            </li>
          </ol>
        </nav>
      )}
      <div className={fuentes.length ? "con-ficha" : "max-w-4xl"}>
        <div>
          <Outlet />
        </div>
        {fuentes.length > 0 && cambios && <Ficha fuentes={fuentes} cambios={cambios} />}
      </div>
    </>
  );
}

const ENLACES: [string, string][] = [
  [`${COMO_PATH}#condiciones`, "Condiciones de cada fuente"],
  ["/mcp", "Para asistentes de IA"],
  ["/catalogo", "Catálogo de datos.gob.es"],
  ["/privacidad", "Privacidad"],
];

function Pie() {
  return (
    <footer className="sv-footer px-0!">
      <div className="ancho grid gap-3">
        <div className="sv-footer__row">
          <ul className="sv-footer__links">
            {ENLACES.map(([to, texto]) => (
              <li key={to}>
                <Link to={to} className="sv-footer__link">
                  {texto}
                </Link>
              </li>
            ))}
            <li>
              <a href="/data/cambios.json" download className="sv-footer__link">
                Descargar los cambios
              </a>
            </li>
            <li>
              <a href={CAMBIOS_FEED_PATH} className="sv-footer__link">
                RSS
              </a>
            </li>
          </ul>
          <p className="sv-footer__note">
            Mapas con{" "}
            <a href="https://github.com/martgnz/es-atlas" target="_blank" rel="noreferrer" className="sv-footer__link">
              información geográfica del Instituto Geográfico Nacional
            </a>{" "}
            y de Natural Earth.
          </p>
        </div>
      </div>
    </footer>
  );
}
