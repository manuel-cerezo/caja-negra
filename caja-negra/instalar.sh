#!/bin/sh
# Instala o actualiza la copia de la caja negra (OD-96) fuera del repositorio, con su temporizador
# de usuario. No toca lo ya grabado.
set -eu
umask 077
origen=$(cd "$(dirname "$0")" && pwd)
destino="$HOME/.local/share/caja-negra"
unidades="$HOME/.config/systemd/user"
node=$(command -v node)
mkdir -p "$destino/programa" "$destino/datos" "$unidades"
cp "$origen"/nucleo.mjs "$origen"/r2.mjs "$origen"/estado.mjs "$origen"/caja-negra.mjs "$origen"/fuentes.mjs "$origen"/seg-social.mjs "$destino/programa/"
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
mv "$destino/caja-negra.nuevo" "$destino/caja-negra"
cp "$origen"/systemd/caja-negra.service "$origen"/systemd/caja-negra.timer "$unidades/"
systemctl --user daemon-reload
systemctl --user enable --now caja-negra.timer
systemctl --user list-timers caja-negra.timer --no-pager
