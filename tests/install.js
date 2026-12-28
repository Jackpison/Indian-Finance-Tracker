// The updater's install step against a real release ZIP (download stubbed). Fictional files only.
// Run: node tests/install.js   (needs php and zip)
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
let fails = 0;
const ok = (c, m) => {
  console.log((c ? '  ok   ' : '  FAIL ') + m);
  if (!c) fails++;
};
const t = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-inst-')),
  site = path.join(t, 'site');
fs.mkdirSync(site);
console.log('Updater install');
cp.execFileSync('bash', [path.join(ROOT, 'scripts/make-zip.sh'), path.join(t, 'p.zip')], { stdio: 'ignore' });
const lst = cp
  .execFileSync('unzip', ['-Z1', path.join(t, 'p.zip')])
  .toString()
  .split('\n');
ok(
  lst.includes('update.php') && lst.includes('sync.php') && !lst.includes('update.config.example.php'),
  'the release ZIP holds the app, sync.php and update.php (so a hand-extracted site can update itself), not the example config'
);
ok(lst.includes('LICENSE'), 'the licence is in the ZIP');
ok(lst.includes('assets/changelog.md') && lst.includes('assets/icon.svg'), 'the changelog for the Updates page and the icons are in it');
// A ZIP shaped like the old releases (with update.php and an example config) must still install and tidy up.
fs.mkdirSync(path.join(t, 'x'));
cp.execFileSync('unzip', ['-q', path.join(t, 'p.zip'), '-d', path.join(t, 'x')]);
fs.writeFileSync(path.join(t, 'x/update.php'), '<?php // NEW UPDATER');
fs.writeFileSync(path.join(t, 'x/js/evil.php'), '<?php // never');
fs.writeFileSync(path.join(t, 'x/js/.htaccess'), 'never');
fs.writeFileSync(path.join(t, 'x/update.config.example.php'), '<?php return [];');
cp.execSync('zip -qr ../q.zip .', { cwd: path.join(t, 'x') });
fs.writeFileSync(path.join(t, 'q.sha'), cp.execSync('sha256sum q.zip', { cwd: t }).toString().split(' ')[0]);
// Which release file the updater asks for: only the one with the app's name, and only together with its checksum.
const rel = names => {
  const src = fs
      .readFileSync(path.join(ROOT, 'deploy/php/update.php'), 'utf8')
      .match(/function latest\(array \$cfg\): array \{[\s\S]*?\n\}/)[0],
    j = JSON.stringify({ tag_name: 'v9.9.9', assets: names.map(n => ({ name: n, browser_download_url: 'u/' + n })) });
  fs.writeFileSync(
    path.join(t, 'latest.php'),
    `<?php function http_get($u){return '${j}';} ${src} try{echo latest(['repo'=>'a/b'])['zip'];}catch(Throwable $e){echo 'none';}`
  );
  return cp.execFileSync('php', [path.join(t, 'latest.php')]).toString();
};
ok(
  rel(['wealth-ledger-v9.9.9.zip', 'wealth-ledger-v9.9.9.zip.sha256']) === 'u/wealth-ledger-v9.9.9.zip' &&
    rel(['wealth-ledger-v9.9.9.zip']) === 'none' &&
    rel(['other-v9.9.9.zip', 'other-v9.9.9.zip.sha256']) === 'none',
  'the updater takes the ZIP with the name of the app, and only with its checksum'
);
// An old-layout site: everything next to index.html.
fs.writeFileSync(path.join(site, 'update.php'), '<?php // OLD');
fs.writeFileSync(path.join(site, 'index.html'), 'old');
fs.mkdirSync(path.join(site, 'js'));
fs.writeFileSync(path.join(site, 'js/app.js'), 'a file the new version no longer has');
fs.writeFileSync(path.join(site, 'mine.txt'), 'not part of the app');
fs.writeFileSync(path.join(site, 'version.json'), '{"version":"0.0.1"}');
fs.writeFileSync(path.join(site, 'sync.php'), '<?php // OLD SYNC');
fs.writeFileSync(path.join(site, 'update.config.php'), '<?php return ["token"=>"keep me"];');
fs.writeFileSync(path.join(site, 'update.config.example.php'), '<?php return [];');
fs.mkdirSync(path.join(site, 'sync-data'));
fs.writeFileSync(path.join(site, 'sync-data/meta.php'), 'META');
fs.mkdirSync(path.join(site, '.portfolio-backup'));
fs.writeFileSync(path.join(site, '.portfolio-backup/before-old.zip'), 'B');
/* The updater's own functions, with the download replaced by the ZIP above. */
const php = (name, code) => {
  fs.writeFileSync(
    path.join(t, name),
    `<?php
$src=file_get_contents(${JSON.stringify(path.join(ROOT, 'deploy/php/update.php'))});
$a=strpos($src,'const ALLOWED');$a2=strpos($src,"header('X-Robots",$a);$b=strpos($src,'/* ---- files ---- */');$c=strpos($src,'/* ---- who may install');
eval(substr($src,$a,$a2-$a).substr($src,$b,$c-$b));
function http_get($u,$fh=null){if($fh!==null){copy(__DIR__.'/q.zip',$fh);return true;}return file_get_contents(__DIR__.'/q.sha');}
${code}`
  );
  return cp.spawnSync('php', [path.join(t, name)], { encoding: 'utf8' });
};
const out = php('h.php', `install(__DIR__.'/site',['zip'=>'z','sha'=>'s'],__DIR__.'/site/.portfolio-backup');echo "done";`);
if (process.env.DBG) console.log(cp.execSync('find . -type f | sort', { cwd: site }).toString(), out.stderr);
const f = (...x) => path.join(site, ...x),
  has = (...x) => fs.existsSync(f(...x));
ok(
  out.stdout.trim() === 'done',
  'a ZIP with extra files installs instead of stopping (' + (out.stdout + out.stderr).slice(0, 160).trim() + ')'
);
ok(fs.readFileSync(f('index.html'), 'utf8').includes('<') && has('js/app/main.js'), 'the app files were replaced');
ok(
  has('server/sync.php') && !fs.readFileSync(f('server/sync.php'), 'utf8').includes('OLD SYNC') && !has('sync.php'),
  'sync.php moved into server/ (new copy) and the root copy is gone'
);
ok(
  has('server/update.php') && fs.readFileSync(f('server/update.php'), 'utf8').includes('NEW UPDATER') && !has('update.php'),
  'the updater lives in server/ and the old root copy is removed'
);
ok(fs.readFileSync(f('server/data/meta.php'), 'utf8') === 'META' && !has('sync-data'), 'sync data moved to server/data');
ok(
  has('server/backup') && !has('.portfolio-backup') && fs.readdirSync(f('server/backup')).length >= 2,
  'backups moved to server/backup and the new backup was added'
);
ok(!has('update.config.example.php') && !has('update.php.new'), 'the example config is removed and nothing is left half-written');
ok(fs.readFileSync(f('server/update.config.php'), 'utf8').includes('keep me'), 'update.config.php is kept (moved into server/)');
ok(!has('js/app.js') && has('mine.txt'), 'a script the new version no longer has is removed, your own files stay');
ok(!has('js/evil.php') && !has('js/.htaccess'), 'server code and hidden files inside the app folders are not installed');
console.log('Going back');
const back = php(
  'back.php',
  `$b=__DIR__.'/site/server/backup';$p=previous($b,current_version(__DIR__.'/site'));echo $p['version'];copy($p['file'],__DIR__.'/b.zip');replace_app(__DIR__.'/site',__DIR__.'/b.zip',$b);`
);
ok(
  back.stdout.trim() === '0.0.1' && fs.readFileSync(f('index.html'), 'utf8') === 'old',
  'the saved version is found and put back ' + back.stderr
);
ok(has('js/app.js') && !has('js/app/main.js'), 'its scripts are back and the newer ones are gone');
ok(fs.readFileSync(f('server/data/meta.php'), 'utf8') === 'META', 'sync data is not touched');
ok(fs.readFileSync(f('server/update.php'), 'utf8').includes('NEW UPDATER'), 'the newer updater stays');
console.log('When something goes wrong');
fs.writeFileSync(path.join(t, 'q.sha'), 'a'.repeat(64));
const bad = php(
  'bad.php',
  `try{install(__DIR__.'/site',['zip'=>'z','sha'=>'s'],__DIR__.'/site/server/backup');}catch(Throwable $e){echo $e->getMessage();}`
);
ok(/Checksum mismatch/.test(bad.stdout) && fs.readFileSync(f('index.html'), 'utf8') === 'old', 'a ZIP with another checksum is refused');
const half = php(
  'half.php',
  `mkdir(__DIR__.'/site/js/theme.js.new');try{replace_app(__DIR__.'/site',__DIR__.'/q.zip',__DIR__.'/site/server/backup');}catch(Throwable $e){echo $e->getMessage();}`
);
ok(
  /old version was put back/.test(half.stdout) && fs.readFileSync(f('index.html'), 'utf8') === 'old',
  'when a file cannot be written the old version is put back (' + (half.stdout + half.stderr).slice(0, 300) + ')'
);
// unsafe path is refused
cp.execSync('mkdir -p y && echo x > y/a && cd y && zip -q ../bad.zip a && printf "@ a\\n@=../evil.php\\n" | zipnote -w ../bad.zip', {
  cwd: t,
  shell: '/bin/bash',
  stdio: 'ignore'
});
const evil = php(
  'evil.php',
  `$z=new ZipArchive();$z->open(__DIR__.'/bad.zip');try{names_in($z);}catch(Throwable $e){echo $e->getMessage();}`
);
ok(/Unsafe path/.test(evil.stdout), 'a ZIP with a path outside the site is refused');
fs.rmSync(t, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
