#!/usr/bin/env bash
# Instala en un servidor Linux la actualización de los datos programados (OD-98), con servicios y
# un temporizador de usuario de systemd. Sin sudo. Ver «Actualización de los datos» en el README.
#
#   instalar-datos.sh instalar      prepara el clon y copia las unidades; no activa nada
#   instalar-datos.sh activar       enciende el temporizador
#   instalar-datos.sh estado        cómo va cada dato
#   instalar-datos.sh desactivar    lo apaga; si hay una tanda en marcha, la deja acabar
#   instalar-datos.sh desinstalar   lo apaga y quita las unidades; el clon se queda
set -euo pipefail

# Todo va en funciones: bash las lee enteras antes de empezar, así que poner el clon al día no
# cambia este script a medias si se lanza desde el propio clon.
aqui=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
base=$HOME/.local/share/opendata-datos
clon=$base/opendata
unidades=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user
origen=https://github.com/manuel-cerezo/caja-negra.git
nombre=opendata-datos
ficheros=("$nombre.service" "$nombre.timer" "opendata-dato@.service")
script=scripts/servidor/actualizar-datos.mjs

instalar() {
  mkdir -p "$base" "$unidades"
  if [ ! -d "$clon/.git" ]; then
    # Se clona aparte y se mueve al final: un clon cortado a medias no se da por bueno.
    rm -rf "$clon.parcial"
    git clone --quiet "$origen" "$clon.parcial"
    mv "$clon.parcial" "$clon"
    echo "Clonado en $clon."
  fi
  git -C "$clon" config opendata.datos clon
  # Con el mismo cerrojo que las tandas, para no moverles el clon mientras trabajan.
  flock -n "$clon/.git/datos.lock" sh -c '
    git -C "$1" fetch --quiet origin main && git -C "$1" checkout --quiet --force -B main origin/main
  ' sh "$clon" || { echo "No se ha podido poner el clon al día: ¿hay una tanda en marcha?" >&2; exit 1; }

  for fichero in "${ficheros[@]}"; do install -m 644 "$aqui/$fichero" "$unidades/"; done
  systemctl --user daemon-reload
  echo "Unidades copiadas en $unidades. El temporizador no se ha activado."
  [ -f "$clon/$script" ] || echo "Aviso: main aún no tiene $script. No se puede activar hasta que lo tenga."
}

activar() {
  [ -f "$unidades/$nombre.timer" ] || { echo "Falta instalarlo: $0 instalar" >&2; exit 1; }
  [ -f "$clon/$script" ] || { echo "El clon no tiene $script: ¿está ya en main? Repite «$0 instalar»." >&2; exit 1; }
  systemd-analyze --user verify "$unidades/$nombre.service" "$unidades/$nombre.timer" "$unidades/opendata-dato@.service"
  systemctl --user enable --now "$nombre.timer"
  systemctl --user list-timers "$nombre.timer" --no-pager
}

estado() {
  node "$clon/$script" --estado
}

desactivar() {
  systemctl --user disable --now "$nombre.timer"
  echo "Temporizador apagado."
}

desinstalar() {
  if [ -f "$unidades/$nombre.timer" ]; then desactivar; fi
  for fichero in "${ficheros[@]}"; do rm -f "${unidades:?}/$fichero"; done
  systemctl --user daemon-reload
  echo "Unidades quitadas. El clon sigue en $clon."
}

case "${1:-}" in
  instalar | activar | estado | desactivar | desinstalar) "$1"; exit ;;
  *) sed -n '5,9s/^#  *//p' "${BASH_SOURCE[0]}" >&2; exit 2 ;;
esac
