#!/bin/bash
# n2.sh <V> <logname>
export PATH=/opt/node24/bin:$PATH V=$1; cd /tmp/claude-0/s/011848073382/scratchpad/refute; O=../logs/$2.log; : > $O
t() { echo "=== $*" >> $O; timeout 110 env "$@" 2>&1 | cut -c1-420 >> $O; }
t A=1 node r19.cjs add 900
t A=1 node r19.cjs replace 900
t EARLY=1 node r19.cjs add 900
t HIDE=1 node r19.cjs add 900
t READ=1 node r19.cjs add 900
t A=1 node r23.cjs 900
t EARLY=1 node r23.cjs 900
t HIDE=1 node r23.cjs 900
t A=1 node r24.cjs 900
t A=1 node r23b.cjs 900
t EARLY=1 node r23b.cjs 900
t BDONE=1 node r23b.cjs 900
echo finished >> $O
