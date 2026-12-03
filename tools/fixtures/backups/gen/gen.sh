#!/bin/bash
# gen.sh <commit> <outname> [mode]
D=$(bash D:/VOTReader-build-lwdata/bk11/mk.sh "$1")
cp D:/Swarm/lanes/lw-data/out/bk11/gen/gen-idb.test.jsx "$D/app/src/main/assets/src/utils/zz-bk11-gen.test.jsx"
cd "$D" && BK11_MODE=${3:-screen} BK11_OUT=D:/Swarm/lanes/lw-data/out/bk11/files/$2 timeout 300 npx vitest run app/src/main/assets/src/utils/zz-bk11-gen.test.jsx > D:/Swarm/lanes/lw-data/out/bk11/files/$2.vitest.txt 2>&1
echo "$1 $2 rc=$? $(grep -a -E 'Tests ' D:/Swarm/lanes/lw-data/out/bk11/files/$2.vitest.txt | tr -s ' ')"
grep MISS D:/Swarm/lanes/lw-data/out/bk11/files/$2.log 2>/dev/null | tr '\n' ';' | cut -c1-600; echo
