# La caja negra (OD-96)

Guarda cada noche, durante un mes, lo que responden unas fuentes de datos públicos, para poder ver
después qué cifras ya publicadas han cambiado. Este es el paso 1: solo graba. No compara nada ni tiene
página, y la web no lo usa.

- **Cuándo:** del 27/12/2026 al 23/01/2027, 28 noches (`CONFIG` en `nucleo.mjs`). Después no pide nada más.
- **Fuentes:** todas en `fuentes.mjs`, con su organismo, dirección, condiciones y la página nuestra que la usa.
- **Reglas:** cada fuente se pide una vez al día, salga bien o mal, de una en una y con pausa. Sin reintentos y
  sin claves. Si antes hay que leer una página o enviar un formulario, eso también una vez, y su tope lo cuenta todo. Solo fuentes cuyo `robots.txt` lo admite y cuyas condiciones permiten reutilizar.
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

## Lo de 2027 que no se graba

Estas fuentes llevan un periodo fijo en la dirección, para que un cambio sea siempre una revisión. Lo que publiquen
de otro periodo no se graba: que salgan «iguales» no quiere decir que el organismo no haya publicado nada.

| Fuente | Qué periodo se graba |
| --- | --- |
| `sepe-paro-2025`, `sepe-paro-2026`, `sepe-contratos-2026` | El fichero de ese año. Lo de enero de 2027 irá en otro |
| `effis-semanas`, `gran-canaria-presas`, `euskadi-aire` | 2026 |
| `cat-aire` | Diciembre de 2026 |
| `interior-delitos` | El balance del tercer trimestre de 2026 |
| `sanidad-espera`, `sanidad-espera-comunidades` | Junio de 2026 |
| `dgt-anuario` | El anuario de 2025 |

`miteco-escasez` es lo contrario: baja siempre el último informe. Un cambio ahí puede ser un informe nuevo y no una
revisión; se distingue por la dirección apuntada en el registro. `dgt-24h` y `dgt-24h-provincias` empiezan de cero con el año.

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
