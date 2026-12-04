#!/bin/bash
# mk.sh <commit> : extract that commit's JS app + test config into $BK/<short> (default bk11), node_modules junctioned
set -e
REPO=${REPO:-D:/VOTReader-studio/.claude/worktrees/lw-data-8}
BK=${BK:-D:/VOTReader-build-lwdata/bk11}
C=$(git -C $REPO rev-parse --short=9 "$1")
D=$BK/$C
if [ ! -d "$D/app" ]; then
  mkdir -p "$D"
  FILES=$(git -C $REPO ls-tree --name-only $C | grep -E '^(package\.json|vitest\.config\.js|vitest\.setup\.js|tsconfig\.json)$')
  git -C $REPO archive $C $FILES app/src/main/assets/src | tar -x -C "$D"
  cmd //c mklink //J "$(cygpath -w $D/node_modules)" "$(cygpath -w $REPO/node_modules)" >/dev/null
fi
echo $D
