# AtlasQuiz

Interactive map and MCQ practice for Classes 7–12, with Google Sign-In, Razorpay Pro checkout, and a server-side AI coach.

## Requirements

- Node.js 22+
- npm
- Firebase project with Google Auth and Firestore
- Razorpay keys for paid checkout
- Gemini API key for AI Coach and Hindi translation

## Setup

```bash
npm ci
cp .env.example .env
```

Fill in `.env`. In production these are required:

- `ENTITLEMENT_SECRET` — at least 32 characters
- `FIREBASE_SERVICE_ACCOUNT` — service-account JSON so the server can write billing documents
- `BILLING_STORE_PATH` — persistent directory for orders, subscriptions, and quotas
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `GEMINI_API_KEY`

Deploy Firestore rules from this repo:

```bash
npx firebase-tools deploy --only firestore:rules
```

## Scripts

```bash
npm run dev
npm run lint
npm test
npm run build
npm start
```

## Legal pages

- `/privacy`
- `/terms`
- `/refund`
- `/delete-account`

This repository is the web app. A Play Store wrapper is not included. Digital Pro sold inside a Play-distributed app may need Play Billing.
