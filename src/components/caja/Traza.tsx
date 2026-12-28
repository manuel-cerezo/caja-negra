import { useState } from "react";
import type { Noche } from "@/lib/api/caja";
import { DICE, estadoDe, fuente, MARCAS, mayuscula, TEMAS, vistazo } from "@/lib/caja";

const n = (cuantas: number) => ({ "--n": cuantas }) as React.CSSProperties;

/** Todas las fuentes en fila, por temas: quien salta es quien ha cambiado esa noche. Debajo, lo dice con palabras. */
export function Traza({ noche }: { noche: Noche }) {
  const [vista, setVista] = useState<string | null>(null);
  const frase = vistazo(noche);
  const mira = (e: React.SyntheticEvent) => {
    const id = (e.target as Element).closest<HTMLElement>("[data-fuente]")?.dataset.fuente;
    if (id) setVista(id);
  };
  return (
    <div className="traza">
      <div className="traza__cinta" role="img" aria-label={frase} onPointerOver={mira} onClick={mira} onPointerLeave={() => setVista(null)}>
        {TEMAS.map(([tema, ids]) => (
          <span key={tema} className="traza__tema" style={n(ids.length)}>
            {ids.map((id) => (
              <span key={id} className="traza__f" data-fuente={id} data-e={MARCAS[estadoDe(noche, id)]}>
                <i />
              </span>
            ))}
          </span>
        ))}
      </div>
      <div className="traza__pie" aria-hidden="true">
        {TEMAS.map(([tema, ids]) => (
          <span key={tema} style={n(ids.length)}>
            {tema}
          </span>
        ))}
      </div>
      <p className="text-sm">
        {vista ? (
          <>
            <b className="font-medium">{fuente(vista)?.nombre}</b>: {DICE[estadoDe(noche, vista)]}
          </>
        ) : (
          frase
        )}
      </p>
      <Leyenda />
    </div>
  );
}

const LEYENDA = [
  ["corregida", "cifra ya publicada que cambia"],
  ["nuevo", "dato nuevo"],
  ["sin-importancia", "cambio sin importancia"],
  ["igual", "igual"],
  ["sin-respuesta", "no respondió"],
];
const Leyenda = () => (
  <ul className="leyenda">
    {LEYENDA.map(([marca, texto]) => (
      <li key={marca}>
        <i className={`m-${marca}`} />
        {mayuscula(texto)}
      </li>
    ))}
  </ul>
);
