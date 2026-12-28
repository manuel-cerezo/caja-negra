import { Suspense } from "react";
import { TablaCaja } from "@/components/caja/TablaCaja";
import type { GraficoPagina } from "@/lib/api/caja";
import { conLoNuevo, historiaSlug, type Historia as Cual } from "@/lib/historia";
import { lazyChart } from "@/lib/lazyChart";
import { usePaginaCaja } from "@/lib/queries";

const GraficoCaja = lazyChart(() => import("@/components/caja/GraficoCaja"));

/** Los años de antes de lo que enseña una página, traídos una vez de quien publica los datos (OD-103). `nuevo`: lo que ha salido después. */
export function Historia({ cual, nuevo }: { cual: Cual; nuevo?: Pick<GraficoPagina, "periodos"> & { valores: (number | null)[][] } }) {
  const { data } = usePaginaCaja(historiaSlug(cual));
  // Es un añadido: si no llega, la página se queda como estaba.
  if (!data) return null;
  return (
    <>
      {data.graficos.map((g) => (
        <section key={g.titulo} className="mt-12">
          <h2 className="text-2xl text-foreground">{g.titulo}</h2>
          <p className="mb-4 mt-1 max-w-2xl text-[15px] text-muted">{g.nota}</p>
          <Suspense fallback={<div className={g.periodos.length > 60 ? "h-[340px]" : "h-[300px]"} />}>
            <GraficoCaja grafico={nuevo ? conLoNuevo(g, nuevo) : g} />
          </Suspense>
        </section>
      ))}
      {data.tablas.map((t) => (
        <section key={t.titulo} className="mt-12">
          <h2 className="mb-3 text-2xl text-foreground">{t.titulo}</h2>
          <TablaCaja tabla={t} />
        </section>
      ))}
    </>
  );
}
