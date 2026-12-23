#!/usr/bin/env node
/* The letters people wrote from the app, at a prompt (mail/README.md):
     node mail/mail.mjs                      the open ones, oldest first
     node mail/mail.mjs all                  the ones dealt with too
     node mail/mail.mjs show ID              one whole, with what came with it
     node mail/mail.mjs pictures ID [DIR]    its pictures as files (DIR: here)
     node mail/mail.mjs done ID ["note"]     dealt with, and what was done about it
     node mail/mail.mjs clear [ID]           delete that one; without an ID, all that are dealt with
     node mail/mail.mjs off | on             close or open writing from the app
   ID is the start of it, as in the Discord channel. MAIL_LOCAL=1 works on `wrangler dev`'s own database. */
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const NPX = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
const text = (/** @type {unknown} */ s) => "'" + String(s).replace(/'/g, "''") + "'";

/** @param {string} sql @returns {any[]} */
function ask(sql) {
  const where = process.env.MAIL_LOCAL ? '--local' : '--remote';
  try {
    const out = execFileSync(process.execPath, [NPX, '-y', 'wrangler@4', 'd1', 'execute', 'mail', where, '--json', '--command', sql],
      { cwd: HERE, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    return JSON.parse(out.slice(out.indexOf('[')))[0].results;
  } catch (e) {
    const err = /** @type {any} */ (e);
    console.error(String(err.stdout || '').trim() || String(err.stderr || err.message).trim());
    process.exit(1);
  }
}

/** The one letter whose id starts so. @param {string} [id] */
function find(id) {
  const rows = id ? ask(`SELECT * FROM messages WHERE substr(id, 1, ${id.length}) = ${text(id)}`) : [];
  if (rows.length === 1) return rows[0];
  console.error(!id ? 'Which one? Give the ID.' : rows.length ? 'More than one starts with ' + id : 'None starts with ' + id);
  return process.exit(1);
}

const head = (/** @type {any} */ r) => r.id.slice(0, 6) + '  ' + new Date(r.at).toLocaleString('sv').slice(0, 16) + (r.pics ? '  ' + r.pics + (r.pics > 1 ? ' pictures' : ' picture') : '')
  + (r.answer ? '  answer to ' + r.answer : '') + (r.told ? '' : '  NOT IN DISCORD YET') + (r.done ? '  done' + (r.note ? ': ' + r.note : '') : '');

const [cmd = 'list', id, ...rest] = process.argv.slice(2);
if (cmd === 'list' || cmd === 'all') {
  const rows = ask(`SELECT m.*, (SELECT COUNT(*) FROM pictures p WHERE p.id = m.id) AS pics FROM messages m ${cmd === 'all' ? '' : 'WHERE done = 0'} ORDER BY at`);
  for (const r of rows) console.log(head(r) + '\n    ' + (r.words.replace(/\s+/g, ' ').slice(0, 200) || '(pictures only)'));
  if (!rows.length) console.log('Nothing open.');
  if (ask("SELECT v FROM setting WHERE k = 'closed'").length) console.log('Feedback is closed (node mail/mail.mjs on).');
} else if (cmd === 'show') {
  const r = find(id);
  console.log([head(r), '', r.words, '', ...JSON.parse(r.helps).map((/** @type {string[]} */ h) => h[0] + ': ' + h[1])].join('\n'));
} else if (cmd === 'pictures') {
  const r = find(id);
  const dir = resolve(rest[0] || '.');
  mkdirSync(dir, { recursive: true });
  for (const { n } of ask(`SELECT n FROM pictures WHERE id = ${text(r.id)} ORDER BY n`)) {
    const file = join(dir, r.id.slice(0, 6) + '-' + (n + 1) + '.jpg');
    writeFileSync(file, Buffer.from(ask(`SELECT hex(jpeg) AS h FROM pictures WHERE id = ${text(r.id)} AND n = ${n}`)[0].h, 'hex'));
    console.log(file);
  }
} else if (cmd === 'done') {
  const r = find(id);
  ask(`UPDATE messages SET done = 1, note = ${text(rest.join(' '))} WHERE id = ${text(r.id)}`);
  console.log(r.id.slice(0, 6) + ' is dealt with.');
} else if (cmd === 'clear') {
  const which = id ? `id = ${text(find(id).id)}` : 'done = 1';
  ask(`DELETE FROM pictures WHERE id IN (SELECT id FROM messages WHERE ${which})`);
  console.log(ask(`DELETE FROM messages WHERE ${which} RETURNING id`).length + ' deleted.');
} else if (cmd === 'off' || cmd === 'on') {
  ask(cmd === 'off' ? "INSERT OR REPLACE INTO setting VALUES ('closed', '1')" : "DELETE FROM setting WHERE k = 'closed'");
  console.log(cmd === 'off' ? 'Feedback is closed. The app says so and keeps what is typed.' : 'Feedback is open.');
} else {
  console.error('list | all | show ID | pictures ID [DIR] | done ID ["note"] | clear [ID] | off | on');
  process.exit(1);
}
