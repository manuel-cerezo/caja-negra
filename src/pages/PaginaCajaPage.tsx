import { Suspense, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { escribe, TablaCaja } from "@/components/caja/TablaCaja";
import { Cifra, Cifras } from "@/components/ui/Cifra";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorState, Spinner } from "@/components/ui/States";
import type { PaginaCaja } from "@/lib/api/caja";
import { COMO_PATH, numero } from "@/lib/caja";
import { TEXTOS } from "@/lib/cajaPaginas";
import { formatDate } from "@/lib/format";
import { lazyChart } from "@/lib/lazyChart";
import { periodText } from "@/lib/pagesSeo";
import { usePaginaCaja } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

const GraficoCaja = lazyChart(() => import("@/components/caja/GraficoCaja"));

/** Las páginas que salen enteras de la caja negra (OD-102): mismas piezas, cada una con sus textos. */
export default function PaginaCajaPage() {
  const slug = useLocation().pathname.replace(/^\/|\/$/g, "");
  const textos = TEXTOS[slug];
  const { data, isError, error, refetch } = usePaginaCaja(slug);
  useDocumentMeta(textos.titulo, textos.descripcion);
  if (data) return <Contenido datos={data} />;
  if (isError) return <ErrorState message={error.message} onRetry={() => refetch()} />;
  return <Spinner label="Cargando los datos…" />;
}

const hastaCuando = (p: string) => (/^\d{4}-\d\d-\d\d$/.test(p) ? `el ${formatDate(p)}` : periodText(p));

function Contenido({ datos }: { datos: PaginaCaja }) {
  const textos = TEXTOS[datos.slug];
  const [mes, setMes] = useState("");
  const periodo = mes || datos.hasta;
  const [evolucion, setEvolucion] = useState("");
  const seleccion = datos.evoluciones?.find((serie) => serie.id === (evolucion || datos.evolucionInicial));
  const graficos = useMemo(() => seleccion
    ? [{ ...datos.graficos[0], series: [{ nombre: seleccion.nombre, valores: seleccion.valores }] }]
    : datos.graficos, [datos.graficos, seleccion]);
  const barometro = datos.barometros?.find((estudio) => estudio.mes === periodo);
  return (
    <div>
      <PageHeader title={textos.h1} description={textos.lema} />
      <p className="mb-4 text-muted">
        Último dato: {hastaCuando(datos.hasta)}
        {datos.actualizado ? ` · Actualizado el ${formatDate(datos.actualizado)}` : ""}.
        {datos.registro && ` Datos provisionales de contratos registrados hasta el ${formatDate(datos.registro)}.`}
      </p>
      <Cifras>
        {datos.cifras.map((c) => (
          <Cifra key={c.texto} valor={escribe(c.valor, { decimales: c.decimales, signo: c.signo })} unidad={c.unidad} texto={c.texto} />
        ))}
      </Cifras>
      {graficos.map((g) => (
        <section key={g.titulo} className="mt-12">
          <h2 className="text-2xl">{g.titulo}</h2>
          <p className="mb-4 mt-1 text-muted">{g.nota}</p>
          {datos.evoluciones && (
            <label className="mb-4 block">
              <span className="mb-1 block">Problema</span>
              <select className="sv-select w-full sm:max-w-xl" value={seleccion?.id ?? ""} onChange={(e) => setEvolucion(e.target.value)}>
                {datos.evoluciones.map((serie) => (
                  <option key={serie.id} value={serie.id}>{serie.nombre} · {serie.formato}</option>
                ))}
              </select>
            </label>
          )}
          <Suspense fallback={<div className={g.periodos.length > 60 ? "h-[340px]" : "h-[300px]"} />}>
            <GraficoCaja grafico={g} />
          </Suspense>
        </section>
      ))}
      {datos.desgloses && (
        <label className="mt-12 block">
          Mes del desglose{" "}
          <select className="sv-select" value={periodo} onChange={(e) => setMes(e.target.value)}>
            {Object.keys(datos.desgloses).sort().reverse().map((p) => <option key={p} value={p}>{periodText(p)}</option>)}
          </select>
        </label>
      )}
      {barometro && (
        <p className="mt-3 text-sm text-muted">
          <a className="sv-link" href={barometro.ficha}>Ficha del estudio</a> · <a className="sv-link" href={barometro.pdf}>Resultados del CIS en PDF</a>
          {barometro.actualizado && ` · Ficha actualizada el ${formatDate(barometro.actualizado.slice(0, 10))}`}.
        </p>
      )}
      {datos.barometros && !barometro && <p className="mt-3 text-muted" role="status">Sin dato para {periodText(periodo)}.</p>}
      {(datos.barometros ? [...(datos.desgloses?.[periodo] ?? []), ...datos.tablas] : [...datos.tablas, ...(datos.desgloses?.[periodo] ?? [])]).map((t) => (
        <section key={t.titulo} className="mt-12">
          <h2 className="mb-3 text-2xl">{t.titulo}</h2>
          <TablaCaja tabla={t} />
        </section>
      ))}
      <section className="mt-12 max-w-2xl">
        <h2 className="text-2xl">Cómo leer estas cifras</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-muted">
          {textos.notas.map(([fuerte, resto]) => (
            <li key={fuerte}>
              <strong className="font-semibold text-foreground">{fuerte}</strong> {resto}
            </li>
          ))}
          {!!datos.tapados && (
            <li>
              <strong className="font-semibold text-foreground">En el último mes son {numero(datos.tapados)} municipios.</strong> Los que no
              entran en el total por tener menos de cinco contratos.
            </li>
          )}
        </ul>
      </section>
      {textos.relacionada && (
        <p className="mt-4"><Link className="sv-link" to={textos.relacionada.ruta}>{textos.relacionada.texto}</Link></p>
      )}
      <p className="mt-10 max-w-2xl text-xs leading-relaxed text-muted">
        {datos.barometros ? textos.origen : `Fuente: ${textos.origen}`}{" "}
        {textos.condiciones && <><a href={textos.condiciones} className="sv-link">Condiciones de reutilización</a>.{" "}</>}
        {textos.ficha && <><a href={textos.ficha} className="sv-link">Ficha oficial y descargas</a>.{" "}</>}
        Quien publica los datos no participa en esta página ni la respalda.{" "}
        {datos.barometros ? "Las cifras proceden de los resultados nacionales de cada barómetro." : textos.extracto ? <>
          Salen del extracto agregado que guardamos <Link to={COMO_PATH} className="sv-link">cada noche</Link> (sin conservar la copia exacta del archivo original).
        </> : <>
          Salen de la copia que guardamos <Link to={COMO_PATH} className="sv-link">cada noche</Link>.
        </>}{" "}
        Los datos de esta página, en{" "}
        <a href={`/data/caja/${datos.slug}.json`} download className="sv-link">
          un fichero JSON
        </a>
        .
      </p>
    </div>
  );
}
