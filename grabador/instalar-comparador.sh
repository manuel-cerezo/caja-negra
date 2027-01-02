#!/bin/sh
# Instala o actualiza el comparador fuera del repositorio, con su temporizador de usuario. No toca el
# programa que graba ni lo grabado: va en su propia carpeta.
set -eu
umask 077
origen=$(cd "$(dirname "$0")" && pwd)
destino="$HOME/.local/share/caja-negra-comparador"
unidades="$HOME/.config/systemd/user"
mkdir -p "$destino/cambios" "$unidades/caja-negra-comparar.service.d"
rm -rf "$destino/programa.nuevo"
mkdir "$destino/programa.nuevo"
cp "$origen"/comparar.mjs "$origen"/lectores.mjs "$origen"/comercio-fuentes.mjs "$origen"/comercio.mjs "$origen"/dbf.mjs "$origen"/emal.mjs "$origen"/vut.mjs "$origen"/gva-vut.mjs "$origen"/andalucia-vut.mjs "$origen"/cis.mjs "$origen"/cuentas-publicas.mjs "$origen"/miteco-aire.mjs "$origen"/igualdad.mjs "$origen"/mapa-cosechas.mjs "$origen"/aguas-bano.mjs "$origen"/emisiones-gei.mjs "$origen"/icaa.mjs "$origen"/traspasos.mjs "$origen"/xls.mjs "$origen"/nucleo.mjs "$origen"/package.json "$origen"/package-lock.json "$destino/programa.nuevo/"
cp -r "$origen/opendata" "$destino/programa.nuevo/"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund --prefix "$destino/programa.nuevo"
rm -rf "$destino/programa"
mv "$destino/programa.nuevo" "$destino/programa"
cp "$origen"/systemd/caja-negra-comparar.service "$origen"/systemd/caja-negra-comparar.timer "$unidades/"
# El aviso por Telegram de los demás servicios de este servidor.
printf '[Unit]\nOnFailure=aviso-fallo@%%N.service\n' > "$unidades/caja-negra-comparar.service.d/aviso.conf"
systemctl --user daemon-reload
systemctl --user enable --now caja-negra-comparar.timer
systemctl --user list-timers caja-negra-comparar.timer --no-pager
