for f in "$@"; do node -e '
const t=require("fs").readFileSync(process.argv[1],"utf8").split("\n").filter(l=>/filter/.test(l));
for(const l of t){const m=l.match(/(\S+ \S+) (\d+x\d+) \S+ (no filter|filter)\s*: (\{.*\})/);if(!m)continue;const o=JSON.parse(m[4]);console.log(m[1].padEnd(13),m[2].padEnd(9),m[3].padEnd(10),"key top",o.legendTop,"of",o.H,"→",o.H-o.legendTop,"px high |",o.cls.replace("root ","").replace("compact ","").replace("collapse",""),"| on a pill:",o.onPill.length)}' $f; done
