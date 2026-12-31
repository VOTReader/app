# who names each file of tools/ (and root test_*.py), outside itself
import subprocess,re,os,collections
files=[f for f in subprocess.run(['git','ls-files'],capture_output=True,text=True).stdout.split('\n') if f]
SKIP=re.compile(r'^(app/src/main/assets/(dist|src/data/|fonts|vendor|semantic)|docs/history|package-lock|tools/(vendor|search-bench/(tri|hunt))|.*\.(png|jpg|woff2?|mp3|votbak|gz|bin|ico|webp|pdf|lock|tsv|hashes)$)')
idx=collections.defaultdict(set)
for f in files:
    if SKIP.match(f) or not os.path.isfile(f) or os.path.getsize(f)>900000: continue
    for w in set(re.findall(r'[\w][\w.-]*',open(f,encoding='utf-8',errors='ignore').read())): idx[w.rstrip('.')].add(f)
def kind(f):
    if f.startswith('.github'): return 'CI'
    if f.startswith('.githooks'): return 'hook'
    b=f.split('/')[-1]
    if f=='package.json' or b in('walks.mjs','gates.mjs','build.py','built.mjs','commit-checks.mjs','push-checks.mjs','vitest.config.js','test-fast.mjs','stack.mjs'): return b
    if f.endswith(('.md','.txt')): return 'doc'
    if '.test.' in f or f.startswith('test_'): return 'test'
    return 'app' if f.startswith('app/') else 'tool'
RUN={'CI','hook','package.json','walks.mjs','gates.mjs','build.py','built.mjs','commit-checks.mjs','push-checks.mjs','vitest.config.js','test-fast.mjs','stack.mjs'}
rows={}
for c in files:
    if not((c.startswith('tools/') and c.count('/')==1) or re.match(r'test_.*\.py$',c)): continue
    b=os.path.basename(c); st=re.sub(r'\.(mjs|js|py|json|md|sh|ps1|cjs|tsv|txt)$','',b)
    by=collections.defaultdict(set)
    for w in {b,st,st.replace('-','_')}:
        if len(w)<5: continue
        for f in idx.get(w,()):
            if f!=c: by[kind(f)].add(f)
    rows[c]=(os.path.getsize(c),by)
# live = reached from a run path; a tool imported by a live tool is live too
live={c for c,(s,by) in rows.items() if set(by)&RUN or '.test.' in c or c.startswith('test_')}
ch=True
while ch:
    ch=False
    for c,(s,by) in rows.items():
        if c not in live and any(f in live and '.test.' not in f and not f.startswith('test_') for f in by.get('tool',())): live.add(c); ch=True
with open('../prune/tools.tsv','w') as o:
    for c,(s,by) in sorted(rows.items()): o.write(f"{c}\t{s}\t{'live' if c in live else 'DEAD?'}\t"+'; '.join(k+':'+','.join(sorted(v)[:5]) for k,v in by.items())+'\n')
dead=[c for c in rows if c not in live]
print(len(rows),'files',len(dead),'not on a run path',sum(rows[c][0] for c in dead),'bytes')
for c in sorted(dead,key=lambda c:-rows[c][0]): print(rows[c][0],c,'|',' '.join(k+':'+','.join(x.split('/')[-1] for x in sorted(v)[:3]) for k,v in rows[c][1].items()))
