#!/bin/bash
# wait.sh <name> <secs>: wait for a background set, then show it
cd /tmp/claude-0/s/011848073382/scratchpad/refute2; for i in $(seq 1 $2); do [ -f logs/$1.end ] && break; sleep 1; done; for f in $(ls logs/$1.[0-9]*.log | sort -t. -k2 -n); do cat $f; done; [ -f logs/$1.end ] && echo "(all done)" || echo "(still running)"
