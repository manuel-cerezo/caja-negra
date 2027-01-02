import { INE_THEMES, indicatorsByTheme } from "@/constants/ineIndicators";
import type { Dato, Lista } from "./api/caja";
import { CAMBIOS_PATH, COMO_PATH, DATOS_PATH, INDICADORES_PATH, sinAncla } from "./caja";

export interface Opcion {
  id: string;
  texto: string;
  ruta: string;
  /** La última cifra, a la derecha. */
  cifra?: string;
  /** Otras palabras por las que se encuentra. */
  claves: string;
}
export interface Grupo {
  titulo: string;
  opciones: Opcion[];
}

const PAGINAS: [string, string, string][] = [
  ["Portada", "/", "inicio anoche caja negra"],
  ["Todos los datos", DATOS_PATH, "lista buscar"],
  ["Indicadores", INDICADORES_PATH, "gráficos gráficas economía empleo ine banco de españa"],
  ["Cambios", CAMBIOS_PATH, "correcciones cifras antes ahora revisiones"],
  ["Cómo se hace", COMO_PATH, "fuentes condiciones licencias método"],
  ["España y la Unión Europea", "/europa", "europa eurostat comparar"],
  ["Teletexto de los embalses", "/embalses/teletexto", "retro televisión"],
  ["Catálogo de datos.gob.es", "/catalogo", "conjuntos datasets"],
  ["Para asistentes de IA", "/mcp", "mcp claude chatgpt"],
];

/** El dato de la lista que enseña cada gráfico de Indicadores: comparten cifra y nombres. */
const DATO_DE: Record<string, string> = { ipc: "ipc", pib: "pib", poblacion: "poblacion", ipv: "vivienda", "hipotecas-viviendas": "hipotecas", turistas: "turistas", paro: "epa", defunciones: "defunciones", euribor: "euribor" };

/** Cómo lo llama la gente, cuando su nombre no lo dice. */
const TAMBIEN: Record<string, string> = {
  apuntados: "paro registrado desempleo sepe inem",
  afiliados: "empleo ocupados trabajadores cotizantes",
  pensiones: "jubilacion viudedad incapacidad pensionistas seguridad social inss",
  gasolina: "gasóleo diésel carburantes combustible gasolineras",
  electricidad: "luz energía eólica solar nuclear",
  embalses: "pantanos agua",
  trafico: "accidentes dgt",
  "problemas-espana": "cis barómetro encuesta opinión pública principales problemas preocupaciones tres respuestas",
  cosechas: "agricultura mapa avances superficies producciones cereales trigo cebada maíz avena arroz olivar aceituna aceite de oliva viñedo uva vino girasol patata tomate naranja almendra campaña",
  "violencia-genero": "igualdad violencia machista género mujeres víctimas mortales feminicidios pareja expareja 016 llamadas atenciones consultas teléfono gratuito 24 horas ATENPRO usuarias activas altas bajas protección",
  "trafico-navarra": "aforos imd carreteras navarra camiones pesados pamplona ap-15 a-15 pa-30 n-121 idena",
  "fgc-viajeros": "ferrocarrils tren cataluña barcelona vallès llobregat anoia lleida pobla segur estaciones transporte",
  "cine-espanol": "taquilla películas entradas espectadores recaudación cultura icaa comscore rentrak salas",
  "baleares-poblacion": "iph presión humana ibestat mallorca menorca eivissa ibiza formentera pitiusas población estacional turismo islas",
  "valencia-viviendas-turisticas": "vut pisos turísticos apartamentos vacacionales alquiler turístico comunitat valenciana alicante alacant castellón castelló valencia valència torrevieja benidorm gva",
  "andalucia-viviendas-turisticas": "vut vft pisos turísticos apartamentos vacacionales alquiler turístico andalucía openrta rta málaga marbella mijas cádiz sevilla granada almería huelva córdoba jaén junta de andalucía",
  "traspasos-comunidades": "transferencias competencias autonomías comunidades autónomas ceuta melilla estado política territorial mptmd comisiones mixtas",
  "aguas-de-bano": "playas ríos lagos embalses baño calidad sanitaria náyade sanidad excelente buena suficiente insuficiente sin calificar puntos de muestreo zonas de baño marítimas continentales",
  emisiones: "gases efecto invernadero gei co2 metano óxido nitroso cambio climático mitinventario lulucf emisiones sector energía residuos agricultura",
  "cuentas-publicas": "hacienda contabilidad nacional administración central estado ingresos gastos saldo no financiero capacidad necesidad financiación déficit superávit recursos empleos ares cnfre sector público",
  defunciones: "muertes fallecidos",
  metro: "pisos casas vivienda",
  alquiler: "pisos casas vivienda",
  "alquiler-euskadi": "pisos casas vivienda país vasco fianzas contratos emal",
  "canarias-alojamiento": "hoteles apartamentos cámpings islas tarifa ocupación turismo alojamientos plazas temporadas revpar adr",
  recetas: "medicinas farmacia",
  "calidad-aire": "contaminación no2 pm10 pm2.5 ozono o3 so2 benceno estaciones españa miteco evaluación anual",
  "aire-cataluna": "contaminación barcelona",
  "aire-euskadi": "contaminación bilbao país vasco",
  incendios: "fuego hectáreas quemadas",
  "ingreso-minimo-vital": "imv renta mínima ayuda prestación inss seguridad social capi infancia hogares beneficiarios",
  universidades: "estudiantes alumnos matriculados egresados graduados grado máster doctorado siiu carreras ramas educación",
};

const conUnidad = (d: Dato) => (d.unidad ? `${d.cifra} ${d.unidad}` : d.cifra);

/** Todo lo que se puede buscar con Ctrl K. Sin la lista (aún no ha llegado), las páginas y los gráficos. */
export function grupos(lista?: Lista): Grupo[] {
  const datos = new Map(lista?.temas.flatMap((t) => t.datos).map((d) => [d.id, d]));
  const graficos = INE_THEMES.flatMap(({ key, label }) =>
    indicatorsByTheme(key).map((g): Opcion => {
      const d = datos.get(DATO_DE[g.id]);
      return {
        id: `grafico-${g.id}`,
        texto: g.title,
        ruta: `${INDICADORES_PATH}#${g.id}`,
        cifra: d && conUnidad(d),
        claves: [d?.nombre, d?.que, TAMBIEN[g.id], g.description, label, g.source, ...g.series.map((s) => s.label)].filter(Boolean).join(" "),
      };
    }),
  );
  return [
    { titulo: "Páginas", opciones: PAGINAS.map(([texto, ruta, claves]) => ({ id: `pagina-${ruta.replace(/\W+/g, "-")}`, texto, ruta, claves })) },
    { titulo: "Gráficos de Indicadores", opciones: graficos },
    ...(lista?.temas ?? []).map(({ tema, datos }) => ({
      titulo: tema,
      // Los que se ven en Indicadores ya están arriba, con su gráfico.
      opciones: datos
        .filter((d) => sinAncla(d.ruta) !== INDICADORES_PATH)
        .map((d) => ({ id: `dato-${d.id}`, texto: d.nombre, ruta: d.ruta, cifra: conUnidad(d), claves: [d.que, d.quien, tema, TAMBIEN[d.id]].filter(Boolean).join(" ") })),
    })),
  ].filter((g) => g.opciones.length);
}
