// Cómo se pide una tabla en el PX-Web de la Seguridad Social, que ya no da enlaces directos a sus ficheros:
// se elige en su formulario y se guarda en PC-Axis. Copia reducida de scripts/afiliados.mjs (OD-99), porque
// la caja negra se instala fuera del repositorio.

const abrir = (html) =>
  html
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const normal = (texto) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
const atributo = (etiqueta, nombre) => {
  const hallado = new RegExp(`\\s${nombre}="([^"]*)"`).exec(etiqueta);
  return hallado && abrir(hallado[1]);
};

/** Lo que se envía al elegir todos los meses y provincias, «todos los regímenes» y «total sexo», y pulsar «Continuar». */
export function elegirAfiliados(html) {
  const campos = new URLSearchParams();
  const entradas = [...html.matchAll(/<input\b[^>]*>/g)].map(([etiqueta]) => etiqueta);
  for (const e of entradas) if (atributo(e, "type") === "hidden" && atributo(e, "name")) campos.append(atributo(e, "name"), atributo(e, "value") ?? "");
  const listas = [...html.matchAll(/(<select\b[^>]*>)([\s\S]*?)<\/select>/g)]
    .map(([, etiqueta, dentro]) => ({
      nombre: atributo(etiqueta, "name"),
      opciones: [...dentro.matchAll(/(<option\b[^>]*>)([^<]*)/g)].map(([, opcion, texto]) => ({ valor: atributo(opcion, "value"), texto: normal(abrir(texto)) })),
    }))
    .filter(({ nombre }) => nombre?.endsWith("$ValuesListBox"));
  if (listas.length !== 4) throw new Error(`el formulario trae ${listas.length} variables y debería traer 4`);
  for (const [que, es, todas] of [
    ["los meses", (t) => /^\d{6}$/.test(t), true],
    ["las provincias", (t) => t === "total nacional", true],
    ["«todos los regímenes»", (t) => t === "todos los regimenes", false],
    ["«total sexo»", (t) => t === "total sexo", false],
  ]) {
    const lista = listas.find(({ opciones }) => opciones.some(({ texto }) => es(texto)));
    if (!lista) throw new Error(`el formulario no trae ${que}`);
    for (const { valor, texto } of lista.opciones) if (todas || es(texto)) campos.append(lista.nombre, valor);
  }
  const boton = entradas.find((e) => atributo(e, "name")?.endsWith("$ButtonViewTable"));
  if (!boton) throw new Error("el formulario no trae el botón «Continuar»");
  campos.append(atributo(boton, "name"), atributo(boton, "value") ?? "");
  return campos.toString();
}
