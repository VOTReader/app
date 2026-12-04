#!/bin/bash
# states.sh <commit> : the old build's own restore flow leaves each half-done state; JSON per state in out/bk17/states/<sha>
D=$(bash D:/VOTReader-build-lwdata/bk11/mk.sh "$1")
C=$(basename $D)
OUT=D:/Swarm/lanes/lw-data/out/bk17/states/$C; mkdir -p $OUT
cp D:/Swarm/lanes/lw-data/out/bk17/gen/gen-states.test.jsx "$D/app/src/main/assets/src/utils/zz-bk17-states.test.jsx"
cd "$D" && BK17_OUT=$OUT BK17_COMMIT=$C timeout 300 npx vitest run app/src/main/assets/src/utils/zz-bk17-states.test.jsx --maxWorkers=2 > $OUT/vitest.txt 2>&1
echo "$1 rc=$? $(grep -a -E 'Tests ' $OUT/vitest.txt | tr -s ' ')"; ls $OUT
