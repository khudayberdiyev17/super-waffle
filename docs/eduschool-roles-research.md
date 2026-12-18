# Rollar va ruxsatlar: eduschool test tizimi tahlili (2026-12-09)

Manba: foydalanuvchi bergan test tizimi (nis-school.eduschool.uz), direktor sessiyasi orqali faqat ko'rildi.
Hech qanday forma saqlanmadi. Shaxsiy ma'lumotlar bu hujjatga yozilmadi.

## Asosiy xulosalar

1. **Veb-panel faqat xodimlar uchun.**
   - Kim nimani ko'rishi qattiq rol bilan emas, admin yaratadigan **moslashuvchan rollar** bilan belgilanadi (Boshqaruv → Rollar).
   - Rol = nom + izoh + "Faqat boss ko'ra oladi" belgisi + ruxsatlar ro'yxati.
2. **Xodim ikki turda yaratiladi.** Har bir filialda xodimga alohida **rol**, ish jadvali va ish haqi beriladi (karta + naqd; o'qituvchida "Fiks" yoki "Soatbay").
   - **Moderator.**
     - Dars jadvalini faqat ruxsat berilgan fan va sinflar doirasida ko'radi; fan va sinflar bo'sh qolsa, filialdagi barcha sinflarni ko'radi.
     - Unga dars qo'yilsa, Jurnal ham ochiladi va unda faqat o'z darslari chiqadi.
   - **O'qituvchi.**
     - Dars jadvali sahifasi bo'lmaydi, faqat Jurnal; unda dars jadvalida o'ziga qo'yilgan darslar chiqadi.
     - "Dars berishi mumkin" fan va sinflari ro'yxati bor: jadvalda uni faqat shu fan va sinflarga qo'yish mumkin.
3. **Xodim formasi:**
   - rasm (turniket uchun);
   - familiya, ism, otasining ismi;
   - tug'ilgan kun;
   - telefon (majburiy);
   - bo'lim, lavozim;
   - qo'shimcha maydonlar.

   Formada parol maydoni yo'q: kirish telefon orqali bo'ladi, parolni tiklash OTP bilan.
4. **Ota-ona va o'quvchi veb-panelga kirmaydi.** Ular mobil ilovadan foydalanadi: kodda "Ilovani yuklab olish uchun skanerlang" QR matni bor.
   - Rol ruxsatlarida o'qituvchi ilovasiga oid sozlamalar bor:
     - "O'qituvchi ilovasida o'quvchi balansini ko'rsatish";
     - "O'qituvchi ilovasida ota-ona va farzand telefon raqamlarini ko'rsatish".
   - Shuning uchun ota-ona va o'quvchi ekranlarini veb orqali ko'rib bo'lmaydi; ularni ilovadan yoki o'zimiz loyihalashimiz kerak.
5. **O'quvchilar ro'yxati:**
   - ustunlar: F.I.Sh, Abonement, Balans, Sinf, Sinf rahbari, Telefon, Status;
   - tablar: Hammasi, Sinfsiz, Shartnomasiz.

## Ruxsatlar katalogi ("Rol qo'shish" formasi)

Har bir band — resurs; ichidagi amallar alohida belgilanadi.

### Asosiy
- **Dashboard:** Ko'rish
- **Lidlar:** Ko'rish, Bosqich yaratish/tahrirlash/o'chirish, Ma'sul shaxsni tahrirlash, Xodimga topshiriq yaratish, Maydonni tahrirlash, Bir nechta lidlarni o'chirish, Lid yaratish/tahrirlash/o'chirish, Import, Export, Karta sozlamalarini yangilash

### Dars jadvali
- **Dars jadvalini olish:** Ko'rish, O'zgartirish, O'chirish
- **Dars jadvali:** Ko'rish, O'zgartirish, O'chirish, Eksport

### Topshiriqlar
- **Xodim vazifasi turi:** Ko'rish, Qo'shish, O'zgartirish, O'chirish
- **Xodim vazifalari:**
  - Ko'rish, Barcha xodimlar topshiriqlarini ko'rish;
  - Qo'shish, O'zgartirish, O'chirish;
  - Holatlarni ko'rish, tahrirlash, o'chirish;
  - Arxivlash, Yakunlash;
  - Teglarni tahrirlash/o'chirish;
  - Hisobotlar, Eksport.

### O'quv bo'limi
- **O'quv bo'limi:** Ko'rish, Ota-onalarni eksport, O'qituvchi o'z guruhlarini ko'rish, O'quvchi guruhini tahrirlash
- **Sinflar / Fanlar / Xonalar:** Ko'rish, O'zgartirish, O'chirish
- **O'quvchilar:**
  - Ko'rish, O'zgartirish;
  - Arxivlash, Arxivdan chiqarish, Filialga ko'chirish;
  - Abonement bekor qilish, Barcha abonement tranzaksiyalarini o'chirish;
  - Eksport, Ota-onalar;
  - Izohlar (ko'rish/tahrirlash/o'chirish);
  - Qo'shimcha maydon yaratish/o'chirish;
  - O'qituvchi ilovasida balans ko'rsatish, O'qituvchi ilovasida ota-ona va farzand telefonlarini ko'rsatish;
  - Harakat tarixi.
- **Sinf o'quvchilari:** O'zgartirish, O'chirish
- **Shartnoma:** Ko'rish, Qo'shish, O'zgartirish, O'chirish, O'quvchiga biriktirish
- **O'zini sinfini:** Ko'rish (sinf rahbari o'z sinfini ko'radi)

### Jurnal
- **Jurnal:** Ko'rish, O'zgartirish, Eksport
- **Yo'qlama:** Ko'rish, Qo'shish, Davomatni bekor qilish, O'tgan sanaga baho qo'yish imkoniyati
- **Jurnal cheklisti:** Ko'rish, Bandlarni sozlash
- **Keldi-ketdi:** Ko'rish

### Chat
- **Chat sozlamalari:** Ko'rish; moderator qo'shish, ko'rish, tahrirlash, o'chirish

### Imtihonlar
- **Mavsumiy baholash:** Ko'rish, Qo'shish, O'zgartirish, O'chirish, Eksport, Fan bo'yicha eksport
- **Blok test turi / Blok testlar / Blok test natijalari:** Ko'rish, O'zgartirish, O'chirish

### Analitika
- **Statistika:**
  - O'zlashtirish va uning ko'rsatkichlari;
  - Sinflar reytingi;
  - Baholar tahlili;
  - Turniket analitikasi, Monitoring;
  - Mavsumiy baholash hisoboti;
  - Bot hisoboti, Turniket boti;
  - Ishdan bo'shatishlar hisoboti;
  - har biri uchun eksport (o'qituvchi ish hisoboti va davomat analitikasi eksporti ham shu yerda).

### Moliya
- **Kassa:**
  - Ko'rish, O'zgartirish, O'chirish;
  - Kirim, Chiqim, Ko'chirish, Ayirboshlash;
  - Limitdan oshishni tasdiqlash;
  - Ish haqi, Ish haqi tarixi, Ish haqini bekor qilish;
  - Filialning hamma kassalari, Onlayn to'lov kassasi;
  - Tranzaksiyani bekor qilish, Tranzaksiyalarni ko'rish va eksport qilish, Eski sana bilan tranzaksiya;
  - Moliya hisobotlarini ko'rish va eksport qilish;
  - Abonement tranzaksiyalari;
  - Bonus va jarima: ko'rish, yaratish, bekor qilish;
  - Balansni ko'rish.
- **Moliya analitikasi:** Moliya analitikasi, Moliya sozlamalari
- **Qarzdorlar bilan ishlash:** Ko'rish, Eksport (Excel), Holatlarni boshqarish
- **Xodim maoshi:** Ko'rish

### Boshqaruv / HR
- **Tabel:** Ko'rish, Tahrirlash, Summani tahrirlash, Summani tasdiqlash
- **Oylik hisobi:** Ko'rish, Tahrirlash
- **Jarima va bonus qoidalari / Zaymlar:** Ko'rish, Tahrirlash, O'chirish
- **Xodim so'rovlari:** Ko'rish, Tahrirlash
- **Filial / Rollar:** Ko'rish, O'zgartirish, O'chirish
- **Xodim:** Ko'rish, O'zgartirish, O'chirish, O'qituvchi ish hisoboti, Bo'sh vaqti, Taklif va shikoyatlar (+eksport), Harakat tarixi
- **Administrator filiali:** Ko'rish
- **Filial xodimi:** Tahrirlash
- **Ish jadvali / O'qituvchi dars qoldirish / Ish kunlari:** Ko'rish, O'zgartirish, O'chirish
- **Tahlil (dars kuzatuvi):** Ko'rish, O'zgartirish, O'chirish, Eksport, Oylik natijalarni tasdiqlash, Faqat o'z fanlari bo'yicha
- **HR baholash / Apelyatsiyalar:** Ko'rish, O'zgartirish
- **Ustozlarni baholash:** Ko'rish, O'zgartirish, O'chirish, Eksport
- **Tahlil (o'z ko'rsatkichlarim):** Ko'rish

### Sozlamalar
- **Sozlamalar:** Ko'rish, O'zgartirish, O'chirish, Umumiy sozlamalar, Turniket ilovasi, Integratsiyalar, SMS eksport, Sotuv va marketing
- **Ko'rish / O'zgartirish / O'chirish amallari bo'lgan spravochniklar:**
  - Tahlil ko'rsatkichlari, Tranzaksiya turi, To'lov usuli, Chegirma, Binolar;
  - O'quvchi statusi, Bayram kunlari;
  - Taom menyusi, menyu turi va jadvali;
  - Lavozim, Bo'lim.
- **Ta'sischilar:** Ko'rish, O'zgartirish
- **Abonement:** Ko'rish, O'zgartirish, O'chirish, Biriktirish, Summani o'zgartirish
- **Pul birligi / Tanga birligi:** olish, o'rnatish
- **Rejali xarajatlar, Xarajatlar rejasi:** ko'rish, tahrirlash (rejali xarajatlarni o'chirish ham)
- **SMS:** Avto SMS, SMS jo'natish, SMS shablonlar (qo'shish/o'zgartirish/o'chirish)
- **Akademik yil:** Tahrirlash, O'chirish, Yakunlash, Boshlash
- **Dars soatlari / Choraklar:** Ko'rish, O'zgartirish
- **Baholash tizimi**
- **Barcha band qilinganlarni ko'rish**

### Ombor (WMS)
- **Ko'rish / O'zgartirish / O'chirish:**
  - Omborlar, Kategoriyalar, Mahsulotlar, Yetkazib beruvchilar, Kirim, Byudjet;
  - Xarid so'rovlari, Inventarizatsiya (tuzatish va sessiya);
  - Kitoblar, Xona jihozlari, Retseptlar.
- **Ko'rish / O'zgartirish:** Chiqim, O'qilgan kitoblar, Ovqatlanish
- **Ko'rish:** Ombor tahlili

### Mini ilovalar
- Turniket, Moliya, Buyurtmalar analitikasi: Ko'rish

## Edunis uchun taklif

- Hozirgi qattiq rollar (ADMIN, TEACHER, FINANCE, PARENT, STUDENT) o'rniga xodimlar uchun **moslashuvchan rol + ruxsatlar** modeli.
- Ota-ona va o'quvchi rollari qattiq qoladi: ular o'z kabinetini ko'radi, ruxsatlar ular uchun sozlanmaydi.
- O'qituvchi va moderator — **xodim turi**:
  - qaysi fan va sinflarga dars berishi;
  - qaysi doirani ko'rishi.
- Rol nima qila olishini belgilaydi.
