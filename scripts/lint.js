// Finds unknown names, unused code and likely mistakes. The files in js/app/ share one scope (they are plain scripts, loaded in the
// order index.html gives), so they are checked as if they were one file.
const fs = require('fs'),
  path = require('path'),
  { Linter } = require('eslint'),
  g = require('globals');
const root = path.resolve(__dirname, '..'),
  read = f => fs.readFileSync(path.join(root, f), 'utf8'),
  list = d =>
    fs
      .readdirSync(path.join(root, d))
      .filter(f => f.endsWith('.js'))
      .map(f => path.join(d, f)),
  linter = new Linter();
const rules = {
  'no-undef': 2,
  'no-unused-vars': [2, { args: 'none', caughtErrors: 'none' }],
  'no-redeclare': [2, { builtinGlobals: false }]
};
for (const r of [
  'constructor-super',
  'no-const-assign',
  'no-dupe-args',
  'no-dupe-else-if',
  'no-dupe-keys',
  'no-duplicate-case',
  'no-func-assign',
  'no-loss-of-precision',
  'no-self-assign',
  'no-self-compare',
  'no-sparse-arrays',
  'no-unmodified-loop-condition',
  'no-unreachable',
  'no-unsafe-finally',
  'no-unsafe-negation',
  'use-isnan',
  'valid-typeof'
])
  rules[r] = 2;
let bad = 0;
function check(files, globals, sourceType = 'script') {
  const at = [];
  let src = '';
  for (const f of files) {
    const t = read(f);
    t.split('\n').forEach((_, i) => at.push(`${f}:${i + 1}`));
    src += t.endsWith('\n') ? t : t + '\n';
    if (t.endsWith('\n')) at.pop();
  }
  for (const m of linter.verify(src, { languageOptions: { ecmaVersion: 2025, sourceType, globals }, rules })) {
    bad++;
    console.log(`${at[m.line - 1]}  ${m.message}`);
  }
}
const app = [...read('index.html').matchAll(/src="(js\/app\/[^"?]+)/g)].map(m => m[1]);
check(app, { ...g.browser, PFCore: 'readonly', PFStmt: 'readonly', XLSX: 'readonly', pdfjsLib: 'readonly' });
for (const f of list('js')) check([f], { ...g.browser, module: 'readonly', require: 'readonly' });
check(['sw.js'], g.serviceworker);
for (const f of [...list('desktop'), ...list('scripts')]) check([f], g.node, 'commonjs');
/* Tests also hold code that runs inside the page, where every name of the app exists. */
const names = Object.fromEntries(
  app.flatMap(f =>
    [...read(f).matchAll(/^(?:const|let|(?:async )?function)\s+([\w$]+)|^ {2}([\w$]+) = /gm)].map(m => [m[1] || m[2], 'writable'])
  )
);
for (const f of list('tests')) check([f], { ...names, ...g.browser, ...g.node, axe: 'readonly', pdfjsLib: 'readonly' }, 'commonjs');
console.log(bad ? `\n${bad} problem${bad > 1 ? 's' : ''}` : 'No problems found');
process.exit(bad ? 1 : 0);
