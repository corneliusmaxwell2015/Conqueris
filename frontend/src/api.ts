// Lightweight API client for FightForge AI
import { storage } from "@/src/utils/storage";

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL!;

export const COLORS = {
  bg: "#0A0A0A",
  surface: "#121212",
  surfaceElevated: "#1A1A1A",
  primary: "#FF3B30",
  primaryHover: "#D62828",
  secondary: "#007AFF",
  text: "#FFFFFF",
  textMuted: "#A1A1AA",
  border: "#27272A",
  success: "#32D74B",
  warning: "#FFCC00",
  gold: "#FFD700",
};

export type User = {
  id: string;
  email: string;
  display_name: string;
  current_weight_lbs?: number | null;
  target_weight_lbs?: number | null;
  height_in?: number | null;
  reach_in?: number | null;
  stance?: string | null;
  tier?: string;
  tier_expires_at?: string | null;
  created_at: string;
};

export type Fighter = {
  id: string;
  name: string;
  nickname?: string | null;
  discipline: string;
  stance: string;
  height_in: number;
  reach_in: number;
  weight_lbs: number;
  record: string;
  speed: number;
  power: number;
  agility: number;
  fight_iq: number;
  boxing: number;
  muay_thai: number;
  karate: number;
  wrestling: number;
  bjj: number;
  bio: string;
  image_url?: string | null;
};

export type Marker = {
  id: string;
  timestamp_sec: number;
  event_type: string;
  label?: string | null;
  notes?: string | null;
};

export type Video = {
  id: string;
  user_id: string;
  title: string;
  description?: string | null;
  duration_sec?: number | null;
  source: string;
  youtube_url?: string | null;
  external_url?: string | null;
  external_thumbnail_url?: string | null;
  platform?: string | null;
  thumbnail_base64?: string | null;
  video_base64?: string | null;
  markers: Marker[];
  ai_analysis?: string | null;
  ai_fight_metadata?: any;
  created_at: string;
};

export type UrlPreview = {
  url: string;
  platform: string;
  title?: string | null;
  description?: string | null;
  thumbnail_url?: string | null;
  duration_sec?: number | null;
  site_name?: string | null;
};

export type FightCampWeek = {
  week: number;
  focus: string;
  monday: string;
  tuesday: string;
  wednesday: string;
  thursday: string;
  friday: string;
  saturday: string;
  sunday: string;
};

export type FightCamp = {
  id: string;
  weeks: number;
  plan: FightCampWeek[];
  raw_text: string;
};

export type FightResult = {
  id: string;
  user_id: string;
  opponent_name: string;
  bout_date: string;
  outcome: string;
  round_stoppage?: number | null;
  notes?: string | null;
  created_at: string;
};

export type TransformationLog = {
  id: string;
  user_id: string;
  weight_lbs: number;
  body_fat_pct?: number | null;
  photo_base64?: string | null;
  notes?: string | null;
  log_date: string;
};

let _token: string | null = null;

export async function loadToken(): Promise<string | null> {
  if (_token) return _token;
  _token = (await storage.secureGet("ff_token", "")) as string;
  return _token || null;
}

export async function setToken(t: string | null) {
  _token = t;
  if (t) await storage.secureSet("ff_token", t);
  else await storage.secureRemove("ff_token");
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await loadToken();
  const res = await fetch(`${BASE}/api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      msg = j.detail || msg;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  register: (email: string, password: string, display_name: string) =>
    req<{ token: string; user: User }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, display_name }),
    }),
  login: (email: string, password: string) =>
    req<{ token: string; user: User }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => req<User>("/auth/me"),
  updateMe: (patch: Partial<User>) =>
    req<User>("/auth/me", { method: "PATCH", body: JSON.stringify(patch) }),

  listFighters: () => req<Fighter[]>("/fighters"),
  getFighter: (id: string) => req<Fighter>(`/fighters/${id}`),

  createVideo: (payload: Partial<Video>) =>
    req<Video>("/videos", { method: "POST", body: JSON.stringify(payload) }),
  listVideos: () => req<Video[]>("/videos"),
  getVideo: (id: string) => req<Video>(`/videos/${id}`),
  deleteVideo: (id: string) => req<{ deleted: string }>(`/videos/${id}`, { method: "DELETE" }),
  addMarker: (videoId: string, marker: Omit<Marker, "id">) =>
    req<Video>(`/videos/${videoId}/markers`, {
      method: "POST",
      body: JSON.stringify(marker),
    }),
  deleteMarker: (videoId: string, markerId: string) =>
    req<Video>(`/videos/${videoId}/markers/${markerId}`, { method: "DELETE" }),

  addFightResult: (p: Omit<FightResult, "id" | "user_id" | "created_at">) =>
    req<FightResult>("/fight-results", { method: "POST", body: JSON.stringify(p) }),
  listFightResults: () => req<FightResult[]>("/fight-results"),

  addTransformation: (p: Omit<TransformationLog, "id" | "user_id" | "log_date">) =>
    req<TransformationLog>("/transformation-logs", { method: "POST", body: JSON.stringify(p) }),
  listTransformation: () => req<TransformationLog[]>("/transformation-logs"),

  styleCoach: (opponent_description: string, target_fighter_id?: string, user_notes?: string) =>
    req<{ recommendation: string; style_name?: string; drills: string[] }>("/ai/style-coach", {
      method: "POST",
      body: JSON.stringify({ opponent_description, target_fighter_id, user_notes }),
    }),
  analyzeVideo: (video_id: string) =>
    req<{ analysis: string; detected_events: any[] }>("/ai/analyze-video", {
      method: "POST",
      body: JSON.stringify({ video_id }),
    }),

  // Billing
  billingStatus: () =>
    req<{
      tier: string;
      tier_expires_at: string | null;
      days_remaining: number | null;
      pricing: Record<string, { amount: number; days: number; label: string }>;
    }>("/billing/status"),
  billingCheckout: (tier: "pro" | "elite") =>
    req<{ url: string; session_id: string; tier: string; amount: number }>("/billing/checkout", {
      method: "POST",
      body: JSON.stringify({ tier }),
    }),
  billingCheckoutStatus: (session_id: string) =>
    req<{ session_id: string; status: string; payment_status: string; tier_applied: boolean; user: User }>(
      `/billing/checkout/${session_id}`,
    ),
  billingDevSimulatePaid: (session_id: string) =>
    req<{ applied?: boolean; already_complete?: boolean; tier?: string; user: User }>(
      `/billing/dev/simulate-paid/${session_id}`,
      { method: "POST" },
    ),

  // Google OAuth
  googleAuth: (session_token: string) =>
    req<{ token: string; user: User }>("/auth/google", {
      method: "POST",
      body: JSON.stringify({ session_token }),
    }),

  // URL importer
  urlPreview: (url: string) =>
    req<UrlPreview>("/videos/url-preview", { method: "POST", body: JSON.stringify({ url }) }),
  importUrl: (url: string, enrich_ai = true) =>
    req<Video>("/videos/import-url", {
      method: "POST",
      body: JSON.stringify({ url, enrich_ai }),
    }),

  // AI: body comp + camp
  bodyComposition: (photo_base64: string, notes?: string) =>
    req<{ analysis: string; estimated_body_fat?: string }>("/ai/body-composition", {
      method: "POST",
      body: JSON.stringify({ photo_base64, notes }),
    }),
  generateCamp: (opponent_description: string, target_fighter_id?: string, weeks = 6, fight_date?: string) =>
    req<FightCamp>("/fight-camp/generate", {
      method: "POST",
      body: JSON.stringify({ opponent_description, target_fighter_id, weeks, fight_date }),
    }),
  getCamp: () => req<FightCamp | null>("/fight-camp"),

  // Fighter enrichment via Wikipedia + AI
  enrichFighter: (name: string) =>
    req<{
      source: string;
      wiki_title?: string | null;
      wiki_url?: string | null;
      proposed: Fighter;
      raw_extract?: string | null;
    }>("/fighters/enrich", { method: "POST", body: JSON.stringify({ name }) }),
  saveFighter: (fighter: Fighter) =>
    req<Fighter>("/fighters", { method: "POST", body: JSON.stringify(fighter) }),
};

export const SENSEI_AVATAR =
  "https://customer-assets.emergentagent.com/job_combat-recorder/artifacts/n6xz14bi_Gemini_Generated_Image_7oo4x07oo4x07oo4.png";
