# 🏓 Stol Tennis 3D (Real Fizika & ITTF Qoidalari)

React, TypeScript, Vite, Three.js, Web Audio API, Firebase (Auth + Realtime Database) va WebRTC yordamida yaratilgan real-vaqt **3D** stol tennisi o'yini.

## Imkoniyatlar

- **Haqiqiy 3D Modellar (Three.js + GLB)**:
  - `ping-pong-table.glb`: stol tennisi stoli va to'ri
  - `tennis-racket.glb`: o'yinchilar qo'lidagi 3D raketka
  - `bola-tennis.glb` va `girl-tennis.glb`: erkak va ayol o'yinchi qahramonlari
- **Qahramon tanlash**: o'yindan oldin har bir o'yinchi erkak yoki ayol qahramonni tanlaydi (ikkalasi bir xil jinsni tanlashi cheklangan)
- **Qur'a tashlash**: o'yin boshlanishida birinchi uzatuvchi tasodifiy qur'a orqali aniqlanadi
- **Haqiqiy 3D fizika va ITTF qoidalari**:
  - Gravitatsiya, to'r to'qnashuvi, stol sakrashi, yonlarda ko'rinmas devor yo'q (Out!)
  - Uzatishda avval o'z maydoniga, keyin raqib maydoniga tushish sharti va *Let* (to'rga tegsa qayta uzatish)
  - 11 ochkogacha o'yin, 10:10 dan *Deuce* (2 ochko farq), har 2 ochkoda (Deuce'da har 1 ochkoda) uzatish almashishi
- **4 ta kamera burchagi**: `1-shaxs (First Person)`, `3-shaxs (O'yinchi)`, `Yon ko'rinish`, `Yuqori 3D`
- **To'p ovozlari (Web Audio API)**: raketka zarbasi, stol sakrashi, to'r, qur'a va ochko tovushlari
- **60 FPS optimizatsiya**: soddalashtirilgan GLB modellar, keshlash va yengil soya hisobi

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
