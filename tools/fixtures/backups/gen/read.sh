#!/bin/bash
# read.sh <commit> <mode> <infile> : today's backup through that build's Import
D=$(bash D:/VOTReader-build-lwdata/bk11/mk.sh "$1")
cp D:/Swarm/lanes/lw-data/out/bk11/gen/gen-read.test.jsx "$D/app/src/main/assets/src/utils/zz-bk11-read.test.jsx"
OUTF=D:/Swarm/lanes/lw-data/out/bk11/files/read-$(basename $D)${4:-}.json
cd "$D" && BK11_MODE=$2 BK11_IN=$3 BK11_OUT=$OUTF timeout 300 npx vitest run app/src/main/assets/src/utils/zz-bk11-read.test.jsx > $OUTF.vitest.txt 2>&1
echo "$1 rc=$? $(grep -a -E 'Tests ' $OUTF.vitest.txt | tr -s ' ')"
