/**
 * Reference data for the demo school: names, subjects, curricula and lesson topics.
 * Everything here is fictional; names are common Uzbek names combined at random.
 */

export const MALE = ["Aziz", "Bekzod", "Javohir", "Jasur", "Sardor", "Shohruh", "Doniyor", "Islom", "Abdulloh", "Muhammadali", "Ibrohim", "Asadbek", "Sanjar", "Otabek", "Diyorbek", "Akmal", "Ulug‘bek", "Behruz", "Firdavs", "Mirjalol", "Kamron", "Temur", "Samandar", "Ozodbek", "Rustam", "Nodir", "Elyor", "Hasan", "Husan", "Amir", "Umar", "Yusuf", "Sherzod", "Bobur", "Jahongir", "Farrux", "Komil", "Lazizbek", "Mansur", "Nurbek", "Abbos", "Alibek", "Shahzod", "Zafar", "Muhammadyusuf"];
export const FEMALE = ["Madina", "Malika", "Mohinur", "Sevara", "Dilnoza", "Nilufar", "Zarina", "Shahzoda", "Gulnoza", "Kamola", "Mubina", "Sabina", "Robiya", "Oysha", "Maftuna", "Dildora", "Feruza", "Nigora", "Laylo", "Mohira", "Shaxnoza", "Zilola", "Asal", "Durdona", "Gulshoda", "Iroda", "Muslima", "Sarvinoz", "Hilola", "Yulduz", "Ruxshona", "Soliha", "Marjona", "Fotima", "Xadicha"];
export const FATHER = ["Anvar", "Bahodir", "Dilshod", "Farhod", "Ilhom", "Jamshid", "Kamoliddin", "Mansur", "Nodir", "Oybek", "Rustam", "Sherzod", "Shuhrat", "Ulug‘bek", "Zafar", "Alisher", "Botir", "Erkin", "Hamid", "Ravshan", "Sanjar", "Tohir", "Xurshid", "Akbar", "Murod", "Odil", "Qahramon", "Sobir", "G‘ayrat", "Azamat"];
export const MOTHER = ["Dilfuza", "Gulnora", "Feruza", "Nargiza", "Mohira", "Zulfiya", "Shoira", "Dilorom", "Barno", "Saodat", "Nodira", "Gulchehra", "Muxlisa", "Mavjuda", "Lola", "Malohat", "Umida", "Xurshida", "Yulduz", "Sayyora", "Dilbar", "Nasiba", "Mastura", "Ozoda", "Zebo"];
export const SURNAMES = ["Karimov", "Rahimov", "Yusupov", "Toshmatov", "Ergashev", "Abdullayev", "Xolmatov", "Nazarov", "Sobirov", "Qodirov", "Rasulov", "Usmonov", "Aliyev", "Hasanov", "Ismoilov", "Jo‘rayev", "Mirzayev", "Nurmatov", "Olimov", "Po‘latov", "Rustamov", "Saidov", "To‘xtayev", "Umarov", "Valiyev", "Xudoyberdiyev", "Yo‘ldoshev", "Zokirov", "Mahmudov", "Davronov", "Ahmedov", "Botirov", "G‘ofurov", "Hamidov", "Ibragimov", "Komilov", "Latipov", "Murodov", "Norqulov", "Shukurov", "Sultonov", "Tursunov", "Qosimov", "Bakirov", "Fayzullayev", "Raximov", "Eshmatov", "Mamatov", "Sharipov", "Jumayev"];
export const feminine = (s) => (s.endsWith("ov") || s.endsWith("ev") ? s + "a" : s);
export const STREETS = ["Amir Temur ko‘chasi", "Navoiy ko‘chasi", "Bobur ko‘chasi", "Mustaqillik ko‘chasi", "Bunyodkor shoh ko‘chasi", "Chilonzor 9-mavze", "Yunusobod 4-mavze", "Sergeli 7-mavze", "Olmazor ko‘chasi", "Beruniy ko‘chasi", "Farg‘ona yo‘li", "Qatortol ko‘chasi"];

export const SUBJECTS = [
  { key: "ona", name: "Ona tili", color: "#2563EB", seasonal: true },
  { key: "oqish", name: "O‘qish savodxonligi", color: "#0EA5E9", seasonal: false },
  { key: "adab", name: "Adabiyot", color: "#7C3AED", seasonal: false },
  { key: "mat", name: "Matematika", color: "#DC2626", seasonal: true },
  { key: "alg", name: "Algebra", color: "#E11D48", seasonal: true },
  { key: "geom", name: "Geometriya", color: "#F97316", seasonal: true },
  { key: "eng", name: "Ingliz tili", color: "#16A34A", seasonal: true },
  { key: "rus", name: "Rus tili", color: "#0891B2", seasonal: false },
  { key: "tabiiy", name: "Tabiiy fan", color: "#65A30D", seasonal: false },
  { key: "tarix", name: "Tarix", color: "#B45309", seasonal: true },
  { key: "geo", name: "Geografiya", color: "#0D9488", seasonal: false },
  { key: "bio", name: "Biologiya", color: "#15803D", seasonal: true },
  { key: "fiz", name: "Fizika", color: "#4F46E5", seasonal: true },
  { key: "kim", name: "Kimyo", color: "#9333EA", seasonal: true },
  { key: "info", name: "Informatika", color: "#0284C7", seasonal: false },
  { key: "tarb", name: "Tarbiya", color: "#DB2777", seasonal: false },
  { key: "pe", name: "Jismoniy tarbiya", color: "#EA580C", seasonal: false },
  { key: "mus", name: "Musiqa", color: "#C026D3", seasonal: false },
  { key: "art", name: "Tasviriy san’at", color: "#F59E0B", seasonal: false },
  { key: "tex", name: "Texnologiya", color: "#64748B", seasonal: false },
];

/** Weekly hours per subject by grade (5-day week). */
export function curriculum(grade) {
  if (grade === 1) return { ona: 5, oqish: 3, mat: 4, eng: 2, tabiiy: 1, tarb: 1, pe: 2, mus: 1, art: 1, tex: 1 };
  if (grade <= 4) return { ona: 5, oqish: 3, mat: 5, eng: 2, rus: 2, tabiiy: 1, tarb: 1, pe: 2, mus: 1, art: 1, tex: 1 };
  if (grade <= 6) return { ona: 4, adab: 2, mat: 5, eng: 3, rus: 2, tarix: 2, geo: grade === 5 ? 1 : 2, bio: grade === 5 ? 1 : 2, info: 1, tarb: 1, pe: 2, mus: 1, art: 1, tex: 1 };
  if (grade <= 9) return { ona: 3, adab: 2, alg: 3, geom: 2, eng: 3, rus: 2, tarix: 2, geo: 2, bio: 2, fiz: 2, kim: 2, info: 1, tarb: 1, pe: 2 };
  return { ona: 2, adab: 2, alg: 3, geom: 2, eng: 3, rus: 2, tarix: 2, geo: 1, bio: 2, fiz: 3, kim: 2, info: 2, tarb: 1, pe: 2 };
}

/**
 * Teaching staff. `pool` groups subjects one teacher covers; primary teachers each lead one class.
 * Gender only picks a realistic name.
 */
export const TEACHER_POOLS = [
  { pool: "primary", count: 8, subjects: ["ona", "oqish", "mat", "tabiiy", "tarb", "art", "tex"], gender: "F", title: "Boshlang‘ich sinf o‘qituvchisi" },
  { pool: "eng", count: 3, subjects: ["eng"], gender: "F", title: "Ingliz tili o‘qituvchisi" },
  { pool: "rus", count: 2, subjects: ["rus"], gender: "F", title: "Rus tili o‘qituvchisi" },
  { pool: "ona", count: 4, subjects: ["ona", "adab"], gender: "F", title: "Ona tili va adabiyot o‘qituvchisi" },
  { pool: "mat", count: 4, subjects: ["mat", "alg", "geom"], gender: "M", title: "Matematika o‘qituvchisi" },
  { pool: "tarix", count: 2, subjects: ["tarix", "tarb"], gender: "M", title: "Tarix o‘qituvchisi" },
  { pool: "geo", count: 1, subjects: ["geo"], gender: "F", title: "Geografiya o‘qituvchisi" },
  { pool: "bio", count: 1, subjects: ["bio"], gender: "F", title: "Biologiya o‘qituvchisi" },
  { pool: "fiz", count: 1, subjects: ["fiz"], gender: "M", title: "Fizika o‘qituvchisi" },
  { pool: "kim", count: 1, subjects: ["kim"], gender: "F", title: "Kimyo o‘qituvchisi" },
  { pool: "info", count: 1, subjects: ["info"], gender: "M", title: "Informatika o‘qituvchisi" },
  { pool: "pe", count: 2, subjects: ["pe"], gender: "M", title: "Jismoniy tarbiya o‘qituvchisi" },
  { pool: "mus", count: 1, subjects: ["mus"], gender: "F", title: "Musiqa o‘qituvchisi" },
  { pool: "art", count: 1, subjects: ["art", "tex"], gender: "M", title: "Tasviriy san’at va texnologiya o‘qituvchisi" },
];
/** In a class one teacher keeps these subject pairs together. */
export const SAME_TEACHER = [["ona", "adab"], ["alg", "geom"], ["tarix", "tarb"], ["art", "tex"]];

/** Bell schedule: 7 periods, long break after the 3rd. */
export const PERIODS = [["08:00", "08:45"], ["08:55", "09:40"], ["09:50", "10:35"], ["10:55", "11:40"], ["11:50", "12:35"], ["12:45", "13:30"], ["13:40", "14:25"]];

export const TOPICS = {
  ona: ["Ot va uning turlari", "Sifat. Sifat darajalari", "Son. Sanoq va tartib sonlar", "Olmosh", "Fe’l zamonlari", "Ravish", "Gap bo‘laklari", "Ega va kesim", "To‘ldiruvchi va aniqlovchi", "Hol", "Qo‘shma gaplar", "Imlo qoidalari", "Insho: Mening oilam", "Bayon yozish", "Nazorat diktanti", "Tinish belgilari", "So‘z yasalishi"],
  oqish: ["Alifbo: unli tovushlar", "Bo‘g‘in va so‘z", "Ertak o‘qish", "She’r yodlash", "Matn bilan ishlash", "Ifodali o‘qish", "Hikoya qahramonlari", "Rasm asosida hikoya tuzish", "Maqol va topishmoqlar"],
  adab: ["Xalq og‘zaki ijodi", "Alisher Navoiy hayoti va ijodi", "Boburnoma", "Abdulla Qodiriy. O‘tkan kunlar", "Cho‘lpon she’riyati", "G‘afur G‘ulom hikoyalari", "Erkin Vohidov she’rlari", "Ifodali o‘qish", "She’r yodlash", "Asar tahlili", "Insho"],
  mat: ["Natural sonlar", "Qo‘shish va ayirish", "Ko‘paytirish jadvali", "Bo‘lish", "Oddiy kasrlar", "O‘nli kasrlar", "Foizlar", "Tenglamalar", "Perimetr va yuza", "Masalalar yechish", "Nazorat ishi", "Burchaklar", "Koordinata nurlari"],
  alg: ["Ko‘phadlar", "Qisqa ko‘paytirish formulalari", "Chiziqli tenglama", "Tenglamalar sistemasi", "Kvadrat tenglama", "Viyet teoremasi", "Funksiya va grafik", "Tengsizliklar", "Arifmetik progressiya", "Nazorat ishi", "Kvadrat ildiz"],
  geom: ["Uchburchaklar", "Uchburchak tengligi alomatlari", "Parallel to‘g‘ri chiziqlar", "To‘rtburchaklar", "Pifagor teoremasi", "Aylana va doira", "Vektorlar", "Ko‘pburchak yuzasi", "Nazorat ishi", "O‘xshash uchburchaklar"],
  eng: ["Greetings and introductions", "My family", "Daily routine", "Present Simple", "Present Continuous", "Past Simple", "My school", "Food and drinks", "Travelling", "Future plans", "Reading: Famous people", "Vocabulary test", "Weather and seasons", "Hobbies"],
  rus: ["Алфавит и звуки", "Имя существительное", "Имя прилагательное", "Глагол", "Падежи", "Моя семья", "Мой город", "Диктант", "Чтение текста", "Времена года", "Развитие речи"],
  tabiiy: ["Yil fasllari", "O‘simliklar", "Hayvonlar", "Suv va havo", "Inson salomatligi", "Ona tabiatni asraymiz", "Kun va tun"],
  tarix: ["Qadimgi sivilizatsiyalar", "Buyuk ipak yo‘li", "Amir Temur davlati", "Temuriylar davri madaniyati", "Shayboniylar", "Xonliklar davri", "Mustaqillik yillari", "Tarixiy manbalar bilan ishlash", "Nazorat ishi", "Qadimgi Xorazm", "Somoniylar davlati"],
  geo: ["Yer va uning shakli", "Xarita va masshtab", "Litosfera", "Gidrosfera", "Atmosfera", "O‘zbekiston tabiati", "Aholi va migratsiya", "Iqlim mintaqalari", "Materiklar"],
  bio: ["Hujayra tuzilishi", "O‘simliklar dunyosi", "Fotosintez", "Hayvonlar sinflari", "Odam skeleti", "Qon aylanish tizimi", "Nafas olish", "Ekologiya asoslari", "Laboratoriya ishi", "Zamburug‘lar"],
  fiz: ["Mexanik harakat", "Tezlik va tezlanish", "Nyuton qonunlari", "Ish va quvvat", "Bosim", "Issiqlik hodisalari", "Elektr toki", "Om qonuni", "Laboratoriya ishi", "Masalalar yechish", "Yorug‘lik hodisalari"],
  kim: ["Moddalar va ularning xossalari", "Atom tuzilishi", "Davriy jadval", "Kimyoviy bog‘lanish", "Oksidlar", "Kislotalar", "Asoslar", "Tuzlar", "Amaliy mashg‘ulot", "Kimyoviy reaksiyalar"],
  info: ["Kompyuter qurilmalari", "Fayl va papkalar", "Matn muharriri", "Elektron jadvallar", "Algoritmlar", "Scratch dasturi", "Python: o‘zgaruvchilar", "Shartli operatorlar", "Sikllar", "Internet xavfsizligi"],
  tarb: ["Odob-axloq", "Vatanga muhabbat", "Oila qadriyatlari", "Do‘stlik", "Mehnatsevarlik", "Sog‘lom turmush tarzi", "Kitobxonlik", "Bag‘rikenglik"],
  pe: ["Yengil atletika: yugurish", "Uzunlikka sakrash", "Voleybol", "Basketbol", "Futbol", "Gimnastika", "Estafeta o‘yinlari", "Me’yorlarni topshirish"],
  mus: ["Musiqa tovushlari", "Xalq qo‘shiqlari", "Maqom san’ati", "Cholg‘u asboblari", "Qo‘shiq kuylash", "Ritm va temp"],
  art: ["Natyurmort", "Manzara chizish", "Ranglar uyg‘unligi", "Portret", "Milliy naqshlar", "Applikatsiya"],
  tex: ["Qog‘oz bilan ishlash", "Yog‘och buyumlar", "Tikuvchilik asoslari", "Loyiha ishi", "Xavfsizlik qoidalari"],
};
export const HOMEWORK = ["Darslikdagi {n}-mashq", "{n}–{m}-betlarni o‘qish", "Mavzu bo‘yicha savollarga javob yozish", "{n}- va {m}-masalalar", "Yangi so‘zlarni yodlash", "Mavzu bo‘yicha konspekt", "Ish daftaridagi {n}-topshiriq", "Takrorlash: {n}-mavzu"];

/** School calendar 2026–2027 (public holidays and the autumn break have no lessons). */
export const YEAR = { name: "2026-2027", startsOn: "2026-09-02", endsOn: "2027-05-25" };
export const TERMS = [
  { startsOn: "2026-09-02", endsOn: "2026-11-07" },
  { startsOn: "2026-11-08", endsOn: "2027-01-12" },
  { startsOn: "2027-01-13", endsOn: "2027-03-19" },
  { startsOn: "2027-03-20", endsOn: "2027-05-25" },
];
export const HOLIDAYS = new Set(["2026-10-01", "2026-12-08"]);
export const BREAKS = [["2026-11-02", "2026-11-07"]];

export const FEES = (grade) => (grade <= 4 ? 1_500_000 : grade <= 9 ? 1_800_000 : 2_000_000);
