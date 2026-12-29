import { Link, useLocation } from "react-router-dom";
import { CAMBIOS_PATH, COMO_PATH, DATOS_PATH, INDICADORES_PATH } from "@/lib/caja";
import { Buscador } from "./Buscador";
import { RefreshButton } from "./RefreshButton";
import { ThemeToggle } from "./ThemeToggle";

const NAV = [
  { to: DATOS_PATH, label: "Todos los datos", corto: "Datos" },
  { to: INDICADORES_PATH, label: "Indicadores" },
  { to: CAMBIOS_PATH, label: "Cambios" },
  { to: COMO_PATH, label: "Cómo se hace" },
];

/** Las páginas del catálogo de datos.gob.es, en una segunda fila. */
const CATALOG_NAV = [
  { to: "/catalogo", label: "Catálogo" },
  { to: "/datasets", label: "Conjuntos" },
  { to: "/datos-gob-es", label: "Análisis" },
];

const isWithin = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);

export function Header() {
  const { pathname } = useLocation();
  return (
    <header>
      <div className="border-b border-foreground">
        <div className="ancho flex flex-wrap items-center gap-x-3 py-2 lg:gap-x-6 md:h-16 md:flex-nowrap">
          <Link to="/" className="marca py-2" aria-current={pathname === "/" ? "page" : undefined}>
            {/* La marca: una traza plana con un salto. */}
            <svg viewBox="0 0 44 20" aria-hidden="true">
              <path d="M0 18.5H44" stroke="currentColor" />
              <path d="M4 18v-3M10 18v-3M16 18v-3M34 18v-3M40 18v-3" stroke="currentColor" strokeWidth="2" opacity=".6" />
              <rect x="22" y="1" width="6" height="17" fill="var(--sv-accent-solid)" stroke="var(--sv-accent)" />
            </svg>
            Caja negra
          </Link>
          <nav aria-label="Principal" className="sv-tabs sv-tabs--flush order-last w-full gap-x-4 sm:gap-x-5 md:order-none md:ml-auto md:w-auto md:gap-x-4 md:self-stretch lg:gap-x-6">
            {NAV.map((item) => (
              <NavItem key={item.to} {...item} current={isWithin(pathname, item.to)} />
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 md:ml-0">
            <Buscador />
            <RefreshButton />
            <ThemeToggle />
          </div>
        </div>
      </div>
      {CATALOG_NAV.some((item) => isWithin(pathname, item.to)) && (
        <nav aria-label="Catálogo" className="ancho">
          <div className="sv-tabs gap-x-5">
            {CATALOG_NAV.map((item) => (
              <NavItem key={item.to} {...item} current={isWithin(pathname, item.to)} />
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}

/** `corto`: el nombre en el móvil, donde no cabe el entero. */
function NavItem({ to, label, corto, current }: { to: string; label: string; corto?: string; current: boolean }) {
  return (
    <Link to={to} aria-current={current ? "page" : undefined} aria-label={corto && label} className="sv-tabs__tab">
      {corto ? (
        <>
          <span className="sm:hidden">{corto}</span>
          <span className="hidden sm:inline">{label}</span>
        </>
      ) : (
        label
      )}
    </Link>
  );
}
