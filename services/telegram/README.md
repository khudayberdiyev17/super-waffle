# Telegram xabarnomalar (Telethon)

Edunis ota-onalarga xabarni maktabning **oddiy Telegram akkaunti** orqali yuboradi (userbot).
Bu xizmat alohida konteynerda ishlaydi. U Edunis dan navbatdagi xabarlarni oladi, ota-onani
telefon raqami orqali Telegramda topadi va xabarni yuboradi. Raqamda Telegram bo‘lmasa,
Edunis o‘sha xabarni SMS (Eskiz) orqali yuboradi, agar SMS yoqilgan bo‘lsa.

## Muhim

- **Alohida raqam ishlating.** Kimningdir shaxsiy akkauntidan foydalanmang. Telegram
  notanish odamlarga ko‘p xabar yozgan akkauntni vaqtincha cheklashi (PeerFlood) yoki
  bloklashi mumkin.
- **Yangi akkauntni darhol ishga solmang.** Birinchi kunlarda yangi raqamlar soni kam bo‘lsin.
  Worker har bir xabardan keyin 4–6 soniya kutadi. Telegram “kuting” desa (FloodWait), worker
  shuncha vaqt kutadi.
- **Ota-onalar kontakt bo‘lib qo‘shiladi.** Telegram faqat tanish raqamga yozishga ruxsat beradi.
  Shuning uchun har bir ota-ona raqami bir marta akkaunt kontaktlariga qo‘shiladi.
- **Sessiya fayli parol bilan barobar.** `telegram_data` volume’idagi fayl bilan akkauntga
  kirish mumkin. Uni hech kimga bermang, nusxasini ochiq joyda saqlamang.
- Akkauntda ikki bosqichli himoya (2FA parol) yoqilgan bo‘lsin.

## Sozlash

1. https://my.telegram.org saytiga maktab raqami bilan kiring.
   **API development tools** bo‘limida ilova yarating va `api_id`, `api_hash` ni oling.
2. Edunis da **Sozlamalar → Integratsiyalar → Telegram** ni oching:
   - API ID va API hash ni kiritib saqlang.
   - **Token yaratish** tugmasini bosing.
3. Ko‘rsatilgan tokenni Edunis papkasidagi `.env` fayliga yozing:

   ```
   TELEGRAM_WORKER_TOKEN=<token>
   ```

   (API ID va hash ni `.env` ga `TG_API_ID`, `TG_API_HASH` qilib yozsangiz ham bo‘ladi:
   unda ular sahifadagidan ustun turadi.)
4. Akkauntga bir marta kiring. Kod Telegramga keladi, uni terminalga yozasiz:
   `docker compose --profile telegram run --rm telegram python login.py`
5. Workerni ishga tushiring:
   `docker compose --profile telegram up -d --build telegram`
6. **Sozlamalar → Xabarnomalar** sahifasida:
   - Telegram kanalini yoqing.
   - "Worker ishlayapti" belgisi chiqqanini tekshiring.
   - O‘z raqamingizga sinov xabarini yuboring.

Xabar matnlari **Sozlamalar → Integratsiyalar → Xabar shablonlari** da tahrirlanadi.

Loglarni ko‘rish: `docker compose logs -f telegram`

Akkauntni almashtirish:
1. Workerni to‘xtating: `docker compose --profile telegram stop telegram`
2. Volume’ni o‘chiring: `docker volume rm edunis_telegram_data`
3. 4–5-qadamlarni takrorlang.
