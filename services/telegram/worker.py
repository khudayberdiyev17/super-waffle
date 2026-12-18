"""Edunis Telegram worker: sends parent notifications from the school's Telegram account.

Loop:
  1. Ask Edunis for queued messages (POST /api/notify/worker/claim, token in X-Worker-Token).
  2. Find the parent's Telegram account by phone number. The first time, the number is added to the
     account's contacts (Telegram only lets an account message a phone it knows); the user id is then
     cached in /data/peers.json so the number is never imported again.
  3. Send the text and report the result (POST /api/notify/worker/result).
     A number without Telegram (or one that hides from strangers) is reported as noTelegram,
     and Edunis sends an SMS instead when SMS is turned on.

Telegram limits how many new contacts and messages an ordinary account may handle. The worker
waits between messages (SEND_INTERVAL seconds, 4 by default) and obeys every flood-wait Telegram
asks for. Too many messages to strangers can still get the account limited, so use a dedicated
school number, not someone's personal account.
"""
import asyncio
import json
import os
import random
import signal
import sys

import httpx
from telethon import errors, functions, types

from common import CACHE, EDUNIS, client, need


TOKEN = need("TELEGRAM_WORKER_TOKEN")
INTERVAL = float(os.environ.get("SEND_INTERVAL", "4"))
IDLE = float(os.environ.get("POLL_INTERVAL", "15"))
stop = asyncio.Event()


def log(*parts: object) -> None:
    print(*parts, flush=True)


def load_cache() -> dict[str, list[int]]:
    try:
        with open(CACHE, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_cache(cache: dict[str, list[int]]) -> None:
    tmp = CACHE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cache, f)
    os.replace(tmp, CACHE)


class NoTelegram(Exception):
    pass


async def peer_for(tg, cache: dict[str, list[int]], phone: str, name: str):
    digits = phone.lstrip("+")
    if digits in cache:
        uid, access_hash = cache[digits]
        return types.InputPeerUser(uid, access_hash)
    contact = types.InputPhoneContact(client_id=random.randrange(1, 2**62), phone=phone, first_name=(name or "Ota-ona")[:60], last_name="")
    res = await tg(functions.contacts.ImportContactsRequest([contact]))
    if not res.users:
        raise NoTelegram("Bu raqamda Telegram yo‘q yoki u yashirilgan")
    u = res.users[0]
    cache[digits] = [u.id, u.access_hash]
    save_cache(cache)
    return types.InputPeerUser(u.id, u.access_hash)


async def report(http: httpx.AsyncClient, item_id: str, ok: bool, error: str = "", no_telegram: bool = False) -> None:
    for attempt in range(5):
        try:
            r = await http.post("/api/notify/worker/result", json={"id": item_id, "ok": ok, "error": error[:290], "noTelegram": no_telegram})
            if r.status_code < 500:
                return
        except httpx.HTTPError:
            pass
        await asyncio.sleep(2 * (attempt + 1))
    log("could not report result for", item_id)


async def send_one(tg, http, cache, item) -> float:
    """Send one message; returns extra seconds to pause (Telegram flood limits)."""
    try:
        peer = await peer_for(tg, cache, item["phone"], item.get("name", ""))
        await tg.send_message(peer, item["text"])
        await report(http, item["id"], True)
        return 0
    except NoTelegram as e:
        await report(http, item["id"], False, str(e), no_telegram=True)
    except (errors.UserPrivacyRestrictedError, errors.InputUserDeactivatedError, errors.UserIsBlockedError, errors.PeerIdInvalidError) as e:
        cache.pop(item["phone"].lstrip("+"), None)
        save_cache(cache)
        await report(http, item["id"], False, type(e).__name__, no_telegram=True)
    except errors.FloodWaitError as e:
        log(f"flood wait {e.seconds}s")
        await report(http, item["id"], False, f"Telegram cheklovi: {e.seconds} soniya kutish")
        return e.seconds
    except errors.PeerFloodError:
        # Telegram thinks the account sends too much to strangers: stop for an hour.
        log("peer flood: pausing for an hour")
        await report(http, item["id"], False, "Telegram akkauntni vaqtincha chekladi (PeerFlood)")
        return 3600
    except (errors.AuthKeyUnregisteredError, errors.SessionRevokedError):
        await report(http, item["id"], False, "Telegram sessiyasi bekor qilingan. login.py ni qayta ishga tushiring.")
        log("session revoked: run login.py again")
        stop.set()
    except Exception as e:  # keep the loop alive; the message goes back to the queue
        await report(http, item["id"], False, f"{type(e).__name__}: {e}")
    return 0


async def main() -> None:
    tg = client()
    await tg.connect()
    if not await tg.is_user_authorized():
        sys.exit("The Telegram account is not signed in. Run login.py first (see README).")
    me = await tg.get_me()
    log(f"worker started as +{me.phone}, Edunis at {EDUNIS}")
    cache = load_cache()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:
            pass
    async with httpx.AsyncClient(base_url=EDUNIS, headers={"X-Worker-Token": TOKEN}, timeout=20) as http:
        while not stop.is_set():
            try:
                r = await http.post("/api/notify/worker/claim", json={"limit": 5})
                if r.status_code == 401:
                    sys.exit("Edunis rejected the worker token. TELEGRAM_WORKER_TOKEN must match the server's.")
                r.raise_for_status()
                items = r.json().get("items", [])
            except httpx.HTTPError as e:
                log("edunis unreachable:", e)
                items = []
            for item in items:
                pause = await send_one(tg, http, cache, item)
                await asyncio.sleep(INTERVAL + random.random() * 2 + pause)
                if stop.is_set():
                    break
            if not items:
                try:
                    await asyncio.wait_for(stop.wait(), timeout=IDLE)
                except asyncio.TimeoutError:
                    pass
    await tg.disconnect()


if __name__ == "__main__":
    asyncio.run(main())
