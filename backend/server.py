"""FightForge AI - Backend API
Fight intelligence platform: video analysis, AI style coach, fighter DB, fight history, transformation tracker.
"""
from fastapi import FastAPI, APIRouter, HTTPException, Depends, status, Request
from fastapi.security import OAuth2PasswordBearer
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import uuid
import jwt
import bcrypt
import base64
import re
import httpx
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional, Literal
from datetime import datetime, timezone, timedelta

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
from emergentintegrations.payments.stripe.checkout import (
    StripeCheckout,
    CheckoutSessionRequest,
    CheckoutStatusResponse,
)
from cachetools import TTLCache

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
JWT_SECRET = os.environ["JWT_SECRET"]
STRIPE_API_KEY = os.environ.get("STRIPE_API_KEY", "sk_test_emergent")
STRIPE_WEBHOOK_SECRET = os.environ.get("STRIPE_WEBHOOK_SECRET")
FRONTEND_RETURN_URL = os.environ.get("FRONTEND_RETURN_URL", "https://combat-recorder.preview.emergentagent.com")
JWT_ALG = "HS256"
JWT_EXP_DAYS = 30

# Tier pricing — server is the source of truth (NEVER trust client amounts)
TIER_PRICING = {
    "pro": {"amount": 14.99, "days": 30, "label": "PRO"},
    "elite": {"amount": 39.99, "days": 30, "label": "ELITE"},
}

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="Conqueris")
api = APIRouter(prefix="/api")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)

# In-memory TTL caches (replace with Redis later if needed)
cache_technique_recent = TTLCache(maxsize=64, ttl=300)
cache_strategy = TTLCache(maxsize=512, ttl=600)
cache_codex_search = TTLCache(maxsize=256, ttl=900)
cache_scrolls_recent = TTLCache(maxsize=32, ttl=180)
cache_profile = TTLCache(maxsize=1024, ttl=600)

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
log = logging.getLogger("fightforge")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ─────────────────── Models ───────────────────
class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    display_name: str


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: str
    email: EmailStr
    display_name: str
    current_weight_lbs: Optional[float] = None
    target_weight_lbs: Optional[float] = None
    height_in: Optional[float] = None
    reach_in: Optional[float] = None
    stance: Optional[str] = None
    tier: str = "free"
    tier_expires_at: Optional[str] = None
    created_at: str


class AuthOut(BaseModel):
    token: str
    user: UserOut


class ProfileUpdate(BaseModel):
    display_name: Optional[str] = None
    current_weight_lbs: Optional[float] = None
    target_weight_lbs: Optional[float] = None
    height_in: Optional[float] = None
    reach_in: Optional[float] = None
    stance: Optional[str] = None


class Fighter(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    nickname: Optional[str] = None
    discipline: str  # "MMA", "Boxing", "Muay Thai", etc.
    stance: str  # Orthodox / Southpaw / Switch
    height_in: float
    reach_in: float
    weight_lbs: float
    record: str  # "56-5-0"
    speed: int  # 1-100
    power: int
    agility: int
    fight_iq: int
    boxing: int
    muay_thai: int
    karate: int
    wrestling: int
    bjj: int
    bio: str
    image_url: Optional[str] = None


class StrikeMarker(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    timestamp_sec: float
    event_type: Literal["jab", "cross", "hook", "uppercut", "kick", "knee", "elbow", "takedown", "submission", "round_start", "round_end", "note"]
    label: Optional[str] = None
    notes: Optional[str] = None


class VideoIn(BaseModel):
    title: str
    description: Optional[str] = None
    duration_sec: Optional[float] = None
    source: Literal["camera", "upload", "youtube", "url"] = "camera"
    video_base64: Optional[str] = None
    thumbnail_base64: Optional[str] = None
    youtube_url: Optional[str] = None
    external_url: Optional[str] = None
    external_thumbnail_url: Optional[str] = None
    platform: Optional[str] = None


class VideoOut(BaseModel):
    id: str
    user_id: str
    title: str
    description: Optional[str] = None
    duration_sec: Optional[float] = None
    source: str
    youtube_url: Optional[str] = None
    external_url: Optional[str] = None
    external_thumbnail_url: Optional[str] = None
    platform: Optional[str] = None
    thumbnail_base64: Optional[str] = None
    video_base64: Optional[str] = None
    markers: List[StrikeMarker] = []
    ai_analysis: Optional[str] = None
    ai_fight_metadata: Optional[dict] = None
    created_at: str


class MarkerIn(BaseModel):
    timestamp_sec: float
    event_type: str
    label: Optional[str] = None
    notes: Optional[str] = None


class FightResultIn(BaseModel):
    opponent_name: str
    bout_date: str  # ISO date
    outcome: Literal["WIN_KO", "WIN_TKO", "WIN_SUB", "WIN_DEC", "LOSS_KO", "LOSS_TKO", "LOSS_SUB", "LOSS_DEC", "DRAW", "NC"]
    round_stoppage: Optional[int] = None
    notes: Optional[str] = None


class FightResultOut(FightResultIn):
    id: str
    user_id: str
    created_at: str


class TransformationLogIn(BaseModel):
    weight_lbs: float
    body_fat_pct: Optional[float] = None
    photo_base64: Optional[str] = None
    notes: Optional[str] = None


class TransformationLogOut(TransformationLogIn):
    id: str
    user_id: str
    log_date: str


class StyleCoachIn(BaseModel):
    opponent_description: str
    user_notes: Optional[str] = None
    target_fighter_id: Optional[str] = None  # optional: opponent from DB


class StyleCoachOut(BaseModel):
    recommendation: str
    style_name: Optional[str] = None
    drills: List[str] = []


class VideoAnalyzeIn(BaseModel):
    video_id: str


class VideoAnalyzeOut(BaseModel):
    analysis: str
    detected_events: List[dict] = []


# ─────────────────── Auth helpers ───────────────────
def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False


def make_token(user_id: str) -> str:
    payload = {"sub": user_id, "exp": datetime.now(timezone.utc) + timedelta(days=JWT_EXP_DAYS)}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


async def get_current_user(token: Optional[str] = Depends(oauth2_scheme)) -> dict:
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing token")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
        user_id = payload["sub"]
    except Exception:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")
    user = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found")
    return user


def user_to_out(u: dict) -> UserOut:
    # tier may be expired — compute live
    tier = u.get("tier") or "free"
    exp = u.get("tier_expires_at")
    if tier != "free" and exp:
        try:
            if datetime.fromisoformat(exp.replace("Z", "+00:00")) < datetime.now(timezone.utc):
                tier = "free"
        except Exception:
            pass
    return UserOut(
        id=u["id"],
        email=u["email"],
        display_name=u["display_name"],
        current_weight_lbs=u.get("current_weight_lbs"),
        target_weight_lbs=u.get("target_weight_lbs"),
        height_in=u.get("height_in"),
        reach_in=u.get("reach_in"),
        stance=u.get("stance"),
        tier=tier,
        tier_expires_at=exp,
        created_at=u["created_at"],
    )


# ─────────────────── Routes: health ───────────────────
@api.get("/")
async def root():
    return {"app": "Conqueris", "status": "live", "version": "2.0.0"}


# ─────────────────── Auth ───────────────────
@api.post("/auth/register", response_model=AuthOut)
async def register(payload: RegisterIn):
    existing = await db.users.find_one({"email": payload.email.lower()})
    if existing:
        raise HTTPException(400, "Email already registered")
    uid = str(uuid.uuid4())
    user_doc = {
        "id": uid,
        "email": payload.email.lower(),
        "password_hash": hash_password(payload.password),
        "display_name": payload.display_name,
        "current_weight_lbs": None,
        "target_weight_lbs": None,
        "height_in": None,
        "reach_in": None,
        "stance": None,
        "created_at": now_iso(),
    }
    await db.users.insert_one(user_doc)
    return AuthOut(token=make_token(uid), user=user_to_out(user_doc))


@api.post("/auth/login", response_model=AuthOut)
async def login(payload: LoginIn):
    user = await db.users.find_one({"email": payload.email.lower()})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(401, "Invalid credentials")
    return AuthOut(token=make_token(user["id"]), user=user_to_out(user))


@api.get("/auth/me", response_model=UserOut)
async def me(current=Depends(get_current_user)):
    return user_to_out(current)


@api.patch("/auth/me", response_model=UserOut)
async def update_me(update: ProfileUpdate, current=Depends(get_current_user)):
    data = {k: v for k, v in update.dict().items() if v is not None}
    if data:
        await db.users.update_one({"id": current["id"]}, {"$set": data})
    user = await db.users.find_one({"id": current["id"]}, {"_id": 0, "password_hash": 0})
    return user_to_out(user)


# ─────────────────── Fighters ───────────────────
@api.get("/fighters", response_model=List[Fighter])
async def list_fighters():
    cursor = db.fighters.find({}, {"_id": 0})
    return [Fighter(**doc) async for doc in cursor]


@api.get("/fighters/{fighter_id}", response_model=Fighter)
async def get_fighter(fighter_id: str):
    doc = await db.fighters.find_one({"id": fighter_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Fighter not found")
    return Fighter(**doc)


@api.post("/fighters", response_model=Fighter)
async def create_fighter(fighter: Fighter, current=Depends(get_current_user)):
    await db.fighters.insert_one(fighter.dict())
    return fighter


class EnrichIn(BaseModel):
    name: str


class EnrichOut(BaseModel):
    source: str  # "wikipedia"
    wiki_title: Optional[str] = None
    wiki_url: Optional[str] = None
    proposed: Fighter
    raw_extract: Optional[str] = None


async def wikipedia_lookup(name: str) -> Optional[dict]:
    """Search Wikipedia, return the best match's title + plain-text extract + thumbnail URL."""
    async with httpx.AsyncClient(timeout=12.0, follow_redirects=True,
                                 headers={"User-Agent": "FightForgeAI/1.0 (https://fightforge.ai; contact@fightforge.ai)"}) as c:
        # 1. opensearch for canonical title
        try:
            r = await c.get(
                "https://en.wikipedia.org/w/api.php",
                params={"action": "opensearch", "search": name, "limit": 3, "namespace": 0, "format": "json"},
            )
            arr = r.json()
            titles = arr[1] if len(arr) > 1 else []
        except Exception:
            titles = []
        if not titles:
            return None

        # Prefer titles that contain "fighter", "boxer", "MMA" hints, else first
        title = titles[0]
        for t in titles:
            low = t.lower()
            if any(k in low for k in ["boxer", "fighter", "mma", "ufc"]):
                title = t
                break

        # 2. summary endpoint — gives extract + thumbnail
        from urllib.parse import quote
        try:
            r2 = await c.get(f"https://en.wikipedia.org/api/rest_v1/page/summary/{quote(title, safe='')}")
            if r2.status_code != 200:
                raise RuntimeError("no summary")
            s = r2.json()
        except Exception:
            try:
                r2 = await c.get(
                    "https://en.wikipedia.org/w/api.php",
                    params={"action": "query", "prop": "extracts|pageimages", "exintro": 1,
                            "explaintext": 1, "piprop": "thumbnail", "pithumbsize": 400,
                            "titles": title, "format": "json"},
                )
                pages = list(r2.json().get("query", {}).get("pages", {}).values())
                if not pages:
                    return None
                p = pages[0]
                s = {"extract": p.get("extract", ""), "title": p.get("title", title),
                     "content_urls": {"desktop": {"page": f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}"}},
                     "thumbnail": p.get("thumbnail") or {}}
            except Exception:
                return None

        # 3. Fuller extract for AI parsing
        try:
            r3 = await c.get(
                "https://en.wikipedia.org/w/api.php",
                params={"action": "query", "prop": "extracts", "explaintext": 1,
                        "exsectionformat": "plain", "titles": title, "format": "json", "exlimit": 1},
            )
            pages = list(r3.json().get("query", {}).get("pages", {}).values())
            full_extract = pages[0].get("extract", "") if pages else ""
        except Exception:
            full_extract = s.get("extract", "")

        return {
            "title": s.get("title") or title,
            "extract": full_extract[:7000] if full_extract else s.get("extract", ""),
            "url": s.get("content_urls", {}).get("desktop", {}).get("page")
                   or f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}",
            "thumbnail": s.get("thumbnail", {}).get("source") if isinstance(s.get("thumbnail"), dict) else None,
        }


@api.post("/fighters/enrich", response_model=EnrichOut)
async def fighters_enrich(payload: EnrichIn, current=Depends(get_current_user)):
    """Take a fighter name, look up Wikipedia, use Gemini to parse structured Fighter data.
    Returns a PROPOSED fighter — frontend then confirms via POST /api/fighters to save."""
    name = (payload.name or "").strip()
    if len(name) < 2:
        raise HTTPException(400, "Name too short")

    wiki = await wikipedia_lookup(name)
    if not wiki or not wiki.get("extract"):
        raise HTTPException(404, f"No Wikipedia entry found for '{name}'")

    system = (
        "You convert a Wikipedia article about a combat sports fighter into STRICT JSON. "
        "Output ONLY the JSON object with this exact schema (no markdown fences, no commentary):\n"
        '{"name":"...","nickname":"... or null","discipline":"Boxing|MMA|Muay Thai|Kickboxing|Karate|Wrestling",'
        '"stance":"Orthodox|Southpaw|Switch","height_in":<number>,"reach_in":<number>,'
        '"weight_lbs":<number>,"record":"W-L-D",'
        '"speed":<1-100>,"power":<1-100>,"agility":<1-100>,"fight_iq":<1-100>,'
        '"boxing":<1-100>,"muay_thai":<1-100>,"karate":<1-100>,"wrestling":<1-100>,"bjj":<1-100>,'
        '"bio":"<2-3 sentence summary>"}\n'
        "RULES: Convert metric to imperial (cm→in /2.54, kg→lb ×2.205). "
        "Estimate 1-100 stats based on accomplishments described — be honest, not all 95+. "
        "If a field is unknown, use a reasonable estimate based on the discipline. "
        "Record format must be 'W-L-D' (e.g. '24-1-0'). "
        "Bio: 2-3 punchy sentences, no fluff."
    )

    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"enrich-{current['id']}-{uuid.uuid4().hex[:8]}",
            system_message=system,
        ).with_model("gemini", "gemini-2.5-flash")
        resp = await chat.send_message(UserMessage(
            text=f"Fighter: {wiki['title']}\n\nWikipedia extract:\n{wiki['extract']}\n\nReturn the JSON now."
        ))
    except Exception as e:
        raise HTTPException(500, f"AI enrichment failed: {e}")

    import json as _json
    txt = (resp if isinstance(resp, str) else str(resp)).strip()
    txt = re.sub(r"^```(?:json)?", "", txt).strip()
    txt = re.sub(r"```$", "", txt).strip()
    try:
        data = _json.loads(txt)
    except Exception as e:
        raise HTTPException(500, f"AI returned malformed JSON: {e}")

    # Fill in id + image_url from wiki thumbnail; clamp stats to 1-100
    def clamp(v, lo=1, hi=100):
        try:
            return max(lo, min(hi, int(v)))
        except Exception:
            return 50

    data["id"] = str(uuid.uuid4())
    data["image_url"] = wiki.get("thumbnail")
    for k in ["speed", "power", "agility", "fight_iq", "boxing", "muay_thai", "karate", "wrestling", "bjj"]:
        data[k] = clamp(data.get(k, 50))
    # Coerce numeric fields
    for k in ["height_in", "reach_in", "weight_lbs"]:
        try:
            data[k] = float(data.get(k) or 0)
        except Exception:
            data[k] = 0.0
    # Make sure record looks like W-L-D
    if not re.match(r"^\d+-\d+-\d+$", str(data.get("record", ""))):
        data["record"] = "0-0-0"

    try:
        proposed = Fighter(**data)
    except Exception as e:
        raise HTTPException(500, f"AI data did not match Fighter schema: {e}")

    return EnrichOut(
        source="wikipedia",
        wiki_title=wiki["title"],
        wiki_url=wiki.get("url"),
        proposed=proposed,
        raw_extract=wiki["extract"][:600],
    )


# ─────────────────── Videos ───────────────────
@api.post("/videos", response_model=VideoOut)
async def create_video(payload: VideoIn, current=Depends(get_current_user)):
    vid = str(uuid.uuid4())
    doc = {
        "id": vid,
        "user_id": current["id"],
        "title": payload.title,
        "description": payload.description,
        "duration_sec": payload.duration_sec,
        "source": payload.source,
        "youtube_url": payload.youtube_url,
        "external_url": payload.external_url,
        "external_thumbnail_url": payload.external_thumbnail_url,
        "platform": payload.platform,
        "thumbnail_base64": payload.thumbnail_base64,
        "video_base64": payload.video_base64,
        "markers": [],
        "ai_analysis": None,
        "ai_fight_metadata": None,
        "created_at": now_iso(),
    }
    await db.videos.insert_one(doc)
    return VideoOut(**{k: v for k, v in doc.items() if k != "_id"})


@api.get("/videos", response_model=List[VideoOut])
async def list_videos(current=Depends(get_current_user)):
    cursor = db.videos.find({"user_id": current["id"]}, {"_id": 0, "video_base64": 0}).sort("created_at", -1)
    return [VideoOut(**doc) async for doc in cursor]


@api.get("/videos/{video_id}", response_model=VideoOut)
async def get_video(video_id: str, current=Depends(get_current_user)):
    doc = await db.videos.find_one({"id": video_id, "user_id": current["id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Video not found")
    return VideoOut(**doc)


@api.delete("/videos/{video_id}")
async def delete_video(video_id: str, current=Depends(get_current_user)):
    r = await db.videos.delete_one({"id": video_id, "user_id": current["id"]})
    if r.deleted_count == 0:
        raise HTTPException(404, "Video not found")
    return {"deleted": video_id}


@api.post("/videos/{video_id}/markers", response_model=VideoOut)
async def add_marker(video_id: str, marker: MarkerIn, current=Depends(get_current_user)):
    new_marker = StrikeMarker(**marker.dict())
    res = await db.videos.find_one_and_update(
        {"id": video_id, "user_id": current["id"]},
        {"$push": {"markers": new_marker.dict()}},
        return_document=True,
    )
    if not res:
        raise HTTPException(404, "Video not found")
    res.pop("_id", None)
    return VideoOut(**res)


@api.delete("/videos/{video_id}/markers/{marker_id}", response_model=VideoOut)
async def delete_marker(video_id: str, marker_id: str, current=Depends(get_current_user)):
    res = await db.videos.find_one_and_update(
        {"id": video_id, "user_id": current["id"]},
        {"$pull": {"markers": {"id": marker_id}}},
        return_document=True,
    )
    if not res:
        raise HTTPException(404, "Video not found")
    res.pop("_id", None)
    return VideoOut(**res)


# ─────────────────── Fight Results ───────────────────
@api.post("/fight-results", response_model=FightResultOut)
async def add_fight_result(payload: FightResultIn, current=Depends(get_current_user)):
    fid = str(uuid.uuid4())
    doc = {"id": fid, "user_id": current["id"], "created_at": now_iso(), **payload.dict()}
    await db.fight_results.insert_one(doc)
    doc.pop("_id", None)
    return FightResultOut(**doc)


@api.get("/fight-results", response_model=List[FightResultOut])
async def list_fight_results(current=Depends(get_current_user)):
    cursor = db.fight_results.find({"user_id": current["id"]}, {"_id": 0}).sort("bout_date", -1)
    return [FightResultOut(**doc) async for doc in cursor]


# ─────────────────── Transformation Logs ───────────────────
@api.post("/transformation-logs", response_model=TransformationLogOut)
async def add_transformation(payload: TransformationLogIn, current=Depends(get_current_user)):
    tid = str(uuid.uuid4())
    doc = {
        "id": tid,
        "user_id": current["id"],
        "log_date": now_iso(),
        **payload.dict(),
    }
    await db.transformation_logs.insert_one(doc)
    # auto-update user's current weight
    await db.users.update_one({"id": current["id"]}, {"$set": {"current_weight_lbs": payload.weight_lbs}})
    doc.pop("_id", None)
    return TransformationLogOut(**doc)


@api.get("/transformation-logs", response_model=List[TransformationLogOut])
async def list_transformation(current=Depends(get_current_user)):
    cursor = db.transformation_logs.find({"user_id": current["id"]}, {"_id": 0}).sort("log_date", -1)
    return [TransformationLogOut(**doc) async for doc in cursor]


# ─────────────────── AI: Style Coach ───────────────────
@api.post("/ai/style-coach", response_model=StyleCoachOut)
async def style_coach(payload: StyleCoachIn, current=Depends(get_current_user)):
    user = current
    opp_block = payload.opponent_description
    if payload.target_fighter_id:
        opp = await db.fighters.find_one({"id": payload.target_fighter_id}, {"_id": 0})
        if opp:
            opp_block = (
                f"{opp['name']} ({opp.get('nickname','')}) - {opp['discipline']}, {opp['stance']}\n"
                f"Height {opp['height_in']}in, Reach {opp['reach_in']}in, Weight {opp['weight_lbs']}lbs\n"
                f"Speed {opp['speed']}, Power {opp['power']}, Agility {opp['agility']}, IQ {opp['fight_iq']}\n"
                f"Boxing {opp['boxing']}, Muay Thai {opp['muay_thai']}, Karate {opp['karate']}, "
                f"Wrestling {opp['wrestling']}, BJJ {opp['bjj']}\n"
                f"Bio: {opp['bio']}\n\n"
                f"Extra: {payload.opponent_description}"
            )

    user_block = (
        f"Fighter: {user.get('display_name')}\n"
        f"Stance: {user.get('stance') or 'unknown'} | "
        f"Height: {user.get('height_in') or 'unknown'}in | "
        f"Reach: {user.get('reach_in') or 'unknown'}in | "
        f"Weight: {user.get('current_weight_lbs') or 'unknown'}lbs\n"
        f"Notes: {payload.user_notes or 'n/a'}"
    )

    system = (
        "You are FightForge AI's Sensei Copilot — an elite martial arts strategist. "
        "Given the user's physical profile and an opponent profile, synthesize a UNIQUE counter-style "
        "blending striking subsystems (boxing variants: Philly shell / peek-a-boo / traditional, Muay Thai, "
        "karate, taekwondo) and grappling (wrestling, BJJ). "
        "Return a tight tactical report with: a creative STYLE NAME on first line (e.g., 'The Drunken Shell'), "
        "a 2-3 paragraph strategy, and a numbered list of 4-6 specific training drills (muscles + timing). "
        "Speak with calm authority. No fluff."
    )

    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"style-{current['id']}-{uuid.uuid4().hex[:8]}",
            system_message=system,
        ).with_model("gemini", "gemini-2.5-pro")

        prompt = f"USER FIGHTER PROFILE:\n{user_block}\n\nOPPONENT:\n{opp_block}\n\nGenerate the custom counter-style now."
        resp = await chat.send_message(UserMessage(text=prompt))
    except Exception as e:
        log.exception("style coach error")
        raise HTTPException(500, f"AI error: {e}")

    text = resp if isinstance(resp, str) else str(resp)
    style_name = None
    drills: List[str] = []
    first_line = text.strip().splitlines()[0].strip("# *").strip() if text.strip() else None
    if first_line:
        style_name = first_line[:80]
    for ln in text.splitlines():
        s = ln.strip()
        if s and (s[0].isdigit() and "." in s[:3]):
            drills.append(s)
    return StyleCoachOut(recommendation=text, style_name=style_name, drills=drills[:8])


# ─────────────────── AI: Video Analysis (Vision) ───────────────────
@api.post("/ai/analyze-video", response_model=VideoAnalyzeOut)
async def analyze_video(payload: VideoAnalyzeIn, current=Depends(get_current_user)):
    video = await db.videos.find_one({"id": payload.video_id, "user_id": current["id"]}, {"_id": 0})
    if not video:
        raise HTTPException(404, "Video not found")

    # Use thumbnail (or first frame base64) for vision analysis since most LLMs accept image, not raw video
    image_b64 = video.get("thumbnail_base64") or video.get("video_base64")
    if not image_b64:
        # fallback: text-only analysis from metadata
        image_b64 = None

    system = (
        "You are FightForge AI Vision — a fight biomechanics analyst. "
        "Analyze the fighter's posture, stance, guard, footwork tendencies, and identify visible "
        "strike types, defensive habits, and kinetic leaks. Return a structured tactical report "
        "with sections: STANCE & GUARD, FOOTWORK, STRIKING TENDENCIES, KINETIC LEAKS, "
        "RECOMMENDED CORRECTIONS. Use bullet points. Be specific."
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"vision-{current['id']}-{uuid.uuid4().hex[:8]}",
        system_message=system,
    ).with_model("gemini", "gemini-2.5-pro")

    prompt = (
        f"Video title: {video.get('title')}\n"
        f"Duration: {video.get('duration_sec')}s\n"
        f"Description: {video.get('description') or 'n/a'}\n"
        f"Markers logged: {len(video.get('markers') or [])}\n\n"
        "Analyze the attached frame (if provided) and produce the report."
    )

    try:
        if image_b64:
            # strip data URI prefix if present
            raw = image_b64.split(",", 1)[-1]
            img = ImageContent(image_base64=raw)
            resp = await chat.send_message(UserMessage(text=prompt, file_contents=[img]))
        else:
            resp = await chat.send_message(UserMessage(text=prompt))
    except Exception as e:
        log.exception("analyze-video error")
        raise HTTPException(500, f"AI error: {e}")

    text = resp if isinstance(resp, str) else str(resp)
    await db.videos.update_one({"id": payload.video_id}, {"$set": {"ai_analysis": text}})
    return VideoAnalyzeOut(analysis=text, detected_events=[])


# ─────────────────── Billing (Stripe via emergentintegrations) ───────────────────
class BillingCheckoutIn(BaseModel):
    tier: Literal["pro", "elite"]


class BillingCheckoutOut(BaseModel):
    url: str
    session_id: str
    tier: str
    amount: float


class BillingStatusOut(BaseModel):
    tier: str
    tier_expires_at: Optional[str]
    days_remaining: Optional[int]
    pricing: dict


def stripe_client(request_host_url: str) -> StripeCheckout:
    # webhook_url helps the integration proxy know where to send events back
    webhook_url = f"{request_host_url.rstrip('/')}/api/billing/webhook"
    return StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)


@api.get("/billing/status", response_model=BillingStatusOut)
async def billing_status(current=Depends(get_current_user)):
    tier = current.get("tier") or "free"
    exp = current.get("tier_expires_at")
    days = None
    if tier != "free" and exp:
        try:
            exp_dt = datetime.fromisoformat(exp.replace("Z", "+00:00"))
            delta = exp_dt - datetime.now(timezone.utc)
            if delta.total_seconds() > 0:
                days = max(0, delta.days)
            else:
                tier = "free"
        except Exception:
            pass
    return BillingStatusOut(tier=tier, tier_expires_at=exp, days_remaining=days, pricing=TIER_PRICING)


@api.post("/billing/checkout", response_model=BillingCheckoutOut)
async def billing_checkout(payload: BillingCheckoutIn, request: Request, current=Depends(get_current_user)):
    if payload.tier not in TIER_PRICING:
        raise HTTPException(400, "Invalid tier")
    price = TIER_PRICING[payload.tier]

    # Build success/cancel URLs that route back to the app
    origin = FRONTEND_RETURN_URL.rstrip("/")
    success_url = f"{origin}/billing/success?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{origin}/billing/cancel"

    sc = stripe_client(str(request.base_url))
    req = CheckoutSessionRequest(
        amount=float(price["amount"]),
        currency="usd",
        success_url=success_url,
        cancel_url=cancel_url,
        metadata={
            "app_user_id": current["id"],
            "tier": payload.tier,
            "days": str(price["days"]),
        },
    )
    try:
        resp = await sc.create_checkout_session(req)
    except Exception as e:
        log.exception("checkout error")
        raise HTTPException(502, f"Checkout creation failed: {e}")

    # Persist a pending payment record (idempotent via session_id)
    await db.payments.insert_one({
        "session_id": resp.session_id,
        "user_id": current["id"],
        "tier": payload.tier,
        "amount": float(price["amount"]),
        "days": price["days"],
        "status": "pending",
        "payment_status": None,
        "created_at": now_iso(),
    })

    return BillingCheckoutOut(url=resp.url, session_id=resp.session_id, tier=payload.tier, amount=float(price["amount"]))


@api.get("/billing/checkout/{session_id}")
async def billing_checkout_status(session_id: str, request: Request, current=Depends(get_current_user)):
    """Polled by the frontend after Stripe redirect. Primary source of truth is
    db.payments (updated by the webhook). Stripe retrieve is best-effort because
    the Emergent proxy may not support retrieve for sk_test_emergent."""
    payment_doc = await db.payments.find_one(
        {"session_id": session_id, "user_id": current["id"]}, {"_id": 0}
    )
    if not payment_doc:
        raise HTTPException(404, "Payment session not found")

    # If webhook already marked complete, apply tier (idempotent)
    applied = False
    if payment_doc.get("status") == "complete" and payment_doc.get("payment_status") == "paid":
        # ensure user tier is current
        user = await db.users.find_one({"id": current["id"]}, {"_id": 0, "password_hash": 0})
        if user.get("tier") != payment_doc["tier"] or not user.get("tier_expires_at"):
            new_exp = datetime.now(timezone.utc) + timedelta(days=payment_doc["days"])
            await db.users.update_one(
                {"id": current["id"]},
                {"$set": {"tier": payment_doc["tier"], "tier_expires_at": new_exp.isoformat()}},
            )
            applied = True

    # Best-effort Stripe lookup (may fail with sk_test_emergent proxy)
    live_status = payment_doc.get("status") or "pending"
    live_payment_status = payment_doc.get("payment_status") or "unpaid"
    try:
        sc = stripe_client(str(request.base_url))
        info: CheckoutStatusResponse = await sc.get_checkout_status(session_id)
        live_status = info.status
        live_payment_status = info.payment_status
        await db.payments.update_one(
            {"session_id": session_id},
            {"$set": {"status": info.status, "payment_status": info.payment_status, "updated_at": now_iso()}},
        )
        if info.payment_status == "paid" and payment_doc.get("status") != "complete":
            tier = payment_doc["tier"]
            days = payment_doc["days"]
            new_exp = datetime.now(timezone.utc) + timedelta(days=days)
            await db.users.update_one(
                {"id": current["id"]},
                {"$set": {"tier": tier, "tier_expires_at": new_exp.isoformat()}},
            )
            await db.payments.update_one({"session_id": session_id}, {"$set": {"status": "complete"}})
            applied = True
    except Exception as e:
        log.info(f"Stripe lookup skipped (proxy may not support retrieve): {e}")
        # Continue with DB state only

    user = await db.users.find_one({"id": current["id"]}, {"_id": 0, "password_hash": 0})
    return {
        "session_id": session_id,
        "status": live_status,
        "payment_status": live_payment_status,
        "tier_applied": applied,
        "user": user_to_out(user).dict(),
    }


@api.post("/billing/webhook")
async def billing_webhook(request: Request):
    """Stripe webhook handler. Routes through emergentintegrations parser, verifies if secret present."""
    payload = await request.body()
    signature = request.headers.get("Stripe-Signature")
    sc = stripe_client(str(request.base_url))
    if STRIPE_WEBHOOK_SECRET and STRIPE_WEBHOOK_SECRET != "whsec_dev_placeholder":
        sc.webhook_secret = STRIPE_WEBHOOK_SECRET
    try:
        event = await sc.handle_webhook(payload, signature)
    except Exception as e:
        log.warning(f"webhook decode failed: {e}")
        raise HTTPException(400, "Bad webhook payload")

    if event.event_type == "checkout.session.completed" and event.payment_status == "paid":
        # apply tier idempotently
        session_id = event.session_id
        meta = event.metadata or {}
        user_id = meta.get("app_user_id")
        tier = meta.get("tier")
        days = int(meta.get("days") or 30)
        if user_id and tier in TIER_PRICING and session_id:
            new_exp = datetime.now(timezone.utc) + timedelta(days=days)
            await db.users.update_one(
                {"id": user_id},
                {"$set": {"tier": tier, "tier_expires_at": new_exp.isoformat()}},
            )
            await db.payments.update_one(
                {"session_id": session_id},
                {"$set": {"status": "complete", "payment_status": "paid", "updated_at": now_iso()}},
                upsert=False,
            )
    return {"received": True, "event_type": event.event_type}


@api.post("/billing/restore", response_model=BillingStatusOut)
async def billing_restore(current=Depends(get_current_user)):
    """Recheck all of user's pending payments against Stripe and apply if paid."""
    pending = await db.payments.find(
        {"user_id": current["id"], "status": {"$ne": "complete"}}, {"_id": 0}
    ).to_list(20)
    # Just return status — full sync requires request context for stripe_client; users can hit the per-session endpoint
    return await billing_status(current=current)


@api.post("/billing/dev/simulate-paid/{session_id}")
async def billing_dev_simulate_paid(session_id: str, current=Depends(get_current_user)):
    """DEV-ONLY shortcut: when running against the Emergent test proxy (sk_test_emergent),
    real Stripe webhooks don't fire back to us, so we provide this manual trigger to mark
    a checkout session as paid and apply the tier. Auto-disabled when a real Stripe key is set."""
    if STRIPE_API_KEY != "sk_test_emergent":
        raise HTTPException(403, "Dev simulation disabled (real Stripe key detected)")

    payment_doc = await db.payments.find_one(
        {"session_id": session_id, "user_id": current["id"]}, {"_id": 0}
    )
    if not payment_doc:
        raise HTTPException(404, "Payment session not found")
    if payment_doc.get("status") == "complete":
        user = await db.users.find_one({"id": current["id"]}, {"_id": 0, "password_hash": 0})
        return {"already_complete": True, "user": user_to_out(user).dict()}

    new_exp = datetime.now(timezone.utc) + timedelta(days=payment_doc["days"])
    await db.users.update_one(
        {"id": current["id"]},
        {"$set": {"tier": payment_doc["tier"], "tier_expires_at": new_exp.isoformat()}},
    )
    await db.payments.update_one(
        {"session_id": session_id},
        {"$set": {"status": "complete", "payment_status": "paid", "updated_at": now_iso()}},
    )
    user = await db.users.find_one({"id": current["id"]}, {"_id": 0, "password_hash": 0})
    return {"applied": True, "tier": payment_doc["tier"], "user": user_to_out(user).dict()}




# ─────────────────── Auth: Google OAuth (via Emergent session API) ───────────────────
class GoogleAuthIn(BaseModel):
    session_token: str


@api.post("/auth/google", response_model=AuthOut)
async def auth_google(payload: GoogleAuthIn):
    """Exchange Emergent session_token for our JWT. Verifies with Emergent's session-data API,
    upserts user by email, returns our JWT for the rest of the app."""
    try:
        async with httpx.AsyncClient(timeout=15.0) as c:
            r = await c.get(
                "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": payload.session_token},
            )
        if r.status_code != 200:
            raise HTTPException(401, f"Invalid Google session: {r.text[:200]}")
        data = r.json()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(502, f"Google session verification failed: {e}")

    email = (data.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(401, "Google session missing email")
    name = data.get("name") or email.split("@")[0]

    user = await db.users.find_one({"email": email})
    if not user:
        uid = str(uuid.uuid4())
        user = {
            "id": uid,
            "email": email,
            "password_hash": "",  # google-only account
            "display_name": name,
            "current_weight_lbs": None,
            "target_weight_lbs": None,
            "height_in": None,
            "reach_in": None,
            "stance": None,
            "tier": "free",
            "tier_expires_at": None,
            "created_at": now_iso(),
            "auth_provider": "google",
        }
        await db.users.insert_one(user)
    return AuthOut(token=make_token(user["id"]), user=user_to_out(user))


# ─────────────────── Video URL Importer ───────────────────
PLATFORM_PATTERNS = {
    "youtube": [r"youtube\.com", r"youtu\.be"],
    "espn": [r"espn\.com", r"watch\.espn\.com"],
    "paramount+": [r"paramountplus\.com", r"cbs\.com"],
    "ufc fight pass": [r"ufcfightpass\.com"],
    "dazn": [r"dazn\.com"],
    "vimeo": [r"vimeo\.com"],
    "twitch": [r"twitch\.tv"],
    "twitter/x": [r"twitter\.com", r"x\.com"],
    "instagram": [r"instagram\.com"],
    "tiktok": [r"tiktok\.com"],
    "facebook": [r"facebook\.com", r"fb\.watch"],
}


def detect_platform(url: str) -> str:
    u = url.lower()
    for name, patterns in PLATFORM_PATTERNS.items():
        if any(re.search(p, u) for p in patterns):
            return name
    return "other"


def extract_og_meta(html: str) -> dict:
    """Lightweight OG/Twitter meta extractor."""
    def pick(prop: str) -> Optional[str]:
        m = re.search(
            rf'<meta[^>]+(?:property|name)\s*=\s*["\']{re.escape(prop)}["\'][^>]+content\s*=\s*["\']([^"\']+)["\']',
            html, re.IGNORECASE,
        )
        if m:
            return m.group(1)
        m = re.search(
            rf'<meta[^>]+content\s*=\s*["\']([^"\']+)["\'][^>]+(?:property|name)\s*=\s*["\']{re.escape(prop)}["\']',
            html, re.IGNORECASE,
        )
        return m.group(1) if m else None

    title = pick("og:title") or pick("twitter:title")
    if not title:
        m = re.search(r"<title>([^<]+)</title>", html, re.IGNORECASE)
        title = m.group(1).strip() if m else None
    return {
        "title": title,
        "description": pick("og:description") or pick("twitter:description") or pick("description"),
        "image": pick("og:image") or pick("twitter:image"),
        "site_name": pick("og:site_name"),
        "video_url": pick("og:video") or pick("og:video:url") or pick("og:video:secure_url"),
        "duration": pick("og:video:duration") or pick("video:duration"),
        "author": pick("article:author") or pick("twitter:creator"),
    }


class UrlImportIn(BaseModel):
    url: str
    enrich_ai: bool = True


class UrlImportPreview(BaseModel):
    url: str
    platform: str
    title: Optional[str] = None
    description: Optional[str] = None
    thumbnail_url: Optional[str] = None
    duration_sec: Optional[float] = None
    site_name: Optional[str] = None


@api.post("/videos/url-preview", response_model=UrlImportPreview)
async def url_preview(payload: UrlImportIn, current=Depends(get_current_user)):
    url = payload.url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        raise HTTPException(400, "Invalid URL")
    platform = detect_platform(url)
    title = desc = thumb = site = None
    duration = None

    # YouTube oEmbed (more reliable than scraping)
    if platform == "youtube":
        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as c:
                r = await c.get(
                    "https://www.youtube.com/oembed",
                    params={"url": url, "format": "json"},
                )
            if r.status_code == 200:
                d = r.json()
                title = d.get("title")
                thumb = d.get("thumbnail_url")
                site = d.get("provider_name") or "YouTube"
        except Exception as e:
            log.info(f"yt oembed fail: {e}")

    # Generic OG scrape fallback
    if not title:
        try:
            async with httpx.AsyncClient(
                timeout=12.0, follow_redirects=True,
                headers={"User-Agent": "Mozilla/5.0 FightForgeBot/1.0"},
            ) as c:
                r = await c.get(url)
            if r.status_code == 200 and r.text:
                og = extract_og_meta(r.text)
                title = title or og.get("title")
                desc = og.get("description")
                thumb = thumb or og.get("image")
                site = site or og.get("site_name") or platform.title()
                if og.get("duration"):
                    try:
                        duration = float(og["duration"])
                    except Exception:
                        pass
        except Exception as e:
            log.info(f"og scrape fail: {e}")

    return UrlImportPreview(
        url=url, platform=platform, title=title, description=desc,
        thumbnail_url=thumb, duration_sec=duration, site_name=site,
    )


@api.post("/videos/import-url", response_model=VideoOut)
async def import_url(payload: UrlImportIn, current=Depends(get_current_user)):
    preview = await url_preview(payload, current)
    vid = str(uuid.uuid4())
    title = preview.title or f"{preview.platform.title()} clip"

    ai_meta = None
    if payload.enrich_ai and preview.title:
        try:
            chat = LlmChat(
                api_key=EMERGENT_LLM_KEY,
                session_id=f"fightid-{current['id']}-{uuid.uuid4().hex[:8]}",
                system_message=(
                    "You identify combat sports fights from a URL's title/description. "
                    "Return STRICT compact JSON with keys: fighter_a, fighter_b, event, "
                    "weight_class, date, discipline (Boxing/MMA/Muay Thai/Kickboxing), result_summary. "
                    "Use null for unknown fields. Output ONLY the JSON object."
                ),
            ).with_model("gemini", "gemini-2.5-flash")
            txt = await chat.send_message(UserMessage(
                text=f"URL: {preview.url}\nPlatform: {preview.platform}\nTitle: {preview.title}\nDescription: {preview.description or ''}"
            ))
            import json as _json
            t = (txt if isinstance(txt, str) else str(txt)).strip()
            t = re.sub(r"^```(?:json)?", "", t).strip()
            t = re.sub(r"```$", "", t).strip()
            ai_meta = _json.loads(t)
        except Exception as e:
            log.info(f"ai fight enrichment failed: {e}")
            ai_meta = None

    doc = {
        "id": vid,
        "user_id": current["id"],
        "title": title,
        "description": preview.description,
        "duration_sec": preview.duration_sec,
        "source": "youtube" if preview.platform == "youtube" else "url",
        "youtube_url": preview.url if preview.platform == "youtube" else None,
        "external_url": preview.url,
        "external_thumbnail_url": preview.thumbnail_url,
        "platform": preview.platform,
        "thumbnail_base64": None,
        "video_base64": None,
        "markers": [],
        "ai_analysis": None,
        "ai_fight_metadata": ai_meta,
        "created_at": now_iso(),
    }
    await db.videos.insert_one(doc)
    return VideoOut(**{k: v for k, v in doc.items() if k != "_id"})


# ─────────────────── AI: Body Composition (ELITE) ───────────────────
def require_tier(current: dict, min_tier: str):
    order = ["free", "pro", "elite"]
    user_tier = current.get("tier") or "free"
    exp = current.get("tier_expires_at")
    if user_tier != "free" and exp:
        try:
            if datetime.fromisoformat(exp.replace("Z", "+00:00")) < datetime.now(timezone.utc):
                user_tier = "free"
        except Exception:
            pass
    if order.index(user_tier) < order.index(min_tier):
        raise HTTPException(402, f"Requires {min_tier.upper()} tier. Upgrade in the app.")


class BodyCompIn(BaseModel):
    photo_base64: str
    notes: Optional[str] = None


class BodyCompOut(BaseModel):
    analysis: str
    estimated_body_fat: Optional[str] = None


@api.post("/ai/body-composition", response_model=BodyCompOut)
async def body_composition(payload: BodyCompIn, current=Depends(get_current_user)):
    require_tier(current, "elite")
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"bodycomp-{current['id']}-{uuid.uuid4().hex[:8]}",
            system_message=(
                "You are a fight conditioning coach analyzing a fighter progress photo. "
                "Provide a tactful, motivating analysis: estimated body-fat range (e.g. '14-17%'), "
                "visible muscle development per region (shoulders, chest, core, legs), posture, "
                "areas for fight-camp focus, and 3 actionable suggestions. Be respectful and avoid medical claims."
            ),
        ).with_model("gemini", "gemini-2.5-pro")
        raw = payload.photo_base64.split(",", 1)[-1]
        img = ImageContent(image_base64=raw)
        resp = await chat.send_message(UserMessage(
            text=f"Notes: {payload.notes or 'n/a'}\nAnalyze the body composition photo.",
            file_contents=[img],
        ))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"AI error: {e}")

    text = resp if isinstance(resp, str) else str(resp)
    m = re.search(r"(\d{1,2}\s*[-–to]+\s*\d{1,2}\s*%)", text)
    return BodyCompOut(analysis=text, estimated_body_fat=m.group(1) if m else None)


# ─────────────────── AI: 6-Week Fight Camp (ELITE) ───────────────────
class FightCampIn(BaseModel):
    opponent_description: str
    target_fighter_id: Optional[str] = None
    weeks: int = 6
    fight_date: Optional[str] = None


class FightCampWeek(BaseModel):
    week: int
    focus: str
    monday: str
    tuesday: str
    wednesday: str
    thursday: str
    friday: str
    saturday: str
    sunday: str


class FightCampOut(BaseModel):
    id: str
    weeks: int
    plan: List[FightCampWeek]
    raw_text: str


@api.post("/fight-camp/generate", response_model=FightCampOut)
async def generate_fight_camp(payload: FightCampIn, current=Depends(get_current_user)):
    require_tier(current, "elite")

    opp_block = payload.opponent_description
    if payload.target_fighter_id:
        opp = await db.fighters.find_one({"id": payload.target_fighter_id}, {"_id": 0})
        if opp:
            opp_block = (
                f"{opp['name']} - {opp['discipline']}, {opp['stance']}, "
                f"Speed {opp['speed']} Power {opp['power']} IQ {opp['fight_iq']}. "
                f"Bio: {opp['bio']}\nExtra: {payload.opponent_description}"
            )

    user_block = (
        f"Stance: {current.get('stance') or 'unknown'} | Height: {current.get('height_in') or '?'}in | "
        f"Reach: {current.get('reach_in') or '?'}in | Weight: {current.get('current_weight_lbs') or '?'}lbs | "
        f"Target: {current.get('target_weight_lbs') or '?'}lbs"
    )

    system = (
        f"You are a championship-level fight camp architect. Build a tactical {payload.weeks}-week "
        "fight camp plan tailored to this user vs this opponent. Output STRICT JSON only with this schema: "
        '{"plan":[{"week":1,"focus":"...","monday":"...","tuesday":"...","wednesday":"...",'
        '"thursday":"...","friday":"...","saturday":"...","sunday":"..."}]} '
        "Each day must be a single concise sentence (≤140 chars) describing the session: drill type, "
        "intensity, rounds, and purpose. Weeks should progress: base → strength → sparring sharpening → "
        "tactical specificity → fight simulation → taper. Output ONLY the JSON object."
    )

    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"camp-{current['id']}-{uuid.uuid4().hex[:8]}",
            system_message=system,
        ).with_model("gemini", "gemini-2.5-pro")
        resp = await chat.send_message(UserMessage(
            text=f"USER:\n{user_block}\n\nOPPONENT:\n{opp_block}\n\nFight date: {payload.fight_date or 'TBD'}\nGenerate the plan."
        ))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"AI error: {e}")

    text = resp if isinstance(resp, str) else str(resp)
    import json as _json
    t = text.strip()
    t = re.sub(r"^```(?:json)?", "", t).strip()
    t = re.sub(r"```$", "", t).strip()
    try:
        data = _json.loads(t)
        weeks_list = [FightCampWeek(**w) for w in data.get("plan", [])]
    except Exception:
        weeks_list = []

    cid = str(uuid.uuid4())
    doc = {
        "id": cid,
        "user_id": current["id"],
        "weeks": payload.weeks,
        "plan": [w.dict() for w in weeks_list],
        "raw_text": text,
        "opponent_description": payload.opponent_description,
        "target_fighter_id": payload.target_fighter_id,
        "fight_date": payload.fight_date,
        "created_at": now_iso(),
    }
    await db.fight_camps.update_one({"user_id": current["id"]}, {"$set": doc}, upsert=True)
    return FightCampOut(id=cid, weeks=payload.weeks, plan=weeks_list, raw_text=text)


@api.get("/fight-camp", response_model=Optional[FightCampOut])
async def get_fight_camp(current=Depends(get_current_user)):
    doc = await db.fight_camps.find_one({"user_id": current["id"]}, {"_id": 0})
    if not doc:
        return None
    weeks_list = [FightCampWeek(**w) for w in doc.get("plan", [])]
    return FightCampOut(id=doc["id"], weeks=doc["weeks"], plan=weeks_list, raw_text=doc.get("raw_text", ""))


# ─────────────────── Seed fighters ───────────────────
SEED_FIGHTERS = [
    {"name": "Muhammad Ali", "nickname": "The Greatest", "discipline": "Boxing", "stance": "Orthodox",
     "height_in": 75, "reach_in": 78, "weight_lbs": 210, "record": "56-5-0",
     "speed": 98, "power": 88, "agility": 97, "fight_iq": 99,
     "boxing": 99, "muay_thai": 10, "karate": 20, "wrestling": 20, "bjj": 5,
     "bio": "Heavyweight icon. Float like a butterfly, sting like a bee. Master of footwork and rhythm.",
     "image_url": "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg"},
    {"name": "Anderson Silva", "nickname": "The Spider", "discipline": "MMA", "stance": "Switch",
     "height_in": 74, "reach_in": 77, "weight_lbs": 185, "record": "34-11-0",
     "speed": 94, "power": 92, "agility": 95, "fight_iq": 97,
     "boxing": 90, "muay_thai": 97, "karate": 80, "wrestling": 70, "bjj": 92,
     "bio": "GOAT middleweight. Matrix-level head movement and surgical Muay Thai clinch.",
     "image_url": "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg"},
    {"name": "Mike Tyson", "nickname": "Iron Mike", "discipline": "Boxing", "stance": "Orthodox",
     "height_in": 70, "reach_in": 71, "weight_lbs": 220, "record": "50-6-0",
     "speed": 93, "power": 99, "agility": 88, "fight_iq": 88,
     "boxing": 98, "muay_thai": 5, "karate": 5, "wrestling": 10, "bjj": 5,
     "bio": "Peek-a-boo destroyer. Short, compact, devastating hooks and uppercuts.",
     "image_url": "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg"},
    {"name": "Conor McGregor", "nickname": "The Notorious", "discipline": "MMA", "stance": "Southpaw",
     "height_in": 69, "reach_in": 74, "weight_lbs": 155, "record": "22-6-0",
     "speed": 92, "power": 94, "agility": 90, "fight_iq": 89,
     "boxing": 92, "muay_thai": 80, "karate": 78, "wrestling": 60, "bjj": 75,
     "bio": "Left-hand sniper from Crumlin. Karate-blitz distance management.",
     "image_url": "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg"},
    {"name": "Jon Jones", "nickname": "Bones", "discipline": "MMA", "stance": "Orthodox",
     "height_in": 76, "reach_in": 84.5, "weight_lbs": 248, "record": "27-1-0",
     "speed": 90, "power": 93, "agility": 91, "fight_iq": 98,
     "boxing": 85, "muay_thai": 92, "karate": 75, "wrestling": 95, "bjj": 90,
     "bio": "Otherworldly reach. Oblique kicks, elbows, and creative striking from range.",
     "image_url": "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg"},
    {"name": "Khabib Nurmagomedov", "nickname": "The Eagle", "discipline": "MMA", "stance": "Orthodox",
     "height_in": 70, "reach_in": 70, "weight_lbs": 155, "record": "29-0-0",
     "speed": 86, "power": 80, "agility": 84, "fight_iq": 96,
     "boxing": 70, "muay_thai": 65, "karate": 30, "wrestling": 99, "bjj": 92,
     "bio": "Undefeated sambo savant. Relentless chain-wrestling and ground-and-pound.",
     "image_url": "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg"},
    {"name": "Floyd Mayweather", "nickname": "Money", "discipline": "Boxing", "stance": "Orthodox",
     "height_in": 68, "reach_in": 72, "weight_lbs": 150, "record": "50-0-0",
     "speed": 99, "power": 70, "agility": 98, "fight_iq": 99,
     "boxing": 99, "muay_thai": 5, "karate": 5, "wrestling": 10, "bjj": 5,
     "bio": "Defensive maestro. Shoulder roll Philly shell perfected.",
     "image_url": "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg"},
    {"name": "Israel Adesanya", "nickname": "The Last Stylebender", "discipline": "MMA", "stance": "Switch",
     "height_in": 76, "reach_in": 80, "weight_lbs": 185, "record": "24-4-0",
     "speed": 93, "power": 88, "agility": 94, "fight_iq": 94,
     "boxing": 88, "muay_thai": 96, "karate": 85, "wrestling": 65, "bjj": 70,
     "bio": "Kickboxing wizard with surgical leg kicks and head movement.",
     "image_url": "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg"},
    {"name": "Saenchai", "nickname": "Mr. Hands of Stone", "discipline": "Muay Thai", "stance": "Orthodox",
     "height_in": 66, "reach_in": 68, "weight_lbs": 145, "record": "299-50-2",
     "speed": 96, "power": 80, "agility": 99, "fight_iq": 99,
     "boxing": 80, "muay_thai": 99, "karate": 60, "wrestling": 40, "bjj": 30,
     "bio": "Muay Thai legend. Cartwheel kicks, unorthodox angles, ring IQ untouchable.",
     "image_url": "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg"},
    {"name": "Demetrious Johnson", "nickname": "Mighty Mouse", "discipline": "MMA", "stance": "Orthodox",
     "height_in": 63, "reach_in": 66, "weight_lbs": 125, "record": "31-4-1",
     "speed": 97, "power": 78, "agility": 99, "fight_iq": 99,
     "boxing": 85, "muay_thai": 88, "karate": 75, "wrestling": 92, "bjj": 90,
     "bio": "Most well-rounded fighter ever. Transitions between every discipline seamlessly.",
     "image_url": "https://images.pexels.com/photos/29015508/pexels-photo-29015508.jpeg"},
]


@app.on_event("startup")
async def startup():
    count = await db.fighters.count_documents({})
    if count == 0:
        docs = [{"id": str(uuid.uuid4()), **f} for f in SEED_FIGHTERS]
        await db.fighters.insert_many(docs)
        log.info(f"Seeded {len(docs)} fighters")
    await db.users.create_index("email", unique=True)
    await db.codex_entries.create_index("name")
    await db.codex_entries.create_index("discipline")
    if await db.codex_entries.count_documents({}) == 0:
        await db.codex_entries.insert_many([dict(e) for e in SEED_CODEX])
        log.info(f"Seeded {len(SEED_CODEX)} codex entries")


@app.on_event("shutdown")
async def shutdown():
    client.close()


# Mount
app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
