// claims 13 and 14: a title with marks; words with underscores, on the page, copied. env V E
const { k, A } = require('./base.cjs'); const sd = require('/tmp/claude-0/s/011848073382/scratchpad/kit/seed.cjs'); const V = process.env.V || 'new';
(async () => {
  const s = await k.open({ version: V }); const p = s.page;
  await A.seed(s, { 'vot-journal': { list: [sd.entry('j_t', '_word_ and **bold** my_file_name', ['the snake_case_name here', 'see www.site.org/a_b_c now', 'see http://site.org/a_b_c now', 'see https://www.site.org/a_b_c now', 'mail anna_b_c@site.org', 'one_two only', '_really italic_ word', 'a file my_file_name.txt', 'site.org/x_y_z here', '@some_user_name'])] } });
  await k.press(p, 'Yours', { quiet: true }); await k.press(p, /^Journal/, { quiet: true }); await k.sleep(500); k.log(V, 'list title:', JSON.stringify(await k.text(p, '.jrn-card-title')));
  await k.press(p, /^_word_|^word and/, { quiet: true }); await k.sleep(800);
  k.log('   page:', (await k.text(p, '.jrn-viewer, .screen-scroll')).replace(/\n+/g, ' / ').slice(0, 520));
  k.log('   italic parts:', await p.evaluate(() => [...document.querySelectorAll('.screen-scroll em, .screen-scroll i')].map((e) => e.textContent).join(' | ')));
  k.log('   copied:', JSON.stringify(await p.evaluate(() => JournalHelpers.entryAsText(JournalStore.get('j_t')))).slice(0, 520)); k.log('   buttons:', (await k.names(p)).join(' | ').slice(0, 300));
  await s.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
