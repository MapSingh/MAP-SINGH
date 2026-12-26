# MapSingh

Interactive map and MCQ practice for Classes 7–12, with Google Sign-In, Razorpay Pro checkout, and a server-side AI coach.

The same web app is installable as a phone app (PWA). An Android Trusted Web Activity wrapper can be packaged from `twa-manifest.json` after the site is live on HTTPS.

## Requirements

- Node.js 22+
- npm
- Firebase project with Google Auth and Firestore
- Razorpay keys for paid checkout
- OpenRouter API key for AI Coach and Hindi translation

## Setup

```bash
npm ci
cp .env.example .env
```

Fill in `.env`. In production these are required:

- `ENTITLEMENT_SECRET` — at least 32 characters
- `FIREBASE_SERVICE_ACCOUNT` — service-account JSON so the server can write billing documents
- `BILLING_STORE_PATH` — persistent directory for orders, subscriptions, quotas, and Hindi cache
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `OPENROUTER_API_KEY` — preferred. `GEMINI_API_KEY` is accepted only as a fallback

Default AI model: `qwen/qwen3.7-flash` through OpenRouter. This is far cheaper than Gemini Helium. Fallbacks are `deepseek/deepseek-v4.1-flash-1214` and `google/gemini-3.5-flash-lite`.

Deploy Firestore rules from this repo:

```bash
npx firebase-tools deploy --only firestore:rules
```

Add the production domain to Firebase Authentication authorized domains. Google Sign-In uses a popup on desktop and a redirect on installed/iOS app views.

## Scripts

```bash
npm run dev
npm run lint
npm test
npm run build
npm start
```

Docker:

```bash
docker build -t mapsingh .
docker run --env-file .env -e BILLING_STORE_PATH=/data -v mapsingh-data:/data -p 3000:3000 mapsingh
```

## Phone app

1. Host the production site on HTTPS.
2. Students can tap **Install App** in Chrome, or Add to Home Screen on iPhone.
3. For Play Store, package a Trusted Web Activity from `twa-manifest.json` after replacing the host and Play signing SHA-256 in `public/.well-known/assetlinks.json`.
4. Digital Pro sold inside a Play-distributed Android app may need Play Billing. The website checkout uses Razorpay.

## Legal pages

- `/privacy`
- `/terms`
- `/refund`
- `/delete-account`
- 


