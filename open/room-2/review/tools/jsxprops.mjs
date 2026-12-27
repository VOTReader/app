// usage: node jsxprops.mjs <copy> Comp1,Comp2 [propFilter]   (prints every JSX call and createElement call; with a filter only those that pass one of the props, or a spread)
import path from 'node:path'; import { open, visit } from './ast.mjs';
const copy = process.argv[2]; const comps = new Set(process.argv[3].split(',')); const props = process.argv[4] ? new Set(process.argv[4].split(',')) : null;
const { root, files, parse } = open(copy); let seen = 0;
for (const f of files) {
  if (/\.test\.jsx?$/.test(f) && !process.env.TESTS) continue;
  const { txt, ast } = parse(f); if (!ast) continue; if (![...comps].some((c) => txt.includes(c))) continue;
  visit(ast, (n) => {
    if (n.type === 'JSXOpeningElement') { const name = txt.slice(...n.name.range); if (!comps.has(name)) return; seen++;
      const names = n.attributes.map((a) => a.type === 'JSXSpreadAttribute' ? '...' + txt.slice(...a.argument.range) : a.name.name);
      if (!props || names.some((x) => props.has(x) || x.startsWith('...'))) console.log(path.relative(root, f) + ':' + n.loc.start.line, '<' + name + '>', names.join(' ')); }
    if (n.type === 'CallExpression' && n.arguments[0] && n.arguments[0].type === 'Identifier' && comps.has(n.arguments[0].name)) { seen++; console.log(path.relative(root, f) + ':' + n.loc.start.line, txt.slice(...n.range).slice(0, 300).replace(/\s+/g, ' ')); }
  });
}
console.log('calls seen: ' + seen);
