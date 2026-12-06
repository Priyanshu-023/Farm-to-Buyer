class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Validate data with a zod schema; throw a readable 400 on failure.
function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new HttpError(400, r.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; '));
  }
  return r.data;
}

const point = (lng, lat) => ({ type: 'Point', coordinates: [Number(lng), Number(lat)] });
const approx = (coords) => coords.map((c) => Math.round(c * 100) / 100);
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

function haversineM([lng1, lat1], [lng2, lat2]) {
  const R = 6371000;
  const r = (d) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

module.exports = { HttpError, parse, point, approx, startOfToday, haversineM };
