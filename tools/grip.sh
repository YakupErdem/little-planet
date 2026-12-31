#!/bin/zsh
# Eight close views of both hands on the rifle:  tools/grip.sh <out> [left grip] [right grip]
node tools/shot.mjs rifle $1 "az=-62,el=8,dist=0.42,tx=0.06,ty=1.39,tz=-0.11,fov=30" "az=60,el=12,dist=0.42,tx=0.1,ty=1.39,tz=-0.11,fov=30" "az=-90,el=-55,dist=0.42,tx=0.08,ty=1.38,tz=-0.11,fov=30" "az=60,el=8,dist=0.42,tx=0.1,ty=1.37,tz=0.16,fov=30" "az=-60,el=20,dist=0.42,tx=0.1,ty=1.37,tz=0.16,fov=30" "az=165,el=42,dist=0.5,tx=0.08,ty=1.38,tz=0.12,fov=34" --sheet --size 800x600 --settle 4 --hash "hold=0.1,0.1,-0.3,${4:-0,0,0};L=${2:-fore};R=${3:-hold}" 2>&1 | grep -v 404
