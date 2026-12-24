# AGRO-RESILIENCE — 3D Prototype Workbench & Simulasi Smart AutoGate

Web simulasi interaktif 3D (**Three.js + Vite**) dan purwarupa **Web App MVP** untuk naskah Gagasan Kreatif (GK) **Pilmapres Program Sarjana 2026** — *AGRO-RESILIENCE: Strategi Terpadu Pemulihan Sawah Tercemar Limbah Tekstil Melalui Komposit Biochar-Zeosilika dan Smart AutoGate Berbasis IoT di Rancaekek*.

- **Fokus SDGs:** **SDG 2** (Tanpa Kelaparan) & **SDG 12** (Konsumsi dan Produksi yang Bertanggung Jawab)
- **Skala Pilot Realistis:** Demplot `0,5 ha` (`0,25 ha` perlakuan + `0,25 ha` kontrol), `7 bulan`, anggaran `Rp27.000.000`
- **Teknologi:** `ESP32` · `TCS34725` (sensor warna ruang gelap) · `pH-4502C` · `TDS` · `Turbidity` · `Biochar-Zeosilika + Kitosan (55:40:5)`

## Fitur Utama

### 1. Mode `3D Alat` (`V1 Lapangan` & `V2 Demo Meja`)
- Viewport 3D interaktif dengan preset kamera (`Iso`, `Depan`, `Samping`, `Atas`, `Sensor`, `Filter`)
- Pilihan latar studio (`Studio Terang`, `Lab Gelap`, `Blueprint`)
- Kontrol **`Exploded` (`0–100%`)**, **`Lepas Casing` (X-Ray)**, **`Air`**, **`Rakit 1–8`**, **`Putar`**, **`Reset`**
- Klik part langsung atau lewat tab `Part`, `Peta Pin` (Zero-Conflict ADC1), `Kimia`, `Rakit & Spek`, dan `BOM`

### 2. Mode `Simulasi Web` (MVP Petani & DLH)
- **Monitor Live:** status `AMAN / WASPADA / BAHAYA`, kotak warna RGB/HEX `TCS34725`, slider bebas, dan acuan **PermenLHK P.16/2019**
- **Uji Skenario Cepat:** `Normal`, `Hujan` (tidak salah tutup!), `Waspada`, `Azo`, `Hitam` — tersinkronisasi langsung dengan pintu air & aliran air 3D
- **Kontrol & Log DLH:** preview alert Telegram, override manual (PIN demo: `1234`), grafik tren, log *midnight dumping* + **ekspor CSV**
- **Lab Filter (`Tim 3 Pemain`):** simulasi rasio `Biochar : Zeolit : Kitosan` (menunjukkan mengapa zeolit murni menolak zat warna anionik azo/reaktif)
- **Kalkulator Komposit:** neraca massa otomatis sekam padi → biochar (`~32%`) → zeolit → kitosan + estimasi biaya
- **Panduan Tani & Beras Sehat:** toggle **Bahasa Indonesia / Basa Sunda**

> *Catatan kejujuran ilmiah:* angka efektivitas adsorpsi pada tab `Lab Filter` merupakan model konseptual edukatif untuk menjelaskan mekanisme permukaan material, bukan hasil uji laboratorium final.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Build produksi (`dist/`):

```bash
npm run build
```

## Deploy Publik Gratis

- **Vercel:** hubungkan repo GitHub ini → framework preset `Vite` → build command `npm run build` → output directory `dist`.
- **GitHub Pages / Netlify:** dapat menggunakan output `dist/` langsung (`base: './'` sudah aktif di `vite.config.js`).
