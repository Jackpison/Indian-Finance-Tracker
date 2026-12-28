<?php
/**
 * Wealth Ledger self-updater for PHP hosting (cPanel). OPTIONAL: delete this file if you do not use it.
 *
 * Installs the newest GitHub release over the app's own files, and can go back to the version before it.
 * It comes in the release ZIP. Open the app, Settings, Updates and help. Nothing needs to be set up: installing asks for
 * the app passcode once Sync has run. A site without sync can use update.config.php instead (see update.config.example.php).
 *
 * Safety:
 *   - Looking for a new version is open to visitors of your site and is remembered for two minutes. Everything else needs the
 *     passcode (or the config token), over HTTPS, by POST, with a limit on wrong attempts.
 *   - The ZIP must match the SHA-256 published with the release.
 *   - Only known app files are written; the only ones that run on the server are sync.php and this updater.
 *   - The files it replaces are saved first, in server/backup/ (closed to the web). If that fails, nothing is changed.
 *     If writing fails half way, the saved files are put back.
 *   - update.config.php and an existing .htaccess are never touched. Your data lives in browsers and in server/data/.
 */
declare(strict_types=1);

const ALLOWED = ['update.php', 'index.html', 'robots.txt', 'sync.php', 'version.json', 'sw.js', 'manifest.webmanifest', 'css/', 'js/', 'assets/', 'vendor/', '.htaccess', 'LICENSE'];
const OWN = ['css', 'js'];    // folders that hold nothing but the app: files a new version no longer has are removed
const KEEP_BACKUPS = 4;
const CHECK_TTL = 120;        // seconds an answer from GitHub is reused, so visitors cannot use up its hourly limit
const FAIL_MAX = 8;           // wrong passcodes allowed ...
const FAIL_WINDOW = 600;      // ... per this many seconds, per address
const DEFAULT_REPO = 'Jackpison/Wealth-Ledger'; // GitHub forwards old names, so a renamed project still works
const GUARD = "<?php http_response_code(404); exit; ?>\n"; // small notes are PHP files that answer 404, also where .htaccess is ignored

header('X-Robots-Tag: noindex, nofollow');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");

/* Two layouts. Tidy: this file lives in <site>/server/ with data/ and backup/ beside it. Legacy: it sits next to index.html
   (older releases); the first install moves everything into server/. */
$here = __DIR__;
$legacy = is_file($here . '/index.html');
$root = $legacy ? $here : dirname($here);
$dataDir = $legacy ? $root . '/sync-data' : $here . '/data';
$bkDir = $legacy ? $root . '/.portfolio-backup' : $here . '/backup';
$cfgFile = is_file($here . '/update.config.php') ? $here . '/update.config.php' : $root . '/update.config.php';
$cfg = is_file($cfgFile) ? (require $cfgFile) : null;

function h(string $s): string { return htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); }
function page(string $body, int $code = 200): never {
    http_response_code($code);
    echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wealth Ledger updater</title>'
       . '<style>body{font:15px/1.5 system-ui;max-width:560px;margin:8vh auto;padding:0 16px;color:#111}input,button{font:inherit;padding:8px 12px}code{background:#eee;padding:1px 5px;border-radius:4px}pre{background:#f4f4f4;padding:12px;border-radius:8px;white-space:pre-wrap}</style>'
       . '<h1>Wealth Ledger updater</h1>' . $body;
    exit;
}
function reply(array $d, int $code = 200): never {
    http_response_code($code);
    header('Content-Type: application/json');
    echo json_encode($d);
    exit;
}

/* ---- small notes kept beside this file ---- */
function note_read(string $f): ?array {
    $raw = @file_get_contents($f);
    $n = $raw === false ? false : strpos($raw, "\n");
    $j = $n === false ? null : json_decode(substr($raw, $n + 1), true);
    return is_array($j) ? $j : null;
}
function note_write(string $f, array $d): void { @file_put_contents($f, GUARD . str_replace('<', '\\u003C', (string)json_encode($d)), LOCK_EX); }

/* ---- GitHub ---- */
function http_get(string $url, ?string $saveTo = null): string|bool {
    if (!function_exists('curl_init')) throw new RuntimeException('PHP on this server has no curl, so it cannot reach GitHub.');
    $ch = curl_init($url);
    $fh = $saveTo ? fopen($saveTo, 'wb') : null;
    curl_setopt_array($ch, [
        CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 5, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => $fh ? 120 : 20,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_USERAGENT => 'wealth-ledger-updater', CURLOPT_HTTPHEADER => ['Accept: application/vnd.github+json'],
        CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2,
    ] + ($fh ? [CURLOPT_FILE => $fh] : [CURLOPT_RETURNTRANSFER => true]));
    $res = curl_exec($ch);
    $ok = $res !== false && curl_getinfo($ch, CURLINFO_RESPONSE_CODE) === 200;
    curl_close($ch);
    if ($fh) return fclose($fh) && $ok;
    return $ok ? (string)$res : false;
}
function latest(array $cfg): array {
    $json = http_get('https://api.github.com/repos/' . $cfg['repo'] . '/releases/latest');
    $rel = $json ? json_decode((string)$json, true) : null;
    if (!is_array($rel) || empty($rel['tag_name'])) throw new RuntimeException('Could not read the latest release from GitHub. Try again in a few minutes.');
    $ver = ltrim((string)$rel['tag_name'], 'v');
    if (!preg_match('~^\d+\.\d+\.\d+$~', $ver)) throw new RuntimeException('Unexpected release tag.');
    $zip = $sha = null;
    $url = array_column($rel['assets'] ?? [], 'browser_download_url', 'name');
    foreach (["wealth-ledger-v$ver.zip", "portfolio-v$ver.zip"] as $n) { // the second is what releases up to 0.10 are called
        if (!$zip && isset($url[$n], $url["$n.sha256"])) { $zip = $url[$n]; $sha = $url["$n.sha256"]; }
    }
    if (!$zip || !$sha) throw new RuntimeException("Release $ver has no ZIP and checksum attached yet. They are added a few minutes after it is published.");
    return ['version' => $ver, 'zip' => $zip, 'sha' => $sha, 'at' => substr((string)($rel['published_at'] ?? ''), 0, 10), 'notes' => (string)($rel['body'] ?? '')];
}
/** The latest release, asked from GitHub at most once in CHECK_TTL seconds. */
function latest_cached(array $cfg, string $here): array {
    $f = $here . '/.update-check.php';
    $c = note_read($f);
    if ($c && ($c['repo'] ?? '') === $cfg['repo'] && ($c['time'] ?? 0) > time() - CHECK_TTL) return $c['rel'];
    $rel = latest($cfg);
    note_write($f, ['repo' => $cfg['repo'], 'time' => time(), 'rel' => $rel]);
    return $rel;
}

/* ---- files ---- */
function current_version(string $root): string {
    $j = json_decode((string)@file_get_contents($root . '/version.json'), true);
    return is_array($j) && isset($j['version']) ? (string)$j['version'] : '0.0.0';
}
function safe(string $n): bool { return $n !== '' && $n[0] !== '/' && !str_contains($n, '..') && !str_contains($n, "\0") && !str_contains($n, '\\') && !str_contains($n, ':'); }
function allowed(string $n): bool {
    if (!safe($n)) return false;
    if (in_array($n, ALLOWED, true)) return true;
    foreach (ALLOWED as $a) if (str_ends_with($a, '/') && str_starts_with($n, $a)) return !preg_match('~(^|/)\.|\.(php\d*|phtml|phar|pht|cgi|pl|py|sh|asp|aspx|jsp)(\.|$)~i', $n);
    return false;
}
/** Where a file of the ZIP belongs. The ZIP keeps sync.php at its root so older updaters accept it. */
function target(string $root, string $n): string { return $n === 'sync.php' ? "$root/server/sync.php" : "$root/$n"; }
/** The file names in a ZIP this updater manages; index.html and version.json last, so a page never asks for files that are not there yet. */
function names_in(ZipArchive $z): array {
    $names = [];
    for ($i = 0; $i < $z->numFiles; $i++) {
        $n = (string)$z->getNameIndex($i);
        if (!safe($n)) throw new RuntimeException('Unsafe path in the ZIP: ' . $n);
        if (substr($n, -1) !== '/' && allowed($n) && $n !== 'update.php') $names[] = $n; // anything it does not manage is skipped
    }
    $last = ['index.html' => 1, 'version.json' => 2];
    usort($names, fn($a, $b) => ($last[$a] ?? 0) <=> ($last[$b] ?? 0) ?: strcmp($a, $b));
    if (!in_array('index.html', $names, true)) throw new RuntimeException('This ZIP does not hold the app.');
    return $names;
}
function own_files(string $root): array {
    $out = [];
    foreach (OWN as $d) {
        if (!is_dir("$root/$d")) continue;
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator("$root/$d", FilesystemIterator::SKIP_DOTS)) as $f) {
            if ($f->isFile()) $out[] = str_replace('\\', '/', substr($f->getPathname(), strlen($root) + 1));
        }
    }
    return array_values(array_filter($out, 'allowed'));
}
function put_files(string $root, ZipArchive $z, array $names): void {
    foreach ($names as $n) {
        $dest = target($root, $n);
        if ($n === '.htaccess' && is_file($dest)) continue; // it may hold your own settings
        $d = dirname($dest);
        if (!is_dir($d) && !@mkdir($d, 0755, true) && !is_dir($d)) throw new RuntimeException('Could not create ' . dirname($n));
        $data = $z->getFromName($n);
        if ($data === false) throw new RuntimeException('Could not read ' . $n . ' from the ZIP.');
        if (@file_put_contents("$dest.new", $data) !== strlen($data) || !@rename("$dest.new", $dest)) {
            @unlink("$dest.new");
            throw new RuntimeException('Could not write ' . $n . '. Check that the site folder is writable and has free space.');
        }
    }
}
/** Saves the files that are about to change. Returns the path of the ZIP. */
function save_current(string $root, array $names, string $bk): string {
    if (!is_dir($bk) && !@mkdir($bk, 0750, true)) throw new RuntimeException('Could not create the backup folder. Nothing was changed.');
    if (!is_file("$bk/.htaccess")) @file_put_contents("$bk/.htaccess", "Require all denied\n");
    // the random part keeps the name from being guessed on servers that ignore .htaccess
    $file = $bk . '/before-' . current_version($root) . '-' . date('Ymd-His') . '-' . bin2hex(random_bytes(6)) . '.zip';
    $b = new ZipArchive();
    $ok = $b->open($file, ZipArchive::CREATE | ZipArchive::EXCL) === true;
    foreach (array_unique(array_merge($names, own_files($root))) as $n) {
        $f = target($root, $n);
        if ($ok && $n !== '.htaccess' && is_file($f)) $ok = $b->addFile($f, $n);
    }
    if (!$ok || !$b->close() || !is_file($file)) { @unlink($file); throw new RuntimeException('Could not save the current version first. Nothing was changed.'); }
    return $file;
}
function backups(string $bk): array {
    $l = glob($bk . '/before-*.zip') ?: [];
    usort($l, fn($a, $b) => filemtime($b) <=> filemtime($a));
    return $l;
}
function previous(string $bk, string $cur): ?array {
    foreach (backups($bk) as $f) if (preg_match('~before-(\d+\.\d+\.\d+)-~', $f, $m) && $m[1] !== $cur) return ['version' => $m[1], 'at' => filemtime($f), 'size' => filesize($f), 'file' => $f];
    return null;
}
/** Replaces the app's files with the ones in a ZIP. On a problem half way the saved files are put back. */
function replace_app(string $root, string $zip, string $bk): void {
    $z = new ZipArchive();
    if ($z->open($zip) !== true) throw new RuntimeException('Could not open the ZIP. Nothing was changed.');
    $names = names_in($z);
    $saved = save_current($root, $names, $bk);
    try {
        put_files($root, $z, $names);
    } catch (Throwable $e) {
        $b = new ZipArchive();
        if ($b->open($saved) === true) { try { put_files($root, $b, names_in($b)); } catch (Throwable $x) { throw new RuntimeException($e->getMessage() . ' Putting the old files back failed too: upload the release ZIP by hand.'); } }
        throw new RuntimeException($e->getMessage() . ' The old version was put back.');
    }
    $z->close();
    foreach (array_diff(own_files($root), $names) as $n) @unlink("$root/$n");
    foreach (array_slice(backups($bk), KEEP_BACKUPS) as $f) @unlink($f);
    if (function_exists('opcache_reset')) @opcache_reset();
}
function install(string $root, array $rel, string $bk): void {
    $tmp = tempnam(sys_get_temp_dir(), 'pf');
    try {
        if (!http_get($rel['zip'], $tmp)) throw new RuntimeException('The download failed. Nothing was changed.');
        $want = strtolower(substr(trim((string)http_get($rel['sha'])), 0, 64));
        if (!preg_match('~^[a-f0-9]{64}$~', $want) || !hash_equals($want, hash_file('sha256', $tmp))) throw new RuntimeException('Checksum mismatch. Nothing was changed.');
        replace_app($root, $tmp, $bk);
        self_install($root, $tmp);
    } finally {
        @unlink($tmp);
    }
    tidy($root);
}
/** Puts the release's updater (or, for a release without one, this file) in server/. Going back never replaces the updater. */
function self_install(string $root, string $zip): void {
    $z = new ZipArchive();
    $new = $z->open($zip) === true ? (string)$z->getFromName('update.php') : '';
    if (!str_starts_with($new, '<?php')) $new = (string)file_get_contents(__FILE__);
    $d = $root . '/server/update.php';
    if (@file_put_contents("$d.new", $new) === strlen($new)) rename("$d.new", $d);
}
function tidy(string $root): void { // moves the old root-level files into server/ and removes what is no longer needed
    $s = $root . '/server';
    if (is_dir("$root/sync-data") && !is_dir("$s/data")) @rename("$root/sync-data", "$s/data");
    if (is_dir("$root/.portfolio-backup") && !is_dir("$s/backup")) @rename("$root/.portfolio-backup", "$s/backup");
    if (is_file("$root/update.config.php") && !is_file("$s/update.config.php")) @rename("$root/update.config.php", "$s/update.config.php");
    foreach (['.update-fails.php', '.update-check.php', '.update.lock', 'update.config.example.php'] as $f) @unlink("$root/$f");
    if (is_file("$s/sync.php")) @unlink("$root/sync.php");
    if (is_file("$s/update.php") && realpath("$root/update.php") !== realpath("$s/update.php")) @unlink("$root/update.php");
}

/* ---- who may install ----
   The browser derives a token from the app passcode (the same one sync.php checks); its SHA-256 is compared with the one
   sync.php stored. A token from update.config.php is accepted too. */
function throttled(string $here, bool $failed = false): bool {
    $f = $here . '/.update-fails.php';
    $ip = $_SERVER['REMOTE_ADDR'] ?? '?';
    $from = time() - FAIL_WINDOW;
    $all = array_filter(array_map(fn($l) => array_values(array_filter((array)$l, fn($t) => $t > $from)), note_read($f) ?? []));
    if ($failed) { $all[$ip][] = time(); note_write($f, $all); }
    return count($all[$ip] ?? []) >= FAIL_MAX;
}
function may_install(string $tok, ?array $sync, string $cfgToken): bool {
    if ($sync && preg_match('/^[0-9a-f]{64}$/', $tok) && hash_equals((string)$sync['hash'], hash('sha256', $tok))) return true;
    return $cfgToken !== '' && hash_equals($cfgToken, $tok);
}

$configured = is_array($cfg) && strlen((string)($cfg['token'] ?? '')) >= 24 && !str_starts_with((string)$cfg['token'], 'CHANGE-ME') && !empty($cfg['repo']);
$cfg = ['token' => $configured ? (string)$cfg['token'] : '', 'repo' => is_array($cfg) && !empty($cfg['repo']) ? (string)$cfg['repo'] : DEFAULT_REPO];
$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
    || in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
if (!$https) page('<p>Use HTTPS.</p>', 400);
if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site' && $_SERVER['REQUEST_METHOD'] !== 'GET') page('<p>Not allowed from another site.</p>', 403);
if (!preg_match('~^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$~', $cfg['repo'])) page('<p>Invalid repo in config.</p>', 500);
$sync = note_read($dataDir . '/meta.php');
if (empty($sync['hash']) || empty($sync['asalt'])) $sync = null;

function run(string $do, string $root, string $here, string $bkDir, array $cfg): array {
    $lock = fopen($here . '/.update.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) throw new RuntimeException('An update is already running.');
    set_time_limit(300);
    ignore_user_abort(true);
    $cur = current_version($root);
    if ($do === 'back') {
        $p = previous($bkDir, $cur);
        if (!$p) throw new RuntimeException('There is no saved version to go back to.');
        $copy = tempnam(sys_get_temp_dir(), 'pf'); // the saved ZIP itself may be tidied away while it is used
        try {
            if (!copy($p['file'], $copy)) throw new RuntimeException('Could not read the saved version. Nothing was changed.');
            replace_app($root, $copy, $bkDir);
        } finally {
            @unlink($copy);
        }
        return ['ok' => true, 'version' => $p['version'], 'back' => true];
    }
    $rel = latest($cfg); // never the remembered answer when files are about to change
    if ($do === 'install' && !version_compare($rel['version'], $cur, '>')) return ['ok' => true, 'version' => $cur, 'note' => 'Already up to date.'];
    install($root, $rel, $bkDir); // tidy installs the current release again, into the server/ layout
    return ['ok' => true, 'version' => $rel['version'], 'tidy' => true];
}

/* ---- the Updates page in the app ---- */
if ($_SERVER['REQUEST_METHOD'] === 'POST' && ($_POST['api'] ?? '') === '1') {
    $do = (string)($_POST['do'] ?? 'check');
    try {
        if ($do === 'check') { // public release information only
            $cur = current_version($root);
            $rel = latest_cached($cfg, $here);
            $p = previous($bkDir, $cur);
            reply(['installed' => $cur, 'latest' => $rel['version'], 'newer' => version_compare($rel['version'], $cur, '>'), 'published' => $rel['at'],
                'notes' => mb_substr($rel['notes'], 0, 12000), 'repo' => $cfg['repo'], 'previous' => $p ? ['version' => $p['version'], 'at' => $p['at'], 'size' => $p['size']] : null,
                'layout' => $legacy ? 'legacy' : 'tidy', 'auth' => $sync ? 'passcode' : ($configured ? 'config' : 'none'), 'asalt' => $sync ? $sync['asalt'] : null]);
        }
        if (!in_array($do, ['install', 'tidy', 'back'], true)) reply(['error' => 'Unknown action.'], 400);
        if (!$sync && !$configured) reply(['error' => 'Installing is checked against your passcode, which this server learns when sync starts. Open the app, add or import something, let Sync run once, then try again.', 'needsync' => true], 403);
        if (throttled($here)) reply(['error' => 'Too many wrong attempts. Wait a few minutes.'], 429);
        if (!may_install((string)($_POST['token'] ?? ''), $sync, $cfg['token'])) { throttled($here, true); usleep(500000); reply(['error' => 'Wrong passcode.'], 403); }
        reply(run($do, $root, $here, $bkDir, $cfg));
    } catch (Throwable $e) {
        reply(['error' => $e->getMessage()], 500);
    }
}

/* ---- opened directly: a plain form for sites that use update.config.php ---- */
if (!$configured) page('<p>Open the app and use Settings, Updates and help. This page is only for sites with an <code>update.config.php</code> (see <code>update.config.example.php</code>).</p>', 503);
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    page('<p>Current version: <b>' . h(current_version($root)) . '</b></p><form method="post"><p><label>Update token<br><input type="password" name="token" autocomplete="off" required style="width:100%"></label></p><button name="do" value="check">Check for updates</button></form>');
}
if (throttled($here)) page('<p>Too many wrong attempts. Wait a few minutes.</p>', 429);
if (!may_install((string)($_POST['token'] ?? ''), null, $cfg['token'])) { throttled($here, true); usleep(500000); page('<p>Wrong token.</p>', 403); }
try {
    if (($_POST['do'] ?? '') === 'install') page('<p>Now on version <b>' . h(run('install', $root, $here, $bkDir, $cfg)['version']) . '</b>. Reload the app.</p>');
    $cur = current_version($root);
    $rel = latest_cached($cfg, $here);
    page('<p>Installed: <b>' . h($cur) . '</b><br>Latest: <b>' . h($rel['version']) . '</b></p>' . (version_compare($rel['version'], $cur, '>')
        ? '<pre>' . h(mb_substr($rel['notes'], 0, 3000)) . '</pre><form method="post"><p><label>Update token<br><input type="password" name="token" autocomplete="off" required style="width:100%"></label></p><button name="do" value="install">Install ' . h($rel['version']) . '</button></form>'
        : '<p>You are up to date.</p>'));
} catch (Throwable $e) {
    page('<p>Update failed: ' . h($e->getMessage()) . '</p>', 500);
}
