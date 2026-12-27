#!/bin/bash
# fz3.sh : run my unit trial from a file that stands in the tree only while it runs
export PATH=/opt/node24/bin:$PATH; cd /home/user/app-walk; D=app/src/main/assets/src/utils; F=$D/refuter2-fz3.test.js; trap 'rm -f "$F"' EXIT
cp /tmp/claude-0/s/011848073382/scratchpad/refute2/refuter2-fz3.test.js $F; timeout ${T:-100} npx vitest run $F 2>&1 | grep -v '^$' | grep -v 'stdout |' | cut -c1-${W:-1300} | tail -${L:-60}
