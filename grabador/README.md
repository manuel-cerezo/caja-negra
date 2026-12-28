# El grabador de la caja negra (OD-96)

Guarda cada noche lo que responden unas fuentes de datos públicos, para poder ver
después qué cifras ya publicadas han cambiado. Son dos programas: el que graba, instalado aparte y con su
temporizador, y el que compara (`comparar.mjs`), que solo lee lo grabado. La web que lo cuenta es
[cajanegra.manuelcerezo.com](https://cajanegra.manuelcerezo.com), publicada el 28/12/2026; su código es el resto de este repositorio.

- **Cuándo:** cada noche desde el 27/12/2026, sin fecha de fin (`CONFIG` en `nucleo.mjs`).
- **Fuentes:** todas en `fuentes.mjs`, con su organismo, dirección, condiciones y la página nuestra que la usa.
- **Reglas:** cada fuente se pide una vez al día, salga bien o mal, de una en una y con pausa. Sin reintentos y
  sin claves. Si antes hay que leer una página o enviar un formulario, eso también una vez, y su tope lo cuenta todo. Solo fuentes cuyo `robots.txt` lo admite y cuyas condiciones permiten reutilizar.
- **Fuentes con el mes o el año en la dirección:** cada periodo es una fuente aparte (`cat-aire-2027-01`, `sepe-paro-2027`), en `PERIODOS`. El
  nuevo se empieza a pedir solo, y el anterior sigue un tiempo, mientras se corrige. Así un año nuevo nunca se compara con el viejo. Mientras el
  nuevo esté en plazo y no haya salido se apunta «aún no», que no es un hueco; después, sí.
- **Topes:** 100 MB por noche y 10 GB en total en disco; en R2, 3 GB (`TOPES_R2` en `r2.mjs`). Cortan también a mitad de una descarga.
  Al pasar del 80 % del disco llega un Telegram, y otro cada 5 % más.

## Usarla

Para grabar hace falta Node 22 o posterior y nada más. `./instalar.sh` copia el programa a `~/.local/share/caja-negra`, así que no
depende del repositorio, y activa su temporizador de usuario de systemd. Para actualizarla se vuelve a
lanzar: no toca lo grabado. El programa anterior queda en `programa.anterior`.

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

Algunas respuestas cambian cada noche solo por su fecha de generación. Se guardan igual: el comparador las da como «sin importancia».

## El comparador

`npm install` una vez y después `node comparar.mjs`: compara la última noche. Con `--noche 2026-12-28`, esa; con
`--todas`, las que haya. Lee `~/.local/share/caja-negra/datos` sin tocarlo y escribe `cambios/<noche>.json`. No pide nada
a ninguna web.

Corre solo cada mañana a las 8:40, después de la segunda pasada del que graba: `./instalar-comparador.sh` lo copia a
`~/.local/share/caja-negra-comparador`, con su propio temporizador (`caja-negra-comparar.timer`), y escribe ahí los cambios.
Para actualizarlo se vuelve a lanzar.

Cada fuente tiene su lector en `lectores.mjs`, que la convierte en cifras con nombre y periodo. Se compara cada una con la última
noche en que esa fuente contestó bien, y queda en uno de estos estados: `igual`, `sin importancia` (cambia el fichero pero ninguna
cifra), `con datos nuevos`, `corregida`, `por mirar` (casi nada coincide: puede ser otro formato), `sin leer`, `sin respuesta`,
`sin pedir` o `primera` (no hay con qué compararla, también si pasamos a otra tabla de Eurostat).

| Cambio | Qué es |
| --- | --- |
| `corregida`, `borrada`, `desaparece` | Lo ya publicado ha cambiado. `avisada` dice si la fuente lo daba por provisional; `null`, si no lo dice |
| `completada` | El mes o la hora no había acabado: era normal que se moviera |
| `rellenada`, `nueva`, `actualizada`, `baja` | Datos que llegan, o filas que se van y es normal, como una gasolinera que cierra |
| `fuera` | La fuente solo da los últimos meses y ese ya no entra |

`recuentos` lleva el total de cada tipo. `cambios` los enumera hasta un tope (`TOPES` en `comparar.mjs`). Las listas de espera se comparan
renglón a renglón, no cifra a cifra. Los lectores de PDF de `opendata/` son copias de los de `../scripts/`.

Sus pruebas corren con las de la web, con `npm test` en la raíz. Tiene su propio `package.json` porque se instala aparte,
sin las dependencias de la web. **No se actualiza solo al subir a `main`:** hay que volver a lanzar su instalador, a mano,
para que un cambio malo no deje una noche sin grabar.

## El pasado

`node pasado.mjs` trae lo que cada fuente tiene publicado de años anteriores, **una sola vez**, y lo guarda aparte, en
`~/.local/share/caja-negra-pasado`, con su registro y su huella. No es un historial de cambios: son las series tal como las da hoy
cada organismo. Cada parte se pide una vez, salga bien o mal; `--lista` dice qué pediría, `--estado` qué hay y qué falló, y
`--otra-vez sepe-paro/2009` repite una. Las webs van a la vez y cada una de una en una, con 4 segundos de pausa; si una falla cinco
veces seguidas o pide calma, se para con ella.

De los carburantes se pide solo el día 1 de cada mes: el servicio da un día por petición.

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
| `sanidad-recetas`, `sanidad-hospitales` | 2026. De las recetas, el último mes que haya |
| `sanidad-gasto` | El fichero que ahora llega a 2024 |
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
