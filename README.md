# SmartPack

> **Understand any food label in 5 seconds.**  
> AI-powered packaged food label scanner, marketing claim verifier, and personalized nutrition companion.

SmartPack helps everyday shoppers decode complex ingredient lists, spot hidden sugars and additives, verify front-of-pack marketing claims against back-of-pack nutrition facts, and track daily sugar and sodium intake based on their personal dietary profile.

---

## Features

- **Back-of-Pack Label Scanner (`/api/scan-label`)**
  - Capture a live photo via device camera or upload an image (with automatic client-side compression).
  - Extracts product name, serving size, servings per pack, veg/non-veg indicator, expiry/best-before info, and the full ingredients list in printed order.
  - Parses nutrition facts per 100g with a live **per 100g / per serving** toggle.
  - Identifies **additives & E-numbers / INS codes** with plain-language explanations, declared & implied **allergens**, and **red-flag ingredients** ranked by severity (`1`–`3`).
  - Produces a `0–100` **Health Score**, a color-coded **Safe / Caution / Avoid** verdict, and generic healthier alternatives.

- **Label Lie Detector (`/api/lie-detector`)**
  - Upload both **front** and **back** photos of a food package to cross-check front-of-pack claims (e.g., *"No added sugar"*, *"Multigrain"*, *"High protein"*) against actual ingredients and nutrition data.
  - Marks each claim as **True**, **Misleading**, or **False** with factual evidence and an overall **Honesty Score (0–100)**.
  - **Sugar Splitting Detector**: Uncovers disguised sugar aliases (glucose syrup, maltodextrin, invert syrup, fruit juice concentrate, etc.) and visualizes sugar in teaspoons (`1 tsp = 4g`) per serving and per full pack.
  - **Serving-Size Trap**: Computes full-pack calories, sugar, sodium, and fat so multi-serving packs aren't underestimated.

- **Personalized Health & Diet Profiles**
  - Multi-select profile chips: `Diabetic`, `High BP`, `Nut allergy`, `Lactose intolerant`, `Vegan`, `Vegetarian`, `Gluten-free`, or `None`.
  - Automatically flags profile and allergen conflicts and escalates the verdict when incompatible ingredients are detected.

- **Personalized AI Swaps (`/api/personal-alternatives`)**
  - Generates 3–4 tailored, brand-neutral alternatives based on the scanned product, active health profiles, remaining daily sugar/sodium budget, and optional user preferences (e.g., *"Lower sugar"*, *"Similar crunch & taste"*, *"5-min homemade"*).

- **Side-by-Side Product Comparison**
  - Compare any two scanned or sample products head-to-head across health score, nutrition, red flags, and profile conflicts, with instant scan-into-slot support.

- **Scan History & Daily Intake Tracker**
  - Tracks cumulative estimated sugar (vs. 50g WHO daily ceiling) and sodium (vs. 2000mg WHO daily ceiling) across items scanned today.
  - Supports **Google Sign-In (Firebase Auth + Cloud Firestore)** for cross-device sync, as well as **Guest Mode** backed by browser `localStorage`.

- **Multilingual & Accessibility Ready**
  - Full UI and AI explanation support in **English**, **Tamil**, and **Hindi**.
  - Built-in **Read Verdict Aloud** text-to-speech (`Web Speech API`) and a **High Contrast** visual mode.
  - Includes built-in **Sample Labels** and **Sample Lie Detector Presets** (`Safe`, `Caution`, `Avoid`) so every workflow can be tested without a camera or API calls.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React |
| **Backend** | Express (`api/_app.js`, `server.ts`) + Vercel-compatible serverless entrypoints (`api/*.ts`) |
| **AI / Vision** | `@google/genai` (`gemini-4-hydrogen` primary with `gemini-3.1-flash-lite` fallback & structured JSON schemas) |
| **Auth & Database** | Firebase Authentication (Google Sign-In) & Cloud Firestore (`firebase-blueprint.json`, `firestore.rules`) |
| **Linting & Security** | TypeScript (`tsc --noEmit`), ESLint with `@firebase/eslint-plugin-security-rules` |

---

## Project Structure

```text
.
├── api/
│   ├── _app.js                    # Shared Express app, Gemini prompts, schemas, & resilience logic
│   ├── _app.d.ts                  # TypeScript declarations for Express app & Vercel wrapper
│   ├── health.ts                  # GET  /api/health
│   ├── scan-label.ts              # POST /api/scan-label
│   ├── lie-detector.ts            # POST /api/lie-detector
│   └── personal-alternatives.ts   # POST /api/personal-alternatives
├── src/
│   ├── components/
│   │   ├── CompareView.tsx        # Side-by-side product comparison
│   │   ├── ErrorBoundary.tsx      # React error boundary for runtime & Firestore errors
│   │   ├── HistoryView.tsx        # Daily sugar/sodium tracker & scan history list
│   │   ├── LieDetectorView.tsx    # Front-vs-back claim verifier & sugar-splitting UI
│   │   ├── LoginPage.tsx          # Google Sign-In & Guest Mode landing screen
│   │   ├── PersonalAlternativesPanel.tsx # Tailored healthier swap recommendations
│   │   ├── ProfileBar.tsx         # Active dietary profile summary bar
│   │   ├── ScanResultView.tsx     # Score gauge, verdict, nutrition, additives, & red flags
│   │   ├── ScannerBox.tsx         # Camera capture, upload, & scan overlay
│   │   └── ScoreGauge.tsx         # Visual 0–100 score ring
│   ├── data/
│   │   └── samples.ts             # Multilingual sample presets (Safe, Caution, Avoid, Lie Detector)
│   ├── utils/
│   │   └── nutrition.ts           # Image compression, per-serving scaling, conflict detection, TTS
│   ├── App.tsx                    # Main app shell, navigation, auth/sync state
│   ├── api-diagnostic.ts          # Client-side API diagnostics & safe JSON parsing
│   ├── firebase.ts                # Firebase initialization, Auth helpers, & Firestore CRUD/listeners
│   ├── i18n.ts                    # English, Tamil, and Hindi UI copy & profile labels
│   ├── index.css                  # Tailwind CSS v4 styles, animations, & high-contrast theme
│   ├── main.tsx                   # React root mount
│   └── types.ts                   # Shared TypeScript interfaces
├── server.ts                      # Unified Express + Vite dev/production server (port 3000)
├── firebase-applet-config.json    # Firebase project & Firestore database configuration
├── firebase-blueprint.json        # Firestore data model schema definitions
├── firestore.rules                # Hardened per-user Firestore security rules
├── eslint.config.mjs              # ESLint config for Firestore security rules
├── vercel.json                    # Vercel build & serverless rewrite configuration
├── metadata.json                  # App metadata & camera/Gemini capabilities
├── package.json
└── .env.example
```

---

## Getting Started

### Prerequisites

- **Node.js 22+** and **npm**
- A **Gemini API key** (for live label scanning, Lie Detector, and personalized swaps; sample presets work without a key)
- Optional: A **Firebase** project configured in `firebase-applet-config.json` for Google Sign-In and Firestore cloud sync (otherwise users can use Guest Mode)

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` (or configure secrets in your hosting environment):

```bash
cp .env.example .env
```

Set your Gemini API key:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

> **Note:** `server.ts` listens on `process.env.PORT` or defaults to `3000` on `0.0.0.0`.

### 3. Run in Development

```bash
npm run dev
```

This starts `server.ts` with `tsx watch`, serving both the Express `/api/*` endpoints and the Vite SPA middleware at `http://localhost:3000`.

### 4. Build & Run in Production

```bash
npm run build
NODE_ENV=production npm start
```

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the unified Express + Vite development server on port `3000` |
| `npm run build` | Builds the Vite React frontend into `dist/` |
| `npm start` | Starts `server.ts` (serves `dist/` when `NODE_ENV=production`) |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npx eslint firestore.rules` | Validates Firestore security rules using `@firebase/eslint-plugin-security-rules` |

---

## API Reference

All API endpoints are defined in `api/_app.js` and accept/return JSON.

### `GET /api/health`
Returns server health status, whether a Gemini API key is configured, and recent Gemini diagnostic metadata.

### `POST /api/scan-label`
Analyzes a back-of-pack food label image.
- **Body**: `{ image: string (base64 data URL), profiles: HealthProfileOption[], language: "English" | "Tamil" | "Hindi" }`
- **Returns**: Structured `ScanResult` (`product_name`, `ingredients`, `nutrition_per_100g`, `allergens`, `additives`, `red_flags`, `health_score`, `verdict`, `verdict_reason`, `score_explanation`, `healthier_alternatives`).

### `POST /api/lie-detector`
Verifies front-of-pack marketing claims against back-of-pack ingredients and nutrition.
- **Body**: `{ frontImage: string (base64 data URL), backImage: string (base64 data URL), profiles: HealthProfileOption[], language: AppLanguage }`
- **Returns**: Structured `LieDetectorResult` (`claims[]`, `sugar_names_found[]`, `sugar_teaspoons_per_serving`, `sugar_teaspoons_per_pack`, `full_pack_nutrition`, `honesty_score`, `summary`).

### `POST /api/personal-alternatives`
Generates tailored, brand-neutral healthier swaps.
- **Body**: `{ product: ScanResult, profiles: HealthProfileOption[], language: AppLanguage, dailyTracking?: DailyTrackingData | null, preference?: string }`
- **Returns**: `{ coach_summary: string, alternatives: PersonalAlternativeItem[] }`.

---

## Firestore Data Model & Security

When signed in with Google, user data is isolated per authenticated UID (`users/{userId}`) and validated by `firestore.rules` against `firebase-blueprint.json`:

- `/users/{userId}` — Profile chips (`profiles`) and preferred `language`
- `/users/{userId}/scans/{scanId}` — Saved scan results and metadata
- `/users/{userId}/dailyTracking/{dateKey}` — Daily cumulative sugar, sodium, and scan count (`YYYY-MM-DD`)

---

## Disclaimer

SmartPack provides consumer guidance based solely on visible packaged food label data. It is not medical advice, nutritional therapy, or a regulatory ruling. Always consult a qualified healthcare professional for medical dietary decisions and double-check physical packaging for severe allergies.