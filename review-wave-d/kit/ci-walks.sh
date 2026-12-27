#!/bin/bash
# the walks of CI on the final tree, two at a time; a red one is run once more alone at the end
SP=/tmp/claude-0/s/119878012434/scratchpad; export SP PATH=/opt/node24/bin:$PATH MESA_SHADER_CACHE_DISABLE=true GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.excludesFile GIT_CONFIG_VALUE_0=$SP/excl
cd $SP/final || exit 1; R=$SP/logs/ci/results.txt; : > $R
one() { local n=$1; shift; local s=$(date +%s); timeout 1200 "$@" > $SP/logs/ci/$n.log 2>&1; echo "$n exit $? $(( $(date +%s) - s )) s" >> $R; }
W() { while [ $(jobs -r | wc -l) -ge 2 ]; do sleep 1; done; one "$@" & }
W dock npm run -s e2e:dock
W phone npm run -s e2e:phone
W home-tiles npm run -s e2e:home-tiles
W read npm run -s e2e:read
W select npm run -s e2e:select
W readalong npm run -s e2e:readalong -- --synth --pixel-proof --keys one:regarding-the-celebration-of-christmas,wtlb1:a-heavy-stone,study:purity-ch1 --bible brm-kjv/psalms:23
W restore-fresh npm run -s e2e:restore-fresh
W update-pushes npm run -s e2e:update-pushes
W search npm run -s e2e:search
W clock npm run -s e2e:clock -- --clock 2027-12-31T23:59:30
W update-reload node tools/e2e-update-reload.mjs
W restore-top node tools/e2e-restore-top.mjs
W annotations-persist node tools/e2e-annotations-persist.mjs
W undo-deletes node tools/e2e-undo-deletes.mjs
W tabs-upgrade node tools/e2e-tabs-upgrade.mjs
W tabs-true node tools/e2e-tabs-true.mjs --no-upgrade
W storage-full npm run -s e2e:storage-full
W sw-goto node tools/e2e-sw-goto.mjs
W sw-legend node tools/e2e-sw-legend.mjs
W sw-chrome node tools/e2e-sw-chrome.mjs
W myweb node tools/e2e-myweb.mjs
W route-focus node tools/e2e-route-focus.mjs
W study-audio node tools/e2e-study-audio.mjs
W official npm run -s e2e:official
W textzoom-android npm run -s e2e:textzoom:android
W textzoom-more npm run -s e2e:textzoom:android:more
W bench-search npm run -s bench:search
W bench-tri npm run -s bench:tri
W bench-answers npm run -s bench:answers
wait; echo "done" >> $R
