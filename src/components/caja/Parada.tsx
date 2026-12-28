import { parada } from "../../../scripts/lista.mjs";

/** El aviso de una página cuyo dato se ha quedado parado, con lo que se sabe del motivo. Nada si va en plazo. */
export function Parada({ id, hasta }: { id: string; hasta: string }) {
  const quieta = parada(id, hasta, new Date().toISOString().slice(0, 10));
  if (!quieta) return null;
  return (
    <div role="status" className="sv-alert sv-alert--warning mb-6 mt-4 max-w-2xl gap-x-0">
      <div className="sv-alert__content">
        <p className="sv-alert__title">Este dato se quedó en {/^\d/.test(quieta.desde) ? "el " : ""}{quieta.desde}</p>
        <p className="sv-alert__text">{quieta.porque}</p>
      </div>
    </div>
  );
}
