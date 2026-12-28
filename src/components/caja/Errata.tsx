import type { Cambio } from "@/lib/api/caja";
import { esRomano } from "@/lib/caja";

/**
 * «Antes III, ahora II-III»: la pieza de la casa. Lo de antes va tachado (<del>) y lo de ahora, resaltado
 * (<ins>); las palabras lo dicen también, para quien no vea ni la raya ni el color.
 */
export function Errata({ cambio, className = "" }: { cambio: Cambio; className?: string }) {
  const { antes, ahora, unidad, tipo } = cambio;
  const con = (v: string) => (unidad ? `${v} ${unidad}` : v);
  return (
    <p className={`errata ${className}`}>
      Antes {antes === null || tipo === "rellenada" ? "en blanco" : <del className={esRomano(antes) ? "romano" : undefined}>{con(antes)}</del>}, ahora{" "}
      <ins>{ahora === null ? (tipo === "borrada" ? "en blanco" : "ya no sale") : con(ahora)}</ins>
    </p>
  );
}

export function Aviso({ avisada }: { avisada?: boolean }) {
  if (avisada === undefined) return null;
  return <span className="sv-badge">{avisada ? "Avisado: era provisional" : "Sin avisar"}</span>;
}
