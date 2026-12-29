import { useMemo, useState } from "react";
import { FooterCell, SortableTable, type Column } from "@/components/map/SortableTable";
import type { ColumnaPagina, TablaPagina } from "@/lib/api/caja";
import { normalize } from "@/lib/embalses";
import { fechaCorta } from "@/lib/format";

type Fila = TablaPagina["filas"][number];
const LARGA = 40;

export function escribe(v: string | number | null | undefined, { decimales = 0, unidad, signo, fecha }: Pick<ColumnaPagina, "decimales" | "unidad" | "signo" | "fecha">): string {
  if (v === null || v === undefined) return "sin dato";
  if (typeof v === "string") return fecha ? fechaCorta(v) : v;
  const n = new Intl.NumberFormat("es-ES", { minimumFractionDigits: decimales, maximumFractionDigits: decimales, useGrouping: true }).format(v).replace("-", "−");
  return `${signo && v > 0 ? "+" : ""}${n}${unidad ? ` ${unidad}` : ""}`;
}

/** Una tabla de una página de la caja negra. Las largas empiezan recortadas y se pueden buscar. */
export function TablaCaja({ tabla }: { tabla: TablaPagina }) {
  const [entera, setEntera] = useState(false);
  const [busca, setBusca] = useState("");
  const larga = tabla.filas.length > LARGA;
  const columnas = useMemo<Column<Fila>[]>(
    () =>
      tabla.columnas.map((c, i) => ({
        key: c.id,
        label: c.nombre,
        numeric: i > 0 && !c.texto,
        value: (f) => f[i],
        render: (f) => (f[i] === null ? <span className="text-muted">sin dato</span> : escribe(f[i], c)),
      })),
    [tabla],
  );
  const filas = tabla.filas.filter((f) => normalize(String(f[0])).includes(normalize(busca)));
  const primera = tabla.columnas[0].nombre.toLowerCase();
  return (
    <div>
      {larga && (
        <input
          type="search"
          className="sv-input mb-4 max-w-sm"
          placeholder={`Buscar ${primera}…`}
          aria-label={`Buscar ${primera}`}
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      )}
      <div className={`flex flex-col overflow-hidden border-b border-foreground ${larga && !entera ? "max-h-[34rem]" : ""}`}>
        <SortableTable
          caption={<span className="block text-sm leading-relaxed text-muted">{tabla.nota}</span>}
          columns={columnas}
          rows={filas}
          rowKey={(f) => f.join("|")}
          initialSort={tabla.orden ? { column: tabla.orden, direction: "descending" } : undefined}
          footer={
            tabla.pie && (
              <tr>
                {tabla.pie.map((v, i) => (
                  <FooterCell key={i} first={i === 0} numeric={i > 0 && !tabla.columnas[i].texto}>
                    {i === 0 ? v : escribe(v, tabla.columnas[i])}
                  </FooterCell>
                ))}
              </tr>
            )
          }
        />
        {!filas.length && <p className="px-4 py-3 text-sm text-muted">Nada con ese nombre.</p>}
      </div>
      {larga && !busca && (
        <button type="button" className="sv-btn sv-btn--secondary sv-btn--sm mt-3" aria-expanded={entera} onClick={() => setEntera(!entera)}>
          {entera ? "Ver menos" : `Ver las ${tabla.filas.length} filas`}
        </button>
      )}
    </div>
  );
}
