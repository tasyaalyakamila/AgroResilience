import './styles.css';
import {
  VERSIONS,
  PARTS,
  PART_GROUPS,
  PINOUT_ROWS,
  ASSEMBLY_STEPS,
  SCENARIOS,
  PERMENLHK_LIMITS,
  INITIAL_LOGS,
  GUIDE_TEXT,
  BOM_DATA,
} from './data.js';
import { AgroScene3D } from './scene3d.js';

// ======================== STATE ========================
const state = {
  mode: 'workbench', // 'workbench' | 'webapp'
  version: 'v1',
  tab: 'parts', // workbench: parts | pinout | chem | size | bom ; webapp: monitor | control | lab | calc | guide
  search: '',
  pinFilter: 'Semua',
  guideLang: 'id',
  selectedPartId: null,
  assemblyStep: null,

  // Live sensor / simulation state
  scenario: 'normal',
  pH: 7.1,
  tds: 210,
  turbidity: 12,
  rgb: [204, 232, 236],
  clear: 228,
  deltaE: 4,
  score: 0,
  level: 'AMAN',
  confirmTicks: 0,
  gateMode: 'auto', // 'auto' | 'open' | 'close'
  gateClosed: false,
  pinUnlocked: false,

  // Chemistry Tim 3 Pemain ratio sliders
  bioPct: 55,
  zeoPct: 40,
  chiPct: 5,

  // Calculator
  calcAreaHa: 0.5,

  // History for trend chart & DLH log
  trend: [],
  logs: [...INITIAL_LOGS],
  telegramMsg: 'Sistem aktif. Semua parameter dalam batas aman baseline Sungai Cikijing.',
};

// Seed 16 initial trend ticks
for (let i = 0; i < 16; i++) {
  state.trend.push({ pH: 7.0 + Math.sin(i * 0.5) * 0.15, tds: 205 + Math.cos(i * 0.4) * 14, deltaE: 5 + Math.sin(i) * 2 });
}

// ======================== SCORING LOGIC ========================
function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function computeScore(pH, tds, deltaE, clear, turbidity) {
  let score = 0;
  // pH
  if (pH < 5.5 || pH > 9.0) score += 2;
  else if (pH < 6.0 || pH > 8.5) score += 1;
  // TDS (baseline ~210 ppm)
  if (tds > 210 * 2.5) score += 2;
  else if (tds > 210 * 1.5) score += 1;
  // Warna TCS34725 (ΔE or Clear drop = black dye)
  if (deltaE >= 60 || clear < 60) score += 2;
  else if (deltaE >= 30 || clear < 110) score += 1;
  // Kekeruhan (PENGUAT saja — +1 maksimal)
  if (turbidity >= 100) score += 1;
  return score;
}

function computeChemEfficiency() {
  const total = Math.max(1, state.bioPct + state.zeoPct + state.chiPct);
  const b = state.bioPct / total;
  const z = state.zeoPct / total;
  const c = state.chiPct / total;

  // Educational conceptual adsorption model (efek pelapisan permukaan kitosan; bukan hasil uji lab final)
  const clamp = (v) => Math.max(5, Math.min(94, Math.round(v)));
  const surfaceBoost = c > 0 ? Math.min(1, c / 0.05) * 0.5 + c * 1.4 : 0; // lapisan kitosan aktif di permukaan!
  const pb = clamp(z * 118 + b * 68 + surfaceBoost * 18);
  const cr3 = clamp(z * 110 + b * 58 + surfaceBoost * 20);
  const cr6 = clamp(b * 68 + surfaceBoost * 62 + z * 12);
  const mbPos = clamp(b * 92 + z * 95 + surfaceBoost * 14);
  const azoNeg = clamp(b * 62 + surfaceBoost * 82 + z * 8); // Zeolit murni menolak azo (-) -> booster kitosan penting!
  return { pb, cr3, cr6, mbPos, azoNeg, overall: Math.round((pb + cr6 + mbPos + azoNeg) / 4) };
}

function recomputeLive(pushTrend = false, triggerLog = false) {
  state.score = computeScore(state.pH, state.tds, state.deltaE, state.clear, state.turbidity);

  if (state.score >= 3) {
    state.level = 'BAHAYA';
    state.confirmTicks = Math.min(2, state.confirmTicks + 1);
  } else if (state.score === 2) {
    state.level = 'WASPADA';
    state.confirmTicks = 0;
  } else {
    state.level = 'AMAN';
    state.confirmTicks = 0;
  }

  if (state.gateMode === 'auto') {
    state.gateClosed = state.level === 'BAHAYA' && state.confirmTicks >= 2;
  } else {
    state.gateClosed = state.gateMode === 'close';
  }

  const eff = computeChemEfficiency();
  scene.updateTelemetry(state, eff.overall / 100);

  if (pushTrend) {
    state.trend.push({ pH: state.pH, tds: state.tds, deltaE: state.deltaE });
    if (state.trend.length > 26) state.trend.shift();
  }

  if (triggerLog) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const hex = rgbToHex(state.rgb);
    if (state.level === 'BAHAYA') {
      state.logs.unshift({
        time: `${hh}:${mm} WIB`,
        date: 'Simulasi Live',
        type: 'BAHAYA',
        desc: `pH ${state.pH.toFixed(1)} · TDS ${Math.round(state.tds)} · ΔE ${Math.round(state.deltaE)}`,
        hex,
        score: state.score,
        dur: 'Aktif',
        action: state.gateMode === 'auto' ? 'Tutup Otomatis ≤15 dtk + Log DLH' : 'Mode Manual Aktif',
      });
      state.telegramMsg = `🚨 [ALERT BAHAYA] Terdeteksi dugaan limbah tekstil (${hex})! pH ${state.pH.toFixed(1)}, TDS ${Math.round(state.tds)} ppm, Skor ${state.score}. Pintu air otomatis DITUTUP & bukti disimpan untuk DLH.`;
    } else if (state.level === 'WASPADA') {
      state.telegramMsg = `⚠️ [WASPADA] Penyimpangan awal (pH ${state.pH.toFixed(1)}, ΔE ${Math.round(state.deltaE)}, Skor 2). Melakukan cek ulang otomatis 30 detik.`;
    } else if (state.turbidity >= 100) {
      state.telegramMsg = `🌧️ [AMAN — HUJAN LUMPUR] Kekeruhan tinggi (${Math.round(state.turbidity)} NTU), tetapi pH ${state.pH.toFixed(1)} & TDS ${Math.round(state.tds)} ppm normal (Skor ${state.score}). Pintu TETAP TERBUKA (anti false alarm).`;
    } else {
      state.telegramMsg = `✅ [AMAN] Kualitas air Sungai Cikijing normal (pH ${state.pH.toFixed(1)}, TDS ${Math.round(state.tds)} ppm, Skor ${state.score}).`;
    }
    if (state.logs.length > 10) state.logs.pop();
  }

  updateViewportBadges();
}

function applyScenario(id) {
  const s = SCENARIOS[id];
  if (!s) return;
  state.scenario = id;
  state.pH = s.pH;
  state.tds = s.tds;
  state.turbidity = s.turbidity;
  state.rgb = [...s.rgb];
  state.clear = s.clear;
  state.deltaE = s.deltaE;
  state.confirmTicks = id === 'azo' || id === 'black' ? 2 : 0; // instantaneous crisp demo!

  document.querySelectorAll('.scn-btn').forEach((b) => b.classList.toggle('active', b.dataset.scn === id));
  recomputeLive(true, true);
  renderInspector();
  showToast(`Skenario: ${s.label} → ${state.level} (Skor ${state.score})`);
}

// ======================== INIT 3D ========================
const canvasHost = document.getElementById('canvasHost');
const scene = new AgroScene3D(canvasHost, {
  onSelectPart: (pid) => {
    state.selectedPartId = pid;
    showPartDetailCard(pid);
    if (state.mode === 'workbench' && state.tab === 'parts') renderInspector();
  },
});

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function updateViewportBadges() {
  const v = VERSIONS[state.version];
  const dot = document.getElementById('vpStatusDot');
  dot.className = 'dot ' + (state.level === 'BAHAYA' ? 'live-red' : state.level === 'WASPADA' ? 'live-amber' : 'live-green');
  document.getElementById('vpStatusText').textContent = `${v.short} · ${PARTS.length} part · ${state.level}`;
  document.getElementById('vpChipMetrics').textContent =
    `pH ${state.pH.toFixed(1).replace('.', ',')} · TDS ${Math.round(state.tds)} · ΔE ${Math.round(state.deltaE)} · Skor ${state.score}`;

  const hidden = scene.getHiddenCount();
  const hPill = document.getElementById('vpHiddenPill');
  hPill.hidden = hidden === 0;
  document.getElementById('vpHiddenCount').textContent = `${hidden} part disembunyikan`;
}

function showPartDetailCard(pid) {
  const card = document.getElementById('partDetailCard');
  const p = PARTS.find((x) => x.id === pid);
  if (!p) { card.hidden = true; return; }
  document.getElementById('assemblyCard').hidden = true;
  document.getElementById('pdCategory').textContent = `${p.code} · ${p.group}`;
  document.getElementById('pdTitle').textContent = p.name;
  document.getElementById('pdDesc').textContent = p.desc;
  document.getElementById('pdDims').textContent = `${p.dims} (${p.zone})`;
  document.getElementById('pdPin').textContent = p.pin;
  document.getElementById('pdPrice').textContent = p.price;
  document.getElementById('pdId').textContent = p.id;
  document.getElementById('btnHideSelected').textContent = scene.hiddenIds.has(pid) ? 'Tampilkan' : 'Sembunyikan';
  card.hidden = false;
}

function showAssemblyStep(step) {
  state.assemblyStep = step;
  scene.setAssemblyStep(step);
  const card = document.getElementById('assemblyCard');
  const btn = document.getElementById('btnAssembly');
  btn.classList.toggle('active', step !== null);
  if (step === null) {
    card.hidden = true;
    updateViewportBadges();
    return;
  }
  document.getElementById('partDetailCard').hidden = true;
  const s = ASSEMBLY_STEPS[step - 1];
  document.getElementById('asmStepBadge').textContent = `LANGKAH ${step} / 8`;
  document.getElementById('asmStepTitle').textContent = s.title;
  document.getElementById('asmStepDesc').textContent = s.desc;
  const dots = document.getElementById('asmDots');
  dots.innerHTML = ASSEMBLY_STEPS.map(
    (x) => `<button class="asm-dot ${x.step < step ? 'done' : x.step === step ? 'active' : ''}" data-step="${x.step}" title="Langkah ${x.step}"></button>`
  ).join('');
  dots.querySelectorAll('.asm-dot').forEach((d) => {
    d.onclick = () => showAssemblyStep(Number(d.dataset.step));
  });
  card.hidden = false;
  updateViewportBadges();
}

// ======================== INSPECTOR TABS ========================
const WORKBENCH_TABS = [
  { id: 'parts', label: 'Part' },
  { id: 'pinout', label: 'Peta Pin' },
  { id: 'chem', label: 'Kimia' },
  { id: 'size', label: 'Rakit & Spek' },
  { id: 'bom', label: 'BOM' },
];
const WEBAPP_TABS = [
  { id: 'monitor', label: 'Monitor' },
  { id: 'control', label: 'Kontrol & Log' },
  { id: 'lab', label: 'Lab Filter' },
  { id: 'calc', label: 'Kalkulator' },
  { id: 'guide', label: 'Panduan' },
];

function renderTabs() {
  const list = state.mode === 'workbench' ? WORKBENCH_TABS : WEBAPP_TABS;
  if (!list.some((t) => t.id === state.tab)) state.tab = list[0].id;
  const bar = document.getElementById('inspectorTabs');
  bar.innerHTML = list
    .map((t) => `<button class="tab-btn ${t.id === state.tab ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`)
    .join('');
  bar.querySelectorAll('.tab-btn').forEach((b) => {
    b.onclick = () => { state.tab = b.dataset.tab; renderTabs(); renderInspector(); };
  });
}

function renderInspector() {
  const body = document.getElementById('inspectorBody');
  if (state.tab === 'parts') return renderPartsTab(body);
  if (state.tab === 'pinout') return renderPinoutTab(body);
  if (state.tab === 'chem') return renderChemTab(body);
  if (state.tab === 'size') return renderSizeTab(body);
  if (state.tab === 'bom') return renderBomTab(body);
  if (state.tab === 'monitor') return renderMonitorTab(body);
  if (state.tab === 'control') return renderControlTab(body);
  if (state.tab === 'lab') return renderChemTab(body);
  if (state.tab === 'calc') return renderCalcTab(body);
  if (state.tab === 'guide') return renderGuideTab(body);
}

// -------- WORKBENCH: PART --------
function renderPartsTab(el) {
  const q = state.search.trim().toLowerCase();
  const v = VERSIONS[state.version];
  let html = `
    <p class="lead">${v.desc}</p>
    <div class="search-row">
      <input class="input" id="partSearch" placeholder="Cari part (ESP32, TCS34725, kitosan, pH…)" value="${state.search}" />
      <button class="btn-outline" id="btnResetPartSearch">Reset</button>
    </div>`;

  PART_GROUPS.forEach((grp) => {
    const items = PARTS.filter((p) => p.group === grp && (!q || `${p.name} ${p.code} ${p.pin} ${p.desc}`.toLowerCase().includes(q)));
    if (!items.length) return;
    html += `<div class="group-card">
      <div class="group-head">
        <span>${grp}<span class="group-count">${items.length}</span></span>
        <button class="eye-btn" data-hide-grp="${grp}" title="Sembunyikan/tampilkan grup">👁</button>
      </div>`;
    items.forEach((p) => {
      const hidden = scene.hiddenIds.has(p.id);
      const sel = state.selectedPartId === p.id;
      html += `<div class="part-row ${sel ? 'selected' : ''} ${hidden ? 'hidden-part' : ''}" data-pid="${p.id}">
        <div style="min-width:0;">
          <div><span class="part-code">${p.code}</span><span class="part-name">${p.name}</span></div>
          <span class="part-meta">${p.dims}</span>
        </div>
        <button class="eye-btn" data-eye="${p.id}" title="${hidden ? 'Tampilkan' : 'Sembunyikan'}">${hidden ? '🚫' : '👁'}</button>
      </div>`;
    });
    html += `</div>`;
  });

  el.innerHTML = html;
  el.querySelector('#partSearch').oninput = (e) => { state.search = e.target.value; renderPartsTab(el); };
  el.querySelector('#btnResetPartSearch').onclick = () => {
    state.search = '';
    scene.showAllParts();
    updateViewportBadges();
    renderPartsTab(el);
  };
  el.querySelectorAll('[data-hide-grp]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); scene.hideGroup(b.dataset.hideGrp); updateViewportBadges(); renderPartsTab(el); };
  });
  el.querySelectorAll('[data-eye]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); scene.toggleHidePart(b.dataset.eye); updateViewportBadges(); renderPartsTab(el); };
  });
  el.querySelectorAll('[data-pid]').forEach((row) => {
    row.onclick = () => {
      state.selectedPartId = row.dataset.pid;
      scene.selectPart(row.dataset.pid, true);
      showPartDetailCard(row.dataset.pid);
      renderPartsTab(el);
    };
  });
}

// -------- WORKBENCH: PINOUT --------
function renderPinoutTab(el) {
  const cats = ['Semua', 'ADC1', 'I2C', 'Kontrol', 'UART', 'Daya'];
  const rows = PINOUT_ROWS.filter((r) => state.pinFilter === 'Semua' || r.cat === state.pinFilter);
  el.innerHTML = `
    <p class="lead"><strong>Arsitektur Zero-Conflict ESP32 DevKit V1.</strong> Seluruh sensor analog (pH, TDS, Turbidity) dipasang di jalur <strong>ADC1 (GPIO 32–35)</strong> agar bebas konflik saat Wi-Fi aktif.</p>
    <div class="chip-row">
      ${cats.map((c) => `<button class="chip ${state.pinFilter === c ? 'active' : ''}" data-pcat="${c}">${c}</button>`).join('')}
    </div>
    <table class="data-table">
      <thead><tr><th>Modul / Sensor</th><th>VCC</th><th>Sinyal → ESP32</th></tr></thead>
      <tbody>
        ${rows.map((r) => `<tr><td><strong>${r.mod}</strong><br><span style="font-size:9.8px;color:#64748b">${r.note}</span></td><td class="mono">${r.vcc}</td><td class="mono">${r.sig}</td></tr>`).join('')}
      </tbody>
    </table>
    <div class="callout warn">
      <strong>Proteksi Daya &amp; Lapangan:</strong> Setel buck converter LM2596 ke <strong>5,05V</strong> sebelum menyalakan ESP32. Pakai pembagi tegangan 10kΩ/20kΩ pada output pH-4502C agar aman bagi pin 3,3V ESP32, serta konektivitas <strong>4G LTE</strong> di sawah (bukan 2G lama).
    </div>
    <div class="section-title">Standar Warna Kabel 3D</div>
    <div class="wire-legend">
      <div class="wire-item"><span class="swatch" style="background:#ef4444"></span>Merah: +12V Baterai</div>
      <div class="wire-item"><span class="swatch" style="background:#f97316"></span>Oranye: +5V Rail</div>
      <div class="wire-item"><span class="swatch" style="background:#3b82f6"></span>Biru: I2C (21/22)</div>
      <div class="wire-item"><span class="swatch" style="background:#10b981"></span>Hijau: Analog ADC1</div>
    </div>`;
  el.querySelectorAll('[data-pcat]').forEach((b) => {
    b.onclick = () => { state.pinFilter = b.dataset.pcat; renderPinoutTab(el); };
  });
}

// -------- WORKBENCH / WEBAPP: KIMIA & FILTER --------
function renderChemTab(el) {
  const eff = computeChemEfficiency();
  const sum = Math.max(1, state.bioPct + state.zeoPct + state.chiPct);
  const bN = Math.round((state.bioPct / sum) * 100);
  const zN = Math.round((state.zeoPct / sum) * 100);
  const cN = 100 - bN - zN;
  const bar = (lbl, val, color, note) => `
    <div class="bar-row">
      <div class="bar-head"><span>${lbl}</span><span class="mono">${val}%</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${val}%;background:${color}"></div></div>
      <div style="font-size:10px;color:#64748b;margin-top:2px">${note}</div>
    </div>`;

  el.innerHTML = `
    <p class="lead">Ubah komposisi <strong>“Tim 3 Pemain”</strong> Biochar-Zeosilika untuk melihat mengapa <strong>zeolit/silika murni saja tidak cukup</strong> menghadapi zat warna tekstil anionik (azo/reaktif) &amp; Cr(VI)!</p>
    <div class="slider-card">
      <div class="slider-row">
        <div class="slider-head"><span>Biochar Sekam Padi (SiO₂ + C)</span><span class="mono">${bN}%</span></div>
        <input type="range" id="slBio" min="0" max="100" value="${state.bioPct}" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>Zeolit Alam Jabar (−)</span><span class="mono">${zN}%</span></div>
        <input type="range" id="slZeo" min="0" max="100" value="${state.zeoPct}" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>Booster Kitosan (−NH₃⁺)</span><span class="mono">${cN}%</span></div>
        <input type="range" id="slChi" min="0" max="25" value="${state.chiPct}" />
      </div>
      <div style="display:flex;gap:6px;margin-top:8px">
        <button class="btn-xs primary" id="btnRecFormula">Rekomendasi 55:40:5</button>
        <button class="btn-xs" id="btnZeoliteOnly">Coba Zeolit Saja</button>
      </div>
    </div>
    <div class="section-title">Efektivitas Penangkapan Multi-Polutan (Simulasi)</div>
    ${bar('Pb²⁺ (Timbal kationik)', eff.pb, '#0d7368', 'Tukar ion di rongga zeolit (−) + gugus biochar')}
    ${bar('Cr³⁺ (Kromium kationik)', eff.cr3, '#0f766e', 'Tertangkap kuat setelah Cr(VI) tereduksi')}
    ${bar('Cr(VI) (Kromium paling beracun −)', eff.cr6, '#0369a1', 'Reduksi elektron biochar + tarik muatan kitosan (+)')}
    ${bar('Zat Warna Kationik (+) · Methylene Blue', eff.mbPos, '#2563eb', 'Tarik-menarik magnet (+) ketemu (−) zeolit/silika')}
    ${bar('Zat Warna Anionik (−) · Azo / Reaktif', eff.azoNeg, eff.azoNeg >= 65 ? '#16a34a' : '#dc2626', eff.azoNeg >= 65 ? 'Tertangkap oleh lapisan kitosan (−NH₃⁺) & pori biochar' : '⚠️ Ditolak zeolit murni! Naikkan kitosan/biochar')}
    <div class="callout info" style="margin-top:10px">
      <strong>Kejujuran Ilmiah:</strong> Grafik ini adalah <em>model konseptual mekanisme kimia</em> untuk demo edukasi, bukan angka hasil uji lab akhir. Data kuantitatif aktual diverifikasi pada Bulan 2 lewat UV-Vis &amp; SSA di FPMIPA UPI.
    </div>
    <div class="callout danger">
      <strong>Akhir Masa Pakai Filter:</strong> Filter jenuh logam berat TIDAK dibuang ke sawah! Dikeringkan lalu distabilisasi atau diserahkan lewat mitra DLH.
    </div>`;

  const bind = (id, key) => {
    el.querySelector(id).oninput = (e) => {
      state[key] = Number(e.target.value);
      const ef = computeChemEfficiency();
      scene.updateTelemetry(state, ef.overall / 100);
      renderChemTab(el);
    };
  };
  bind('#slBio', 'bioPct');
  bind('#slZeo', 'zeoPct');
  bind('#slChi', 'chiPct');
  el.querySelector('#btnRecFormula').onclick = () => { state.bioPct = 55; state.zeoPct = 40; state.chiPct = 5; recomputeLive(); renderChemTab(el); };
  el.querySelector('#btnZeoliteOnly').onclick = () => { state.bioPct = 0; state.zeoPct = 100; state.chiPct = 0; recomputeLive(); renderChemTab(el); };
}

// -------- WORKBENCH: RAKIT & SPEK --------
function renderSizeTab(el) {
  el.innerHTML = `
    <div class="callout info">
      <strong>Urutan Rakit 3D (8 Langkah):</strong> Klik salah satu kartu atau tombol di bawah untuk membangun prototipe secara bertahap di viewport 3D kiri.
    </div>
    <button class="btn-primary" id="btnStartAsm" style="width:100%;margin-bottom:10px">Mulai Simulasi Rakit 1–8 di 3D</button>
    ${ASSEMBLY_STEPS.map(
      (s) => `<div class="part-row" data-asm="${s.step}" style="border:1px solid #e2e8f0;border-radius:9px;margin-bottom:6px;background:${state.assemblyStep === s.step ? '#ecfdf5' : '#fff'}">
        <div><span class="part-code">S${s.step}</span><span class="part-name">${s.title}</span><span class="part-meta" style="font-family:var(--font-sans)">${s.desc}</span></div>
      </div>`
    ).join('')}
    <div class="section-title">Perbandingan Dimensi Utama</div>
    <table class="data-table">
      <thead><tr><th>Elemen</th><th>V1 Lapangan</th><th>V2 Demo Meja</th></tr></thead>
      <tbody>
        <tr><td>Saluran</td><td>600 × 120 × 85 cm</td><td>60 × 14 × 14 cm</td></tr>
        <tr><td>Pintu Air</td><td>Plat 5 mm + EPDM</td><td>Akrilik teal 4 mm</td></tr>
        <tr><td>Aktuator</td><td>Linear 12V (30 cm)</td><td>Servo MG996R</td></tr>
        <tr><td>Panel Surya</td><td>30–50 Wp + 20 Ah</td><td>Mini 10 Wp + Li-ion</td></tr>
      </tbody>
    </table>`;
  el.querySelector('#btnStartAsm').onclick = () => { showAssemblyStep(1); renderSizeTab(el); };
  el.querySelectorAll('[data-asm]').forEach((r) => {
    r.onclick = () => { showAssemblyStep(Number(r.dataset.asm)); renderSizeTab(el); };
  });
}

// -------- WORKBENCH: BOM --------
function renderBomTab(el) {
  el.innerHTML = `
    <p class="lead">Estimasi biaya komponen berdasarkan pasaran Indonesia (selaras Tabel 5 &amp; Tabel 6 naskah Pilmapres 2026).</p>
    <table class="data-table">
      <thead><tr><th>Komponen</th><th>V1</th><th>V2</th></tr></thead>
      <tbody>
        ${BOM_DATA.map((b) => `<tr><td><strong>${b.name}</strong><br><span style="font-size:9.8px;color:#64748b">${b.fn}</span></td><td class="mono">${b.v1}</td><td class="mono">${b.v2}</td></tr>`).join('')}
      </tbody>
    </table>
    <div class="calc-grid">
      <div class="calc-item"><span>Total 1 Unit Smart AutoGate</span><strong>Rp6.500.000</strong></div>
      <div class="calc-item"><span>Total Prototipe Meja (V2)</span><strong>Rp1,52–1,95 Jt</strong></div>
      <div class="calc-item"><span>Total Pilot 7 Bulan (0,5 ha)</span><strong>Rp27.000.000</strong></div>
      <div class="calc-item"><span>Skema Pendanaan</span><strong>Hibah + CSR + Desa</strong></div>
    </div>
    <button class="btn-primary" id="btnExportBom" style="width:100%">Unduh Ringkasan BOM (.csv)</button>`;
  el.querySelector('#btnExportBom').onclick = () => {
    const csv = ['Komponen,Fungsi,V1 Lapangan,V2 Demo Meja', ...BOM_DATA.map((b) => `"${b.name}","${b.fn}","${b.v1}","${b.v2}"`)].join('\n');
    downloadText('AGRO-RESILIENCE_BOM_2026.csv', csv);
    showToast('BOM berhasil diunduh (.csv)');
  };
}

// ======================== WEB APP MVP TABS ========================
function renderMonitorTab(el) {
  const cls = state.level === 'BAHAYA' ? 'bahaya' : state.level === 'WASPADA' ? 'waspada' : 'aman';
  const hex = rgbToHex(state.rgb);
  el.innerHTML = `
    <div class="status-banner ${cls}">
      <div>
        <div class="status-big">${state.level} · Skor ${state.score}/7</div>
        <div class="status-sub">${state.level === 'BAHAYA' ? 'Terkonfirmasi limbah! Gate menutup otomatis.' : state.level === 'WASPADA' ? 'Anomali ringan — cek ulang otomatis 30 dtk.' : 'Air normal / hujan berlumpur aman.'}</div>
      </div>
      <div class="gate-pill">${state.gateClosed ? '🔒 TERTUTUP' : '🔓 TERBUKA'}</div>
    </div>

    <div class="color-preview-card">
      <div class="color-swatch-lg" style="background:${hex}"></div>
      <div>
        <div style="font-size:11px;font-weight:700;color:#0f172a">Sensor Warna TCS34725 (Live)</div>
        <div class="mono" style="font-size:11px;color:#475569">${hex} · R${state.rgb[0]} G${state.rgb[1]} B${state.rgb[2]} · Clear ${state.clear}</div>
        <div style="font-size:10px;color:#64748b">Ruang gelap + LED putih stabil (ΔE = <strong>${Math.round(state.deltaE)}</strong>)</div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label"><span>pH Air</span><span>6,0–9,0*</span></div>
        <div class="kpi-val">${state.pH.toFixed(1).replace('.', ',')}</div>
        <div class="kpi-note">${state.pH < 5.5 || state.pH > 9.0 ? '+2 poin (ekstrem)' : state.pH < 6 || state.pH > 8.5 ? '+1 poin' : 'Aman (+0)'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>TDS / Garam</span><span>base 210</span></div>
        <div class="kpi-val">${Math.round(state.tds)} <span style="font-size:11px;font-weight:500">ppm</span></div>
        <div class="kpi-note">${state.tds > 525 ? '+2 poin (>2,5×)' : state.tds > 315 ? '+1 poin (>1,5×)' : 'Aman (+0)'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Kekeruhan</span><span>penguat</span></div>
        <div class="kpi-val">${Math.round(state.turbidity)} <span style="font-size:11px;font-weight:500">NTU</span></div>
        <div class="kpi-note">${state.turbidity >= 100 ? '+1 poin (bukan pemicu tunggal)' : 'Aman (+0)'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Daya Surya</span><span>12V LiFePO₄</span></div>
        <div class="kpi-val">92%</div>
        <div class="kpi-note">Tahan ±3 hari mendung</div>
      </div>
    </div>

    <div class="section-title">Uji Tuang Bebas (Slider Manual)</div>
    <div class="slider-card">
      <div class="slider-row">
        <div class="slider-head"><span>pH</span><span class="mono">${state.pH.toFixed(1)}</span></div>
        <input type="range" id="simPh" min="4" max="12" step="0.1" value="${state.pH}" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>TDS (ppm)</span><span class="mono">${Math.round(state.tds)}</span></div>
        <input type="range" id="simTds" min="80" max="1500" step="10" value="${state.tds}" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>Kepekatan Warna ΔE (TCS34725)</span><span class="mono">${Math.round(state.deltaE)}</span></div>
        <input type="range" id="simDe" min="0" max="100" step="1" value="${state.deltaE}" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>Kekeruhan (NTU)</span><span class="mono">${Math.round(state.turbidity)}</span></div>
        <input type="range" id="simTurb" min="5" max="260" step="1" value="${state.turbidity}" />
      </div>
    </div>

    <div class="section-title">Acuan Baku Mutu PermenLHK P.16/2019</div>
    <table class="data-table">
      <thead><tr><th>Parameter</th><th>Batas Wajib</th><th>Satuan</th></tr></thead>
      <tbody>${PERMENLHK_LIMITS.map((l) => `<tr><td>${l.label}</td><td class="mono"><strong>${l.limit}</strong></td><td>${l.unit}</td></tr>`).join('')}</tbody>
    </table>
    <p style="font-size:9.8px;color:#64748b;margin:0">*Rentang wajib limbah cair tekstil; sensor gate memakai ambang peringatan lebih ketat (6,0–8,5).</p>`;

  const updateManual = () => {
    state.pH = Number(el.querySelector('#simPh').value);
    state.tds = Number(el.querySelector('#simTds').value);
    state.deltaE = Number(el.querySelector('#simDe').value);
    state.turbidity = Number(el.querySelector('#simTurb').value);
    state.clear = Math.max(15, Math.round(235 - state.deltaE * 2.1));
    if (state.deltaE > 65) state.rgb = [148, 28, 52];
    else if (state.deltaE > 32) state.rgb = [100, 140, 180];
    else if (state.turbidity >= 100) state.rgb = [154, 123, 86];
    else state.rgb = [204, 232, 236];
    state.confirmTicks = state.deltaE >= 60 || state.pH < 5.5 || state.pH > 9.0 ? 2 : 0;
    recomputeLive(true, false);
    renderMonitorTab(el);
  };
  ['#simPh', '#simTds', '#simDe', '#simTurb'].forEach((id) => {
    el.querySelector(id).onchange = updateManual;
    el.querySelector(id).oninput = (e) => {
      e.target.previousElementSibling.lastElementChild.textContent = e.target.value;
    };
  });
}

function drawTrendChart(canvas) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width = canvas.clientWidth * 2 || 640;
  const h = canvas.height = 300;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const y = (h / 4) * i;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }

  const plot = (arr, maxV, color) => {
    if (arr.length < 2) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    arr.forEach((v, i) => {
      const x = (i / (arr.length - 1)) * (w - 24) + 12;
      const y = h - 22 - (Math.min(maxV, Math.max(0, v)) / maxV) * (h - 46);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };

  plot(state.trend.map((d) => d.tds), 1400, '#0369a1');
  plot(state.trend.map((d) => d.deltaE), 100, '#dc2626');
  plot(state.trend.map((d) => d.pH * 10), 140, '#0d7368');

  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#0d7368'; ctx.fillText('pH×10', 16, 24);
  ctx.fillStyle = '#0369a1'; ctx.fillText('TDS', 96, 24);
  ctx.fillStyle = '#dc2626'; ctx.fillText('Warna ΔE', 152, 24);
}

function renderControlTab(el) {
  el.innerHTML = `
    <div class="telegram-box">
      <strong>Preview Notifikasi Bot Telegram (Petani &amp; DLH):</strong><br/>${state.telegramMsg}
    </div>

    <div class="section-title">Kontrol &amp; Override Manual Pintu Air</div>
    <div class="slider-card">
      ${!state.pinUnlocked ? `
        <div style="font-size:11px;color:#475569;margin-bottom:6px">Masukkan PIN Mitra Cai (demo: <span class="mono"><strong>1234</strong></span>) untuk override manual:</div>
        <div class="search-row" style="margin:0">
          <input class="input mono" id="pinInput" type="password" placeholder="PIN (1234)" maxlength="6" />
          <button class="btn-primary" id="btnUnlockPin">Buka</button>
        </div>` : `
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn-xs ${state.gateMode === 'auto' ? 'primary' : ''}" id="gmAuto">Otomatis</button>
          <button class="btn-xs ${state.gateMode === 'open' ? 'primary' : ''}" id="gmOpen">Buka Manual</button>
          <button class="btn-danger" id="gmClose" style="flex:1">Tutup Darurat</button>
        </div>
        <div style="font-size:10px;color:#64748b;margin-top:6px">Mode aktif: <strong>${state.gateMode.toUpperCase()}</strong> (tercatat dengan timestamp).</div>`}
    </div>

    <div class="section-title">Grafik Tren Sensor (Real-Time)</div>
    <div class="chart-wrap"><canvas id="trendCanvas"></canvas></div>

    <div style="display:flex;align-items:center;justify-content:space-between;margin:8px 0 5px">
      <span class="section-title" style="margin:0">Riwayat Midnight Dumping</span>
      <button class="btn-outline" id="btnExportLog" style="padding:4px 9px;font-size:10.5px">Ekspor CSV DLH</button>
    </div>
    <table class="data-table">
      <thead><tr><th>Waktu</th><th>Status</th><th>Detail &amp; Warna</th></tr></thead>
      <tbody>
        ${state.logs.map((l) => `<tr>
          <td class="mono" style="white-space:nowrap">${l.time}<br><span style="font-size:9px">${l.date}</span></td>
          <td><strong style="color:${l.type === 'BAHAYA' ? '#b91c1c' : l.type === 'WASPADA' ? '#b45309' : '#166534'}">${l.type}</strong></td>
          <td><span class="swatch" style="display:inline-block;width:9px;height:9px;background:${l.hex};vertical-align:middle;margin-right:4px"></span>${l.desc}<br><span style="font-size:9.5px;color:#64748b">${l.action}</span></td>
        </tr>`).join('')}
      </tbody>
    </table>`;

  drawTrendChart(el.querySelector('#trendCanvas'));
  if (!state.pinUnlocked) {
    el.querySelector('#btnUnlockPin').onclick = () => {
      if (el.querySelector('#pinInput').value === '1234') {
        state.pinUnlocked = true;
        showToast('Akses override Mitra Cai dibuka');
        renderControlTab(el);
      } else showToast('PIN salah — coba 1234');
    };
  } else {
    el.querySelector('#gmAuto').onclick = () => { state.gateMode = 'auto'; recomputeLive(); renderControlTab(el); };
    el.querySelector('#gmOpen').onclick = () => { state.gateMode = 'open'; recomputeLive(); renderControlTab(el); };
    el.querySelector('#gmClose').onclick = () => { state.gateMode = 'close'; recomputeLive(); renderControlTab(el); };
  }
  el.querySelector('#btnExportLog').onclick = () => {
    const csv = ['Tanggal,Waktu,Status,Skor,Warna HEX,Deskripsi,Tindakan',
      ...state.logs.map((l) => `"${l.date}","${l.time}","${l.type}",${l.score},"${l.hex}","${l.desc}","${l.action}"`)].join('\n');
    downloadText('Laporan_Bukti_DLH_AGRO-RESILIENCE.csv', csv);
    showToast('Laporan bukti DLH diunduh (.csv)');
  };
}

function renderCalcTab(el) {
  const ha = Math.max(0.05, state.calcAreaHa);
  const doseTonHa = 2.5;
  const compositeKg = Math.round(ha * doseTonHa * 1000);
  const biocharKg = Math.round(compositeKg * 0.55);
  const rawHuskKg = Math.round(biocharKg / 0.32); // rendemen pirolisis ±32%
  const zeoliteKg = Math.round(compositeKg * 0.40);
  const chitoKg = Math.round(compositeKg * 0.05);
  const filterWeeks = Math.max(2, Math.round(4 - Math.min(2, state.deltaE / 50)));
  const estCost = Math.round((compositeKg / 1200) * 5000000);

  el.innerHTML = `
    <p class="lead">Hitung kebutuhan bahan lokal berdasarkan <strong>neraca massa nyata</strong> (rendemen biochar ±32% · rasio 55:40:5 · dosis tanah 2,5 ton/ha).</p>
    <div class="slider-card">
      <div class="slider-head"><span>Luas Petak Perlakuan (ha)</span><span class="mono"><strong>${ha.toFixed(2)} ha</strong> (${Math.round(ha * 10000).toLocaleString('id-ID')} m²)</span></div>
      <input type="range" id="calcHa" min="0.05" max="2" step="0.05" value="${ha}" style="width:100%;accent-color:var(--teal)" />
      <div style="display:flex;gap:5px;margin-top:7px">
        <button class="btn-xs" data-ha="0.25">0,25 ha (Perlakuan)</button>
        <button class="btn-xs primary" data-ha="0.5">0,50 ha (Demplot)</button>
        <button class="btn-xs" data-ha="1">1,00 ha</button>
      </div>
    </div>
    <div class="calc-grid">
      <div class="calc-item"><span>Sekam Padi Mentah Dibutuhkan</span><strong>${rawHuskKg.toLocaleString('id-ID')} kg</strong></div>
      <div class="calc-item"><span>Biochar Jadi (~32% rendemen)</span><strong>${biocharKg.toLocaleString('id-ID')} kg</strong></div>
      <div class="calc-item"><span>Zeolit Alam Jabar (40%)</span><strong>${zeoliteKg.toLocaleString('id-ID')} kg</strong></div>
      <div class="calc-item"><span>Kitosan + Tapioka (5%)</span><strong>${chitoKg.toLocaleString('id-ID')} kg</strong></div>
      <div class="calc-item"><span>Total Komposit Jadi</span><strong>${compositeKg.toLocaleString('id-ID')} kg</strong></div>
      <div class="calc-item"><span>Estimasi Biaya Bahan</span><strong>Rp${estCost.toLocaleString('id-ID')}</strong></div>
    </div>
    <div class="callout info">
      <strong>Jadwal Perawatan Disarankan:</strong> Bilas ruang sensor bypass <strong>1× / minggu (±2 menit)</strong>. Estimasi penggantian kantong filter cartridge: setiap <strong>${filterWeeks} minggu</strong> (tergantung intensitas warna/limbah masuk).
    </div>`;

  el.querySelector('#calcHa').oninput = (e) => { state.calcAreaHa = Number(e.target.value); renderCalcTab(el); };
  el.querySelectorAll('[data-ha]').forEach((b) => {
    b.onclick = () => { state.calcAreaHa = Number(b.dataset.ha); renderCalcTab(el); };
  });
}

function renderGuideTab(el) {
  const g = GUIDE_TEXT[state.guideLang];
  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
      <div>
        <div class="section-title" style="margin:0">${g.title}</div>
        <div style="font-size:10.5px;color:#64748b">${g.subtitle}</div>
      </div>
      <div class="segmented">
        <button class="seg-btn ${state.guideLang === 'id' ? 'active' : ''}" data-glang="id" style="padding:3px 8px;font-size:11px">ID</button>
        <button class="seg-btn ${state.guideLang === 'su' ? 'active' : ''}" data-glang="su" style="padding:3px 8px;font-size:11px">Sunda</button>
      </div>
    </div>
    ${g.steps.map((s) => `<div class="guide-card"><div class="guide-num">${s.n}</div><div><h4>${s.t}</h4><p>${s.d}</p></div></div>`).join('')}
    <div class="section-title">${g.riceTitle}</div>
    <table class="data-table">
      <thead><tr><th>Petak</th><th>Metode</th><th>Target / Acuan</th></tr></thead>
      <tbody>${g.riceRows.map((r) => `<tr><td><strong>${r[0]}</strong></td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody>
    </table>`;
  el.querySelectorAll('[data-glang]').forEach((b) => {
    b.onclick = () => { state.guideLang = b.dataset.glang; renderGuideTab(el); };
  });
}

function downloadText(filename, content) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ======================== WIRE GLOBAL CONTROLS ========================
document.querySelectorAll('[data-mode]').forEach((b) => {
  b.onclick = () => {
    state.mode = b.dataset.mode;
    document.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('active', x.dataset.mode === state.mode));
    renderTabs();
    renderInspector();
  };
});

document.querySelectorAll('[data-version]').forEach((b) => {
  b.onclick = () => {
    state.version = b.dataset.version;
    document.querySelectorAll('[data-version]').forEach((x) => x.classList.toggle('active', x.dataset.version === state.version));
    scene.setVersion(state.version);
    showAssemblyStep(null);
    document.getElementById('partDetailCard').hidden = true;
    recomputeLive();
    renderInspector();
    showToast(`Versi aktif: ${VERSIONS[state.version].short}`);
  };
});

document.getElementById('btnBackdrop').onclick = (e) => {
  e.target.textContent = scene.cycleBackdrop();
};

document.querySelectorAll('.cam-btn').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('.cam-btn').forEach((x) => x.classList.toggle('active', x === b));
    scene.setCameraPreset(b.dataset.cam);
  };
});

document.querySelectorAll('.scn-btn').forEach((b) => {
  b.onclick = () => applyScenario(b.dataset.scn);
});

const exRange = document.getElementById('explodeRange');
exRange.oninput = (e) => {
  const v = Number(e.target.value);
  scene.setExplode(v);
  document.getElementById('explodePct').textContent = `${v}%`;
};

document.getElementById('btnXray').onclick = (e) => {
  const next = !scene.xray;
  scene.setXray(next);
  e.target.classList.toggle('active', next);
  updateViewportBadges();
};

document.getElementById('btnWater').onclick = (e) => {
  const next = !scene.showWater;
  scene.setWaterVisible(next);
  e.target.classList.toggle('active', next);
};

document.getElementById('btnAssembly').onclick = () => {
  showAssemblyStep(state.assemblyStep === null ? 1 : null);
};

document.getElementById('btnRotate').onclick = (e) => {
  const next = !scene.autoRotate;
  scene.setAutoRotate(next);
  e.target.classList.toggle('active', next);
};

document.getElementById('btnReset').onclick = () => {
  exRange.value = 0;
  document.getElementById('explodePct').textContent = '0%';
  scene.setExplode(0);
  scene.showAllParts();
  document.getElementById('btnXray').classList.remove('active');
  scene.setWaterVisible(true);
  document.getElementById('btnWater').classList.add('active');
  scene.setAutoRotate(false);
  document.getElementById('btnRotate').classList.remove('active');
  showAssemblyStep(null);
  state.selectedPartId = null;
  scene.selectPart(null, false);
  document.getElementById('partDetailCard').hidden = true;
  scene.setCameraPreset('iso');
  applyScenario('normal');
  updateViewportBadges();
  renderInspector();
};

document.getElementById('btnShowAll').onclick = () => {
  scene.showAllParts();
  document.getElementById('btnXray').classList.remove('active');
  updateViewportBadges();
  if (state.tab === 'parts') renderInspector();
};

document.getElementById('btnClosePartCard').onclick = () => {
  document.getElementById('partDetailCard').hidden = true;
  scene.selectPart(null, false);
};
document.getElementById('btnHideSelected').onclick = () => {
  if (!state.selectedPartId) return;
  scene.toggleHidePart(state.selectedPartId);
  showPartDetailCard(state.selectedPartId);
  updateViewportBadges();
  if (state.tab === 'parts') renderInspector();
};
document.getElementById('btnIsolateSelected').onclick = () => {
  if (!state.selectedPartId) return;
  scene.isolatePart(state.selectedPartId);
  updateViewportBadges();
  if (state.tab === 'parts') renderInspector();
};
document.getElementById('btnFocusSelected').onclick = () => {
  if (state.selectedPartId) scene.selectPart(state.selectedPartId, true);
};

document.getElementById('btnAsmPrev').onclick = () => showAssemblyStep(Math.max(1, (state.assemblyStep || 1) - 1));
document.getElementById('btnAsmNext').onclick = () => showAssemblyStep(Math.min(8, (state.assemblyStep || 1) + 1));
document.getElementById('btnAsmExit').onclick = () => showAssemblyStep(null);
document.getElementById('btnExitAssembly').onclick = () => showAssemblyStep(null);

// Help Modal
const helpModal = document.getElementById('helpModal');
document.getElementById('btnHelp').onclick = () => { helpModal.hidden = false; };
document.getElementById('btnCloseHelp').onclick = () => { helpModal.hidden = true; };
helpModal.onclick = (e) => { if (e.target === helpModal) helpModal.hidden = true; };

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    helpModal.hidden = true;
    document.getElementById('partDetailCard').hidden = true;
    scene.selectPart(null, false);
  } else if (k === 'e') {
    const next = Number(exRange.value) > 0 ? 0 : 75;
    exRange.value = next;
    scene.setExplode(next);
    document.getElementById('explodePct').textContent = `${next}%`;
  } else if (k === 'x') {
    document.getElementById('btnXray').click();
  } else if (k === 'a') {
    document.getElementById('btnWater').click();
  } else if (k === 'r') {
    document.getElementById('btnReset').click();
  }
});

// Initial render
recomputeLive(false, false);
renderTabs();
renderInspector();
