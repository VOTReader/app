#!/bin/bash
export PATH=/opt/node24/bin:$PATH
cd /tmp/claude-0/s/624242455109/scratchpad/review
for i in $(seq 16 4 59); do
  m=$(sed -n "$((i+1)),$((i+4))p" jsxmods.txt | paste -sd,)
  echo "## $((i+1))-$((i+4)) $m"
  LOWER=1 timeout 240 nice -n 10 node fn/fuzz.mjs "$m" 11 150 2>&1 | cut -c1-700 | tail -14
  echo "rc=$?"
done
