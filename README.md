# 🏓 Stol Tennis 3D (Real Fizika, Super Udar & ITTF Qoidalari)

React, TypeScript, Vite, Three.js, Web Audio API, Firebase (Auth + Realtime Database) va WebRTC yordamida yaratilgan real-vaqt **3D** stol tennisi o'yini.

## Imkoniyatlar

- **3D Stol va Raketkalar (Three.js + GLB)**:
  - `public/models/ping-pong-table.glb`: stol tennisi stoli va to'ri
  - `public/models/tennis-racket.glb`: ikkala o'yinchi uchun animatsiyali 3D raketkalar
- **Sichqoncha bilan aniq zarba boshqaruvi**:
  - **Chap tugma**: Kuchli zarba (*udar*)
  - **O'ng tugma**: Astagina yumshoq qaytarish
  - **Hech nima bosilmasa**: to'p raketka yonidan o'tib ketadi
- **Super Udar tizimi**:
  - Har bir to'pga teginishda `+15%`, ochko olishda esa **2 barobar** (`+30%`) to'ladi
  - `100%` ga yetganda **`Space` ni bosib turib Sichqonchani bosish** orqali Super Udar amalga oshiriladi
- **Slow-Motion Kamera Replay**: har bir ochko olinganda to'p sekinlashadi va kamera to'p atrofida aylanadi
- **Haqiqiy ITTF qoidalari & Qur'a tashlash**:
  - O'yin boshlanishidan oldin kim birinchi uzatishi qur'a bilan aniqlanadi
  - 11 ochko (10:10 dan *Deuce* — 2 ochko farq), har 2 ochkoda (*Deuce*'da har 1 ochkoda) uzatish almashishi, *Let*, *Out* (ko'rinmas devor yo'q)
  - G'olib aniqlanganda **`<Ism> WIN!`** e'lon qilinadi
- **4 ta kamera burchagi**: `1-shaxs (First Person)`, `3-shaxs (O'yinchi)`, `Yon ko'rinish`, `Yuqori 3D`
- **To'p ovozlari (Web Audio API)**: kuchli/sekin/super zarba, stol sakrashi, to'r, qur'a, ochko va g'alaba fanfarasi

## O'rnatish va ishga tushirish

```bash
npm install
```

`.env.example` faylidan nusxa olib `.env.local` yarating va Firebase konfiguratsiyasini kiriting:

```bash
cp .env.example .env.local
```

Dasturni ishga tushirish:

```bash
npm run dev
```

Build va lint tekshiruvi:

```bash
npm run lint
npm run build
```
