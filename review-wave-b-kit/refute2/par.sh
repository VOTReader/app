#!/bin/bash
# par.sh <secs> then lines on stdin: each "ENV... node x.cjs args" ; two at a time; output in order
export PATH=/opt/node24/bin:$PATH NODE_PATH=/opt/node22/lib/node_modules
cd /tmp/claude-0/s/011848073382/scratchpad/refute2
T=$1; i=0; mkdir -p logs; tag=$(date +%s%N)
while IFS= read -r line; do [ -z "$line" ] && continue; i=$((i+1)); echo "$i $line" >> logs/$tag.list; done
xargs -a logs/$tag.list -d '\n' -P 2 -I{} bash -c 'l="{}"; n=${l%% *}; c=${l#* }; ( echo "## $c"; eval "timeout '$T' env $c" ) > logs/'$tag'.$n.log 2>&1'
for j in $(seq 1 $i); do cat logs/$tag.$j.log; done
