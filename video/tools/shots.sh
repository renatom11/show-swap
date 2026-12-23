#!/bin/sh
# Exact frames for review, tiled 2x2. Usage: tools/shots.sh OUTDIR t1 t2 ...
O=$1; shift; rm -rf "$O"; mkdir -p "$O"; i=0
for t in "$@"; do i=$((i+1)); n=$(printf %03d $i)
  ffmpeg -v error -y -ss "$t" -i out/showswap-explainer.mp4 -frames:v 1 -vf "scale=960:-1,drawtext=text='$t s':x=12:y=12:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.6" "$O/f_$n.png"
done
ffmpeg -v error -y -pattern_type glob -i "$O/f_*.png" -vf tile=2x2 "$O/sheet_%02d.png"; ls "$O" | grep sheet
