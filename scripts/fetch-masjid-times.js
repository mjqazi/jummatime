#!/usr/bin/env node
/* Fetch real Jummah times from the Takbeer Time API and write
   data/city-masjid-times.json, keyed by city slug.

   Source of truth: https://takbeertime.com/api
     - /api/schedules  -> jummah times per mosque (paginated, 100/page)
     - /api/mosques?city=<name> -> mosque metadata (verified, views, website)

   Quality bar (per the project decision): only mosques that carry a
   community-submitted schedule with a Jummah time. Ranked so verified
   mosques and verified/upvoted schedules surface first; capped per city.

   Run: node scripts/fetch-masjid-times.js
   Network-only; does not touch the rest of the build. */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const API = 'https://takbeertime.com/api';
const PER_CITY = 8;            // max masjids shown per city page
const SCHEDULE_PAGE_CAP = 2000; // safety cap on schedule pages (100/page); the API passed 250 pages in late 2026
const CONCURRENCY = 5;
const MAX_CRAWL_PASSES = 8;     // repeat the schedule crawl until coverage is reached
const CRAWL_COVERAGE = 0.995;   // share of the API's schedule count that must be seen
const MIN_KEEP_RATIO = 0.8;    // refuse to write if fewer cities than this share of the existing file's target cities
const TODAY = new Date().toISOString().slice(0, 10);

// Countries spelled the way Takbeer Time and the city lists differ.
const COUNTRY_ALIASES = {
  uk: 'united-kingdom', 'great-britain': 'united-kingdom', england: 'united-kingdom',
  scotland: 'united-kingdom', wales: 'united-kingdom',
  usa: 'united-states', us: 'united-states', 'united-states-of-america': 'united-states',
  uae: 'united-arab-emirates', turkey: 'turkiye', 'republic-of-turkiye': 'turkiye',
  'russian-federation': 'russia', 'ivory-coast': 'cote-d-ivoire', gambia: 'the-gambia',
  'korea-republic-of': 'south-korea', 'state-of-palestine': 'palestine',
};
function countryKey(c) {
  const k = slugify(c || '');
  return COUNTRY_ALIASES[k] || k;
}
// A masjid whose record names another country is a same-name city elsewhere
// (Saint Petersburg, Russia picked up a masjid recorded in Canada). An empty
// country is allowed: many records leave it blank.
function sameCountry(masjidCountry, targetCountry) {
  const a = countryKey(masjidCountry);
  const b = countryKey(targetCountry);
  return !a || !b || a === b;
}

function slugify(s) {
  return String(s)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function getJSON(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      if (i === tries - 1) throw e;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
}

async function pool(items, worker, size) {
  const out = [];
  let idx = 0;
  async function run() {
    while (idx < items.length) {
      const i = idx++;
      out[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
  return out;
}

function cleanTimes(jummah) {
  if (!Array.isArray(jummah)) return [];
  const seen = new Set();
  const out = [];
  for (const t of jummah) {
    const v = String(t).trim();
    if (/^\d{1,2}:\d{2}$/.test(v) && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out.sort();
}

/* ---- 1. crawl every schedule, keep ones with a Jummah time ---- */
async function crawlSchedules() {
  const byMosque = new Map();
  const seenSchedules = new Set();

  function take(rows) {
    for (const s of rows) {
      if (seenSchedules.has(s.id)) continue;
      seenSchedules.add(s.id);
      const times = cleanTimes(s.timings && s.timings.jummah);
      if (!times.length || !s.mosqueId) continue;
      // a retired or deleted schedule is not a current Jummah time
      if (s.isActive === false || s.deletedAt) continue;
      const prev = byMosque.get(s.mosqueId);
      const score =
        (s.verificationStatus === 'verified' ? 1000 : 0) +
        (Number(s.upvotes) || 0) - (Number(s.downvotes) || 0);
      // keep the strongest schedule per mosque
      if (!prev || score > prev.score) {
        byMosque.set(s.mosqueId, {
          mosqueId: s.mosqueId,
          name: (s.mosque && s.mosque.name) || 'Masjid',
          city: (s.mosque && s.mosque.city) || '',
          country: (s.mosque && s.mosque.country) || '',
          jummahTimes: times,
          verifiedSchedule: s.verificationStatus === 'verified',
          score
        });
      }
    }
  }

  // The API pages by creation time, and thousands of imported schedules share
  // one timestamp, so rows shuffle between pages: a single pass skips some and
  // repeats others, differently on every run. Crawl again until nearly every
  // schedule the API counts has been seen.
  let totalCount = 0;
  for (let pass = 1; pass <= MAX_CRAWL_PASSES; pass++) {
    const first = await getJSON(`${API}/schedules?limit=100&page=1`);
    totalCount = (first.pagination && first.pagination.totalCount) || 0;
    const totalPages = (first.pagination && first.pagination.totalPages) || 1;
    if (totalPages > SCHEDULE_PAGE_CAP) {
      console.warn(`  WARNING: ${totalPages} schedule pages is over the ${SCHEDULE_PAGE_CAP}-page cap; raise SCHEDULE_PAGE_CAP`);
    }
    take(first.data || []);
    const pages = [];
    for (let p = 2; p <= Math.min(totalPages, SCHEDULE_PAGE_CAP); p++) pages.push(p);
    await pool(
      pages,
      async (p) => {
        const d = await getJSON(`${API}/schedules?limit=100&page=${p}`);
        take((d && d.data) || []);
      },
      CONCURRENCY
    );
    console.log(`  pass ${pass}: seen ${seenSchedules.size} of ${totalCount} schedules -> ${byMosque.size} mosques with Jummah times`);
    if (!totalCount || seenSchedules.size >= totalCount * CRAWL_COVERAGE) break;
  }
  if (totalCount && seenSchedules.size < totalCount * CRAWL_COVERAGE) {
    console.warn(`  WARNING: only ${seenSchedules.size} of ${totalCount} schedules seen after ${MAX_CRAWL_PASSES} passes; some masjids may be missing`);
  }
  return byMosque;
}

/* ---- 2. per target city, pull mosque metadata and join ---- */
async function cityMosques(cityName) {
  const variants = [cityName];
  if (/ city$/i.test(cityName)) variants.push(cityName.replace(/ city$/i, ''));
  const seen = new Map();
  for (const v of variants) {
    for (let page = 1; page <= 3; page++) {
      // A failure propagates so the caller keeps this city's existing entry
      // instead of writing a partial or empty one.
      const d = await getJSON(`${API}/mosques?city=${encodeURIComponent(v)}&limit=100&page=${page}`);
      const rows = (d && d.data) || [];
      for (const m of rows) if (!seen.has(m.id)) seen.set(m.id, m);
      if (!d.pagination || !d.pagination.hasMore) break;
    }
  }
  return [...seen.values()];
}

async function main() {
  const curated = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'cities.json'), 'utf8'));
  const priorityPath = path.join(ROOT, 'data', 'priority-cities.json');
  const priority = fs.existsSync(priorityPath)
    ? JSON.parse(fs.readFileSync(priorityPath, 'utf8'))
    : [];

  // mirror build.js combineCities: curated first, then priority capped 4/country
  const targets = [];
  const seenSlug = new Set();
  const perCountry = new Map();
  curated.concat(priority).forEach((c, i) => {
    const slug = c.slug || slugify(c.name);
    if (seenSlug.has(slug)) return;
    if (i >= curated.length && (perCountry.get(c.country) || 0) >= 4) return;
    seenSlug.add(slug);
    perCountry.set(c.country, (perCountry.get(c.country) || 0) + 1);
    targets.push({ slug, name: c.name, country: c.country });
  });
  console.log(`Targets: ${targets.length} cities`);

  const outPath = path.join(ROOT, 'data', 'city-masjid-times.json');
  const existing = fs.existsSync(outPath)
    ? JSON.parse(fs.readFileSync(outPath, 'utf8'))
    : {};
  // Count only cities still in the target list, so dropping a city from the
  // inventory does not make every later run fail the retention check.
  const targetSlugs = new Set(targets.map((t) => t.slug));
  const existingCount = Object.keys(existing).filter((k) => targetSlugs.has(k)).length;

  console.log('Crawling Takbeer Time schedules...');
  const scheduleByMosque = await crawlSchedules();

  console.log('Joining mosque metadata per city...');
  const result = {};
  let withData = 0;
  let totalMasjids = 0;
  const failed = [];

  await pool(
    targets,
    async (city) => {
      let mosques;
      try {
        mosques = await cityMosques(city.name);
      } catch (e) {
        failed.push({ slug: city.slug, error: e.message });
        if (existing[city.slug]) result[city.slug] = existing[city.slug];
        return;
      }
      const joined = [];
      for (const m of mosques) {
        const sched = scheduleByMosque.get(m.id);
        if (!sched) continue;
        // only mosques whose own city field matches the target (search is fuzzy)
        const sameCity =
          slugify(m.city || '') === slugify(city.name) ||
          slugify(m.city || '') === slugify(city.name.replace(/ city$/i, ''));
        if (!sameCity || !sameCountry(m.country, city.country)) continue;
        const popularity = (Number(m.viewCount) || 0) + (Number(m.favoriteCount) || 0);
        joined.push({
          name: m.name,
          jummahTimes: sched.jummahTimes,
          sourceUrl: m.website || `https://takbeertime.com/?mosque=${m.id}`,
          sourceLabel: m.website ? 'Masjid website' : 'Takbeer Time',
          lastChecked: TODAY,
          _rank:
            (m.verified ? 1e9 : 0) +
            (sched.verifiedSchedule ? 1e6 : 0) +
            popularity * 100 +
            sched.score
        });
      }
      // The mosque search returns at most a few hundred rows per city, so in a
      // big city a masjid with a posted time can be missing from it. The
      // schedule crawl already knows each masjid's name and city: add those
      // too, ranked below the ones the search returned with full details.
      const listed = new Set(mosques.map((m) => m.id));
      const citySlugs = new Set([slugify(city.name), slugify(city.name.replace(/ city$/i, ''))]);
      for (const sched of scheduleByMosque.values()) {
        if (listed.has(sched.mosqueId) || !citySlugs.has(slugify(sched.city || ''))) continue;
        if (!sameCountry(sched.country, city.country)) continue;
        joined.push({
          name: sched.name,
          jummahTimes: sched.jummahTimes,
          sourceUrl: `https://takbeertime.com/?mosque=${sched.mosqueId}`,
          sourceLabel: 'Takbeer Time',
          lastChecked: TODAY,
          _rank: (sched.verifiedSchedule ? 1e6 : 0) + sched.score
        });
      }
      joined.sort((a, b) => b._rank - a._rank);
      const top = joined.slice(0, PER_CITY).map((m) => {
        delete m._rank;
        return m;
      });
      if (top.length) {
        result[city.slug] = top;
        withData++;
        totalMasjids += top.length;
      }
    },
    CONCURRENCY
  );

  const ordered = {};
  Object.keys(result).sort().forEach((k) => (ordered[k] = result[k]));
  const newCount = Object.keys(ordered).length;
  if (failed.length) {
    console.error(`${failed.length} city request(s) failed; kept their existing entries:`);
    failed.forEach((f) => console.error(`  ${f.slug}: ${f.error}`));
  }
  if (newCount === 0) {
    console.error('Refusing to write data/city-masjid-times.json: the new result is empty.');
    process.exit(1);
  }
  if (existingCount && newCount < existingCount * MIN_KEEP_RATIO) {
    console.error(
      `Refusing to write data/city-masjid-times.json: only ${newCount} cities, ` +
        `fewer than ${Math.round(MIN_KEEP_RATIO * 100)}% of the ${existingCount} target cities in the existing file.`
    );
    process.exit(1);
  }
  fs.writeFileSync(outPath, JSON.stringify(ordered, null, 2) + '\n');
  console.log(
    `Done. ${withData}/${targets.length} cities have real Jummah times ` +
      `(${totalMasjids} masjids total). Wrote data/city-masjid-times.json`
  );
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error('fetch-masjid-times failed:', e.message);
  process.exit(1);
});
