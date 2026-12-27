#!/bin/bash
# waits up to ~110 s for new queue lines; prints rc-lines and differences since the last look
S=/tmp/claude-0/s/624242455109/scratchpad; M=$S/tmp/rv.mark; [ -f $M ] || echo 30 > $M; last=$(cat $M)
for i in $(seq 1 11); do n=$(grep -c "rc=" $S/review/logs/queue.log); [ "$n" -gt "$last" ] && break; sleep 10; done
grep "rc=" $S/review/logs/queue.log | tail -n +$((last+1)) | cut -c1-120
for q in $(grep "rc=" $S/review/logs/queue.log | tail -n +$((last+1)) | sed 's/^\[\([0-9]*\)\].*/\1/'); do grep -hE "DIFFERENT|THROWN" $S/review/logs/q$q.out | cut -c1-200 | sort | uniq -c | sort -rn | head -6; done
echo $n > $M; tail -n 1 $S/review/logs/queue.log | cut -c1-120; date +%T
