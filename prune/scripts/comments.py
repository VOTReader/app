import re,subprocess,os,collections
A='app/src/main/assets/'
fs=[f for f in subprocess.run(['git','ls-files'],capture_output=True,text=True).stdout.split('\n') if f]
have={os.path.basename(f) for f in fs}|{'bundle-a.js'}
gone=collections.defaultdict(list); hist=collections.Counter(); hb=0; n=0; tc=0
for f in fs:
    if not re.search(r'\.(jsx?|mjs|kt|css)$',f) or re.search(r'/dist/|/vendor/|/data/(bible-|books|words|strongs|volume)|\.generated\.',f): continue
    if os.path.getsize(f)>900000: continue
    s=open(f,encoding='utf-8',errors='ignore').read()
    for m in re.finditer(r'/\*.*?\*/|(?<![:\'"\w])//[^\n]*',s,re.S):
        c=m[0]; ln=s.count('\n',0,m.start())+1
        for x in re.findall(r'(?<![\w/.*<-])([A-Za-z][\w-]+\.(?:jsx|js|mjs|kt|py|md|txt|test\.js))\b',c):
            if x not in have and not re.search(r'^(bundle|foo|x|react|service)',x): gone[x].append(f"{f}:{ln}")
        if '.test.' in f or not f.startswith('app/src/main'): continue
        n+=1; tc+=len(c)
        if re.search(r'\b(used to|formerly|was removed|no longer|previously|until 20\d\d|before 20\d\d|Extracted (from|out)|moved (from|out|here)|20\d\d-\d\d-\d\d|\d\d-\d\d \d\d:\d\d|\b(1[0-2]|0[1-9])-[0-3]\d\b|Phase [A-Z0-9]|(?:W|ds|dl)\d+)\b',c): hist['h']+=1; hb+=len(c)
print('files named in comments that do not exist:',len(gone),'names,',sum(map(len,gone.values())),'places')
for k,v in sorted(gone.items(),key=lambda x:-len(x[1]))[:45]: print(len(v),k,v[0].replace(A+'src/',''),v[1].replace(A+'src/','') if len(v)>1 else '')
print('app comments',n,tc,'with history in them (dates, job codes, "used to")',hist['h'],hb)
