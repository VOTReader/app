/* What bundle-b lends bundle-d (tools/esbuild-lent.mjs): the built bundles, one lending exactly what the other reads. That each lent module
   stands in bundle-b alone is held by tools/check-bundle-state.test.js. */
import { describe, it, expect, vi } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as espree from 'espree';
import { execFileSync } from './test-spawn.js'; // esbuild does not run in a page's environment
import { HANDED_FUNCTIONS, HANDED_METHODS, LENT, OF_THE_PAGE, SHORT, THERE, handedOver, optionsOf, ownNames, readOnce, settle, settleOurs, shortNamesIn } from './esbuild-lent.mjs';

// It starts programs: seconds alone, past the 20 s default on a busy PC (12-31).
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets');
const read = (/** @type {string} */ p) => readFileSync(resolve(ASSETS, p), 'utf8');

/** The files a rule answers for that give one of `names` to something of their own: a parameter or a variable, and where `any`, also an import, a
 *  function or what is made on the spot, which are always there.
 *  @param {(code: string) => string} rule @param {string[]} names @param {boolean} any */
function namesOfItsOwn(rule, names, any) {
  const files = readdirSync(resolve(ASSETS, 'src'), { recursive: true }).map((f) => String(f).replace(/\\/g, '/'))
    .filter((f) => /\.jsx?$/.test(f) && !/\.test\.|(?:^|\/)(?:vendor|__fixtures__)\//.test(f));
  const own = /** @type {string[]} */ ([]); let answered = 0;
  for (const f of files) {
    const code = read('src/' + f);
    if (rule(code) === code) continue;
    answered++;
    /** @param {any} n a pattern that binds names */
    const bind = (n) => {
      if (!n) return;
      if (n.type === 'Identifier') { if (names.includes(n.name)) own.push(f + ': ' + n.name); }
      else for (const x of [...(n.properties || []).map((/** @type {any} */ p) => p.value || p.argument), ...(n.elements || []), n.argument, n.left]) bind(x);
    };
    /** @param {any} n */
    const walk = (n) => {
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (!n || typeof n !== 'object') return;
      if (/Function/.test(n.type)) { if (any) bind(n.id); n.params.forEach(bind); }
      if (n.type === 'VariableDeclarator' ? any || !/Function|Object|Call/.test((n.init || '').type) : any && n.type === 'ClassDeclaration') bind(n.id);
      if (n.type === 'CatchClause') bind(n.param);
      if (any && /^Import.*Specifier$/.test(n.type)) bind(n.local);
      Object.values(n).forEach(walk);
    };
    walk(espree.parse(code, { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } }).body);
  }
  return { own, answered };
}

describe('modules bundle-d takes from bundle-b', () => {
  it('each is a module of the app, listed once', () => {
    expect(LENT.filter((f, i) => !existsSync(resolve(ASSETS, 'src', f)) || LENT.indexOf(f) !== i)).toEqual([]);
  });

  it('bundle-b lends the names bundle-d reads, no more and no fewer', () => {
    const b = read('dist/bundle-b.js'), d = read('dist/bundle-d.js');
    const lent = [...(/window\.__lent=\{([^}]*)\}/.exec(b)?.[1] || '').matchAll(/([\w$]+):/g)].map((m) => m[1]);
    const from = /([\w$]+)=window\.__lent\b/.exec(d)?.[1] || '';
    const took = [...d.matchAll(new RegExp('=' + from.replace(/\$/g, '\\$') + '\\.([\\w$]+)', 'g'))].map((m) => m[1]);
    expect([b.split('window.__lent').length, d.split('window.__lent').length], 'each names it once').toEqual([2, 2]);
    expect(lent.length).toBeGreaterThan(100);
    expect([...new Set(took)].sort()).toEqual([...lent].sort());
  });

  it('bundle-d holds no copy of the table of collections or of the stores\' chunks', () => {
    // Words that stand in the module alone, so a second copy shows whatever the minifier calls its names.
    const d = read('dist/bundle-d.js'), b = read('dist/bundle-b.js');
    for (const mark of ['searchVolId:', '__votChunks']) expect([mark, b.includes(mark), d.includes(mark)]).toEqual([mark, true, false]);
  });

  it('the Scripture Web\'s graphics programs lose their comments and the spaces they do not need, and nothing else', () => {
    const script = `
      import { build } from 'esbuild';
      import { programs } from './tools/esbuild-lent.mjs';
      const load = async (plugins) => {
        const out = await build({ entryPoints: ['app/src/main/assets/src/ui/scripture-web/web-renderer.js'], bundle: true, write: false, format: 'esm', charset: 'utf8', plugins });
        const m = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
        return { names: Object.keys(m), all: [m.SHADER_SOURCE, m.TOP_SHADER_SOURCE].flatMap((s) => [s.vertex, s.fragment]) };
      };
      console.log(JSON.stringify([await load([]), await load([programs()])]));`;
    const [was, is] = JSON.parse(String(execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: resolve(ASSETS, '../../../..'), encoding: 'utf8' })));
    // what a program says is its words, numbers and signs, a sign of two characters being one ("a - -b" is not "a--b")
    const words = (/** @type {string} */ s) => s.replace(/\/\/[^\n]*/g, '').match(/[A-Za-z_]\w*|[\d.]+(?:e[-+]?\d+)?|<<|>>|\+\+|--|&&|\|\||[-+*/<>=!]=|\S/g);
    expect(is.names).toEqual(was.names);
    expect(is.all.map(words)).toEqual(was.all.map(words));
    for (const program of is.all) {
      expect(program.startsWith('#version 300 es\n'), 'the one line break it needs').toBe(true);
      expect(program).not.toContain('//');
      expect(program.slice(16)).not.toMatch(/\n| {2}| [;,(){}=]|[;,(){}=] /);
    }
    expect(read('dist/bundle-d.js')).not.toMatch(/\n[ \t]*\/\/ /);
  });

  it('the journal\'s styles go in as one small sheet, and every rule is in it', () => {
    let sheet = '';
    new Function('document', read('src/styles/journal-styles.js'))({ getElementById: () => null, createElement: () => ({ set textContent(/** @type {string} */ v) { sheet = v; } }), head: { appendChild() {} } });
    const built = read('dist/bundle-b.js'), from = built.indexOf('.jrn-hub{'), small = built.slice(from, built.indexOf('document.head.appendChild', from));
    expect(from).toBeGreaterThan(0);
    const words = (/** @type {string} */ css, /** @type {RegExp} */ of) => [...new Set(css.match(of))].sort();
    for (const of of [/\.[a-zA-Z][\w-]+/g, /var\(--[\w-]+/g, /@[a-z-]+/g]) expect(words(small, of)).toEqual(expect.arrayContaining(words(sheet, of)));
    expect(small.split('{').length).toBeGreaterThan(sheet.split('{').length * 0.95);
    expect(small).not.toMatch(/\bR\('|;\s*}/);
  });

  it('what every browser has is no longer asked for, and nothing else is answered', () => {
    expect(settle("typeof window !== 'undefined' && typeof document === 'undefined' || typeof fetch === 'function'")).toBe('true && false || true');
    expect(settle("typeof ResizeObserver !== 'function' ? a : typeof window.matchMedia === 'function' ? b : c")).toBe('false ? a : true ? b : c');
    for (const asked of ["typeof window.__openSongs === 'function'", "typeof navigator.share === 'function'", "typeof CSS.supports !== 'function'",
      "typeof requestIdleCallback === 'function'", "typeof JournalStore !== 'undefined'", "typeof mywindow !== 'undefined'"]) expect(settle(asked)).toBe(asked);
    for (const f of ['dist/bundle-b.js', 'dist/bundle-d.js']) expect([f, /typeof (?:window|document|navigator)[<>]"u"/.test(read(f))]).toEqual([f, false]);
  });

  it('what the app asks React, Array, Math and Object for most often has one short name in a bundle, handed out by the file that goes into it', () => {
    const file = 'src/ui/jsx-inject.js', inject = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(SHORT).toMatchObject({ 'React.createElement': '__jsx', 'React.Fragment': '__jsxFrag', 'React.useState': '__useState', 'Array.isArray': '__isArray', 'Math.max': '__max', 'Object.keys': '__keys' });
    expect(optionsOf(['in.js', '--inject:app/' + file]).define).toEqual(SHORT);
    expect(optionsOf(['in.js']).define).toBeUndefined();
    const handed = [...inject.matchAll(/\{([^}]*)\} = (\w+);/g)].flatMap(([, names, of]) => [...names.matchAll(/(\w+): (__\w+)/g)].map((m) => [of + '.' + m[1], m[2]]));
    expect(Object.fromEntries(handed)).toEqual(SHORT);
    expect(new Set(Object.values(SHORT)).size, 'no two under one name').toBe(handed.length);
    const long = new RegExp('\\b(?:' + Object.keys(SHORT).join('|').replaceAll('.', '\\.') + ')\\b');
    expect(inject, 'the build would read it as the name itself').not.toMatch(long);
    for (const f of ['dist/bundle-b.js', 'dist/bundle-d.js']) expect([f, long.exec(read(f))]).toEqual([f, null]);
  });

  it('a file gets the short names it uses and no others, and none stands in the bundle without its import', () => {
    expect(shortNamesIn('const [a, setA] = React.useState(0);\nReact\n  .useEffect(() => {});', false)).toEqual(['__useState', '__useEffect']);
    expect(shortNamesIn('export const A = () => <b>a</b>;', true)).toEqual(['__jsx']);
    expect(shortNamesIn('export const A = () => <>a</>;', true)).toEqual(['__jsx', '__jsxFrag']);
    expect(shortNamesIn('React.createElement(React.Fragment, null, myReact.useId())', false)).toEqual(['__jsx', '__jsxFrag']);
    expect(shortNamesIn('React.useReducer(f, 0)', false)).toEqual([]);
    expect(shortNamesIn('Math.max(...Object.keys(o).map(Number)); Math.sqrt(2)', false)).toEqual(['__max', '__keys']);
    const file = 'app/src/ui/jsx-inject.js';
    expect(optionsOf(['in.js', '--inject:' + file, '--inject:a.js']).inject, "esbuild's own inject would count each name in every file").toEqual(['a.js']);
    const left = new RegExp('\\b(?:' + Object.values(SHORT).join('|') + ')\\b');
    for (const f of ['dist/bundle-b.js', 'dist/bundle-d.js']) expect([f, left.exec(read(f))]).toEqual([f, null]);
  });

  it('what bundle-b put on the page bundle-d reads off it once, and has a short name for from then on', () => {
    const d = read('dist/bundle-d.js'), names = handedOver();
    expect(d, 'a file that has one of them bare and no import of it: another plugin loaded it').not.toMatch(new RegExp('\\b' + readOnce('')));
    expect(names.filter((n) => new RegExp('(?<![\\w$."])' + n.replace(/\$/g, '\\$') + '(?![\\w$:"])').test(d)), 'still in full at a use').toEqual([]);
    for (const n of ['StateStore', 'PlatformBridge', 'JournalHelpers', 'useFocusTrap']) expect(d).toMatch(new RegExp('var [\\w$]+=[\\w$]+\\.' + n + ';'));
    expect(read('dist/bundle-b.js')).not.toMatch(new RegExp('\\b' + readOnce('')));
  });

  it('asks an object for a name of its own the short way', () => {
    expect(settle('Object.prototype.hasOwnProperty.call(o, k)')).toBe('Object.hasOwn(o, k)');
  });

  it('no file it answers for gives one of those names to something of its own', () => {
    const { own, answered } = namesOfItsOwn(settle, Object.keys(THERE), true);
    expect(own).toEqual([]);
    expect(answered).toBeGreaterThan(50);
  });

  it('neither bundle asks whether what is put there before its code runs is there', () => {
    const names = [...handedOver(), ...ownNames(), ...OF_THE_PAGE];
    expect(names).toEqual(expect.arrayContaining(['PlatformBridge', 'StateStore', 'COLLECTIONS', 'votNoteVolLabel', 'AudioPlayer', 'HomeScreen']));
    expect(names.filter((n) => !/^(?:window\.)?[\w$]+$/.test(n))).toEqual([]);
    expect(HANDED_FUNCTIONS.filter((n) => !names.includes(n))).toEqual([]);
    expect(settleOurs("typeof StateStore !== 'undefined' && typeof StateStore === 'undefined'", names)).toBe('true && false');
    expect(settleOurs("typeof colPreface === 'function' || typeof colPreface !== 'function'", names)).toBe('true || false');
    expect(settleOurs("typeof StateStore.getState !== 'function' || StateStore.getState() === 'loaded'", names)).toBe("false || StateStore.getState() === 'loaded'");
    expect(HANDED_METHODS.filter((m) => !names.includes(m.split('.')[0]))).toEqual([]);
    for (const asked of ["typeof BOOKS !== 'undefined'", "typeof StateStore === 'function'", "typeof window.StateStore !== 'undefined'", "typeof StateStore.get === 'undefined'"]) expect(settleOurs(asked, names)).toBe(asked);
    const d = read('dist/bundle-d.js'), b = read('dist/bundle-b.js');
    const askedIn = (/** @type {string} */ code) => new Set([...code.matchAll(/typeof ([\w$.]+)[<>]"u"/g)].map((m) => m[1]));   // in one reading: the bundle is 2 MB, the names are hundreds
    const inD = askedIn(d), inB = askedIn(b);
    expect([names.filter((n) => inD.has(n)), handedOver().filter((n) => inB.has(n))]).toEqual([[], []]);
    expect(b.indexOf('Object.assign(window,{') < b.indexOf('window.__lent'), 'handed over before bundle-d can start').toBe(true);
    const page = read('index.html'), start = page.indexOf('<script src="dist/bundle-d.js">');
    for (const n of OF_THE_PAGE) expect([n, page.search(new RegExp('^\\s*(?:const )?' + n.replace('.', '\\.') + ' = ', 'm'))]).toEqual([n, expect.toSatisfy((/** @type {number} */ at) => at > 0 && at < start)]);
    // each of the functions is one where it is made
    const files = readdirSync(resolve(ASSETS, 'src'), { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => /\.jsx?$/.test(f) && !/\.test\./.test(f)).map((f) => read('src/' + f))
      .filter((code) => code.length < 1e6);   // the Bibles, 100 MB, make no function
    const src = files.join('\n');
    expect(HANDED_FUNCTIONS.filter((n) => !OF_THE_PAGE.includes(n) && !new RegExp('(?:function ' + n + '\\b|(?:const|let) ' + n + ' = (?:async )?(?:\\(|\\w+ =>|function\\b))').test(src))).toEqual([]);
    // and each of the methods is one of the object it is asked of, where that is made, or of every store (cached-store.js)
    expect(HANDED_METHODS.filter((m) => {
      const [o, n] = m.split('.'), made = files.filter((f) => new RegExp('^export (?:const|let|var) ' + o + '\\b', 'm').test(f));
      return made.length !== 1 || !new RegExp('(?:^\\s+|[{,] ?)' + n + '(?:\\([^)]*\\) \\{|: |,| \\})', 'm').test(made[0] + (/Store$/.test(o) ? read('src/stores/cached-store.js') : ''));
    })).toEqual([]);
    const asks = (/** @type {string} */ own) => { const [f, n] = own.split(': ');
      return !LENT.includes(f) && [n, ...HANDED_METHODS.filter((m) => m.startsWith(n + '.'))].some((x) => read('src/' + f).includes('typeof ' + x + ' ')); };
    expect(namesOfItsOwn((c) => settleOurs(c, names), names, false).own.filter(asks), 'no file asks for one of these and has a parameter or variable of its own by that name').toEqual([]);
  });

  it('passes on the flags it knows, and refuses one it does not', () => {
    const o = optionsOf(['in.js', '--bundle', '--minify', '--format=iife', '--target=chrome108', '--inject:a.js', '--outfile=out.js']);
    expect(o).toMatchObject({ entryPoints: ['in.js'], bundle: true, minify: true, format: 'iife', target: ['chrome108'], inject: ['a.js'], outfile: 'out.js' });
    expect(() => optionsOf(['in.js', '--splitting'])).toThrow('--splitting');
  });
});
