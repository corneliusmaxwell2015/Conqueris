# FightForge AI – Product Requirements

## Vision
AI-powered mobile fight intelligence platform. Fighters record/upload fight footage with their phone, mark timeline events (strikes, takedowns, rounds), browse a fighter database, and receive AI-generated counter-styles for upcoming opponents. Also supports transformation/weight-loss journey tracking.

## Stack
- Frontend: Expo SDK 54, React Native, Expo Router, expo-camera, expo-image-picker, expo-video
- Backend: FastAPI, Motor (MongoDB), JWT auth (email/password), emergentintegrations (Gemini 2.5 Pro)

## Core MVP Features (delivered)
- Auth: register/login with email + password (JWT, 30-day token, bcrypt)
- Fighter profile: stance, height, reach, current weight, target weight
- Fighters DB: 10 seeded legends (Ali, Silva, Tyson, McGregor, Jones, Khabib, Mayweather, Adesanya, Saenchai, Mighty Mouse). Stats: 1-100 ratings across speed/power/agility/IQ + boxing/muay thai/karate/wrestling/BJJ
- Fighter detail view: hero image, bio, animated stat bars
- Video Record/Upload: capture via camera OR upload from gallery, base64 stored on backend
- Video Player: expo-video player with timeline scrubber, real-time strike markers, stopwatch fallback for non-video clips
- Timeline Markers: tap event chips (jab/cross/hook/uppercut/kick/takedown/submission/round_start/note) at current playback time to annotate
- AI Style Coach: select opponent from DB + free-form notes → Gemini 2.5 Pro synthesizes custom counter-style with style name + drills
- AI Vision Video Analysis: Gemini multimodal analyzes uploaded video thumbnail/frame → tactical biomechanics report
- Fight History: log bouts (opponent, outcome, date)
- Transformation Tracker: log weight, view trend

## Future Enhancements
- Emergent Google OAuth login
- Auto-extract video thumbnail/frames for vision analysis
- 6-week fight camp programs with daily drills
- Body composition photo analysis (Gemini vision on progress photos)
- YouTube video import
- Stripe subscription tiers
