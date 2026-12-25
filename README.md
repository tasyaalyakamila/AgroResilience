# AGRO-RESILIENCE — 3D Prototype & Web Simulation

Interactive 3D hardware prototype and web simulation for the **Pilmapres 2026** concept paper *AGRO-RESILIENCE* (Rancaekek textile wastewater mitigation using a **Biochar-Zeosilica** filter and solar **Smart AutoGate**).

- **SDG focus:** SDG 2 (Zero Hunger) and SDG 12 (Responsible Consumption and Production)
- **Pilot scope:** 0.5 ha test plot (0.25 ha treated, 0.25 ha control), 7 months, Rp27,000,000 budget
- **Languages:** Bahasa Indonesia and English (`ID | EN`), plus Sundanese (`SU`) inside the farmer guide

## Sections
1. **Pendahuluan / Overview** — Rancaekek context, why the pilot was scaled down from 50 ha to 0.5 ha, and comparison against single-method options.
2. **Cara Kerja / How It Works** — Step-by-step path from the upstream trash rack, dark optical bay (`TCS34725`), risk scoring, filter layers (`55%` biochar, `40%` zeolite, `5%` chitosan), and the extended carrier channel feeding the paddy plot.
3. **3D Alat / 3D Model** — `V1 Lapangan` and `V2 Demo Meja` with floating river debris piling against the trash rack, extended carrier ditch and splitter box, rain streaks in `Hujan` mode, `Exploded`, `Lepas Casing`, `Rakit 1–8`, pinout table, chemistry model, and BOM.
4. **Simulasi Web / Web Simulation** — Live dashboard synced with the 3D gate, manual sliders, PIN `1234` override, trend chart, CSV export for DLH, composite calculator, and farmer guide.

## Sound Engine
Built with the Web Audio API (`src/audio.js`, no external MP3 files): river brook flow, rainfall patter and soft thunder during `Hujan` mode, light breeze, mechanical gate actuator movement, alert tones, and splash on trash rack cleanup. Toggle via **Suara / Sound** in the header.

## Run Locally

```bash
npm install
npm run dev
```

Build for deployment:

```bash
npm run build
```

Deploy `dist/` to Vercel, Netlify, or GitHub Pages (`base: './'` is set in `vite.config.js`).
