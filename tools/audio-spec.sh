#!/bin/sh
# Spectrogram sheet: tools/audio-spec.sh out.png maxHz file.wav [file.wav ...]   (log amplitude, 90 dB range)
out=$1; top=$2; shift 2; i=0; args=""; fc=""; tags=""
for f in "$@"; do args="$args -i $f"; fc="$fc[$i:a]showspectrumpic=s=1200x300:legend=0:mode=combined:scale=log:color=intensity:drange=90:stop=$top:gain=3[s$i];"; tags="$tags[s$i]"; i=$((i+1)); done
if [ $i -gt 1 ]; then fc="$fc${tags}vstack=inputs=$i"; else fc="${fc}[s0]null"; fi
ffmpeg -loglevel error -y $args -filter_complex "$fc" -frames:v 1 "$out"
