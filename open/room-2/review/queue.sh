#!/bin/bash
# runs the lines of queue.txt one after another, one browser at a time; a line "END" ends it; it waits for new lines for 25 minutes
export PATH=/opt/node24/bin:$PATH PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome
cd /tmp/claude-0/s/624242455109/scratchpad/review
n=${1:-0}; idle=0
while true; do
  line=$(sed -n "$((n+1))p" queue.txt)
  if [ -z "$line" ]; then sleep 3; idle=$((idle+3)); [ $idle -gt 1500 ] && { echo "idle too long, at line $n"; exit 0; }; continue; fi
  idle=0; n=$((n+1)); [ "$line" = "END" ] && { echo "END at $n"; exit 0; }
  t0=$(date +%s); echo "[$n] $(date +%H:%M:%S) $line" >> logs/queue.log
  bash -c "$line" > logs/q$n.out 2>&1; rc=$?
  echo "[$n] rc=$rc $(( $(date +%s) - t0 ))s $(grep -c 'SAME' logs/q$n.out) same, $(grep -c 'DIFFERENT' logs/q$n.out) different, $(grep -c 'THROWN' logs/q$n.out) thrown" >> logs/queue.log
done
