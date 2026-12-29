import { Link } from "react-router-dom";
import type { Lista } from "@/lib/api/caja";
import { INDICADORES_PATH } from "@/lib/caja";
import { Linea } from "./Linea";

/**
 * Las páginas con más que mirar (OD-111), cada una con el dato que la representa. En la de Europa, el
 * crecimiento: el paro y los precios de Eurostat no son los del INE, que salen en esta misma portada.
 */
const PAGINAS = [
  { ruta: INDICADORES_PATH, titulo: "Indicadores", que: "Los gráficos de la economía, el empleo, la vivienda y el turismo.", dato: "ipc", rotulo: "Precios, en un año" },
  { ruta: "/embalses", titulo: "Embalses", que: "Cuánta agua queda en cada cuenca, semana a semana desde 1988.", dato: "embalses", rotulo: "Agua embalsada" },
  { ruta: "/europa", titulo: "España y la Unión Europea", que: "El paro, los precios y el crecimiento, comparados.", dato: "pib-ue", rotulo: "Crecimiento de España" },
];

export function Destacadas({ lista }: { lista: Lista }) {
  const datos = lista.temas.flatMap((t) => t.datos);
  return (
    <div className="destacadas">
      {PAGINAS.map(({ ruta, titulo, que, dato, rotulo }) => {
        const d = datos.find((x) => x.id === dato);
        return (
          <Link key={ruta} to={ruta} className="destacada">
            <h3>{titulo}</h3>
            <p>{que}</p>
            {d && (
              <div className="destacada__dato">
                <span>
                  {rotulo} <b>{d.unidad ? `${d.cifra} ${d.unidad}` : d.cifra}</b>
                </span>
                <Linea serie={d.serie} />
              </div>
            )}
          </Link>
        );
      })}
    </div>
  );
}
