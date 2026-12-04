#!/usr/bin/env node
/* Jumma Time static build.
   - Generates /jumma-time/<slug>.html from data/cities.json
   - Injects the city grid + footer city list into pages that carry the markers
   - Regenerates sitemap.xml
   Run: npm ci --prefix app, then node scripts/build.js */
'use strict';

const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const { execFileSync } = require('child_process');
const appRequire = createRequire(path.join(__dirname, '..', 'app', 'package.json'));
const { JSDOM } = appRequire('jsdom');

const ROOT = path.join(__dirname, '..');
const SITE = 'https://jummatime.com';
const PLAY = 'https://play.google.com/store/apps/details?id=com.jummatime.android';
/* Official Google Play badges (self-hosted copies of play.google.com/intl/en_us/badges). */
const PLAY_BADGE_ALT = {"en":"Get it on Google Play","ar":"احصل عليه من Google Play","bn":"Google Play থেকে ডাউনলোড করুন","fa":"دریافت از Google Play","fr":"Disponible sur Google Play","hi":"Google Play पर पाएं","id":"Temukan di Google Play","ms":"Dapatkan di Google Play","tr":"Google Play'den alın","ur":"Google Play سے حاصل کریں"};
function playBadge(lang, where) {
  const l = PLAY_BADGE_ALT[lang] ? lang : 'en';
  return `<a class="play-badge" href="${PLAY}" data-play="${where}" target="_blank" rel="noopener"><img src="/assets/badges/google-play-${l}.png" width="166" height="64" alt="${PLAY_BADGE_ALT[l]}" decoding="async" /></a>`;
}
const WEBAPP = 'https://jummatime.com/app/';
const BRAND = 'Jumma Time';
const ORG_ID = `${SITE}/#organization`;
const WEBSITE_ID = `${SITE}/#website`;
const ICON = `${SITE}/assets/brand/jummatime-icon-512.png`;
const OG_IMAGE = `${SITE}/assets/brand/jummatime-og.png?v=3`;
const GA_MEASUREMENT_ID = 'G-W9QBC0PLVN';
const SITE_KEYWORDS = [
  'Jumma time',
  'Jummah time',
  'Juma time',
  'Friday prayer time',
  'Jummah near me',
  'Jumma near me',
  'masjid prayer times',
  'jamat times',
  'khutbah time',
  'Salat al-Jumuah'
];

const curatedCities = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'cities.json'), 'utf8'));
const priorityCitiesPath = path.join(ROOT, 'data', 'priority-cities.json');
const priorityCities = fs.existsSync(priorityCitiesPath)
  ? JSON.parse(fs.readFileSync(priorityCitiesPath, 'utf8'))
  : [];
const translatedLocales = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'locales.json'), 'utf8'));
const EN_LOCALE = {
  code: 'en',
  name: 'English',
  localName: 'English',
  dir: 'ltr',
  navNear: 'Jummah near me',
  navWhat: 'What time is Jummah',
  navTravel: 'Traveling',
  navMasjids: 'For masjids',
  getApp: 'Get the app',
  installApp: 'Install the free app',
  useWebApp: 'Use the web app',
  findButton: 'Find masjids near me',
  nextLabel: 'Next Jummah',
  thisFriday: 'This Friday',
  unitDays: 'days',
  unitHours: 'hrs',
  unitMinutes: 'min',
  unitSeconds: 'sec',
  statusOpening: 'Opening the masjid finder...',
  statusFinding: 'Finding masjids near you...',
  statusLocationOff: 'Location off — opening the masjid finder anyway.',
  skipLink: 'Skip to content',
  primaryNavLabel: 'Primary',
  homeAria: 'Jumma Time home',
  widgetNote: 'Countdown is to Friday midday — exact jamat time is set by each masjid.',
  footerFind: 'Find Jummah',
  footerCities: 'Cities',
  footerApp: 'App',
  footerText: 'Find Jumma and Jummah prayer times at the nearest masjid. Powered by the Takbeer Time community.',
  legal: 'A community project — free, no ads. Jumma and Jummah times are community-posted; always confirm with your local masjid.',
  quickAnswer: 'Quick answer',
  cityGridTitle: 'Jummah time by city',
  checkMasjids: 'Check masjids',
  bodyTitle: 'Why the exact masjid time matters',
  body: 'A map tells you where a masjid is, but not always when the khutbah starts. Jummah times move with Dhuhr, differ between masjids, and larger masjids may run more than one congregation.',
  cityTitle: 'Jumma / Jummah Time in {city}: Friday Prayer at Masjids | Jumma Time',
  cityDesc: 'Find Jumma and Jummah prayer times in {city}. Check nearby masjids, multiple Friday prayer sessions, and current jamat times.',
  cityH1: 'Jumma / Jummah time in {city}',
  cityLead: 'Need Jummah in {city} this Friday? Compare nearby masjids and community-posted Jumma and Jummah times.',
  cityQuick: 'Jumma in {city}, also spelled Jummah, is not one fixed city-wide time. Each masjid sets its own jamat time.',
  cityBody: '{city} is an important city for travel, work, and study. Use a masjid-level Jummah time rather than a generic estimate.',
  cityCheckTitle: 'How to check Jummah times in {city}',
  cityCheckBody: 'We do not have a source-verified masjid timetable on this page yet. Use JummaTime to compare nearby masjids and confirm before you leave.',
  citySourceNote: 'If you manage a masjid in {city}, publish its official Jummah time with a source link so it can be shown here.',
  cityFaqTitle: 'Jummah in {city} — quick answers',
  cityFaqQ1: 'What time is Jummah in {city}?',
  cityFaqA1: 'Jummah is prayed after midday on Friday, but the exact jamat time is set by each masjid.',
  cityFaqQ2: 'How do I find a masjid for Jummah in {city}?',
  cityFaqA2: 'Open JummaTime and allow location access to see nearby masjids with community-posted Jummah times.',
  cityMoreTitle: 'Jummah time in other cities'
};
const LOCALES = [EN_LOCALE].concat(translatedLocales);

const COUNTRY_CODES = {
  Afghanistan: 'AF',
  Algeria: 'DZ',
  Argentina: 'AR',
  Australia: 'AU',
  Austria: 'AT',
  Bahrain: 'BH',
  Bangladesh: 'BD',
  Belgium: 'BE',
  Brazil: 'BR',
  'Burkina Faso': 'BF',
  Cambodia: 'KH',
  Canada: 'CA',
  Chad: 'TD',
  Chile: 'CL',
  China: 'CN',
  Colombia: 'CO',
  "Cote d'Ivoire": 'CI',
  Denmark: 'DK',
  Djibouti: 'DJ',
  Ecuador: 'EC',
  Egypt: 'EG',
  Ethiopia: 'ET',
  France: 'FR',
  Germany: 'DE',
  Ghana: 'GH',
  Greece: 'GR',
  Guinea: 'GN',
  India: 'IN',
  Indonesia: 'ID',
  Iran: 'IR',
  Iraq: 'IQ',
  Italy: 'IT',
  Japan: 'JP',
  Jordan: 'JO',
  Kenya: 'KE',
  Kuwait: 'KW',
  Lebanon: 'LB',
  Libya: 'LY',
  Malaysia: 'MY',
  Maldives: 'MV',
  Mali: 'ML',
  Mauritania: 'MR',
  Mexico: 'MX',
  Morocco: 'MA',
  Myanmar: 'MM',
  Netherlands: 'NL',
  'New Zealand': 'NZ',
  Niger: 'NE',
  Nigeria: 'NG',
  Norway: 'NO',
  Oman: 'OM',
  Pakistan: 'PK',
  Palestine: 'PS',
  Panama: 'PA',
  Peru: 'PE',
  Philippines: 'PH',
  Poland: 'PL',
  Qatar: 'QA',
  Russia: 'RU',
  Rwanda: 'RW',
  'Saudi Arabia': 'SA',
  Senegal: 'SN',
  'Sierra Leone': 'SL',
  Singapore: 'SG',
  Somalia: 'SO',
  'South Africa': 'ZA',
  'South Korea': 'KR',
  Spain: 'ES',
  'Sri Lanka': 'LK',
  Sudan: 'SD',
  Sweden: 'SE',
  Switzerland: 'CH',
  Syria: 'SY',
  Taiwan: 'TW',
  Tanzania: 'TZ',
  Thailand: 'TH',
  'The Gambia': 'GM',
  Tunisia: 'TN',
  Turkiye: 'TR',
  Uganda: 'UG',
  Ukraine: 'UA',
  'United Arab Emirates': 'AE',
  'United Kingdom': 'GB',
  'United States': 'US',
  Venezuela: 'VE',
  Vietnam: 'VN',
  Yemen: 'YE'
};

const COUNTRY_NAME_OVERRIDES = {
  ar: {
    Somaliland: 'صوماليلاند'
  },
  bn: {
    Somaliland: 'সোমালিল্যান্ড'
  },
  fa: {
    Somaliland: 'سومالی‌لند'
  },
  hi: {
    Somaliland: 'सोमालीलैंड'
  },
  tr: {
    Somaliland: 'Somaliland'
  },
  ur: {
    Somaliland: 'صومالی لینڈ',
    'United Kingdom': 'برطانیہ',
    'United States': 'امریکہ'
  }
};

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function slugify(s) {
  return String(s)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeCity(c) {
  return Object.assign(
    {
      slug: slugify(c.name),
      timezone: 'local time',
      group: 'global',
      masjids: []
    },
    c
  );
}

function combineCities(primary, expanded) {
  const seen = new Set();
  const counts = new Map();
  return primary.concat(expanded).map(normalizeCity).filter((city, index) => {
    const key = city.slug;
    if (seen.has(key)) return false;
    if (index >= primary.length && (counts.get(city.country) || 0) >= 4) return false;
    seen.add(key);
    counts.set(city.country, (counts.get(city.country) || 0) + 1);
    return true;
  });
}

const cities = combineCities(curatedCities, priorityCities);

/* Merge in real Jummah times fetched from the Takbeer Time API
   (scripts/fetch-masjid-times.js -> data/city-masjid-times.json).
   When a city has fetched times they replace the curated name list,
   so the city page renders an actual times table instead of a stub. */
(() => {
  const p = path.join(ROOT, 'data', 'city-masjid-times.json');
  if (!fs.existsSync(p)) return;
  const times = JSON.parse(fs.readFileSync(p, 'utf8'));
  let merged = 0;
  let dropped = 0;
  // Clock time of midday runs from about 11:30 to 15:00 around the world, and
  // late second sessions exist, so anything from 11:30 to 16:00 is kept.
  const plausibleJummahTime = (t) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t).trim());
    if (!m) return false;
    const minutes = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    return minutes >= 11 * 60 + 30 && minutes <= 16 * 60;
  };
  const isPlaceholderName = (name) => {
    const n = String(name || '').trim();
    return n.length < 4 || /^(masjid|mosque)$/i.test(n) || /^mosque \(osm (way|node|relation) \d+\)$/i.test(n);
  };
  for (const city of cities) {
    if (!Array.isArray(times[city.slug])) continue;
    // The data is crowd-posted and now feeds the page's opening answer, so
    // drop what cannot be a Jummah time (Jummah follows midday; "20:00" is a
    // typo) and rows whose name is only a map-import placeholder.
    const usable = times[city.slug]
      .map((m) => {
        const kept = (m.jummahTimes || []).filter(plausibleJummahTime);
        dropped += (m.jummahTimes || []).length - kept.length;
        return Object.assign({}, m, { jummahTimes: kept });
      })
      .filter((m) => {
        const ok = m.jummahTimes.length > 0 && !isPlaceholderName(m.name);
        if (!ok && m.jummahTimes.length) dropped += m.jummahTimes.length;
        return ok;
      });
    if (usable.length) {
      city.masjids = usable;
      merged++;
    }
  }
  console.log(`  merged real Jummah times into ${merged} cities (${dropped} implausible or unnamed entries left out)`);
})();

const TOP_PAGE_PATHS = {
  home: '/',
  near: '/jumma-near-me.html',
  what: '/what-time-is-jumma.html',
  travel: '/jumma-while-traveling.html',
  masjid: '/jumma-in-masjid.html',
  forMasjids: '/for-masjids.html'
};

const LOCALIZED_PAGE_KEYS = ['home', 'near', 'what', 'travel', 'masjid', 'forMasjids'];

function fill(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (_, key) => (vars[key] == null ? '' : vars[key]));
}

function localizedCountryName(country, locale) {
  if (!locale || locale.code === 'en') return country;
  const override = COUNTRY_NAME_OVERRIDES[locale.code] && COUNTRY_NAME_OVERRIDES[locale.code][country];
  if (override) return override;
  const region = COUNTRY_CODES[country];
  if (!region || typeof Intl === 'undefined' || typeof Intl.DisplayNames !== 'function') return country;
  try {
    return new Intl.DisplayNames([locale.code], { type: 'region' }).of(region) || country;
  } catch (_) {
    return country;
  }
}

function cityVars(city, locale) {
  return {
    city: city.name,
    country: localizedCountryName(city.country, locale)
  };
}

function localizedPath(locale, englishPath) {
  if (locale.code === 'en') return englishPath;
  return englishPath === '/' ? `/${locale.code}/` : `/${locale.code}${englishPath}`;
}

function absoluteUrl(localPath) {
  return `${SITE}${localPath}`;
}

function topPath(pageKey, locale) {
  return localizedPath(locale, TOP_PAGE_PATHS[pageKey]);
}

function cityPath(city, locale) {
  return localizedPath(locale, `/jumma-time/${city.slug}.html`);
}

function topAlternates(pageKey) {
  const englishHref = absoluteUrl(topPath(pageKey, EN_LOCALE));
  return LOCALES.map((locale) => ({
    hreflang: locale.code,
    href: absoluteUrl(topPath(pageKey, locale))
  })).concat([{ hreflang: 'x-default', href: englishHref }]);
}

function cityAlternates(city) {
  const englishHref = absoluteUrl(cityPath(city, EN_LOCALE));
  return LOCALES.map((locale) => ({
    hreflang: locale.code,
    href: absoluteUrl(cityPath(city, locale))
  })).concat([{ hreflang: 'x-default', href: englishHref }]);
}

function localFilePath(localPath) {
  const clean = localPath === '/' ? 'index.html' : localPath.replace(/^\//, '');
  return path.join(ROOT, clean.endsWith('/') ? `${clean}index.html` : clean);
}

function ensureDirFor(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

const TODAY = new Date().toISOString().slice(0, 10);

// Date a source file last changed, for dateModified. File mtime is useless
// here: a fresh checkout stamps every file with today, so every page claimed
// to be modified on each build. Use the last commit date instead, or today
// when the file has uncommitted edits.
const sourceDateCache = new Map();
function fileDate(relPath) {
  if (sourceDateCache.has(relPath)) return sourceDateCache.get(relPath);
  let date = TODAY;
  try {
    const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (!git(['status', '--porcelain', '--', relPath])) {
      date = git(['log', '-1', '--format=%cs', '--', relPath]) || TODAY;
    }
  } catch (_) {
    const p = path.join(ROOT, relPath);
    if (fs.existsSync(p)) date = new Date(fs.statSync(p).mtimeMs).toISOString().slice(0, 10);
  }
  sourceDateCache.set(relPath, date);
  return date;
}

function latestDate(...dates) {
  return dates.filter(Boolean).sort().pop();
}

// "2026-05-14" -> "14 May 2026" for people; the ISO form stays in <time datetime>.
function humanDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${parseInt(m[3], 10)} ${months[parseInt(m[2], 10) - 1]} ${m[1]}`;
}

// Files written with new content this run; the sitemap uses it for lastmod.
const changedFiles = new Set();
const sameText = (a, b) => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n');

// Line endings are ignored in the comparison: on Windows git checks files out
// with CRLF, and without this every page counted as changed on every build.
function writeIfChanged(filePath, content) {
  if (fs.existsSync(filePath) && sameText(fs.readFileSync(filePath, 'utf8'), content)) return false;
  fs.writeFileSync(filePath, content);
  changedFiles.add(path.relative(ROOT, filePath).split(path.sep).join('/'));
  return true;
}

function organizationNode() {
  return {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: BRAND,
    url: `${SITE}/`,
    logo: {
      '@type': 'ImageObject',
      url: ICON,
      width: 512,
      height: 512
    },
    sameAs: [WEBAPP, PLAY]
  };
}

function websiteNode() {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: `${SITE}/`,
    name: BRAND,
    alternateName: ['JummaTime', 'Jummah Time', 'Juma Time', 'Find Jumma Near Me', 'Find Jummah Near Me'],
    description: 'Find community-posted Jumma, Jummah, and Friday prayer times at nearby masjids.',
    keywords: SITE_KEYWORDS.join(', '),
    inLanguage: 'en',
    availableLanguage: LOCALES.map((locale) => locale.code),
    publisher: { '@id': ORG_ID },
    hasPart: [
      { '@id': `${SITE}/#webpage` },
      { '@id': `${SITE}/jumma-near-me.html#webpage` },
      { '@id': `${SITE}/what-time-is-jumma.html#webpage` },
      { '@id': `${SITE}/jumma-while-traveling.html#webpage` },
      { '@id': `${SITE}/jumma-in-masjid.html#webpage` },
      { '@id': `${SITE}/for-masjids.html#webpage` }
    ]
  };
}

function appNode() {
  return {
    '@type': 'SoftwareApplication',
    '@id': `${SITE}/#app`,
    name: 'JummaTime',
    operatingSystem: 'Android',
    applicationCategory: 'LifestyleApplication',
    url: PLAY,
    description:
      'JummaTime helps travelers and local worshippers find nearby masjids with community-posted Jumma, Jummah, jamat, jamaat, and iqamah times.',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
  };
}

function imageNode(id) {
  return {
    '@type': 'ImageObject',
    '@id': id,
    url: OG_IMAGE,
    width: 1200,
    height: 630,
    caption: 'Jumma Time helps travelers find Friday prayer times at nearby masjids.'
  };
}

function breadcrumbNode(id, items) {
  return {
    '@type': 'BreadcrumbList',
    '@id': id,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.item
    }))
  };
}

function cityMasjidItemListNode(c, url) {
  const verified = verifiedMasjids(c);
  if (!verified.length) return null;
  return {
    '@type': 'ItemList',
    '@id': `${url}#masjid-times`,
    name: `Community-posted Jummah times in ${c.name}`,
    description: `Masjids in ${c.name}, ${c.country} with community-posted Jummah times surfaced by JummaTime.`,
    numberOfItems: verified.length,
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
    itemListElement: verified.map((m, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'Mosque',
        name: m.name,
        url: m.sourceUrl,
        address: {
          '@type': 'PostalAddress',
          addressLocality: c.name,
          addressCountry: c.country
        },
        subjectOf: {
          '@type': 'CreativeWork',
          name: `Jummah times for ${m.name}`,
          text: `${m.name} has community-posted Jummah time${m.jummahTimes.length > 1 ? 's' : ''}: ${masjidTimeText(m)}.`,
          ...(m.lastChecked ? { dateModified: m.lastChecked } : {})
        }
      }
    }))
  };
}

// JSON for a <script> block: escaping "<" stops a value containing "</script>"
// from closing the tag early.
function jsonForScript(value) {
  return JSON.stringify(value, null, 2).replace(/</g, '\\u003c');
}

function jsonld(nodes) {
  return {
    '@context': 'https://schema.org',
    '@graph': [organizationNode(), websiteNode(), appNode()].concat(nodes)
  };
}

function masjidName(m) {
  return typeof m === 'string' ? m : m.name;
}

// Data arrives as 24-hour "13:30"; the site reads as 12-hour everywhere
// else, so render "1:30 pm". Anything that is not HH:mm passes through.
function fmt12(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
  if (!m) return String(t || '');
  let h = parseInt(m[1], 10);
  if (h > 23) return String(t);
  const period = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${m[2]} ${period}`;
}

function masjidTimeText(m) {
  if (typeof m === 'string' || !Array.isArray(m.jummahTimes) || m.jummahTimes.length === 0) {
    return '';
  }
  return m.jummahTimes.map(fmt12).join(', ');
}

// The source feed can repeat a masjid (same name, same sessions). Keep the
// first occurrence so neither the hero strip nor the table shows a row twice.
function verifiedMasjids(c) {
  const seen = new Set();
  return c.masjids.filter((m) => {
    if (typeof m === 'string' || !masjidTimeText(m) || !m.sourceUrl) return false;
    const key = `${String(m.name).trim().toLowerCase()}|${masjidTimeText(m)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function masjidTimesTable(c, verified) {
  const rows = verified
    .map(
      (m) => `<tr>
            <th scope="row">${esc(m.name)}</th>
            <td><bdi dir="ltr">${esc(masjidTimeText(m))}</bdi></td>
            <td><a href="${esc(m.sourceUrl)}" target="_blank" rel="noopener">${esc(m.sourceLabel || 'Takbeer Time')}</a>${m.lastChecked ? ` <span class="source-note">checked ${esc(m.lastChecked)}</span>` : ''}</td>
          </tr>`
    )
    .join('\n          ');
  return `<div class="time-table-wrap">
          <table class="time-table">
            <thead>
              <tr>
                <th scope="col">Masjid</th>
                <th scope="col">Jummah time</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
          ${rows}
            </tbody>
          </table>
        </div>`;
}


// The searcher typed "jumma time <city>". Give them the times first: a
// strip of the first few verified masjids in the hero, with the checked
// date, and a jump to the full table. Cities without verified data get
// nothing here (no invented times) and keep the finder widget as the hero.
// Translated pages get the same strip: masjid names, times and a date need no
// translation, and the link reuses the locale's existing "check masjids" label.
function heroAnswerStrip(c, locale) {
  const verified = verifiedMasjids(c);
  if (!verified.length) return '';
  const top = verified.slice(0, 3);
  const checked = checkedDate(verified);
  const items = top
    .map((m) => `<li class="answer-strip__item"><span class="answer-strip__name">${esc(m.name)}</span><strong class="answer-strip__time"><bdi dir="ltr">${esc(masjidTimeText(m))}</bdi></strong></li>`)
    .join('\n            ');
  if (locale) {
    return `<div class="answer-strip" aria-label="${esc(fill(locale.cityH1, cityVars(c, locale)))}">
          <ul class="answer-strip__list">
            ${items}
          </ul>
          <p class="answer-strip__meta"><time datetime="${esc(checked)}">${esc(checked)}</time><a class="answer-strip__more" href="#masjids">${esc(locale.checkMasjids)}</a></p>
        </div>`;
  }
  const more = verified.length > top.length
    ? `<a class="answer-strip__more" href="#masjids">All ${verified.length} masjids</a>`
    : `<a class="answer-strip__more" href="#masjids">Details</a>`;
  return `<div class="answer-strip" aria-label="Jummah times in ${esc(c.name)}">
          <ul class="answer-strip__list">
            ${items}
          </ul>
          <p class="answer-strip__meta"><span>Community-posted · checked <time datetime="${esc(checked)}">${esc(humanDate(checked))}</time></span>${more}</p>
        </div>`;
}

// Most recent date any of the city's listed times was checked.
function checkedDate(verified) {
  return latestDate(...verified.map((m) => m.lastChecked)) || fileDate('data/city-masjid-times.json');
}

// Earliest and latest listed session, as 12-hour text, for a one-line answer.
function cityTimeRange(verified) {
  const all = verified
    .flatMap((m) => m.jummahTimes)
    .filter((t) => /^\d{1,2}:\d{2}$/.test(String(t).trim()))
    .map((t) => String(t).trim().padStart(5, '0'))
    .sort();
  if (!all.length) return null;
  return { first: fmt12(all[0]), last: fmt12(all[all.length - 1]), single: all[0] === all[all.length - 1] };
}

// The search result is where "jummah time in <city>" gets answered first, so
// the title leads with that phrase and stays within about 60 characters.
function cityTitle(c) {
  const full = `Jummah Time in ${c.name} – Jumma & Friday Prayer Times`;
  return full.length <= 60 ? full : `Jummah Time in ${c.name} – Friday Prayer Times`;
}

// Cities with listed times put the times in the description; the rest say
// plainly what the page offers. Never longer than 160 characters.
function cityDescription(c) {
  const verified = verifiedMasjids(c);
  if (!verified.length) {
    const tail = 'most masjids pray between 12:30 and 2:00 pm. Find the exact Jumma time at masjids near you, free.';
    const withCountry = `Jummah (Friday prayer) time in ${c.name}, ${c.country}: ${tail}`;
    return withCountry.length <= 160 ? withCountry : `Jummah (Friday prayer) time in ${c.name}: ${tail}`;
  }
  const count = verified.length === 1 ? '1 masjid' : `${verified.length} masjids`;
  const tail = ` ${count} with community-posted Friday prayer times, checked ${humanDate(checkedDate(verified))}.`;
  let text = `Jummah times in ${c.name}: ${verified[0].name} ${masjidTimeText(verified[0])}`;
  for (const m of verified.slice(1)) {
    const next = `${text}; ${m.name} ${masjidTimeText(m)}`;
    if (next.length + 1 + tail.length > 160) break;
    text = next;
  }
  const out = `${text}.${tail}`;
  return out.length <= 160 ? out : `Jummah times in ${c.name}:${tail}`;
}

// One source for the FAQ, used for both the visible section and the JSON-LD
// so the two can never drift apart.
function cityFaq(c) {
  const verified = verifiedMasjids(c);
  const tz = c.timezone && c.timezone !== 'local time' ? ` (${c.timezone})` : '';
  let first;
  if (verified.length) {
    const listed = verified.slice(0, 5).map((m) => `${m.name} at ${masjidTimeText(m)}`).join('; ');
    first = `Community-posted Jummah times in ${c.name}: ${listed}. These were last checked on ${humanDate(checkedDate(verified))}. Each masjid sets its own time and it shifts through the year with Dhuhr${tz}, so confirm with the masjid before you set out.`;
  } else {
    first = `Jumma, also spelled Jummah, is prayed after midday on Friday in ${c.name}, replacing the Dhuhr prayer. Most masjids hold it between 12:30 pm and 2:00 pm, but the exact jamat time is set by each masjid and shifts through the year with Dhuhr${tz}. Use the Find masjids near me button or the free JummaTime app for the current time at a masjid near you.`;
  }
  return [
    { q: `What time is Jumma or Jummah in ${c.name}?`, a: first },
    {
      q: `How do I find a masjid for Jummah in ${c.name}?`,
      a: `Open JummaTime on the web or install the free Android app, allow location access, and open the masjid map. It shows masjids near you in ${c.name} with current Jumma, Jummah, and jamat times posted by local timekeepers.`
    },
    {
      q: `Do masjids in ${c.name} hold more than one Jummah?`,
      a: 'Many larger masjids do, especially in busy areas, to fit working congregations. JummaTime lists each Jummah session and its start time so you can pick the one you can reach.'
    }
  ];
}

// Opening paragraph under the hero. With listed times it states them; without,
// it gives the usual window and never a made-up time.
function cityQuickAnswer(c) {
  const verified = verifiedMasjids(c);
  const range = verified.length ? cityTimeRange(verified) : null;
  if (!range) {
    return `<strong>Jumma in ${esc(c.name)}</strong>, also spelled <strong>Jummah</strong>, is not one fixed city-wide time. It is prayed after Dhuhr,
            and each masjid sets its own jamat time, often between <strong>12:30 PM and 2:00 PM</strong>.
            To find the current <strong>Jummah time near you in ${esc(c.name)}</strong>, tap “Find masjids near me”
            or install the free <strong>JummaTime</strong> app.`;
  }
  const count = verified.length === 1 ? 'the 1 masjid' : `the ${verified.length} masjids`;
  const when = range.single
    ? `at <strong>${esc(range.first)}</strong>`
    : `between <strong>${esc(range.first)}</strong> and <strong>${esc(range.last)}</strong>`;
  return `<strong>Jummah in ${esc(c.name)}</strong>, also spelled <strong>Jumma</strong>, starts ${when} at ${count} listed
            <a href="#masjids">below</a>, for example <strong>${esc(verified[0].name)} at ${esc(masjidTimeText(verified[0]))}</strong>.
            Times are community-posted and were last checked on ${esc(humanDate(checkedDate(verified)))}. There is no single city-wide time:
            each masjid sets its own, and it moves with Dhuhr through the year. For masjids near you, tap “Find masjids near me”
            or install the free <strong>JummaTime</strong> app.`;
}

// Other cities in the same country: the closest thing a visitor is likely to
// want next, and a tighter set of internal links than the full city list.
function sameCountryCities(c) {
  return cities.filter((other) => other.country === c.country && other.slug !== c.slug);
}

function relatedCitiesSection(c) {
  const related = sameCountryCities(c);
  if (!related.length) return '';
  const links = related
    .map((o) => `<a class="city-link" href="/jumma-time/${o.slug}.html">Jummah time in ${esc(o.name)} <span>${esc(o.country)}</span></a>`)
    .join('');
  return `<section class="section-tight">
      <div class="wrap">
        <p class="eyebrow">${esc(c.country)}</p>
        <h2>More Jummah times: ${esc(c.country)}</h2>
        <div class="city-grid" style="margin-top:1.2rem">${links}</div>
      </div>
    </section>

    `;
}

function cityMasjidSection(c) {
  const verified = verifiedMasjids(c);
  if (verified.length > 0) {
    return `<h2>Jummah times at masjids in ${esc(c.name)}</h2>
        <p>These Jummah times are posted by the local community in <strong>JummaTime</strong>. They are a
        starting point, not a guarantee — schedules shift with the season and for holidays, so confirm with the
        masjid before you set out. Open the app to see every masjid near your exact location, with reminders.</p>
        ${masjidTimesTable(c, verified)}
        <p class="source-note">
          Times last checked ${esc(verified[0].lastChecked || fileDate('data/city-masjid-times.json'))}.
          Run a masjid in ${esc(c.name)}? Keep your Jummah time accurate for everyone by updating it in JummaTime.
        </p>`;
  }

  const masjidList = c.masjids.map((m) => `<li>${esc(masjidName(m))}</li>`).join('\n            ');
  if (!masjidList) {
    return `<h2>Find Jummah in ${esc(c.name)} with JummaTime</h2>
        <p>
          <strong>JummaTime</strong> is built for exactly this moment. Open the free app, allow location,
          and see masjids around you in ${esc(c.name)} with Jummah and jamat times posted by the people who
          actually pray there — plus reminders so you reach the masjid before the khutbah and first takbeer.
        </p>
        <p class="source-note">
          Run a masjid in ${esc(c.name)}? Publish your official Jummah time in JummaTime so every traveler
          and new resident sees the correct time.
        </p>`;
  }

  return `<h2>Masjids to check in ${esc(c.name)} — and the fastest way to confirm</h2>
        <p>
          These well-known masjids are a starting point. For the exact, current Jummah time — and every other
          masjid near you — open <strong>JummaTime</strong>: it shows community-posted Jummah and jamat times
          for masjids across ${esc(c.name)}, with reminders so you never miss the first takbeer.
        </p>
        <ul>
            ${masjidList}
        </ul>
        <p class="source-note">
          Run one of these masjids? Publish your official Jummah time in JummaTime and keep your community
          and every visitor on time.
        </p>`;
}

const groupCopy = {
  global: {
    blurb: (c) =>
      `${c.name} is one of the world's major urban centers, with Friday travel, work, study, and airport schedules often making Jummah planning time-sensitive. Masjid times can vary by neighborhood and season, so check a masjid-level Jummah time before setting out.`,
    tip: (c) =>
      `In a large city like ${c.name}, choose a masjid close to where you will actually be at khutbah time, not just the first search result across town.`
  },
  'muslim-majority': {
    blurb: (c) =>
      `${c.name} is a major city in a Muslim-majority country, so Jummah options are usually widespread across central districts, residential neighborhoods, universities, and transport corridors. The important detail is still the specific masjid's session time, especially where large mosques run more than one congregation.`,
    tip: (c) =>
      `Expect busy crowds around central masjids in ${c.name}; check the session time early and give yourself extra time before the khutbah.`
  },
  gulf: {
    blurb: (c) =>
      `${c.name} is a Gulf travel and work hub where Jummah is often planned around office schedules, malls, hotels, and fast-moving traffic. Friday prayer may be easy to find, but the exact start time still differs by masjid and area.`,
    tip: (c) =>
      `If you are visiting ${c.name} for work or transit, pick a masjid near your hotel, office, or terminal before Friday traffic builds.`
  },
  'south-asia': {
    blurb: (c) =>
      `${c.name} has a large Muslim community and many Friday prayer options across dense neighborhoods, markets, campuses, and transport hubs. Crowds can be heavy, and nearby masjids may hold different Jummah session times.`,
    tip: (c) =>
      `For ${c.name}, check the masjid's own Jummah session and leave early; short distances can still take time around Friday crowds.`
  },
  'southeast-asia': {
    blurb: (c) =>
      `${c.name} is a major Southeast Asian city where Jummah may be listed as Jummah, Jumu'ah, or Jumaat depending on local usage. Large mosques and central musallas can fill quickly, so masjid-level timing matters.`,
    tip: (c) =>
      `Search both Jummah and Jumaat when checking local notices in ${c.name}, then confirm the exact masjid time before setting out.`
  },
  africa: {
    blurb: (c) =>
      `${c.name} is a major African city with Jummah options spread across central districts, markets, universities, and residential areas. Friday prayer times can differ between nearby masjids, especially where communities hold multiple sessions.`,
    tip: (c) =>
      `In ${c.name}, choose a masjid by both time and route; traffic and neighborhood distance can matter as much as the listed start time.`
  },
  europe: {
    blurb: (c) =>
      `${c.name} has Muslim communities spread across the city and surrounding suburbs, so Jummah may be held in purpose-built masjids, Islamic centres, rented halls, or campus prayer spaces. Multiple Friday sessions are common in busy areas.`,
    tip: (c) =>
      `In ${c.name}, do not rely on a generic prayer timetable alone; verify the specific masjid or Islamic centre's Jummah session.`
  },
  'north-america': {
    blurb: (c) =>
      `${c.name} has Jummah options across city centers, suburbs, universities, and workplace musallas. Because commutes can be long and masjids often run multiple sessions, the exact jamat time matters more than the nearest pin on a map.`,
    tip: (c) =>
      `For ${c.name}, compare both drive time and session time so you do not arrive after the khutbah has started.`
  },
  'east-asia': {
    blurb: (c) =>
      `${c.name} is a major destination for work, study, tourism, and transit, with Jummah options often concentrated around central mosques, embassies, universities, and international neighborhoods.`,
    tip: (c) =>
      `In ${c.name}, check Jummah before Friday morning if possible; options may be fewer and farther apart than in Muslim-majority cities.`
  },
  'latin-america': {
    blurb: (c) =>
      `${c.name} has Muslim communities and Islamic centres that serve locals, students, business travelers, and visitors. Jummah options may be more spread out than in Muslim-majority cities, so planning ahead matters.`,
    tip: (c) =>
      `For ${c.name}, confirm both the masjid location and Jummah start time before you travel across the city.`
  }
};

function cityBlurb(c) {
  if (c.blurb) return c.blurb;
  return (groupCopy[c.group] || groupCopy.global).blurb(c);
}

function cityTip(c) {
  if (c.tip) return c.tip;
  return (groupCopy[c.group] || groupCopy.global).tip(c);
}

function ogLocale(lang) {
  return (
    {
      en: 'en_US',
      ar: 'ar_AR',
      bn: 'bn_BD',
      fa: 'fa_IR',
      fr: 'fr_FR',
      hi: 'hi_IN',
      id: 'id_ID',
      ms: 'ms_MY',
      tr: 'tr_TR',
      ur: 'ur_PK'
    }[lang] || 'en_US'
  );
}

/* ---------- shared fragments ---------- */
function googleAnalyticsTag() {
  return `  <!-- Google tag (gtag.js) -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());

    gtag('config', '${GA_MEASUREMENT_ID}');
  </script>`;
}

// Web fonts load without blocking the first paint: the stylesheet is fetched
// as "print" and switched on when it arrives, and text shows in the fallback
// font until then (the font CSS already asks for display=swap).
const FONT_LINK_RE = /  <link href="(https:\/\/fonts\.googleapis\.com\/css2\?family=Cormorant\+Garamond[^"]+)" rel="stylesheet" \/>/;
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,400;1,500&family=Inter+Tight:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap';
function fontLinks(css) {
  const href = (css || FONT_CSS).replace(/&(?!amp;)/g, '&amp;');
  return [
    '  <link rel="preload" as="style" href="' + href + '" />',
    '  <link rel="stylesheet" href="' + href + '" media="print" onload="this.media=\'all\'" />',
    '  <noscript><link rel="stylesheet" href="' + href + '" /></noscript>'
  ].join('\n');
}

// Hand-written pages carry the old blocking font link; swap it at build time,
// keeping whichever font list the page asked for.
function injectFontLinks(html) {
  return html.replace(FONT_LINK_RE, (_, css) => fontLinks(css));
}

function head(opts) {
  const lang = opts.lang || 'en';
  const dir = opts.dir ? ` dir="${opts.dir}"` : '';
  const alternates =
    opts.alternates ||
    [
      { hreflang: 'en', href: opts.url },
      { hreflang: 'x-default', href: opts.url }
    ];
  const alternateLinks = alternates
    .map((a) => `  <link rel="alternate" hreflang="${a.hreflang}" href="${a.href}" />`)
    .join('\n');
  return `<!doctype html>
<html lang="${lang}"${dir}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#0F2A1E" />
  <title>${esc(opts.title)}</title>
  <meta name="description" content="${esc(opts.description)}" />
  <meta name="robots" content="index,follow,max-image-preview:large" />
  <meta name="author" content="${BRAND}" />
  <link rel="canonical" href="${opts.url}" />
${alternateLinks}
  <link rel="icon" href="/favicon.ico?v=3" sizes="48x48" />
  <link rel="icon" type="image/svg+xml" href="/assets/brand/jummatime-icon.svg?v=3" />
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/brand/favicon-32x32.png?v=3" />
  <link rel="icon" type="image/png" sizes="192x192" href="/assets/brand/jummatime-icon-192.png?v=3" />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/brand/apple-touch-icon.png?v=3" />
  <link rel="manifest" href="/site.webmanifest" />
  <meta name="application-name" content="Jumma Time" />
  <meta name="google-play-app" content="app-id=com.jummatime.android" />
  <meta property="og:locale" content="${ogLocale(lang)}" />
  <meta property="og:type" content="${opts.ogType || 'website'}" />
  <meta property="og:site_name" content="${BRAND}" />
  <meta property="og:title" content="${esc(opts.title)}" />
  <meta property="og:description" content="${esc(opts.description)}" />
  <meta property="og:url" content="${opts.url}" />
  <meta property="og:image" content="${OG_IMAGE}" />
  <meta property="og:image:secure_url" content="${OG_IMAGE}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="Jumma Time helps travelers find Friday prayer times at nearby masjids." />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(opts.title)}" />
  <meta name="twitter:description" content="${esc(opts.description)}" />
  <meta name="twitter:image" content="${OG_IMAGE}" />
  <meta name="twitter:image:alt" content="Jumma Time helps travelers find Friday prayer times at nearby masjids." />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
${fontLinks()}
  <link rel="stylesheet" href="/css/jummatime.css?v=3" />
  <script src="/js/jummatime.js" defer></script>
${googleAnalyticsTag()}
  <script type="application/ld+json">
${jsonForScript(opts.jsonld)}
  </script>
</head>`;
}

const HEADER = `<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="site-header__in">
      <a class="brand" href="/" aria-label="Jumma Time home">
        <span class="brand__mark" aria-hidden="true"><img src="/assets/brand/jummatime-icon.svg?v=3" width="32" height="32" alt="" decoding="async" /></span>
        <span class="brand__name">Jumma Time</span>
      </a>
      <nav class="site-nav" aria-label="Primary">
        <a href="/jumma-near-me.html">Jummah near me</a>
        <a href="/what-time-is-jumma.html">What time is Jummah</a>
        <a href="/jumma-while-traveling.html">Traveling</a>
        <a href="/for-masjids.html">For masjids</a>
        <a class="site-nav__cta" href="${PLAY}" data-play="nav" target="_blank" rel="noopener">Get the app</a>
      </nav>
    </div>
  </header>`;

function widget() {
  return `<aside class="jw" data-jummah-widget aria-label="Next Jummah countdown and masjid finder">
          <span class="jw__label">Next Jummah</span>
          <p class="jw__date" data-jw-date>This Friday</p>
          <div class="jw__clock" role="timer" aria-live="off">
            <span class="jw__unit"><span class="jw__num" data-jw="days">0</span><span class="jw__cap">days</span></span>
            <span class="jw__unit"><span class="jw__num" data-jw="hours">00</span><span class="jw__cap">hrs</span></span>
            <span class="jw__unit"><span class="jw__num" data-jw="mins">00</span><span class="jw__cap">min</span></span>
            <span class="jw__unit"><span class="jw__num" data-jw="secs">00</span><span class="jw__cap">sec</span></span>
          </div>
          <button class="btn btn--brass" type="button" data-jw-geo>Find masjids near me</button>
          <p class="jw__geo-status" data-jw-status></p>
          <p class="jw__note">Countdown is to Friday midday — exact jamat time is set by each masjid. Confirm it in the app.</p>
        </aside>`;
}

function footer() {
  return `  <footer class="site-footer">
    <div class="wrap site-footer__grid">
      <div>
        <a class="brand" href="/" aria-label="Jumma Time home">
          <span class="brand__name">Jumma Time</span>
        </a>
        <p style="font-size:0.9rem;max-width:34ch;margin-top:0.4rem">
          Find Friday prayer times at the nearest masjid. Powered by the Takbeer Time community.
        </p>
      </div>
      <div>
        <h4>Find Jummah</h4>
        <a href="/jumma-near-me.html">Jummah near me</a>
        <a href="/what-time-is-jumma.html">What time is Jummah</a>
        <a href="/jumma-while-traveling.html">Jummah while traveling</a>
        <a href="/jumma-in-masjid.html">Jummah in the masjid</a>
      </div>
      <div>
        <h4>Cities</h4>
        <div id="footer-cities"><!--FOOTERCITIES--><!--/FOOTERCITIES--></div>
      </div>
      <div>
        <h4>App</h4>
        <a href="${PLAY}" data-play="footer-link" target="_blank" rel="noopener">Install on Android</a>
        <a href="${WEBAPP}" target="_blank" rel="noopener">Use the web app</a>
        <a href="/for-masjids.html">For masjids &amp; timekeepers</a>
      </div>
    </div>
    <div class="wrap site-footer__legal">
      <p>&copy; 2026 Jumma Time. A community project — free, no ads, sadaqah fi sabilillah. Jumma times are community-posted; always confirm with your local masjid.</p>
    </div>
  </footer>
</body>
</html>`;
}

function localizedHeader(locale, activeKey) {
  const nav = [
    ['near', locale.navNear],
    ['what', locale.navWhat],
    ['travel', locale.navTravel],
    ['forMasjids', locale.navMasjids]
  ]
    .map(([key, label]) => `<a href="${topPath(key, locale)}"${activeKey === key ? ' aria-current="page"' : ''}>${esc(label)}</a>`)
    .join('\n        ');

  return `<body>
  <a class="skip-link" href="#main">${esc(locale.skipLink || EN_LOCALE.skipLink)}</a>
  <header class="site-header">
    <div class="site-header__in">
      <a class="brand" href="${topPath('home', locale)}" aria-label="${esc(locale.homeAria || EN_LOCALE.homeAria)}">
        <span class="brand__mark" aria-hidden="true"><img src="/assets/brand/jummatime-icon.svg?v=3" width="32" height="32" alt="" decoding="async" /></span>
        <span class="brand__name">Jumma Time</span>
      </a>
      <nav class="site-nav" aria-label="${esc(locale.primaryNavLabel || EN_LOCALE.primaryNavLabel)}">
        ${nav}
        <a class="site-nav__cta" href="${PLAY}" data-play="nav-${locale.code}" target="_blank" rel="noopener">${esc(locale.getApp)}</a>
      </nav>
    </div>
  </header>`;
}

function localizedWidget(locale) {
  return `<aside class="jw" data-jummah-widget data-jw-locale="${esc(locale.code)}" data-jw-status-opening="${esc(locale.statusOpening || EN_LOCALE.statusOpening)}" data-jw-status-finding="${esc(locale.statusFinding || EN_LOCALE.statusFinding)}" data-jw-status-location-off="${esc(locale.statusLocationOff || EN_LOCALE.statusLocationOff)}" aria-label="${esc(locale.nextLabel)}">
          <span class="jw__label">${esc(locale.nextLabel)}</span>
          <p class="jw__date" data-jw-date>${esc(locale.thisFriday || EN_LOCALE.thisFriday)}</p>
          <div class="jw__clock" role="timer" aria-live="off">
            <span class="jw__unit"><span class="jw__num" data-jw="days">0</span><span class="jw__cap">${esc(locale.unitDays || EN_LOCALE.unitDays)}</span></span>
            <span class="jw__unit"><span class="jw__num" data-jw="hours">00</span><span class="jw__cap">${esc(locale.unitHours || EN_LOCALE.unitHours)}</span></span>
            <span class="jw__unit"><span class="jw__num" data-jw="mins">00</span><span class="jw__cap">${esc(locale.unitMinutes || EN_LOCALE.unitMinutes)}</span></span>
            <span class="jw__unit"><span class="jw__num" data-jw="secs">00</span><span class="jw__cap">${esc(locale.unitSeconds || EN_LOCALE.unitSeconds)}</span></span>
          </div>
          <button class="btn btn--brass" type="button" data-jw-geo>${esc(locale.findButton)}</button>
          <p class="jw__geo-status" data-jw-status></p>
          <p class="jw__note">${esc(locale.widgetNote)}</p>
        </aside>`;
}

// On a city page, cities in the same country come first and the page does
// not link to itself.
function localizedCityGrid(locale, current) {
  const list = current
    ? sameCountryCities(current).concat(cities.filter((c) => c.country !== current.country))
    : cities;
  return list
    .map(
      (c) =>
        `<a class="city-link" href="${cityPath(c, locale)}">${esc(fill(locale.cityH1, cityVars(c, locale)))} <span>${esc(localizedCountryName(c.country, locale))}</span></a>`
    )
    .join('');
}

function localizedFooterCities(locale) {
  return cities
    .slice(0, 8)
    .map((c) => `<a href="${cityPath(c, locale)}">${esc(fill(locale.cityH1, cityVars(c, locale)))}</a>`)
    .join('');
}

function languageLinks(currentPath) {
  return LOCALES.map((locale) => {
    const href = locale.code === 'en' ? currentPath.replace(/^\/[a-z]{2}(?=\/)/, '') : `/${locale.code}${currentPath.replace(/^\/[a-z]{2}(?=\/)/, '')}`;
    return `<a href="${href === '' ? '/' : href}">${esc(locale.localName)}</a>`;
  }).join('');
}

function localizedFooter(locale, currentPath) {
  return `  <footer class="site-footer">
    <div class="wrap site-footer__grid">
      <div>
        <a class="brand" href="${topPath('home', locale)}" aria-label="Jumma Time home"><span class="brand__name">Jumma Time</span></a>
        <p style="font-size:0.9rem;max-width:34ch;margin-top:0.4rem">${esc(locale.footerText)}</p>
      </div>
      <div>
        <h4>${esc(locale.footerFind)}</h4>
        <a href="${topPath('near', locale)}">${esc(locale.navNear)}</a>
        <a href="${topPath('what', locale)}">${esc(locale.navWhat)}</a>
        <a href="${topPath('travel', locale)}">${esc(locale.navTravel)}</a>
        <a href="${topPath('masjid', locale)}">${esc(locale.masjidH1)}</a>
      </div>
      <div>
        <h4>${esc(locale.footerCities)}</h4>
        <div>${localizedFooterCities(locale)}</div>
      </div>
      <div>
        <h4>${esc(locale.footerApp)}</h4>
        <a href="${PLAY}" data-play="footer-${locale.code}" target="_blank" rel="noopener">${esc(locale.installApp)}</a>
        <a href="${WEBAPP}" target="_blank" rel="noopener">${esc(locale.useWebApp)}</a>
        <a href="${topPath('forMasjids', locale)}">${esc(locale.navMasjids)}</a>
      </div>
      <div>
        <h4>${esc(locale.footerLanguages || 'Languages')}</h4>
        <div class="language-links">${languageLinks(currentPath)}</div>
      </div>
    </div>
    <div class="wrap site-footer__legal"><p>&copy; 2026 Jumma Time. ${esc(locale.legal)}</p></div>
  </footer>
</body>
</html>`;
}

/* ---------- city page template ---------- */
function cityPage(c) {
  const url = `${SITE}/jumma-time/${c.slug}.html`;
  const masjidListNode = cityMasjidItemListNode(c, url);
  const verified = verifiedMasjids(c);
  const faq = cityFaq(c);
  const title = cityTitle(c);
  const description = cityDescription(c);
  const modified = latestDate(
    fileDate('data/cities.json'),
    fileDate('data/priority-cities.json'),
    verified.length ? checkedDate(verified) : null
  );
  const placeLine = c.timezone && c.timezone !== 'local time' ? `${esc(c.country)} &middot; ${esc(c.timezone)}` : esc(c.country);
  const jsonldNodes = [
    imageNode(`${url}#primaryimage`),
    {
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url: url,
      name: `Jumma / Jummah time in ${c.name}`,
      description,
      about: `Finding Jumma and Jummah (Friday prayer) times at masjids in ${c.name}, ${c.country}`,
      keywords: SITE_KEYWORDS.concat([
        `Jumma time in ${c.name}`,
        `Jummah time in ${c.name}`,
        `Friday prayer in ${c.name}`,
        `masjid times in ${c.name}`
      ]).join(', '),
      isPartOf: { '@id': WEBSITE_ID },
      primaryImageOfPage: { '@id': `${url}#primaryimage` },
      dateModified: modified,
      inLanguage: 'en',
      breadcrumb: { '@id': `${url}#breadcrumb` },
      mainEntity: { '@id': `${url}#faq` },
      ...(masjidListNode ? { hasPart: { '@id': `${url}#masjid-times` } } : {})
    },
    breadcrumbNode(`${url}#breadcrumb`, [
      { name: 'Home', item: `${SITE}/` },
      { name: 'Jummah time by city', item: `${SITE}/jumma-near-me.html` },
      { name: `Jummah time in ${c.name}`, item: url }
    ]),
    {
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: faq.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a }
      }))
    }
  ];
  if (masjidListNode) jsonldNodes.push(masjidListNode);
  const jsonldGraph = jsonld(jsonldNodes);

  return `${head({
    title,
    description,
    url: url,
    alternates: cityAlternates(c),
    jsonld: jsonldGraph
  })}
${HEADER}
  <main id="main">
    <div class="wrap">
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="/">Home</a> &rsaquo; <a href="/jumma-near-me.html">Cities</a> &rsaquo; Jummah time in ${esc(c.name)}
      </nav>
    </div>

    <section class="hero">
      <div class="wrap hero__grid">
        <div>
          <p class="eyebrow">${placeLine}</p>
          <h1>Jumma / Jummah time in <span class="accent">${esc(c.name)}</span></h1>
          <p class="hero__lead">
            Need Jummah in ${esc(c.name)} this Friday? Compare nearby masjids and community-posted
            Jumma and Jummah times so you can choose a congregation you can actually reach.
          </p>
          ${heroAnswerStrip(c)}
          <div class="btn-row">
            <a class="btn btn--primary" href="${WEBAPP}" data-webapp="city-hero">Jummah near me</a>
            ${playBadge('en', 'city-hero')}
          </div>
          <p class="hero-note">Free, no ads. Times are posted by local worshippers and masjid timekeepers; confirm with the masjid before you set out.</p>
        </div>
        ${widget()}
      </div>
    </section>

    <section class="section-tight">
      <div class="wrap">
        <div class="quick-answer">
          <span class="eyebrow">Quick answer</span>
          <p>
            ${cityQuickAnswer(c)}
          </p>
        </div>
      </div>
    </section>

    <section class="section-tight">
      <div class="wrap prose">
        <h2>Finding Jummah in ${esc(c.name)}</h2>
        <p>${esc(cityBlurb(c))}</p>
        <p>
          Because Jummah times move with Dhuhr and differ from masjid to masjid, a generic prayer-time estimate
          is not enough. JummaTime gives you masjid-level Jumma, Jummah, and jamat times that the local community keeps
          current. If you spot a Jummah time on a masjid door in ${esc(c.name)}, you can post it to help the next traveler.
        </p>
        <p><strong>Traveler tip:</strong> ${esc(cityTip(c))}</p>
      </div>
    </section>

    <section id="masjids" class="section-tight">
      <div class="wrap prose">
        ${cityMasjidSection(c)}
        <div class="btn-row" style="margin-top:1.2rem">
          <a class="btn btn--primary" href="${WEBAPP}" data-webapp="city-masjids">Find every masjid in ${esc(c.name)}</a>
          ${playBadge('en', 'city-masjids')}
        </div>
      </div>
    </section>

    <section class="faq">
      <div class="wrap">
        <p class="eyebrow">Quick answers</p>
        <h2>Jumma / Jummah in ${esc(c.name)} — FAQ</h2>
        <div style="margin-top:1.2rem">
          ${faq
            .map(
              (item) => `<details>
            <summary>${esc(item.q)}</summary>
            <p>${esc(item.a)}</p>
          </details>`
            )
            .join('\n          ')}
        </div>
      </div>
    </section>

    <section class="section-tight">
      <div class="wrap">
        <div class="cta-band">
          <p class="eyebrow" style="color:var(--brass-soft)">Don't miss the first takbeer</p>
          <h2>Find your next Jummah in ${esc(c.name)}.</h2>
          <p>Install JummaTime, compare nearby masjids, and stop guessing the Friday prayer time.</p>
          <div class="btn-row">
            ${playBadge('en', 'city-footer')}
            <a class="btn btn--ghost" style="color:var(--paper-2);border-color:var(--green-3)" href="${WEBAPP}" target="_blank" rel="noopener">Use the web app</a>
          </div>
          <p style="margin-top:1rem;font-size:0.9rem;color:#b9c9bd">
            Already use it? <a style="color:var(--brass-soft)" href="${PLAY}" data-play="review" target="_blank" rel="noopener">Leave a review</a> so more travelers find it.
          </p>
        </div>
      </div>
    </section>

    ${relatedCitiesSection(c)}<section class="section-tight">
      <div class="wrap">
        <p class="eyebrow">More cities</p>
        <h2>Jumma / Jummah time in other cities</h2>
        <div class="city-grid" style="margin-top:1.2rem"><!--CITYGRID--><!--/CITYGRID--></div>
      </div>
    </section>
  </main>

${footer()}
`;
}

const LOCALIZED_TOP_CONFIG = {
  home: { prefix: 'home', sectionId: 'overview' },
  near: { prefix: 'near', sectionId: 'overview' },
  what: { prefix: 'what', sectionId: 'explained' },
  travel: { prefix: 'travel', sectionId: 'overview' },
  masjid: { prefix: 'masjid', sectionId: 'masjid' },
  forMasjids: { prefix: 'for', sectionId: 'for-masjids' }
};

function localizedTopPageName(pageKey, locale) {
  const prefix = LOCALIZED_TOP_CONFIG[pageKey].prefix;
  return locale[`${prefix}H1`] || locale[`${prefix}Title`];
}

function localizedTopPage(pageKey, locale) {
  const config = LOCALIZED_TOP_CONFIG[pageKey];
  const prefix = config.prefix;
  const localPath = topPath(pageKey, locale);
  const url = absoluteUrl(localPath);
  const title = locale[`${prefix}Title`];
  const description = locale[`${prefix}Desc`];
  const h1 = locale[`${prefix}H1`];
  const lead = locale[`${prefix}Lead`];
  const quick = locale[`${prefix}Quick`];
  const jsonldNodes = [
    imageNode(`${url}#primaryimage`),
    {
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: title,
      description,
      isPartOf: { '@id': WEBSITE_ID },
      primaryImageOfPage: { '@id': `${url}#primaryimage` },
      dateModified: fileDate('data/locales.json'),
      inLanguage: locale.code,
      ...(pageKey !== 'home' ? { breadcrumb: { '@id': `${url}#breadcrumb` } } : {})
    }
  ];
  if (pageKey !== 'home') {
    jsonldNodes.push(
      breadcrumbNode(`${url}#breadcrumb`, [
        { name: locale.homeAria || 'Home', item: absoluteUrl(topPath('home', locale)) },
        { name: localizedTopPageName(pageKey, locale), item: url }
      ])
    );
  }
  const jsonldGraph = jsonld(jsonldNodes);

  const cityBlock =
    pageKey === 'home' || pageKey === 'near' || pageKey === 'travel'
      ? `<section class="section-tight" id="cities">
      <div class="wrap">
        <p class="eyebrow">${esc(locale.footerCities)}</p>
        <h2>${esc(locale.cityGridTitle)}</h2>
        <div class="city-grid" style="margin-top:1.2rem">${localizedCityGrid(locale)}</div>
      </div>
    </section>`
      : '';

  return `${head({
    title,
    description,
    url,
    lang: locale.code,
    dir: locale.dir,
    alternates: topAlternates(pageKey),
    jsonld: jsonldGraph
  })}
${localizedHeader(locale, pageKey)}
  <main id="main">
    <section class="hero">
      <div class="wrap hero__grid">
        <div>
          <p class="eyebrow">${esc(locale.localName)}</p>
          <h1>${esc(h1)}</h1>
          <p class="hero__lead">${esc(lead)}</p>
          <div class="btn-row">
            ${playBadge(locale.code, `${pageKey}-${locale.code}`)}
            <a class="btn btn--ghost" href="${topPath('near', locale)}">${esc(locale.navNear)}</a>
          </div>
        </div>
        ${localizedWidget(locale)}
      </div>
    </section>

    <section class="section-tight">
      <div class="wrap">
        <div class="quick-answer">
          <span class="eyebrow">${esc(locale.quickAnswer)}</span>
          <p>${esc(quick)}</p>
        </div>
      </div>
    </section>

    <section class="section-tight" id="${config.sectionId}">
      <div class="wrap prose">
        <h2>${esc(locale.bodyTitle)}</h2>
        <p>${esc(locale.body)}</p>
        <div class="btn-row" style="margin-top:1.2rem">
          ${playBadge(locale.code, `${pageKey}-body-${locale.code}`)}
          <a class="btn btn--ghost" href="${WEBAPP}" target="_blank" rel="noopener">${esc(locale.useWebApp)}</a>
        </div>
      </div>
    </section>

    ${cityBlock}
  </main>
${localizedFooter(locale, localPath)}
`;
}

function localizedCityMasjidSection(c, locale) {
  const vars = cityVars(c, locale);
  const verified = verifiedMasjids(c);

  // Real Jummah times from JummaTime — the table itself is language-neutral
  // (masjid names + times), shown under the localized funnel heading and copy.
  if (verified.length > 0) {
    return `<h2>${esc(fill(locale.cityCheckTitle, vars))}</h2>
        <p>${esc(fill(locale.cityCheckBody, vars))}</p>
        ${masjidTimesTable(c, verified)}
        <p class="source-note">${esc(fill(locale.citySourceNote, vars))}</p>`;
  }

  const list = c.masjids && c.masjids.length
    ? `<ul>
            ${c.masjids.map((m) => `<li>${esc(masjidName(m))}</li>`).join('\n            ')}
        </ul>`
    : '';

  return `<h2>${esc(fill(locale.cityCheckTitle, vars))}</h2>
        <p>${esc(fill(locale.cityCheckBody, vars))}</p>
        ${list}
        <p class="source-note">${esc(fill(locale.citySourceNote, vars))}</p>`;
}

function localizedCityPage(c, locale) {
  const localPath = cityPath(c, locale);
  const url = absoluteUrl(localPath);
  const vars = cityVars(c, locale);
  // Translated titles all end with the brand; drop it when the title would be
  // cut off in search results. Google shows the site name separately anyway.
  const fullTitle = fill(locale.cityTitle, vars);
  const title = fullTitle.length > 60 ? fullTitle.replace(/\s*\|\s*Jumma Time\s*$/, '') : fullTitle;
  const description = fill(locale.cityDesc, vars);
  const masjidListNode = cityMasjidItemListNode(c, url);
  const verified = verifiedMasjids(c);
  const placeLine = c.timezone && c.timezone !== 'local time' ? `${esc(vars.country)} &middot; ${esc(c.timezone)}` : esc(vars.country);
  const jsonldNodes = [
    imageNode(`${url}#primaryimage`),
    {
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: fill(locale.cityH1, vars),
      description,
      about: title,
      isPartOf: { '@id': WEBSITE_ID },
      primaryImageOfPage: { '@id': `${url}#primaryimage` },
      dateModified: latestDate(
        fileDate('data/locales.json'),
        verified.length ? checkedDate(verified) : null
      ),
      inLanguage: locale.code,
      breadcrumb: { '@id': `${url}#breadcrumb` },
      mainEntity: { '@id': `${url}#faq` },
      ...(masjidListNode ? { hasPart: { '@id': `${url}#masjid-times` } } : {})
    },
    breadcrumbNode(`${url}#breadcrumb`, [
      { name: locale.homeAria || 'Home', item: absoluteUrl(topPath('home', locale)) },
      { name: locale.navNear, item: absoluteUrl(topPath('near', locale)) },
      { name: fill(locale.cityH1, vars), item: url }
    ]),
    {
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: [
        {
          '@type': 'Question',
          name: fill(locale.cityFaqQ1, vars),
          acceptedAnswer: { '@type': 'Answer', text: fill(locale.cityFaqA1, vars) }
        },
        {
          '@type': 'Question',
          name: fill(locale.cityFaqQ2, vars),
          acceptedAnswer: { '@type': 'Answer', text: fill(locale.cityFaqA2, vars) }
        }
      ]
    }
  ];
  if (masjidListNode) jsonldNodes.push(masjidListNode);
  const jsonldGraph = jsonld(jsonldNodes);

  return `${head({
    title,
    description,
    url,
    lang: locale.code,
    dir: locale.dir,
    alternates: cityAlternates(c),
    jsonld: jsonldGraph
  })}
${localizedHeader(locale, 'near')}
  <main id="main">
    <section class="hero">
      <div class="wrap hero__grid">
        <div>
          <p class="eyebrow">${placeLine}</p>
          <h1>${esc(fill(locale.cityH1, vars))}</h1>
          <p class="hero__lead">${esc(fill(locale.cityLead, vars))}</p>
          ${heroAnswerStrip(c, locale)}
          <div class="btn-row">
            ${playBadge(locale.code, `city-${locale.code}`)}
            <a class="btn btn--ghost" href="#masjids">${esc(locale.checkMasjids)}</a>
          </div>
        </div>
        ${localizedWidget(locale)}
      </div>
    </section>

    <section class="section-tight">
      <div class="wrap">
        <div class="quick-answer">
          <span class="eyebrow">${esc(locale.quickAnswer)}</span>
          <p>${esc(fill(locale.cityQuick, vars))}</p>
        </div>
      </div>
    </section>

    <section class="section-tight">
      <div class="wrap prose">
        <h2>${esc(fill(locale.cityH1, vars))}</h2>
        <p>${esc(fill(locale.cityBody, vars))}</p>
      </div>
    </section>

    <section id="masjids" class="section-tight">
      <div class="wrap prose">
        ${localizedCityMasjidSection(c, locale)}
        <div class="btn-row" style="margin-top:1.2rem">
          <a class="btn btn--primary" href="${PLAY}" data-play="city-masjids-${locale.code}" target="_blank" rel="noopener">${esc(locale.findButton)}</a>
          <a class="btn btn--ghost" href="${WEBAPP}" target="_blank" rel="noopener">${esc(locale.useWebApp)}</a>
        </div>
      </div>
    </section>

    <section class="faq">
      <div class="wrap">
        <p class="eyebrow">${esc(locale.quickAnswer)}</p>
        <h2>${esc(fill(locale.cityFaqTitle, vars))}</h2>
        <div style="margin-top:1.2rem">
          <details>
            <summary>${esc(fill(locale.cityFaqQ1, vars))}</summary>
            <p>${esc(fill(locale.cityFaqA1, vars))}</p>
          </details>
          <details>
            <summary>${esc(fill(locale.cityFaqQ2, vars))}</summary>
            <p>${esc(fill(locale.cityFaqA2, vars))}</p>
          </details>
        </div>
      </div>
    </section>

    <section class="section-tight">
      <div class="wrap">
        <p class="eyebrow">${esc(locale.footerCities)}</p>
        <h2>${esc(locale.cityMoreTitle)}</h2>
        <div class="city-grid" style="margin-top:1.2rem">${localizedCityGrid(locale, c)}</div>
      </div>
    </section>
  </main>
${localizedFooter(locale, localPath)}
`;
}

/* ---------- marker injection ---------- */
function inject(html, marker, content) {
  const re = new RegExp(`<!--${marker}-->[\\s\\S]*?<!--/${marker}-->`, 'g');
  return html.replace(re, `<!--${marker}-->${content}<!--/${marker}-->`);
}

function alternateLinkHtml(alternates) {
  return alternates.map((a) => `  <link rel="alternate" hreflang="${a.hreflang}" href="${a.href}" />`).join('\n');
}

function injectAlternateLinks(html, alternates) {
  const canonical = html.match(/  <link rel="canonical" href="[^"]+" \/>\n/);
  if (!canonical) return html;
  const re = /  <link rel="canonical" href="[^"]+" \/>\n(?:  <link rel="alternate" hreflang="[^"]+" href="[^"]+" \/>\n)+/;
  return html.replace(re, `${canonical[0]}${alternateLinkHtml(alternates)}\n`);
}

function injectGoogleAnalytics(html) {
  if (html.includes(GA_MEASUREMENT_ID)) return html;
  const tag = `${googleAnalyticsTag()}\n`;
  if (html.includes('  <script type="application/ld+json">')) {
    return html.replace('  <script type="application/ld+json">', `${tag}  <script type="application/ld+json">`);
  }
  return html.replace('</head>', `${tag}</head>`);
}

const cityGridHtml = cities
  .map(
    (c) =>
      `<a class="city-link" href="/jumma-time/${c.slug}.html">Jummah time in ${esc(c.name)} <span>${esc(c.country)}</span></a>`
  )
  .join('');

const footerCitiesHtml = cities
  .slice(0, 8)
  .map((c) => `<a href="/jumma-time/${c.slug}.html">Jummah time in ${esc(c.name)}</a>`)
  .join('');

function topPageKeyForFile(fileName) {
  if (fileName === 'index.html') return 'home';
  if (fileName === 'jumma-near-me.html') return 'near';
  if (fileName === 'what-time-is-jumma.html') return 'what';
  if (fileName === 'jumma-while-traveling.html') return 'travel';
  if (fileName === 'jumma-in-masjid.html') return 'masjid';
  if (fileName === 'for-masjids.html') return 'forMasjids';
  return null;
}

// The home page is the app shell, and it had no plain link to any guide or
// city page, so crawlers could only find them through the sitemap. Add a row
// of ordinary links to the footer. Hrefs are root-absolute because the page
// sets <base href="/app/">. Cities with listed times come first.
function addHomeGuideLinks(document, locale) {
  const footer = document.querySelector('footer.foot');
  if (!footer) return;
  const withTimes = cities.filter((c) => verifiedMasjids(c).length > 0);
  const featured = withTimes.concat(cities.filter((c) => !withTimes.includes(c))).slice(0, 8);
  const links = [
    [topPath('near', locale), locale.navNear],
    [topPath('what', locale), locale.navWhat],
    [topPath('travel', locale), locale.navTravel],
    [topPath('forMasjids', locale), locale.navMasjids]
  ].concat(featured.map((c) => [
    cityPath(c, locale),
    locale.code === 'en' ? `Jummah time in ${c.name}` : fill(locale.cityH1, cityVars(c, locale))
  ]));
  const nav = document.createElement('nav');
  nav.className = 'foot__links foot__guides';
  nav.setAttribute('aria-label', locale.cityGridTitle);
  nav.setAttribute('style', 'display:flex;flex-wrap:wrap;justify-content:center;gap:0.35rem 0.9rem;max-width:60rem;margin:1rem auto 0;line-height:1.5');
  links.forEach(([href, label]) => {
    const a = document.createElement('a');
    a.setAttribute('href', href);
    a.textContent = label;
    nav.appendChild(a);
  });
  footer.appendChild(nav);
}

function applicationHome(locale) {
  const copy = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/data/jumma-copy.json'), 'utf8'));
  const baseline = locale.code === 'en' ? {} : JSON.parse(fs.readFileSync(path.join(ROOT, `app/i18n/${locale.code}.json`), 'utf8'));
  const strings = { ...baseline, ...copy.en, ...copy[locale.code] };
  const dom = new JSDOM(fs.readFileSync(path.join(ROOT, 'app/index.html'), 'utf8'));
  const document = dom.window.document;
  document.documentElement.lang = locale.code;
  document.documentElement.dir = locale.dir;
  // English homepage may use the visitor's saved language; localized URLs are explicit.
  document.documentElement.dataset.appLanguage = locale.code === 'en' ? '' : locale.code;
  const base = document.createElement('base');
  base.href = '/app/';
  document.head.prepend(base);
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n.replace(/:html$/, '');
    if (!strings[key]) return;
    if (el.dataset.i18n.endsWith(':html')) el.innerHTML = strings[key];
    else el.textContent = strings[key];
  });
  ['placeholder', 'aria-label', 'title'].forEach(attribute => {
    document.querySelectorAll(`[data-i18n-${attribute}]`).forEach(el => {
      const value = strings[el.getAttribute(`data-i18n-${attribute}`)];
      if (value) el.setAttribute(attribute, value);
    });
  });
  const url = absoluteUrl(topPath('home', locale));
  document.querySelectorAll('link[rel="alternate"][hreflang]').forEach(el => el.remove());
  topAlternates('home').forEach(alternate => {
    const link = document.createElement('link');
    link.rel = 'alternate';
    link.hreflang = alternate.hreflang;
    link.href = alternate.href;
    document.head.appendChild(link);
  });
  document.title = strings['app.pageTitle'];
  document.querySelector('link[rel="canonical"]').href = url;
  document.querySelector('meta[property="og:url"]').content = url;
  const ogLocales = { en: 'en_US', ar: 'ar_SA', ur: 'ur_PK', fa: 'fa_IR', bn: 'bn_BD',
    hi: 'hi_IN', id: 'id_ID', ms: 'ms_MY', tr: 'tr_TR', fr: 'fr_FR' };
  document.querySelector('meta[property="og:locale"]').content = ogLocales[locale.code];
  document.querySelectorAll('meta[property="og:locale:alternate"]').forEach(el => el.remove());
  LOCALES.filter(other => other.code !== locale.code).forEach(other => {
    const meta = document.createElement('meta');
    meta.setAttribute('property', 'og:locale:alternate');
    meta.content = ogLocales[other.code];
    document.head.appendChild(meta);
  });
  ['meta[property="og:title"]', 'meta[name="twitter:title"]'].forEach(selector => {
    document.querySelector(selector).content = document.title;
  });
  ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]'].forEach(selector => {
    document.querySelector(selector).content = strings['app.pageDescription'];
  });
  const schema = document.querySelector('script[type="application/ld+json"]');
  const graph = JSON.parse(schema.textContent);
  graph['@graph'].forEach(node => {
    node['@id'] = node['@id'].replace(`${SITE}/app/`, `${SITE}/`);
    node.url = node['@type'] === 'WebPage' ? url : `${SITE}/`;
    if (node.publisher) node.publisher['@id'] = ORG_ID;
    if (node.isPartOf) node.isPartOf['@id'] = WEBSITE_ID;
    if (node['@type'] !== 'Organization') {
      node.inLanguage = locale.code;
      node.description = strings['app.pageDescription'];
    }
    if (node['@type'] === 'WebPage') {
      node['@id'] = `${url}#webpage`;
      node.name = document.title;
    }
  });
  schema.textContent = jsonForScript(graph);
  addHomeGuideLinks(document, locale);
  const html = dom.serialize().replace(/^[ \t]+(?=\r?$)/gm, '');
  dom.window.close();
  return html;
}

/* ---------- write city pages ---------- */
const cityDir = path.join(ROOT, 'jumma-time');
if (!fs.existsSync(cityDir)) fs.mkdirSync(cityDir, { recursive: true });

cities.forEach((c) => {
  let html = cityPage(c);
  html = inject(html, 'CITYGRID', cityGridHtml);
  html = inject(html, 'FOOTERCITIES', footerCitiesHtml);
  const filePath = path.join(cityDir, `${c.slug}.html`);
  console.log(`  ${writeIfChanged(filePath, html) ? 'wrote' : 'unchanged'} jumma-time/${c.slug}.html`);
});

/* ---------- inject markers into hand-written pages ---------- */
writeIfChanged(path.join(ROOT, 'index.html'), applicationHome(EN_LOCALE));
const topPages = fs
  .readdirSync(ROOT)
  .filter((f) => f.endsWith('.html'));

topPages.forEach((f) => {
  const p = path.join(ROOT, f);
  let html = fs.readFileSync(p, 'utf8');
  const hasInjectableMarkers = html.indexOf('<!--CITYGRID-->') !== -1 || html.indexOf('<!--FOOTERCITIES-->') !== -1;
  if (hasInjectableMarkers) {
    html = inject(html, 'CITYGRID', cityGridHtml);
    html = inject(html, 'FOOTERCITIES', footerCitiesHtml);
  }
  if (f !== 'index.html') html = injectGoogleAnalytics(html);
  if (f !== 'index.html') html = injectFontLinks(html);
  const pageKey = topPageKeyForFile(f);
  if (pageKey) html = injectAlternateLinks(html, topAlternates(pageKey));
  console.log(`  ${writeIfChanged(p, html) ? 'updated' : 'unchanged'} ${f}`);
});

/* ---------- localized pages ---------- */
LOCALES.filter((locale) => locale.code !== 'en').forEach((locale) => {
  LOCALIZED_PAGE_KEYS.forEach((pageKey) => {
    const localPath = topPath(pageKey, locale);
    const filePath = localFilePath(localPath);
    ensureDirFor(filePath);
    const html = pageKey === 'home' ? applicationHome(locale) : localizedTopPage(pageKey, locale);
    console.log(`  ${writeIfChanged(filePath, html) ? 'wrote' : 'unchanged'} ${localPath}`);
  });

  cities.forEach((city) => {
    const localPath = cityPath(city, locale);
    const filePath = localFilePath(localPath);
    ensureDirFor(filePath);
    writeIfChanged(filePath, localizedCityPage(city, locale));
  });
  console.log(`  wrote localized ${locale.code} city pages`);
});

/* ---------- sitemap ---------- */
const urls = [
  { loc: `${SITE}/`, file: 'index.html', pri: '1.0', freq: 'weekly' },
  { loc: `${SITE}/jumma-near-me.html`, file: 'jumma-near-me.html', pri: '0.9', freq: 'weekly' },
  { loc: `${SITE}/what-time-is-jumma.html`, file: 'what-time-is-jumma.html', pri: '0.9', freq: 'monthly' },
  { loc: `${SITE}/jumma-while-traveling.html`, file: 'jumma-while-traveling.html', pri: '0.9', freq: 'monthly' },
  { loc: `${SITE}/jumma-in-masjid.html`, file: 'jumma-in-masjid.html', pri: '0.8', freq: 'monthly' },
  { loc: `${SITE}/for-masjids.html`, file: 'for-masjids.html', pri: '0.7', freq: 'monthly' }
].concat(
  cities.map((c) => ({
    loc: `${SITE}/jumma-time/${c.slug}.html`,
    file: `jumma-time/${c.slug}.html`,
    pri: '0.8',
    freq: 'monthly'
  }))
);

LOCALES.filter((locale) => locale.code !== 'en').forEach((locale) => {
  LOCALIZED_PAGE_KEYS.forEach((pageKey) => {
    const localPath = topPath(pageKey, locale);
    urls.push({
      loc: absoluteUrl(localPath),
      file: localPath.replace(/^\//, '').replace(/\/$/, '/index.html'),
      pri: pageKey === 'home' ? '0.9' : '0.7',
      freq: 'monthly'
    });
  });
  cities.forEach((city) => {
    const localPath = cityPath(city, locale);
    urls.push({
      loc: absoluteUrl(localPath),
      file: localPath.replace(/^\//, ''),
      pri: '0.6',
      freq: 'monthly'
    });
  });
});

// lastmod has to mean "the page really changed" or search engines stop
// trusting it. A page rewritten in this run gets today; an untouched page
// keeps the date already in the sitemap.
const previousLastmod = new Map();
(() => {
  const p = path.join(ROOT, 'sitemap.xml');
  if (!fs.existsSync(p)) return;
  const re = /<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g;
  const xml = fs.readFileSync(p, 'utf8');
  let m;
  while ((m = re.exec(xml))) previousLastmod.set(m[1], m[2]);
})();
function lastmodFor(u) {
  if (changedFiles.has(u.file)) return TODAY;
  return previousLastmod.get(u.loc) || fileDate(u.file);
}

const sitemap =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls
    .map(
      (u) =>
        `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${lastmodFor(u)}</lastmod>\n    <changefreq>${u.freq}</changefreq>\n    <priority>${u.pri}</priority>\n  </url>`
    )
    .join('\n') +
  '\n</urlset>\n';

console.log(`  ${writeIfChanged(path.join(ROOT, 'sitemap.xml'), sitemap) ? 'wrote' : 'unchanged'} sitemap.xml`);
console.log(`Done — ${cities.length} city pages, ${topPages.length} top-level pages scanned.`);
