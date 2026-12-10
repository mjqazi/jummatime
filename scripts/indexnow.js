#!/usr/bin/env node
// Tell IndexNow search engines (Bing, Yandex, Seznam, Naver and others)
// which jummatime.com pages changed between two commits, so they recrawl
// them soon instead of on their own schedule. Google does not use IndexNow.
//
//   node scripts/indexnow.js <before-sha> <after-sha>   pages changed in that range
//   node scripts/indexnow.js --all                       every indexable page
//   add --dry-run to print the list without sending it
//
// Only pages Google may index are sent (noindex pages are skipped), plus
// the sitemap. The key file at the site root proves the site is ours.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const HOST = 'jummatime.com';
const KEY = 'b404956309324da9a2ba6456d3086b3c';
const MAX_URLS = 10000; // IndexNow's limit per request

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const all = args.includes('--all');
const [before, after] = args.filter((a) => !a.startsWith('--'));

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();

let files;
if (all || !before || /^0+$/.test(before)) {
  files = git('ls-files', '*.html');
} else {
  files = git('diff', '--name-only', before, after || 'HEAD', '--', '*.html');
}
files = files.split(/\r?\n/).filter(Boolean);

const skip = /^(app|docs|scripts|data|\.github)\//;
const urls = new Set([`https://${HOST}/sitemap.xml`]);
for (const file of files) {
  if (skip.test(file) || file === '404.html') continue;
  const full = path.join(ROOT, file);
  if (!fs.existsSync(full)) continue;
  const html = fs.readFileSync(full, 'utf8');
  if (/<meta name="robots" content="[^"]*noindex/i.test(html)) continue;
  const urlPath = file.endsWith('index.html') ? file.slice(0, -'index.html'.length) : file;
  urls.add(`https://${HOST}/${urlPath}`);
}

const urlList = [...urls].slice(0, MAX_URLS);
console.log(`${urlList.length} URL(s) for IndexNow${dryRun ? ' (dry run)' : ''}`);
if (dryRun || urlList.length === 0) {
  urlList.slice(0, 20).forEach((u) => console.log('  ' + u));
  process.exit(0);
}

(async () => {
  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }),
  });
  const text = await res.text();
  console.log(`IndexNow answered HTTP ${res.status}${text ? ': ' + text.slice(0, 300) : ''}`);
  // 200 = accepted, 202 = accepted, key check pending.
  if (res.status !== 200 && res.status !== 202) process.exit(1);
})();
