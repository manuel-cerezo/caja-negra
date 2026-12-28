// Cómo va la caja negra (OD-96): noches, huecos, fuentes que fallan y espacio. Solo lee.
import { CONFIG, diaEspanol, leerRegistro, ocupado } from "./nucleo.mjs";
import { leerSubidas, pendientes } from "./r2.mjs";

const bien = (l) => l.resultado === "nueva" || l.resultado === "igual";
const megas = (bytes) => `${(bytes / 1e6).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
const siguiente = (dia) => new Date(Date.parse(`${dia}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Cada noche desde la primera, también las que no tienen ni una línea. */
export function resumir(registro, { desde, hasta }, hoy) {
  const noches = [];
  for (let dia = desde; (!hasta || dia <= hasta) && dia <= hoy; dia = siguiente(dia)) {
    const lineas = registro.filter((l) => l.noche === dia);
    const intentos = new Map(lineas.filter((l) => l.tipo === "intento").map((l) => [l.fuente, l]));
    const pedidas = [...new Set(lineas.filter((l) => l.tipo === "inicio").flatMap((l) => l.fuentes))];
    // Un periodo nuevo que la fuente aún no ha publicado no es un hueco.
    const esperadas = pedidas.filter((id) => intentos.get(id)?.resultado !== "aún no");
    const fallos = esperadas.filter((id) => !intentos.has(id) || !bien(intentos.get(id))).map((id) => ({ id, error: intentos.get(id)?.error ?? "no se llegó a pedir" }));
    noches.push({
      dia,
      arranco: lineas.length > 0,
      // Hay alguna pasada que empezó y ninguna que acabara después.
      cortada: lineas.findLastIndex((l) => l.tipo === "inicio") > lineas.findLastIndex((l) => l.tipo === "fin"),
      esperadas: esperadas.length,
      grabadas: esperadas.length - fallos.length,
      nuevas: [...intentos.values()].filter((l) => l.resultado === "nueva").length,
      bytes: [...intentos.values()].reduce((s, l) => s + (l.comprimido ?? 0), 0),
      fallos,
      esperando: pedidas.filter((id) => !esperadas.includes(id)),
    });
  }
  return noches;
}

export function estado({ datos, fuentes: lista, config: ajustes = {}, ahora = new Date() }) {
  const config = { ...CONFIG, ...ajustes };
  const hoy = diaEspanol(ahora);
  const fuentes = typeof lista === "function" ? lista(hoy) : lista;
  const noches = resumir(leerRegistro(datos), config, hoy);
  const enMarcha = (n) => n.dia === hoy && !n.arranco;
  const sinArrancar = noches.filter((n) => !n.arranco && !enMarcha(n));
  const conDatos = noches.filter((n) => n.grabadas > 0);
  const plazo = config.hasta ? ` de ${Math.round((Date.parse(config.hasta) - Date.parse(config.desde)) / 86_400_000) + 1} (del ${config.desde} al ${config.hasta})` : `, desde el ${config.desde}`;
  const salida = [
    `Caja negra: ${conDatos.length} noches grabadas${plazo}. ${fuentes.length} fuentes en la lista.`,
    `Noches sin grabar nada: ${noches.filter((n) => !n.grabadas && !enMarcha(n)).map((n) => n.dia).join(", ") || "ninguna"}.`,
    "",
  ];
  for (const n of noches) {
    if (enMarcha(n)) salida.push(`${n.dia}  aún no se ha grabado`);
    else if (!n.arranco) salida.push(`${n.dia}  HUECO: el programa no arrancó`);
    else salida.push(`${n.dia}  ${n.grabadas} de ${n.esperadas} fuentes, ${n.nuevas} con cambios, ${megas(n.bytes)}${n.fallos.length ? `, ${n.fallos.length} HUECOS` : ""}${n.cortada ? ", CORTADA: no llegó al final" : ""}`);
  }
  const porFuente = new Map();
  for (const n of noches) for (const f of n.fallos) porFuente.set(f.id, { veces: (porFuente.get(f.id)?.veces ?? 0) + 1, dia: n.dia, error: f.error });
  salida.push("", porFuente.size ? "Fuentes con huecos (noches, última vez y motivo):" : "Ninguna fuente ha fallado.");
  for (const [id, f] of [...porFuente].sort((a, b) => b[1].veces - a[1].veces)) {
    const pedida = noches.filter((n) => n.arranco).length;
    salida.push(`  ${id}: ${f.veces} de ${pedida}, ${f.dia}, ${f.error}${fuentes.some((x) => x.id === id) ? "" : " (ya no está en la lista)"}`);
  }
  const esperando = noches.findLast((n) => n.arranco)?.esperando ?? [];
  if (esperando.length) salida.push(`Periodos nuevos que aún no han salido: ${esperando.join(", ")}.`);
  const subidas = leerSubidas(datos);
  const subido = subidas.filter((l) => l.ok);
  const faltan = pendientes(datos);
  const ultima = subidas.at(-1);
  salida.push(
    "",
    `En disco: ${megas(ocupado(datos))} de ${megas(config.topeTotal)} (${((100 * ocupado(datos)) / config.topeTotal).toFixed(1).replace(".", ",")} %).`,
    `En R2: ${subido.length} ficheros, ${megas(subido.reduce((s, l) => s + l.bytes, 0))}. Por subir: ${faltan.length}, ${megas(faltan.reduce((s, f) => s + f.bytes, 0))}.${ultima && !ultima.ok ? ` Último intento, ${ultima.hora}: ${ultima.error}.` : ""}`,
  );
  return { texto: salida.join("\n"), sinArrancar, noches };
}
