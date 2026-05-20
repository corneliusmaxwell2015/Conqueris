"""FightForge AI backend test suite — pytest."""
import os
import uuid
import pytest
import requests

BASE_URL = "http://localhost:8001"
EMAIL = "smoke@test.com"
PASSWORD = "pass1234"
DISPLAY_NAME = "Smoke"


@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def token(session):
    # try login, else register
    r = session.post(f"{BASE_URL}/api/auth/login", json={"email": EMAIL, "password": PASSWORD})
    if r.status_code == 200:
        return r.json()["token"]
    r = session.post(f"{BASE_URL}/api/auth/register", json={
        "email": EMAIL, "password": PASSWORD, "display_name": DISPLAY_NAME})
    assert r.status_code == 200, f"register failed: {r.status_code} {r.text}"
    return r.json()["token"]


@pytest.fixture(scope="session")
def auth_headers(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


# ── Health ──
def test_root(session):
    r = session.get(f"{BASE_URL}/api/")
    assert r.status_code == 200
    assert r.json()["app"] == "FightForge AI"


# ── Auth ──
class TestAuth:
    def test_register_new_user(self, session):
        email = f"TEST_{uuid.uuid4().hex[:8]}@test.com"
        r = session.post(f"{BASE_URL}/api/auth/register", json={
            "email": email, "password": "pw12345678", "display_name": "Tester"})
        assert r.status_code == 200, r.text
        data = r.json()
        assert "token" in data and "user" in data
        assert data["user"]["email"] == email.lower()
        assert data["user"]["display_name"] == "Tester"
        assert "id" in data["user"]

    def test_register_duplicate(self, session, token):
        r = session.post(f"{BASE_URL}/api/auth/register", json={
            "email": EMAIL, "password": PASSWORD, "display_name": DISPLAY_NAME})
        assert r.status_code == 400

    def test_login_success(self, session, token):
        r = session.post(f"{BASE_URL}/api/auth/login", json={"email": EMAIL, "password": PASSWORD})
        assert r.status_code == 200
        assert "token" in r.json()

    def test_login_wrong_password(self, session):
        r = session.post(f"{BASE_URL}/api/auth/login", json={"email": EMAIL, "password": "wrong"})
        assert r.status_code == 401

    def test_me_returns_profile(self, session, auth_headers):
        r = session.get(f"{BASE_URL}/api/auth/me", headers=auth_headers)
        assert r.status_code == 200
        assert r.json()["email"] == EMAIL

    def test_me_unauthorized(self, session):
        r = session.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 401

    def test_update_profile(self, session, auth_headers):
        payload = {"stance": "Southpaw", "current_weight_lbs": 170, "height_in": 70, "reach_in": 72}
        r = session.patch(f"{BASE_URL}/api/auth/me", headers=auth_headers, json=payload)
        assert r.status_code == 200
        data = r.json()
        assert data["stance"] == "Southpaw"
        assert data["current_weight_lbs"] == 170
        # verify via GET
        r2 = session.get(f"{BASE_URL}/api/auth/me", headers=auth_headers)
        assert r2.json()["stance"] == "Southpaw"
        assert r2.json()["height_in"] == 70


# ── Fighters ──
class TestFighters:
    def test_list_fighters_seeded(self, session):
        r = session.get(f"{BASE_URL}/api/fighters")
        assert r.status_code == 200
        fighters = r.json()
        assert len(fighters) >= 10
        names = {f["name"] for f in fighters}
        expected = {"Muhammad Ali", "Anderson Silva", "Mike Tyson", "Conor McGregor",
                    "Jon Jones", "Khabib Nurmagomedov", "Floyd Mayweather",
                    "Israel Adesanya", "Saenchai", "Demetrious Johnson"}
        missing = expected - names
        assert not missing, f"Missing seeded fighters: {missing}"

    def test_get_fighter_by_id(self, session):
        r = session.get(f"{BASE_URL}/api/fighters")
        fid = r.json()[0]["id"]
        r2 = session.get(f"{BASE_URL}/api/fighters/{fid}")
        assert r2.status_code == 200
        data = r2.json()
        assert data["id"] == fid
        assert "bio" in data and "speed" in data and "power" in data

    def test_get_fighter_404(self, session):
        r = session.get(f"{BASE_URL}/api/fighters/nonexistent-id")
        assert r.status_code == 404


# ── Videos ──
class TestVideos:
    @pytest.fixture(scope="class")
    def video_id(self, session, auth_headers):
        r = session.post(f"{BASE_URL}/api/videos", headers=auth_headers, json={
            "title": "TEST_Sparring 1", "description": "shadowbox", "duration_sec": 120.5,
            "source": "camera"})
        assert r.status_code == 200, r.text
        return r.json()["id"]

    def test_create_video(self, session, auth_headers, video_id):
        assert video_id

    def test_list_videos_excludes_base64(self, session, auth_headers, video_id):
        r = session.get(f"{BASE_URL}/api/videos", headers=auth_headers)
        assert r.status_code == 200
        videos = r.json()
        assert any(v["id"] == video_id for v in videos)
        for v in videos:
            assert v.get("video_base64") in (None, "")

    def test_unauthorized_videos(self, session):
        r = session.get(f"{BASE_URL}/api/videos")
        assert r.status_code == 401

    def test_add_marker(self, session, auth_headers, video_id):
        r = session.post(f"{BASE_URL}/api/videos/{video_id}/markers", headers=auth_headers, json={
            "timestamp_sec": 12.5, "event_type": "jab", "label": "lead jab"})
        assert r.status_code == 200, r.text
        markers = r.json()["markers"]
        assert len(markers) >= 1
        assert markers[-1]["event_type"] == "jab"
        assert markers[-1]["timestamp_sec"] == 12.5

    def test_delete_marker(self, session, auth_headers, video_id):
        r = session.post(f"{BASE_URL}/api/videos/{video_id}/markers", headers=auth_headers, json={
            "timestamp_sec": 30, "event_type": "cross"})
        m = r.json()["markers"]
        mid = m[-1]["id"]
        r2 = session.delete(f"{BASE_URL}/api/videos/{video_id}/markers/{mid}", headers=auth_headers)
        assert r2.status_code == 200
        ids = [x["id"] for x in r2.json()["markers"]]
        assert mid not in ids


# ── Fight Results ──
class TestFightResults:
    def test_create_and_list(self, session, auth_headers):
        r = session.post(f"{BASE_URL}/api/fight-results", headers=auth_headers, json={
            "opponent_name": "TEST_Opponent", "bout_date": "2026-01-15",
            "outcome": "WIN_KO", "round_stoppage": 2, "notes": "left hook"})
        assert r.status_code == 200, r.text
        fid = r.json()["id"]
        r2 = session.get(f"{BASE_URL}/api/fight-results", headers=auth_headers)
        assert r2.status_code == 200
        assert any(x["id"] == fid for x in r2.json())


# ── Transformation Logs ──
class TestTransformation:
    def test_log_auto_updates_user_weight(self, session, auth_headers):
        r = session.post(f"{BASE_URL}/api/transformation-logs", headers=auth_headers, json={
            "weight_lbs": 168.5, "body_fat_pct": 12.0, "notes": "TEST_log"})
        assert r.status_code == 200, r.text
        assert r.json()["weight_lbs"] == 168.5
        me = session.get(f"{BASE_URL}/api/auth/me", headers=auth_headers).json()
        assert me["current_weight_lbs"] == 168.5


# ── AI ──
class TestAI:
    def test_style_coach_with_fighter(self, session, auth_headers):
        fighters = session.get(f"{BASE_URL}/api/fighters").json()
        target = next(f for f in fighters if f["name"] == "Mike Tyson")
        r = session.post(f"{BASE_URL}/api/ai/style-coach", headers=auth_headers, json={
            "opponent_description": "short, heavy hooks, peek-a-boo",
            "target_fighter_id": target["id"],
            "user_notes": "tall southpaw"}, timeout=120)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["recommendation"] and len(data["recommendation"]) > 50
        assert "style_name" in data

    def test_analyze_video_text_only(self, session, auth_headers):
        # create a video without thumbnail
        rv = session.post(f"{BASE_URL}/api/videos", headers=auth_headers, json={
            "title": "TEST_AnalyzeNoThumb", "duration_sec": 60, "source": "upload"})
        vid = rv.json()["id"]
        r = session.post(f"{BASE_URL}/api/ai/analyze-video", headers=auth_headers,
                         json={"video_id": vid}, timeout=120)
        assert r.status_code == 200, r.text
        assert r.json()["analysis"] and len(r.json()["analysis"]) > 30


# ── Unauthorized matrix ──
@pytest.mark.parametrize("method,path", [
    ("get", "/api/auth/me"),
    ("patch", "/api/auth/me"),
    ("get", "/api/videos"),
    ("post", "/api/videos"),
    ("get", "/api/fight-results"),
    ("post", "/api/fight-results"),
    ("get", "/api/transformation-logs"),
    ("post", "/api/transformation-logs"),
    ("post", "/api/ai/style-coach"),
    ("post", "/api/ai/analyze-video"),
])
def test_unauthorized(session, method, path):
    r = getattr(session, method)(f"{BASE_URL}{path}", json={})
    assert r.status_code == 401, f"{method} {path} -> {r.status_code}"
