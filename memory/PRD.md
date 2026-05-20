# FightForge AI – Product Requirements

## Vision
AI-powered mobile fight intelligence platform. Fighters record/upload fight footage with their phone, mark timeline events (strikes, takedowns, rounds), browse a fighter database, and receive AI-generated counter-styles for upcoming opponents. Also supports transformation/weight-loss journey tracking. Monetized via Stripe subscriptions.

## Stack
- Frontend: Expo SDK 54, React Native, Expo Router, expo-camera, expo-image-picker, expo-video, expo-web-browser
- Backend: FastAPI, Motor (MongoDB), JWT auth (email/password), emergentintegrations (Gemini 2.5 Pro + Stripe via proxy)
- Billing: Stripe Checkout (one-time payment grants 30-day access pass per tier)
- AI Brand: "FightForge Sensei" — single avatar across Dashboard, Coach screen header, Coach AI output card, and Paywall hero

## Subscription Tiers
- FREE: Fighters DB browse, manual video markers, stopwatch, basic fight history
- PRO ($14.99 / 30 days): + Unlimited AI Style Coach, AI Vision Video Analysis, all marker event types
- ELITE ($39.99 / 30 days): + Transformation tracker AI, priority AI compute, custom fight camp drills

## Core Features (delivered)
- Auth: register/login with email + password (JWT, 30-day token, bcrypt)
- Fighter profile: stance, height, reach, current/target weight, tier badge
- Fighters DB: 10 seeded legends (Ali, Silva, Tyson, McGregor, Jones, Khabib, Mayweather, Adesanya, Saenchai, Mighty Mouse)
- Fighter detail view with hero, bio, 9 animated stat bars (Speed/Power/Agility/IQ + Boxing/Muay Thai/Karate/Wrestling/BJJ) and "Build Counter-Style" CTA
- Video Record/Upload: camera or gallery (expo-image-picker), base64 storage
- Video Player: expo-video with timeline scrubber, real-time strike markers, stopwatch fallback
- 9 marker types (jab/cross/hook/uppercut/kick/knee/elbow/takedown/submission/round_start/note) tappable at current playback time
- AI Style Coach: Gemini 2.5 Pro synthesizes custom counter-style with style name + drills, Sensei avatar branded UI
- AI Vision Video Analysis: Gemini multimodal analyzes uploaded thumbnail → tactical biomechanics report
- Fight History: log bouts (opponent, outcome, date)
- Transformation Tracker: weight log + trend, auto-updates user weight
- **Stripe Subscriptions**: Paywall screen with 3 tier cards (Free/PRO highlight/Elite gold), Stripe Checkout via Emergent proxy, webhook applies tier server-side, polling fallback via db.payments, "RESTORE PURCHASES" button, Profile screen "MANAGE/RENEW" button
- **Sensei brand integration**: Avatar in 3 placements (Dashboard live-feed card with dynamic quote, Coach screen header, Coach AI output report)
- **App Store ready**: app.json with bundle IDs (`ai.fightforge.app`), permissions for camera/mic/photos, infoPlist descriptions, adaptive icon, app description for listing

## App Store / Play Store Distribution
Use Emergent **Publish** button (top-right) to build `.ipa` (iOS) and `.aab` (Android) and submit to App Store / Google Play. Bundle ID: `ai.fightforge.app`. Version `1.0.0`, buildNumber `1`.

## Known Limitations
- Emergent Stripe proxy (`sk_test_emergent`) does NOT support `GET checkout.sessions/{id}` retrieval; polling endpoint relies on db.payments state (updated by webhook). Webhook IS reachable & implemented.
- Replace `sk_test_emergent` with a real Stripe secret key + webhook secret in `/app/backend/.env` for production.

## Future Enhancements
- Emergent Google OAuth login (UI hook prepared)
- Auto-extract video frames for vision analysis (currently uses thumbnail)
- 6-week fight camp programs
- Body composition AI photo analysis
- YouTube video import
