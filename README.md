# 🏓 Stol Tennis (Online & Bot)

React, TypeScript, Vite, Firebase (Auth + Realtime Database) va WebRTC yordamida yaratilgan real-vaqt stol tennisi o'yini.

## Imkoniyatlar

- **Firebase Auth**: Email va parol orqali ro'yxatdan o'tish va kirish
- **Do'stni taklif qilish**: Email orqali boshqa o'yinchiga taklif yuborish, qabul qilish yoki rad etish
- **WebRTC P2P o'yin**: Firebase Realtime Database signaling orqali to'g'ridan-to'g'ri DataChannel ulanishi
- **1 kishilik mashq rejimi**: Botga qarshi yakka o'ynash
- **Boshqaruv**: `W` / `S`, `↑` / `↓` tugmalari yoki sichqoncha / sensorli ekran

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
