#!/bin/bash
# the walks of tools/ that touch these parts, two at a time, each with its log and its exit code
export PATH=/opt/node24/bin:$PATH
cd /home/user/app
SP=/tmp/claude-0/s/119878012434/scratchpad; L=$SP/logs/walks; mkdir -p $L; : > $L/results.txt
one() { n=$1; shift; s=$(date +%s); timeout 900 "$@" > $L/$n.log 2>&1; c=$?; echo "$n exit $c $(( $(date +%s) - s ))s" >> $L/results.txt; }
export -f one; export SP L
printf '%s\n' \
 "one annotations-persist node tools/e2e-annotations-persist.mjs" \
 "one sw-goto node tools/e2e-sw-goto.mjs" \
 "one read-detector node tools/e2e-read-detector.mjs" \
 "one sw-chrome node tools/e2e-sw-chrome.mjs" \
 "one reading-chain node tools/e2e-reading-chain.mjs" \
 "one sw-legend node tools/e2e-sw-legend.mjs" \
 "one page-turn node tools/e2e-page-turn.mjs" \
 "one sw-refused node tools/e2e-sw-refused.mjs" \
 "one select node tools/e2e-select.mjs" \
 "one myweb node tools/e2e-myweb.mjs" \
 "one restore-top node tools/e2e-restore-top.mjs" \
 "one myweb-r2 node tools/e2e-myweb-r2.mjs" \
 "one study-audio node tools/e2e-study-audio.mjs" \
 "one myweb-colour node tools/e2e-myweb-colour.mjs" \
 "one search node tools/e2e-search.mjs" \
 "one home-tiles node tools/e2e-home-tiles.mjs" \
 "one route-focus node tools/e2e-route-focus.mjs" \
 "one phone-fit node tools/e2e-phone-fit.mjs" \
 "one undo-deletes node tools/e2e-undo-deletes.mjs" \
 "one dock-geometry node tools/e2e-dock-geometry.mjs" \
 "one tabs-true node tools/e2e-tabs-true.mjs --no-upgrade" \
 "one plans node tools/e2e-plans.mjs" \
 "one contrast node tools/e2e-contrast.mjs" \
 "one never-official node tools/e2e-never-official.mjs" \
 "one textzoom node tools/e2e-textzoom.mjs" \
 "one readalong node tools/e2e-readalong.mjs --synth --pixel-proof --keys study:purity-ch1" \
 | xargs -P 2 -I{} bash -c "{}"
echo "all done $(date)" >> $L/results.txt
