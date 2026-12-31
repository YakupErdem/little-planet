#!/bin/zsh
# Bakes both rifle hands at once, then shows them:  tools/hands.sh <out> [--fast]
node src/player/arms/bakeHands.ts --side 0 hand-fore $2 | tail -1 & node src/player/arms/bakeHands.ts --side 1 hand-hold $2 | tail -1; wait
tools/grip.sh $1
