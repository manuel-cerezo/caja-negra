import type { ReactNode } from "react";

/** La tabla de una capa del mapa, en su propia página: con su alto y su raya de cierre. */
export function TablaPagina({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="mb-3 text-2xl">{titulo}</h2>
      <div className="-mx-4 flex max-h-[38rem] flex-col overflow-hidden border-b border-foreground">{children}</div>
    </section>
  );
}
