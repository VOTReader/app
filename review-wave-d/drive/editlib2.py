p='/tmp/claude-0/s/119878012434/scratchpad/drive/lib.mjs'
s=open(p,encoding='utf-8').read()
a="""      const at = await page.evaluate(({ src, within, nth }) => {
        const re = new RegExp(src.s, src.f);"""
assert a in s
s=s.replace(a,"""      const at = await page.evaluate(async ({ src, within, nth }) => {
        const frames = () => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
        const re = new RegExp(src.s, src.f);""")
b="""        if (!look()) { b.scrollIntoView({ block: 'center', behavior: 'instant' }); look(); }"""
assert b in s
s=s.replace(b,"""        await frames();
        if (!look()) { b.scrollIntoView({ block: 'center', behavior: 'instant' }); await frames(); look(); }""")
open(p,'w',encoding='utf-8').write(s)
