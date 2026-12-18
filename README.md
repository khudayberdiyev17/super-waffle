# Edunis — poydevor

## Lokal ishga tushirish

Docker Desktop (Linux containers) ochiq bo‘lsin. PowerShell’da loyiha papkasidan bajaring.

```powershell
docker compose up -d --build --wait
```

Admin va xodimlar [kabinetga](http://localhost:5173/staff/login), ota-ona va o‘quvchilar [telefon orqali](http://localhost:5173/login) kiradi. Keyingi ishga tushirish uchun `docker compose up -d --wait` yetarli. Kod yangilanganda yana `--build` ishlating.

Bitta servis PostgreSQL 17, Prisma migratsiyalari va NestJS API’ni ishga tushiradi. API React interfeysini ham beradi. Lokal bazaning mavjud `edunis_data` volume’i ishlatiladi. To‘xtatish uchun `docker compose stop`, holat uchun `docker compose ps`, loglar uchun `docker compose logs --tail 60` ishlating.

Mavjud o‘rnatishdagi ildiz `.env` fayli va baza parolini saqlang. Yangi o‘rnatishda `.env.example` dan `.env` yarating va POSTGRES_PASSWORD belgilang. Mavjud admin avvalgi login bilan kiradi.

## Tekshirish

`npm run build` — API va web typecheck/build.
`node scripts/smoke.cjs` — API ishlayotganda test akkauntlari bilan auth tekshiruvi; test akkauntlari yakunda o‘chiriladi.

## Qamrov

Login/logout, server sessiyasi, admin endpointi va beshta bo‘limli responsive MUI panel. Biznes modullar hali rejalashtirilgan holatda. Tailwind, styled-components, shadcn, Motion va PostHog keyingi ehtiyojli bosqichlarda ulanadi.

Bu lokal poydevor, production deploy emas. Production oldidan HTTPS/Nginx, persistent/distributed rate limit, sessiya tozalash, monitoring, backup/restore va barcha rollarning to‘liq vakolat matritsasi kerak. API hozir localhostga bind qilingan. Docker Compose orqali ishga tushirish yuqorida ko‘rsatilgan.


## Telefon orqali kirish

Hamma (admin, o‘qituvchi, ota-ona, o‘quvchi) `/login` sahifasida telefon raqam (+998XXXXXXXXX) va parol bilan kiradi. O‘zi ro‘yxatdan o‘tish yo‘q: akkauntlarni administrator Boshqaruv → Akkauntlar bo‘limida yaratadi, ota-ona/o‘quvchi akkauntini o‘quvchiga bog‘laydi, parolni almashtiradi yoki akkauntni o‘chiradi. Har akkaunt uchun alohida raqam. SMS orqali parol tiklash hali yo‘q.

`node scripts/phone-auth.cjs` — API 3001 portda ishlaganda auth/vakolat testlari; test akkauntlari yakunda tozalanadi. Smoke va phone testlari jami 20 urinish/min limit ichida; takror testdan oldin limit oynasi tugashi kerak.

Prisma 7.10.1, adapter-pg va prisma.config.ts. npm audit: effect/Prisma config zanjirida 3 high ochiq masala; production oldidan yopish kerak.


## Akkauntlarni ko‘rib chiqish

Admin kabineti → Akkauntlar. Kutilayotgan akkauntga izoh bilan tasdiqlash/rad etish; tarixda qaror va administrator ko‘rinadi. Faqat PENDING akkaunt ko‘rib chiqiladi, qaror bu bosqichda qayta o‘zgartirilmaydi. Rad etilgan foydalanuvchi holatini ko‘ra oladi. Tasdiqlash bolaga ruxsat yoki telefon tekshiruvi emas.

`node scripts/account-reviews.cjs` — API ishlayotganida vakolat, validatsiya, parallel qaror, audit va portal cheklovi testlari. Faqat o‘zi yaratgan test yozuvlarini tozalaydi.

Schema ReviewStatusga o‘tdi; API `approved`ni undan hisoblaydi. Backend/schema yangilanishlarini birga qo‘llang; eski serverni yangi sxemada qoldirmang. Audit yozuvlari sabab bog‘langan akkauntni o‘chirish FK bilan cheklangan.


## O‘quv reyestri

Administrator → O‘quv: yil, sinf va fanlar yaratish; sinfga yangi o‘quvchi yoki mavjud kodli o‘quvchini biriktirish. Kod maktab bo‘yicha yagona, bir yilga bir sinf. Student reyestri login akkauntidan alohida. Hozir 1–11 sinflar; tahrirlash/arxivlash/sinf almashtirish, jadval/davomat/baho keyingi ishlar.

`node scripts/academics.cjs` — API ishlayotganda reyestr, vakolat, validatsiya, dublikat, parallel biriktirish va audit testlari. O‘zi yaratgan test ma’lumotlarini tozalaydi.

Amaldagi ustuvorlik: fan–sinf–o‘qituvchi → jadval → davomat → baholash. Qabul keyinga qoldirildi. To‘liq holat loyiha yonidagi edunis.md 32-bo‘limida.


## Fan–sinf–o‘qituvchi

Admin → O‘quv → O‘qituvchi yaratish → sinf tanlash → Fan biriktirish. Har sinf–fan uchun bitta faol asosiy o‘qituvchi. Biriktirishni sabab bilan bekor qilib boshqa o‘qituvchiga berish mumkin; tarix saqlanadi. O‘qituvchi telefon raqami va paroli bilan kirib faqat o‘z darslari va sinf ro‘yxatini ko‘radi.

`node scripts/teaching.cjs` — teacher creation/login, ownership, duplicate/concurrency, revoke/reassign va audit testlari. Teacher parolini almashtirish/reset va xodim boshqaruvining qolgan qismi hali yo‘q. PostgreSQL partial UNIQUE index migratsiyada; uni keyingi migratsiyalarda saqlang.


## Haftalik jadval
Admin O‘quv bo‘limida Dars qo‘shish orqali hafta kuni va Toshkent vaqtidagi intervalni belgilaydi. Sinf/teacher overlap bloklanadi; o‘qituvchi o‘z jadvalini ko‘radi. Bekor qilish butun haftalik yozuvga tegishli. Assignment revoke tegishli darslarni ham bekor qiladi.

`node scripts/timetable.cjs` — parallel so‘rovlar, overlap, vakolat va audit testlari. Kelajakdagi jadvalga ta’sir qiluvchi yozishlar schedule-lock.ts lockidan foydalanishi kerak. Jadval create/cancel oqimi browserda tekshirildi.


## Qo‘lda davomat
Jadvaldagi Davomat → dars sanasi → Ro‘yxatni yuklash → holat/izoh → Saqlash. Belgilanmaganlar avtomatik keldi hisoblanmaydi. Tuzatish va sababli holat uchun kamida 5 belgili izoh; parallel eskirgan yozuv 409. Admin va biriktirilgan o‘qituvchiga ruxsat.
`node scripts/attendance.cjs` — davomatning vakolat, sana, correction/revision va audit testlari. UI qabul sinovi hali ochiq; tarixiy a’zolik sanalari hali yo‘q. Batafsil: edunis.md 35-bo‘lim.


Davomat saqlash/qayta yuklash/izohli tuzatish browserda tekshirildi. Dars sanasi bo‘yicha saqlangan belgilar hisoboti va har o‘quvchi O‘zgarishlar tarixi qo‘shildi. Hisobot/tarix API testlari o‘tdi; yangi UI qabul sinovi hali ochiq. Holat: edunis.md 36-bo‘lim.


## 2026-12-04: kengaytirilgan o‘quv jarayoni
Admin → O‘quv: reyestrda ism/kod qidiruvi; Tahrirlash / sinf almashtirish orqali sanali ko‘chirish, ismni tuzatish va akkaunt bog‘lash. CSV import: `code,fullName`, 200 qatorgacha, preview → tasdiqlash. Fan chipini bosib nomini tahrirlash mumkin.

O‘quv yili uchun 4 chorak sanasini sozlang. Elektron jurnal panelida sinf/fan → baholash (dars yoki oylik imtihon) → ball. Ball 0–100, chorak teng vaznli o‘rtacha; yillik 4 chorak o‘rtachasi. Baho yo‘qligi nol degani emas. Natijalar joriy hisob, rasmiy yopish/tabel hali yo‘q.

Uy vazifasi → matn va muddat. Tasdiqlangan va bolaga bog‘langan student kabinetidan matnli javob; teacher izohi/tekshiruvi. Parent farzandlarining davomat/baho/vazifalarini o‘qiydi. Bog‘lashda admin shaxs va ota-onalik vakolatini tekshiradi; uzish darhol keyingi so‘rovga ta’sir qiladi.

Oylik davomat hisoboti saqlangan belgilarni jamlaydi va CSV chiqaradi; belgilanmagan darslar/foiz yo‘q. Admin bekor qilingan darslarni ham jadvalga chiqarishi mumkin.

`node scripts/learning.cjs` — kengaytirilgan API sinovi va avtomatik cleanup. `EDUNIS_UI=1` faqat lokal qo‘lda UI sinovi uchun test akkauntini vaqtincha qoldiradi; Enter bosilganda cleanup. Jarayon majburan to‘xtatilsa test tagi bo‘yicha cleanup talab qilinadi. Batafsil holat va ochiq cheklovlar: `../edunis.md`, 38-bo‘lim. Eski bo‘limlardagi "hali yo‘q" qaydlari o‘sha bosqich holatini bildiradi.


## Ma’naviy-ma’rifiy
Admin → Ma’naviy-ma’rifiy → Tadbirlar / Mas’ul topshiriqlar / Suhbat va murojaatlar → Yangi yozuv. CASE uchun o‘quvchi kodi va ma’lumot turi kerak. Faqat admin va mas’ulga ochiq. Batafsil va tarix orqali izohli holat o‘zgarishi; admin muddat/mas’ulni almashtiradi va qayta ochadi.
`node scripts/pastoral.cjs` — maxfiylik, vakolat, sana, revision race, reassignment va holatlar testlari. Batafsil: edunis.md 39-bo‘lim. UI fixture kutish rejimi uchun stdin ochiq terminal (TTY) kerak; majburiy to‘xtatilsa test tagi bo‘yicha cleanup talab qilinadi.
