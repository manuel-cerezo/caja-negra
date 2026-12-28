/**
 * Las páginas de cada provincia (embalses, carburantes, paro y padrón) están aparcadas (OD-102): su código
 * sigue aquí, pero no hay enlaces a ellas ni se prerenderizan. Para recuperarlas, `true` y quitar sus
 * cuatro líneas de public/_redirects; un test comprueba que las dos cosas dicen lo mismo.
 */
export const PROVINCE_PAGES: boolean = false;
