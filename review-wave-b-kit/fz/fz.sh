#!/bin/bash
# fz.sh <N> <seed> [env...] : the random trial on /home/user/app-fix as it stands
export PATH=/opt/node24/bin:$PATH FZ_N=$1 FZ_SEED=$2; shift 2; cd /home/user/app-fix; D=app/src/main/assets/src/utils; F=$D/zz-fz.test.js; trap 'rm -f "$F"' EXIT
cp /tmp/claude-0/s/011848073382/scratchpad/fz/fz.test.js $F; rm -f /tmp/claude-0/s/011848073382/scratchpad/fz/fz.out; env "$@" timeout 170 node node_modules/vitest/vitest.mjs run --testTimeout 170000 $F 2>&1 | grep "Tests\|FAIL\|Error" | head -5; cut -c1-${W:-900} /tmp/claude-0/s/011848073382/scratchpad/fz/fz.out | tail -${L:-30}
