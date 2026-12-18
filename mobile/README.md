# Edunis mobile (teacher app)

Expo SDK 58 + Expo Router app for teachers. It talks to the same Edunis API as the web app and signs in with
`POST /api/auth/mobile/login`, which returns a token; the app keeps it in secure storage and sends it as
`Authorization: Bearer <token>` (30-day session; "Chiqish" or a password change ends it).

Screens:

- **Bugun**: the day's lessons, with a week strip. Each lesson shows whether attendance, topic and marks are done. Lessons from this week that still have no topic are listed below.
- **Dars** (tap a lesson): Davomat, Baho, Mavzu (with the term plan), Xulq, Vazifa (open tasks and creating a new one).
- **Topshiriqlar**: answers waiting for review; open one to give a mark, a comment, or return it.
- **Profil**: password change, sign out.

Version 1 is for teachers only. Parent and pupil accounts get a message that their app comes later.

## Run on a phone (Expo Go)

1. Let phones on the Wi-Fi reach the server. In `Edunis/.env` set `EDUNIS_BIND=0.0.0.0`, then run `docker compose up -d` in `Edunis`.
2. Start the app: `cd Edunis/mobile`, `npm install`, then `npx expo start`.
3. On the Android phone, install **Expo Go** from Google Play and scan the QR code.
4. On the sign-in screen, set the server to the computer's Wi-Fi address with port 5173, for example `192.168.1.10:5173`.

The phone and the computer must be on the same Wi-Fi. Windows Firewall must allow port 5173.

## Web preview

`npx expo start --web` opens the app at http://localhost:8081. The API must allow that origin: `.env` has
`CORS_ORIGINS=http://localhost:8081` for local use.

## Build an APK for the pilot

The school server needs a fixed address, ideally HTTPS. Put it in `app.json` under `expo.extra.apiUrl` so teachers do not type it.
Then build in the cloud with Expo (EAS), which needs a free Expo account:

```
npx eas-cli@latest build -p android --profile preview
```

The first run creates `eas.json`. For an installable APK instead of an AAB, the `preview` profile needs
`"android": { "buildType": "apk" }`.

## Checks

```
npx tsc --noEmit
npx expo-doctor
```
