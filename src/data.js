// Data terpusat AGRO-RESILIENCE (Pilmapres 2026)
// Selaras naskah: SDG 2 & SDG 12 | 7 bulan | 0,5 ha | Rp27 jt | Biochar-Zeosilika 55:40:5 + Kitosan

export const VERSIONS = {
  v1: {
    id: 'v1',
    label: 'V1 · Smart AutoGate Lapangan (0,5 ha)',
    short: 'V1 Lapangan',
    budgetLabel: 'Rp6,5 Juta / unit alat · Total pilot Rp27 Juta',
    desc: 'Versi saluran irigasi tersier Rancaekek dengan pintu geser baja, linear actuator 12V, panel surya 30–50 Wp, ruang gelap optik, bak filter cartridge Biochar-Zeosilika, dan demplot sawah 0,5 ha.',
  },
  v2: {
    id: 'v2',
    label: 'V2 · Prototipe Meja (Demo Pilmapres)',
    short: 'V2 Demo Meja',
    budgetLabel: 'Rp1,52 – 1,95 Juta (skala maket)',
    desc: 'Versi maket akrilik & PVC bening untuk peragaan langsung di depan juri Pilmapres: tuang gelas air hujan berlumpur vs air berwarna pekat, lihat servo MG996R menutup pintu dan filter menjernihkan air.',
  },
};

export const PART_GROUPS = [
  'Struktur Saluran & Pintu',
  'Inti Kontrol & Daya',
  'Ruang Optik & 4 Sensor',
  'Filter Biochar-Zeosilika',
  'Demplot Sawah 0,5 ha',
];

export const PARTS = [
  // 1. Struktur Saluran & Pintu
  { id: 'canal_base', code: 'S01', name: 'Saluran Irigasi Tersier / Maket', group: 'Struktur Saluran & Pintu',
    dims: '600 × 120 × 85 cm (V1) | 60 × 14 × 14 cm (V2)', zone: 'X −3,4 s.d. +2,8', pin: 'Mekanik (non-listrik)',
    price: 'Swadaya / Akrilik Rp500rb', xray: false, step: 1, explode: [0, -0.7, 0],
    desc: 'Alur masuk air dari Sungai Cikijing melewati saringan sampah, sensor bypass, pintu air, hingga bak filter dan demplot.' },
  { id: 'trash_rack', code: 'S02', name: 'Saringan Sampah (Trash Rack)', group: 'Struktur Saluran & Pintu',
    dims: 'Kisi stainless 10 mm · miring 60°', zone: 'Hulu X −2,35', pin: 'Mekanik',
    price: 'Rp300.000 (V1)', xray: false, step: 2, explode: [-0.9, 0.5, 0],
    desc: 'Menahan plastik, daun, dan ranting sebelum masuk ruang sensor bypass agar probe pH/TDS dan sensor warna tidak tersumbat.' },
  { id: 'gate_frame', code: 'S03', name: 'Rangka Pintu Air & Rel Pemandu', group: 'Struktur Saluran & Pintu',
    dims: 'Besi siku galvanis / akrilik', zone: 'X −0,45', pin: 'Limit Switch GPIO 27/14',
    price: 'Rp900.000 (V1)', xray: false, step: 3, explode: [0, 0.65, 0],
    desc: 'Menjaga gerakan daun pintu tetap presisi dan rapat saat menutup otomatis. Dilengkapi sakelar batas atas-bawah.' },
  { id: 'sluice_gate', code: 'S04', name: 'Daun Pintu Air Otomatis', group: 'Struktur Saluran & Pintu',
    dims: 'Plat 5 mm + karet seal EPDM', zone: 'X −0,45 · gerak vertikal', pin: 'Aktuator 12V / Servo',
    price: 'Rp450.000 (V1)', xray: false, step: 3, explode: [0, 0.9, 0.3],
    desc: 'Turun menutup rapat dalam ≤15 detik saat Skor Risiko ≥3 terkonfirmasi 2× baca berturut-turut, memutus aliran limbah malam hari.' },
  { id: 'actuator', code: 'S05', name: 'Linear Actuator 12V / Servo MG996R', group: 'Struktur Saluran & Pintu',
    dims: 'Stroke 30 cm · self-locking (V1)', zone: 'Atas pintu Y +1,5', pin: 'Driver L298N → GPIO 25/26',
    price: 'Rp550rb (V1) / Rp120rb (V2)', xray: false, step: 4, explode: [0, 1.5, 0],
    desc: 'Penggerak pintu air hemat daya. Fitur self-locking menahan posisi pintu tetap tertutup tanpa menyedot baterai terus-menerus.' },

  // 2. Inti Kontrol & Daya
  { id: 'solar_pole', code: 'D01', name: 'Tiang Penyangga Panel Surya', group: 'Inti Kontrol & Daya',
    dims: 'Pipa galvanis 2" · tinggi 2,2 m', zone: 'Sisi saluran Z −1,15', pin: 'Mekanik',
    price: 'Rp350.000 (V1)', xray: false, step: 4, explode: [0, 0.2, -1.0],
    desc: 'Menopang panel surya miring 15° menghadap utara/lintas matahari serta menjaga boks kontrol aman dari luapan air hujan.' },
  { id: 'solar_panel', code: 'D02', name: 'Panel Surya 30–50 Wp (10 Wp V2)', group: 'Inti Kontrol & Daya',
    dims: '54 × 67 cm monokristalin', zone: 'Puncak tiang Y +2,4', pin: 'SCC → Baterai 12V',
    price: 'Rp320rb (V1) / Rp200rb (V2)', xray: false, step: 5, explode: [0, 1.6, -1.1],
    desc: 'Sumber energi mandiri di area persawahan tanpa jaringan listrik PLN, menjaga pemantauan midnight dumping 24 jam penuh.' },
  { id: 'ctrl_box', code: 'D03', name: 'Boks Enklosur IP65', group: 'Inti Kontrol & Daya',
    dims: '30 × 22 × 14 cm tahan hujan', zone: 'Tiang Y +1,25 · Z −1,0', pin: 'Proteksi hujan & lumpur',
    price: 'Rp250.000', xray: true, step: 5, explode: [0, 0.4, -1.35],
    desc: 'Melindungi ESP32, modem 4G, dan baterai dari cipratan air, debu, serta serangga. Disembunyikan saat mode Lepas Casing.' },
  { id: 'ctrl_lid', code: 'D04', name: 'Tutup Boks Transparan + Seal', group: 'Inti Kontrol & Daya',
    dims: 'Polikarbonat 3 mm + gasket karet', zone: 'Depan boks kontrol', pin: 'Akses OLED & sakelar',
    price: 'Termasuk boks IP65', xray: true, step: 8, explode: [0, 0.45, -1.95],
    desc: 'Memungkinkan petani mengecek layar OLED dan lampu status langsung tanpa membuka segel tahan air boks kontrol.' },
  { id: 'esp32_pcb', code: 'D05', name: 'ESP32 DevKit V1 & PCB Zero-Conflict', group: 'Inti Kontrol & Daya',
    dims: '54 × 28 mm · Wi-Fi + UART + I2C', zone: 'Dalam boks kontrol', pin: 'Otak Skor Risiko 0–4',
    price: 'Rp80.000', xray: false, step: 6, explode: [-0.2, 0.45, -1.1],
    desc: 'Memproses 4 sensor (semua analog di ADC1 agar bebas konflik Wi-Fi), menjalankan konfirmasi 2× baca, dan menggerakkan aktuator.' },
  { id: 'battery', code: 'D06', name: 'Baterai LiFePO₄ / Aki 12V + SCC', group: 'Inti Kontrol & Daya',
    dims: '12V 20 Ah · tahan 3 hari mendung', zone: 'Dasar dalam boks', pin: 'Buck LM2596 → 5,0V',
    price: 'Rp950.000 (V1)', xray: false, step: 6, explode: [0.3, 0.1, -1.1],
    desc: 'Menyimpan daya surya agar sistem aktif sepanjang malam (terutama pukul 22.00–04.00) saat praktik midnight dumping kerap terjadi.' },
  { id: 'modem_4g', code: 'D07', name: 'Modem 4G LTE / Gateway LoRa', group: 'Inti Kontrol & Daya',
    dims: 'SIM7600E + antena eksternal', zone: 'Sisi atas boks', pin: 'UART2 GPIO 16 / 17',
    price: 'Rp550.000 (V1)', xray: false, step: 6, explode: [0.55, 0.85, -1.1],
    desc: 'Mengirim notifikasi & log bukti kualitas air ke aplikasi petani/DLH dari sawah tanpa Wi-Fi. Lebih aman dari 2G yang mulai terbatas.' },
  { id: 'oled_screen', code: 'D08', name: 'Layar OLED 0,96" (Live Status)', group: 'Inti Kontrol & Daya',
    dims: 'I2C 128×64 px · alamat 0x3C', zone: 'Panel depan boks', pin: 'I2C GPIO 21 (SDA) / 22 (SCL)',
    price: 'Rp45.000', xray: false, step: 7, explode: [-0.15, 0.5, -1.55],
    desc: 'Menampilkan pH, TDS, skor risiko, dan status pintu (OPEN/CLOSED) langsung di lokasi — teks pada model 3D ini ikut berubah live!' },
  { id: 'beacon_led', code: 'D09', name: 'Lampu Status RGB & Buzzer + Override', group: 'Inti Kontrol & Daya',
    dims: 'Hijau / Kuning / Merah berkedip', zone: 'Puncak boks + sisi bawah', pin: 'GPIO 18 / 19 / 23',
    price: 'Rp30.000', xray: false, step: 7, explode: [-0.35, 1.0, -1.05],
    desc: 'Memberi peringatan lokal saat ada limbah pekat. Di bawah boks terpasang sakelar manual override agar petani tetap memegang kendali.' },

  // 3. Ruang Optik & 4 Sensor
  { id: 'optical_shell', code: 'O01', name: 'Ruang Bypass Gelap (Optical Chamber)', group: 'Ruang Optik & 4 Sensor',
    dims: 'Pipa PVC gelap + jendela akrilik 2,5 cm', zone: 'Sisi depan hulu X −1,45', pin: 'Clean-out cap bilas 2 mnt/mgg',
    price: 'Rp180.000', xray: true, step: 5, explode: [-0.25, 0.35, 1.15],
    desc: 'Menjaga sensor warna gelap total dari sinar matahari maupun gelap malam sehingga bacaan RGB tetap stabil jam 12 siang maupun jam 2 pagi.' },
  { id: 'sensor_tcs', code: 'O02', name: 'Sensor Warna RGB TCS34725 + LED Putih', group: 'Ruang Optik & 4 Sensor',
    dims: '20 × 20 mm · RGB + Clear + IR filter', zone: 'Dalam ruang optik', pin: 'I2C GPIO 21/22 (0x29)',
    price: 'Rp85.000', xray: false, step: 7, explode: [-0.25, 0.55, 1.4],
    desc: 'Mendeteksi lonjakan warna sintetis tekstil (merah, biru, ungu, atau hitam pekat) & menghitung ΔE terhadap baseline air normal/lumpur.' },
  { id: 'sensor_ph', code: 'O03', name: 'Probe pH + Modul pH-4502C', group: 'Ruang Optik & 4 Sensor',
    dims: 'Konektor BNC · rentang pH 0–14', zone: 'Ruang bypass X −1,22', pin: 'ADC1 GPIO 34 (+ pembagi tegangan)',
    price: 'Rp200.000', xray: false, step: 7, explode: [-0.05, 0.9, 0.95],
    desc: 'Mendeteksi lonjakan keasaman/kebasaan khas proses pencelupan kain. Keluar rentang 6,0–8,5 memberi skor +1; <5,5 atau >9,0 memberi +2.' },
  { id: 'sensor_tds', code: 'O04', name: 'Sensor TDS / EC (Garam & Zat Terlarut)', group: 'Ruang Optik & 4 Sensor',
    dims: 'Probe 2-pin tahan karat', zone: 'Ruang bypass X −1,68', pin: 'ADC1 GPIO 35',
    price: 'Rp110.000', xray: false, step: 7, explode: [-0.55, 0.9, 0.95],
    desc: 'Mengukur lonjakan garam dan zat kimia terlarut pencelupan tekstil. Air hujan justru mengencerkan TDS, sedangkan limbah menaikkannya!' },
  { id: 'sensor_turb', code: 'O05', name: 'Sensor Kekeruhan (Turbidity)', group: 'Ruang Optik & 4 Sensor',
    dims: 'Modul analog inframerah', zone: 'Ruang bypass X −1,45', pin: 'ADC1 GPIO 32',
    price: 'Rp150.000', xray: false, step: 7, explode: [-0.25, 1.15, 0.9],
    desc: 'Berperan sebagai PENGUAT (+1 poin) saja — tidak bisa menutup pintu sendirian agar hujan berlumpur tidak memicu salah tutup.' },

  // 4. Filter Biochar-Zeosilika
  { id: 'filter_housing', code: 'F01', name: 'Bak Filter Cartridge Saluran', group: 'Filter Biochar-Zeosilika',
    dims: '100 × 80 × 70 cm (V1) | Kolom Ø8 cm (V2)', zone: 'Hilir pintu X +0,85', pin: 'Mekanik modular',
    price: 'Rp850.000 (V1)', xray: true, step: 4, explode: [0.5, 0.2, 0.75],
    desc: 'Jaring pengaman kedua setelah Smart AutoGate: kantong filter mudah diangkat ketika jenuh dan TIDAK dibuang balik ke sawah.' },
  { id: 'layer_biochar', code: 'F02', name: 'Lapisan 1: Biochar Sekam Padi (55%)', group: 'Filter Biochar-Zeosilika',
    dims: 'SiO₂ alami 35–45% · pori karbon', zone: 'Hulu bak filter', pin: 'Pirolisis 400–500 °C',
    price: '±Rp2.500/kg produksi desa', xray: false, step: 8, explode: [0.25, 0.55, 0.35],
    desc: 'Menjebak zat warna lewat pori & interaksi π–π, sekaligus mendonorkan elektron untuk mereduksi Cr(VI) beracun → Cr(III) jinak.' },
  { id: 'layer_zeolite', code: 'F03', name: 'Lapisan 2: Zeolit Alam Jabar (40%)', group: 'Filter Biochar-Zeosilika',
    dims: 'Granul 1–2 mm · aktivasi sitrat/NaCl', zone: 'Tengah bak filter', pin: 'Tukar ion Na⁺/Ca²⁺',
    price: '±Rp3.000/kg', xray: false, step: 8, explode: [0.6, 0.8, 0.35],
    desc: 'Kandang kristal bermuatan negatif (−) yang sangat kuat menangkap logam berat kationik (Pb²⁺, Cr³⁺) dan zat warna kationik (+).' },
  { id: 'layer_chitosan', code: 'F04', name: 'Lapisan 3: Booster Kitosan (5%)', group: 'Filter Biochar-Zeosilika',
    dims: 'Gugus −NH₃⁺ (cuka makan 1–2%)', zone: 'Hilir bak filter', pin: 'Magnet muatan (+)',
    price: '±Rp1.500 per porsi lapis', xray: false, step: 8, explode: [0.95, 1.05, 0.35],
    desc: 'Menangkap zat warna anionik (azo/reaktif bermuatan −) dan Cr(VI) (−) yang cenderung ditolak oleh zeolit/silika murni.' },

  // 5. Demplot Sawah 0,5 ha
  { id: 'paddy_plot', code: 'L01', name: 'Demplot Sawah 0,5 ha (Perlakuan + Kontrol)', group: 'Demplot Sawah 0,5 ha',
    dims: '0,25 ha perlakuan + 0,25 ha kontrol', zone: 'Hilir saluran X +2,45', pin: 'Dosis 2–3 ton/ha (7 bulan)',
    price: 'Rp4.500.000 operasional', xray: false, step: 8, explode: [1.55, -0.35, 0],
    desc: 'Perbandingan ilmiah jujur dalam 1 musim tanam (±115–120 HST): mengukur selisih hasil panen & residu logam berat gabah.' },
];

export const PINOUT_ROWS = [
  { mod: 'Sensor Warna TCS34725', cat: 'I2C', vcc: '3.3V / GND', sig: 'SDA→GPIO 21 · SCL→GPIO 22 (0x29)', note: 'Dalam ruang gelap + LED putih' },
  { mod: 'Layar OLED SSD1306 0,96"', cat: 'I2C', vcc: '3.3V / GND', sig: 'SDA→GPIO 21 · SCL→GPIO 22 (0x3C)', note: 'Berbagi bus I2C (beda alamat)' },
  { mod: 'Modul pH-4502C + Probe', cat: 'ADC1', vcc: '5.0V / GND', sig: 'Po → Pembagi 10k/20kΩ → GPIO 34', note: 'Aman saat Wi-Fi aktif (input-only)' },
  { mod: 'Sensor TDS Analog', cat: 'ADC1', vcc: '3.3V / GND', sig: 'Signal → GPIO 35', note: 'Kalibrasi K dengan larutan 1413 µS/cm' },
  { mod: 'Sensor Turbidity Analog', cat: 'ADC1', vcc: '5.0V / GND', sig: 'Signal → Pembagi → GPIO 32', note: 'Hanya penguat (+1 skor)' },
  { mod: 'Driver Aktuator L298N / BTS7960', cat: 'Kontrol', vcc: '12V Baterai', sig: 'IN1→GPIO 25 · IN2→GPIO 26 · ENA→PWM', note: 'Servo V2 pakai GPIO 25' },
  { mod: 'Limit Switch Atas / Bawah', cat: 'Kontrol', vcc: 'GND (Pull-up)', sig: 'GPIO 27 (Atas) · GPIO 14 (Bawah)', note: 'Hentikan motor saat pintu rapat' },
  { mod: 'Sakelar Manual Override', cat: 'Kontrol', vcc: 'GND (Pull-up)', sig: 'GPIO 33 (ADC1/DI) & GPIO 13', note: 'Kendali penuh petani (fail-safe)' },
  { mod: 'LED RGB Status + Buzzer', cat: 'Kontrol', vcc: '3.3V / GND', sig: 'R→18 · Y→19 · G→23 · Buzzer→4', note: 'Indikator visual/bunyi di lokasi' },
  { mod: 'Modem 4G LTE SIM7600E', cat: 'UART', vcc: '4.0V Buck / GND', sig: 'TX→GPIO 16 (RX2) · RX→GPIO 17 (TX2)', note: 'Lebih andal dari 2G di sawah' },
  { mod: 'Panel Surya + SCC + LiFePO₄', cat: 'Daya', vcc: '12V 20Ah', sig: 'LM2596 → 5.05V rail stabil', note: 'Star-Ground cegah noise bacaan pH' },
];

export const ASSEMBLY_STEPS = [
  { step: 1, title: 'Siapkan Saluran & Pondasi', desc: 'Bangun alur saluran irigasi tersier (atau maket akrilik bening V2) dengan dasar datar dan bebas kebocoran samping.' },
  { step: 2, title: 'Pasang Trash Rack di Hulu', desc: 'Letakkan kisi saringan sampah miring 60° di depan cabang ruang sensor untuk menahan plastik, daun, dan lumpur kasar.' },
  { step: 3, title: 'Rakit Rangka & Daun Pintu Air', desc: 'Pasang rel pemandu kiri-kanan dan daun pintu berlapis karet EPDM. Pastikan bisa naik-turun lancar tanpa tersangkut.' },
  { step: 4, title: 'Pasang Aktuator, Tiang & Bak Filter', desc: 'Hubungkan linear actuator 12V (atau servo MG996R) ke daun pintu, dirikan tiang surya, dan letakkan rangka bak filter di hilir.' },
  { step: 5, title: 'Pasang Panel Surya, Boks IP65 & Ruang Optik', desc: 'Kencangkan panel surya miring 15°, pasang boks IP65 jauh dari muka air, dan kaitkan pipa bypass gelap di sisi hulu.' },
  { step: 6, title: 'Masukkan ESP32, Baterai & Modem 4G', desc: 'Setel output LM2596 ke 5,05V dulu sebelum menancapkan ESP32! Sambungkan baterai 12V dan modem 4G LTE dengan Star-Ground.' },
  { step: 7, title: 'Kalibrasi 4 Sensor, OLED & LED Status', desc: 'Pasang TCS34725 + LED putih di ruang gelap, probe pH (buf 4,0/7,0), TDS, turbidity, OLED 0,96", dan buzzer peringatan.' },
  { step: 8, title: 'Isi 3 Lapis Filter & Uji Skenario Air', desc: 'Masukkan Biochar (55%) → Zeolit (40%) → Kitosan (5%) dalam kantong modular. Tutup boks dan uji: Hujan vs Limbah Azo!' },
];

export const SCENARIOS = {
  normal: {
    id: 'normal', label: 'Normal (Siang Cerah)', time: '10:30 WIB',
    pH: 7.1, tds: 210, turbidity: 12, rgb: [204, 232, 236], clear: 228, deltaE: 4,
    note: 'Air irigasi Sungai Cikijing dalam kondisi baseline aman.',
  },
  rain: {
    id: 'rain', label: 'Hujan Berlumpur', time: '16:45 WIB',
    pH: 6.8, tds: 185, turbidity: 145, rgb: [154, 123, 86], clear: 118, deltaE: 24,
    note: 'Air keruh cokelat akibat tanah hujan, tapi TDS turun & pH normal → TIDAK salah tutup!',
  },
  watch: {
    id: 'watch', label: 'Waspada Awal', time: '21:15 WIB',
    pH: 8.8, tds: 390, turbidity: 62, rgb: [110, 148, 178], clear: 142, deltaE: 42,
    note: 'Terdeteksi perubahan pH & warna ringan; kirim notifikasi kuning + cek ulang 30 dtk.',
  },
  azo: {
    id: 'azo', label: 'Limbah Azo Merah', time: '02:14 WIB',
    pH: 10.4, tds: 980, turbidity: 182, rgb: [168, 28, 48], clear: 48, deltaE: 84,
    note: 'Dugaan midnight dumping pencelupan azo! Skor ≥3 → pintu menutup otomatis + log DLH.',
  },
  black: {
    id: 'black', label: 'Limbah Hitam Pekat', time: '01:38 WIB',
    pH: 4.9, tds: 1240, turbidity: 240, rgb: [34, 30, 58], clear: 18, deltaE: 96,
    note: 'Air berubah hitam pekat & sangat asam (<5,5)! Nilai Clear anjlok drastis → DARURAT!',
  },
};

export const PERMENLHK_LIMITS = [
  { key: 'pH', label: 'pH (Derajat Keasaman)', limit: '6,0 – 9,0', unit: '' },
  { key: 'color', label: 'Warna (True Color)', limit: '≤ 200', unit: 'Pt-Co' },
  { key: 'cr', label: 'Krom Total (Cr)', limit: '≤ 1,0', unit: 'mg/L' },
  { key: 'tss', label: 'TSS (Padatan Tersuspensi)', limit: '≤ 50', unit: 'mg/L' },
  { key: 'cod', label: 'COD (Organik / Zat Warna)', limit: '≤ 150', unit: 'mg/L' },
];

export const INITIAL_LOGS = [
  { time: '01:38 WIB', date: '18 Okt 2026', type: 'BAHAYA', desc: 'Hitam pekat (pH 4,9 · TDS 1240 · ΔE 96)', hex: '#221E3A', score: 6, dur: '42 mnt', action: 'Tutup Otomatis + Log DLH' },
  { time: '21:15 WIB', date: '14 Okt 2026', type: 'WASPADA', desc: 'pH basa ringan (pH 8,8 · TDS 390 · ΔE 42)', hex: '#6E94B2', score: 2, dur: '6 mnt', action: 'Alert Kuning (Cek Ulang)' },
  { time: '16:45 WIB', date: '11 Okt 2026', type: 'AMAN', desc: 'Hujan deras berlumpur (pH 6,8 · TDS 185 · Turb 145)', hex: '#9A7B56', score: 1, dur: '—', action: 'Tetap Terbuka (Anti False Alarm)' },
];

export const GUIDE_TEXT = {
  id: {
    title: 'Panduan Ringkas Petani & Mitra Cai',
    subtitle: 'Bahasa sederhana untuk operasional harian demplot 0,5 ha',
    steps: [
      { n: '1', t: 'Jangan Bakar Sekam Terbuka', d: 'Masukkan sekam kering ke tungku drum tertutup (400–500 °C, 1–2 jam) supaya jadi arang hitam berpori (biochar), bukan abu putih.' },
      { n: '2', t: 'Aktivasi Hijau Zeolit', d: 'Rendam zeolit 1–2 mm dalam air panas + asam sitrat ringan / garam dapur, lalu bilas sampai air netral dan jemur.' },
      { n: '3', t: 'Bilas Sensor 2 Menit/Minggu', d: 'Putar tutup pipa bypass (clean-out cap), siram lumpur yang menempel dengan air bersih, lap lembut kaca sensor warna.' },
      { n: '4', t: 'Filter Jenuh Jangan Dibuang ke Sawah', d: 'Kantong filter yang penuh logam berat harus dikeringkan lalu disimpan terkendali untuk stabilisasi atau diserahkan lewat DLH.' },
    ],
    riceTitle: 'Transparansi Keamanan Beras Demplot 0,5 ha',
    riceRows: [
      ['Petak Perlakuan (0,25 ha)', 'Biochar-Zeosilika 2–3 ton/ha + Smart AutoGate', 'Target: residu ↓ 30–50% vs kontrol'],
      ['Petak Kontrol (0,25 ha)', 'Tanpa komposit (pembanding ilmiah jujur)', 'Standar uji: SSA lab UPI & SNI/PSAT'],
      ['Kaitan SDG Fokus', 'SDG 2 (Pangan Aman) & SDG 12 (Limbah Sirkular)', 'Tanpa melebihi target 2 SDGs'],
    ],
  },
  su: {
    title: 'Pituduh Ringkes Patani & Mitra Cai',
    subtitle: 'Basa Sunda anu gampang dipahami pikeun perawatan sapopoé',
    steps: [
      { n: '1', t: 'Ulah Ngaduruk Sekam di Tempat Terbuka', d: 'Lebetkeun sekam garing kana tungku drum tertutup (400–500 °C) supados jadi areng hideung (biochar) anu tiasa nangkep warna limbah.' },
      { n: '2', t: 'Ngumbah & Ngaktipkeun Zeolit', d: 'Keueum zeolit 1–2 mm dina cai haneut + uyah dapur atanapi asam sitrat, kumbah dugi ka nétral, teras poé dugi ka garing.' },
      { n: '3', t: 'Bersihkeun Sensor 2 Menit Saminggu Sakali', d: 'Buka tutup pipa bypass, semprot leutak ku cai beresih, teras lap lalaunan kaca sensor warna supados bacaanana tetep akurat.' },
      { n: '4', t: 'Filter Anu Geus Pinuh Ulah Dipiceun ka Sawah', d: 'Karung filter anu geus pinuh ku logam beurat kedah digaringkeun teras diserahkeun ka pengolah limbah ngaliwatan DLH.' },
    ],
    riceTitle: 'Transparansi Kasalametan Béas Demplot 0,5 ha',
    riceRows: [
      ['Pétak Perlakuan (0,25 ha)', 'Biochar-Zeosilika 2–3 ton/ha + Smart AutoGate', 'Targét: résidu ↓ 30–50% ti kontrol'],
      ['Pétak Kontrol (0,25 ha)', 'Teu nganggo komposit (pambanding jujur)', 'Uji lab UPI & standar SNI/PSAT'],
      ['Fokus SDG', 'SDG 2 (Pangan Aman) & SDG 12 (Limbah Sirkular)', 'Fokus mung 2 poin SDGs'],
    ],
  },
};

export const BOM_DATA = [
  { name: 'ESP32 DevKit V1', v1: 'Rp80.000', v2: 'Rp80.000', fn: 'Otak Wi-Fi & skor risiko' },
  { name: 'Sensor warna TCS34725', v1: 'Rp85.000', v2: 'Rp85.000', fn: 'RGB + Clear di ruang gelap' },
  { name: 'Modul pH-4502C + probe', v1: 'Rp200.000', v2: 'Rp200.000', fn: 'Pantau pH pencelupan' },
  { name: 'Sensor TDS analog', v1: 'Rp110.000', v2: 'Rp110.000', fn: 'Garam & zat terlarut' },
  { name: 'Sensor Turbidity', v1: 'Rp150.000', v2: 'Rp150.000', fn: 'Penguat (bukan pemicu tunggal)' },
  { name: 'Linear Actuator / Servo MG996R', v1: 'Rp550.000', v2: 'Rp120–300rb', fn: 'Penggerak pintu air' },
  { name: 'Panel surya + baterai + SCC', v1: 'Rp1.270.000', v2: 'Rp200.000', fn: 'Energi mandiri 24/7' },
  { name: 'Modem 4G LTE (SIM7600E)', v1: 'Rp550.000', v2: 'Opsional', fn: 'Kirim alert sawah tanpa Wi-Fi' },
  { name: 'OLED 0,96" + LED + Buzzer', v1: 'Rp75.000', v2: 'Rp75.000', fn: 'Indikator lokal & alarm' },
  { name: 'Rangka, boks IP65, pipa & filter', v1: 'Rp3.430.000', v2: 'Rp500–750rb', fn: 'Struktur & ruang optik' },
];
