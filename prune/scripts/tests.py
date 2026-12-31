import subprocess,re,os
fs=[f for f in subprocess.run(['git','ls-files'],capture_output=True,text=True).stdout.split('\n') if '.test.' in f and os.path.isfile(f)]
rows=[]
for f in fs:
    s=open(f,encoding='utf-8',errors='ignore').read()
    its=len(re.findall(r'^\s*(?:it|test)(?:\.each\([^\n]*|\.\w+)?\(',s,re.M)); ex=len(re.findall(r'\bexpect\(',s))
    rd=re.findall(r"read(?:FileSync|Src|Source|File)?\([^)\n]*(?:\.jsx?|\.css|\.html|src|SRC|\.kt|\.yml|\.md)[^\n]*",s)
    imp=re.findall(r"(?:import|from)\s*\(?\s*['\"](\.[^'\"]+)['\"]",s)
    app=[i for i in imp if not re.search(r'fixture|test-|harness|setup',i)]
    render=bool(re.search(r'\brender\(|renderHook\(|spawnSync|execFile|createRoot|runInContext|\beval\(|new Function|vm\.',s))
    srcmatch=len(re.findall(r'expect\([^\n]*(?:src|source|css|code|text|html|SRC|CSS)\b[^\n]*\)\.(?:not\.)?(?:toMatch|toContain)',s))
    rows.append((f,len(s),its,ex,len(rd),len(app),render,srcmatch,s.count('vi.mock(')))
print(len(rows),'files',sum(r[1] for r in rows),'bytes',sum(r[2] for r in rows),'its')
print('--- read sources, run nothing (no import of app code, no render/spawn)')
a=[r for r in rows if r[4] and not r[5] and not r[6]]
for r in sorted(a,key=lambda r:-r[1]): print(r[1],r[0],'its',r[2],'expects',r[3],'reads',r[4],'srcmatch',r[7])
print('--- run something too, but match source words')
b=[r for r in rows if r[4] and r[7]>=2 and r not in a]
for r in sorted(b,key=lambda r:-r[7])[:40]: print(r[7],'of',r[3],r[0])
print('--- biggest'); 
for r in sorted(rows,key=lambda r:-r[1])[:15]: print(r[1],r[0],r[2])
