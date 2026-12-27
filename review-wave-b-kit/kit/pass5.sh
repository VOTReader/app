#!/bin/bash
# the last joined pass on the finished code c4e402d (V=fix): one after the other
export PATH=/opt/node24/bin:$PATH; cd /tmp/claude-0/s/011848073382/scratchpad/kit; O=../logs/pass5.log; : > $O
t() { echo "=== $*" >> $O; timeout 110 env "$@" >> $O 2>&1; echo "rc $?" >> $O; }
t V=fix SLOW=40 node b3.cjs replace undo 900 undo
t V=fix SLOW=40 node b3.cjs add undo 900 undo
t V=fix node b5.cjs replace
t V=fix node b5.cjs add
t V=fix SLOW=150 WRITE=1 node b9.cjs replace restore 900
t V=fix E=webkit SLOW=150 WRITE=1 node b9.cjs add restore 900
t V=fix HOLD=vot-journal node b16.cjs replace 900 all
t V=fix E=webkit HOLD=vot-journal node b16.cjs add 900 all
t V=fix HOLD=vot-journal node b16.cjs replace 900 none
t V=fix node b17.cjs replace done
t V=fix E=webkit node b17.cjs add typing
t V=fix node b17.cjs add before
t V=fix node b18.cjs fix replace 300 Undo
t V=fix node b18.cjs fix add 300 Done
t node j2.cjs fix 6 1500
t node j9.cjs fix wipe 1500
t node j9.cjs fix page 1500
t node j4.cjs fix after
t node j4.cjs fix before webkit
t node j5.cjs fix idle
t node j5.cjs fix before
t node j5.cjs fix after webkit
t node j5.cjs fix done
echo finished >> $O
