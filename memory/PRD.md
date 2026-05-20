# FightForge AI – Product Requirements

## Vision
AI-powered mobile fight intelligence platform. Fighters record/upload/import fight footage from their phone OR ANY platform (YouTube, ESPN, Paramount+, UFC Fight Pass, DAZN, Vimeo, Twitch, X/Twitter, Instagram, TikTok, Facebook), mark timeline events, browse legendary fighters DB, receive AI-generated counter-styles, generate AI 6-week fight camps, and run AI body composition analysis on progress photos. Monetized via Stripe (Free / PRO / ELITE).

## Stack
- Frontend: Expo SDK 54, React Native, Expo Router, expo-camera, expo-image-picker, expo-video, expo-web-browser, expo-linking, expo-secure-store
- Backend: FastAPI, Motor (MongoDB), JWT (email/password), Emergent Google OAuth, emergentintegrations (Gemini 2.5 Pro + Flash, Stripe via proxy)

## Subscription Tiers
- FREE: Fighters DB, manual markers, stopwatch, fight history, URL importer with AI fight ID, basic Style Coach
- PRO ($14.99/30d): + Unlimited AI Style Coach + AI Vision Video Analysis + all marker types + cloud video storage
- ELITE ($39.99/30d): + AI 6-Week Fight Camp generator + AI Body Composition + priority AI + Forge Lab

## Core Features (delivered across 3 phases)

### Phase 1 — Core MVP
- Email/password JWT auth (bcrypt), Fighters DB (10 seeded legends), Fighter detail, Video record/upload/play, 9 marker types, Style Coach (Gemini), Vision Video Analysis (Gemini multimodal), Fight history, Transformation tracker, MongoDB.

### Phase 2 — Monetization + Brand
- Stripe subscriptions via Emergent proxy (one-time 30-day passes), Webhook + polling fallback, Paywall, "Manage/Renew" in Profile, Sensei avatar in Dashboard / Coach / Output Card / Paywall, App Store metadata (bundleId, permissions).

### Phase 3 — Multi-platform Import + ELITE features + Google OAuth
- **Multi-platform URL importer**: YouTube (full oEmbed metadata + embed), ESPN/Paramount+/UFC Fight Pass/DAZN/Vimeo/Twitch/X/Instagram/TikTok/Facebook (OG/Twitter card scrape). AI fight identification (Gemini 2.5 Flash) parses title/description into structured `{fighter_a, fighter_b, event, weight_class, date, discipline}`.
- **Deep-link out**: "OPEN IN PLATFORM" button on imported videos opens the URL in the official app via `Linking.openURL`.
- **6-Week AI Fight Camp** (ELITE): Gemini synthesizes per-day plan (Mon-Sun × 6 weeks) tailored to user vs opponent. Persisted per-user, accessible via Forge Lab screen.
- **AI Body Composition** (ELITE): Gemini vision analyzes progress photo → estimated body fat range + muscle/posture report + camp focus suggestions.
- **Emergent Google OAuth**: "Continue with Google" button on Auth screen. Mobile uses `expo-web-browser` openAuthSessionAsync; web uses location.href redirect. Backend `POST /api/auth/google` verifies session_token via Emergent's session-data API, upserts user by email, issues internal JWT.
- **Tier gating**: `require_tier()` helper enforces ELITE on body-comp + fight-camp endpoints (402 Payment Required).

## App Store / Play Store Distribution
Use Emergent **Publish** button (top-right). Bundle ID `ai.fightforge.app`, version `1.0.0`, app description set in `app.json`.

## Known Limitations
- Emergent Stripe proxy doesn't support `GET checkout.sessions/{id}` retrieve. Polling endpoint falls back to db.payments (updated by webhook).
- ESPN+ / Paramount+ / UFC Fight Pass / DAZN videos cannot be embedded directly (DRM/ToS). Users open them in the official app and use FightForge's stopwatch + marker board synced via timestamps. This is by design — the only legal path.
- For production: replace `sk_test_emergent` with real Stripe secret key + webhook secret in `/app/backend/.env`.

## Testing
- Phase 1: 30/30 PASS
- Phase 2 (Billing): 14/15 PASS (1 known limitation around proxy retrieve)
- Phase 3 (Importer + OAuth + ELITE): 25/25 PASS

## Future Enhancements
- Full Stripe webhook signature verification (requires real webhook secret)
- ✅ ~~YouTube iframe playback embedded inside the app with native marker syncing~~ **DELIVERED Phase 4**
- ✅ ~~Wikipedia/SportRadar fighter metadata enrichment for user-added fighters~~ **DELIVERED Phase 5 (Wikipedia)**
- Refactor server.py into routers/ modules (flagged by testing agent — server.py is now 1414 lines)
- Optional: add SportRadar API key support alongside Wikipedia for official pro stats

## Phase 5 — User-Added Fighters with AI Enrichment (delivered)
- `POST /api/fighters/enrich {name}` — server-side Wikipedia opensearch + page summary + intro extracts (User-Agent compliant), then Gemini 2.5 Flash parses the extract into structured Fighter JSON with stat estimation (1-100 across speed/power/agility/IQ + boxing/muay_thai/karate/wrestling/BJJ).
- Returns `{source, wiki_title, wiki_url, proposed:Fighter, raw_extract}`. Frontend confirms then POSTs to `/api/fighters` to save.
- Fighters tab has a new "+ ADD" gold button (top-right). Modal: enter name → "FETCH" → preview card with avatar + animated stat bars + bio + Wikipedia attribution → "ADD TO DATABASE" persists.
- Backend testing: **12/12 PASS** (auth, 400/404/401 edge cases, real fighters parsed correctly, persistence round-trip verified).

## Phase 4 — In-App YouTube Playback with Synced Markers (delivered)
- `react-native-webview` installed; new `YouTubeEmbed` component (`/app/frontend/src/YouTubeEmbed.tsx`) loads the YouTube IFrame Player API inside a WebView (mobile) / iframe (web).
- 2-way JS bridge: `postMessage` from iframe sends `currentTime` every 500ms back to React Native via `onMessage` / `window.addEventListener('message')`. Commands (`seek`, `play`, `pause`) sent via `injectedJavaScript` (mobile) / `postMessage` (web).
- Video player route (`/app/frontend/app/video/[id].tsx`) now detects platform=="youtube" + parses video ID via `extractYouTubeId()` regex (supports watch?v=, youtu.be, embed/, shorts/) and renders the embed instead of the "Open in Platform" card.
- Live `currentTime` indicator above timeline; markers are stamped at the actual YouTube playback time.
- **Tap any marker row → player seeks to that exact timestamp** in the in-app YouTube player.
- "Open in YouTube" deep-link still available as a small icon button alongside the embed for users who prefer the native app.
