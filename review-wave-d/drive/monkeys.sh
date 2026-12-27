#!/bin/bash
# random readers one after another, gently, in the background
export PATH=/opt/node24/bin:$PATH; SP=/tmp/claude-0/s/119878012434/scratchpad; cd $SP/drive; L=$SP/logs/monkey; : > $L/all.txt
i=20
for r in 1 2 3 4; do
  for a in "webkit fix S 55 390 dark" "chromium fix S 55 360 light" "webkit fix S 55 360 light 1.8" "chromium fix S 55 780 dark" "chromium fix S 55 1280 light"; do
    i=$((i+1)); b=${a/S/$i}; nice -n 8 timeout 110 node monkey.mjs $b > $L/m-$i.log 2>&1; echo "$b exit $? $(tail -n 1 $L/m-$i.log)" >> $L/all.txt
  done
done
echo "monkeys done" >> $L/all.txt
