"""Phase 5 tests - Wikipedia + AI fighter enrichment endpoint."""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://combat-recorder.preview.emergentagent.com").rstrip("/")

CREDS = {"email": "smoke@test.com", "password": "pass1234"}


@pytest.fixture(scope="module")
def token():
    # try login, register if needed
    r = requests.post(f"{BASE_URL}/api/auth/login", json=CREDS, timeout=20)
    if r.status_code != 200:
        rr = requests.post(
            f"{BASE_URL}/api/auth/register",
            json={**CREDS, "display_name": "Smoke"},
            timeout=20,
        )
        assert rr.status_code in (200, 400), rr.text
        r = requests.post(f"{BASE_URL}/api/auth/login", json=CREDS, timeout=20)
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def auth_headers(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


# ─── Health / regression ───
class TestRegression:
    def test_root(self):
        r = requests.get(f"{BASE_URL}/api/", timeout=15)
        assert r.status_code == 200
        assert r.json().get("status") == "live"

    def test_login_ok(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json=CREDS, timeout=20)
        assert r.status_code == 200, r.text
        assert "token" in r.json()

    def test_list_fighters(self):
        r = requests.get(f"{BASE_URL}/api/fighters", timeout=20)
        assert r.status_code == 200
        arr = r.json()
        assert isinstance(arr, list) and len(arr) >= 1
        f = arr[0]
        for k in ["id", "name", "discipline", "stance", "height_in", "reach_in",
                  "weight_lbs", "record", "speed", "power", "bio"]:
            assert k in f, f"missing field {k}"

    def test_videos_list(self, auth_headers):
        r = requests.get(f"{BASE_URL}/api/videos", headers=auth_headers, timeout=20)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_billing_status(self, auth_headers):
        r = requests.get(f"{BASE_URL}/api/billing/status", headers=auth_headers, timeout=20)
        assert r.status_code == 200
        body = r.json()
        assert "tier" in body and "pricing" in body
        assert "pro" in body["pricing"] and "elite" in body["pricing"]


# ─── Enrich endpoint ───
class TestEnrich:
    def test_enrich_no_auth(self):
        r = requests.post(
            f"{BASE_URL}/api/fighters/enrich",
            json={"name": "Israel Adesanya"},
            timeout=30,
        )
        assert r.status_code == 401, f"expected 401 got {r.status_code}: {r.text}"

    def test_enrich_empty_name(self, auth_headers):
        r = requests.post(
            f"{BASE_URL}/api/fighters/enrich",
            json={"name": ""},
            headers=auth_headers,
            timeout=30,
        )
        assert r.status_code == 400, f"expected 400 got {r.status_code}: {r.text}"

    def test_enrich_one_char(self, auth_headers):
        r = requests.post(
            f"{BASE_URL}/api/fighters/enrich",
            json={"name": "A"},
            headers=auth_headers,
            timeout=30,
        )
        assert r.status_code == 400, f"expected 400 got {r.status_code}: {r.text}"

    def test_enrich_nonexistent(self, auth_headers):
        r = requests.post(
            f"{BASE_URL}/api/fighters/enrich",
            json={"name": "ZzzNonExistentFighter88888"},
            headers=auth_headers,
            timeout=45,
        )
        assert r.status_code == 404, f"expected 404 got {r.status_code}: {r.text}"

    def test_enrich_adesanya(self, auth_headers):
        r = requests.post(
            f"{BASE_URL}/api/fighters/enrich",
            json={"name": "Israel Adesanya"},
            headers=auth_headers,
            timeout=90,
        )
        assert r.status_code == 200, f"expected 200 got {r.status_code}: {r.text}"
        body = r.json()
        assert body.get("source") == "wikipedia"
        assert body.get("wiki_title")
        assert body.get("wiki_url", "").startswith("http")
        p = body.get("proposed")
        assert p, "proposed missing"
        # required fighter fields
        required = ["id", "name", "discipline", "stance", "height_in",
                    "reach_in", "weight_lbs", "record", "speed", "power",
                    "agility", "fight_iq", "boxing", "muay_thai", "karate",
                    "wrestling", "bjj", "bio"]
        for k in required:
            assert k in p, f"missing required {k}"
        # stat clamps 1-100
        for k in ["speed", "power", "agility", "fight_iq", "boxing",
                  "muay_thai", "karate", "wrestling", "bjj"]:
            assert 1 <= p[k] <= 100, f"{k}={p[k]} out of range"
        # record format
        import re as _re
        assert _re.match(r"^\d+-\d+-\d+$", p["record"]), f"bad record {p['record']}"
        # numeric coercion
        for k in ["height_in", "reach_in", "weight_lbs"]:
            assert isinstance(p[k], (int, float))
        assert isinstance(p["bio"], str) and len(p["bio"]) > 5
        # share state for next test
        TestEnrich.proposed_adesanya = p

    def test_enrich_real_fighter_fury(self, auth_headers):
        r = requests.post(
            f"{BASE_URL}/api/fighters/enrich",
            json={"name": "Tyson Fury"},
            headers=auth_headers,
            timeout=90,
        )
        assert r.status_code == 200, f"expected 200 got {r.status_code}: {r.text}"
        body = r.json()
        assert body.get("source") == "wikipedia"
        p = body.get("proposed", {})
        assert p.get("name")
        assert p.get("discipline") in [
            "Boxing", "MMA", "Muay Thai", "Kickboxing", "Karate", "Wrestling"
        ]
        assert p.get("stance") in ["Orthodox", "Southpaw", "Switch"]
        # Tyson Fury — should have plausible heavyweight metrics
        assert p["height_in"] > 0
        assert p["weight_lbs"] > 0

    def test_enrich_then_save_and_list(self, auth_headers):
        # enrich
        r = requests.post(
            f"{BASE_URL}/api/fighters/enrich",
            json={"name": "Israel Adesanya"},
            headers=auth_headers,
            timeout=90,
        )
        assert r.status_code == 200, r.text
        proposed = r.json()["proposed"]
        fid = proposed["id"]

        # save to DB via POST /api/fighters
        rs = requests.post(
            f"{BASE_URL}/api/fighters",
            json=proposed,
            headers=auth_headers,
            timeout=30,
        )
        assert rs.status_code == 200, f"save failed: {rs.status_code}: {rs.text}"
        saved = rs.json()
        assert saved["id"] == fid

        # verify list contains this id
        rl = requests.get(f"{BASE_URL}/api/fighters", timeout=20)
        assert rl.status_code == 200
        ids = [f["id"] for f in rl.json()]
        assert fid in ids, "newly added fighter not present in GET /api/fighters"

        # verify GET /api/fighters/{id}
        rg = requests.get(f"{BASE_URL}/api/fighters/{fid}", timeout=20)
        assert rg.status_code == 200
        assert rg.json()["id"] == fid
