#!/bin/bash
# gen.sh <commit> <outname> [screen|flow|snapshot|session] : that commit's own Export on a seeded library (gen-idb.jsx.txt)
# OUTDIR (default lw-data-11's out folder) gets the file, its .log and the vitest output.
HERE=$(cd "$(dirname "$0")" && pwd)
OUTDIR=${OUTDIR:-D:/Swarm/lanes/lw-data/out/bk11/files}
mkdir -p "$OUTDIR"
D=$(bash "$HERE/mk.sh" "$1")
cp "$HERE/gen-idb.jsx.txt" "$D/app/src/main/assets/src/utils/zz-bk11-gen.test.jsx"
cd "$D" && BK11_MODE=${3:-screen} BK11_OUT=$OUTDIR/$2 timeout 300 npx vitest run --maxWorkers=2 app/src/main/assets/src/utils/zz-bk11-gen.test.jsx > $OUTDIR/$2.vitest.txt 2>&1
echo "$1 $2 rc=$? $(grep -a -E 'Tests ' $OUTDIR/$2.vitest.txt | tr -s ' ')"
grep MISS $OUTDIR/$2.log 2>/dev/null | tr '\n' ';' | cut -c1-600; echo
