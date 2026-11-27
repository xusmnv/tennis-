# 🏓 Stol Tennis 3D (Online & Bot)

React, TypeScript, Vite, Three.js, Firebase (Auth + Realtime Database) va WebRTC yordamida yaratilgan real-vaqt **3D** stol tennisi o'yini.

## Imkoniyatlar

- **3D Sahna (Three.js + GLB)**: Stol, to'r, soyalar, to'p trayektoriyasi va `public/models/tennis-racket.glb` haqiqiy 3D raketka modeli
- **3 ta kamera burchagi**: `3D O'yinchi`, `3D Yon ko'rinish`, `Yuqori 3D`
- **Firebase Auth**: Email va parol orqali ro'yxatdan o'tish va kirish
- **Do'stni taklif qilish**: Email orqali boshqa o'yinchiga taklif yuborish, qabul qilish yoki rad etish
- **WebRTC P2P o'yin**: Firebase Realtime Database signaling orqali to'g'ridan-to'g'ri DataChannel ulanishi
- **1 kishilik mashq rejimi**: Botga qarshi yakka 3D o'ynash
- **Boshqaruv**: Sichqoncha / sensorli ekran, `A` / `D`, `W` / `S` yoki `←` / `→` / `↑` / `↓`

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
