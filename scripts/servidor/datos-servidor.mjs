// Lógica pura de las actualizaciones de datos desde el servidor (OD-98): qué tareas hay, cuándo
// toca cada una y qué se cuenta de cómo han ido. La usa actualizar-datos.mjs, que es quien toca
// git, la red y el disco.
import { shiftDate } from "../carburantes.mjs";

/**
 * Las tandas de cada día, en hora de España. El temporizador (opendata-datos.timer) despierta al
 * lanzador a estas horas y él mira qué toca: así los datos que caen juntos salen en un solo push.
 * No coinciden con los carburantes (8:17 y 13:17) y dejan libre la noche.
 */
export const TANDAS = ["09:20", "11:20", "13:40", "15:20", "17:20", "19:20"];

const LABORABLES = [1, 2, 3, 4, 5];
const cada = (dias, desde, hasta) => {
  const lista = [];
  for (let dia = desde; dia <= hasta; dia += dias) lista.push(dia);
  return lista;
};
const datos = (...nombres) => nombres.map((nombre) => `public/data/${nombre}`);

const BOLETIN = datos("embalses.json", "embalses-historico.json", "embalses.csv", "embalses-historico.csv");

/**
 * Una fila por dato, sacada de su acción de .github/workflows/, que se queda para lanzarla a mano.
 * - `cuando`: a qué horas (de TANDAS) y, si no es a diario, qué días de la semana (1 = lunes), del
 *   mes y qué meses;
 * - `pasos`: los scripts de scripts/ que ejecuta, en orden. `opcional`: si falla, se avisa y se
 *   sigue; es su nombre en el aviso. `sigueSi`: si lo que escribe no casa, no hay nada nuevo y no se hace el resto;
 * - `minutos`: el límite de todos los pasos juntos; cada paso puede tener uno menor;
 * - `ficheros`: lo único que puede subir;
 * - `mensaje`: el del commit. `lee(nombre)` da un JSON de public/data ya actualizado;
 * - `tolera`: cuántos fallos seguidos se dejan pasar antes de avisar (0 si no se dice);
 * - `clave`: la variable secreta que necesita, y solo se le da a ella. `claveRechazada`: por qué
 *   motivo de fallo (`motivo`) se sabe que la fuente no la acepta, y qué se avisa entonces (`aviso`);
 * - `enGitHub`: por qué sigue publicándola GitHub. Aquí no se ejecuta, y su acción conserva el
 *   `schedule`. Las demás no lo tienen: un test comprueba que nunca publican los dos, ni ninguno;
 * - `soloServidor`: por qué no tiene acción en GitHub, ni para lanzarla a mano.
 */
export const TAREAS = [
  {
    // La primera, para que sus miniaturas no dependan de otros datos recién descargados.
    nombre: "embalses",
    // El MITECO publica los martes a mediodía, pero los festivos lo retrasan y la API puede ir un
    // día por detrás: se mira varias veces de martes a viernes.
    cuando: { horas: TANDAS, semana: [2, 3, 4, 5] },
    minutos: 20,
    pasos: [
      { script: "actualizar-embalses.mjs" },
      // La lluvia, los ríos y las aguas subterráneas salen del mismo boletín, y la electricidad, de
      // Red Eléctrica. Si fallan, los embalses se publican igual.
      { script: "actualizar-lluvia.mjs", opcional: "la lluvia" },
      { script: "actualizar-lluvia-acumulada.mjs", opcional: "la lluvia acumulada" },
      { script: "actualizar-rios.mjs", opcional: "los ríos" },
      { script: "actualizar-hidraulica.mjs", opcional: "la hidráulica", minutos: 6 },
      { script: "actualizar-electricidad.mjs", opcional: "la electricidad", minutos: 8 },
      { script: "actualizar-subterraneas.mjs", opcional: "las aguas subterráneas" },
    ],
    // Las miniaturas llevan los datos: se rehacen si cambia alguno de estos ficheros. Si fallan, el
    // boletín se publica igual, con las de antes.
    miniaturas: BOLETIN,
    ficheros: [
      ...BOLETIN,
      ...datos("lluvia.json", "lluvia-acumulada.json", "rios.json", "hidraulica.json", "electricidad.json", "subterraneas.json"),
      "public/og",
    ],
    mensaje: (lee) => `data: boletín de embalses del ${lee("embalses").date}`,
    // Falla si pilla al Ministerio a medio cargar; dos horas después suele estar bien.
    tolera: 1,
  },
  {
    nombre: "indicadores",
    // El INE publica a las 9:00 de los días laborables: se mira después y al mediodía.
    cuando: { horas: ["09:20", "11:20", "13:40"], semana: LABORABLES },
    minutos: 10,
    pasos: [{ script: "actualizar-indicadores.mjs" }],
    ficheros: datos("indicadores.json", "paro-provincias.json"),
    mensaje: (_lee, hoy) => `data: indicadores del INE del ${hoy}`,
    tolera: 1,
  },
  {
    nombre: "ceuta-melilla",
    // Una lectura al día del SAIH Guadalquivir.
    cuando: { horas: ["09:20"] },
    minutos: 10,
    pasos: [{ script: "actualizar-ceuta-melilla.mjs" }],
    ficheros: datos("ceuta-melilla.json"),
    mensaje: (lee) => `data(embalses): Ceuta y Melilla, lectura del ${lee("ceuta-melilla").updated.slice(0, 10)} (OD-16)`,
    tolera: 2,
  },
  {
    nombre: "cipaj",
    // Solo cambia si lo hacen los anuncios o si la última comprobación, que la página dice, tiene
    // ya una semana.
    cuando: { horas: ["09:20"] },
    minutos: 10,
    pasos: [{ script: "actualizar-cipaj.mjs" }],
    ficheros: datos("cipaj.json"),
    mensaje: (_lee, hoy) => `data: anuncios del CIPAJ del ${hoy}`,
    tolera: 2,
  },
  {
    nombre: "trafico",
    // La DGT rehace su informe cada mañana, hacia las 9.
    cuando: { horas: ["11:20"] },
    minutos: 10,
    pasos: [{ script: "actualizar-trafico.mjs" }],
    ficheros: datos("trafico.json"),
    mensaje: (lee) => `data(trafico): muertos en carretera hasta el ${lee("trafico").until} (OD-61)`,
  },
  {
    nombre: "paro-registrado",
    // El SEPE pone al día su fichero hacia la segunda semana de cada mes, y a veces no responde.
    cuando: { horas: ["11:20"], semana: LABORABLES },
    minutos: 20,
    pasos: [{ script: "actualizar-paro-registrado.mjs" }],
    ficheros: datos("paro-registrado.json"),
    mensaje: (lee) => `data(paro): paro registrado de ${lee("paro-registrado").months.at(-1)} (OD-49)`,
    tolera: 2,
  },
  {
    nombre: "afiliados",
    // La Seguridad Social los da el segundo día laborable de cada mes, y las provincias, después.
    cuando: { horas: ["11:20"], semana: LABORABLES },
    minutos: 20,
    pasos: [{ script: "actualizar-afiliados.mjs" }],
    ficheros: datos("afiliados.json"),
    mensaje: (lee) => `data(paro): afiliados a la Seguridad Social de ${lee("afiliados").months.at(-1)} (OD-55)`,
    tolera: 2,
  },
  {
    nombre: "temperatura",
    clave: "AEMET_API_KEY",
    // AEMET lo dice en el `estado` de su JSON, venga o no también en el código HTTP. Al renovar la
    // clave, la fecha se cambia aquí y en el README («Temperatura»).
    claveRechazada: {
      motivo: /^AEMET \S+: (?:40[13]\b|.*api.?key)/i,
      aviso: "AEMET no acepta la clave de la temperatura: puede haber caducado (28/03/2027)",
    },
    // AEMET publica con unos cuatro días de retraso, y no todas las estaciones a la vez.
    cuando: { horas: ["11:20", "19:20"] },
    minutos: 20,
    pasos: [{ script: "actualizar-temperatura.mjs" }],
    ficheros: datos("temperatura.json"),
    mensaje: (lee) => `data(temperatura): semana del ${lee("temperatura").from} al ${lee("temperatura").to} (OD-50)`,
    tolera: 1,
  },
  {
    nombre: "hipotecas",
    // El Banco de España: el Euríbor, los primeros días laborables; las hipotecas, unos días después.
    cuando: { horas: ["17:20"] },
    minutos: 10,
    pasos: [{ script: "actualizar-hipotecas.mjs" }],
    ficheros: datos("hipotecas.json"),
    mensaje: (_lee, hoy) => `data: Euríbor e hipotecas del ${hoy} (OD-51)`,
  },
  {
    nombre: "aceite",
    // España comunica cada semana antes del miércoles siguiente a mediodía: el viernes, con margen.
    cuando: { horas: ["11:20"], semana: [5] },
    minutos: 15,
    pasos: [{ script: "actualizar-aceite.mjs" }],
    ficheros: datos("aceite.json"),
    mensaje: (lee) => `data(aceite): precios en origen de la semana del ${lee("aceite").weeks.at(-1)} (OD-64)`,
  },
  {
    nombre: "defunciones",
    // El INE las publica una vez al mes, un miércoles a las 9:00, y a veces corrige algo entre medias.
    cuando: { horas: ["11:20"], semana: [3] },
    minutos: 15,
    pasos: [{ script: "actualizar-defunciones.mjs" }],
    ficheros: datos("defunciones.json"),
    mensaje: (lee) => `data(defunciones): defunciones semanales hasta ${lee("defunciones").weeks.at(-1)} (OD-54)`,
  },
  {
    nombre: "incendios",
    // EFFIS cierra cada semana en miércoles (2026), jueves (2027) o viernes (2028).
    cuando: { horas: ["11:20"], semana: [6] },
    minutos: 15,
    pasos: [{ script: "actualizar-incendios.mjs" }],
    ficheros: datos("incendios.json"),
    mensaje: (lee) => `data(incendios): superficie quemada hasta el ${lee("incendios").until} (OD-58)`,
  },
  {
    nombre: "aeropuertos",
    // Eurostat publica por lotes y con retraso, a las 11:00.
    cuando: { horas: ["11:20"], mes: [5, 12, 19, 26] },
    minutos: 15,
    pasos: [{ script: "actualizar-aeropuertos.mjs" }],
    ficheros: datos("aeropuertos.json"),
    mensaje: (lee) => `data(aeropuertos): pasajeros de ${lee("aeropuertos").month} (OD-46)`,
  },
  {
    nombre: "baleares",
    // El mes anterior puede llegar tarde: se reintenta durante el mes.
    cuando: { horas: ["11:20"], mes: [6, 13, 20, 27] },
    minutos: 10,
    pasos: [{ script: "actualizar-baleares.mjs" }],
    ficheros: datos("baleares.json"),
    mensaje: (lee) => `data(baleares): reservas de ${lee("baleares").reserves.month} (OD-19)`,
  },
  {
    nombre: "presas-gran-canaria",
    // El Consejo Insular de Aguas publica el nivel a fin de mes unos días después.
    cuando: { horas: ["11:20"], mes: cada(5, 2, 27) },
    minutos: 10,
    pasos: [{ script: "actualizar-presas-gran-canaria.mjs" }],
    ficheros: datos("presas-gran-canaria.json"),
    mensaje: (lee) => `data(embalses): presas de Gran Canaria a fin de ${lee("presas-gran-canaria").month} (OD-17)`,
  },
  {
    nombre: "vivienda",
    // El Ministerio da cada trimestre dos o tres meses después de que acabe, sin día fijo.
    cuando: { horas: ["11:20"], mes: cada(6, 3, 27) },
    minutos: 15,
    pasos: [{ script: "actualizar-vivienda.mjs" }],
    ficheros: datos("vivienda.json"),
    mensaje: (lee) => `data(vivienda): valor tasado hasta ${lee("vivienda").quarters.at(-1)} (OD-65)`,
  },
  {
    nombre: "captaciones",
    // El inventario del Consejo Insular de Aguas de Tenerife cambia pocas veces al año.
    cuando: { horas: ["11:20"], mes: [9] },
    minutos: 10,
    pasos: [{ script: "actualizar-captaciones.mjs" }],
    ficheros: datos("captaciones-tenerife.json"),
    mensaje: (lee) => `data(islas): captaciones de Tenerife, inventario de ${lee("captaciones-tenerife").updated} (OD-40)`,
  },
  {
    nombre: "banda-ancha",
    // La CNMC publica cada mes, casi siempre en la segunda quincena y sin día fijo.
    cuando: { horas: ["11:20"], mes: [28] },
    minutos: 15,
    pasos: [{ script: "actualizar-banda-ancha.mjs" }],
    ficheros: datos("banda-ancha.json"),
    mensaje: (lee) => `data(banda-ancha): líneas hasta ${lee("banda-ancha").months.at(-1)} (OD-66)`,
  },
  {
    nombre: "padron",
    // El INE lo publica una vez al año, en diciembre. Si la fecha de la tabla no ha cambiado, el
    // script acaba sin descargar nada.
    cuando: { horas: ["11:20"], mes: cada(4, 1, 31), meses: [1, 12] },
    minutos: 30,
    pasos: [{ script: "actualizar-padron.mjs" }],
    ficheros: datos("padron.json", "padron"),
    mensaje: (lee) => `data(padron): población de los municipios a 1 de enero de ${lee("padron").years.at(-1)} (OD-80)`,
  },
  {
    nombre: "criminalidad",
    // El balance de cada trimestre sale entre uno y cuatro meses después, sin día fijo.
    cuando: { horas: ["13:40"], mes: [4, 18] },
    minutos: 15,
    pasos: [{ script: "actualizar-criminalidad.mjs" }],
    ficheros: datos("criminalidad.json"),
    mensaje: (lee) => `data(criminalidad): delitos conocidos hasta el ${lee("criminalidad").until} (OD-62)`,
  },
  {
    nombre: "escasez",
    // El informe sale una vez al mes, sin día fijo, en día laborable y por la mañana (el último
    // visto, a las 15 h de España): se mira cada tres días, por la tarde.
    cuando: { horas: ["15:20"], mes: cada(3, 1, 31) },
    minutos: 10,
    pasos: [
      // Mira la página y la cabecera del PDF: sin informe nuevo no se descarga nada más.
      { script: "mirar-escasez.mjs", sigueSi: /^Hay informe nuevo/m },
      { script: "actualizar-escasez.mjs" },
    ],
    ficheros: datos("escasez.json"),
    mensaje: (lee) => `data: escasez de agua a ${lee("escasez").date}`,
  },
  {
    nombre: "caja-negra",
    // Se graba a las 4:10 (y a las 8:10 lo que falló) y se compara a las 8:40. La segunda, por si el
    // comparador se retrasa.
    cuando: { horas: ["09:20", "11:20"] },
    minutos: 5,
    // No pide nada a nadie: lee lo grabado cada noche en este servidor (~/.local/share/caja-negra).
    soloServidor: "lo grabado cada noche solo está en el servidor",
    pasos: [{ script: "actualizar-cambios.mjs" }, { script: "actualizar-caja.mjs", opcional: "las páginas de la caja negra" }],
    ficheros: datos("cambios.json", "cambios", "caja", "terremotos.json"),
    mensaje: (lee) => `data(cambios): la noche del ${lee("cambios").noches[0].noche} (OD-102)`,
  },
];

const HORARIO = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", dateStyle: "short", timeStyle: "short" });

/** La fecha y la hora de España, «2026-12-28T11:20»: así se comparan como textos. */
export const horaLocal = (fecha = new Date()) => HORARIO.format(fecha).replace(" ", "T");

/** De 1:00 a 8:00 no se hace nada: la noche es de otros trabajos, y lo pendiente espera a las 9:20. */
export const esDeNoche = (ahora) => ahora.slice(11) >= "01:00" && ahora.slice(11) < "08:00";

/** Si un día (AAAA-MM-DD) es de los de la tarea. */
function esSuDia({ semana, mes, meses }, dia) {
  const fecha = new Date(`${dia}T00:00:00Z`);
  return (
    (!semana || semana.includes(fecha.getUTCDay() || 7)) &&
    (!mes || mes.includes(fecha.getUTCDate())) &&
    (!meses || meses.includes(fecha.getUTCMonth() + 1))
  );
}

/** El turno más cercano a `ahora` hacia atrás (paso -1, él incluido) o hacia delante (paso 1). */
function busca(cuando, ahora, paso) {
  const vale = (turno) => (paso < 0 ? turno <= ahora : turno > ahora);
  // Ninguna tarea pasa un año entero sin tocar.
  for (let n = 0, dia = ahora.slice(0, 10); n <= 366; n++, dia = shiftDate(dia, paso)) {
    if (!esSuDia(cuando, dia)) continue;
    const turnos = cuando.horas.map((hora) => `${dia}T${hora}`).filter(vale).sort();
    if (turnos.length) return paso < 0 ? turnos.at(-1) : turnos[0];
  }
  return null;
}
export const ultimoTurno = (cuando, ahora) => busca(cuando, ahora, -1);
export const proximoTurno = (cuando, ahora) => busca(cuando, ahora, 1);

/**
 * El turno que está sin hacer, o null. Se compara con el último hecho, no con la hora: si el
 * servidor estaba apagado, la tanda anterior seguía en marcha o el push no salió, le toca en la
 * siguiente, sea la hora que sea. Varios perdidos cuentan como uno.
 */
export function turnoPendiente(tarea, estado, ahora) {
  if (tarea.enGitHub) return null;
  const ultimo = ultimoTurno(tarea.cuando, ahora);
  return ultimo > (estado[tarea.nombre]?.turno ?? sinEstrenar(ahora)) ? ultimo : null;
}

/** Una tarea que nunca ha corrido aquí empieza por los turnos de hoy: los de antes los hizo GitHub. */
export const sinEstrenar = (ahora) => `${shiftDate(ahora.slice(0, 10), -1)}T23:59`;

/** Algunos scripts, si la fuente falla, lo avisan, dejan el fichero como estaba y acaban bien. */
const CONSERVA = /^::warning::(.*?)[.:] [Ss]e conservan? .*$/m;

const corta = (texto) => (texto.length > 300 ? `${texto.slice(0, 299)}…` : texto);

/** Los avisos de un script (`::warning::`), sin repetir. */
export const avisosDe = (salida) => [...new Set([...salida.matchAll(/^::warning::(.*)$/gm)].map((m) => corta(m[1])))];

/** Por qué ha fallado un script, por lo que ha escrito y su código de salida; null si no ha fallado. */
export function falloDe(salida, codigo) {
  if (codigo === 0) {
    const conserva = CONSERVA.exec(salida);
    return conserva && corta(conserva[1]);
  }
  if (codigo === 124 || codigo === 137) return "ha pasado de su límite de tiempo";
  const mensaje = /^(?:Uncaught )?\w*(?:Error|Exception)(?: \[\w+\])?: (.+)$/m.exec(salida)?.[1];
  const causa = /\[cause\]: (?:\w*Error: )?(.+?)(?: \{)?$/m.exec(salida)?.[1];
  // Los errores de Playwright no llevan «Error:» delante: es lo que Node pone tras señalar la línea.
  const senalado = /^ *\^\n\n(.+)$/m.exec(salida)?.[1];
  const ultima = salida.trim().split("\n").at(-1);
  return corta([mensaje ?? senalado ?? (ultima || `código de salida ${codigo}`), causa && `(${causa})`].filter(Boolean).join(" "));
}

/** Qué comprobación del hook ha fallado: la primera prueba que falla o, si no hay, el paso. */
export function falloDelHook(salida) {
  const prueba = /^\s*FAIL\s+(.+)$/m.exec(salida)?.[1];
  const paso = /`(npm run \w+)` ha fallado/.exec(salida)?.[1];
  return corta(prueba ?? paso ?? "las comprobaciones del hook");
}

/**
 * Si al hook solo le ha faltado tiempo: todas las pruebas que fallan han pasado de su límite. Con la
 * máquina cargada ocurre, y no es culpa de ningún dato. Vitest pone el error tras las líneas FAIL.
 */
export function soloPorTiempo(salida) {
  const errores = [...salida.matchAll(/^ *FAIL .+\n(?! *FAIL )(.*)$/gm)].map((m) => m[1]);
  return errores.length > 0 && errores.every((e) => /^Error: (?:Test|Hook) timed out in \d+ms/.test(e));
}

/**
 * Los elementos de `lista` que hacen fallar `comprueba(elementos)`, partiendo por la mitad: con uno
 * malo entre ocho son seis comprobaciones, y no ocho. Cada mitad se prueba junto con lo ya dado por
 * bueno, así que lo que queda al quitar los malos ha pasado junto.
 * `yaFalla`: la lista entera acaba de fallar. Si es de uno solo se repite, por si fue casualidad.
 */
export async function culpables(lista, comprueba, { yaFalla = false, sanos = [] } = {}) {
  if (!lista.length) return [];
  if (!(yaFalla && lista.length > 1) && (await comprueba([...sanos, ...lista]))) return [];
  if (lista.length === 1) return lista;
  const mitad = Math.ceil(lista.length / 2);
  const primeros = lista.slice(0, mitad);
  const malos = await culpables(primeros, comprueba, { sanos });
  const buenos = primeros.filter((x) => !malos.includes(x));
  return [...malos, ...(await culpables(lista.slice(mitad), comprueba, { sanos: [...sanos, ...buenos] }))];
}

/** El estado de un dato tras ir bien, con o sin algo nuevo que publicar. */
export const anotaBien = (previo, { turno, ahora, avisos = [], publicado = null }) => ({
  ...previo,
  turno: turno ?? previo?.turno,
  bien: ahora,
  seguidos: 0,
  avisos,
  publicado: publicado ? { cuando: ahora, ...publicado } : (previo?.publicado ?? null),
});

/**
 * Lo opcional de un dato que ha fallado y aún no se ha contado, tras una pasada en la que el dato
 * principal ha ido bien. `resultados` son sus partes: { nombre: motivo, o null si ha ido bien }.
 * Lo que se arregla deja de estar pendiente; lo que ya se contó hoy no vuelve a estarlo.
 */
export function anotaOpcionales({ avisado, pendientes } = {}, resultados, ahora) {
  const quedan = { ...pendientes };
  const contadas = avisado?.dia === ahora.slice(0, 10) ? avisado.partes : [];
  for (const [parte, motivo] of Object.entries(resultados)) {
    if (!motivo) delete quedan[parte];
    else if (!contadas.includes(parte)) quedan[parte] = { cuando: ahora, motivo };
  }
  return { avisado, pendientes: quedan };
}

/**
 * El mensaje sobre lo opcional que ha fallado, o null si no toca: uno al día por dato, con todo
 * junto, y nunca mientras falle el dato principal, que tiene su propio aviso.
 */
export function mensajeOpcionales(nombre, { seguidos, bien, publicado, opcionales } = {}, ahora) {
  const pendientes = Object.entries(opcionales?.pendientes ?? {});
  if (!pendientes.length || seguidos || opcionales.avisado?.dia === ahora.slice(0, 10)) return null;
  // Lo publicado en la última pasada buena; si no publicó nada, es que no había nada nuevo.
  const principal =
    publicado?.cuando === bien ? `lo nuevo ya está publicado (${publicado.commit})` : "no había nada nuevo que subir";
  return [
    `⚠️ OpenData, ${nombre}: el dato principal está bien y ${principal}, pero ha fallado:`,
    ...pendientes.map(([parte, { cuando, motivo }]) => `- ${parte} (${fecha(cuando, ahora)}): ${motivo}`),
    "De eso se queda lo anterior.",
  ].join("\n");
}

/**
 * El mensaje sobre los datos que se han parado (`parada`, de scripts/lista.mjs) y aún no se han dicho, o
 * null. Que un dato no falle no quiere decir que avance: la fuente puede cerrar su tabla y seguir dándola.
 */
export function mensajeParados(parados, dichos = []) {
  const nuevos = parados.filter(({ id }) => !dichos.includes(id));
  if (!nuevos.length) return null;
  return [
    "⚠️ OpenData: no falla nada, pero hay datos que llevan parados más de lo normal:",
    ...nuevos.map(({ nombre, parada }) => `- ${nombre}: último dato, ${parada.desde} (hace ${parada.dias} días). ${parada.porque}`),
    "Mira si la fuente ha cambiado de tabla.",
  ].join("\n");
}

/** El mensaje si el dato falla porque la fuente no acepta su clave, o null si falla por otra cosa. */
export function mensajeClave({ claveRechazada }, motivo) {
  if (!claveRechazada?.motivo.test(motivo)) return null;
  return `⚠️ OpenData: ${claveRechazada.aviso}. La web sigue con lo publicado. Cómo cambiarla está en el README.`;
}

/** El estado de un dato tras fallar. */
export const anotaFallo = (previo, { turno, ahora, motivo }) => ({
  ...previo,
  turno: turno ?? previo?.turno,
  seguidos: (previo?.seguidos ?? 0) + 1,
  desde: previo?.seguidos ? previo.desde : ahora,
  avisos: [],
  fallo: { cuando: ahora, motivo },
});

const HORA = 3_600_000;
const horasEntre = (antes, despues) => (Date.parse(`${despues}Z`) - Date.parse(`${antes}Z`)) / HORA;
/** Horas entre avisos de un mismo dato. Quien manda el aviso calla 12 horas por servicio. */
const PAUSA = 13;
const OTRO_MOTIVO = 24;
const RECORDATORIO = 7 * 24;

/**
 * Si hay que avisar de un dato que acaba de fallar: al empezar a fallar, si cambia el motivo (como
 * mucho una vez al día) y, si sigue igual, cada semana. Dentro de la pausa el aviso se perdería, así
 * que no se da por hecho: `avisado` no cambia y se vuelve a intentar en la pasada siguiente.
 * `ya`: sin esperar a los fallos que la tarea deja pasar.
 */
export function tocaAvisar({ seguidos, desde, fallo, avisado }, { tolera = 0, ya = false } = {}) {
  if (!ya && seguidos <= tolera) return false;
  if (!avisado) return true;
  const horas = horasEntre(avisado.cuando, fallo.cuando);
  if (horas < PAUSA) return false;
  if (avisado.desde !== desde) return true;
  return horas >= (avisado.motivo === fallo.motivo ? RECORDATORIO : OTRO_MOTIVO);
}

/** «28/12 11:20», con el año si no es el de hoy. */
function fecha(cuando, ahora) {
  if (!cuando) return "nunca";
  const [ano, mes, dia] = cuando.slice(0, 10).split("-");
  return `${dia}/${mes}${ano === ahora.slice(0, 4) ? "" : `/${ano}`} ${cuando.slice(11)}`;
}

/** Cómo va cada dato, con los que fallan delante. */
export function resumen(estado, ahora, tareas = TAREAS) {
  const f = (cuando) => fecha(cuando, ahora);
  const filas = tareas.map((tarea) => {
    const { nombre } = tarea;
    const e = estado[nombre] ?? {};
    if (tarea.enGitHub) return { orden: 3, nombre, texto: [`en GitHub   ${nombre}`, `lo publica GitHub: ${tarea.enGitHub}`] };
    const pendiente = turnoPendiente(tarea, estado, ahora);
    const lineas = [
      `última vez buena: ${f(e.bien)} · última publicación: ${e.publicado ? `${f(e.publicado.cuando)} (${e.publicado.commit})` : "ninguna desde aquí"}`,
      `próxima: ${pendiente ? `en la siguiente tanda (le tocaba el ${f(pendiente)})` : f(proximoTurno(tarea.cuando, ahora))}`,
    ];
    if (e.fallo) {
      const cuantos = e.seguidos ? `, ${e.seguidos} ${e.seguidos === 1 ? "vez" : "veces seguidas"} desde el ${f(e.desde)}` : ", ya arreglado";
      lineas.push(`último fallo: ${f(e.fallo.cuando)}${cuantos}: ${e.fallo.motivo}`);
    }
    for (const aviso of e.avisos ?? []) lineas.push(`aviso: ${aviso}`);
    const [orden, etiqueta] = e.seguidos ? [0, "FALLA"] : e.avisos?.length ? [1, "con avisos"] : e.bien ? [2, "bien"] : [2, "sin correr"];
    return { orden, nombre, texto: [`${etiqueta.padEnd(12)}${nombre}`, ...lineas] };
  });
  const tanda = estado._tanda;
  return [
    `Última tanda: ${tanda ? `${f(tanda.cuando)}, ${tanda.fallo ? `FALLO: ${tanda.fallo}` : "bien"}` : "ninguna"}`,
    ...filas.sort((a, b) => a.orden - b.orden).map(({ texto }) => texto.join("\n            ")),
  ].join("\n");
}
