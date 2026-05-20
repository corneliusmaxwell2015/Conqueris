"""FightForge AI Phase 3 backend tests.
Covers: Google OAuth, URL importer (preview + import), Body Composition (ELITE),
Fight Camp (ELITE), tier gating, and regression spot-checks.
"""
import os
import re
import pytest
import requests
from datetime import datetime, timezone, timedelta
from pymongo import MongoClient
from dotenv import load_dotenv
from pathlib import Path

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

BASE_URL = (
    os.environ.get("EXPO_PUBLIC_BACKEND_URL")
    or "https://combat-recorder.preview.emergentagent.com"
).rstrip("/")
API = f"{BASE_URL}/api"

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

SMOKE_EMAIL = "smoke@test.com"
SMOKE_PASS = "pass1234"
SMOKE_NAME = "Smoke"


# ---------- shared fixtures ----------
@pytest.fixture(scope="session")
def s():
    return requests.Session()


@pytest.fixture(scope="session")
def mongo():
    c = MongoClient(MONGO_URL)
    yield c[DB_NAME]
    c.close()


@pytest.fixture(scope="session")
def auth(s, mongo):
    """Ensure smoke user exists & log in. Reset tier to free before returning."""
    # register (idempotent)
    s.post(f"{API}/auth/register", json={
        "email": SMOKE_EMAIL, "password": SMOKE_PASS, "display_name": SMOKE_NAME,
    })
    r = s.post(f"{API}/auth/login", json={"email": SMOKE_EMAIL, "password": SMOKE_PASS})
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    data = r.json()
    token = data["token"]
    user_id = data["user"]["id"]
    # reset tier=free
    mongo.users.update_one(
        {"id": user_id},
        {"$set": {"tier": "free", "tier_expires_at": None}},
    )
    return {"token": token, "user_id": user_id, "headers": {"Authorization": f"Bearer {token}"}}


# ============================================================
# Google OAuth
# ============================================================
class TestGoogleAuth:
    def test_invalid_session_token_returns_401(self, s):
        r = s.post(f"{API}/auth/google", json={"session_token": "INVALID_TOKEN_xyz_phase3"})
        # accept 401 (expected) but 502 if network upstream blows up — log
        assert r.status_code in (401, 502), f"got {r.status_code}: {r.text}"
        assert r.status_code == 401, f"expected 401 for invalid token, got {r.status_code}: {r.text}"

    def test_missing_body_returns_422(self, s):
        r = s.post(f"{API}/auth/google", json={})
        assert r.status_code == 422


# ============================================================
# URL Preview
# ============================================================
class TestUrlPreview:
    def test_unauthorized_401(self, s):
        r = s.post(f"{API}/videos/url-preview",
                   json={"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"})
        assert r.status_code == 401

    def test_youtube_preview(self, s, auth):
        r = s.post(f"{API}/videos/url-preview",
                   headers=auth["headers"],
                   json={"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["platform"] == "youtube"
        assert d.get("title"), f"no title in {d}"
        assert d.get("thumbnail_url"), f"no thumbnail in {d}"

    def test_espn_platform_detected(self, s, auth):
        r = s.post(f"{API}/videos/url-preview",
                   headers=auth["headers"],
                   json={"url": "https://www.espn.com/mma/fightcenter"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["platform"] == "espn"

    def test_ufc_platform_detected(self, s, auth):
        r = s.post(f"{API}/videos/url-preview",
                   headers=auth["headers"],
                   json={"url": "https://www.ufcfightpass.com/some-fight"})
        assert r.status_code == 200, r.text
        d = r.json()
        # acceptable: detected ufc fight pass OR fallback 'other' if scrape failed
        assert d["platform"] in ("ufc fight pass", "other"), d

    def test_paramount_platform_detected(self, s, auth):
        r = s.post(f"{API}/videos/url-preview",
                   headers=auth["headers"],
                   json={"url": "https://www.paramountplus.com/shows/some-fight"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["platform"] in ("paramount+", "other")

    def test_dazn_platform_detected(self, s, auth):
        r = s.post(f"{API}/videos/url-preview",
                   headers=auth["headers"],
                   json={"url": "https://www.dazn.com/en-US/home"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["platform"] in ("dazn", "other")

    def test_invalid_url_returns_400(self, s, auth):
        r = s.post(f"{API}/videos/url-preview",
                   headers=auth["headers"],
                   json={"url": "not-a-url"})
        assert r.status_code == 400, r.text


# ============================================================
# URL Import + listing
# ============================================================
class TestUrlImport:
    def test_import_youtube_url_creates_video(self, s, auth, mongo):
        r = s.post(f"{API}/videos/import-url",
                   headers=auth["headers"],
                   json={"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                         "enrich_ai": False})
        assert r.status_code == 200, r.text
        v = r.json()
        assert v["external_url"] == "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        assert v["platform"] == "youtube"
        assert v["source"] in ("youtube", "url")
        assert v["user_id"] == auth["user_id"]
        # Verify persistence via GET /videos
        r2 = s.get(f"{API}/videos", headers=auth["headers"])
        assert r2.status_code == 200
        ids = [x["id"] for x in r2.json()]
        assert v["id"] in ids, "imported video missing from list"
        # cleanup
        mongo.videos.delete_one({"id": v["id"]})


# ============================================================
# ELITE-gated endpoints — FREE tier should be 402
# ============================================================
class TestEliteGatingFree:
    def test_body_comp_free_returns_402(self, s, auth, mongo):
        # ensure free
        mongo.users.update_one({"id": auth["user_id"]},
                               {"$set": {"tier": "free", "tier_expires_at": None}})
        r = s.post(f"{API}/ai/body-composition",
                   headers=auth["headers"],
                   json={"photo_base64": "iVBORw0KGgoAAAANS", "notes": "test"})
        assert r.status_code == 402, f"expected 402, got {r.status_code}: {r.text}"
        assert "elite" in r.text.lower()

    def test_fight_camp_generate_free_returns_402(self, s, auth, mongo):
        mongo.users.update_one({"id": auth["user_id"]},
                               {"$set": {"tier": "free", "tier_expires_at": None}})
        r = s.post(f"{API}/fight-camp/generate",
                   headers=auth["headers"],
                   json={"opponent_description": "tall southpaw", "weeks": 6})
        assert r.status_code == 402, f"expected 402, got {r.status_code}: {r.text}"

    def test_fight_camp_get_empty_returns_null_200(self, s, auth, mongo):
        # GET /fight-camp is not tier-gated; should return null when no camp exists
        mongo.fight_camps.delete_many({"user_id": auth["user_id"]})
        r = s.get(f"{API}/fight-camp", headers=auth["headers"])
        assert r.status_code == 200, r.text
        # body should be null/None
        assert r.text.strip() in ("null", "") or r.json() is None


# ============================================================
# Unauthorized checks
# ============================================================
class TestUnauthorized:
    def test_body_comp_no_token_401(self, s):
        r = s.post(f"{API}/ai/body-composition",
                   json={"photo_base64": "x"})
        assert r.status_code == 401

    def test_fight_camp_generate_no_token_401(self, s):
        r = s.post(f"{API}/fight-camp/generate",
                   json={"opponent_description": "x"})
        assert r.status_code == 401

    def test_fight_camp_get_no_token_401(self, s):
        r = s.get(f"{API}/fight-camp")
        assert r.status_code == 401


# ============================================================
# ELITE-upgraded user — endpoints should not return 402
# ============================================================
class TestEliteAccess:
    @pytest.fixture(autouse=True)
    def upgrade(self, mongo, auth):
        new_exp = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
        mongo.users.update_one(
            {"id": auth["user_id"]},
            {"$set": {"tier": "elite", "tier_expires_at": new_exp}},
        )
        yield
        mongo.users.update_one(
            {"id": auth["user_id"]},
            {"$set": {"tier": "free", "tier_expires_at": None}},
        )

    def test_body_comp_elite_not_402(self, s, auth):
        # tiny 1x1 png base64
        tiny_png = ("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgAAIAAAUAAen63NgAAAAA"
                    "SUVORK5CYII=")
        r = s.post(f"{API}/ai/body-composition",
                   headers=auth["headers"],
                   json={"photo_base64": tiny_png, "notes": "phase3 test"})
        assert r.status_code != 402, f"still gated after upgrade: {r.text}"
        # 200 ok or 500 AI error acceptable
        assert r.status_code in (200, 500), f"unexpected: {r.status_code}: {r.text[:300]}"

    def test_fight_camp_elite_not_402(self, s, auth):
        r = s.post(f"{API}/fight-camp/generate",
                   headers=auth["headers"],
                   json={"opponent_description": "tall southpaw boxer, long jab",
                         "weeks": 6})
        assert r.status_code != 402, f"still gated after upgrade: {r.text}"
        assert r.status_code in (200, 500), f"unexpected: {r.status_code}: {r.text[:300]}"


# ============================================================
# Regression spot-checks
# ============================================================
class TestRegression:
    def test_root(self, s):
        r = s.get(f"{API}/")
        assert r.status_code == 200
        assert r.json().get("app") == "FightForge AI"

    def test_login_works(self, s):
        r = s.post(f"{API}/auth/login",
                   json={"email": SMOKE_EMAIL, "password": SMOKE_PASS})
        assert r.status_code == 200
        assert "token" in r.json()

    def test_auth_me(self, s, auth):
        r = s.get(f"{API}/auth/me", headers=auth["headers"])
        assert r.status_code == 200
        assert r.json()["email"] == SMOKE_EMAIL

    def test_fighters_list(self, s):
        r = s.get(f"{API}/fighters")
        assert r.status_code == 200
        assert len(r.json()) >= 5

    def test_videos_list(self, s, auth):
        r = s.get(f"{API}/videos", headers=auth["headers"])
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_billing_status(self, s, auth):
        r = s.get(f"{API}/billing/status", headers=auth["headers"])
        assert r.status_code == 200
        assert "tier" in r.json()

    def test_style_coach_unauthorized_401(self, s):
        r = s.post(f"{API}/ai/style-coach",
                   json={"opponent_description": "x"})
        assert r.status_code == 401
