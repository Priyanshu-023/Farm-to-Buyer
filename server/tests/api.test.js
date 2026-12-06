// API tests: Jest + Supertest against an in-memory MongoDB replica set.
const { startDb, stopDb, resetDb, login } = require('./setup');
const request = require('supertest');
const app = require('../src/app');
const { User, Listing, Order, Notification, MandiPrice } = require('../src/models');
const { retrieveSession } = require('../src/services/payments');

const pt = (lng, lat) => ({ type: 'Point', coordinates: [lng, lat] });
const today = (o = 0) => { const d = new Date(); d.setDate(d.getDate() + o); return d.toISOString().slice(0, 10); };
const auth = (t) => ({ Authorization: `Bearer ${t}` });

let farmer; let farmer2; let buyer; let buyer2; let tomato; let chilli;

beforeAll(startDb);
afterAll(stopDb);

beforeEach(async () => {
  await resetDb();
  [farmer, farmer2] = await User.insertMany([
    { phone: '9000000001', name: 'Ramesh', role: 'farmer', status: 'verified', village: 'Kasna', location: pt(77.531, 28.442) },
    { phone: '9000000003', name: 'Mahesh', role: 'farmer', status: 'verified', village: 'Dadri', location: pt(77.553, 28.553) },
  ]);
  [buyer, buyer2] = await User.insertMany([
    { phone: '9100000001', name: 'Anil', businessName: 'Bennett Mess', role: 'buyer', status: 'verified', location: pt(77.5843, 28.4507) },
    { phone: '9100000002', name: 'Pooja', businessName: 'Kirana', role: 'buyer', status: 'verified', location: pt(77.51, 28.4652) },
  ]);
  const base = { harvestDate: new Date(), availableUntil: new Date(Date.now() + 5 * 86400000), minOrderKg: 10 };
  [tomato, chilli] = await Listing.insertMany([
    { ...base, farmer: farmer._id, crop: 'tomato', quantityKg: 400, quantityAvailable: 400, pricePerKg: 27, location: farmer.location },
    { ...base, farmer: farmer2._id, crop: 'green_chilli', quantityKg: 60, quantityAvailable: 60, pricePerKg: 42, minOrderKg: 5, location: farmer2.location },
  ]);
  await MandiPrice.insertMany([
    { crop: 'tomato', market: 'Dadri', district: 'Gautam Buddh Nagar', date: new Date(today()), minPrice: 20, maxPrice: 28, modalPrice: 25 },
    { crop: 'tomato', market: 'Ghaziabad', district: 'Ghaziabad', date: new Date(today()), minPrice: 21, maxPrice: 29, modalPrice: 26 },
  ]);
});

describe('Auth (FR1, FR2, NFR4)', () => {
  test('TC-AUTH-01 invalid phone is rejected', async () => {
    expect((await request(app).post('/api/auth/otp/request').send({ phone: '12345' })).status).toBe(400);
  });

  test('TC-AUTH-02 wrong OTP fails, correct OTP logs in, OTP cannot be reused', async () => {
    const r1 = await request(app).post('/api/auth/otp/request').send({ phone: '9000000001' });
    const wrong = r1.body._testCode === '111111' ? '222222' : '111111';
    expect((await request(app).post('/api/auth/otp/verify').send({ phone: '9000000001', code: wrong })).status).toBe(400);
    const ok = await request(app).post('/api/auth/otp/verify').send({ phone: '9000000001', code: r1.body._testCode });
    expect(ok.status).toBe(200);
    expect(ok.body.user.role).toBe('farmer');
    expect((await request(app).post('/api/auth/otp/verify').send({ phone: '9000000001', code: r1.body._testCode })).status).toBe(400);
  });

  test('TC-AUTH-03 OTP requests are limited to 5 per 10 minutes', async () => {
    for (let i = 0; i < 5; i += 1) expect((await request(app).post('/api/auth/otp/request').send({ phone: '9811111111' })).status).toBe(200);
    expect((await request(app).post('/api/auth/otp/request').send({ phone: '9811111111' })).status).toBe(429);
  });

  test('TC-AUTH-04 new user registers as pending; can list only after admin verifies', async () => {
    const r1 = await request(app).post('/api/auth/otp/request').send({ phone: '9876500000' });
    const r2 = await request(app).post('/api/auth/otp/verify').send({ phone: '9876500000', code: r1.body._testCode });
    expect(r2.body.isNew).toBe(true);
    const reg = await request(app).post('/api/auth/register').send({ registrationToken: r2.body.registrationToken, name: 'New Kisan', role: 'farmer', lng: 77.55, lat: 28.12 });
    expect(reg.status).toBe(201);
    expect(reg.body.user.status).toBe('pending');
    const body = { crop: 'carrot', quantityKg: 100, pricePerKg: 20, harvestDate: today(), availableUntil: today(4) };
    expect((await request(app).post('/api/listings').set(auth(reg.body.token)).send(body)).status).toBe(403);
    const admin = await login(app, '9999999999');
    expect((await request(app).post(`/api/admin/users/${reg.body.user._id}/status`).set(auth(admin)).send({ status: 'verified' })).status).toBe(200);
    expect((await request(app).post('/api/listings').set(auth(reg.body.token)).send(body)).status).toBe(201);
  });

  test('TC-AUTH-05 role checks on admin API', async () => {
    const b = await login(app, '9100000001');
    expect((await request(app).get('/api/admin/stats').set(auth(b))).status).toBe(403);
    expect((await request(app).get('/api/admin/stats')).status).toBe(401);
  });
});

describe('Listings (FR3, FR4, FR8, NFR7)', () => {
  test('TC-LIST-01 invalid listing is rejected; non-Cloudinary photo URL is rejected', async () => {
    const f = await login(app, '9000000001');
    expect((await request(app).post('/api/listings').set(auth(f)).send({ crop: 'mango', quantityKg: -5 })).status).toBe(400);
    const bad = { crop: 'carrot', quantityKg: 100, pricePerKg: 20, harvestDate: today(), availableUntil: today(3), photos: [{ url: 'https://evil.example.com/a.jpg' }] };
    expect((await request(app).post('/api/listings').set(auth(f)).send(bad)).status).toBe(400);
  });

  test('TC-LIST-02 $geoNear search respects radius and sorts nearest first', async () => {
    const near = await request(app).get('/api/listings').query({ lat: 28.4507, lng: 77.5843, radiusKm: 8 });
    expect(near.body.count).toBe(1);
    expect(near.body.listings[0].crop).toBe('tomato');
    const wide = await request(app).get('/api/listings').query({ lat: 28.4507, lng: 77.5843, radiusKm: 25 });
    expect(wide.body.count).toBe(2);
    const d = wide.body.listings.map((l) => l.distanceKm);
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });

  test('TC-LIST-03 public results hide exact location and phone; show live mandi reference', async () => {
    const r = await request(app).get('/api/listings').query({ crop: 'tomato', radiusKm: 50 });
    const l = r.body.listings[0];
    expect(l.location).toBeUndefined();
    expect(l.farmer.phone).toBeUndefined();
    expect(l.mandiRef.modalPrice).toBe(25.5);
    expect(l.priceVsMandiPct).toBe(6);
  });

  test('TC-LIST-04 photo upload goes to Cloudinary', async () => {
    const f = await login(app, '9000000001');
    const r = await request(app).post('/api/uploads/image').set(auth(f)).attach('image', Buffer.from([0xff, 0xd8, 0xff, 0xd9]), { filename: 'a.jpg', contentType: 'image/jpeg' });
    expect(r.status).toBe(201);
    expect(r.body.url).toMatch(/^https:\/\/res\.cloudinary\.com\//);
  });
});

describe('Orders (FR5, FR6, FR9, FR10, NFR5)', () => {
  test('TC-ORD-01 offer -> counter -> accept -> ready -> delivered -> complete -> rate', async () => {
    const b = await login(app, '9100000001');
    const f = await login(app, '9000000001');
    const o = await request(app).post('/api/orders').set(auth(b)).send({ listingId: String(tomato._id), quantityKg: 100, offerPricePerKg: 24 });
    expect(o.body.order.status).toBe('offered');
    expect(o.body.order.contact).toBeUndefined();
    const id = o.body.order._id;
    const act = (t, action, extra = {}) => request(app).post(`/api/orders/${id}/action`).set(auth(t)).send({ action, ...extra });
    expect((await act(f, 'counter', { pricePerKg: 26 })).body.order.status).toBe('countered');
    const acc = await act(b, 'accept_counter');
    expect(acc.body.order.agreedPricePerKg).toBe(26);
    expect(acc.body.order.total).toBe(2600);
    expect(acc.body.order.contact.farmerPhone).toBe('9000000001');
    expect((await Listing.findById(tomato._id)).quantityAvailable).toBe(300);
    await act(f, 'ready');
    await act(f, 'delivered');
    expect((await act(f, 'mark_paid')).body.order.paymentStatus).toBe('paid');
    expect((await act(b, 'complete')).body.order.status).toBe('completed');
    expect((await request(app).post(`/api/orders/${id}/rate`).set(auth(b)).send({ stars: 4 })).status).toBe(201);
    expect((await request(app).post(`/api/orders/${id}/rate`).set(auth(b)).send({ stars: 5 })).status).toBe(409);
    expect((await User.findById(farmer._id)).ratingCount).toBe(1);
  });

  test('TC-ORD-02 wrong role and wrong state are refused', async () => {
    const b = await login(app, '9100000001');
    const f = await login(app, '9000000001');
    const o = await request(app).post('/api/orders').set(auth(b)).send({ listingId: String(tomato._id), quantityKg: 50 });
    const id = o.body.order._id;
    expect((await request(app).post(`/api/orders/${id}/action`).set(auth(b)).send({ action: 'accept' })).status).toBe(403);
    expect((await request(app).post(`/api/orders/${id}/action`).set(auth(f)).send({ action: 'delivered' })).status).toBe(409);
    const other = await login(app, '9100000002');
    expect((await request(app).get(`/api/orders/${id}`).set(auth(other))).status).toBe(403);
  });

  test('TC-ORD-03 transactions prevent overselling', async () => {
    const b1 = await login(app, '9100000001');
    const b2 = await login(app, '9100000002');
    const f = await login(app, '9000000003');
    const o1 = await request(app).post('/api/orders').set(auth(b1)).send({ listingId: String(chilli._id), quantityKg: 40 });
    const o2 = await request(app).post('/api/orders').set(auth(b2)).send({ listingId: String(chilli._id), quantityKg: 40 });
    const a1 = await request(app).post(`/api/orders/${o1.body.order._id}/action`).set(auth(f)).send({ action: 'accept' });
    const a2 = await request(app).post(`/api/orders/${o2.body.order._id}/action`).set(auth(f)).send({ action: 'accept' });
    expect([a1.status, a2.status].sort()).toEqual([200, 409]);
    expect((await Listing.findById(chilli._id)).quantityAvailable).toBe(20);
  });

  test('TC-ORD-04 Stripe checkout and confirmation mark the order paid', async () => {
    const b = await login(app, '9100000001');
    const f = await login(app, '9000000001');
    const o = await request(app).post('/api/orders').set(auth(b)).send({ listingId: String(tomato._id), quantityKg: 50, paymentMethod: 'online' });
    const id = o.body.order._id;
    expect((await request(app).post('/api/payments/checkout').set(auth(b)).send({ orderId: id })).status).toBe(409); // not accepted yet
    await request(app).post(`/api/orders/${id}/action`).set(auth(f)).send({ action: 'accept' });
    const c = await request(app).post('/api/payments/checkout').set(auth(b)).send({ orderId: id });
    expect(c.body.url).toMatch(/^https:\/\/checkout\.stripe\.com/);
    retrieveSession.mockResolvedValueOnce({ id: 'cs_test_123', payment_status: 'paid', metadata: { orderId: id }, amount_total: 135000, currency: 'inr', payment_intent: 'pi_1' });
    const conf = await request(app).post('/api/payments/confirm').set(auth(b)).send({ sessionId: 'cs_test_123' });
    expect(conf.body.paid).toBe(true);
    expect((await Order.findById(id)).payment.provider).toBe('stripe');
  });

  test('TC-ORD-05 cancel after acceptance returns stock', async () => {
    const b = await login(app, '9100000001');
    const f = await login(app, '9000000001');
    const o = await request(app).post('/api/orders').set(auth(b)).send({ listingId: String(tomato._id), quantityKg: 100 });
    const id = o.body.order._id;
    await request(app).post(`/api/orders/${id}/action`).set(auth(f)).send({ action: 'accept' });
    expect((await Listing.findById(tomato._id)).quantityAvailable).toBe(300);
    await request(app).post(`/api/orders/${id}/action`).set(auth(b)).send({ action: 'cancel' });
    expect((await Listing.findById(tomato._id)).quantityAvailable).toBe(400);
  });
});

describe('Demands and admin (FR7, FR13)', () => {
  test('TC-DEM-01 demand notifies only verified farmers within the radius', async () => {
    const b = await login(app, '9100000001');
    const r = await request(app).post('/api/demands').set(auth(b)).send({ crop: 'peas', quantityKg: 80, neededBy: today(2), radiusKm: 8 });
    expect(r.status).toBe(201);
    expect(r.body.notifiedFarmers).toBe(1); // Kasna is ~5 km away, Dadri ~12 km
    expect(await Notification.countDocuments({ type: 'demand', user: farmer._id })).toBe(1);
  });

  test('TC-DEM-02 farmer responds once', async () => {
    const b = await login(app, '9100000001');
    const f = await login(app, '9000000001');
    const d = await request(app).post('/api/demands').set(auth(b)).send({ crop: 'potato', quantityKg: 300, neededBy: today(3), radiusKm: 25 });
    const list = await request(app).get('/api/demands/nearby').set(auth(f));
    expect(list.body.demands).toHaveLength(1);
    const id = d.body.demand._id;
    expect((await request(app).post(`/api/demands/${id}/respond`).set(auth(f)).send({ pricePerKg: 15, quantityKg: 300 })).status).toBe(200);
    expect((await request(app).post(`/api/demands/${id}/respond`).set(auth(f)).send({ pricePerKg: 15, quantityKg: 300 })).status).toBe(409);
  });

  test('TC-ADM-01 stats and dispute resolution', async () => {
    const b = await login(app, '9100000001');
    const f = await login(app, '9000000001');
    const admin = await login(app, '9999999999');
    const o = await request(app).post('/api/orders').set(auth(b)).send({ listingId: String(tomato._id), quantityKg: 50 });
    const id = o.body.order._id;
    await request(app).post(`/api/orders/${id}/action`).set(auth(f)).send({ action: 'accept' });
    await request(app).post(`/api/orders/${id}/action`).set(auth(b)).send({ action: 'dispute', reason: 'Some tomatoes spoiled' });
    expect((await request(app).get('/api/admin/disputes').set(auth(admin))).body.orders).toHaveLength(1);
    expect((await request(app).post(`/api/admin/orders/${id}/resolve`).set(auth(admin)).send({ resolution: 'Refunded 5 kg' })).status).toBe(200);
    const s = await request(app).get('/api/admin/stats').set(auth(admin));
    expect(s.body.users.total).toBe(5);
    expect(s.body.outcomes.avgPremiumVsMandiPct).toBeCloseTo(5.9, 1);
  });
});
