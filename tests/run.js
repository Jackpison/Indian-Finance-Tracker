// Runs every test file, several at a time, and prints one line per file and the full output of any that fail.
// NODE_PATH=$(npm root -g) node tests/run.js [name …]     JOBS=2 limits how many run at once.
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  { spawn } = require('child_process');
const HELPERS = ['run', 'lib', 'demo-data', 'screenshots', 'speed', 'pages'],
  FIRST = ['e2e', 'a11y', 'sync', 'features']; // the longest ones, so the end is not spent waiting for them
const all = fs
  .readdirSync(__dirname)
  .filter(f => f.endsWith('.js'))
  .map(f => f.slice(0, -3))
  .filter(f => !HELPERS.includes(f))
  .sort((a, b) => (FIRST.indexOf(b) + 1 && 1) - (FIRST.indexOf(a) + 1 && 1));
const pick = process.argv.slice(2),
  unknown = pick.filter(n => !all.includes(n));
if (unknown.length) {
  console.error('No such test: ' + unknown.join(', ') + '. There are: ' + all.join(', '));
  process.exit(2);
}
const queue = (pick.length ? pick : all).slice(),
  jobs = Math.max(1, +process.env.JOBS || Math.min(4, os.cpus().length)),
  failed = [],
  t0 = Date.now();
const sec = t => ((Date.now() - t) / 1000).toFixed(1).padStart(5) + ' s';
function next() {
  const name = queue.shift();
  if (!name) return Promise.resolve();
  return new Promise(done => {
    const t = Date.now(),
      p = spawn(process.execPath, [path.join(__dirname, name + '.js')], { stdio: ['ignore', 'pipe', 'pipe'] }),
      timer = setTimeout(() => p.kill('SIGKILL'), 240000);
    let out = '';
    p.stdout.on('data', d => (out += d));
    p.stderr.on('data', d => (out += d));
    p.on('close', code => {
      clearTimeout(timer);
      const n = (out.match(/^ {2}ok /gm) || []).length;
      console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name.padEnd(10)} ${sec(t)}${n ? `  ${n} checks` : ''}`);
      if (code !== 0) {
        failed.push(name);
        console.log(out.replace(/^/gm, '     '));
      }
      done();
    });
  }).then(next);
}
Promise.all(Array.from({ length: jobs }, next)).then(() => {
  console.log(failed.length ? `\nFailed: ${failed.join(', ')}` : `\nAll passed in ${sec(t0).trim()}`);
  process.exit(failed.length ? 1 : 0);
});
