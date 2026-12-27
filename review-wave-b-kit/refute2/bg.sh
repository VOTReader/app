#!/bin/bash
# bg.sh <name> <secs per run> : lines on stdin run two at a time in the background; logs/<name>.<n>.log ; ends with logs/<name>.end
export PATH=/opt/node24/bin:$PATH NODE_PATH=/opt/node22/lib/node_modules; cd /tmp/claude-0/s/011848073382/scratchpad/refute2; mkdir -p logs; N=$1; T=$2; rm -f logs/$N.*; i=0
while IFS= read -r line; do [ -z "$line" ] && continue; i=$((i+1)); echo "$i $line" >> logs/$N.list; done
nohup setsid bash -c "xargs -a logs/$N.list -d '\n' -P 2 -I{} bash -c 'l=\"{}\"; n=\${l%% *}; c=\${l#* }; ( echo \"## \$c\"; eval \"timeout $T env \$c\" ) > logs/$N.\$n.log 2>&1'; touch logs/$N.end" > /dev/null 2>&1 &
