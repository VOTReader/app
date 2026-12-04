#!/bin/bash
# read17.sh <commit> <file> <check|replace> <fresh|seeded> : today's backup through that build's own Settings flow (gen-read17.jsx.txt)
HERE=$(cd "$(dirname "$0")" && pwd)
OUTDIR=${OUTDIR:-D:/Swarm/lanes/lw-data/out/bk17/files}
D=$(bash "$HERE/mk.sh" "$1")
cp "$HERE/gen-read17.jsx.txt" "$D/app/src/main/assets/src/utils/zz-bk17-read.test.jsx"
OUTF=$OUTDIR/read-$(basename $D)-$(basename $2 .votbak)-$3-$4.json
cd "$D" && BK11_ACT=$3 BK11_DEVICE=$4 BK11_IN=$2 BK11_OUT=$OUTF timeout 300 npx vitest run --maxWorkers=2 app/src/main/assets/src/utils/zz-bk17-read.test.jsx > $OUTF.vitest.txt 2>&1
echo "$1 $(basename $2) $3 $4 rc=$? $(grep -a -E 'Tests ' $OUTF.vitest.txt | tr -s ' ')"
