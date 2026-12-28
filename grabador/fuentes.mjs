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

import { elegirAfiliados } from "./seg-social.mjs";

const MITECO = { organismo: "Ministerio para la Transición Ecológica y el Reto Demográfico", condiciones: "Aviso legal: citar la fuente y la fecha. https://www.miteco.gob.es/es/atencion-al-ciudadano/aviso-legal.html" };
const INE = { organismo: "Instituto Nacional de Estadística", condiciones: "CC BY 4.0. https://www.ine.es/dyngs/AYU/index.htm?cid=125" };
const EUROSTAT = { organismo: "Eurostat", condiciones: "CC BY 4.0. https://ec.europa.eu/eurostat/help/copyright-notice", tipo: "json", contiene: '"value"' };
const SEPE = { organismo: "Servicio Público de Empleo Estatal (SEPE)", condiciones: "CC BY 4.0, según su ficha en datos.gob.es", tipo: "csv" };
const DGT = { organismo: "Dirección General de Tráfico", condiciones: "Condiciones generales del Real Decreto 1495/2011. https://datos.gob.es/es/aviso-legal", usa: "/trafico" };
const GENCAT = { organismo: "Generalitat de Catalunya", condiciones: "Llicència oberta d'ús d'informació - Catalunya: citar la fuente. https://web.gencat.cat/ca/generalitat/dades-indicadors/dades-obertes/llicencies", usa: null, tipo: "csv" };
const SANIDAD = { organismo: "Ministerio de Sanidad", condiciones: "Reutilización con cita de la fuente y la fecha. https://www.sanidad.gob.es/avisoLegal/home.htm", usa: null, tipo: "pdf" };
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
const SANIDAD_RECETAS = "https://www.sanidad.gob.es/areas/farmacia/consumoMedicamentos/facturacionRecetas/CCAA_INGESA/2026";
const SEPE_DATOS = "https://sede.sepe.gob.es/es/portaltrabaja/resources/sede/datos_abiertos/datos";

export const FUENTES = [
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
  { id: "sepe-paro-2026", nombre: "Paro registrado por municipio, 2026", ...SEPE, usa: "/paro", url: `${SEPE_DATOS}/Paro_por_municipios_2026_csv.csv` },
  { id: "sepe-paro-2025", nombre: "Paro registrado por municipio, 2025", ...SEPE, usa: "/paro", url: `${SEPE_DATOS}/Paro_por_municipios_2025_csv.csv` },
  {
    // Las dos primeras noches son huecos: usaba el enlace directo al fichero, que la Seguridad Social ha quitado.
    id: "ss-afiliados", nombre: "Afiliados medios por provincia, total de regímenes y de sexos", organismo: "Ministerio de Inclusión, Seguridad Social y Migraciones", condiciones: "Aviso legal: citar la fuente y la fecha. https://www.seg-social.es/wps/portal/wss/internet/AvisoLegal", usa: "/paro", tipo: "texto", contiene: "DATA=",
    pagina: "https://w6.seg-social.es/PXWeb/pxweb/es/Afiliados%20en%20alta%20laboral/Afiliados%20en%20alta%20laboral__Afiliados%20Medios/03m.%20Por%20sexo,%20provincia%20y%20regimen.px/",
    formulario: elegirAfiliados,
    monta: ([destino]) => `${destino.split("?")[0]}?downloadfile=FileTypePX`,
  },
  { id: "mivau-valor-tasado", nombre: "Valor tasado de la vivienda", organismo: "Ministerio de Vivienda y Agenda Urbana", condiciones: "CC BY 4.0, según su ficha en datos.gob.es", usa: "/vivienda", tipo: "csv", url: "https://cdn.mivau.gob.es/portal-web-mivau/Datos_MIVAU/CSV/VDP006_01.csv" },
  {
    id: "interior-delitos", nombre: "Delitos conocidos por provincia, balance del tercer trimestre de 2026", organismo: "Ministerio del Interior, Portal Estadístico de Criminalidad",
    condiciones: "Reutilización con cita de la fuente y la fecha. https://estadisticasdecriminalidad.ses.mir.es/publico/portalestadistico/avisoLegal.html", usa: "/criminalidad", tipo: "csv",
    pagina: "https://estadisticasdecriminalidad.ses.mir.es/sec/dynPx/inebase/index.htm?type=pcaxis&path=/DatosBalanceAnt/20263/&file=pcaxis",
    enlace: /Tabla\.htm\?path=\/(\w+)\/l0\/&amp;file=(\d+)\.px[^>]*>[^<]*\.\s*Provincias\s*</,
    monta: ([, carpeta, fichero]) => `https://estadisticasdecriminalidad.ses.mir.es/sec/jaxiPx/files/_px/es/csv_bdsc/${carpeta}/l0/${fichero}.csv_bdsc?nocab=1`,
  },
  { id: "dgt-24h", nombre: "Muertos en carretera, informe diario", ...DGT, tipo: "pdf", url: `${DGT_CIFRAS}/24h/accidentes-trafico-24h-CC.pdf` },
  { id: "dgt-24h-provincias", nombre: "Muertos en carretera, informe diario por provincias", ...DGT, tipo: "pdf", url: `${DGT_CIFRAS}/24h/accidentes-trafico-24h-PROV.pdf` },
  { id: "dgt-anuario", nombre: "Series históricas del anuario de accidentes de 2025", ...DGT, tipo: "zip", url: `${DGT_CIFRAS}/publicaciones/Series-Historicas-Anuario-Accidentes/Series-Historicas-Anuario-Accidentes-2025.xlsx` },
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
    id: "baleares-reservas", nombre: "Reservas de agua de Baleares", organismo: "Govern de les Illes Balears", condiciones: "CC BY-SA. https://www.caib.es/webgoib/av%C3%ADs-legal", usa: "/embalses", tipo: "zip",
    pagina: "https://www.caib.es/sites/aigua/es/evolucion_de_las_reservas_hidricas_e_indice_de_sequia-22867/", enlace: /href="(archivopub[^"]+)"[^>]*>(?:(?!<\/a>)[\s\S])*?ods\.gif/,
    monta: ([, ruta]) => `https://www.caib.es/sites/aigua/es/${ruta}`,
  },
  { id: "chg-ceuta-melilla", nombre: "Embalses de Ceuta y Melilla", organismo: "Confederación Hidrográfica del Guadalquivir", condiciones: "Citar el origen. https://www.chguadalquivir.es/saih/AvisoLegal.aspx", usa: "/embalses", tipo: "html", url: "https://www.chguadalquivir.es/saih/CeutaMelilla.aspx" },
  { id: "gran-canaria-presas", nombre: "Presas de Gran Canaria, 2026", organismo: "Consejo Insular de Aguas de Gran Canaria", condiciones: "Citar el origen. https://www.aguasgrancanaria.com/el_consejo/avisos.php", usa: "/embalses", tipo: "zip", url: "https://www.aguasgrancanaria.com/pdfs/Presas/Volumenes/2026.xlsx" },
  { id: "ign-terremotos", nombre: "Últimos terremotos", organismo: "Instituto Geográfico Nacional", condiciones: "CC BY 4.0. https://www.ign.es/web/ign/portal/info-aviso-legal", usa: "/?capa=terremotos", tipo: "texto", url: "https://www.ign.es/web/resources/sismologia/tproximos/terremotos.js" },
  { id: "effis-totales", nombre: "Superficie quemada, total de cada año", organismo: "EFFIS, Copernicus", condiciones: "CC BY 4.0. https://forest-fire.emergency.copernicus.eu/about-effis/data-license", usa: "/incendios", tipo: "json", url: "https://api2.effis.emergency.copernicus.eu/statistics/v2/effis/estimatesbycountry?country=ESP" },
  { id: "effis-semanas", nombre: "Superficie quemada, semanas de 2026", organismo: "EFFIS, Copernicus", condiciones: "CC BY 4.0. https://forest-fire.emergency.copernicus.eu/about-effis/data-license", usa: "/incendios", tipo: "json", url: "https://api2.effis.emergency.copernicus.eu/statistics/v2/effis/weekly?country=ESP&year=2026" },
  {
    id: "cnmc-banda-ancha", nombre: "Líneas de banda ancha fija", organismo: "Comisión Nacional de los Mercados y la Competencia", condiciones: "CC BY-SA 4.0. https://data.cnmc.es/recursos/licencias-y-reutilizacion", usa: "/banda-ancha", tipo: "csv",
    pagina: "https://catalogodatos.cnmc.es/api/3/action/package_show?id=8d81269f-6806-4f94-9b6f-9e4bb9f077b4", enlace: /"url":\s*"([^"]+\.csv)"/,
  },
  { id: "carburantes", nombre: "Precio de los carburantes, todas las gasolineras", ...MITECO, condiciones: "CC BY 4.0, según el Geoportal en la IDEE", usa: "/carburantes", tipo: "json", topeMB: 25, contiene: "ListaEESSPrecio", url: "https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/" },

  // Lo que la web aún no usa.
  { id: "ine-ipc-grupos", nombre: "IPC por grupos (tabla 76125)", ...INE, usa: null, tipo: "csv", url: "https://www.ine.es/jaxiT3/files/t/csv_bdsc/76125.csv" },
  { id: "ine-vivienda-comunidades", nombre: "Índice de precios de vivienda por comunidades (tabla 80270)", ...INE, usa: null, tipo: "csv", url: "https://www.ine.es/jaxiT3/files/t/csv_bdsc/80270.csv" },
  { id: "ine-tablas-ipc", nombre: "Tablas del IPC y cuándo se cambiaron", ...INE, usa: null, tipo: "json", url: "https://servicios.ine.es/wstempus/js/ES/TABLAS_OPERACION/IPC" },
  { id: "sepe-contratos-2026", nombre: "Contratos por municipio, 2026 (solo recuentos)", ...SEPE, usa: null, url: `${SEPE_DATOS}/Contratos_por_municipios_2026_csv.csv` },
  { id: "eurostat-deficit-deuda", nombre: "Déficit y deuda pública", ...EUROSTAT, usa: null, url: eurostat("gov_10dd_edpt1", [...ESPANA_Y_UE, ["unit", "PC_GDP"], ["sector", "S13"]]) },
  { id: "sanidad-espera", nombre: "Listas de espera, junio de 2026", ...SANIDAD, url: `${SANIDAD_ESPERA}/LISTAS_PUBLICACION_jun2026.pdf` },
  { id: "sanidad-espera-comunidades", nombre: "Listas de espera por comunidades, junio de 2026", ...SANIDAD, url: `${SANIDAD_ESPERA}/Datos_ccaa_jun2026_.pdf` },
  // De un mes a otro la página cambia de nombre; el año va fijo, como en los demás.
  { id: "sanidad-recetas", nombre: "Recetas: envases y gasto por comunidad, último mes de 2026", ...SANIDAD, tipo: "html", contiene: "GASTO FARMACÉUTICO", pagina: `${SANIDAD_RECETAS}/home.htm`, enlace: /href="((?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\.htm)"/ },
  { id: "sanidad-abortos", nombre: "Abortos: total, edad, comunidad y motivo", ...SANIDAD, tipo: "html", contiene: "Total I.V.E.", url: "https://www.sanidad.gob.es/areas/promocionPrevencion/embarazo/datosEstadisticos.htm" },
  { id: "sanidad-hospitales", nombre: "Catálogo Nacional de Hospitales, 2026", ...SANIDAD, tipo: "zip", url: "https://www.sanidad.gob.es/estadEstudios/sistInfSanit/centrosServicios/centrosAPUrgExtraH_cnh/Hospitales/docs/CNH_2026_P.xlsx" },
  // Los dos puntos de «Real..xls» están así en la web.
  { id: "sanidad-gasto", nombre: "Gasto sanitario público, 2002-2024", ...SANIDAD, tipo: "xls", url: "https://www.sanidad.gob.es/estadEstudios/estadisticas/inforRecopilaciones/gastoSanitario2005/tablasEstEGSP/egspGastoReal..xls" },
  { id: "cat-alquiler", nombre: "Alquiler medio por municipio, desde 2024", ...GENCAT, url: conParametros("https://analisi.transparenciacatalunya.cat/resource/qww9-bvhh.csv", { $where: "`any` >= 2024", $order: ":id", $limit: "50000" }), filasMax: 50_001 },
  { id: "cat-delitos", nombre: "Delitos conocidos por los Mossos, desde 2025", ...GENCAT, url: conParametros("https://analisi.transparenciacatalunya.cat/resource/qnyt-emjc.csv", { $where: "`any` >= 2025", $order: ":id", $limit: "50000" }), filasMax: 50_001 },
  { id: "cat-aire", nombre: "Calidad del aire por horas, diciembre de 2026", ...GENCAT, url: conParametros("https://analisi.transparenciacatalunya.cat/resource/tasf-thgu.csv", { $where: "data between '2026-12-01T00:00:00' and '2026-12-31T23:59:59'", $order: "data,codi_eoi,contaminant", $limit: "50000" }), filasMax: 50_001 },
  { id: "euskadi-aire", nombre: "Calidad del aire por horas, 2026", organismo: "Gobierno Vasco", condiciones: "CC BY, según su ficha. https://opendata.euskadi.eus/catalogo/-/calidad-aire-en-euskadi-2026/", usa: null, tipo: "zip", url: "https://opendata.euskadi.eus/contenidos/ds_informes_estudios/calidad_aire_2026/es_def/adjuntos/datos_historicos_csv.zip" },
  // El catálogo entero no se puede bajar de una vez: da 20.000 filas como mucho y hay unas 118.000 fichas.
  { id: "catalogo-organismos", nombre: "Catálogo: cuántos conjuntos tiene cada organismo", ...CATALOGO, url: sparql("select ?p (count(distinct ?d) as ?n) where {?d a <http://www.w3.org/ns/dcat#Dataset> . ?d <http://purl.org/dc/terms/publisher> ?p} group by ?p order by ?p") },
  { id: "catalogo-estado", nombre: "Catálogo: lista de conjuntos del Estado, sin los del INE", ...CATALOGO, url: sparql('select distinct ?d where {?d a <http://www.w3.org/ns/dcat#Dataset> . filter(regex(str(?d),"^https?://datos.gob.es/catalogo/e") && !regex(str(?d),"/catalogo/ea0042823-"))} order by ?d') },
];
