"""Settings shared by the Telegram login script and the worker."""
import os
import sys

import httpx
from telethon import TelegramClient

SESSION = os.environ.get("TG_SESSION", "/data/edunis")
CACHE = os.environ.get("TG_PEER_CACHE", "/data/peers.json")
EDUNIS = os.environ.get("EDUNIS_URL", "http://db:3001").rstrip("/")


def need(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        sys.exit(f"{name} is not set. See services/telegram/README.md.")
    return value


def api_credentials() -> tuple[int, str]:
    """TG_API_ID / TG_API_HASH from the environment, or else from Edunis (Sozlamalar → Integratsiyalar)."""
    api_id = os.environ.get("TG_API_ID", "").strip()
    api_hash = os.environ.get("TG_API_HASH", "").strip()
    if api_id and api_hash:
        if not api_id.isdigit():
            sys.exit("TG_API_ID must be a number (from my.telegram.org).")
        return int(api_id), api_hash
    token = need("TELEGRAM_WORKER_TOKEN")
    try:
        r = httpx.post(f"{EDUNIS}/api/notify/worker/config", headers={"X-Worker-Token": token}, json={}, timeout=20)
    except httpx.HTTPError as e:
        sys.exit(f"Edunis is unreachable at {EDUNIS}: {e}")
    if r.status_code == 401:
        sys.exit("Edunis rejected the worker token. TELEGRAM_WORKER_TOKEN must match Sozlamalar → Integratsiyalar or the server's .env.")
    r.raise_for_status()
    tg = r.json().get("telegram")
    if not tg:
        sys.exit("Telegram API ID / API hash are not set. Fill them in Edunis: Sozlamalar → Integratsiyalar.")
    return int(tg["apiId"]), tg["apiHash"]


def client() -> TelegramClient:
    api_id, api_hash = api_credentials()
    # Device fields show in the account's "Active sessions" list, so the school can recognise this login.
    return TelegramClient(
        SESSION,
        api_id,
        api_hash,
        device_model="Edunis xabarnomalar",
        system_version="server",
        app_version="1.0",
    )
