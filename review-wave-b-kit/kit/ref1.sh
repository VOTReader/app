#!/bin/bash
# the refuter's new faults N1..N4 on a version: ref1.sh <V> <log>
export PATH=/opt/node24/bin:$PATH; cd /tmp/claude-0/s/011848073382/scratchpad/refute; V=$1; O=../logs/$2.log; : > $O
t() { echo "=== $*" >> $O; timeout 110 env V=$V "$@" 2>&1 | cut -c1-520 >> $O; echo "rc $?" >> $O; }
t node r26.cjs replace 900 same
t node r26.cjs replace 900 other
t node r16.cjs replace 900 same
t node r19.cjs add 900
t node r23.cjs 900
t node r24.cjs 900
t node r6.cjs replace 900
t node r7.cjs replace 900 1500
echo finished >> $O
