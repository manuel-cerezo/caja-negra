import { useMemo, useState, type MouseEvent } from "react";
import { CanaryInset, INSET, MapBase } from "@/components/map/MapBase";
import { SpainMap } from "@/components/map/MapPanel";
import { MapTooltip, TooltipTitle, hoverHandlers, type Hover } from "@/components/map/MapTooltip";
import {
  colorMedida,
  ETIQUETA_ESTADO,
  ETIQUETA_EVAL,
  formatNumero,
  formatValorAire,
  puntosEstaciones,
  type CriterioAire,
  type EstacionMedida,
} from "@/lib/api/calidadAire";
import { dotAt } from "@/lib/spainMap";

const TOLERANCE = { mouse: 5, touch: 14 };
const CANARY_ORIGIN = { x: INSET.x + 3, y: INSET.y };

interface Props {
  criterio: CriterioAire;
  filas: EstacionMedida[];
  ano: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
}

/** Mapa por estación prerenderizado en el HTML, usando las piezas y tokens del atlas y Savia. */
export function AirQualityMap({ criterio, filas, ano, selected, onSelect }: Props) {
  const dots = useMemo(() => puntosEstaciones(filas, CANARY_ORIGIN), [filas]);
  const [hover, setHover] = useState<Hover<EstacionMedida> | null>(null);
  const elegida = useMemo(() => filas.find((f) => f.estacion.id === selected) ?? null, [filas, selected]);

  function stationAt(e: MouseEvent<SVGSVGElement>): EstacionMedida | null {
    const matrix = e.currentTarget.getScreenCTM()?.inverse();
    if (!matrix) return null;
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix);
    const isMouse = "pointerType" in e.nativeEvent && e.nativeEvent.pointerType === "mouse";
    return dotAt(dots, x, y, (isMouse ? TOLERANCE.mouse : TOLERANCE.touch) * matrix.a)?.item ?? null;
  }

  const base = useMemo(
    () => (
      <>
        <MapBase />
        <CanaryInset />
      </>
    ),
    [],
  );

  const counts = useMemo(() => {
    let cumplen = 0;
    let descuento = 0;
    let superan = 0;
    let insuficientes = 0;
    for (const f of filas) {
      if (f.estado === "c") cumplen++;
      else if (f.estado === "d") descuento++;
      else if (f.estado === "s") superan++;
      else insuficientes++;
    }
    return { cumplen, descuento, superan, insuficientes };
  }, [filas]);

  const circles = useMemo(
    () => (
      <g className="cursor-pointer">
        {dots.map(({ item, x, y, radius }) => {
          const isSelected = item.estacion.id === selected;
          const sinDatos = item.estado === "n";
          return (
            <circle
              key={item.estacion.id}
              cx={x}
              cy={y}
              r={isSelected ? radius + 1.4 : radius}
              fill={colorMedida(item, criterio.limite)}
              fillOpacity={sinDatos ? 0.85 : 0.92}
              stroke={isSelected ? "var(--sv-foreground)" : sinDatos ? "var(--sv-muted)" : "var(--sv-foreground)"}
              strokeOpacity={isSelected ? 1 : sinDatos ? 0.9 : 0.65}
              strokeWidth={isSelected ? 2 : item.estado === "s" ? 1 : 0.6}
              strokeDasharray={sinDatos && !isSelected ? "1.6 1.2" : undefined}
            />
          );
        })}
      </g>
    ),
    [dots, criterio.limite, selected],
  );

  const lugar = (f: EstacionMedida) =>
    [f.estacion.mun, f.estacion.prov].filter(Boolean).join(" · ") || f.estacion.ccaa;
  const tipoTexto = (f: EstacionMedida) => [f.estacion.tipo, f.estacion.area].filter(Boolean).join(" · ");

  return (
    <div className="sv-map relative overflow-hidden rounded-sm border border-border">
      <div className="h-[52dvh] min-h-[340px] max-h-[560px] w-full">
        <SpainMap
          onInteractionStart={() => setHover(null)}
          onClick={(e) => {
            const f = stationAt(e);
            onSelect(f ? f.estacion.id : null);
          }}
          {...hoverHandlers(stationAt, setHover)}
          label={`Mapa de estaciones de calidad del aire en ${ano} para ${criterio.nombre} (${criterio.estadisticoTexto}). Pulsa en una estación para ver su ficha. Todas las estaciones están también en la tabla inferior.`}
        >
          {base}
          {circles}
        </SpainMap>
      </div>

      <div className="border-t border-border bg-surface p-4 text-sm">
        {elegida ? (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-base font-semibold text-foreground">
                {elegida.estacion.nombre}{" "}
                <span className="font-mono text-xs font-normal text-muted">{elegida.estacion.id}</span>
              </p>
              <p className="text-muted">
                {lugar(elegida)}
                {tipoTexto(elegida) ? ` · ${tipoTexto(elegida)}` : ""}
              </p>
              <p className="pt-1 text-foreground">
                <strong className="font-semibold">{formatValorAire(elegida.valor, criterio)}</strong>
                {criterio.conDescuento && elegida.valorDesc !== null && (
                  <>
                    {" "}
                    (tras descuento natural:{" "}
                    <strong className="font-semibold">{formatValorAire(elegida.valorDesc, criterio)}</strong>)
                  </>
                )}{" "}
                · {ETIQUETA_ESTADO[elegida.estado]}
              </p>
              <p className="text-xs text-muted">
                {ETIQUETA_EVAL[elegida.evalCod]}
                {elegida.pDatos !== null ? ` · ${formatNumero(elegida.pDatos, 1)} % de datos válidos` : ""} · Límite
                legal ({criterio.valorLegislado}): {criterio.limiteTexto}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelect(null)}
              className="sv-btn sv-btn--secondary sv-btn--sm"
            >
              Ver todas las estaciones
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-foreground">
              <li className="flex items-center gap-1.5">
                <LeyendaPunto fill="var(--sv-ramp-1)" />
                <span>&lt; 25 % del límite</span>
              </li>
              <li className="flex items-center gap-1.5">
                <LeyendaPunto fill="var(--sv-ramp-2)" />
                <span>25–50 %</span>
              </li>
              <li className="flex items-center gap-1.5">
                <LeyendaPunto fill="var(--sv-ramp-3)" />
                <span>50–75 %</span>
              </li>
              <li className="flex items-center gap-1.5">
                <LeyendaPunto fill="var(--sv-ramp-4)" />
                <span>75–100 % (cumple)</span>
              </li>
              {criterio.conDescuento && (
                <li className="flex items-center gap-1.5">
                  <LeyendaPunto fill="var(--sv-diverging-4)" />
                  <span>Cumple tras descuento natural ({counts.descuento})</span>
                </li>
              )}
              <li className="flex items-center gap-1.5">
                <LeyendaPunto fill="var(--sv-diverging-5)" />
                <span>Supera el valor legal ({counts.superan})</span>
              </li>
              <li className="flex items-center gap-1.5">
                <LeyendaPunto fill="var(--sv-background)" dashed />
                <span>Sin datos suficientes ({counts.insuficientes})</span>
              </li>
            </ul>
            <p className="text-xs text-muted">
              {dots.length} estaciones en el mapa · Pulsa en un punto para ver su detalle
            </p>
          </div>
        )}
      </div>

      {hover && (
        <MapTooltip at={hover}>
          <TooltipTitle>{hover.item.estacion.nombre}</TooltipTitle>
          <p className="sv-datatip__note">
            {lugar(hover.item)}
            {tipoTexto(hover.item) ? ` · ${tipoTexto(hover.item)}` : ""}
          </p>
          <p className="sv-datatip__value">
            <strong className="font-semibold">{formatValorAire(hover.item.valor, criterio)}</strong>
            {criterio.conDescuento && hover.item.valorDesc !== null && (
              <> ({formatValorAire(hover.item.valorDesc, criterio)} tras descuento)</>
            )}
          </p>
          <p className="sv-datatip__note">
            {ETIQUETA_ESTADO[hover.item.estado]} · {ETIQUETA_EVAL[hover.item.evalCod]}
            {hover.item.pDatos !== null ? ` (${formatNumero(hover.item.pDatos, 1)} % datos)` : ""}
          </p>
        </MapTooltip>
      )}
    </div>
  );
}

function LeyendaPunto({ fill, dashed = false }: { fill: string; dashed?: boolean }) {
  return (
    <svg viewBox="0 0 14 14" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
      <circle
        cx="7"
        cy="7"
        r="5.5"
        fill={fill}
        stroke={dashed ? "var(--sv-muted)" : "var(--sv-foreground)"}
        strokeOpacity={dashed ? 0.9 : 0.65}
        strokeWidth={1.2}
        strokeDasharray={dashed ? "2.4 1.6" : undefined}
      />
    </svg>
  );
}
