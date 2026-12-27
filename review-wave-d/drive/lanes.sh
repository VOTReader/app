#!/bin/bash
# lanes.sh <build> <dir/script args…> per line on stdin; two at a time; each at most 150 s
SP=/tmp/claude-0/s/119878012434/scratchpad; export PATH=/opt/node24/bin:$PATH MESA_SHADER_CACHE_DISABLE=true
run() { local d=${1%%/*} s=${1#*/}; shift; local out="$SP/logs/lanes/$TAG-$s$(echo "$*" | tr ' :/^' '____' | cut -c1-60).log"; (cd $SP/drive/$d && timeout 150 node $s.mjs "$@" > "$out" 2>&1; echo "exit $?" >> "$out"); echo "$s $* → $(grep -c '^BAD' "$out") BAD, $(tail -1 "$out"), $(grep -m1 '^==' "$out")"; }
export -f run; export SP
while read -r line; do [ -z "$line" ] && continue; while [ $(jobs -r | wc -l) -ge 2 ]; do sleep 0.5; done; run $line & done; wait
