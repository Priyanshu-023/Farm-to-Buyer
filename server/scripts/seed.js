// npm run seed  -> loads demo farmers, buyers, listings, orders and demands into MongoDB.
// Existing data is removed first (pass --keep to only add when the database is empty).
// Set SEED_FARMER_PHONE / SEED_BUYER_PHONE in .env to your own numbers so you can log in as those demo accounts.
const env = require('../src/config/env');
const { connectDB, mongoose } = require('../src/config/db');
const { User, Listing, Order, Demand, Rating, Notification } = require('../src/models');
const { syncMandiPrices, latestReference } = require('../src/services/mandi');
const { getRedis } = require('../src/config/redis');

const pt = (lng, lat) => ({ type: 'Point', coordinates: [lng, lat] });
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); d.setHours(8, 0, 0, 0); return d; };
const endOf = (o) => { const d = day(o); d.setHours(23, 59, 59, 0); return d; };
const hoursAgo = (h) => new Date(Date.now() - h * 3600000);

async function main() {
  await connectDB();
  const keep = process.argv.includes('--keep');
  if (keep && (await User.countDocuments({ role: { $ne: 'admin' } })) > 0) {
    console.log('Database already has users; nothing seeded (--keep).');
    return;
  }
  if (!keep) await Promise.all([User.deleteMany({ role: { $ne: 'admin' } }), Listing.deleteMany({}), Order.deleteMany({}), Demand.deleteMany({}), Rating.deleteMany({}), Notification.deleteMany({})]);

  const farmerPhone = process.env.SEED_FARMER_PHONE || '9000000001';
  const buyerPhone = process.env.SEED_BUYER_PHONE || '9100000001';

  const farmers = await User.insertMany([
    { phone: farmerPhone, name: 'Ramesh Yadav', role: 'farmer', status: 'verified', village: 'Kasna', district: 'Gautam Buddh Nagar', address: 'Near Shiv Mandir, Kasna', location: pt(77.531, 28.442), language: 'hi', verifiedAt: hoursAgo(300) },
    { phone: '9000000002', name: 'Sunita Devi', role: 'farmer', status: 'verified', village: 'Dankaur', district: 'Gautam Buddh Nagar', address: 'Main road, Dankaur', location: pt(77.553, 28.352), language: 'hi', verifiedAt: hoursAgo(300) },
    { phone: '9000000003', name: 'Mahesh Bhati', role: 'farmer', status: 'verified', village: 'Dadri', district: 'Gautam Buddh Nagar', address: 'GT Road, Dadri', location: pt(77.553, 28.553), verifiedAt: hoursAgo(300) },
    { phone: '9000000004', name: 'Kuldeep Nagar', role: 'farmer', status: 'verified', village: 'Dujana', district: 'Gautam Buddh Nagar', location: pt(77.602, 28.528), verifiedAt: hoursAgo(300) },
    { phone: '9000000005', name: 'Rajpal Singh', role: 'farmer', status: 'verified', village: 'Dasna', district: 'Ghaziabad', location: pt(77.523, 28.677), verifiedAt: hoursAgo(300) },
    { phone: '9000000006', name: 'Geeta Chauhan', role: 'farmer', status: 'verified', village: 'Rabupura', district: 'Gautam Buddh Nagar', location: pt(77.603, 28.254), verifiedAt: hoursAgo(300) },
    { phone: '9000000007', name: 'Vikram Sharma', role: 'farmer', status: 'pending', village: 'Chhapraula', district: 'Gautam Buddh Nagar', location: pt(77.475, 28.597) },
  ]);
  const buyers = await User.insertMany([
    { phone: buyerPhone, name: 'Anil Gupta', role: 'buyer', status: 'verified', businessName: 'Bennett University Mess', district: 'Gautam Buddh Nagar', address: 'Tech Zone II, Greater Noida', location: pt(77.5843, 28.4507), verifiedAt: hoursAgo(300) },
    { phone: '9100000002', name: 'Pooja Agarwal', role: 'buyer', status: 'verified', businessName: 'Agarwal Kirana Store', district: 'Gautam Buddh Nagar', address: 'Pari Chowk, Greater Noida', location: pt(77.51, 28.4652), verifiedAt: hoursAgo(300) },
    { phone: '9100000003', name: 'Imran Khan', role: 'buyer', status: 'verified', businessName: 'Knowledge Park Hostel Canteen', district: 'Gautam Buddh Nagar', address: 'Knowledge Park III', location: pt(77.49, 28.475), verifiedAt: hoursAgo(300) },
    { phone: '9100000004', name: 'Neha Tyagi', role: 'buyer', status: 'verified', businessName: 'Tyagi Dhaba & Restaurant', district: 'Ghaziabad', address: 'Raj Nagar Extension', location: pt(77.45, 28.69), verifiedAt: hoursAgo(300) },
    { phone: '9100000005', name: 'Suresh Jain', role: 'buyer', status: 'pending', businessName: 'Jain Sabzi Wholesale', district: 'Ghaziabad', address: 'Vijay Nagar', location: pt(77.43, 28.65) },
  ]);
  const [f1, f2, f3, f4, f5, f6] = farmers;
  const [b1, b2, b3] = buyers;

  const L = (f, crop, qty, price, harvest, extra = {}) => ({
    farmer: f._id, crop, quantityKg: qty, quantityAvailable: qty, pricePerKg: price, harvestDate: day(harvest), availableUntil: endOf(harvest + 6),
    location: f.location, village: f.village, district: f.district, createdAt: hoursAgo(30), ...extra,
  });
  const listings = await Listing.insertMany([
    L(f1, 'tomato', 400, 27, 0, { variety: 'Desi', description: 'Fresh red tomatoes, hand picked this morning.' }),
    L(f1, 'spinach', 120, 18, 0, { description: 'Tender palak, washed and bundled.' }),
    L(f2, 'potato', 1500, 15, -2, { variety: 'Kufri Bahar', grade: 'B', minOrderKg: 50 }),
    L(f2, 'cauliflower', 300, 20, 1, { description: 'Harvest tomorrow, pre-book now.' }),
    L(f3, 'onion', 800, 33, -3, { variety: 'Nashik red', minOrderKg: 25 }),
    L(f3, 'carrot', 250, 24, 0),
    L(f4, 'okra', 150, 34, 0, { description: 'Small tender bhindi.' }),
    L(f4, 'green_chilli', 60, 42, 0, { minOrderKg: 5 }),
    L(f5, 'cabbage', 500, 13, -1),
    L(f5, 'bottle_gourd', 200, 16, 0),
    L(f6, 'peas', 180, 48, 2, { description: 'Sweet matar, ready in 2 days.' }),
    L(f6, 'guava', 220, 36, 0, { variety: 'Allahabad Safeda' }),
    L(f1, 'brinjal', 200, 22, -1, { quantityAvailable: 140, createdAt: hoursAgo(60) }),
  ]);
  const byCrop = (c, f) => listings.find((l) => l.crop === c && String(l.farmer) === String(f._id));

  // Pull live mandi prices first (if a key is set) so orders can record the reference price.
  await syncMandiPrices({ log: () => {} }).catch(() => {});
  const ref = async (c) => (await latestReference(c))?.modalPrice;

  const brinjal = byCrop('brinjal', f1);
  const o1 = await Order.create({
    listing: brinjal._id, buyer: b1._id, farmer: f1._id, crop: 'brinjal', quantityKg: 60, askPricePerKg: 22, offerPricePerKg: 22,
    agreedPricePerKg: 22, total: 1320, mandiRefAtOrder: await ref('brinjal'), listingCreatedAt: brinjal.createdAt, status: 'completed',
    paymentStatus: 'paid', payment: { provider: 'cash', amount: 1320, currency: 'inr', paidAt: hoursAgo(30) },
    acceptedAt: hoursAgo(48), completedAt: hoursAgo(30),
    history: [
      { status: 'placed', by: 'buyer', price: 22, at: hoursAgo(50) }, { status: 'accepted', by: 'farmer', at: hoursAgo(48) },
      { status: 'ready', by: 'farmer', at: hoursAgo(40) }, { status: 'delivered', by: 'farmer', at: hoursAgo(32) },
      { status: 'paid', by: 'farmer', at: hoursAgo(31) }, { status: 'completed', by: 'buyer', at: hoursAgo(30) },
    ],
  });
  await Rating.insertMany([
    { order: o1._id, rater: b1._id, ratee: f1._id, stars: 5, comment: 'Very fresh baingan, on time.' },
    { order: o1._id, rater: f1._id, ratee: b1._id, stars: 5, comment: 'Paid immediately.' },
  ]);
  await User.updateOne({ _id: f1._id }, { $inc: { ratingSum: 5, ratingCount: 1 } });
  await User.updateOne({ _id: b1._id }, { $inc: { ratingSum: 5, ratingCount: 1 } });

  const tomato = byCrop('tomato', f1);
  await Order.create({
    listing: tomato._id, buyer: b1._id, farmer: f1._id, crop: 'tomato', quantityKg: 80, askPricePerKg: 27, offerPricePerKg: 27,
    mandiRefAtOrder: await ref('tomato'), listingCreatedAt: tomato.createdAt, status: 'placed', note: 'Need by 7 am tomorrow for breakfast prep.',
    history: [{ status: 'placed', by: 'buyer', price: 27, at: hoursAgo(2) }],
  });
  const onion = byCrop('onion', f3);
  await Order.create({
    listing: onion._id, buyer: b3._id, farmer: f3._id, crop: 'onion', quantityKg: 100, askPricePerKg: 33, offerPricePerKg: 30,
    mandiRefAtOrder: await ref('onion'), listingCreatedAt: onion.createdAt, status: 'offered',
    history: [{ status: 'offered', by: 'buyer', price: 30, at: hoursAgo(5) }],
  });

  await Demand.insertMany([
    { buyer: b1._id, crop: 'potato', quantityKg: 300, neededBy: endOf(4), maxPricePerKg: 16, radiusKm: 30, note: 'Weekly requirement for the mess.', location: b1.location },
    { buyer: b2._id, crop: 'cauliflower', quantityKg: 120, neededBy: endOf(3), maxPricePerKg: 22, radiusKm: 25, location: b2.location },
  ]);

  console.log(`Seeded ${farmers.length} farmers, ${buyers.length} buyers, ${listings.length} listings, 3 orders, 2 demands.`);
  console.log(`Demo farmer login: ${farmerPhone}   Demo buyer login: ${buyerPhone}   Admin: ${env.adminPhones.join(', ') || '(set ADMIN_PHONES)'}`);
}

main()
  .catch((e) => { console.error('Seed failed:', e.message); process.exitCode = 1; })
  .finally(async () => { await mongoose.disconnect(); getRedis().disconnect(); });
