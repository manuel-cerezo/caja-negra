#!/bin/sh
# Instala o actualiza la copia de la caja negra (OD-96) fuera del repositorio, con su temporizador
# de usuario. No toca lo ya grabado.
set -eu
umask 077
origen=$(cd "$(dirname "$0")" && pwd)
destino="$HOME/.local/share/caja-negra"
unidades="$HOME/.config/systemd/user"
node=$(command -v node)
mkdir -p "$destino/datos" "$unidades/caja-negra.service.d"
# Se prepara aparte y se cambia de golpe. El que había queda en programa.anterior, por si hay que volver.
rm -rf "$destino/programa.nuevo"
mkdir "$destino/programa.nuevo"
cp "$origen"/nucleo.mjs "$origen"/r2.mjs "$origen"/estado.mjs "$origen"/caja-negra.mjs "$origen"/fuentes.mjs "$origen"/comercio-fuentes.mjs "$origen"/emal.mjs "$origen"/vut.mjs "$origen"/gva-vut.mjs "$origen"/andalucia-vut.mjs "$origen"/seg-social.mjs "$origen"/cis.mjs "$origen"/cuentas-publicas.mjs "$origen"/miteco-aire.mjs "$origen"/igualdad.mjs "$origen"/mapa-cosechas.mjs "$origen"/aguas-bano.mjs "$origen"/emisiones-gei.mjs "$origen"/package.json "$origen"/package-lock.json "$destino/programa.nuevo/"
cp -r "$origen/opendata" "$destino/programa.nuevo/"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund --prefix "$destino/programa.nuevo"
cat > "$destino/caja-negra.nuevo" <<FIN
#!/bin/sh
# Generado por instalar.sh. Uso: caja-negra grabar | estado | comprobar
export CAJA_NEGRA_DATOS="\${CAJA_NEGRA_DATOS:-$destino/datos}"
export CAJA_NEGRA_CLAVE="\${CAJA_NEGRA_CLAVE:-$HOME/.config/caja-negra/r2.env}"
if [ "\${1:-}" = grabar ]; then
  # Nunca dos a la vez.
  mkdir -p "\$CAJA_NEGRA_DATOS"
  exec flock -n "\$CAJA_NEGRA_DATOS/.cerrojo" "$node" "$destino/programa/caja-negra.mjs" "\$@"
fi
exec "$node" "$destino/programa/caja-negra.mjs" "\$@"
FIN
chmod 700 "$destino/caja-negra.nuevo"
# Que arranca y lee lo que hay, antes de ponerlo.
CAJA_NEGRA_DATOS="$destino/datos" CAJA_NEGRA_CLAVE= "$node" "$destino/programa.nuevo/caja-negra.mjs" estado > /dev/null
rm -rf "$destino/programa.anterior"
[ ! -d "$destino/programa" ] || mv "$destino/programa" "$destino/programa.anterior"
mv "$destino/programa.nuevo" "$destino/programa"
mv "$destino/caja-negra.nuevo" "$destino/caja-negra"
cp "$origen"/systemd/caja-negra.service "$origen"/systemd/caja-negra.timer "$unidades/"
# Avisos por Telegram: si falla, como los demás servicios de este servidor, y si el disco se acerca al tope.
printf '[Unit]\nOnFailure=aviso-fallo@%%N.service\n\n[Service]\nEnvironment=CAJA_NEGRA_AVISO=%%h/.local/bin/aviso-telegram\n' > "$unidades/caja-negra.service.d/aviso.conf"
systemctl --user daemon-reload
systemctl --user enable --now caja-negra.timer
systemctl --user list-timers caja-negra.timer --no-pager
