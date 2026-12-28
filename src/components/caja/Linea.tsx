/** La línea pequeña de cada dato de la lista: cómo ha ido, sin escala. La cifra va al lado. */
export function Linea({ serie }: { serie: (number | null)[] | null }) {
  if (!serie || serie.length < 3) return null;
  const valores = serie.filter((v): v is number => v !== null);
  const [min, max] = [Math.min(...valores), Math.max(...valores)];
  const [ancho, alto] = [112, 26];
  const x = (i: number) => 2 + (i * (ancho - 6)) / (serie.length - 1);
  const y = (v: number) => 3 + (1 - (v - min) / (max - min || 1)) * (alto - 6);
  const d = serie.map((v, i) => (v === null ? "" : `${i === 0 || serie[i - 1] === null ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)).join("");
  return (
    <svg viewBox={`0 0 ${ancho} ${alto}`} width={ancho} height={alto} aria-hidden="true">
      <path d={d} fill="none" stroke="var(--sv-chart-other)" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx={x(serie.length - 1)} cy={y(serie.at(-1) ?? min)} r="2.5" fill="var(--sv-foreground)" />
    </svg>
  );
}
