import re,subprocess,os
A='app/src/main/assets/'
css=open(A+'app.css',encoding='utf-8').read()
com=sum(len(m) for m in re.findall(r'/\*.*?\*/',css,re.S)); body=re.sub(r'/\*.*?\*/','',css,flags=re.S)
cls=set(re.findall(r'\.(-?[A-Za-z_][\w-]*)',re.sub(r'\{[^{}]*\}','{}',body)))
src='';
for f in subprocess.run(['git','ls-files',A+'src',A+'index.html',A+'offline.html'],capture_output=True,text=True).stdout.split('\n'):
    if f and '.test.' not in f and os.path.isfile(f) and os.path.getsize(f)<500000 and re.search(r'\.(jsx?|html)$',f): src+=open(f,encoding='utf-8').read()+'\n'
src_nc=re.sub(r'/\*.*?\*/','',src,flags=re.S)
words=set(re.findall(r'-?[A-Za-z_][\w-]*',src_nc))
pre=set(re.findall(r"['\"`\s]([a-z][\w-]*-)(?:\$\{|['\"`]\s*\+)",src_nc))
dead=sorted(c for c in cls if c not in words and not any(c.startswith(p) for p in pre))
print('css',len(css),'comments',com,'classes',len(cls),'named nowhere in the app',len(dead)); print(' '.join(dead))
kf=set(re.findall(r'@keyframes\s+([\w-]+)',body)); print('keyframes unused',[k for k in kf if len(re.findall(r'(?<![\w-])'+re.escape(k)+r'(?![\w-])',body))<2 and k not in words])
vs=set(re.findall(r'(--[\w-]+)\s*:',body)); print('variables unused',[v for v in sorted(vs) if ('var('+v) not in re.sub(r'\s','',body) and v not in src_nc])
