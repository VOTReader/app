#!/bin/bash
export PATH=/opt/node24/bin:$PATH; cd /tmp/claude-0/s/011848073382/scratchpad/refute; O=../logs/n1.log; : > $O
t() { echo "=== $*" >> $O; timeout 110 env V=fix "$@" 2>&1 | cut -c1-420 >> $O; }
t node r26.cjs replace 900 same
t node r26.cjs replace 900 other
t node r26.cjs add 900 same
t node r16.cjs replace 900 same
t node r16.cjs add 900 other
t node r2.cjs replace 900 same
t node r2.cjs add 900 other
t THEN=keep node r21.cjs replace 900
echo finished >> $O
