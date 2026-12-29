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
}

export const TEXTOS: Record<string, TextoPagina> = {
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
      ["Por qué solo Cataluña.", "De momento es la única comunidad cuyo alquiler guardamos."],
    ],
    origen: "Generalitat de Catalunya, alquiler medio por municipio, a partir de las fianzas depositadas. Hemos calculado cuánto cambia en un año.",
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
};

export const PAGINAS_CAJA = Object.keys(TEXTOS);
