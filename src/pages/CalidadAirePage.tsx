import { Suspense, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AirQualityMap } from "@/components/aire/AirQualityMap";
import { SortableTable, type Column } from "@/components/map/SortableTable";
import { Cifra, Cifras } from "@/components/ui/Cifra";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorState, Spinner } from "@/components/ui/States";
import type { GraficoPagina } from "@/lib/api/caja";
import {
  aireDescription,
  aireTitle,
  CRITERIO_INICIAL,
  CRITERIOS_DESTACADOS,
  etiquetaEstado,
  ETIQUETA_EVAL,
  filasDeCriterio,
  formatNumero,
  formatValorAire,
  type CalidadAire,
  type CriterioAire,
  type EstacionMedida,
  type EstadoMedida,
} from "@/lib/api/calidadAire";
import { COMO_PATH } from "@/lib/caja";
import { normalize } from "@/lib/embalses";
import { lazyChart } from "@/lib/lazyChart";
import { useCalidadAire } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

const GraficoCaja = lazyChart(() => import("@/components/caja/GraficoCaja"));

const MITECO_DATOS_URL =
  "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/atmosfera-y-calidad-del-aire/evaluacion-y-datos-de-calidad-del-aire/datos.html";
const MITECO_HISTORICO_URL =
  "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/atmosfera-y-calidad-del-aire/evaluacion-y-datos-de-calidad-del-aire/datos/historico_calidad_aire.html";
const MITECO_AVISO_URL = "https://www.miteco.gob.es/es/atencion-al-ciudadano/aviso-legal.html";

const FILAS_INICIALES = 40;

const BADGE_ESTADO: Record<EstadoMedida, string> = {
  c: "sv-badge",
  d: "sv-badge sv-badge--accent",
  s: "sv-badge sv-badge--solid",
  n: "sv-badge",
};

export default function CalidadAirePage() {
  const { data, isError, error, refetch } = useCalidadAire();
  useDocumentMeta(aireTitle(data?.ano), aireDescription(data));
  if (data) return <Contenido datos={data} />;
  if (isError) return <ErrorState message={error.message} onRetry={() => refetch()} />;
  return <Spinner label="Cargando la evaluación de calidad del aire…" />;
}

function Contenido({ datos }: { datos: CalidadAire }) {
  const [criterioId, setCriterioId] = useState<string>(CRITERIO_INICIAL);
  const [estacionId, setEstacionId] = useState<string | null>(null);
  const [ccaaFiltro, setCcaaFiltro] = useState<string>("");
  const [tipoFiltro, setTipoFiltro] = useState<string>("");
  const [estadoFiltro, setEstadoFiltro] = useState<string>("");
  const [busca, setBusca] = useState<string>("");
  const [verTodas, setVerTodas] = useState<boolean>(false);

  const criterio = useMemo(
    () => datos.criterios.find((c) => c.id === criterioId) ?? datos.criterios[0],
    [datos.criterios, criterioId],
  );

  const filasCriterio = useMemo(() => filasDeCriterio(datos, criterio.id), [datos, criterio.id]);
  const resumenActual = datos.historico[criterio.id]?.at(-1) ?? null;

  const ccaas = useMemo(
    () => [...new Set(filasCriterio.map((f) => f.estacion.ccaa).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")),
    [filasCriterio],
  );

  const filasFiltradas = useMemo(() => {
    const q = normalize(busca);
    return filasCriterio.filter((f) => {
      if (ccaaFiltro && f.estacion.ccaa !== ccaaFiltro) return false;
      if (tipoFiltro && f.estacion.tipo !== tipoFiltro) return false;
      if (estadoFiltro && f.estado !== estadoFiltro) return false;
      if (q) {
        const texto = normalize(
          `${f.estacion.nombre} ${f.estacion.id} ${f.estacion.mun ?? ""} ${f.estacion.prov ?? ""} ${f.estacion.ccaa}`,
        );
        if (!texto.includes(q)) return false;
      }
      return true;
    });
  }, [filasCriterio, ccaaFiltro, tipoFiltro, estadoFiltro, busca]);

  const periodos = useMemo(() => datos.anos.map(String), [datos.anos]);
  const serieHistorica = datos.historico[criterio.id] ?? [];

  const graficoMedia = useMemo<GraficoPagina>(
    () => ({
      titulo: `Evolución anual de ${criterio.corto} (${datos.anos[0]}–${datos.ano})`,
      nota: `Media de las estaciones con medición fija y al menos ${criterio.capturaMin} % de datos válidos (criterio de esta página a partir del RD 102/2011, no una calificación del Ministerio${criterio.conDescuento ? "; antes del descuento de fuentes naturales" : ""}). ${criterio.tipoLimite}: ${criterio.limiteTexto}.`,
      periodos,
      unidad: criterio.unidad,
      decimales: criterio.decimales,
      desdeCero: true,
      series: [
        {
          nombre: `Media de estaciones fijas (${criterio.unidad})`,
          valores: serieHistorica.map((h) => h?.media ?? null),
        },
        {
          nombre: `Mediana (${criterio.unidad})`,
          valores: serieHistorica.map((h) => h?.mediana ?? null),
        },
      ],
    }),
    [criterio, datos.anos, datos.ano, periodos, serieHistorica],
  );

  const graficoSuperaciones = useMemo<GraficoPagina>(
    () => ({
      titulo: `Estaciones que superan el valor legal de ${criterio.corto}`,
      nota: criterio.conDescuento
        ? "Solo estaciones con medición fija y captura válida según el criterio de esta página (RD 102/2011). Se separan las que superan tras descuento oficial de intrusiones africanas de las que cumplen al descontarlas; las mediciones parciales no se cuentan aquí."
        : "Solo estaciones con medición fija y captura válida según el criterio de esta página (RD 102/2011). Las mediciones parciales no se cuentan aquí.",
      periodos,
      unidad: "estaciones",
      decimales: 0,
      desdeCero: true,
      series: criterio.conDescuento
        ? [
            {
              nombre: "Superan tras descuento natural",
              valores: serieHistorica.map((h) => h?.superan ?? null),
            },
            {
              nombre: "Cumplen tras descuento natural",
              valores: serieHistorica.map((h) => h?.descuento ?? null),
            },
          ]
        : [
            {
              nombre: "Superan el valor legal",
              valores: serieHistorica.map((h) => h?.superan ?? null),
            },
          ],
    }),
    [criterio, periodos, serieHistorica],
  );

  const o3Resumen = datos.historico.O3_VOS?.at(-1);
  const pm10Resumen = datos.historico.PM10_VLD?.at(-1);
  const no2Resumen = datos.historico.NO2_VLA?.at(-1);
  const no2Primero = datos.historico.NO2_VLA?.[0];

  const notaPb = useMemo(() => {
    const arriba = filasDeCriterio(datos, "Pb_VLA").filter((f) => f.estado === "n" && f.marcaParcial === "a");
    if (!arriba.length) return null;
    const pcts = [...new Set(arriba.map((f) => f.pDatos).filter((v): v is number => v !== null).map((v) => formatNumero(v, 2)))];
    const datosPct = pcts.length === 1 ? `un ${pcts[0]} % de datos` : "distintos porcentajes de datos";
    const zonasPb = datos.resumenZonas.filas.find(([cont, per]) => cont === "Pb" && per === "Anual");
    const zonas = zonasPb ? zonasPb[4] : "—";
    const sujeto = arriba.length === 1 ? "La medición parcial de plomo por encima del valor legal tiene" : `Las ${formatNumero(arriba.length)} mediciones parciales de plomo por encima del valor legal tienen`;
    return `${sujeto} ${datosPct}; el resumen oficial por zonas del Ministerio da ${zonas} zonas con superación de plomo.`;
  }, [datos]);

  const columnasEstaciones = useMemo<Column<EstacionMedida>[]>(() => {
    const cols: Column<EstacionMedida>[] = [
      {
        key: "estacion",
        label: "Estación",
        value: (f) => f.estacion.nombre,
        render: (f) => (
          <div>
            <button
              type="button"
              className="sv-link text-left font-medium"
              onClick={() => {
                setEstacionId(f.estacion.id);
                document.getElementById("mapa-estaciones")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
              }}
            >
              {f.estacion.nombre}
            </button>
            <div className="text-xs text-muted">
              <span className="font-mono">{f.estacion.id}</span> · {f.estacion.ccaa}
              {f.estacion.mun ? ` · ${f.estacion.mun}` : ""}
              {f.estacion.prov && f.estacion.prov !== f.estacion.mun ? ` (${f.estacion.prov})` : ""}
            </div>
            <div className="text-xs text-muted">{[f.estacion.tipo, f.estacion.area].filter(Boolean).join(" · ") || "—"}</div>
          </div>
        ),
      },
      {
        key: "valor",
        label: `Valor (${criterio.unidad})`,
        numeric: true,
        value: (f) => f.valor ?? -1,
        render: (f) =>
          f.valor === null ? (
            <span className="text-muted">sin dato</span>
          ) : (
            formatNumero(f.valor, criterio.decimales)
          ),
      },
    ];
    if (criterio.conDescuento) {
      cols.push({
        key: "desc",
        label: `Tras descuento (${criterio.unidad})`,
        numeric: true,
        value: (f) => f.valorDesc ?? -1,
        render: (f) =>
          f.valorDesc === null ? (
            <span className="text-muted">—</span>
          ) : (
            formatNumero(f.valorDesc, criterio.decimales)
          ),
      });
    }
    cols.push(
      {
        key: "datos",
        label: "Datos válidos",
        numeric: true,
        value: (f) => f.pDatos ?? -1,
        render: (f) => (
          <div>
            {f.pDatos === null ? <span className="text-muted">sin dato</span> : `${formatNumero(f.pDatos, 1)} %`}
            <div className="text-xs font-normal text-muted">{ETIQUETA_EVAL[f.evalCod]}</div>
          </div>
        ),
      },
      {
        key: "estado",
        label: "Situación legal",
        value: (f) => ({ s: 3, d: 2, n: 1, c: 0 })[f.estado],
        render: (f) => (
          <span className={`${BADGE_ESTADO[f.estado]} max-w-44 whitespace-normal text-left`}>
            <span>{etiquetaEstado(f)}</span>
          </span>
        ),
      },
    );
    return cols;
  }, [criterio]);

  const filasCriteriosTabla = useMemo(
    () =>
      datos.criterios.map((c) => ({
        criterio: c,
        resumen: datos.historico[c.id]?.at(-1) ?? null,
      })),
    [datos],
  );

  const columnasCriterios = useMemo<Column<{ criterio: CriterioAire; resumen: CalidadAire["historico"][string][number] }>[]>(
    () => [
      {
        key: "nombre",
        label: "Contaminante y criterio",
        value: (r) => r.criterio.nombre,
        render: (r) => (
          <>
            <button
              type="button"
              className="sv-link text-left font-medium"
              onClick={() => {
                setCriterioId(r.criterio.id);
                setEstacionId(null);
                document.getElementById("selector-contaminante")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              {r.criterio.nombre} ({r.criterio.valorLegislado})
            </button>
            <div className="text-xs text-muted">{r.criterio.estadisticoTexto}</div>
          </>
        ),
      },
      {
        key: "limite",
        label: "Valor legal (RD 102/2011)",
        value: (r) => r.criterio.limiteTexto,
        render: (r) => (
          <div>
            <div>{r.criterio.limiteTexto}</div>
            <div className="text-xs text-muted">{r.criterio.tipoLimite}</div>
          </div>
        ),
      },
      {
        key: "cumplen",
        label: "Cumplen",
        numeric: true,
        value: (r) => (r.resumen?.cumplen ?? 0) + (r.resumen?.descuento ?? 0),
        render: (r) =>
          r.resumen ? (
            <>
              {formatNumero(r.resumen.cumplen + r.resumen.descuento)}
              {r.resumen.descuento > 0 && (
                <span className="block text-xs text-muted">({r.resumen.descuento} tras desc.)</span>
              )}
            </>
          ) : (
            "—"
          ),
      },
      {
        key: "superan",
        label: "Superan",
        numeric: true,
        value: (r) => r.resumen?.superan ?? 0,
        render: (r) => (r.resumen ? formatNumero(r.resumen.superan) : "—"),
      },
      {
        key: "parciales",
        label: "Medición parcial",
        numeric: true,
        value: (r) => r.resumen?.parciales ?? 0,
        render: (r) =>
          r.resumen ? (
            <>
              {formatNumero(r.resumen.parciales)}
              <span className="block text-xs font-normal text-muted">{formatNumero(r.resumen.parcialesArriba)} por encima</span>
            </>
          ) : (
            "—"
          ),
      },
      {
        key: "media",
        label: "Media fija",
        numeric: true,
        value: (r) => r.resumen?.media ?? -1,
        render: (r) =>
          r.resumen?.media != null ? formatValorAire(r.resumen.media, r.criterio) : <span className="text-muted">sin dato</span>,
      },
    ],
    [],
  );

  const filasVisibles = verTodas || busca || ccaaFiltro || tipoFiltro || estadoFiltro
    ? filasFiltradas
    : filasFiltradas.slice(0, FILAS_INICIALES);

  return (
    <div>
      <PageHeader
        title={`Calidad del aire en España (${datos.ano})`}
        description={`Evaluación anual validada de ${datos.ano} en ${formatNumero(datos.estaciones.length)} estaciones de España (MITECO). Son datos consolidados de un año cerrado, no el aire de hoy.`}
      />

      <div className="sv-alert sv-alert--info mb-8 max-w-3xl">
        <div className="sv-alert__content">
          <p className="sv-alert__title">Datos validados de un año cerrado ({datos.ano}), no el aire de hoy</p>
          <p className="sv-alert__text">
            El Ministerio publica esta evaluación una vez al año tras revisar las medidas de todas las redes. Para
            medidas diarias sin revisar en tiempo reciente, consulta{" "}
            <Link to="/aire-cataluna" className="sv-link">
              Aire de Cataluña
            </Link>{" "}
            y{" "}
            <Link to="/aire-euskadi" className="sv-link">
              Aire de Euskadi
            </Link>
            .
          </p>
        </div>
      </div>

      <Cifras className="sm:grid-cols-2">
        <Cifra
          valor={formatNumero(datos.estaciones.length)}
          texto={`estaciones en la evaluación de ${datos.ano}`}
          nota={`${formatNumero(datos.estaciones.length - datos.sinCoordenadas)} con coordenadas en el mapa`}
        />
        <Cifra
          valor={formatNumero(no2Resumen?.superan ?? 0)}
          texto={`estaciones fijas sobre el límite anual de NO₂ (${datos.ano})`}
          nota={
            no2Primero
              ? `Media ${formatNumero(no2Resumen?.media ?? 0, 1)} µg/m³ en ${datos.ano}, frente a ${formatNumero(no2Primero.media ?? 0, 1)} en ${datos.anos[0]} (${formatNumero(no2Primero.superan)} sobre el límite)`
              : undefined
          }
        />
        <Cifra
          valor={formatNumero(o3Resumen?.superan ?? 0)}
          unidad={`de ${formatNumero(o3Resumen?.validas ?? 0)}`}
          texto={`estaciones fijas sobre el valor objetivo de ozono para la salud`}
          nota={`${formatNumero(o3Resumen?.parciales ?? 0)} mediciones parciales`}
        />
        <Cifra
          valor={formatNumero(pm10Resumen?.superan ?? 0)}
          texto={`${pm10Resumen?.superan === 1 ? "estación fija" : "estaciones fijas"} sobre el límite diario de PM10 tras descuento natural`}
          nota={
            pm10Resumen?.descuento
              ? `Otras ${formatNumero(pm10Resumen.descuento)} cumplen tras descontar polvo africano`
              : undefined
          }
        />
      </Cifras>

      <section id="selector-contaminante" className="mt-12 scroll-mt-6">
        <h2 className="text-2xl text-foreground">Estación a estación ({datos.ano})</h2>
        <p className="mt-1 max-w-3xl text-muted">
          Elige un contaminante y criterio legal del Real Decreto 102/2011. El mapa, la evolución histórica y la tabla
          se actualizan juntos.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {CRITERIOS_DESTACADOS.map((id) => {
            const c = datos.criterios.find((x) => x.id === id);
            if (!c) return null;
            const activo = c.id === criterio.id;
            return (
              <button
                key={c.id}
                type="button"
                className="sv-chip"
                aria-pressed={activo}
                onClick={() => {
                  setCriterioId(c.id);
                  setEstacionId(null);
                  setVerTodas(false);
                }}
              >
                {c.corto}
              </button>
            );
          })}
          <label className="ml-auto flex items-center gap-2 text-sm text-muted">
            <span>Todos los criterios ({datos.criterios.length})</span>
            <select
              className="sv-select"
              aria-label="Seleccionar contaminante y criterio legal"
              value={criterio.id}
              onChange={(e) => {
                setCriterioId(e.target.value);
                setEstacionId(null);
                setVerTodas(false);
              }}
            >
              {datos.criterios.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre} — {c.estadisticoTexto} ({c.valorLegislado})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="sv-card sv-card--panel mt-4 grid gap-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="text-xs text-muted">Contaminante y estadístico</div>
            <div className="font-semibold text-foreground">{criterio.nombre}</div>
            <div className="text-muted">
              {criterio.estadisticoTexto} ({criterio.unidad})
            </div>
          </div>
          <div>
            <div className="text-xs text-muted">{criterio.tipoLimite}</div>
            <div className="font-semibold text-foreground">{criterio.limiteTexto}</div>
            <div className="text-muted">
              Criterio de esta página a partir del RD 102/2011 (no es una calificación del Ministerio): medición fija
              con al menos {criterio.capturaMin} % de datos válidos
            </div>
          </div>
          <div>
            <div className="text-xs text-muted">Mediciones fijas con el mínimo de esta página ({datos.ano})</div>
            <div className="font-semibold text-foreground">
              {resumenActual ? formatNumero(resumenActual.validas) : "0"} de{" "}
              {resumenActual ? formatNumero(resumenActual.est) : "0"}
            </div>
            <div className="text-muted">
              Cumplen: {formatNumero(resumenActual?.cumplen ?? 0)}
              {criterio.conDescuento && resumenActual?.descuento
                ? ` · Tras descuento: ${formatNumero(resumenActual.descuento)}`
                : ""}{" "}
              · Superan: {formatNumero(resumenActual?.superan ?? 0)}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted">Medición parcial ({datos.ano})</div>
            <div className="font-semibold text-foreground">
              {resumenActual ? formatNumero(resumenActual.parciales) : "0"} estaciones
            </div>
            <div className="text-muted">
              El Ministerio también las evalúa; aquí van aparte y no entran en las medias. Por encima del valor legal
              según el Ministerio: {formatNumero(resumenActual?.parcialesArriba ?? 0)}.
            </div>
          </div>
        </div>

        <div id="mapa-estaciones" className="mt-5 scroll-mt-6">
          <AirQualityMap
            criterio={criterio}
            filas={filasCriterio}
            ano={datos.ano}
            selected={estacionId}
            onSelect={setEstacionId}
          />
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl text-foreground">Evolución {datos.anos[0]}–{datos.ano}: {criterio.corto}</h2>
        <p className="mt-1 max-w-3xl text-muted">
          Serie anual comparable elaborada con las evaluaciones oficiales del MITECO de {datos.anos[0]} a {datos.ano}.
          Solo entran las estaciones con medición fija y cobertura válida cada año.
        </p>
        <div className="mt-5 grid gap-8 lg:grid-cols-2">
          <div>
            <h3 className="text-lg font-medium text-foreground">{graficoMedia.titulo}</h3>
            <p className="mb-3 mt-1 text-sm text-muted">{graficoMedia.nota}</p>
            <Suspense fallback={<div className="h-[300px]" />}>
              <GraficoCaja grafico={graficoMedia} />
            </Suspense>
          </div>
          <div>
            <h3 className="text-lg font-medium text-foreground">{graficoSuperaciones.titulo}</h3>
            <p className="mb-3 mt-1 text-sm text-muted">{graficoSuperaciones.nota}</p>
            <Suspense fallback={<div className="h-[300px]" />}>
              <GraficoCaja grafico={graficoSuperaciones} />
            </Suspense>
          </div>
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl text-foreground">
          Tabla de estaciones ({datos.ano}): {criterio.nombre} ({criterio.valorLegislado})
        </h2>
        <p className="mt-1 max-w-3xl text-muted">
          Pulsa en el nombre de una estación para localizarla en el mapa. Las mediciones parciales muestran su valor
          medido, su porcentaje de captura y la marca oficial del Ministerio, pero van aparte y no entran en las medias.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <input
            type="search"
            className="sv-input w-full sm:w-64"
            placeholder="Buscar estación, municipio o provincia…"
            aria-label="Buscar estación, municipio o provincia"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <select
            className="sv-select"
            aria-label="Filtrar por comunidad autónoma"
            value={ccaaFiltro}
            onChange={(e) => setCcaaFiltro(e.target.value)}
          >
            <option value="">Todas las comunidades</option>
            {ccaas.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            className="sv-select"
            aria-label="Filtrar por tipo de estación"
            value={tipoFiltro}
            onChange={(e) => setTipoFiltro(e.target.value)}
          >
            <option value="">Todos los tipos</option>
            <option value="Tráfico">Tráfico</option>
            <option value="Fondo">Fondo</option>
            <option value="Industrial">Industrial</option>
          </select>
          <select
            className="sv-select"
            aria-label="Filtrar por situación legal"
            value={estadoFiltro}
            onChange={(e) => setEstadoFiltro(e.target.value)}
          >
            <option value="">Todas las situaciones</option>
            <option value="s">Supera el valor legal</option>
            {criterio.conDescuento && <option value="d">Cumple tras descuento natural</option>}
            <option value="c">Cumple el valor legal</option>
            <option value="n">Medición parcial</option>
          </select>
        </div>

        <p className="mt-3 text-xs text-muted">
          Mostrando {formatNumero(filasVisibles.length)} de {formatNumero(filasFiltradas.length)} estaciones
          {filasFiltradas.length !== filasCriterio.length
            ? ` (${formatNumero(filasCriterio.length)} en total para este criterio)`
            : ""}
          .
        </p>

        <div className="mt-2 overflow-hidden border-b border-foreground">
          <SortableTable
            caption={
              <span className="block text-sm leading-relaxed text-muted">
                {criterio.nombre} ({criterio.valorLegislado}): {criterio.estadisticoTexto} en {criterio.unidad}.{" "}
                {criterio.tipoLimite}: {criterio.limiteTexto}.
              </span>
            }
            columns={columnasEstaciones}
            rows={filasVisibles}
            rowKey={(f) => f.estacion.id}
            initialSort={{ column: "valor", direction: "descending" }}
          />
          {!filasVisibles.length && <p className="px-4 py-3 text-sm text-muted">Ninguna estación con esos filtros.</p>}
        </div>

        {!verTodas && filasFiltradas.length > filasVisibles.length && (
          <button
            type="button"
            className="sv-btn sv-btn--secondary sv-btn--sm mt-3"
            onClick={() => setVerTodas(true)}
          >
            Ver las {formatNumero(filasFiltradas.length)} estaciones
          </button>
        )}
      </section>

      <section className="mt-12">
        <h2 className="text-2xl text-foreground">Resumen de todos los contaminantes legislados ({datos.ano})</h2>
        <p className="mt-1 max-w-3xl text-muted">
          Los {datos.criterios.length} criterios legales evaluados por el MITECO en las estaciones de España, con su
          unidad, su estadístico y el valor límite legal (valor objetivo o nivel crítico cuando corresponda) del Real
          Decreto 102/2011. Pulsa en cualquiera para verlo en el mapa.
        </p>
        <div className="mt-4 overflow-hidden border-b border-foreground">
          <SortableTable
            caption={
              <span className="block text-sm leading-relaxed text-muted">
                Recuento de estaciones en {datos.ano}: mediciones fijas con el mínimo de datos de esta página
                (criterio propio a partir del RD 102/2011, no una calificación del Ministerio) y mediciones parciales
                aparte, con la marca oficial del Ministerio.
              </span>
            }
            columns={columnasCriterios}
            rows={filasCriteriosTabla}
            rowKey={(r) => r.criterio.id}
          />
        </div>
        {notaPb && <p className="mt-2 max-w-3xl text-xs text-muted">{notaPb}</p>}
      </section>

      {datos.resumenZonas.filas.length > 0 && (
        <section className="mt-12 max-w-3xl">
          <h2 className="text-2xl text-foreground">Resumen oficial por zonas de calidad del aire ({datos.ano})</h2>
          <p className="mt-1 text-muted">
            España se divide en zonas y aglomeraciones de evaluación. Basta que una estación supere el valor legal (tras
            descuento natural en PM10) para que toda la zona conste como en superación en el resumen oficial del
            Ministerio.
          </p>
          <div className="mt-4 overflow-x-auto border-b border-foreground">
            <table className="sv-table w-full text-sm">
              <thead>
                <tr>
                  <th scope="col">Contaminante</th>
                  <th scope="col">Periodo</th>
                  <th scope="col">Tipo</th>
                  <th scope="col" className="text-right">
                    Total zonas
                  </th>
                  <th scope="col" className="text-right">
                    Zonas &gt; valor legal
                  </th>
                </tr>
              </thead>
              <tbody>
                {datos.resumenZonas.filas.map(([cont, per, tipo, total, sup]) => (
                  <tr key={`${cont}-${per}-${tipo}`}>
                    <td>{cont}</td>
                    <td>{per}</td>
                    <td>{tipo === "VL" ? "Valor límite" : "Valor objetivo / nivel crítico"}</td>
                    <td className="text-right tabular-nums">{formatNumero(total)}</td>
                    <td className="text-right tabular-nums">{sup}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {datos.resumenZonas.notas.map((nota) => (
            <p key={nota} className="mt-2 text-xs text-muted">
              {nota}
            </p>
          ))}
        </section>
      )}

      <section className="mt-12 max-w-2xl">
        <h2 className="text-2xl text-foreground">Cómo leer estas cifras</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-muted">
          <li>
            <strong className="font-semibold text-foreground">No es el aire de hoy.</strong> Son los datos anuales
            validados que el Ministerio comunica a la Comisión Europea al cerrar y revisar el año completo. Para
            lecturas recientes sin validar, están las páginas de{" "}
            <Link to="/aire-cataluna" className="sv-link">
              Cataluña
            </Link>{" "}
            y{" "}
            <Link to="/aire-euskadi" className="sv-link">
              Euskadi
            </Link>
            .
          </li>
          <li>
            <strong className="font-semibold text-foreground">Sin índices propios ni etiquetas de «bueno» o «malo».</strong>{" "}
            Cada contaminante se muestra con su unidad, su estadístico y su valor legal oficial (valor límite, valor
            objetivo o nivel crítico del Real Decreto 102/2011). Que una estación cumpla el límite legal vigente no
            equivale necesariamente a cumplir las recomendaciones sanitarias más estrictas de la OMS.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Medición parcial no es «sin datos» ni «cumple».</strong>{" "}
            Una medición parcial no es una medición fija con el mínimo de datos que usamos en esta página para
            comparar años y calcular medias. El Ministerio también la evalúa y la califica en SITUACION/SUPERACION;
            aquí se muestra aparte con esa marca oficial (por debajo, por encima o sin calificar) y no entra en las
            medias ni en el histórico comparable.
          </li>
          <li>
            <strong className="font-semibold text-foreground">El mínimo de datos lo ponemos nosotros.</strong> El
            criterio de esta página para considerar una medición fija comparable sale del Real Decreto 102/2011: 85 %
            de datos válidos tras descontar un 5 % de calibración y mantenimiento en gases y partículas en continuo,
            50 % en metales pesados y 33 % en benzo(a)pireno, con estadístico completo (por ejemplo, media de 3 o 5
            años en ozono). No es una calificación del Ministerio.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Descuento de fuentes naturales en PM10.</strong> Cuando
            hay intrusiones de polvo del Sáhara, el MITECO aplica la metodología oficial del CSIC para descontar el
            aporte natural. Esas estaciones aparecen señaladas como «Cumple tras descuento natural» cuando solo
            superaban antes del descuento.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Extracto tabular leído en memoria.</strong> Los libros
            Excel originales del Ministerio incluyen datos de autoría en sus propiedades internas. La caja negra los lee
            en memoria y guarda únicamente las tablas de resultados y las coordenadas públicas de las estaciones, nunca
            la copia exacta del fichero original ni direcciones postales.
          </li>
        </ul>
      </section>

      <p className="mt-10 max-w-2xl text-xs leading-relaxed text-muted">
        Fuente: Ministerio para la Transición Ecológica y el Reto Demográfico (MITECO), Evaluación de la calidad del
        aire en España ({datos.anos[0]}–{datos.ano}) y Metainformación de estaciones ({datos.ano}).{" "}
        <a href={MITECO_AVISO_URL} className="sv-link">
          Aviso legal y condiciones de reutilización
        </a>
        .{" "}
        <a href={MITECO_DATOS_URL} className="sv-link">
          Datos oficiales del MITECO
        </a>{" "}
        y{" "}
        <a href={MITECO_HISTORICO_URL} className="sv-link">
          histórico anual
        </a>
        . El Ministerio no participa en esta página ni la respalda. La caja negra comprueba y guarda un extracto tabular
        leído en memoria{" "}
        <Link to={COMO_PATH} className="sv-link">
          cada noche
        </Link>
        . Los datos de esta página, en{" "}
        <a href="/data/caja/calidad-aire.json" download className="sv-link">
          un fichero JSON
        </a>
        .
      </p>
    </div>
  );
}
