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

/** Una tabla de una página de la caja negra. Las largas empiezan recortadas y se pueden buscar y filtrar. */
export function TablaCaja({ tabla }: { tabla: TablaPagina }) {
  const [entera, setEntera] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtros, setFiltros] = useState<Record<number, string>>({});
  const larga = tabla.filas.length > LARGA;
  const columnasBusqueda = tabla.buscarEn ?? [0];
  const columnasFiltro = tabla.filtros ?? [];

  const opcionesFiltro = useMemo(
    () =>
      columnasFiltro.map((idx) => ({
        idx,
        nombre: tabla.columnas[idx]?.nombre ?? "",
        valores: [...new Set(tabla.filas.map((f) => String(f[idx] ?? "")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")),
      })),
    [tabla, columnasFiltro],
  );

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

  const q = normalize(busca);
  const hayFiltro = Object.values(filtros).some(Boolean);
  const filas = useMemo(
    () =>
      tabla.filas.filter((f) => {
        for (const [colStr, valor] of Object.entries(filtros)) {
          if (valor && String(f[Number(colStr)] ?? "") !== valor) return false;
        }
        if (!q) return true;
        return columnasBusqueda.some((idx) => normalize(String(f[idx] ?? "")).includes(q));
      }),
    [tabla.filas, filtros, q, columnasBusqueda],
  );

  // En tablas muy grandes con filtros (p.ej. >2.000 puntos), limitar el pintado inicial mantiene ligero el HTML prerenderizado.
  const paginada = columnasFiltro.length > 0 && filas.length > LARGA && !entera && !q && !hayFiltro;

  const placeholder = tabla.buscarEn
    ? `Buscar ${columnasBusqueda.slice(0, 3).map((i) => tabla.columnas[i]?.nombre.toLowerCase().replace(/^punto de muestreo$/, "punto")).filter(Boolean).join(", ")}…`
    : `Buscar ${tabla.columnas[0].nombre.toLowerCase()}…`;

  const fmtCount = (n: number) => escribe(n, { decimales: 0 });

  return (
    <div>
      {(larga || opcionesFiltro.length > 0) && (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          {larga && (
            <label className="block w-full sm:w-auto sm:min-w-72">
              {opcionesFiltro.length > 0 && <span className="mb-1 block text-xs text-muted">Buscar</span>}
              <input
                type="search"
                className="sv-input w-full"
                placeholder={placeholder}
                aria-label={placeholder.replace(/…$/, "")}
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
          )}
          {opcionesFiltro.map(({ idx, nombre, valores }) => (
            <label key={idx} className="block w-full sm:w-auto">
              <span className="mb-1 block text-xs text-muted">{nombre}</span>
              <select
                className="sv-select w-full sm:w-auto"
                value={filtros[idx] ?? ""}
                onChange={(e) => setFiltros((prev) => ({ ...prev, [idx]: e.target.value }))}
              >
                <option value="">Todos</option>
                {valores.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {(q || hayFiltro) && (
            <p className="pb-2 text-sm text-muted" role="status">
              {fmtCount(filas.length)} de {fmtCount(tabla.filas.length)}
            </p>
          )}
        </div>
      )}
      <div className={`flex flex-col overflow-hidden border-b border-foreground ${larga && !entera ? "max-h-[34rem]" : ""}`}>
        <SortableTable
          caption={<span className="block text-sm leading-relaxed text-muted">{tabla.nota}</span>}
          columns={columnas}
          rows={filas}
          limit={paginada ? LARGA : undefined}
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
        {!filas.length && <p className="px-4 py-3 text-sm text-muted">Nada con ese filtro.</p>}
      </div>
      {larga && !q && !hayFiltro && (
        <button type="button" className="sv-btn sv-btn--secondary sv-btn--sm mt-3" aria-expanded={entera} onClick={() => setEntera(!entera)}>
          {entera ? "Ver menos" : `Ver las ${fmtCount(tabla.filas.length)} filas`}
        </button>
      )}
    </div>
  );
}
