<a id="readme-top"></a>

<p align="center"><img src="assets/icon-512.png" width="96" height="96" alt="Wealth Ledger logo"></p>

<h1 align="center">Wealth Ledger</h1>

<p align="center"><b>Your family's money, in one private place.</b><br>
Import bank, card and mutual fund statements. See what you have, where it goes, and what is missing.</p>

<p align="center">
<a href="../../releases/latest"><img src="https://img.shields.io/github/v/release/Jackpison/Wealth-Ledger?style=flat-square&label=release&color=3b6cf6&labelColor=14181f" alt="Latest release"></a>
<a href="../../actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Jackpison/Wealth-Ledger/ci.yml?branch=main&style=flat-square&label=tests&labelColor=14181f" alt="Tests"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/licence-GPL--3.0-3b6cf6?style=flat-square&labelColor=14181f" alt="GPL-3.0 licence"></a>
<img src="https://img.shields.io/badge/data-encrypted%20on%20your%20device-3b6cf6?style=flat-square&labelColor=14181f" alt="Data is encrypted on your device">
<img src="https://img.shields.io/badge/third%20parties-none-3b6cf6?style=flat-square&labelColor=14181f" alt="No third parties">
</p>

<p align="center">
<a href="../../releases/latest"><img src="https://img.shields.io/badge/Download-Latest%20Release-3b6cf6?style=for-the-badge&labelColor=14181f&logo=github&logoColor=white" alt="Download the latest release"></a>
</p>

<p align="center">
<a href="#why-wealth-ledger">Why</a> &nbsp;·&nbsp;
<a href="#features">Features</a> &nbsp;·&nbsp;
<a href="#screenshots">Screenshots</a> &nbsp;·&nbsp;
<a href="#install">Install</a> &nbsp;·&nbsp;
<a href="#updating">Updating</a> &nbsp;·&nbsp;
<a href="#privacy-and-security">Privacy</a> &nbsp;·&nbsp;
<a href="#faq">FAQ</a> &nbsp;·&nbsp;
<a href="#development">Development</a> &nbsp;·&nbsp;
<a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center"><img src="docs/screenshots/overview-light.png" alt="Overview: what was kept, spent and invested in three months, and the family's net worth" width="900"></p>

## Why Wealth Ledger

- **Private.** Statements are read inside your browser and stored encrypted with your passcode. The app talks to no other company.
- **Made for Indian families.** Lakhs and crores, financial years, UPI payees, PPF, NPS, Sukanya Samriddhi, FDs, and one view per person.
- **Honest numbers.** It checks files against their own running balance, shows which months are missing, and opens the payments behind every total.
- **Simple to run.** Plain files on any web host, or an app for Windows, Mac and Linux. No database.

## Features

| | |
|---|---|
| **Import** | PDF (also with a password), Excel, CSV and OFX from banks and cards. Mutual fund statements from CAMS and KFintech. |
| **Nothing twice, nothing lost** | The same payment from two files counts once. A month-by-month map shows what is proven, missing or not imported yet. Every import can be taken back out. |
| **Search** | Plain words: `swiggy over 500 nov`, `meera hdfc 1,250`. |
| **Add by hand** | Person, account or card, amount and currency. Or type `450 lunch meera axis` in the search box. |
| **Accounts and cards** | What each person has and owes, limits and due dates, and your money over time. |
| **Investments** | Funds, stocks, PPF, EPF, NPS, FDs, gold and more, with yearly returns and the limits for this financial year. |
| **Analytics** | Trends, categories, spending sprees, habits, years side by side, who spends on what. |
| **Tax** | Short and long term gains and deductions for one financial year. A help for your own return, not tax advice. |
| **Recurring** | Finds subscriptions, rent, EMIs and regular income, and what is due next. |
| **Several currencies** | Each account keeps its own. You type the rates, so nothing is requested from outside. |
| **Vault** | Account, PAN and policy numbers, masked until you press Reveal. |
| **Backup and sync** | Encrypted backup files, and an optional encrypted copy on your own hosting for your other devices. |

Four looks (Light, Dark, Total light, Total dark), a phone layout, and it opens without internet once installed.

## Screenshots

Every picture is the running app with a made-up family.

<table>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/analytics-categories.png" alt="A flow chart from income to each spending category" width="100%"><br><sub><b>Categories.</b> From income to where it went.</sub></td>
<td width="50%" valign="top"><img src="docs/screenshots/analytics-sprees.png" alt="A list of days with far more spending than normal" width="100%"><br><sub><b>Sprees.</b> Days far above your normal, and what they went on.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/transactions.png" alt="Transactions with one payment opened" width="100%"><br><sub><b>Transactions.</b> Search, filter, correct, split.</sub></td>
<td width="50%" valign="top"><img src="docs/screenshots/accounts.png" alt="Balances per account and per person" width="100%"><br><sub><b>Accounts.</b> Who has what, and how it grew.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/investments.png" alt="Investments by type and person" width="100%"><br><sub><b>Investments.</b> Worth now, put in, and what matures next.</sub></td>
<td width="50%" valign="top"><img src="docs/screenshots/analytics-habits.png" alt="A calendar of daily spending" width="100%"><br><sub><b>Habits.</b> A year of spending, day by day.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/overview-dark.png" alt="Overview in the dark look" width="100%"><br><sub><b>Dark.</b> One of four looks.</sub></td>
<td width="50%" valign="top"><img src="docs/screenshots/settings-updates.png" alt="The timeline of versions in Settings" width="100%"><br><sub><b>Updates.</b> What is new, one click to install, one to go back.</sub></td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/mobile-overview.png" alt="Overview on a phone" width="240">
&nbsp;&nbsp;<img src="docs/screenshots/mobile-analytics.png" alt="Analytics on a phone" width="240"></p>

<p align="right"><a href="#readme-top">↑ Back to top</a></p>

## Install

Pick one. On the first visit you choose a passcode and get a **recovery key: write it down**.

### On your own web hosting (cPanel)

1. Download `wealth-ledger-vX.Y.Z.zip` from the [latest release](../../releases/latest).
2. In cPanel open **File Manager**, go to `public_html` and make a folder, for example `finance`.
3. Upload the ZIP into it, right-click it and choose **Extract**. `index.html` must sit directly in that folder.
4. Open **SSL/TLS Status** and run AutoSSL. Browsers only allow encryption on `https://`.
5. Visit `https://yourdomain.com/finance/`.

The ZIP holds everything, including the security headers (`.htaccess`), sync and the updater. For a second lock in front of the site, add a password with cPanel's **Directory Privacy**.

### On your computer

Installers are added to every [release](../../releases/latest) a few minutes after it is published:

| System | File |
|---|---|
| Windows | `-windows-setup.exe`, or `-windows-portable.exe` without installing |
| Mac | `-mac-arm64.dmg` (Apple silicon) or `-mac-x64.dmg` (Intel) |
| Linux | `-linux.AppImage` or `-linux.deb` |

They are not code signed, so Windows and macOS ask you to confirm once. The desktop app keeps its own data. Move it with a backup file, or turn on sync and type your site's address in Settings, Backup and sync.

### On your phone

Open your site and use **Settings, General, Install app**. On an iPhone choose Share, then Add to Home Screen.

<details>
<summary><b>Other ways to host: Docker, nginx, Caddy, Netlify, Vercel, Pages</b></summary>
<br>

The app is plain files, so any host works. Sync and updating from the app need PHP; the rest does not.

| Option | How |
|---|---|
| **Docker** | `docker compose -f deploy/hosting/docker-compose.yml up -d --build`, then open `http://localhost:8080` |
| **nginx or Caddy** | Serve the folder with `deploy/hosting/nginx.conf` or `deploy/hosting/Caddyfile` |
| **Netlify or Vercel** | Import the repository and publish its root. Copy `netlify.toml` or `vercel.json` from `deploy/hosting/` to the root for the security headers |
| **Cloudflare Pages** | Connect the repository, no build command, output directory `/` |
| **GitHub Pages** | Run the **Deploy to GitHub Pages** workflow in the Actions tab |
| **Just try it** | Open `index.html` from your computer and import a file from `samples/` |

**Cloudflare Access** can put a login in front of the site: Zero Trust, Access, Applications, Add an application, Self-hosted. Enter your address and allow only your own email.

</details>

<p align="right"><a href="#readme-top">↑ Back to top</a></p>

## Updating

Updates replace the app, never your data.

| Way | How it works |
|---|---|
| **From the app** | **Settings, Updates and help, Update now**, then your passcode. Your server downloads the release, checks it, saves the old version and installs. If anything fails the old version is put back, and **Go back** returns to it later. Needs sync to be on, because the passcode is checked against it. |
| **By hand** | Extract the new ZIP over the old files. |
| **By itself** | Publishing a release in your own copy of this repository can upload it over FTPS. |

<details>
<summary><b>Set up uploads over FTPS</b></summary>
<br>

In your repository open Settings, Secrets and variables, Actions. Add the secrets `FTP_SERVER`, `FTP_USERNAME` and `FTP_PASSWORD`, and the variables `DEPLOY_FTP=true` and `FTP_DIR` (for example `public_html/finance/`). Use an FTP account that can only reach that folder.

</details>

<details>
<summary><b>Files on your server</b></summary>
<br>

```
index.html  sw.js  manifest.webmanifest  robots.txt  version.json  .htaccess
assets/  css/  js/  vendor/
server/   sync.php  update.php  data/ (encrypted copy)  backup/ (before each update)
```

On a first install `sync.php` and `update.php` sit next to `index.html`. The first update, or **Tidy up** in Settings, Updates and help, moves them into `server/`.

`portfolio-vX.Y.Z.zip` in the releases is the same ZIP under the app's old name, for sites that update from a version before 0.11.

</details>

## Privacy and security

- **Your data stays with you.** The app makes no requests to other sites; fonts and libraries come from its own folder. When you turn on update checks, your server asks GitHub for the newest version.
- **Always encrypted.** AES-256-GCM, with a key made from your passcode (PBKDF2, 600,000 rounds). The passcode is never stored.
- **Sync cannot read it either.** Your server only gets the encrypted copy.
- **Locks itself** when you are away, and slows down guessing.
- **Strict rules in the browser.** No inline scripts, no `eval`, and names from your files are never run as code.

**What it cannot protect against:** someone using your unlocked browser, or a harmful browser extension. Do not store CVVs or PINs in the Vault.

Found a problem? See [SECURITY.md](SECURITY.md).

## FAQ

**I forgot my passcode.** Use the recovery key on the lock screen. If you switched it on in Settings, Security, the key also opens backup files on a new device. Without the passcode and the key nobody can open the data.

**Which banks work?** Excel and CSV files from most banks. PDF layouts differ: ICICI's are tested most, others are read by their column headings and checked against their own balances. The app tells you when lines could not be read. Scanned PDFs do not work; use Excel or CSV from net banking.

**Why is some money not counted as income?** Money from someone the app does not know waits under "Received, not explained" until you sort it once. That way a friend paying you back does not look like a salary.

**My data is not in another browser.** Each browser keeps its own. Turn on sync, or move a backup file.

**Is it slow with many years?** No. It is tested with 30,000 payments over ten years.

## Development

Vanilla JavaScript and CSS, no build step. Read [docs/NOTES.md](docs/NOTES.md) for how it is built and why, and [CONTRIBUTING.md](CONTRIBUTING.md) for the ground rules. Never put real statements in an issue or a commit.

```bash
npm install
npx playwright install chromium
npm run check       # versions, safety rules, unknown names, unused code, formatting
npm test            # every test (some need php)
```

<details>
<summary><b>What is where</b></summary>
<br>

```
index.html        page shell
css/app.css       styles
js/app/           the application, one file per area
js/engine.js      the rules about money, unit tested
js/statement.js   PDF statement reader
sw.js             keeps the app usable offline
vendor/           pdf.js, SheetJS, fonts
assets/           icons, made from icon.svg
samples/          made-up statements
deploy/           hosting files, sync.php and update.php
desktop/          Electron app
scripts/          versions, ZIP, icons, checks
tests/            browser, parser, server and desktop tests
```

</details>

<details>
<summary><b>Publishing a release</b></summary>
<br>

Run `scripts/bump.sh X.Y.Z`, add a `## [X.Y.Z]` section to `CHANGELOG.md`, run the checks and tests, and push to `main`. Then publish a release with the tag `vX.Y.Z` on GitHub. The **Release** workflow tests again, builds the ZIP and the installers, and takes the notes from the changelog.

</details>

## Licence and credits

Wealth Ledger is free software under the [GPL-3.0](LICENSE). You may use, change and share it; if you pass on a changed version, share its code under the same licence.

The bundled parts keep their own licences: [pdf.js](https://mozilla.github.io/pdf.js/) by Mozilla and [SheetJS](https://sheetjs.com) (Apache-2.0), [Lucide](https://lucide.dev) icons (ISC), and the fonts [Inter](https://rsms.me/inter/) and [Geist Mono](https://vercel.com/font) (SIL OFL).

<p align="right"><a href="#readme-top">↑ Back to top</a></p>
