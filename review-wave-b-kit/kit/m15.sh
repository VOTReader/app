#!/bin/bash
# after mend 15: the held tab, the wiped library, the Undo. usage: m15.sh <V> <logname>
export PATH=/opt/node24/bin:$PATH V=$1; cd /tmp/claude-0/s/011848073382/scratchpad/kit; LOG=../logs/$2.log; : > $LOG
r() { echo "== $*" >> $LOG; timeout 110 "$@" >> $LOG 2>&1; echo "   rc $?" >> $LOG; }
r node b16.cjs replace 900 all; r node b16.cjs add 900 all; r env E=webkit node b16.cjs replace 900 all
r node j4.cjs $V after; r node j4.cjs $V before; r node j5.cjs $V idle; r node j5.cjs $V done; r node j9.cjs $V replace; r node j9.cjs $V wipe
r env WRITE=1 node b9.cjs replace restore 900; r env WRITE=1 node b9.cjs replace undo 300
cd ../refute; r node r6.cjs replace 900
echo FINISHED >> $LOG
