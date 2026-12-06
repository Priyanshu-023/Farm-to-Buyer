// Live mandi prices (FR8, FR12) from data.gov.in "Current Daily Price of Various Commodities from Various Markets".
// A sync job stores each day's prices in MongoDB, so a price history builds up over time.
const env = require('../config/env');
const { CROPS } = require('../config/constants');
const { MandiPrice } = require('../models');
const { getRedis } = require('../config/redis');

const RESOURCE = '9ef84268-d588-465a-a308-a864a43d0070';
const API = `https://api.data.gov.in/resource/${RESOURCE}`;

// "27/11/2026" -> Date (UTC midnight)
function parseDate(s) {
  const m = String(s || '').match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
}

const lower = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));

async function fetchCommodity(commodity) {
  const rows = [];
  for (let offset = 0; offset < 2000; offset += 500) {
    const url = new URL(API);
    url.searchParams.set('api-key', env.DATA_GOV_IN_API_KEY);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '500');
    url.searchParams.set('offset', String(offset));
    url.searchParams.set('filters[state.keyword]', env.MANDI_STATE);
    url.searchParams.set('filters[commodity]', commodity);
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`data.gov.in responded ${r.status}`);
    const j = await r.json();
    const batch = (j.records || []).map(lower);
    rows.push(...batch);
    if (batch.length < 500) break;
  }
  return rows;
}

// Pull today's prices for every crop and upsert them. Returns a count per crop.
async function syncMandiPrices({ log = console.log } = {}) {
  if (!env.DATA_GOV_IN_API_KEY) {
    log('[mandi] DATA_GOV_IN_API_KEY not set, skipping sync');
    return { skipped: true };
  }
  const summary = {};
  for (const crop of CROPS) {
    let saved = 0;
    for (const commodity of crop.agmark) {
      try {
        const rows = await fetchCommodity(commodity);
        const ops = rows
          .map((x) => ({
            crop: crop.key,
            commodity: x.commodity,
            variety: x.variety || '',
            state: x.state,
            district: x.district,
            market: x.market,
            date: parseDate(x.arrival_date),
            // data.gov.in reports Rs per quintal (100 kg)
            minPrice: Number(x.min_price) / 100,
            maxPrice: Number(x.max_price) / 100,
            modalPrice: Number(x.modal_price) / 100,
          }))
          .filter((x) => x.date && x.modalPrice > 0)
          .map((doc) => ({
            updateOne: {
              filter: { crop: doc.crop, market: doc.market, variety: doc.variety, date: doc.date },
              update: { $set: doc },
              upsert: true,
            },
          }));
        if (ops.length) await MandiPrice.bulkWrite(ops, { ordered: false });
        saved += ops.length;
      } catch (e) {
        log(`[mandi] ${commodity}: ${e.message}`);
      }
    }
    summary[crop.key] = saved;
  }
  await getRedis().del(...CROPS.map((c) => `mandi:ref:${c.key}`));
  log('[mandi] sync done', summary);
  return summary;
}

// Reference price for a crop: average modal price on the latest date we have,
// preferring markets in the pilot districts, else the whole state.
async function latestReference(crop) {
  const redis = getRedis();
  const cacheKey = `mandi:ref:${crop}`;
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const latest = await MandiPrice.findOne({ crop }).sort({ date: -1 }).lean();
  let ref = null;
  if (latest) {
    const sameDay = await MandiPrice.find({ crop, date: latest.date }).lean();
    const local = sameDay.filter((r) => env.mandiDistricts.includes(r.district));
    const use = local.length ? local : sameDay;
    const avg = use.reduce((s, r) => s + r.modalPrice, 0) / use.length;
    const ageDays = (Date.now() - new Date(latest.date).getTime()) / 86400000;
    ref = {
      crop,
      modalPrice: Math.round(avg * 10) / 10,
      date: latest.date.toISOString().slice(0, 10),
      scope: local.length ? 'pilot districts' : env.MANDI_STATE,
      markets: use.slice(0, 8).map((r) => ({ market: r.market, district: r.district, variety: r.variety, minPrice: r.minPrice, modalPrice: r.modalPrice, maxPrice: r.maxPrice })),
      source: 'Agmarknet via data.gov.in',
      stale: ageDays > 7,
    };
  }
  await redis.set(cacheKey, JSON.stringify(ref), 'EX', 1800);
  return ref;
}

// Suggested asking range from the last 14 days of prices.
async function priceSuggestion(crop) {
  const since = new Date(Date.now() - 14 * 86400000);
  const rows = await MandiPrice.find({ crop, date: { $gte: since } }).lean();
  if (!rows.length) return null;
  const local = rows.filter((r) => env.mandiDistricts.includes(r.district));
  const use = local.length ? local : rows;
  const avg = (k) => use.reduce((s, r) => s + r[k], 0) / use.length;
  return { crop, low: Math.round(avg('modalPrice')), high: Math.round(avg('maxPrice')), basedOnDays: 14, samples: use.length };
}

async function history(crop, days = 30) {
  const since = new Date(Date.now() - days * 86400000);
  return MandiPrice.aggregate([
    { $match: { crop, date: { $gte: since } } },
    { $group: { _id: '$date', modalPrice: { $avg: '$modalPrice' }, markets: { $sum: 1 } } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, date: { $dateToString: { format: '%Y-%m-%d', date: '$_id' } }, modalPrice: { $round: ['$modalPrice', 1] }, markets: 1 } },
  ]);
}

module.exports = { syncMandiPrices, latestReference, priceSuggestion, history, parseDate };
