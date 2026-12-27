#!/bin/bash
# fold.sh NN LABEL [noedit] : apply tmp/eNN.py, measure, lint what changed, write the byte line into msg/NN.txt, commit.
# Tests run for a batch of folds before the push (vt.sh), and what is red is mended in its own commit before it goes out.
S=/tmp/claude-0/s/624242455109/scratchpad
export PATH=/opt/node24/bin:$PATH
cd /home/user/app || exit 1
[ -f $S/msg/$1.txt ] || { echo "no message $1"; exit 1; }
[ "$3" = noedit ] || python3 $S/bin/edit.py $S/tmp/e$1.py || exit 1
bash $S/bin/sz.sh $2 || exit 1
F=$( (git diff --name-only --diff-filter=d HEAD; git ls-files -o --exclude-standard) | sort -u | grep -E '\.(js|jsx|mjs)$' | grep -v '/dist/')
node_modules/.bin/eslint --max-warnings 0 --no-warn-ignored $F || { echo "LINT: not committed"; exit 1; }
python3 - "$1" "$2" <<'PY'
import sys
S='/tmp/claude-0/s/624242455109/scratchpad/'
nn,label=sys.argv[1:3]
rows=[l.rstrip('\n').split('\t') for l in open(S+'size/history.tsv')]
i=max(k for k,r in enumerate(rows) if r[0]==label)
was,now=[list(map(int,rows[j][1:5])) for j in (i-1,i)]
def part(name,a,b):
    return '%s %s -> %s (%s%s)' % (name, format(a,','), format(b,','), '+' if b>a else '-', format(abs(b-a),',')) if a!=b else ''
said=[p for p in (part('bundle-d',was[2],now[2]),part('bundle-b',was[0],now[0]),part('bundle-c',was[1],now[1]),part('app.css',was[3],now[3])) if p]
if not any(p.startswith('bundle-b') for p in said): said.append('bundle-b as it was')
m=open(S+'msg/%s.txt'%nn).read().rstrip('\n')
if "What's new: none" not in m:
    open(S+'msg/%s.txt'%nn,'w').write(m+'\n\n'+', '.join(said)+".\n\nWhat's new: none\n")
PY
git add -A app/src/main/assets/src tools docs BRIDGES.md ARCHITECTURE.md README.md package.json vitest.setup.js vitest.config.js 2>/dev/null
bash $S/bin/ci.sh $S/msg/$1.txt $2
