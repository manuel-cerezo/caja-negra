#!/usr/bin/env bash
# Instala en un servidor Linux la actualización diaria de los carburantes (OD-97), con un
# servicio y un temporizador de usuario de systemd. Sin sudo. Ver «Carburantes» en el README.
#
#   instalar-carburantes.sh instalar      prepara el clon y copia las unidades; no activa nada
#   instalar-carburantes.sh activar       enciende el temporizador (8:17 y 13:17, Europe/Madrid)
#   instalar-carburantes.sh desactivar    lo apaga; si hay una actualización en marcha, la deja acabar
#   instalar-carburantes.sh desinstalar   lo apaga y quita las unidades; el clon se queda
set -euo pipefail

# Todo va en funciones: bash las lee enteras antes de empezar, así que poner el clon al día no
# cambia este script a medias si se lanza desde el propio clon.
aqui=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
base=$HOME/.local/share/opendata-carburantes
clon=$base/opendata
unidades=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user
origen=https://github.com/manuel-cerezo/caja-negra.git
nombre=opendata-carburantes
script=scripts/servidor/actualizar-carburantes.mjs

instalar() {
  mkdir -p "$base" "$unidades"
  if [ ! -d "$clon/.git" ]; then
    # Se clona aparte y se mueve al final: un clon cortado a medias no se da por bueno.
    rm -rf "$clon.parcial"
    git clone --quiet "$origen" "$clon.parcial"
    mv "$clon.parcial" "$clon"
    echo "Clonado en $clon."
  fi
  git -C "$clon" config opendata.carburantes clon
  # Con el mismo cerrojo que la actualización, para no moverle el clon mientras trabaja.
  flock -n "$clon/.git/carburantes.lock" sh -c '
    git -C "$1" fetch --quiet origin main && git -C "$1" checkout --quiet --force -B main origin/main
  ' sh "$clon" || { echo "No se ha podido poner el clon al día: ¿hay una actualización en marcha?" >&2; exit 1; }

  install -m 644 "$aqui/$nombre.service" "$aqui/$nombre.timer" "$unidades/"
  systemctl --user daemon-reload
  echo "Unidades copiadas en $unidades. El temporizador no se ha activado."
  [ -f "$clon/$script" ] || echo "Aviso: main aún no tiene $script. No se puede activar hasta que lo tenga."
}

activar() {
  [ -f "$unidades/$nombre.timer" ] || { echo "Falta instalarlo: $0 instalar" >&2; exit 1; }
  [ -f "$clon/$script" ] || { echo "El clon no tiene $script: ¿está ya en main? Repite «$0 instalar»." >&2; exit 1; }
  systemd-analyze --user verify "$unidades/$nombre.service" "$unidades/$nombre.timer"
  systemctl --user enable --now "$nombre.timer"
  systemctl --user list-timers "$nombre.timer" --no-pager
}

desactivar() {
  systemctl --user disable --now "$nombre.timer"
  echo "Temporizador apagado."
}

desinstalar() {
  if [ -f "$unidades/$nombre.timer" ]; then desactivar; fi
  rm -f "$unidades/$nombre.service" "$unidades/$nombre.timer"
  systemctl --user daemon-reload
  echo "Unidades quitadas. El clon sigue en $clon."
}

case "${1:-}" in
  instalar | activar | desactivar | desinstalar) "$1"; exit ;;
  *) sed -n '5,8s/^#  *//p' "${BASH_SOURCE[0]}" >&2; exit 2 ;;
esac
