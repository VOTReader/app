#!/bin/bash
SP=/tmp/claude-0/s/119878012434/scratchpad; export PATH=/opt/node24/bin:$PATH MESA_SHADER_CACHE_DISABLE=true GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.excludesFile GIT_CONFIG_VALUE_0=$SP/excl
cd $SP/final || exit 1; python3 tools/ci-gates.py > $SP/logs/gates.log 2>&1; echo "gates exit $?" >> $SP/logs/gates.log
