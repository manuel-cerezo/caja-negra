import { FUENTES_COMERCIO, TRAMOS_COMERCIO } from "./comercio-fuentes.mjs";
// Las fuentes de la caja negra (OD-96): una entrada por dirección, y se baja una vez al día. Para añadir
// una hay que mirar antes su robots.txt y sus condiciones; si no están claras, no entra.
//
//   id        nombre corto, que no cambia: es la carpeta donde se guarda
//   url       lo que se baja; o `pagina` y `enlace`, si la dirección hay que leerla antes en una página
//   formulario  si antes hay que elegir los datos: da lo que se envía a `pagina`, y `monta` recibe adónde lleva
//   tipo      json, csv, texto, html, pdf, xls o zip (también .xlsx y .ods): si llega otra cosa, es un fallo
//   condiciones, usa  por qué se puede reutilizar, y qué página nuestra la usa: «/» es el mapa, y null, ninguna
//   contiene, filasMax  más comprobaciones; topeMB, pausa y plazo cambian lo normal de nucleo.mjs
//
// Las fechas de las direcciones son fijas a propósito: así, si cambia la respuesta, es que ha cambiado la fuente.
// Las que van por meses, trimestres o años están en PERIODOS: cada periodo es una fuente aparte (OD-109).

import { AVISO_CUENTAS_PUBLICAS, CITA_CUENTAS_PUBLICAS, FUENTE_CUENTAS_PUBLICAS, URL_CUENTAS_PUBLICAS, reducirCuentasPublicas } from "./cuentas-publicas.mjs";
import { AVISO_SANIDAD, ENLACE_AGUAS_BANO, FUENTE_AGUAS_BANO, PAGINA_AGUAS_BANO, reducirAguasBano } from "./aguas-bano.mjs";
import { reducirViviendasTuristicasAndalucia } from "./andalucia-vut.mjs";
import { CITA_EMISIONES, FUENTE_EMISIONES, FUENTE_EMISIONES_AVANCE, PAGINA_EMISIONES, prepararAvanceGei, prepararEmisionesGei, reducirAvanceGei, reducirEmisionesGei } from "./emisiones-gei.mjs";
import { AVISO_CIS, CITA_CIS, FUENTE_CIS, extraerBarometroCis, fichaBarometroCis, localizarBarometroCis, validarBarometroCis } from "./cis.mjs";
import { FICHA_EMAL, FUENTES_EMAL } from "./emal.mjs";
import { reducirViviendasTuristicasGva } from "./gva-vut.mjs";
import { CITA_MAPA, FUENTE_MAPA_COSECHAS, MAPA_AVANCES_PAGINA, MAPA_AVISO_LEGAL, prepararAvanceMapa, reducirAvanceMapa } from "./mapa-cosechas.mjs";
import { CITA_IGUALDAD, FUENTE_IGUALDAD, IGUALDAD_AVISO, IGUALDAD_BOLETINES, prepararResumenIgualdad, reducirResumenIgualdad } from "./igualdad.mjs";
import { AVISO_MITECO, ENLACE_EVALUACION, ENLACES_ESTACIONES, FUENTE_AIRE_ESTACIONES, FUENTE_AIRE_EVAL, PAGINA_DATOS_AIRE, reducirEstacionesAire, reducirEvaluacionAire } from "./miteco-aire.mjs";
import { elegirAfiliados } from "./seg-social.mjs";

const MITECO = { organismo: "Ministerio para la Transición Ecológica y el Reto Demográfico", condiciones: "Aviso legal: citar la fuente y la fecha. https://www.miteco.gob.es/es/atencion-al-ciudadano/aviso-legal.html" };
const SEG_SOCIAL = { organismo: "Ministerio de Inclusión, Seguridad Social y Migraciones", condiciones: "Aviso legal: citar la fuente y la fecha. https://www.seg-social.es/wps/portal/wss/internet/AvisoLegal" };
const INE = { organismo: "Instituto Nacional de Estadística", condiciones: "CC BY 4.0. https://www.ine.es/dyngs/AYU/index.htm?cid=125" };
const EUROSTAT = { organismo: "Eurostat", condiciones: "CC BY 4.0. https://ec.europa.eu/eurostat/help/copyright-notice", tipo: "json", contiene: '"value"' };
const SEPE = { organismo: "Servicio Público de Empleo Estatal (SEPE)", condiciones: "CC BY 4.0, según su ficha en datos.gob.es", tipo: "csv" };
const DGT = { organismo: "Dirección General de Tráfico", condiciones: "Condiciones generales del Real Decreto 1495/2011. https://datos.gob.es/es/aviso-legal", usa: "/trafico" };
const GENCAT = { organismo: "Generalitat de Catalunya", condiciones: "Llicència oberta d'ús d'informació - Catalunya: citar la fuente. https://web.gencat.cat/ca/generalitat/dades-indicadors/dades-obertes/llicencies", usa: null, tipo: "csv" };
const SANIDAD = { organismo: "Ministerio de Sanidad", condiciones: "Reutilización con cita de la fuente y la fecha. https://www.sanidad.gob.es/avisoLegal/home.htm", usa: null, tipo: "pdf" };
const MIVAU = { organismo: "Ministerio de Vivienda y Agenda Urbana", condiciones: "Aviso legal: reutilización con cita de la fuente y la fecha. https://www.mivau.gob.es/ministerio/aviso-legal", tipo: "csv" };
const MAPA = { organismo: "Ministerio de Agricultura, Pesca y Alimentación", condiciones: "Aviso legal: reutilización sin autorización expresa citando la fuente y la fecha. https://www.mapa.gob.es/es/atencion-al-ciudadano/aviso-legal" };
const JUSTICIA = { organismo: "Ministerio de la Presidencia, Justicia y Relaciones con las Cortes", condiciones: "Condiciones generales del Real Decreto 1495/2011. https://datos.justicia.es/aviso-legal", tipo: "csv" };
const IMSERSO = { organismo: "Instituto de Mayores y Servicios Sociales (Imserso)", condiciones: "Condiciones generales del Real Decreto 1495/2011 (citar «Origen de los datos: Imserso» y la fecha). https://imserso.es/aviso-legal" };
const FUNCION_PUBLICA = {
  organismo: "Ministerio para la Transformación Digital y de la Función Pública",
  condiciones: "Condiciones generales del Real Decreto 1495/2011: citar la fuente («Origen de los datos: Ministerio para la Transformación Digital y de la Función Pública») y la fecha. https://digital.gob.es/nota-legal",
  usa: "/empleo-publico",
  tipo: "zip",
};
const SIIU = { organismo: "Ministerio de Ciencia, Innovación y Universidades", condiciones: "Reutilización con cita de la fuente y la fecha. https://www.ciencia.gob.es/InfoGeneralPortal/AvisoLegal.html", usa: "/universidades", tipo: "texto", contiene: "DATA=" };
const CATALOGO = { organismo: "datos.gob.es", condiciones: "Condiciones generales del Real Decreto 1495/2011. https://datos.gob.es/es/aviso-legal", usa: "/catalogo", tipo: "csv", filasMax: 20_001 };

const conParametros = (base, parametros) => `${base}?${new URLSearchParams(parametros)}`;
const arcgis = (servicio, parametros) =>
  conParametros(`https://services-eu1.arcgis.com/RvnYk1PBUJ9rrAuT/arcgis/rest/services/${encodeURIComponent(servicio)}/FeatureServer/0/query`, { where: "1=1", outFields: "*", returnGeometry: "false", f: "json", ...parametros });
const eurostat = (tabla, parametros) => `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${tabla}?format=JSON&${new URLSearchParams(parametros)}`;
const ESPANA_Y_UE = [["geo", "ES"], ["geo", "EU27_2020"]];
const serieIne = (codigo) => `https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/${codigo}?date=20020101:`;
const sparql = (consulta) => conParametros("https://datos.gob.es/virtuoso/sparql", { query: consulta, format: "text/csv" });
const DGT_CIFRAS = "https://www.dgt.es/export/sites/web-DGT/.galleries/downloads/dgt-en-cifras";
const SANIDAD_ESPERA = "https://www.sanidad.gob.es/estadEstudios/estadisticas/inforRecopilaciones/docs";
const SANIDAD_RECETAS = "https://www.sanidad.gob.es/areas/farmacia/consumoMedicamentos/facturacionRecetas/CCAA_INGESA";
const SANIDAD_HOSPITALES = "https://www.sanidad.gob.es/estadEstudios/sistInfSanit/centrosServicios/centrosAPUrgExtraH_cnh/Hospitales/docs";
const mivauCsv = (tabla) => `https://cdn.mivau.gob.es/portal-web-mivau/Datos_MIVAU/CSV/VDP${tabla}_01.csv`;
const MAPA_PRECIOS = "https://www.mapa.gob.es/dam/mapa/contenido/alimentacion/servicios/observatorio-de-precios-de-los-alimentos/sistema-de-informacion-de-precios-origen---destino/cuadro-de-precios-semanales.xlsx";
const JUSTICIA_DATOS = "https://datos.justicia.es/catalogo-de-datos/-/datalabnfs";
const SIIU_HIST = "https://estadisticas.ciencia.gob.es/jaxiPx/files/_px/es/px/Universitaria/ESTU/HIST_SUE/l0";
const SEPE_DATOS = "https://sede.sepe.gob.es/es/portaltrabaja/resources/sede/datos_abiertos/datos";
const SS_PENSIONES = "https://www.seg-social.es/wps/portal/wss/internet/EstadisticasPresupuestosEstudios/Estadisticas/EST23";
const SS_IMV_DOSIER = "https://www.seg-social.es/wps/portal/wss/internet/EstadisticasPresupuestosEstudios/Estadisticas/cbe2fda1-3ac7-4bc8-a5ec-06c178839e11/0e716715-d290-4745-a74a-28cc1c3bc9ea";

const EMAL = { organismo: "Gobierno Vasco", condiciones: `CC BY 4.0, según la ficha oficial. ${FICHA_EMAL}`, pagina: FICHA_EMAL, usa: "/alquiler-euskadi", tipo: "zip" };

/** Las que se piden siempre igual. */
const FIJAS = [
  // Lo que ya usa la web.
  { id: "ine-ipc", nombre: "IPC, variación anual", ...INE, usa: "/indicadores", tipo: "json", url: serieIne("IPC290750"), contiene: '"Data"' },
  { id: "ine-pib", nombre: "PIB, variación anual", ...INE, usa: "/indicadores", tipo: "json", url: serieIne("CNTR6723"), contiene: '"Data"' },
  { id: "ine-tasa-paro", nombre: "Tasa de paro (EPA)", ...INE, usa: "/indicadores", tipo: "json", url: serieIne("EPA452434"), contiene: '"Data"' },
  { id: "ine-poblacion", nombre: "Población de España", ...INE, usa: "/indicadores", tipo: "json", url: serieIne("ECP320"), contiene: '"Data"' },
  { id: "ine-defunciones", nombre: "Defunciones de cada semana", ...INE, usa: "/defunciones", tipo: "json", url: serieIne("EDES52"), contiene: '"Data"' },
  { id: "ine-precio-vivienda", nombre: "Índice de precios de vivienda, variación anual", ...INE, usa: "/indicadores", tipo: "json", url: serieIne("IPV1376"), contiene: '"Data"' },
  { id: "ine-hipotecas", nombre: "Hipotecas sobre viviendas", ...INE, usa: "/indicadores", tipo: "json", url: serieIne("HPT34618"), contiene: '"Data"' },
  { id: "ine-turistas", nombre: "Turistas extranjeros (FRONTUR)", ...INE, usa: "/indicadores", tipo: "json", url: serieIne("FREG337"), contiene: '"Data"' },
  { id: "ine-paro-provincias", nombre: "Paro por provincias (EPA, tabla 65349)", ...INE, usa: "/indicadores", tipo: "csv", url: "https://www.ine.es/jaxiT3/files/t/csv_bdsc/65349.csv" },
  { id: "ine-poblacion-provincias", nombre: "Población por provincias (tabla 56945)", ...INE, usa: "/criminalidad", tipo: "json", url: "https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/56945?tv=356:15668&tv=18:451&date=20160101:&tip=AM" },
  { id: "ine-tablas-padron", nombre: "Tablas del padrón y cuándo se cambiaron", ...INE, usa: "/padron", tipo: "json", url: "https://servicios.ine.es/wstempus/js/ES/TABLAS_OPERACION/DPOP" },
  {
    // Las dos primeras noches son huecos: usaba el enlace directo al fichero, que la Seguridad Social ha quitado.
    id: "ss-afiliados", nombre: "Afiliados medios por provincia, total de regímenes y de sexos", ...SEG_SOCIAL, usa: "/paro", tipo: "texto", contiene: "DATA=",
    pagina: "https://w6.seg-social.es/PXWeb/pxweb/es/Afiliados%20en%20alta%20laboral/Afiliados%20en%20alta%20laboral__Afiliados%20Medios/03m.%20Por%20sexo,%20provincia%20y%20regimen.px/",
    formulario: elegirAfiliados,
    monta: ([destino]) => `${destino.split("?")[0]}?downloadfile=FileTypePX`,
  },
  // eSTADISS usa reCAPTCHA y sesión XSLT; la Seguridad Social publica las mismas tablas mensuales en .xlsx en EST23 (OD-113).
  {
    id: "ss-pensiones-provincias", nombre: "Pensiones contributivas por provincia y clase, avance mensual", ...SEG_SOCIAL, usa: "/pensiones", tipo: "zip",
    pagina: `${SS_PENSIONES}/ee1edbd1-84be-4848-91b1-f2e3e840dffe`, enlace: /href="([^"]*Avance(?:\+|%20)provincial\.xlsx[^"]*)"/i,
  },
  {
    id: "ss-pensiones-mensual", nombre: "Pensiones contributivas por clase, serie histórica y mensual", ...SEG_SOCIAL, usa: "/pensiones", tipo: "zip",
    pagina: `${SS_PENSIONES}/ee1edbd1-84be-4848-91b1-f2e3e840dffe`, enlace: /href="([^"]*Avance(?:\+|%20)mensual\.xlsx[^"]*)"/i,
  },
  {
    id: "ss-pensionistas", nombre: "Pensionistas en alta por provincia y serie desde 2006", ...SEG_SOCIAL, usa: "/pensiones", tipo: "zip",
    pagina: `${SS_PENSIONES}/26bce586-014b-4c4e-9484-009cee21e271`, enlace: /href="([^"]*PTAS\d{6}\.xlsx[^"]*)"/i,
  },
  { id: "mivau-valor-tasado", nombre: "Valor tasado de la vivienda", organismo: "Ministerio de Vivienda y Agenda Urbana", condiciones: "CC BY 4.0, según su ficha en datos.gob.es", usa: "/vivienda", tipo: "csv", url: "https://cdn.mivau.gob.es/portal-web-mivau/Datos_MIVAU/CSV/VDP006_01.csv" },
  { id: "mivau-compraventas", nombre: "Compraventas de viviendas por provincia", ...MIVAU, usa: "/compraventas-vivienda", url: mivauCsv("003"), contiene: "NUM_TRANSACCIONES" },
  { id: "mivau-precio-suelo", nombre: "Precio medio del suelo urbano", ...MIVAU, usa: "/precio-suelo", url: mivauCsv("004"), contiene: "PRECIO_MEDIO_SUELO_EUR_M2" },
  { id: "mivau-construccion", nombre: "Viviendas iniciadas y terminadas por provincia", ...MIVAU, usa: "/construccion-vivienda", url: mivauCsv("005"), contiene: "NUM_VIVIENDAS" },
  { id: "mapa-precios-alimentos", nombre: "Precios semanales de alimentos frescos (origen y Mercasa)", ...MAPA, usa: "/precios-alimentos", tipo: "zip", url: MAPA_PRECIOS },
  {
    id: FUENTE_MAPA_COSECHAS,
    nombre: "Avances mensuales de superficies y producciones agrícolas (extracto agregado)",
    organismo: "Ministerio de Agricultura, Pesca y Alimentación",
    condiciones: `${CITA_MAPA} Aviso legal: reutilización sin autorización expresa citando la fuente y conservando la fecha de actualización. ${MAPA_AVISO_LEGAL}`,
    usa: "/cosechas",
    tipo: "zip",
    pausa: 10,
    topeMB: 15,
    sinRedirecciones: true,
    pagina: MAPA_AVANCES_PAGINA,
    prepara: prepararAvanceMapa,
    reducir: reducirAvanceMapa,
  },
  {
    id: FUENTE_IGUALDAD,
    nombre: "Violencia contra las mujeres: 016, víctimas mortales y ATENPRO (extracto agregado)",
    organismo: "Ministerio de Igualdad",
    condiciones: `${CITA_IGUALDAD} Aviso legal: reutilización autorizada citando la fuente y mencionando la fecha de la última actualización de los documentos. ${IGUALDAD_AVISO}`,
    usa: "/violencia-genero",
    tipo: "pdf",
    pausa: 10,
    topeMB: 5,
    sinRedirecciones: true,
    pagina: IGUALDAD_BOLETINES,
    prepara: prepararResumenIgualdad,
    reducir: reducirResumenIgualdad,
  },
  { id: "dgt-24h", nombre: "Muertos en carretera, informe diario", ...DGT, tipo: "pdf", url: `${DGT_CIFRAS}/24h/accidentes-trafico-24h-CC.pdf` },
  { id: "dgt-24h-provincias", nombre: "Muertos en carretera, informe diario por provincias", ...DGT, tipo: "pdf", url: `${DGT_CIFRAS}/24h/accidentes-trafico-24h-PROV.pdf` },
  { id: "eurostat-paro", nombre: "Paro en España y la UE", ...EUROSTAT, usa: "/europa", url: eurostat("une_rt_m", [...ESPANA_Y_UE, ["sex", "T"], ["unit", "PC_ACT"], ["s_adj", "SA"]]) },
  // Hasta el 28/12/2026 se pedía prc_hicp_manr, que Eurostat cerró con el dato de diciembre de 2025.
  { id: "eurostat-inflacion", nombre: "Inflación armonizada en España y la UE", ...EUROSTAT, usa: "/europa", url: eurostat("prc_hicp_minr", [...ESPANA_Y_UE, ["coicop18", "TOTAL"], ["unit", "RCH_A"]]) },
  { id: "eurostat-pib", nombre: "PIB en España y la UE", ...EUROSTAT, usa: "/europa", url: eurostat("namq_10_gdp", [...ESPANA_Y_UE, ["na_item", "B1GQ"], ["unit", "CLV_PCH_SM"], ["s_adj", "SCA"]]) },
  { id: "eurostat-aeropuertos", nombre: "Pasajeros por aeropuerto", ...EUROSTAT, usa: "/?capa=aeropuertos", url: eurostat("avia_paoa", { freq: "M", unit: "PAS", tra_meas: "PAS_BRD", schedule: "TOTAL", tra_cov: "TOTAL", sinceTimePeriod: "2024-11" }) },
  { id: "miteco-embalses", nombre: "Embalses, último boletín", ...MITECO, usa: "/embalses", tipo: "json", url: arcgis("Embalses_Mapa", { orderByFields: "EMBALSE_ID" }) },
  {
    id: "miteco-embalses-historico", nombre: "Embalses, suma de cada semana desde 1990", ...MITECO, usa: "/embalses", tipo: "json",
    url: arcgis("Embalses_Total", {
      where: "fecha >= DATE '1990-01-01'", groupByFieldsForStatistics: "fecha", orderByFields: "fecha",
      outStatistics: JSON.stringify(["agua_actual", "agua_total"].map((campo) => ({ statisticType: "sum", onStatisticField: campo, outStatisticFieldName: campo }))),
    }),
  },
  { id: "miteco-lluvia", nombre: "Lluvia de la semana por estación", ...MITECO, usa: "/", tipo: "json", url: arcgis("Pluviometros_Mapa", { orderByFields: "PLUVIOMETRO_ID" }) },
  { id: "miteco-rios", nombre: "Caudal de los ríos", ...MITECO, usa: "/", tipo: "json", url: arcgis("Caudales_Mapa", { orderByFields: "cod_estaci" }) },
  { id: "miteco-subterraneas", nombre: "Aguas subterráneas, situación de los piezómetros", ...MITECO, usa: "/", tipo: "json", url: arcgis("Piezómetros_Situacion_Evolucion_Mensual", {}) },
  {
    id: "miteco-escasez", nombre: "Escasez de agua, anexo 3 del último informe", ...MITECO, usa: "/", tipo: "pdf", pausa: 10,
    pagina: "https://www.miteco.gob.es/es/agua/temas/observatorio-nacional-de-la-sequia/informes-mapas-seguimiento.html", enlace: /href="([^"]*Anexo(?:%20|\s)*3[^"]*\.pdf)"/i,
  },
  {
    id: FUENTE_AIRE_EVAL,
    nombre: "Calidad del aire en España: evaluación anual validada por estación (extracto tabular)",
    ...MITECO,
    condiciones: `Aviso legal: citar la fuente y la fecha. Se guarda un extracto tabular leído en memoria, no la copia exacta del original. ${AVISO_MITECO}`,
    usa: "/calidad-aire",
    tipo: "zip",
    pausa: 10,
    topeMB: 10,
    pagina: PAGINA_DATOS_AIRE,
    enlace: ENLACE_EVALUACION,
    reducir: (bytes) => reducirEvaluacionAire(bytes),
  },
  {
    id: FUENTE_AIRE_ESTACIONES,
    nombre: "Calidad del aire en España: metainformación de estaciones y coordenadas (extracto tabular)",
    ...MITECO,
    condiciones: `Aviso legal: citar la fuente y la fecha. Se guarda un extracto tabular leído en memoria, no la copia exacta del original. ${AVISO_MITECO}`,
    usa: "/calidad-aire",
    tipo: "zip",
    pausa: 10,
    topeMB: 10,
    pagina: PAGINA_DATOS_AIRE,
    enlace: ENLACES_ESTACIONES,
    reducir: (bytes) => reducirEstacionesAire(bytes),
  },
  {
    id: "baleares-reservas", nombre: "Reservas de agua de Baleares", organismo: "Govern de les Illes Balears", condiciones: "CC BY-SA. https://www.caib.es/webgoib/av%C3%ADs-legal", usa: "/embalses", tipo: "zip",
    pagina: "https://www.caib.es/sites/aigua/es/evolucion_de_las_reservas_hidricas_e_indice_de_sequia-22867/", enlace: /href="(archivopub[^"]+)"[^>]*>(?:(?!<\/a>)[\s\S])*?ods\.gif/,
    monta: ([, ruta]) => `https://www.caib.es/sites/aigua/es/${ruta}`,
  },
  { id: "chg-ceuta-melilla", nombre: "Embalses de Ceuta y Melilla", organismo: "Confederación Hidrográfica del Guadalquivir", condiciones: "Citar el origen. https://www.chguadalquivir.es/saih/AvisoLegal.aspx", usa: "/embalses", tipo: "html", url: "https://www.chguadalquivir.es/saih/CeutaMelilla.aspx" },
  { id: "ign-terremotos", nombre: "Últimos terremotos", organismo: "Instituto Geográfico Nacional", condiciones: "CC BY 4.0. https://www.ign.es/web/ign/portal/info-aviso-legal", usa: "/?capa=terremotos", tipo: "texto", url: "https://www.ign.es/web/resources/sismologia/tproximos/terremotos.js" },
  { id: "effis-totales", nombre: "Superficie quemada, total de cada año", organismo: "EFFIS, Copernicus", condiciones: "CC BY 4.0. https://forest-fire.emergency.copernicus.eu/about-effis/data-license", usa: "/incendios", tipo: "json", url: "https://api2.effis.emergency.copernicus.eu/statistics/v2/effis/estimatesbycountry?country=ESP" },
  {
    id: "cnmc-banda-ancha", nombre: "Líneas de banda ancha fija", organismo: "Comisión Nacional de los Mercados y la Competencia", condiciones: "CC BY-SA 4.0. https://data.cnmc.es/recursos/licencias-y-reutilizacion", usa: "/banda-ancha", tipo: "csv",
    pagina: "https://catalogodatos.cnmc.es/api/3/action/package_show?id=8d81269f-6806-4f94-9b6f-9e4bb9f077b4", enlace: /"url":\s*"([^"]+\.csv)"/,
  },
  { id: "carburantes", nombre: "Precio de los carburantes, todas las gasolineras", ...MITECO, condiciones: "CC BY 4.0, según el Geoportal en la IDEE", usa: "/carburantes", tipo: "json", topeMB: 25, contiene: "ListaEESSPrecio", url: "https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/" },
  {
    id: FUENTE_EMISIONES, nombre: "Emisiones de gases de efecto invernadero por año y sector (extracto agregado)",
    organismo: MITECO.organismo, condiciones: `${CITA_EMISIONES} ${MITECO.condiciones}`,
    usa: "/emisiones", tipo: "zip", pausa: 10, topeMB: 25, sinRedirecciones: true,
    pagina: PAGINA_EMISIONES, prepara: prepararEmisionesGei, reducir: reducirEmisionesGei,
  },
  {
    id: FUENTE_EMISIONES_AVANCE, nombre: "Avance anual de emisiones de gases de efecto invernadero (extracto agregado)",
    organismo: MITECO.organismo, condiciones: `${CITA_EMISIONES} ${MITECO.condiciones}`,
    usa: "/emisiones", tipo: "pdf", pausa: 10, topeMB: 10, sinRedirecciones: true,
    pagina: PAGINA_EMISIONES, prepara: prepararAvanceGei, reducir: reducirAvanceGei,
  },

  // Lo que la web aún no usa.
  { id: "ine-ipc-grupos", nombre: "IPC por grupos (tabla 76125)", ...INE, usa: null, tipo: "csv", url: "https://www.ine.es/jaxiT3/files/t/csv_bdsc/76125.csv" },
  { id: "ine-vivienda-comunidades", nombre: "Índice de precios de vivienda por comunidades (tabla 80270)", ...INE, usa: null, tipo: "csv", url: "https://www.ine.es/jaxiT3/files/t/csv_bdsc/80270.csv" },
  { id: "ine-tablas-ipc", nombre: "Tablas del IPC y cuándo se cambiaron", ...INE, usa: null, tipo: "json", url: "https://servicios.ine.es/wstempus/js/ES/TABLAS_OPERACION/IPC" },
  { id: "eurostat-deficit-deuda", nombre: "Déficit y deuda pública", ...EUROSTAT, usa: null, url: eurostat("gov_10dd_edpt1", [...ESPANA_Y_UE, ["unit", "PC_GDP"], ["sector", "S13"]]) },
  {
    id: FUENTE_CUENTAS_PUBLICAS, nombre: "Cuentas públicas de la Administración Central (extracto en memoria)",
    organismo: "Ministerio de Hacienda (Central de Información Económico-Financiera, Portal ARES)",
    condiciones: `${CITA_CUENTAS_PUBLICAS} Aviso legal: reutilización permitida citando la fuente y la fecha. Se guarda un extracto agregado en memoria, no la respuesta original. ${AVISO_CUENTAS_PUBLICAS}`,
    usa: "/cuentas-publicas", tipo: "json", topeMB: 150, pausa: 5, plazo: 240,
    url: URL_CUENTAS_PUBLICAS,
    reducir: reducirCuentasPublicas,
  },
  {
    id: "aeat-recaudacion", nombre: "Recaudación tributaria mensual (IVA, IRPF y Sociedades)", organismo: "Agencia Tributaria",
    condiciones: "Condiciones generales del Real Decreto 1495/2011: citar la fuente y la fecha. https://sede.agenciatributaria.gob.es/Sede/gobierno-abierto/reutilizacion-informacion/condiciones-reutilizacion.html",
    usa: "/impuestos", tipo: "zip",
    pagina: "https://sede.agenciatributaria.gob.es/Sede/datosabiertos/catalogo/hacienda/Informe_mensual_de_Recaudacion_Tributaria.shtml",
    enlace: /href="([^"]*Cuadros_estadisticos_series[^"]*\.xlsx)"/i,
  },
  {
    id: "istac-alojamiento", nombre: "Alojamiento turístico de Canarias: ocupación, tarifa media, plazas y empleo, por isla y zona", organismo: "Instituto Canario de Estadística (ISTAC)",
    condiciones: "CC BY 4.0. https://datos.canarias.es/portal/aviso-legal-y-condiciones-de-uso/",
    usa: "/canarias-alojamiento", tipo: "csv", topeMB: 25, pausa: 5, contiene: "OBS_VALUE",
    // ~latest.csv devuelve siempre la última versión publicada del cuadro C00065A_000038.
    url: "https://datos.canarias.es/api/estadisticas/statistical-resources/v1.0/datasets/ISTAC/C00065A_000038/~latest.csv",
  },
  {
    id: "ibestat-iph", nombre: "Indicador de Presión Humana (IPH) de Baleares: población presente diaria por isla", organismo: "Institut d'Estadística de les Illes Balears (IBESTAT)",
    condiciones: "Reutilizable citando fuente y fecha. https://ibestat.es/avis-legal/",
    usa: "/baleares-poblacion", tipo: "csv", topeMB: 25, pausa: 10, contiene: "OBS_VALUE",
    // ~latest.csv devuelve siempre la última versión publicada del cuadro 000011A_000002 (serie diaria desde 1997).
    url: "https://ibestat.es/edatos/apis/statistical-resources/v1.0/datasets/IBESTAT/000011A_000002/~latest.csv",
  },
  {
    id: "rcp-empleo-publico", nombre: "Efectivos al servicio de las Administraciones Públicas, serie desde 2002", ...FUNCION_PUBLICA,
    pagina: "https://digital.gob.es/funcion-publica/dgfp/registro-central-personal/evolucion-administraciones-publicas",
    enlace: /href="([^"]*Evolucion_efectivos_AAPP[^"]*\.xlsx)"/i,
  },
  {
    id: "rcp-empleo-ccaa", nombre: "Efectivos de las comunidades autónomas por área de actividad, serie desde 2002", ...FUNCION_PUBLICA,
    pagina: "https://digital.gob.es/funcion-publica/dgfp/registro-central-personal/evolucion-ccaa-por-actividad",
    enlace: /href="([^"]*Evolucion_efectivos_CCAA[^"]*\.xlsx)"/i,
  },
  { id: "sanidad-abortos", nombre: "Abortos: total, edad, comunidad y motivo", ...SANIDAD, tipo: "html", contiene: "Total I.V.E.", url: "https://www.sanidad.gob.es/areas/promocionPrevencion/embarazo/datosEstadisticos.htm" },
  {
    id: FUENTE_AGUAS_BANO,
    nombre: "Calidad sanitaria de las aguas de baño (extracto en memoria del informe nacional)",
    organismo: "Ministerio de Sanidad",
    condiciones: `Reutilización con cita de la fuente y la fecha. Se guarda un extracto en memoria sin metadatos del PDF ni nombres personales. ${AVISO_SANIDAD}`,
    usa: "/aguas-de-bano", tipo: "pdf", pausa: 5, topeMB: 20,
    pagina: PAGINA_AGUAS_BANO, enlace: ENLACE_AGUAS_BANO,
    reducir: reducirAguasBano,
  },
  // Los dos puntos de «Real..xls» están así en la web.
  { id: "sanidad-gasto", nombre: "Gasto sanitario público, 2002-2024", ...SANIDAD, tipo: "xls", url: "https://www.sanidad.gob.es/estadEstudios/estadisticas/inforRecopilaciones/gastoSanitario2005/tablasEstEGSP/egspGastoReal..xls" },
  {
    id: "imserso-dependencia", nombre: "Dependencia (SAAD): solicitudes, espera y prestaciones por comunidad", ...IMSERSO, usa: "/dependencia", tipo: "zip",
    pagina: "https://imserso.es/el-imserso/documentacion/estadisticas/sistema-autonomia-atencion-dependencia-saad/estadisticas-mensual",
    enlace: /href="([^"]*\/documents\/[^"]*estsisaad_\d{8}\.xlsx[^"]*)"/i,
  },
  { id: "siiu-matriculados", nombre: "Estudiantes matriculados en la universidad, desde 1985-1986", ...SIIU, url: `${SIIU_HIST}/px_estu_hist_sue_matric_sexo_rama_univ.px?nocab=1` },
  { id: "siiu-egresados", nombre: "Estudiantes egresados de la universidad, desde 1985-1986", ...SIIU, url: `${SIIU_HIST}/px_estu_hist_sue_egre_sexo_rama_univ.px?nocab=1` },
  { id: "cat-alquiler", nombre: "Alquiler medio por municipio, desde 2024", ...GENCAT, url: conParametros("https://analisi.transparenciacatalunya.cat/resource/qww9-bvhh.csv", { $where: "`any` >= 2024", $order: ":id", $limit: "50000" }), filasMax: 50_001 },
  { ...EMAL, id: FUENTES_EMAL[0], nombre: "EMAL, alquiler por territorio", enlace: /href="(\/contenidos\/estadistica\/122417_emal_tablas_estad\/opendata\/EMAL-2016-\d{4}_es\.xlsx)"/ },
  { ...EMAL, id: FUENTES_EMAL[1], nombre: "EMAL, alquiler por municipio", enlace: /href="(\/contenidos\/estadistica\/122417_emal_tablas_estad\/opendata\/EMAL\.-Barrios-Municipios\.-2016-\d{4}_es\.xlsx)"/ },
  { id: "cat-delitos", nombre: "Delitos conocidos por los Mossos, desde 2025", ...GENCAT, url: conParametros("https://analisi.transparenciacatalunya.cat/resource/qnyt-emjc.csv", { $where: "`any` >= 2025", $order: ":id", $limit: "50000" }), filasMax: 50_001 },
  { id: "cat-fgc", nombre: "Demanda mensual de viajeros de FGC", ...GENCAT, usa: "/fgc-viajeros", url: conParametros("https://analisi.transparenciacatalunya.cat/resource/4z2p-zzwm.csv", { $order: ":id", $limit: "50000" }), filasMax: 50_001 },
  {
    id: "navarra-trafico", nombre: "Aforos de tráfico en carreteras de Navarra (intensidad media diaria por tramo)",
    organismo: "Gobierno de Navarra (IDENA)",
    condiciones: "CC BY 4.0 (citar: Información geográfica propiedad del Gobierno de Navarra). https://gobiernoabierto.navarra.es/es/open-data/terminos-de-uso",
    usa: "/trafico-navarra", tipo: "zip",
    url: "https://idena.navarra.es/descargas/INFRAE_Sym_AforoTrafico_DT.zip",
  },
  {
    id: "icaa-taquilla", nombre: "Taquilla y espectadores del cine español (acumulado del año)",
    organismo: "Instituto de la Cinematografía y de las Artes Audiovisuales (ICAA)",
    condiciones: "Condiciones generales del Real Decreto 1495/2011: citar la fuente y la fecha. https://www.cultura.gob.es/cultura/areas/cine/comunes/aviso-legal.html",
    usa: "/cine-espanol", tipo: "pdf",
    pagina: "https://www.cultura.gob.es/cultura/areas/cine/datos/taquilla-espectadores.html",
    enlace: /href="([^"]*\/acumulado-?20\d\d[^"]*\.pdf)"/i,
  },
  {
    id: "mpt-traspasos", nombre: "Traspasos aprobados para las comunidades autónomas y Ceuta y Melilla (desde 1978)",
    organismo: "Ministerio de Política Territorial y Memoria Democrática",
    condiciones: "Condiciones generales del Real Decreto 1495/2011 (datos.gob.es): citar la fuente y la fecha. https://mptmd.gob.es/portal/footer/nota_legal",
    usa: "/traspasos-comunidades", tipo: "pdf",
    pagina: "https://mptmd.gob.es/portal/politica-territorial/autonomica/traspasos/est_traspasos",
    enlace: /href="([^"]*Traspasos[-_ ]?aprobados[^"]*\.pdf)"/i,
  },
  {
    id: "gva-viviendas-turisticas",
    nombre: "Viviendas de uso turístico inscritas en la Comunitat Valenciana, recuento por municipio",
    organismo: "Generalitat Valenciana (Conselleria de Innovación, Industria, Comercio y Turismo)",
    condiciones: "CC BY (Creative Commons Attribution). https://dadesobertes.gva.es/dataset/tur-gestur-vt",
    usa: "/valencia-viviendas-turisticas", tipo: "csv", topeMB: 30, pausa: 10, contiene: "cod_municipio;cod_provincia;",
    url: "https://dadesobertes.gva.es/dataset/758f8f8e-c5af-4622-b268-a6c591710a51/resource/b1bdc28e-9813-422a-ab7a-63c21290493d/download/lista-de-viviendas-turisticas.csv",
    reducir: reducirViviendasTuristicasGva,
  },
  {
    id: "andalucia-viviendas-turisticas",
    nombre: "Viviendas de uso turístico inscritas en Andalucía, recuento por municipio (OpenRTA)",
    organismo: "Junta de Andalucía (Consejería de Turismo, Justicia, Desregulación y Administración Local)",
    condiciones: "CC BY 4.0 (Reconocimiento 4.0 Internacional). https://www.juntadeandalucia.es/datosabiertos/portal/dataset/openrta",
    usa: "/andalucia-viviendas-turisticas", tipo: "csv", topeMB: 120, plazo: 240, pausa: 10, contiene: "active_tourism_activities|",
    url: "https://datos.juntadeandalucia.es/api/v0/openrta/all?format=csv",
    // Sale en bloques de 10.000 filas: con muchas menos viviendas que hoy, la descarga ha llegado a medias.
    reducir: (bytes) => reducirViviendasTuristicasAndalucia(bytes, { minimoViviendas: 100_000 }),
  },
  // El catálogo entero no se puede bajar de una vez: da 20.000 filas como mucho y hay unas 118.000 fichas.
  { id: "catalogo-organismos", nombre: "Catálogo: cuántos conjuntos tiene cada organismo", ...CATALOGO, url: sparql("select ?p (count(distinct ?d) as ?n) where {?d a <http://www.w3.org/ns/dcat#Dataset> . ?d <http://purl.org/dc/terms/publisher> ?p} group by ?p order by ?p") },
  { id: "catalogo-estado", nombre: "Catálogo: lista de conjuntos del Estado, sin los del INE", ...CATALOGO, url: sparql('select distinct ?d where {?d a <http://www.w3.org/ns/dcat#Dataset> . filter(regex(str(?d),"^https?://datos.gob.es/catalogo/e") && !regex(str(?d),"/catalogo/ea0042823-"))} order by ?d') },
];

const dos = (n) => String(n).padStart(2, "0");
const MESES_AEAT = ["en", "fb", "mz", "ab", "my", "jn", "jl", "ag", "sp", "oc", "nv", "dc"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ORDINAL = ["primer", "segundo", "tercer", "cuarto"];
const EFFIS = { organismo: "EFFIS, Copernicus", condiciones: "CC BY 4.0. https://forest-fire.emergency.copernicus.eu/about-effis/data-license" };
/** De un semestre se publica la foto de su último mes. */
const foto = ({ ano, n }) => ({ mes: n === 1 ? "junio" : "diciembre", corto: n === 1 ? "jun" : "dic", ano });
/** Los informes de las listas de espera los nombran a mano («dic2024», «dic_2022», «jun25»…): se prueba uno cada noche. */
const conNombres = (principio, p, final = "") => {
  const { corto, ano } = foto(p), Corto = corto.replace(/^./, (c) => c.toUpperCase());
  const alternativas = [`${corto}${ano}${final}`, `${corto}${ano}${final ? "" : "_"}`, `${Corto}_${ano}`, `${corto}_${ano}`, `${corto}${ano % 100}`].map((n) => `${SANIDAD_ESPERA}/${principio}_${n}.pdf`);
  return { url: alternativas[0], ...(p.clave !== "2026-s1" && { alternativas }) };
};

const COMERCIO_AEAT = "https://sede.agenciatributaria.gob.es/static_files/Sede/Tema/Aduanas/Comercio_exterior/resumenes_mens";

/**
 * Las fuentes que cambian de dirección con el mes, el trimestre o el año. Días contados desde que empieza el periodo:
 *   cada      cuántos meses dura un periodo
 *   primero   el primero que se grabó, y `id`, el nombre que tenía entonces, si no llevaba el periodo
 *   empieza   cuándo se empieza a pedir: poco antes de lo que suele tardar en salir
 *   tarda     hasta cuándo es normal que no esté: después ya cuenta como un hueco
 *   sigue     cuántos días más se pide el anterior, desde que se empieza con el nuevo, porque aún se corrige
 */
export const PERIODOS = [
  {
    // El anterior se sigue pidiendo durante el margen en que puede tardar la edición nueva.
    familia: FUENTE_CIS, cada: 1, primero: "2026-11", empieza: 25, tarda: 50, sigue: 25,
    haz: ({ clave }) => ({
      nombre: `Principales problemas de España (barómetro del CIS, ${clave})`,
      organismo: "Centro de Investigaciones Sociológicas", condiciones: `${CITA_CIS} Citar la fecha de actualización si consta. ${AVISO_CIS}`,
      usa: "/problemas-espana", tipo: "pdf", pausa: 10, topeMB: 6, sinRedirecciones: true,
      pagina: fichaBarometroCis(clave), prepara: (leePagina) => localizarBarometroCis(clave, leePagina),
      reducir: async (bytes, { contexto }) => JSON.stringify(validarBarometroCis({ ...contexto, ...await extraerBarometroCis(bytes) })),
    }),
  },
  ...TRAMOS_COMERCIO.map((fin, i) => ({
    familia: FUENTES_COMERCIO[i], cada: 1, primero: "2026-10", empieza: 74, tarda: 92, sigue: 56,
    haz: ({ ano, mes }) => ({
      nombre: `Comercio de bienes, capítulos ${["01", "40", "80"][i]}–${fin}, ${MESES[mes - 1]} de ${ano}`,
      organismo: "Agencia Tributaria (Aduanas)",
      condiciones: "Condiciones generales del Real Decreto 1495/2011: citar la fuente y la fecha. https://sede.agenciatributaria.gob.es/Sede/gobierno-abierto/reutilizacion-informacion/condiciones-reutilizacion.html",
      usa: "/comercio-exterior", tipo: "zip",
      url: `${COMERCIO_AEAT}/${ano}/${MESES[mes - 1]}/be${ano % 100}${MESES_AEAT[mes - 1]}${fin}.zip`,
    }),
  })),
  { familia: "sepe-paro", cada: 12, primero: "2025", empieza: 31, tarda: 90, sigue: 365, haz: ({ ano }) => ({ nombre: `Paro registrado por municipio, ${ano}`, ...SEPE, usa: "/paro", url: `${SEPE_DATOS}/Paro_por_municipios_${ano}_csv.csv` }) },
  { familia: "sepe-contratos", cada: 12, primero: "2026", empieza: 31, tarda: 90, sigue: 120, haz: ({ ano }) => ({ nombre: `Contratos por municipio, ${ano} (solo recuentos)`, ...SEPE, usa: null, url: `${SEPE_DATOS}/Contratos_por_municipios_${ano}_csv.csv` }) },
  {
    familia: "interior-delitos", id: "interior-delitos", cada: 3, primero: "2026-t3", empieza: 107, tarda: 232, sigue: 130,
    haz: ({ ano, n }) => ({
      nombre: `Delitos conocidos por provincia, balance del ${ORDINAL[n - 1]} trimestre de ${ano}`, organismo: "Ministerio del Interior, Portal Estadístico de Criminalidad",
      condiciones: "Reutilización con cita de la fuente y la fecha. https://estadisticasdecriminalidad.ses.mir.es/publico/portalestadistico/avisoLegal.html", usa: "/criminalidad", tipo: "csv",
      pagina: `https://estadisticasdecriminalidad.ses.mir.es/sec/dynPx/inebase/index.htm?type=pcaxis&path=/DatosBalanceAnt/${ano}${n}/&file=pcaxis`,
      enlace: /Tabla\.htm\?path=\/(\w+)\/l0\/&amp;file=(\d+)\.px[^>]*>[^<]*\.\s*Provincias\s*</,
      monta: ([, carpeta, fichero]) => `https://estadisticasdecriminalidad.ses.mir.es/sec/jaxiPx/files/_px/es/csv_bdsc/${carpeta}/l0/${fichero}.csv_bdsc?nocab=1`,
    }),
  },
  { familia: "dgt-anuario", id: "dgt-anuario", cada: 12, primero: "2025", empieza: 546, tarda: 760, sigue: 215, haz: ({ ano }) => ({ nombre: `Series históricas del anuario de accidentes de ${ano}`, ...DGT, tipo: "zip", url: `${DGT_CIFRAS}/publicaciones/Series-Historicas-Anuario-Accidentes/Series-Historicas-Anuario-Accidentes-${ano}.xlsx` }) },
  { familia: "gran-canaria-presas", id: "gran-canaria-presas", cada: 12, primero: "2026", empieza: 31, tarda: 90, sigue: 90, haz: ({ ano }) => ({ nombre: `Presas de Gran Canaria, ${ano}`, organismo: "Consejo Insular de Aguas de Gran Canaria", condiciones: "Citar el origen. https://www.aguasgrancanaria.com/el_consejo/avisos.php", usa: "/embalses", tipo: "zip", url: `https://www.aguasgrancanaria.com/pdfs/Presas/Volumenes/${ano}.xlsx` }) },
  { familia: "effis-semanas", id: "effis-semanas", cada: 12, primero: "2026", empieza: 0, tarda: 21, sigue: 60, haz: ({ ano }) => ({ nombre: `Superficie quemada, semanas de ${ano}`, ...EFFIS, usa: "/incendios", tipo: "json", contiene: "banfweekly", url: `https://api2.effis.emergency.copernicus.eu/statistics/v2/effis/weekly?country=ESP&year=${ano}` }) },
  { familia: "sanidad-espera", id: "sanidad-espera", cada: 6, primero: "2026-s1", empieza: 260, tarda: 400, sigue: 150, haz: (p) => ({ nombre: `Listas de espera, ${foto(p).mes} de ${p.ano}`, ...SANIDAD, ...conNombres("LISTAS_PUBLICACION", p) }) },
  { familia: "sanidad-espera-comunidades", id: "sanidad-espera-comunidades", cada: 6, primero: "2026-s1", empieza: 260, tarda: 400, sigue: 150, haz: (p) => ({ nombre: `Listas de espera por comunidades, ${foto(p).mes} de ${p.ano}`, ...SANIDAD, ...conNombres("Datos_ccaa", p, "_") }) },
  // De un mes a otro la página cambia de nombre: la del año enlaza el último.
  { familia: "sanidad-recetas", id: "sanidad-recetas", cada: 12, primero: "2026", empieza: 45, tarda: 120, sigue: 120, haz: ({ ano }) => ({ nombre: `Recetas: envases y gasto por comunidad, último mes de ${ano}`, ...SANIDAD, tipo: "html", contiene: "GASTO FARMAC", pagina: `${SANIDAD_RECETAS}/${ano}/home.htm`, enlace: new RegExp(`href="((?:${MESES.join("|")})\\.htm)"`) }) },
  { familia: "sanidad-hospitales", id: "sanidad-hospitales", cada: 12, primero: "2026", empieza: 304, tarda: 455, sigue: 155, haz: ({ ano }) => ({ nombre: `Catálogo Nacional de Hospitales, ${ano}`, ...SANIDAD, tipo: "zip", url: `${SANIDAD_HOSPITALES}/CNH_${ano}_P.xlsx` }) },
  {
    familia: "cat-aire", id: "cat-aire", cada: 1, primero: "2026-12", empieza: 0, tarda: 14, sigue: 31,
    haz: ({ ano, mes }) => ({
      nombre: `Calidad del aire por horas, ${MESES[mes - 1]} de ${ano}`, ...GENCAT, filasMin: 2, filasMax: 50_001,
      url: conParametros("https://analisi.transparenciacatalunya.cat/resource/tasf-thgu.csv", { $where: `data between '${ano}-${dos(mes)}-01T00:00:00' and '${ano}-${dos(mes)}-${new Date(Date.UTC(ano, mes, 0)).getUTCDate()}T23:59:59'`, $order: "data,codi_eoi,contaminant", $limit: "50000" }),
    }),
  },
  { familia: "euskadi-aire", id: "euskadi-aire", cada: 12, primero: "2026", empieza: 0, tarda: 45, sigue: 60, haz: ({ ano }) => ({ nombre: `Calidad del aire por horas, ${ano}`, organismo: "Gobierno Vasco", condiciones: `CC BY, según su ficha. https://opendata.euskadi.eus/catalogo/-/calidad-aire-en-euskadi-${ano}/`, usa: null, tipo: "zip", url: `https://opendata.euskadi.eus/contenidos/ds_informes_estudios/calidad_aire_${ano}/es_def/adjuntos/datos_historicos_csv.zip` }) },
  { familia: "justicia-nacimientos", id: "justicia-nacimientos", cada: 12, primero: "2026", empieza: 15, tarda: 60, sigue: 60, haz: ({ ano }) => ({ nombre: `Inscripciones de nacimiento en el Registro Civil, ${ano}`, ...JUSTICIA, usa: "/nacimientos", topeMB: 20, contiene: "Inscripciones", url: `${JUSTICIA_DATOS}/2231/${ano}` }) },
  { familia: "justicia-matrimonios", id: "justicia-matrimonios", cada: 12, primero: "2026", empieza: 15, tarda: 60, sigue: 60, haz: ({ ano }) => ({ nombre: `Inscripciones de matrimonio en el Registro Civil, ${ano}`, ...JUSTICIA, usa: "/matrimonios", topeMB: 25, contiene: "Matrimonios", url: `${JUSTICIA_DATOS}/2230/${ano}` }) },
  { familia: "justicia-nacionalidades", id: "justicia-nacionalidades", cada: 12, primero: "2026", empieza: 15, tarda: 60, sigue: 60, haz: ({ ano }) => ({ nombre: `Adquisiciones de nacionalidad española en el Registro Civil, ${ano}`, ...JUSTICIA, usa: "/nacionalidades", topeMB: 20, contiene: "Adquisición de nacionalidad", url: `${JUSTICIA_DATOS}/2301/${ano}` }) },
  // El INSS publica el dosier del mes alrededor del quinto día hábil del mes siguiente; el enlace pasa por la página de cada año.
  {
    familia: "ss-imv", id: "ss-imv", cada: 1, primero: "2026-11", empieza: 35, tarda: 55, sigue: 45,
    haz: ({ ano, mes }) => ({
      nombre: `Ingreso mínimo vital: hogares, beneficiarios y cuantía, ${MESES[mes - 1]} de ${ano}`,
      organismo: "Ministerio de Inclusión, Seguridad Social y Migraciones (INSS)",
      condiciones: "Aviso legal: citar la fuente y la fecha. https://www.seg-social.es/wps/portal/wss/internet/AvisoLegal",
      usa: "/ingreso-minimo-vital", tipo: "zip",
      pagina: SS_IMV_DOSIER,
      enlace: [
        new RegExp(`href="([^"]+)"[^>]*>\\s*A(?:ñ|&ntilde;)o\\s+${ano}\\b`, "i"),
        new RegExp(`href="([^"]*/${ano}${dos(mes)}[^"]*\\.xlsx[^"]*)"`, "i"),
      ],
    }),
  },
];

const masCache = new Map();
const mas = (fecha, dias) => {
  const k = `${fecha}:${dias}`;
  let r = masCache.get(k);
  if (!r) masCache.set(k, (r = new Date(Date.parse(fecha) + dias * 86_400_000).toISOString().slice(0, 10)));
  return r;
};
const periodoInfo = new Map();
/** El periodo que empieza tantos meses después del año 0: su nombre, su primer día y sus números. */
const periodo = (meses, cada) => {
  const k = `${meses}:${cada}`;
  let p = periodoInfo.get(k);
  if (!p) {
    const ano = Math.floor(meses / 12), mes = (meses % 12) + 1, n = (mes - 1) / cada + 1;
    p = { ano, mes, n, clave: { 12: `${ano}`, 6: `${ano}-s${n}`, 3: `${ano}-t${n}`, 1: `${ano}-${dos(mes)}` }[cada], inicio: `${ano}-${dos(mes)}-01` };
    periodoInfo.set(k, p);
  }
  return p;
};
const mesesDe = (clave, cada) => { const [, ano, n = 1] = /^(\d{4})(?:-[ts]?(\d+))?$/.exec(clave); return ano * 12 + (n - 1) * cada; };

/** Las fuentes de una familia que toca pedir un día: el último periodo y, mientras se corrige, el anterior. */
const periodoCache = new Map();
function dePeriodo({ familia, id, cada, primero, empieza, tarda, sigue, haz }, dia) {
  const lista = [];
  for (let m = mesesDe(primero, cada); ; m += cada) {
    const p = periodo(m, cada), nuevo = p.clave !== primero;
    if (nuevo && mas(p.inicio, empieza) > dia) return lista;
    if (dia >= mas(periodo(m + cada, cada).inicio, empieza + sigue)) continue;
    const k = `${familia}:${p.clave}`;
    let entrada = periodoCache.get(k);
    if (!entrada) periodoCache.set(k, (entrada = { id: nuevo || !id ? `${familia}-${p.clave}` : id, ...haz(p), ...(nuevo && { esperaHasta: mas(p.inicio, tarda) }) }));
    lista.push(entrada);
  }
}

/** Todo lo que toca pedir un día. */
export const fuentesDe = (dia) => [...FIJAS, ...PERIODOS.flatMap((f) => dePeriodo(f, dia))];
