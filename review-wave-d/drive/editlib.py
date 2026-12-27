p='/tmp/claude-0/s/119878012434/scratchpad/drive/lib.mjs'
s=open(p,encoding='utf-8').read()
a="""        b.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        const r = b.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 40);
        const top = document.elementFromPoint(x, y);
"""
assert a in s
n="""        b.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        let r, x, y, top;
        const look = () => { r = b.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + Math.min(r.height / 2, 40); top = document.elementFromPoint(x, y); return top && (b === top || b.contains(top) || top.contains(b)); };
        if (!look()) { b.scrollIntoView({ block: 'center', behavior: 'instant' }); look(); }   // it had come to rest under the bottom bar
"""
s=s.replace(a,n)
open(p,'w',encoding='utf-8').write(s)
