#!/bin/sh
# sheet.sh out.png a.png b.png ... : pictures side by side, each under its name
cd /tmp/claude-0/s/119878012434/scratchpad/shots; o=$1; shift
montage -label '%f' "$@" -tile ${TILE:-4}x -geometry '+6+6' -background '#444' -fill white -pointsize 13 $o && echo /tmp/claude-0/s/119878012434/scratchpad/shots/$o
