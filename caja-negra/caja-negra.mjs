// La caja negra (OD-96). Uso: node caja-negra.mjs <orden>
//   grabar     baja lo que falte de hoy, y sube a R2 lo que falte por subir
//   estado     noches grabadas, huecos, fuentes que fallan y cuánto ocupa
//   comprobar  descomprime lo guardado y mira que cada huella coincida
// CAJA_NEGRA_DATOS es la carpeta donde se guarda. CAJA_NEGRA_CLAVE, el fichero con la clave de R2.
import { mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { estado } from "./estado.mjs";
import { comprobar, grabar } from "./nucleo.mjs";
import { subir } from "./r2.mjs";

const { CAJA_NEGRA_DATOS: datos, CAJA_NEGRA_CLAVE: ficheroClave, CAJA_NEGRA_FUENTES: otras } = process.env;
if (!datos) throw new Error("Falta CAJA_NEGRA_DATOS, la carpeta donde se guarda.");
// Para probar contra un servidor local: otra lista, y otros ajustes si los exporta.
const { FUENTES: fuentes, CONFIG: config } = await import(otras ? pathToFileURL(otras).href : "./fuentes.mjs");
mkdirSync(datos, { recursive: true, mode: 0o700 });

const orden = process.argv[2];
if (orden === "grabar") {
  let fallo;
  try {
    const hecho = await grabar({ datos, fuentes, config, avisar: console.log });
    console.log(hecho ? `Noche del ${hecho.noche}: ${hecho.nuevas} con cambios, ${hecho.iguales} iguales, ${hecho.fallos} huecos.` : "Nada que grabar: lo de hoy ya se ha pedido, o el mes ha terminado.");
  } catch (error) {
    fallo = error;
  }
  // Se intenta también si la grabación se ha torcido: puede haber cosas de otras noches.
  const copia = ficheroClave ? await subir({ datos, ficheroClave }) : { subidos: 0, error: "no se ha dicho dónde está la clave" };
  console.log(`R2: ${copia.subidos} ficheros subidos.${copia.error ? ` ${copia.error}.` : ""}`);
  if (fallo) throw fallo;
} else if (orden === "estado") {
  console.log(estado({ datos, fuentes, config }).texto);
} else if (orden === "comprobar") {
  const { revisados, mal } = comprobar(datos);
  console.log([`${revisados} ficheros revisados, ${mal.length} mal.`, ...mal].join("\n"));
  if (mal.length) process.exitCode = 1;
} else {
  console.error("Órdenes: grabar, estado, comprobar.");
  process.exitCode = 2;
}
