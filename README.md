<p align="center"><img src="assets/icon-512.png" width="96" alt="Wealth Ledger logo"></p>

<h1 align="center">Wealth Ledger</h1>
<p align="center"><b>A private money dashboard for Indian families.</b><br>
Upload bank and credit card statements, see where the money goes, track balances and investments.<br>
No tracking and no third parties. Your data is encrypted in your browser; syncing through your own hosting is optional.</p>

<p align="center"><img src="docs/screenshots/overview-light.png" alt="Overview" width="900"></p>

## Features

| | |
|---|---|
| **Import anything** | PDF (including password-protected), Excel, CSV/TSV, OFX/QFX. Mutual fund statements (CAMS and KFintech) and holdings files update Investments. |
| **Never double counts** | File fingerprint plus row-level matching skips duplicates, also between a PDF and a CSV of the same days. The import history lets you take any file back out. |
| **Shows what is missing** | Files with a balance column are checked row by row. A month-by-month map shows which statements are proven, missing or not imported yet. |
| **Pinpoint anything** | Search in plain words ("swiggy over 500 nov", "meera hdfc 1,250"). Every total opens the payments behind it. |
| **Add by hand** | Pick the person, the account or card, the amount and the currency. Edit, split, delete, undo. |
| **Several currencies** | Accounts, cards and purchases in any of the listed currencies, with totals in the one you choose. You type the rates, so nothing is requested from outside. |
| **Ten years and more** | IndexedDB storage, yearly roll-ups and FY ranges keep it fast with tens of thousands of rows. |
| **Family** | Members, accounts, credit cards with limits and utilisation, per-person views. |
| **Analytics** | Spending sprees, this month against your usual month, who spends on what, spending flow, income-to-spend Sankey, merchant treemap, daily calendar, year-by-month heatmap, year-over-year lines, savings rate, 3-month outlook, unusual payments, category growth. |
| **Investments** | Stocks, mutual funds, PPF, EPF, NPS, Sukanya Samriddhi, LIC, FDs, gold, with yearly returns (XIRR) and annual limit trackers. |
| **Tax** | Gains sold in a tax year, split into short and long term, and what counts towards the deduction limit. A help for your own return, not tax advice. |
| **Accounts** | What you have and owe today, per account and per family member, and your money over time. |
| **Bills** | Recurring payment detection and upcoming bills, transfer matching between your accounts. |
| **Vault** | Card, account, PAN, Aadhaar and policy numbers. Last four characters show, the rest after you click Reveal. One-click copy. |
| **Copy anything** | Every transaction can be copied; copy a whole filtered list for Excel or as CSV. |
| **Data safety** | Every save keeps a mirror copy, the previous version and a daily snapshot, and the app offers to restore them if the main copy goes missing. Another tab can never overwrite newer data. Persistent storage is requested; a banner appears if a save fails. Back up from Settings anyway. |
| **Updates** | The app shows what is new, installs a release onto your own site, and can go back to the version before. |
| **Themes** | Light, Dark, Total light and Total dark. |

<p align="center">
<img src="docs/screenshots/analytics-light.png" width="440" alt="Analytics trends">
<img src="docs/screenshots/analytics-categories.png" width="440" alt="Analytics categories">
<img src="docs/screenshots/analytics-sprees.png" width="440" alt="Spending sprees">
<img src="docs/screenshots/analytics-habits.png" width="440" alt="Analytics habits">
<img src="docs/screenshots/analytics-dark.png" width="440" alt="Dark mode">
</p>
<p align="center">
<img src="docs/screenshots/mobile-overview.png" width="220" alt="Mobile overview">
<img src="docs/screenshots/mobile-analytics.png" width="220" alt="Mobile analytics">
<img src="docs/screenshots/transactions.png" width="440" alt="Transactions">
<img src="docs/screenshots/accounts.png" width="440" alt="Accounts">
</p>

## Install on cPanel (shared hosting)

You need a domain with cPanel. About five minutes.

1. **Get the files.** Download `wealth-ledger-vX.Y.Z.zip` from the latest [release](../../releases). It already includes `.htaccess`. (Or run `./scripts/make-zip.sh` yourself.)
2. **Open File Manager** in cPanel and go to `public_html`. Create a folder, for example `finance`. (Use a subdomain's folder if you prefer `finance.yourdomain.com`.)
3. **Upload** the ZIP into that folder, then right-click it and choose **Extract**.
4. **Check the layout.** Directly inside the folder you should see `index.html`, `css/`, `js/`, `assets/`, `vendor/`. If there is an extra folder level, move the contents up.
5. **Security headers.** Copy `deploy/hosting/htaccess.txt` to `.htaccess` in the same folder (the ZIP from step 1 already has it). In File Manager settings turn on **Show Hidden Files** to see it. This adds a strict Content Security Policy, forces HTTPS and blocks search engines.
6. **HTTPS.** Open **SSL/TLS Status** and run AutoSSL for the domain. The passcode lock needs HTTPS.
7. **Visit** `https://yourdomain.com/finance/`.
8. **Protect it:**
   - In the app you choose a passcode on the first visit. Your data is encrypted with it on the device. Write down the recovery key it shows.
   - Optional, on the server: cPanel **Directory Privacy** to add a username and password to the folder.
   - Optional: Cloudflare Access (below).

To update later see [Releases and updates](#releases-and-updates). Your data lives in each browser, so it is untouched.

> The same steps are in the app under **Settings, Updates and help**.

### Optional: Cloudflare Access

Cloudflare is not required. If you want a login in front of the site: **Zero Trust, Access, Applications, Add an application, Self-hosted**, enter your hostname and path, then add a policy allowing only your email addresses. A proxied DNS record is enough; a tunnel is not needed for a static site.

## Other ways to host

Everything is static files, so any host works. Ready-made configs are in [`deploy/`](deploy).

| Option | How |
|---|---|
| **Open locally** | Double-click `index.html`. Try `samples/hdfc-style-statement.csv`. The passcode lock needs HTTPS or `localhost`. |
| **GitHub Pages** | Run the **Deploy to GitHub Pages** workflow (Actions tab). A public repo means a public site, so set a passcode and keep your data out of the repo. |
| **Netlify / Vercel** | Import the repo. Publish directory is the repo root. `deploy/hosting/netlify.toml` and `deploy/hosting/vercel.json` add headers. |
| **Cloudflare Pages** | Connect the repo, no build command, output directory `/`. |
| **Docker** | `docker compose -f deploy/hosting/docker-compose.yml up -d --build`, then open `http://localhost:8080`. |
| **nginx / Caddy** | Serve the folder. See `deploy/hosting/nginx.conf` and `deploy/hosting/Caddyfile`. |

## Releases and updates

Versions follow [semantic versioning](https://semver.org/) and every change is listed in [CHANGELOG.md](CHANGELOG.md). Each [release](../../releases) has a ready-to-upload `wealth-ledger-vX.Y.Z.zip` and its `.sha256`. (`portfolio-vX.Y.Z.zip` is the same file under its old name, for sites updated from before 0.11.)

**Updating a hosted site** (pick one):

| Method | Setup | What happens |
|---|---|---|
| **Manual** | none | Download the new ZIP from Releases, upload and extract over the old files in File Manager. |
| **Automatic over FTPS** | In the GitHub repo: Settings, Secrets and variables, Actions. Add secrets `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`; variables `DEPLOY_FTP=true` and `FTP_DIR` (for example `public_html/finance/`). Use a cPanel FTP account limited to that folder. | Publishing a release uploads it to your site. |
| **From the app** | The ZIP already holds `update.php` and `sync.php`. Use encrypted sync once, because the updater checks your passcode against it. Then open **Settings, Updates and help**. | Your server downloads the release from GitHub, checks its SHA-256, saves the old files in `server/backup/` and installs. If anything fails, the old version is put back. **Go back** returns to the version before. |

Your data lives in each browser and is never touched by an update. Open tabs notice a new version within seconds of loading (the app compares its version with the site's `version.json`, a same-origin request) and show a **Reload** prompt. **Settings, Updates and help, Check now** does it on demand.

**Publishing a release** (maintainers):

```bash
scripts/bump.sh 1.1.0                 # sets the version everywhere
# add a "## [1.1.0] - YYYY-MM-DD" section to CHANGELOG.md, then
git commit -am "Release 1.1.0" && git tag v1.1.0 && git push origin main --tags
```

The **Release** workflow checks that the tag, versions and changelog agree, runs the tests, builds the ZIP, publishes the release with the changelog section as its notes, and deploys over FTPS if enabled.

## Security and privacy

- **Local by default.** The app talks to no other site. If you add `sync.php` to your own hosting it stores one encrypted copy there, which the server cannot read; fonts and the PDF/Excel libraries are served from this folder (`vendor/`, checksums in `vendor/SHA256SUMS`).
- **Encryption at rest.** Data is always encrypted in IndexedDB with AES-256-GCM. The key comes from your passcode through PBKDF2 with SHA-256 (600,000 rounds). The passcode is never stored. If you forget it, the recovery key you wrote down is the only way back in, and it can open backup files on a new device if you switch that on. Without both, the data is lost.
- **Vault** values are masked on screen and need the passcode to exist; revealed values hide again after 15 seconds. Do not store CVVs or PINs.
- **Auto-lock** after inactivity; locking reloads the page so decrypted data leaves memory.
- **Strict CSP.** Only same-origin scripts, no inline scripts, no `eval`. All user text is escaped before display. Copied CSV/TSV is neutralised against spreadsheet formula injection.
- **Limits.** Anyone with your unlocked browser or a malicious browser extension can see what the page shows. A public site without a passcode keeps data in each visitor's own browser only, but the page itself is public.

## Development

```bash
npm install
npx playwright install chromium
npm run check       # unknown names, unused code, formatting
npm run format      # apply the formatting
npm test            # every test file, several at a time (some need php)
node tests/speed.js         # how fast it is with 30,000 payments
node tests/screenshots.js   # regenerate docs/screenshots
```

```
index.html        page shell
css/app.css       styles (themes, components, charts)
js/app/           the application, one file per area (docs/NOTES.md has the map)
js/engine.js      the rules about money (no page code, unit tested)
js/statement.js   PDF statement parser
js/theme.js       sets the theme before first paint
sw.js             keeps the app usable offline
version.json      current version (changes with every release)
CHANGELOG.md      release history, also shown in the app
vendor/           pdf.js, SheetJS, Inter and Geist Mono fonts (no CDN)
assets/           icons (made from icon.svg by scripts/make-icons.js)
samples/          example statements
deploy/hosting/   .htaccess, nginx, Caddy, Docker, Netlify, Vercel
deploy/php/       sync.php (encrypted sync), update.php (updater); on your host both live in server/
desktop/          Electron wrapper for Windows, Mac and Linux (see below)
scripts/          bump.sh, make-zip.sh, make-icons.js, and the checks CI runs
tests/            browser, parser, server and desktop tests (fictional data only)
docs/             NOTES.md (how it is built and why), screenshots/
CLAUDE.md         rules for working on this repo
.github/          CI, release, Pages, Dependabot, issue templates
```

CI runs the same checks, verifies vendored files, blocks addresses of other sites and unsafe patterns, scans the history for secrets and runs every test.

## Notes

Multi-account statements with Deposits / Withdrawals / Balance columns (tested on an ICICI annual statement layout) are reconciled against the running balance before import, and FDs and PPF in the file are added to Investments. ICICI's older "Detailed Statement" and other banks' tables with the usual headings are read the same way, but only trusted when their own balances add up. Everything else falls back to a generic line parser. PDF layouts vary a lot between banks. Always check the preview before importing. Scanned (image-only) PDFs cannot be read; use the Excel or CSV export from net banking instead.

## Credits

Icons: [Lucide](https://lucide.dev) (ISC License). Fonts: Inter by Rasmus Andersson and Geist Mono by Vercel (SIL Open Font License). PDF parsing by pdf.js (Mozilla). Spreadsheet parsing by SheetJS.

## Desktop app and installing

- **Install from the browser:** open the site and use **Install app** (Settings, General). On iPhone use Share, Add to Home Screen.
- **Desktop downloads** (Windows `.exe`, Mac `.dmg`, Linux `.AppImage`/`.deb`) are attached to every release. They are named `wealth-ledger-vX.Y.Z-windows-setup.exe`, `-windows-portable.exe`, `-mac-arm64.dmg`, `-mac-x64.dmg`, `-linux.AppImage` and `-linux.deb`. They show the same app in its own window, with the same encryption and no network of their own. They are not code signed, so Windows ("unknown publisher") and macOS ask you to confirm once. The desktop app keeps its own data: move it between the website and the desktop with a backup file, or use Sync after typing your own server address in Settings.
- **Build one yourself:** `cd desktop && npm install && npm start` (run) or `npm run dist` (installer in `desktop/dist`).

## Your server folder

A host that runs the updater and sync ends up with only the app next to `server/`:

```
index.html  sw.js  manifest.webmanifest  robots.txt  version.json  .htaccess
assets/  css/  js/  vendor/
server/   sync.php  update.php  data/ (encrypted copy)  backup/ (before each update)
```

Older sites with `sync.php` and `update.php` next to `index.html` keep working until you press **Tidy up** in Settings, Updates and help.
