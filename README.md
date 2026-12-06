# Farm-to-Buyer 🌾

**A geo-enabled web platform for transparent local agricultural trade**
CSET400C Capstone, Bennett University · Priyanshu Kumar (E23CSEU1958) & Ayush Singh (E23CSEU1957) · Mentor: Sudhanshu Gupta

Farmers list produce. Nearby bulk buyers (hostel messes, canteens, kirana stores, restaurants) find it within a radius, compare the asking price with the live mandi rate, negotiate and order. Orders update live until delivery; buyers pay by cash on delivery or online with Stripe. Admins verify users and resolve disputes.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19 (Vite), Tailwind CSS 4, PWA, TanStack Query, react-hook-form + zod, i18next (Hindi + English), Leaflet + OpenStreetMap |
| Backend | Node.js + Express 5, JWT auth with farmer / buyer / admin roles, zod validation, Helmet, rate limiting |
| Database | MongoDB Atlas + Mongoose, 2dsphere geospatial indexes (`$geoNear`, `$nearSphere`), multi-document transactions for orders |
| Realtime | Socket.IO (per-user rooms) |
| Services | Message Central VerifyNow (SMS OTP), Upstash Redis (OTP state, rate limits, cache), Cloudinary (photos), Stripe Checkout test mode (payments + webhook), data.gov.in Agmarknet API (live mandi prices) |
| DevOps / testing | GitHub Actions CI, Jest + Supertest with in-memory MongoDB replica set, Playwright end-to-end; Render (API) + Vercel (web) |

## 1. Create the free accounts (about 20 minutes)

| Service | What to copy into `server/.env` |
|---|---|
| [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register) | Create a free **M0** cluster → *Database Access*: add a user → *Network Access*: add `0.0.0.0/0` → *Connect → Drivers*: copy the URI and add a database name, e.g. `...mongodb.net/farm_to_buyer?retryWrites=true&w=majority` → `MONGODB_URI` |
| [Upstash](https://upstash.com) | *Create Database* (Redis, region Mumbai) → copy the `rediss://default:...@....upstash.io:6379` URL → `REDIS_URL` |
| [Message Central](https://www.messagecentral.com) | Sign up for VerifyNow (free test credits) → console home shows **Customer ID** → `MC_CUSTOMER_ID`; then either *Generate authToken* → `MC_AUTH_TOKEN`, or put your account password and email in `MC_PASSWORD` / `MC_EMAIL` |
| [Cloudinary](https://cloudinary.com) | Dashboard → *Product environment credentials* → `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| [Stripe](https://dashboard.stripe.com) | Switch on **Test mode** → *Developers → API keys* → secret key `sk_test_...` → `STRIPE_SECRET_KEY` |
| [data.gov.in](https://data.gov.in) | Sign in → *My Account* → API key → `DATA_GOV_IN_API_KEY` |

Also set `JWT_SECRET` (any long random text) and `ADMIN_PHONES` (your own mobile number; it becomes admin on first login).

## 2. Run it locally

Requirements: Node.js 20 or newer.

```bash
npm run install:all                 # installs root, server and client
cp server/.env.example server/.env  # then paste your keys into server/.env
npm run check:env                   # tests every key against the real service
npm run seed                        # loads demo farmers, buyers, listings + today's mandi prices
npm run dev                         # API on :5050, web app on :5173
```

Open http://localhost:5173 and log in with your phone number; the OTP arrives by SMS.

**Demo accounts.** The seed creates 6 farmers, 5 buyers and 13 listings around Greater Noida and Ghaziabad. To log in *as* the main demo farmer and buyer, set `SEED_FARMER_PHONE` and `SEED_BUYER_PHONE` in `.env` to two real numbers you can receive SMS on (yours and your teammate's) before running `npm run seed`.

**No SMS credits left?** Set `OTP_PROVIDER=console` in `server/.env`; the code is printed in the server terminal. This mode is refused when `NODE_ENV=production`.

**Stripe card for testing:** `4242 4242 4242 4242`, any future expiry, any CVC.

## 3. Tests

```bash
npm test      # 17 API tests + 4 unit tests (Jest + Supertest, in-memory MongoDB replica set; no keys needed)
npm run e2e   # Playwright, with the app running (npm run dev). Set E2E_BASE_URL to test the deployed site.
```

The first `npm test` downloads a MongoDB binary (~100 MB) for the in-memory database. GitHub Actions runs the API tests and the web build on every push (`.github/workflows/ci.yml`).

## 4. Deploy

**API on Render** (supports Socket.IO): push to GitHub → Render → *New → Blueprint* → select the repo (`render.yaml`) → fill the secret environment variables (same as `.env`, plus `CLIENT_URL` = your Vercel URL). Health check: `/api/health`.

**Web app on Vercel:** *Add New Project* → import the repo → **Root Directory: `client`** → environment variable `VITE_API_URL` = your Render URL → Deploy.

**Stripe webhook (deployed only):** Stripe → *Developers → Webhooks* → endpoint `https://<render-url>/api/payments/webhook`, event `checkout.session.completed` → copy the signing secret into `STRIPE_WEBHOOK_SECRET` on Render. Locally the app confirms payments when Stripe redirects back, so no webhook is needed.

Note: Render's free tier sleeps after 15 minutes idle; open the API URL a minute before a demo.

## Project structure

```
server/
  src/config/      env validation (zod), MongoDB, Redis, crop list + order rules
  src/models/      User, Listing, Order, Demand, Rating, Notification, MandiPrice (Mongoose)
  src/services/    otp (VerifyNow), media (Cloudinary), payments (Stripe), mandi (data.gov.in), notifier (Socket.IO)
  src/routes/      auth, listings, orders, payments, demands, admin, misc (meta, mandi, uploads, notifications, health)
  scripts/         seed, syncMandi, checkEnv
  tests/           api.test.js, unit.test.js
client/
  src/pages/       Landing, Login/Register, Browse, ListingDetail, FarmerHome, NewListing, FarmerListings,
                   FarmerDemands, BuyerDemands, Orders, OrderDetail, Mandi, Profile, Admin
  src/lib/         axios client, auth (TanStack Query), live updates, i18n
  e2e/             Playwright tests
render.yaml, client/vercel.json, .github/workflows/ci.yml
```

## Requirement coverage

| ID | Requirement | Implementation |
|---|---|---|
| FR1 | Phone + OTP login, roles | VerifyNow SMS, Redis OTP state and limits, JWT roles |
| FR2 | Admin verification before trading | `pending` status, admin queue, `requireVerified` |
| FR3 | Listing with photos | Cloudinary upload, 3-step form |
| FR4 | Radius search by crop | MongoDB `$geoNear` on 2dsphere index, list + map |
| FR5 | Order or counter-offer | Offer → counter → accept rule table |
| FR6 | Live status flow | Socket.IO rooms, MongoDB transactions for stock |
| FR7 | Pre-harvest demand | `$nearSphere` notifies verified farmers in radius |
| FR8 | Mandi reference price | Daily data.gov.in sync, history in MongoDB |
| FR9 | Online or cash payment | Stripe Checkout (test) + webhook; COD confirmation |
| FR10 | Ratings | One rating per side per completed order |
| FR11 | Hindi + English | i18next |
| FR12 | Fair-price suggestion | 14-day mandi range |
| FR13 | Admin dashboard | Stats, pilot outcome metrics, disputes, mandi sync |
