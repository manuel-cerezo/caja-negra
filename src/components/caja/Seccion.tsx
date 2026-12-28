import type { ReactNode } from "react";

/** Una sección con el encabezado de Savia (sv-sec): título, recuento y un dato o un enlace a la derecha. */
export function Seccion({ id, titulo, cuenta, meta, children }: { id?: string; titulo: string; cuenta?: number; meta?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6">
      <div className="sv-sec">
        <h2 className="sv-sec__title">
          {titulo}
          {cuenta !== undefined && <sup className="sv-sec__count">{cuenta}</sup>}
        </h2>
        {meta && <span className="sv-sec__meta">{meta}</span>}
      </div>
      {children}
    </section>
  );
}
