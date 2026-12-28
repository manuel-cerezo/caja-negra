import type { CSSProperties, ReactNode } from "react";

/** Las cifras grandes de una página, una junto a otra. */
export const Cifras = ({ children, className = "sm:grid-cols-3" }: { children: ReactNode; className?: string }) => (
  <div className={`grid gap-x-8 gap-y-6 ${className}`}>{children}</div>
);

/** Lo que ocupa la cifra, en letras de las grandes: la unidad va a poco más de la mitad de tamaño. */
const letras = (numero = "", unidad = "") => Math.max(4, numero.length + (unidad ? (unidad.length + 1) * 0.55 : 0));

/**
 * Una cifra grande con su explicación (sv-stat de Savia). «57,2 %» separa la unidad, que va más pequeña;
 * con `unidad`, la cifra va entera.
 */
export function Cifra({ valor, unidad, texto, nota, className = "" }: { valor: string; unidad?: string; texto: ReactNode; nota?: ReactNode; className?: string }) {
  const [, numero, detras] = unidad === undefined ? (/^(\S+)(?:\s(.+))?$/s.exec(valor) ?? [, valor]) : [, valor, unidad];
  return (
    // La explicación termina la frase que empieza la cifra: va detrás a la vista, y delante en el código.
    <dl className={`sv-stat sv-stat--lg cifra ${className}`} style={{ "--letras": letras(numero, detras) } as CSSProperties}>
      <dt className="sv-stat__label order-2">{texto}</dt>
      <dd className="sv-stat__value order-1 whitespace-nowrap">
        {numero}
        {detras && <span className="sv-stat__unit"> {detras}</span>}
      </dd>
      {nota && <dd className="sv-stat__note order-3">{nota}</dd>}
    </dl>
  );
}
