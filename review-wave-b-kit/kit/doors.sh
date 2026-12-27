#!/bin/bash
# every door in four surroundings, three at a time; one log each
export PATH=/opt/node24/bin:$PATH; cd /tmp/claude-0/s/011848073382/scratchpad/kit; D=../logs/d1; rm -f $D/*.log
WAYS="garden1 garden1w garden2 garden2w about aboutw srchj srchjw srchj2 srchj2w srchj3 srchj3w srchj3e srchj4 srchj4w srchj5 matt mattw mattb mattbw yours yoursw listen studyw studyy link1 link2 link3 link4 link6"
for w in $WAYS; do
  echo "a chromium 390 844 dark - $w"; echo "b webkit 390 844 dark - $w"; echo "c webkit 360 740 light 1.8 $w"; echo "d chromium 1280 800 light - $w"
done | xargs -P 3 -L 1 bash -c 'E=$1 W=$2 H=$3 TH=$4 SC=${5/-/} V=fix timeout 100 nice -n 5 node d1.cjs $6 > ../logs/d1/$0-$6.log 2>&1'
echo finished > $D/done
