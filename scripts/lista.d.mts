import type { Lista } from "../src/lib/api/caja";
export function lista(lee: (nombre: string) => any, hoy?: string): Lista;
export const PLAZO: Record<string, number>;
export function pasaDePlazo(id: string, periodo: string, hoy: string): boolean;
export function parada(id: string, hasta: string, hoy: string): { desde: string; corto: string; dias: number; porque: string } | null;
export function finDe(periodo: string): string;
export function enCorto(periodo: string): string;
