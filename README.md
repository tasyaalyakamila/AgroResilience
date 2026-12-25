# AgroResilience

Interactive 3D prototype and farmer phone simulation for textile wastewater mitigation along the Cikijing River in Rancaekek, West Java.

## Live Demo
Deployed from `main` via GitHub Actions (`.github/workflows/deploy.yml`).
In GitHub: open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.

## Features
- **Pendahuluan / Overview:** Schematic clickable map of the >1,200 ha affected Rancaekek area, area scale bars (`>1,200 ha`, `50 ha`, `0.5 ha`), yield comparison (`6 t/ha` vs `2–3.5 t/ha`), and method comparison table.
- **Cara Kerja / How It Works:** Concise 5-step flow with jump-to-3D buttons, an interactive material toggle (`Biochar`, `Zeolite`, `Chitosan`), and a short wired-vs-wireless sensor note.
- **Pengolahan / Husk Process:** Toggle between the **Village Route** (rice husk → silica-rich biochar blended with natural zeolite and chitosan) and the **Campus Lab Route** (rice husk ash → sodium silicate → synthetic zeolite), an interactive 3-layer filter tank cross-section, and a batch calculator.
- **3D Alat / 3D Model (`V1 Lapangan` & `V2 Demo Meja`):** Screened trash rack with drifting debris (`Sampah` / `Bersihkan`), bypass sampling bay connected directly to the river with PVC pipes, ball valves, live colored sample water, and conduit cable to the IP65 ESP32 box, 3-layer filter (`55:40:5`), extended carrier channel with concrete splitter box, dual `0.5 ha` plots, rain streaks in `Hujan` mode, `Exploded`, `Lepas Casing`, and `Rakit 1–8`.
- **Simulasi Web / Web Simulation:** Smartphone mockup representing the farmer app (`Monitor`, `Log`, `Filter`, `Hitung`, `Panduan`) synced live with the 3D gate, manual sliders, PIN `1234` override, trend chart, CSV export, and composite calculator.
- **Audio Engine (`src/audio.js`):** Offline Web Audio API river flow, rain patter, light breeze, gate motor sound, trash-rack splash, and active-piezo buzzer loop (`~2.38 kHz`) during `BAHAYA` / `DANGER`.
- **Languages:** `ID | EN` across the app, plus Sundanese (`SU`) inside the farmer guide.

## Run Locally

```bash
npm install
npm run dev
```

Build production bundle (`dist/`):

```bash
npm run build
```
