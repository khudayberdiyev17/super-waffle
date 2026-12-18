"""One-time sign-in of the school's Telegram account.

Run it interactively (see README). Telegram sends a code to the account; you type it here, and
the 2FA password if the account has one. The session is saved in the /data volume, so the worker
can send messages afterwards without signing in again. Nothing you type is logged or stored
except Telegram's own session file.
"""
import asyncio

from common import client


async def main() -> None:
    c = client()
    await c.start()  # asks for the phone number, the login code and (if set) the 2FA password
    me = await c.get_me()
    print(f"Signed in as {me.first_name or ''} (+{me.phone}). The worker can start now.")
    await c.disconnect()


if __name__ == "__main__":
    asyncio.run(main())
