/** Los textos fijos de una página que sale entera de la caja negra; sus cifras van en public/data/caja/<slug>.json. */
export interface TextoPagina {
  /** El título de la página. */
  h1: string;
  /** El del buscador, por debajo de 60 letras. */
  titulo: string;
  descripcion: string;
  lema: string;
  /** Cómo leer las cifras: [en negrita, el resto]. */
  notas: [string, string][];
  /** De dónde sale y qué hemos hecho. */
  origen: string;
  relacionada?: { ruta: string; texto: string };
  ficha?: string;
  condiciones?: string;
  /** True cuando el grabador guarda solo un extracto agregado en memoria y no la copia exacta. */
  extracto?: boolean;
}

export const TEXTOS: Record<string, TextoPagina> = {
  emisiones: {
    h1: "Emisiones de gases de efecto invernadero en España",
    titulo: "Emisiones de gases de efecto invernadero por año y sector",
    descripcion: "Emisiones de gases de efecto invernadero de España por año y sector, brutas y netas, con los datos del Inventario Nacional del Ministerio para la Transición Ecológica.",
    lema: "Cuánto emite España cada año, de qué sectores sale y cuánto absorben los bosques y los suelos.",
    notas: [
      ["Brutas y netas.", "Las brutas suman energía, industria, agricultura y residuos. Las netas añaden los bosques y los suelos (el sector LULUCF del inventario), que en España absorben más de lo que emiten y por eso restan."],
      ["Qué es el CO₂ equivalente.", "Cada gas calienta de forma distinta. Para poder sumarlos, el inventario los pasa a las toneladas de CO₂ que calentarían lo mismo."],
      ["El pasado también se corrige.", "Cada año sale una edición nueva que vuelve a calcular toda la serie. El Ministerio solo ofrece la última, así que guardamos cada una desde 2026. Cuando haya dos, las compararemos aquí, salvo que cambie la forma de pasar los gases a CO₂: en ese caso lo avisaremos."],
      ["El avance es provisional.", "Antes de cada edición sale un avance con el año siguiente. Va aparte, y solo si su año de referencia coincide con la edición publicada."],
      ["Extracto agregado en memoria.", "El libro oficial se lee en memoria y solo se guarda un extracto agregado por año, sector y gas, sin conservar el archivo original ni sus propiedades."],
    ],
    origen: "Ministerio para la Transición Ecológica y el Reto Demográfico (MITECO), Inventario Nacional de Gases de Efecto Invernadero. Hemos agregado las filas por año, sector y gas, comprobado que los sectores suman el total y calculado los potenciales de calentamiento a partir del cociente entre CO2-eq y gas.",
    ficha: "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/sistema-espanol-de-inventario-sei-/inventario-gases-efecto-invernadero.html",
    condiciones: "https://www.miteco.gob.es/es/atencion-al-ciudadano/aviso-legal.html",
    extracto: true,
  },
  "problemas-espana": {
    h1: "Principales problemas de España",
    titulo: "Principales problemas de España según el CIS",
    descripcion: "Qué problemas mencionan las personas encuestadas por el CIS en cada barómetro mensual desde enero de 2024. Porcentajes y fechas de los estudios.",
    lema: "Los problemas que mencionan las personas encuestadas en los barómetros del CIS, mes a mes desde enero de 2024.",
    notas: [
      ["Es una encuesta.", "El CIS pregunta cuál es el principal problema de España y cuáles son el segundo y el tercero. Cada persona puede mencionar hasta tres, así que los porcentajes pueden sumar más del 100 % y no son una medida directa de cada problema."],
      ["El total lo publica el CIS.", "Usamos la columna TOTAL de los resultados nacionales. El redondeo puede hacer que difiera de sumar a mano las tres columnas de respuestas."],
      ["Las etiquetas y la recodificación varían.", "El gráfico enlaza solo etiquetas idénticas con la misma indicación de recodificación. En algunos meses de 2024 el CIS marca las columnas como recodificadas. Desde diciembre de 2024 lo indica en la pregunta. La tabla mensual conserva las etiquetas de cada PDF."],
      ["Un hueco indica que falta el dato.", "Puede faltar un barómetro, la pregunta o una etiqueta en ese mes. Un 0,0 % es una cifra publicada."],
    ],
    origen: "Origen de los datos: Centro de Investigaciones Sociológicas.",
    ficha: "https://www.cis.es/es/estudios/catalogo?catalogo=estudio",
    condiciones: "https://www.cis.es/es/aviso-legal",
  },
  "cosechas": {
    h1: "Avances mensuales de cosechas",
    titulo: "Avances de cosechas en España por cultivo y comunidad",
    descripcion: "Cómo cambian mes a mes las estimaciones de superficie y producción de cereales, olivar, viñedo y otros cultivos en España, con datos del Ministerio de Agricultura.",
    lema: "Cómo evoluciona mes a mes la estimación de cada campaña agrícola en España, por cultivo y por comunidad autónoma.",
    notas: [
      ["Edición y campaña no son lo mismo.", "Cada mes el Ministerio publica una edición nueva con estimaciones de varias campañas a la vez (avance de la campaña en curso y datos provisionales o definitivos de las dos anteriores). En los gráficos el eje horizontal muestra la edición en que se publicó cada cifra y cada línea sigue una campaña distinta."],
      ["Serie comparable desde junio de 2025.", "En junio de 2025 el Ministerio sustituyó el antiguo cuaderno (.xls) por el formato actual (.xlsm) con una clasificación distinta de cultivos (separando cereales de invierno y primavera o destino en fresco y transformación). Por eso comparamos las ediciones homogéneas desde junio de 2025."],
      ["Unidades y huecos.", "La superficie aparece en miles de hectáreas en el resumen nacional y en hectáreas en las tablas por comunidad; la producción, en miles de toneladas salvo vino y mosto, que van en miles de hectolitros. Una celda vacía en origen sale como «sin dato», nunca como cero, y los productos transformados (aceite de oliva, vino y mosto) no tienen superficie asociada."],
      ["Cultivos con varias cosechas y tipo de superficie.", "En los cereales de invierno el avance empieza midiendo superficie sembrada y pasa a superficie cosechada en primavera y verano. En cultivos con varias recolecciones al año (patata o tomate), las primeras ediciones suman solo las cosechas ya estimadas."],
      ["Cuadre por comunidad autónoma.", "Comprobamos en cada edición si la suma de las 17 comunidades coincide con la fila ESPAÑA del cuaderno oficial, y la última tabla dice cuántas cuadran. Cuando no coincide, se conserva el total oficial y se indica en la nota de la tabla del cultivo."],
      ["Extracto agregado en memoria.", "El cuaderno oficial se lee en memoria y solo se guarda un extracto agregado con las tablas nacionales y por comunidad, sin conservar el archivo original ni sus propiedades."],
    ],
    origen: "Ministerio de Agricultura, Pesca y Alimentación (MAPA), Avances mensuales de superficies y producciones agrícolas. Hemos extraído las tablas en memoria, comprobado el cuadre por comunidades y calculado las variaciones interanuales.",
    relacionada: { ruta: "/precios-alimentos", texto: "Precios semanales de alimentos frescos" },
    ficha: "https://www.mapa.gob.es/es/estadistica/temas/estadisticas-agrarias/agricultura/avances-superficies-producciones-agricolas/",
    condiciones: "https://www.mapa.gob.es/es/atencion-al-ciudadano/aviso-legal",
    extracto: true,
  },
  "violencia-genero": {
    h1: "Violencia de género en cifras",
    titulo: "Llamadas al 016, víctimas mortales y ATENPRO",
    descripcion: "Llamadas al 016, mujeres víctimas mortales por violencia de género y usuarias de ATENPRO cada mes, con datos del Ministerio de Igualdad.",
    lema: "Las llamadas al 016, las mujeres víctimas mortales por violencia de género y las usuarias de ATENPRO, mes a mes.",
    notas: [
      ["Tres series, cada una con su definición.", "Llamadas pertinentes al 016: las que el Ministerio cuenta como pertinentes en el mes; no incluyen correo electrónico, WhatsApp ni chat. Mujeres víctimas mortales: feminicidios en la pareja o expareja confirmados en el mes (en los boletines de 2024 se llamaban «mujeres asesinadas por violencia de género»). Usuarias de ATENPRO: personas usuarias activas del Servicio Telefónico de Atención y Protección para Víctimas de Violencia contra las Mujeres el último día del mes."],
      ["Cifra del mes, acumulada del año y total desde el principio.", "No se restan acumulados para inventar un mes. Las víctimas mortales tienen cifra del mes, acumulado del año y total desde 2003; las llamadas, cifra del mes y total desde septiembre de 2007; ATENPRO, altas y bajas del mes, usuarias activas a fin de mes y total de altas desde 2005. Si el boletín no da una cifra del mes, no se pone."],
      ["Las víctimas recientes pueden cambiar.", "El Ministerio cuenta solo los casos confirmados. Si un caso se confirma más tarde, la cifra de un mes anterior puede cambiar y un acumulado puede no coincidir con la suma de los meses publicados antes. Por eso se copia cada boletín tal como lo publica."],
      ["ATENPRO desde 2024.", "Desde el 16 de enero de 2024 el servicio ATENPRO atiende a víctimas de todas las formas de violencia contra las mujeres y, según la nota del propio boletín, a partir de febrero de 2024 sus datos estadísticos incluyen todas esas formas."],
      ["El 016 atiende también otras violencias.", "Desde 2021 recoge consultas sobre otras formas de violencia contra las mujeres, no solo de la pareja o expareja. Por eso sus llamadas no se pueden comparar con las víctimas mortales."],
      ["El 016 atiende las 24 horas.", "Lo dice el Ministerio de Igualdad en su página del teléfono 016. El asesoramiento jurídico tiene un horario propio (de 8 a 22 horas)."],
      ["Qué guardamos.", "La serie empieza en diciembre de 2024, con los resúmenes que enlaza el Ministerio. El PDF se lee en memoria y solo se guardan estas cifras, sin el archivo original ni sus propiedades. Los totales se copian tal cual: cuando el Ministerio revisa una serie, pueden subir más o menos que la cifra del mes."],
    ],
    origen: "Ministerio de Igualdad (Delegación del Gobierno contra la Violencia de Género), «Principales datos sobre violencia contra las mujeres» mensual. Hemos leído los resúmenes en memoria, extraído las cifras agregadas y separado la cifra del mes, el acumulado del año y el total desde el inicio de cada serie.",
    ficha: "https://violenciagenero.igualdad.gob.es/violenciaencifras/boletines/mensuales/",
    condiciones: "https://violenciagenero.igualdad.gob.es/avisoLegal/home.htm",
    extracto: true,
  },
  comida: {
    h1: "Cuánto ha subido la comida",
    titulo: "Cuánto ha subido la comida en España",
    descripcion: "Cuánto suben la comida y los demás grupos del IPC en un año y en un mes, y cómo han ido desde 2002, con datos del INE.",
    lema: "La subida de la comida y la bebida, frente a la de todo lo demás que compramos.",
    notas: [
      ["No es lo que cuestan, es lo que suben.", "Un 2 % dice que la misma compra cuesta un 2 % más que hace un año."],
      ["Es una media.", "El INE mira una cesta con muchos productos. Alguno puede subir mucho aunque el grupo suba poco."],
      ["El grupo es comida y bebidas sin alcohol.", "Los restaurantes van aparte, y el vino y la cerveza, con el tabaco."],
    ],
    origen: "INE, índice de precios de consumo por grupos. Hemos elegido las series y las hemos ordenado; las cifras son las del INE.",
  },
  "vivienda-comunidades": {
    h1: "El precio de la vivienda en cada comunidad",
    titulo: "Precio de la vivienda por comunidades",
    descripcion: "Cuánto ha subido la vivienda en un año en cada comunidad autónoma, nueva y de segunda mano, con el índice de precios del INE.",
    lema: "Dónde suben más y menos las casas, con las nuevas y las de segunda mano por separado.",
    notas: [
      ["No es lo que cuesta una casa, es lo que sube.", "Para ver a cuánto se tasa el metro cuadrado, mira la página de Vivienda."],
      ["Son casas compradas.", "El INE usa el precio de las escrituras. El alquiler no entra."],
      ["Ceuta y Melilla se mueven a saltos.", "Se venden pocas casas y una sola puede cambiar la cifra: están en la tabla, pero no las contamos entre los extremos."],
    ],
    origen: "INE, índice de precios de vivienda por comunidades. Las cifras son las del INE.",
  },
  "alquiler-cataluna": {
    h1: "Cuánto cuesta alquilar en Cataluña",
    titulo: "Precio del alquiler en Cataluña por municipios",
    descripcion: "El alquiler medio al mes en cada municipio de Cataluña y cuántos contratos se firman, con las fianzas que registra la Generalitat.",
    lema: "Lo que se paga al mes en los contratos nuevos, municipio a municipio.",
    notas: [
      ["Son contratos nuevos.", "Es lo que firma quien entra ahora, no lo que paga quien ya vivía allí."],
      ["Es la media por piso.", "No tiene en cuenta si son grandes o pequeños: un municipio puede salir más caro porque sus casas son mayores."],
      ["Cómo se compara con Euskadi.", "Cataluña usa los contratos de alquiler de vivienda con fianza depositada en el INCASÒL. La EMAL vasca usa el depósito del Gobierno Vasco y limita esta serie a vivienda libre habitual colectiva, por trimestre de inicio. Cada registro cubre los contratos con fianza depositada según sus propios criterios."],
    ],
    relacionada: { ruta: "/alquiler-euskadi", texto: "Alquiler en Euskadi" },
    origen: "Generalitat de Catalunya, alquiler medio por municipio, a partir de las fianzas depositadas. Hemos calculado cuánto cambia en un año.",
  },
  "alquiler-euskadi": {
    h1: "Cuánto cuesta alquilar en Euskadi",
    titulo: "Precio del alquiler en Euskadi por municipio",
    descripcion: "Renta media mensual y contratos de alquiler iniciados cada trimestre en Euskadi, con las fianzas depositadas y el desglose de la EMAL.",
    lema: "La renta media y los contratos con fianza depositada, por territorio y municipio.",
    notas: [
      ["Qué viviendas entran.", "Viviendas libres habituales colectivas con contrato de vivienda habitual. La EMAL las agrupa por trimestre de inicio del contrato. Solo entran las fianzas depositadas en el Gobierno Vasco y registradas hasta la fecha indicada."],
      ["Qué cubren las tablas.", "El desglose trimestral por municipio abarca los de más de 20.000 habitantes. El total de Euskadi incluye municipios de todos los tamaños. La EMAL revisa las cifras provisionales cuando llegan nuevos registros."],
      ["Cómo se compara con Cataluña.", "La serie catalana usa las fianzas de contratos de alquiler de vivienda depositadas en el INCASÒL. La cobertura de cada registro y la selección de viviendas de la EMAL condicionan la comparación entre las dos medias."],
    ],
    relacionada: { ruta: "/alquiler-cataluna", texto: "Alquiler en Cataluña" },
    ficha: "https://opendata.euskadi.eus/estadistica/tablas-estadisticas-de-la-estadistica-del-mercado-de-alquiler-emal-2016-2020-hasta-el-2-trimestre-de-2020/webopd00-dataset/es/",
    origen: "Gobierno Vasco, Estadística del Mercado de Alquiler (EMAL), CC BY 4.0. Hemos seleccionado las tablas de contratos iniciados y ordenado las cifras publicadas.",
  },
  contratos: {
    h1: "Cuántos contratos de trabajo se firman",
    titulo: "Contratos de trabajo firmados cada mes",
    descripcion: "Cuántos contratos se firman cada mes en España, qué parte son indefinidos y cómo está cada provincia, con datos del SEPE.",
    lema: "Los contratos de cada mes: cuántos son indefinidos, en qué trabajan y dónde.",
    notas: [
      ["Un contrato no es una persona.", "Quien firma tres contratos en un mes cuenta tres veces."],
      ["Los indefinidos incluyen los que pasan a serlo.", "Suman los que empiezan así y los temporales que se convierten."],
      [
        "Faltan algunos muy pequeños.",
        "Cuando en un municipio se firman menos de cinco contratos, el SEPE escribe «<5» para que no se sepa de quién son. No los podemos sumar, así que el total se queda un poco corto.",
      ],
    ],
    origen: "SEPE, contratos por municipio. Hemos sumado los municipios de cada provincia y calculado los porcentajes.",
  },
  "deuda-publica": {
    h1: "Cuánto debe España",
    titulo: "La deuda pública de España y el déficit",
    descripcion: "La deuda pública de España y el déficit de cada año, frente a la media de la Unión Europea, con datos de Eurostat.",
    lema: "La deuda y el déficit de cada año, comparados con lo que produce el país y con la media europea.",
    notas: [
      ["Por qué en porcentaje.", "Deber mucho pesa menos cuanto más se produce. Un 100 % es lo que produce el país en un año."],
      ["Deuda y déficit no son lo mismo.", "El déficit es lo que falta en un año. La deuda, lo que se ha ido acumulando."],
      ["Cuenta todas las administraciones.", "El Estado, las comunidades, los ayuntamientos y la Seguridad Social, con las reglas de la Unión Europea."],
    ],
    origen: "Eurostat, déficit y deuda de las administraciones públicas (gov_10dd_edpt1). Las cifras son las de Eurostat.",
  },
  "comercio-exterior": {
    h1: "Comercio exterior de bienes",
    titulo: "Comercio exterior de España, mes a mes",
    descripcion: "Exportaciones, importaciones y saldo del comercio de bienes de España, por país y capítulo de producto, con datos de Aduanas.",
    lema: "Cuánto vende y compra España en bienes cada mes, por socio comercial y capítulo de producto.",
    notas: [
      ["Qué entra en la suma.", "Sumamos los registros de los tres resúmenes con código numérico de producto. Los códigos especiales WW e YY quedan fuera, incluida la estimación por declaraciones sin presentar. La cifra corresponde a esa cobertura y puede diferir tanto del comercio total como del declarado en otros cuadros oficiales."],
      ["Los meses pueden revisarse.", "Los ficheros de los resúmenes mensuales no identifican cada cifra como provisional o definitiva."],
      ["Cómo se agrupa.", "El país es el de origen para las importaciones y el de destino para las exportaciones según el resumen oficial. Para cada capítulo sumamos los códigos de producto correspondientes."],
    ],
    origen: "Agencia Tributaria, Departamento de Aduanas e Impuestos Especiales, resúmenes mensuales de comercio exterior. Elaboración propia a partir de los tres ficheros de cada mes, bajo las condiciones generales del Real Decreto 1495/2011.",
    ficha: "https://sede.agenciatributaria.gob.es/Sede/estadisticas/estadisticas-comercio-exterior.html",
  },
  impuestos: {
    h1: "Cuánto se recauda en impuestos",
    titulo: "Recaudación de impuestos: IVA, IRPF y Sociedades",
    descripcion: "Recaudación mensual y acumulada de IVA, IRPF y Sociedades desde 1995 en territorio de régimen común (criterio de caja), con datos de la Agencia Tributaria.",
    lema: "Lo que recauda cada mes y en lo que va de año la Agencia Tributaria por IRPF, IVA, Sociedades y el resto de tributos, en territorio de régimen común.",
    notas: [
      [
        "Solo territorio de régimen fiscal común.",
        "Recoge lo que gestiona la Agencia Tributaria para el Estado, las comunidades autónomas y los ayuntamientos de régimen común. No incluye lo recaudado por las haciendas forales del País Vasco y Navarra (salvo ajustes).",
      ],
      [
        "En términos de caja y líquidos.",
        "Cuenta el dinero que entra cada mes menos las devoluciones pagadas ese mes, aunque correspondan a otro ejercicio. Por eso un mes suelto (como Sociedades en enero o noviembre) puede salir negativo.",
      ],
      [
        "El mes suelto salta por el calendario fiscal.",
        "Los pagos trimestrales, la campaña de la renta y los pagos fraccionados concentran la recaudación en unos meses concretos. Para ver la tendencia conviene mirar el acumulado del año o los años completos.",
      ],
      ["Son euros de cada año.", "Las series desde 1995 no descuentan la subida de los precios ni los cambios de tipos o normativa fiscal."],
    ],
    origen: "Agencia Tributaria (AEAT), Informe Mensual de Recaudación Tributaria (Cuadros estadísticos y series). Hemos sumado los meses de cada año y calculado las variaciones y porcentajes; las cifras son las de la Agencia Tributaria.",
  },
  "canarias-alojamiento": {
    h1: "El turismo que duerme en Canarias",
    titulo: "Ocupación y tarifas del alojamiento en Canarias",
    descripcion: "Ocupación, tarifa media y plazas del alojamiento turístico de Canarias, por isla y zona turística, mes a mes y año a año, con la encuesta del ISTAC.",
    lema: "Cuánto se llena el alojamiento turístico de Canarias, cuánto se cobra por él y cómo cambia con la temporada, por isla y zona.",
    notas: [
      [
        "Qué tipos de alojamiento cubre.",
        "La Encuesta de Alojamiento Turístico del ISTAC cubre los establecimientos hoteleros (hoteles y hoteles-apartamento) y extrahoteleros (apartamentos turísticos) abiertos en Canarias. En este cuadro (C00065A_000038) las columnas de tipo y categoría van vacías: todas las variables dan el total conjunto del alojamiento colectivo, sin separar hoteles de apartamentos ni viviendas vacacionales.",
      ],
      [
        "Por plaza y por habitación no salen igual.",
        "La ocupación por plaza reparte las pernoctaciones entre todas las camas disponibles; la ocupación por habitación, entre habitaciones y apartamentos. Suelen diferir porque no todas las camas de cada habitación o apartamento se ocupan a la vez.",
      ],
      [
        "Islas y zonas turísticas.",
        "El cuadro divide Fuerteventura, Gran Canaria, Lanzarote y Tenerife en zonas turísticas (y una entidad no turística por isla), cuyas plazas suman exactamente las de cada isla. El Hierro, La Gomera y La Palma solo se publican a nivel de isla.",
      ],
      [
        "Serie mensual, temporada y revisiones.",
        "Los datos anuales van desde 2009 y la serie mensual continua empieza en enero de 2021. La tarifa media (ADR) y los ingresos por habitación (RevPAR) están en euros corrientes de cada año y siguen el ciclo de temporada (invierno alto, primavera y otoño más bajos). El ISTAC puede corregir después cifras ya publicadas: si pasa, lo apuntamos.",
      ],
    ],
    ficha: "https://datos.canarias.es/catalogos/general/dataset/establecimientos-abiertos-plazas-y-habitaciones-ofertadas-tasas-de-ocupacion-tarifa-media-ingre1",
    origen: "Instituto Canario de Estadística (ISTAC), Encuesta de Alojamiento Turístico: establecimientos abiertos, plazas y habitaciones ofertadas, tasas de ocupación, tarifa media, ingresos y empleos, por isla y zona (cuadro C00065A_000038), CC BY 4.0. Hemos elegido las series y ordenado las tablas; las cifras son las del ISTAC.",
  },
  "empleo-publico": {
    h1: "Cuánta gente trabaja en lo público",
    titulo: "Empleo público en España por administración y comunidad",
    descripcion: "Cuántas personas trabajan en el Estado, comunidades autónomas, ayuntamientos y universidades desde 2002, con la cobertura de cada edición del boletín oficial.",
    lema: "Efectivos al servicio del Estado, las comunidades autónomas, la administración local y las universidades públicas, y cómo cambia su cobertura en cada edición.",
    notas: [
      [
        "La serie se rompe en enero de 2023.",
        "El Ministerio amplió entonces la cobertura: en el Estado y las comunidades entró el personal en formación y prácticas, en las comunidades se añadió el personal laboral con contratos de menos de seis meses, y las universidades pasaron a tomarse del SIIU. Por eso no comparamos 2023 con 2022.",
      ],
      [
        "Otros saltos anteriores en la cobertura.",
        "En 2012 entró todo el personal universitario (antes solo el inscrito en el RCP) y salió Aena (−8.579 efectivos en julio de 2011); en 2015 salieron 14.133 efectivos de Renfe-Operadora al pasar a sociedades mercantiles; y en 2020 se adaptó la estructura a la Ley 40/2015.",
      ],
      [
        "Las universidades públicas se cuentan en las comunidades.",
        "Desde julio de 2019 las universidades transferidas figuran dentro del sector público autonómico, mientras que las no transferidas (UNED y UIMP) están en la Administración del Estado. En la edición de enero de 2026 los datos universitarios son a 31 de diciembre de 2024 y los de Cataluña a 1 de julio de 2025.",
      ],
      [
        "El desglose territorial recoge solo el sector autonómico.",
        "La serie oficial por comunidad y ciudad autónoma muestra el personal que depende de cada gobierno autonómico (sanidad, docencia, universidades, administración general y, donde están transferidas, justicia y policía), sin incluir los efectivos del Estado ni de los ayuntamientos en ese territorio. «sin dato» indica que esa competencia no existe o no está transferida, nunca cero.",
      ],
    ],
    origen: "Origen de los datos: Ministerio para la Transformación Digital y de la Función Pública, Registro Central de Personal (Estadística del Personal al servicio de las Administraciones Públicas, series históricas AAPP y CCAA 2002–2026). Hemos calculado las variaciones entre ediciones comparables y los porcentajes; las cifras son las del Ministerio.",
  },
  "delitos-cataluna": {
    h1: "Los delitos en Cataluña, mes a mes",
    titulo: "Delitos en Cataluña, mes a mes",
    descripcion: "Cuántos delitos conocen los Mossos d’Esquadra cada mes, de qué tipo y en qué región policial, con datos de la Generalitat.",
    lema: "Los que conocen los Mossos, por denuncia o por su propio trabajo: cuántos, de qué tipo y dónde.",
    notas: [
      ["Son los conocidos, no todos.", "Lo que no se denuncia no sale. Si sube una cifra, puede ser que haya más delitos o que se denuncien más."],
      ["No están todas las policías.", "Son los datos de los Mossos. No se pueden sumar con los del Ministerio del Interior, que cuentan de otra forma."],
      ["Solo sumas.", "La Generalitat no da ningún dato de personas, y aquí tampoco los hay."],
    ],
    origen: "Generalitat de Catalunya, delitos conocidos por área policial. Hemos traducido los nombres, sumado las áreas y calculado los porcentajes.",
  },
  "lista-de-espera": {
    h1: "Cuánta gente espera para operarse",
    titulo: "Listas de espera de la sanidad pública",
    descripcion: "Cuántas personas esperan una operación en la sanidad pública, cuántos días llevan y cuánto se tarda en ver al especialista.",
    lema: "La lista de espera de la sanidad pública: para operarse y para la primera consulta con el especialista.",
    notas: [
      ["Es una foto de un día.", "El Ministerio la hace dos veces al año, a finales de junio y de diciembre."],
      ["La media es de quienes siguen esperando.", "No dice cuánto tardó quien ya se ha operado, que puede ser más o menos."],
      ["No es para pedir cita.", "Tu espera depende de tu hospital y de tu caso: pregúntalo en tu centro."],
    ],
    origen: "Ministerio de Sanidad, situación de las listas de espera en el Sistema Nacional de Salud (PDF). Leemos sus tablas y comprobamos que las sumas cuadran.",
  },
  "lista-de-espera-comunidades": {
    h1: "La lista de espera en cada comunidad",
    titulo: "Listas de espera por comunidades",
    descripcion: "Cuántos días se espera en cada comunidad para operarse y para ver al especialista, con los datos del Ministerio de Sanidad.",
    lema: "Días de espera, personas y cuántas llevan más de seis meses, comunidad a comunidad.",
    notas: [
      ["No todas cuentan igual.", "Cada comunidad lleva su lista y manda sus datos. Una espera más corta puede ser, en parte, otra forma de contar."],
      ["Mira también «por mil habitantes».", "Una comunidad grande siempre tendrá más gente esperando."],
      ["Es una foto de un día.", "La que hace el Ministerio a finales de junio y de diciembre."],
    ],
    origen: "Ministerio de Sanidad, indicadores de listas de espera por comunidades (PDF). Las cifras son las del Ministerio.",
  },
  "aire-cataluna": {
    h1: "El aire de Cataluña",
    titulo: "Calidad del aire en Cataluña, estación a estación",
    descripcion: "Dióxido de nitrógeno, partículas y ozono en cada estación de Cataluña, con las medidas de la Generalitat.",
    lema: "Lo que miden las estaciones de la Generalitat cada día.",
    notas: [
      ["Son medidas sin revisar.", "Salen de las estaciones tal cual y la Generalitat las puede corregir después."],
      ["Es la media del día.", "Una estación al lado de una carretera puede tener horas mucho peores."],
      ["No sirve para decidir si sales.", "Para eso están los avisos de salud de la Generalitat, que miran la hora y el sitio."],
    ],
    origen: "Generalitat de Catalunya, calidad del aire en las estaciones automáticas. Hemos calculado la media de cada día con al menos 18 horas medidas.",
  },
  "aire-euskadi": {
    h1: "El aire de Euskadi",
    titulo: "Calidad del aire en Euskadi, estación a estación",
    descripcion: "Dióxido de nitrógeno, partículas y ozono en cada estación de Euskadi, con las medidas del Gobierno Vasco.",
    lema: "Lo que miden las estaciones del Gobierno Vasco cada día.",
    notas: [
      ["Son medidas sin revisar.", "Salen de las estaciones tal cual y el Gobierno Vasco las puede corregir después."],
      ["Es la media del día.", "Una estación al lado de una carretera puede tener horas mucho peores."],
      ["No sirve para decidir si sales.", "Para eso están los avisos de salud del Gobierno Vasco, que miran la hora y el sitio."],
    ],
    origen: "Gobierno Vasco, Open Data Euskadi. Hemos calculado la media de cada día con al menos 18 horas medidas.",
  },
  recetas: {
    h1: "Cuánto se gasta en recetas",
    titulo: "Gasto en recetas de la sanidad pública",
    descripcion: "Cuánto paga la sanidad pública por las recetas cada mes, cuántos envases salen de las farmacias y cuánto toca por habitante en cada comunidad.",
    lema: "Lo que paga la sanidad pública por las medicinas que recogemos en la farmacia con receta.",
    notas: [
      ["No es todo lo que se gasta en medicinas.", "Faltan las que se dan en los hospitales y las que se compran sin receta de la sanidad pública."],
      ["Es lo que paga la sanidad, no el paciente.", "Lo que cada uno pone en la farmacia ya está descontado."],
      ["Las comunidades no se parecen.", "La gente mayor necesita más medicinas: donde hay más, se gasta más por habitante."],
    ],
    origen: "Ministerio de Sanidad, facturación de recetas del Sistema Nacional de Salud, y población del INE. Hemos juntado los meses y calculado lo que toca por habitante.",
  },
  abortos: {
    h1: "Cuántos abortos se hacen en España",
    titulo: "Abortos voluntarios en España, año a año",
    descripcion: "Cuántas interrupciones voluntarias del embarazo hay cada año en España, a qué edad, en qué comunidad y por qué motivo legal, con datos de Sanidad.",
    lema: "Las interrupciones voluntarias del embarazo que comunican los centros, por edad, comunidad y motivo legal.",
    notas: [
      ["Solo son sumas.", "El Ministerio no publica nada de ninguna persona, y aquí tampoco lo hay."],
      ["La tasa permite comparar.", "Dice cuántos hay por cada mil mujeres de 15 a 44 años. El total también cambia porque cambia cuántas mujeres hay."],
      ["Cuenta dónde vive cada mujer.", "No dónde la atendieron: hay quien va a otra provincia o a otra comunidad."],
    ],
    origen: "Ministerio de Sanidad, registro de interrupciones voluntarias del embarazo. Las cifras son las del Ministerio.",
  },
  hospitales: {
    h1: "Los hospitales de España y sus camas",
    titulo: "Hospitales de España: cuántos hay y sus camas",
    descripcion: "Cuántos hospitales hay en España y cuántas camas tienen, públicos y privados, por comunidad y uno a uno, con el catálogo del Ministerio de Sanidad.",
    lema: "El catálogo oficial de hospitales: cuántas camas hay, dónde y de quién son.",
    notas: [
      ["Son las camas instaladas.", "Las que tiene el hospital, no las que están libres ni las que se usan un día cualquiera."],
      ["«Público» es de quién depende.", "Algunos hospitales privados también atienden a pacientes de la sanidad pública: aquí cuentan como privados."],
      ["Es una foto de un día.", "La del 31 de diciembre. El catálogo sale una vez al año."],
    ],
    origen: "Ministerio de Sanidad, Catálogo Nacional de Hospitales, y población del INE. Hemos sumado las camas y calculado las que tocan por cada mil habitantes.",
  },
  "gasto-sanitario": {
    h1: "Cuánto se gasta en sanidad pública",
    titulo: "Gasto en sanidad pública por comunidades",
    descripcion: "Cuánto gasta la sanidad pública cada año desde 1988, en qué se va y cuánto toca por habitante en cada comunidad, con datos de Sanidad.",
    lema: "Lo que gastan todas las administraciones en sanidad, en qué y en qué comunidad.",
    notas: [
      ["Son los euros de cada año.", "No se ha descontado la subida de los precios: parte de lo que sube es que todo cuesta más."],
      ["Gastar más no es estar mejor atendido.", "Influyen la edad de la gente, los sueldos y lo separados que están los pueblos."],
      ["Va con retraso.", "El Ministerio tarda más de un año en cerrar las cuentas, y las últimas son provisionales."],
    ],
    origen: "Ministerio de Sanidad, Estadística de Gasto Sanitario Público, y población del INE. Hemos calculado lo que toca por habitante y los cambios de un año a otro.",
  },
  "compraventas-vivienda": {
    h1: "Cuántas viviendas se venden en España",
    titulo: "Compraventas de vivienda por provincia",
    descripcion: "Cuántas viviendas nuevas y de segunda mano se compran cada trimestre en cada provincia y a qué precio medio, con datos del Ministerio de Vivienda.",
    lema: "Operaciones ante notario y precio medio de la vivienda libre, trimestre a trimestre desde 2004.",
    notas: [
      ["Son escrituras ante notario.", "El Ministerio cuenta las compraventas firmadas ante notario, tanto de viviendas libres como protegidas."],
      ["El precio medio es solo de vivienda libre.", "Las viviendas protegidas no llevan importe medio en el fichero oficial. Son euros de cada año, sin descontar la inflación."],
      ["No es igual que el valor tasado ni que el IPV.", "El valor tasado mide euros por metro cuadrado en tasaciones; el índice del INE compara casas parecidas para medir cuánto suben."],
    ],
    origen: "Ministerio de Vivienda y Agenda Urbana, estadística de transacciones inmobiliarias de viviendas. Hemos sumado las 52 provincias para el total nacional y calculado los porcentajes.",
  },
  "precio-suelo": {
    h1: "Cuánto cuesta el suelo urbano",
    titulo: "Precio del suelo urbano por provincia",
    descripcion: "Precio medio del metro cuadrado de suelo urbano en España, por tamaño de municipio y por provincia desde 2004, con datos del Ministerio de Vivienda.",
    lema: "El metro cuadrado de suelo urbano según el tamaño de la ciudad o el pueblo y provincia a provincia.",
    notas: [
      ["Es suelo urbano, no viviendas construidas.", "Mide solares y parcelas urbanas transmitidas ante notario, no pisos terminados."],
      ["Donde se vende poco no hay dato.", "Si en una provincia hay muy pocas operaciones en un trimestre, el Ministerio marca la cifra como no significativa y aquí queda en blanco."],
      ["Son euros de cada año.", "No se ha descontado la subida general de los precios desde 2004."],
    ],
    origen: "Ministerio de Vivienda y Agenda Urbana, estadística de precios del suelo urbano. Las cifras son las del Ministerio y hemos calculado las variaciones interanuales.",
  },
  "construccion-vivienda": {
    h1: "Cuántas viviendas se construyen",
    titulo: "Viviendas iniciadas y terminadas por provincia",
    descripcion: "Cuántas viviendas libres y protegidas se inician y terminan cada mes en España y en cada provincia desde 2008, con datos del Ministerio de Vivienda.",
    lema: "Obra nueva que empieza y obra que acaba, mes a mes y provincia a provincia.",
    notas: [
      ["Iniciadas y terminadas van desfasadas.", "Una promoción tarda entre año y medio y dos años en acabarse: las terminadas de hoy reflejan lo que empezó hace tiempo."],
      ["La tabla suma doce meses.", "Un mes suelto en una provincia pequeña puede salir a cero y al siguiente dispararse; sumar doce meses evita esos saltos."],
      ["Incluye vivienda libre y protegida.", "El porcentaje de protegidas mide qué parte de las viviendas iniciadas cuenta con algún régimen de protección."],
    ],
    origen: "Ministerio de Vivienda y Agenda Urbana, estadística de construcción de edificios (visados y certificaciones). Hemos sumado los totales nacionales y los últimos doce meses por provincia.",
  },
  "precios-alimentos": {
    h1: "Cuánto cuestan los alimentos frescos",
    titulo: "Precios semanales de alimentos frescos (MAPA)",
    descripcion: "Precios semanales en origen y en Mercasa de carnes, pescados, frutas y verduras desde 2004, con los datos del Ministerio de Agricultura.",
    lema: "Lo que se paga en el campo o la lonja y lo que cuesta en Mercasa, semana a semana.",
    notas: [
      ["Origen y Mercasa no son el supermercado.", "El precio en origen es el que cobra el productor; el de Mercasa, el mayorista en los grandes mercados centrales. La diferencia incluye transporte, envasado, mermas y distribución."],
      ["Las carnes y los huevos no salen en Mercasa.", "El Ministerio solo publica su precio en origen porque no se comercializan a través de la red de Mercas."],
      ["Los productos de temporada tienen huecos.", "Cuando un alimento no está en campaña, como el bonito, su casilla queda en blanco."],
    ],
    origen: "Ministerio de Agricultura, Pesca y Alimentación, Observatorio de Precios de los Alimentos (cuadro semanal origen–Mercas). Hemos calculado las variaciones interanuales y las medianas.",
  },
  nacimientos: {
    h1: "Cuántos nacimientos se inscriben",
    titulo: "Nacimientos inscritos en el Registro Civil",
    descripcion: "Inscripciones de nacimiento en los Registros Civiles de España y consulados, mes a mes y por comunidad, con datos del Ministerio de Justicia.",
    lema: "Los nacimientos que anotan los Registros Civiles en España y en el extranjero.",
    notas: [
      ["Son inscripciones, no la estadística definitiva del INE.", "Incluyen los registros consulares en el extranjero y pueden llegar unos días después del parto; el INE depura y publica después el Movimiento Natural de la Población."],
      ["El mes en curso no entra en el gráfico.", "El fichero se actualiza casi a diario, así que el gráfico solo dibuja meses cerrados para evitar una caída falsa al final."],
      ["Cambio de sistema en 2024 y 2025.", "Hasta septiembre de 2025 convivieron los libros físicos y el nuevo registro individual (DICIREG); el histórico suma ambos para que la serie sea continua."],
    ],
    origen: "Ministerio de la Presidencia, Justicia y Relaciones con las Cortes, Portal de Datos de Justicia (Registro Civil). Hemos agrupado las inscripciones por mes, comunidad y país.",
  },
  matrimonios: {
    h1: "Cuántos matrimonios se inscriben",
    titulo: "Matrimonios inscritos en el Registro Civil",
    descripcion: "Matrimonios civiles y religiosos inscritos en los Registros Civiles de España y consulados, mes a mes y por comunidad, con datos de Justicia.",
    lema: "Las bodas inscritas en el Registro Civil: civiles y religiosas, por comunidad y en consulados.",
    notas: [
      ["Cuenta la fecha de inscripción.", "Una boda celebrada en verano puede inscribirse semanas después, y los consulados anotan también matrimonios de españoles en el extranjero."],
      ["El mes en curso queda fuera del gráfico.", "El gráfico muestra solo meses cerrados; las cifras acumuladas del año sí llegan hasta el último día publicado."],
      ["Cambio de sistema en 2024 y 2025.", "Para 2024 y 2025 el histórico suma los libros físicos y los registros individuales (DICIREG), que completaron su despliegue en septiembre de 2025."],
    ],
    origen: "Ministerio de la Presidencia, Justicia y Relaciones con las Cortes, Portal de Datos de Justicia (Registro Civil). Hemos agrupado las inscripciones por mes, tipo y comunidad.",
  },
  nacionalidades: {
    h1: "Cuántas nacionalidades españolas se inscriben",
    titulo: "Adquisiciones de nacionalidad española",
    descripcion: "Inscripciones de adquisición de nacionalidad española en los Registros Civiles de España y en consulados, con datos del Ministerio de Justicia.",
    lema: "Quién adquiere la nacionalidad española y dónde se inscribe, en España y en los consulados.",
    notas: [
      ["Incluye los registros consulares.", "Una parte muy importante de las inscripciones se tramita desde consulados fuera de España (entre ellas, las de la Ley de Memoria Democrática)."],
      ["Sin país de origen previo.", "En el fichero oficial de registros individuales la columna de nacionalidad anterior viene vacía, así que aquí no se desglosa por país."],
      ["Cambio de sistema en 2024 y 2025.", "Para 2024 y 2025 el histórico suma libros físicos y registros individuales (DICIREG). El gráfico solo incluye meses completos."],
    ],
    origen: "Ministerio de la Presidencia, Justicia y Relaciones con las Cortes, Portal de Datos de Justicia (Registro Civil). Hemos agrupado las inscripciones por mes, sexo y territorio.",
  },
  dependencia: {
    h1: "La dependencia en España",
    titulo: "Dependencia: solicitudes, espera y prestaciones",
    descripcion: "Solicitudes de dependencia, personas esperando en cada fase y personas atendidas por comunidad autónoma desde 2009, con los informes mensuales del Imserso.",
    lema: "Solicitudes, espera en cada fase y prestaciones del sistema de dependencia, comunidad a comunidad.",
    notas: [
      ["La espera tiene tres fases.", "Primero quien espera valoración de grado; después, quien ya tiene derecho reconocido pero aún no tiene programa individual de atención (PIA); y por último, quien tiene PIA pero todavía no recibe prestación efectiva."],
      ["La serie arranca en 2009.", "En 2008 y hasta mayo de 2009 el Imserso solo publicaba cifras acumuladas desde 2007 sin restar bajas ni fallecimientos, así que no se pueden comparar con los expedientes en vigor de después. El desglose de personas con PIA sin prestación efectiva se publica desde 2023."],
      ["Más prestaciones que personas.", "Una persona atendida puede recibir más de una prestación compatible a la vez, como teleasistencia y ayuda a domicilio."],
      ["El plazo legal es de seis meses.", "La Ley de Dependencia fija seis meses desde la solicitud hasta la resolución de PIA. Las cifras de espera de seis meses o más excluyen los retrasos no imputables a la Administración."],
    ],
    origen: "Origen de los datos: Imserso (estadística mensual del SAAD, condiciones generales del Real Decreto 1495/2011). Hemos reunido los cierres anuales comparables desde 2009 y separado las tres fases de la espera.",
  },
  pensiones: {
    h1: "Las pensiones, provincia a provincia",
    titulo: "Pensiones y pensionistas por provincia en España",
    descripcion: "Número y pensión media contributiva por provincia y clase de pensión, evolución desde 2006 y diferencia entre pensiones y pensionistas, con datos de la Seguridad Social.",
    lema: "Cuántas pensiones contributivas paga la Seguridad Social, cuánto se cobra de media en cada provincia y en qué se diferencian de los pensionistas.",
    notas: [
      [
        "Una pensión no es una persona.",
        "Quien cobra dos pensiones a la vez —por ejemplo, jubilación y viudedad— cuenta dos veces en el total de pensiones y una sola vez como pensionista. Por eso el importe medio por pensionista es más alto que la pensión media.",
      ],
      [
        "Son las pensiones contributivas de la Seguridad Social.",
        "Incluye las gestionadas por el INSS y el Instituto Social de la Marina, que se pagan en 14 pagas al año. Quedan fuera las no contributivas (IMSERSO) y las de Clases Pasivas del Estado.",
      ],
      [
        "El mes de referencia es el día 1.",
        "El avance mensual y provincial recoge las pensiones en vigor a día 1 de cada mes; la estadística detallada de pensionistas se publica un mes después.",
      ],
      [
        "Por provincia de gestión.",
        "Cada pensión figura en la dirección provincial del INSS o del ISM que la gestiona; en quienes cobran varias, en la de su pensión principal.",
      ],
    ],
    origen: "Ministerio de Inclusión, Seguridad Social y Migraciones (INSS), avances mensual y provincial de pensiones contributivas y estadística mensual de pensionistas. Las cifras son las de la Seguridad Social.",
  },
  "ingreso-minimo-vital": {
    h1: "El Ingreso Mínimo Vital, mes a mes",
    titulo: "Ingreso mínimo vital: hogares y cuantía por comunidad",
    descripcion: "Cuántos hogares y personas cobran cada mes el Ingreso Mínimo Vital en España, cuánto perciben de media por comunidad y cuántos son los beneficiarios acumulados desde 2020, con datos del INSS.",
    lema: "Hogares con prestación en vigor, beneficiarios y cuantía media por comunidad, separados de los datos acumulados desde 2020.",
    notas: [
      [
        "En vigor no es lo mismo que acumulado.",
        "Las prestaciones en vigor son los hogares que cobran en la nómina de ese mes. Los acumulados suman todas las altas que han pasado alguna vez por nómina desde junio de 2020, aunque ya hayan dejado de cobrarlo.",
      ],
      [
        "La cuantía media no lleva atrasos y mezcla tres ayudas.",
        "Unos hogares reciben el IMV Completo (con complemento infantil), otros el IMV Básico y cuatro de cada diez solo cobran el complemento de ayuda para la infancia (IMV-CAPI), que es menor y baja la media general.",
      ],
      [
        "Incluye las comunidades que lo gestionan.",
        "El dosier estatal suma la gestión asumida por el País Vasco (desde junio de 2022), Navarra (desde noviembre de 2022) y Cataluña (desde octubre de 2026). Quedan fuera las rentas mínimas propias de cada comunidad.",
      ],
    ],
    origen: "Instituto Nacional de la Seguridad Social (INSS), Dosier mensual de prestaciones del Ingreso Mínimo Vital. Las cifras son las del INSS; los datos de 2023 proceden de las columnas interanuales del dosier de 2024.",
  },
  universidades: {
    h1: "Estudiantes universitarios en España",
    titulo: "Estudiantes universitarios en España",
    descripcion: "Matriculados y egresados en las universidades de España desde 1985-1986, por curso, universidad y rama de enseñanza, con datos del SIIU.",
    lema: "Cuántas personas estudian y terminan la universidad cada curso, en públicas y privadas, por rama y universidad.",
    notas: [
      ["Avance y definitivo van por separado.", "El Ministerio publica primero un avance provisional de la matrícula y después el dato definitivo; los egresados salen cuando cierra el curso."],
      ["Solo son sumas.", "El SIIU no publica datos personales y aquí tampoco los hay. Cuando una universidad no aporta datos —como la de las Hespérides en 2024-2025 y 2025-2026— sale «sin dato», nunca cero."],
      ["La serie larga cambia de alcance.", "De 1985-1986 a 1993-1994 procede del Anuario Estadístico del INE; el doctorado se suma a matriculados desde 2015-2016 y a egresados desde 2018-2019."],
    ],
    origen: "Elaboración propia con datos extraídos del catálogo de datos del Ministerio de Ciencia, Innovación y Universidades (ciencia.gob.es), Sistema Integrado de Información Universitaria (SIIU).",
  },
  "trafico-navarra": {
    h1: "Tráfico en las carreteras de Navarra",
    titulo: "Tráfico por tramo en las carreteras de Navarra (IMD)",
    descripcion: "Intensidad media diaria (IMD) total y de vehículos pesados en las estaciones de aforo de las carreteras de Navarra, por tramo y carretera, con datos de IDENA.",
    lema: "Cuántos vehículos pasan al día de media en cada tramo medido de la red de carreteras de Navarra, y cuántos son pesados.",
    notas: [
      ["Es la media de un año, no tráfico en directo.", "La intensidad media diaria (IMD) mide el promedio anual de vehículos al día en cada tramo (total, pesados y ligeros). No refleja atascos ni lecturas en tiempo real."],
      ["Las estaciones cambian de un año a otro.", "Por eso la variación de un año a otro se calcula solo con las estaciones medidas en los dos."],
      ["Estaciones permanentes y de cobertura.", "El fichero distingue estaciones permanentes, semipermanentes, primarias y de cobertura."],
      ["Pequeños redondeos en origen.", "En algunos tramos, la suma de vehículos pesados y ligeros difiere en un vehículo de la IMD total publicada en el fichero oficial."],
    ],
    origen: "Información geográfica propiedad del Gobierno de Navarra (Departamento de Cohesión Territorial, Dirección General de Obras Públicas e Infraestructuras, publicado en IDENA bajo licencia CC BY 4.0). Hemos calculado los porcentajes de pesados, los resúmenes por carretera y las variaciones interanuales en estaciones comunes.",
    ficha: "https://datosabiertos.navarra.es/dataset/spasitnainfrae_sym_aforotrafico_dt-xml",
  },
  "fgc-viajeros": {
    h1: "Viajeros de FGC en Cataluña",
    titulo: "Viajeros mensuales de FGC por línea y estación",
    descripcion: "Demanda mensual de viajeros de Ferrocarrils de la Generalitat de Catalunya (FGC) por línea y estación, con evolución anual y mensual.",
    lema: "Cuántos viajeros pasan cada mes y cada año por las líneas ferroviarias de Ferrocarrils de la Generalitat de Catalunya.",
    notas: [
      ["Qué cuenta el dato.", "La Generalitat publica el número de viajeros mensuales asignados a la estación de inicio del trayecto. La ficha oficial no especifica si la cifra procede de validaciones o de estimaciones."],
      ["Qué líneas incluye.", "La ficha oficial nombra tres: Barcelona-Vallès, Llobregat-Anoia y Lleida-La Pobla de Segur."],
      ["Se actualiza una vez al año.", "No es un dato mensual en curso ni al día: la Generalitat actualiza este conjunto con periodicidad anual. Si en una edición futura se revisan meses ya publicados, lo apuntamos."],
      ["Solo son sumas.", "El fichero no contiene datos personales, únicamente el recuento mensual por estación."],
    ],
    origen: "Generalitat de Catalunya, Departament de Territori, Habitatge i Transició Ecològica (datos de Ferrocarrils de la Generalitat de Catalunya, FGC), bajo Llicència oberta d’ús d’informació – Catalunya. Hemos sumado las estaciones por mes, línea y año completo y calculado las variaciones interanuales.",
    ficha: "https://analisi.transparenciacatalunya.cat/Transport/Demanda-mensual-de-viatgers-d-FGC/4z2p-zzwm",
  },
  "cine-espanol": {
    h1: "Taquilla y espectadores del cine español",
    titulo: "Taquilla y espectadores del cine español",
    descripcion: "Entradas vendidas y recaudación del cine español en salas de España, evolución anual y películas más vistas, con datos de Rentrak/Comscore publicados por el ICAA.",
    lema: "Cuántas entradas vende y cuánto recauda el cine español en las salas de España, película a película y año a año.",
    notas: [
      ["Solo cubre cine español en España.", "Recoge únicamente películas con participación española en la producción exhibidas en territorio español. No incluye cine extranjero ni la taquilla internacional."],
      ["Son datos de Rentrak/Comscore, no oficiales del ICAA.", "El propio Ministerio avisa de que los acumulados semanales y anuales de esta página los elabora Rentrak (Comscore) y no son las cifras oficiales definitivas del ICAA, que publica aparte en su Anuario de cine español."],
      ["El acumulado del año en curso crece cada semana.", "Los totales siguen el criterio de semanas cinematográficas y suman nuevas semanas conforme avanza el año: hasta que acaba no se pueden comparar con un año entero."],
      ["Sin desglose territorial.", "Los informes acumulados del ICAA publican los datos por película y el total nacional, sin reparto por comunidad autónoma ni provincia."],
    ],
    origen: "Ministerio de Cultura (ICAA), Taquilla y espectadores (datos elaborados por Rentrak/Comscore), bajo las condiciones generales del Real Decreto 1495/2011. Hemos extraído las tablas de los PDF acumulados y calculado el precio medio por entrada y el peso de cada película sobre el total.",
    ficha: "https://www.cultura.gob.es/cultura/areas/cine/datos/taquilla-espectadores.html",
  },
  "baleares-poblacion": {
    h1: "Población presente en Baleares, día a día",
    titulo: "Población presente en Baleares por isla y día (IPH)",
    descripcion: "Estimación diaria de la población presente en Illes Balears, Mallorca, Menorca, Eivissa y Formentera según el Indicador de Presión Humana (IPH) del IBESTAT.",
    lema: "Cuántas personas hay cada día en Baleares y en cada isla, los picos de cada año y la evolución desde 1997.",
    notas: [
      ["Qué mide el IPH.", "El Indicador de Presión Humana del IBESTAT estima cuánta gente hay realmente presente en las islas cada día sumando la estimación diaria de la población residente y la de la población estacional."],
      ["No es el padrón.", "El padrón cuenta las personas empadronadas a 1 de enero en cada municipio. El IPH es una estimación diaria que incluye también a quienes pasan por las islas sin residir en ellas (población estacional)."],
      ["El año en curso es un avance.", "Según la metodología del IBESTAT, el cálculo definitivo de la población estacional diaria incorpora dos correcciones con información anual (sobre el flujo neto de pasajeros y sobre la población estacional a 31 de diciembre). Por eso las cifras del año en curso son un avance y pueden cambiar al cerrarse el año."],
      ["Eivissa y Formentera, por separado desde 2016.", "El cuadro del IBESTAT publica Illes Balears, Mallorca, Menorca y el agregado Eivissa y Formentera desde 1997; los datos separados de Eivissa y de Formentera empiezan el 1 de enero de 2016 y antes figuran sin dato."],
    ],
    origen: "elaboración propia a partir de datos del Institut d’Estadística de les Illes Balears (IBESTAT), Indicador de Presión Humana (cuadro 000011A_000002). Hemos calculado las medias mensuales y anuales, los máximos y mínimos de cada año y las variaciones interanuales.",
    ficha: "https://ibestat.es/estadistica/demografia/poblacion/indicador-de-presion-humana-iph/",
  },
  "valencia-viviendas-turisticas": {
    h1: "Viviendas de uso turístico en la Comunitat Valenciana",
    titulo: "Viviendas turísticas · Comunitat Valenciana",
    descripcion: "Recuento de viviendas de uso turístico y plazas inscritas en el Registro de Turismo de la Comunitat Valenciana, por provincia y municipio.",
    lema: "Cuántas viviendas de uso turístico figuran inscritas en el Registro de Turismo de la Comunitat Valenciana y cuántas plazas suman en cada provincia y municipio.",
    notas: [
      ["Qué incluye el registro.", "Según la ficha oficial, son viviendas de uso turístico los inmuebles completos, cualquiera que sea su tipología, cedidos mediante precio con fines turísticos por un tiempo igual o inferior a 10 días continuados a un mismo arrendatario, que cuentan con informe municipal de compatibilidad urbanística favorable (o equivalente) y los títulos habilitantes municipales exigibles (art. 65.1 de la Ley 15/2018 y art. 47.1 del Decreto 10/2021 del Consell)."],
      ["Qué queda fuera.", "Las viviendas de uso turístico se ceden al completo: la ficha señala que no se permite la cesión por habitaciones. El fichero solo recoge viviendas inscritas en el Registro de Turismo de la Comunitat Valenciana; no incluye alojamientos no inscritos ni otras modalidades turísticas."],
      ["Solo recuentos por municipio.", "El fichero original lista cada vivienda inscrita. Al descargarlo, la caja negra lo reduce en memoria a recuentos de viviendas y plazas por municipio y no guarda direcciones, nombres, signaturas ni referencias catastrales."],
      ["Sin evolución histórica previa.", "El registro refleja las viviendas inscritas en la fecha de corte. Aunque el fichero trae la fecha de alta de cada vivienda inscrita, no la mostramos como serie histórica: es una lista de viviendas inscritas y no trae ninguna columna con las bajas. Las viviendas sin dato de plazas no entran en el cálculo de plazas por vivienda."],
    ],
    origen: "Generalitat Valenciana (Conselleria de Innovación, Industria, Comercio y Turismo), Registro de Turismo de la Comunitat Valenciana, bajo licencia Creative Commons Attribution (CC BY). Hemos agregado los registros en memoria por provincia y municipio y calculado su peso sobre el total y las plazas medias por vivienda.",
    ficha: "https://dadesobertes.gva.es/dataset/tur-gestur-vt",
  },
  "andalucia-viviendas-turisticas": {
    h1: "Viviendas de uso turístico en Andalucía",
    titulo: "Viviendas turísticas · Andalucía",
    descripcion: "Recuento de viviendas de uso turístico y plazas inscritas en el Registro de Turismo de Andalucía (OpenRTA), por provincia y municipio.",
    lema: "Cuántas viviendas de uso turístico figuran inscritas en el Registro de Turismo de Andalucía (OpenRTA) y cuántas plazas suman en cada provincia y municipio.",
    notas: [
      ["Qué incluye esta página.", "Solo los registros clasificados en OpenRTA como «Vivienda de uso turístico», tanto los que figuran como «Completa» como los que figuran «Por habitaciones». Según indica la Junta de Andalucía, los datos del Registro de Turismo de Andalucía son los aportados por las empresas turísticas (personas físicas o jurídicas que prestan algún servicio turístico)."],
      ["Qué queda fuera.", "El fichero completo de OpenRTA reúne otros servicios y alojamientos turísticos (viviendas turísticas de alojamiento rural, establecimientos hoteleros, apartamentos turísticos, casas rurales, campamentos, agencias de viajes o guías), que aquí no se mezclan. Tampoco recoge alojamientos no inscritos."],
      ["Solo recuentos por municipio.", "El fichero original lista cada inscripción con datos de localización y titularidad. Al descargarlo, la caja negra lo filtra y reduce en memoria a recuentos de viviendas y plazas por municipio y no guarda direcciones, nombres, códigos de registro, referencias catastrales ni coordenadas."],
      ["Sin evolución histórica previa.", "El registro refleja las viviendas inscritas en la fecha de corte. Aunque el fichero trae fechas de inscripción y de inicio de actividad, no las mostramos como serie histórica: no trae ninguna columna con las bajas. Las viviendas sin dato de plazas no entran en el cálculo de plazas por vivienda."],
    ],
    origen: "Junta de Andalucía (Consejería de Turismo, Justicia, Desregulación y Administración Local), Registro de Turismo de Andalucía (OpenRTA), bajo licencia Creative Commons Reconocimiento 4.0 Internacional (CC BY 4.0). Hemos filtrado las viviendas de uso turístico en memoria, agregado los registros por provincia y municipio y calculado su peso sobre el total y las plazas medias por vivienda. Los nombres de los municipios van como los escribe el registro.",
    ficha: "https://www.juntadeandalucia.es/datosabiertos/portal/dataset/openrta",
  },
  "traspasos-comunidades": {
    h1: "Traspasos de competencias a las comunidades",
    titulo: "Traspasos de competencias a las comunidades",
    descripcion: "Recuento anual de traspasos aprobados del Estado a las comunidades autónomas y a Ceuta y Melilla desde 1978, con datos del Ministerio de Política Territorial.",
    lema: "Cuántos traspasos de funciones y servicios se han aprobado cada año para cada comunidad autónoma y para Ceuta y Melilla desde 1978.",
    notas: [
      ["Solo recuentos por comunidad y año.", "Esta página recoge únicamente la tabla oficial de traspasos aprobados por comunidad autónoma, ciudad autónoma y año. No incluye el detalle de cada acuerdo (materia, real decreto, personal o coste efectivo)."],
      ["Dos totales en el documento oficial.", "El PDF del Ministerio suma por separado los traspasos de las 17 comunidades autónomas («TOTAL CC.AA.») y los de Ceuta y Melilla («TOTAL CIUDADES», cuyo Estatuto de Autonomía se publica en 1995, según indica la nota del documento). La fila «TOTAL» suma ambos."],
      ["Incluye la fase preautonómica desde 1978.", "La página oficial del Ministerio señala que la serie abarca la actividad en materia de traspasos desde 1978, incluida la fase preautonómica de transferencias, hasta la fecha de última actualización indicada en el PDF. El último año sigue abierto hasta su cierre."],
      ["Cifras negativas en la tabla.", "El documento oficial puede incluir valores negativos que restan en la suma de su comunidad y del año correspondiente, sin nota explicativa en el PDF."],
    ],
    origen: "Ministerio de Política Territorial y Memoria Democrática, Estadísticas de traspasos (PDF «Traspasos aprobados para las Comunidades Autónomas y las Ciudades de Ceuta y Melilla»), bajo las condiciones generales del Real Decreto 1495/2011 (datos.gob.es). Hemos pasado la tabla del PDF a datos, comprobado que cuadran todas sus sumas y calculado los porcentajes y los acumulados.",
    ficha: "https://mptmd.gob.es/portal/politica-territorial/autonomica/traspasos/est_traspasos",
  },
  "aguas-de-bano": {
    h1: "Calidad de las aguas de baño",
    titulo: "Calidad de las aguas de baño: playas, ríos y lagos",
    descripcion: "Calificación sanitaria oficial de cada punto de muestreo en playas, ríos y lagos de España, evolución histórica y buscador por municipio.",
    lema: "La calificación sanitaria de cada punto de muestreo en playas, ríos, embalses y lagos de España, con el censo oficial y su evolución.",
    notas: [
      ["Punto de muestreo no es lo mismo que zona de baño.", "Una zona de baño extensa (por ejemplo, una playa larga) puede tener varios puntos de muestreo. La calificación sanitaria anual se asigna a cada punto de muestreo."],
      ["Se calcula con cuatro temporadas.", "Siguiendo el Real Decreto 1341/2007 y la Directiva 2006/7/CE, la calificación de cada año combina los controles microbiológicos (Escherichia coli y enterococos intestinales) de esa temporada y las tres anteriores."],
      ["Conservamos todas las categorías oficiales, incluida «Sin Calificar».", "Un punto queda sin calificar cuando no reúne el número mínimo de muestras exigido, no se muestrea por causas como sequía o tiene prohibido el baño durante toda la temporada."],
      ["Se guarda un extracto, no el PDF original.", "El informe oficial en PDF se lee en memoria sin extraer sus propiedades ni nombres personales y solo se guardan las tablas sanitarias verificadas frente a los totales oficiales del propio informe."],
    ],
    origen: "Ministerio de Sanidad, Informe Nacional de Calidad de Aguas de Baño. Hemos extraído en memoria las tablas oficiales, comprobado que todos los totales coinciden con el informe y calculado los porcentajes.",
    ficha: "https://www.sanidad.gob.es/areas/sanidadAmbiental/calidadAguas/aguasBanno/publicaciones/home.htm",
    condiciones: "https://www.sanidad.gob.es/avisoLegal/home.htm",
    extracto: true,
  },
};

export const PAGINAS_CAJA = Object.keys(TEXTOS);
