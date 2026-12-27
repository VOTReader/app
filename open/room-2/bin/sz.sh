#!/bin/bash
# sz.sh LABEL  -> builds b, c, d, css to scratch with package.json's own flags, prints bytes and the change against the previous label
export PATH=/opt/node24/bin:$PATH
S=/tmp/claude-0/s/624242455109/scratchpad
cd "${VOT_ROOT:-/home/user/app}" || exit 1
L=${1:-now}; O=$S/size/$L; mkdir -p $O; : > $O/log
one() { # script, out file, metafile
  local cmd; cmd=$(node -p "require('./package.json').scripts['build:$1'].split(' && ')[0].replace(/--outfile=\S+/, '--outfile=$O/$2')${3:+ + ' --metafile=$O/$3'}")
  case "$cmd" in esbuild*) cmd="node_modules/.bin/$cmd";; esac
  $cmd >> $O/log.$1 2>&1 || { cat $O/log.$1; return 1; }
}
one b bundle-b.js b.json & p1=$!; one c bundle-c.js & p2=$!; one d bundle-d.js d.json & p3=$!; one css app.min.css & p4=$!
wait $p1 && wait $p2 && wait $p3 && wait $p4 || { echo "BUILD FAILED"; exit 1; }
b=$(stat -c %s $O/bundle-b.js); c=$(stat -c %s $O/bundle-c.js); d=$(stat -c %s $O/bundle-d.js); s=$(stat -c %s $O/app.min.css)
P=$(tail -1 $S/size/history.tsv 2>/dev/null)
pb=$(echo "$P"|cut -f2); pc=$(echo "$P"|cut -f3); pd=$(echo "$P"|cut -f4); ps=$(echo "$P"|cut -f5)
printf '%s\tb %s (%+d, to 411000: %+d)\tc %s (%+d)\td %s (%+d, to 2188000: %+d)\tcss %s (%+d)\n' "$L" $b $((b-${pb:-$b})) $((b-411000)) $c $((c-${pc:-$c})) $d $((d-${pd:-$d})) $((d-2188000)) $s $((s-${ps:-$s}))
[ -z "$NOHIST" ] && printf '%s\t%s\t%s\t%s\t%s\n' "$L" $b $c $d $s >> $S/size/history.tsv
exit 0
