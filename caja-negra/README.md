# La caja negra (OD-96)

Guarda cada noche, durante un mes, lo que responden unas fuentes de datos públicos, para poder ver
después qué cifras ya publicadas han cambiado. Este es el paso 1: solo graba. No compara nada ni tiene
página, y la web no lo usa.

- **Cuándo:** del 27/12/2026 al 23/01/2027, 28 noches (`CONFIG` en `nucleo.mjs`). Después no pide nada más.
- **Fuentes:** todas en `fuentes.mjs`, con su organismo, dirección, condiciones y la página nuestra que la usa.
- **Reglas:** cada fuente se pide una vez al día, salga bien o mal, de una en una y con pausa. Sin reintentos y
  sin claves. Solo fuentes cuyo `robots.txt` lo admite y cuyas condiciones permiten reutilizar.
- **Topes:** 100 MB por noche y 3 GB en total, en disco y en R2. Cortan también a mitad de una descarga.

## Usarla

Hace falta Node 22 o posterior y nada más. `./instalar.sh` copia el programa a `~/.local/share/caja-negra`, así que no
depende del repositorio, y activa su temporizador de usuario de systemd. Para actualizarla se vuelve a
lanzar: no toca lo grabado.

| Orden | Qué hace |
| --- | --- |
| `caja-negra estado` | Noches grabadas, huecos, fuentes que fallan y cuánto ocupa. Una noche en la que ni arrancó también sale |
| `caja-negra comprobar` | Descomprime todo lo guardado y mira que cada huella coincida |
| `caja-negra grabar` | Pide lo que falte de hoy y sube a R2 lo que falte por subir. Es lo que lanza el temporizador |

El temporizador lo lanza dos veces, a las 4:10 y a las 8:10. La segunda solo hace algo si la primera se cortó o
quedó algo por subir.

## Qué guarda

- `contenido/<fuente>/<día>_<huella>.gz`: la respuesta tal cual, comprimida. Solo si ha cambiado.
- `registro/<día>_<hora>.jsonl`: una línea por intento, con hora, fuente, dirección, estado, tamaño, huella
  SHA-256 y si era igual que la anterior. Los fallos también se apuntan, con su motivo.
- `subidas.jsonl`: qué se ha copiado a R2. Este no se sube.

En R2 no se pisa nunca un fichero: la fecha que le pone R2 dice desde cuándo está. Si una subida falla, se apunta,
la grabación sigue y se reintenta en la pasada siguiente. La clave va en un fichero aparte (`CAJA_NEGRA_CLAVE`),
con `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY`.

Algunas respuestas cambian cada noche solo por su fecha de generación. Se guardan igual: separarlas es del paso 2.

## Qué quedó fuera

| Fuente | Por qué |
| --- | --- |
| Red Eléctrica y Banco de España | Sus condiciones no dejan claro que se pueda guardar una copia |
| AEMET | Necesita clave |
| Anuncios del CIPAJ | Pueden llevar datos de contacto de personas |
| Aceite de oliva (Comisión Europea) | Su servidor no contesta (504), ni siquiera con su `robots.txt` |
| Índice de sequía de Baleares, en la nota de prensa | Su `robots.txt` no deja entrar en esa parte |
| Datos abiertos de Madrid (Ayuntamiento y Comunidad), Barcelona, Aragón, Castilla y León y Canarias | Su `robots.txt` no admite descargar los ficheros |
| Nota diaria de mortalidad (MoMo) | Sin licencia de datos |
| Previsión de lluvia de Open-Meteo | Es una previsión: cambia siempre |
| Informe del agua de Canarias y galerías de Tenerife | Se publican una vez al año o menos |
| Catálogo entero de datos.gob.es | No se puede bajar de una vez: da 20.000 fichas como mucho y hay unas 118.000. Se guarda cuántas tiene cada organismo y la lista de las del Estado, sin las del INE |
