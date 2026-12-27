p='/tmp/claude-0/s/119878012434/scratchpad/drive/cont/'
s=open(p+'c3.mjs',encoding='utf-8').read()
a="await r.scroll(1400); await sleep(1200);"
assert a in s
s=s.replace(a,"""await r.scroll(+(process.argv[7] || 700)); await sleep(1200);
note('the page', await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); const e = c.querySelector('.reading-end'); return { top: Math.round(c.scrollTop), tall: c.scrollHeight, view: c.clientHeight, end: e && Math.round(e.getBoundingClientRect().top) }; }));""")
s=s.replace("['Volumes', [/^Prophetic Letters/]], ","").replace(", ['Answers', [/^Topics & Doctrines/]]","")
open(p+'c4.mjs','w',encoding='utf-8').write(s)
