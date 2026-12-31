import './styles.css';
import {
  VERSIONS,
  PARTS,
  PART_GROUPS,
  PINOUT_ROWS,
  ASSEMBLY_STEPS,
  SCENARIOS,
  SCORE_TABLE,
  PERMENLHK_LIMITS,
  INITIAL_LOGS,
  GUIDE_TEXT,
  BOM_DATA,
} from './data.js';
import { UI_TEXT } from './i18n.js';
import { AgroScene3D } from './scene3d.js';
import { AgroAudio } from './audio.js';

const audio = new AgroAudio();

const state = {
  lang: 'id', // 'id' | 'en'
  view: 'intro', // 'intro' | 'how' | 'workbench' | 'webapp'
  version: 'v1',
  tab: 'parts',
  search: '',
  pinFilter: 'Semua',
  guideLang: 'id',
  selectedPartId: null,
  assemblyStep: null,
  soundOn: false,
  debrisOn: true,
  isRaining: false,

  scenario: 'normal',
  pH: 7.1,
  tds: 210,
  turbidity: 12,
  rgb: [188, 214, 210],
  clear: 228,
  deltaE: 4,
  score: 0,
  level: 'AMAN',
  confirmTicks: 0,
  gateMode: 'auto',
  gateClosed: false,
  pinUnlocked: false,

  bioPct: 55,
  zeoPct: 40,
  chiPct: 5,
  calcAreaHa: 0.5,
  howMat: { biochar: true, zeolite: true, chitosan: true },
  mapSelected: 'jelegong',
  huskRoute: 'village', // 'village' | 'lab'
  huskStep: 0,
  huskInputKg: 1000,

  trend: [],
  logs: [...INITIAL_LOGS],
  telegramMsg: 'Sistem aktif. Seluruh parameter berada pada baseline aman Sungai Cikijing.',
};

for (let i = 0; i < 16; i++) {
  state.trend.push({ pH: 7.0 + Math.sin(i * 0.5) * 0.14, tds: 205 + Math.cos(i * 0.4) * 14, deltaE: 5 + Math.sin(i) * 2 });
}

const t = () => UI_TEXT[state.lang];
const isEn = () => state.lang === 'en';
const levelLabel = (lv) => {
  if (!isEn()) return lv;
  return lv === 'BAHAYA' ? 'DANGER' : lv === 'WASPADA' ? 'WATCH' : 'SAFE';
};

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function computeScore(pH, tds, deltaE, clear, turbidity) {
  let score = 0;
  if (pH < 5.5 || pH > 9.0) score += 2;
  else if (pH < 6.0 || pH > 8.5) score += 1;
  if (tds > 210 * 2.5) score += 2;
  else if (tds > 210 * 1.5) score += 1;
  if (deltaE >= 60 || clear < 60) score += 2;
  else if (deltaE >= 30 || clear < 110) score += 1;
  if (turbidity >= 100) score += 1;
  return score;
}

function computeChemEfficiency() {
  const total = Math.max(1, state.bioPct + state.zeoPct + state.chiPct);
  const b = state.bioPct / total;
  const z = state.zeoPct / total;
  const c = state.chiPct / total;
  const clamp = (v) => Math.max(5, Math.min(94, Math.round(v)));
  const surfaceBoost = c > 0 ? Math.min(1, c / 0.05) * 0.5 + c * 1.4 : 0;
  const pb = clamp(z * 118 + b * 68 + surfaceBoost * 18);
  const cr3 = clamp(z * 110 + b * 58 + surfaceBoost * 20);
  const cr6 = clamp(b * 68 + surfaceBoost * 62 + z * 12);
  const mbPos = clamp(b * 92 + z * 95 + surfaceBoost * 14);
  const azoNeg = clamp(b * 62 + surfaceBoost * 82 + z * 8);
  return { pb, cr3, cr6, mbPos, azoNeg, overall: Math.round((pb + cr6 + mbPos + azoNeg) / 4) };
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => { el.hidden = true; }, 2500);
}

// Init 3D Scene (even if intro shows first, ready instantly when switching!)
const canvasHost = document.getElementById('canvasHost');
const scene = new AgroScene3D(canvasHost, {
  onSelectPart: (pid) => {
    state.selectedPartId = pid;
    showPartDetailCard(pid);
    if (state.view === 'workbench' && state.tab === 'parts') renderInspector();
  },
});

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

  state.gateClosed = state.gateMode === 'auto'
    ? state.level === 'BAHAYA' && state.confirmTicks >= 2
    : state.gateMode === 'close';

  const eff = computeChemEfficiency();
  scene.updateTelemetry(state, eff.overall / 100, state.scenario, state.isRaining);
  audio.setState(state.scenario, state.gateClosed, state.level, state.isRaining);

  if (pushTrend) {
    state.trend.push({ pH: state.pH, tds: state.tds, deltaE: state.deltaE });
    if (state.trend.length > 26) state.trend.shift();
  }

  if (triggerLog) {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} WIB`;
    const hex = rgbToHex(state.rgb);
    if (state.level === 'BAHAYA') {
      state.logs.unshift({
        time: ts,
        date: isEn() ? 'Live Sim' : 'Simulasi Live',
        type: 'BAHAYA',
        desc: `pH ${state.pH.toFixed(1)} · TDS ${Math.round(state.tds)} · ΔE ${Math.round(state.deltaE)}`,
        hex,
        score: state.score,
        action: isEn() ? 'Auto close + DLH log' : 'Tutup Otomatis + Log DLH',
      });
      state.telegramMsg = isEn()
        ? `Alert: suspected textile discharge (${hex}). pH ${state.pH.toFixed(1)}, TDS ${Math.round(state.tds)} ppm, score ${state.score}. Gate closed and logged for the agency.`
        : `Peringatan: dugaan limbah tekstil (${hex}). pH ${state.pH.toFixed(1)}, TDS ${Math.round(state.tds)} ppm, skor ${state.score}. Pintu ditutup dan bukti disimpan untuk DLH.`;
      audio.playAlert('BAHAYA');
    } else if (state.level === 'WASPADA') {
      state.telegramMsg = isEn()
        ? `Watch: early shift (pH ${state.pH.toFixed(1)}, ΔE ${Math.round(state.deltaE)}, score 2). Rechecking in 30 s.`
        : `Waspada: perubahan awal (pH ${state.pH.toFixed(1)}, ΔE ${Math.round(state.deltaE)}, skor 2). Cek ulang 30 detik.`;
      audio.playAlert('WASPADA');
    } else if (state.turbidity >= 100) {
      state.telegramMsg = isEn()
        ? `Safe (rain runoff): turbidity ${Math.round(state.turbidity)} NTU, pH ${state.pH.toFixed(1)}, TDS ${Math.round(state.tds)} ppm. Gate remains open.`
        : `Aman (hujan berlumpur): kekeruhan ${Math.round(state.turbidity)} NTU, pH ${state.pH.toFixed(1)}, TDS ${Math.round(state.tds)} ppm. Pintu tetap terbuka.`;
    } else {
      state.telegramMsg = isEn()
        ? `Normal: Cikijing baseline stable (pH ${state.pH.toFixed(1)}, TDS ${Math.round(state.tds)} ppm, score ${state.score}).`
        : `Normal: parameter Sungai Cikijing stabil (pH ${state.pH.toFixed(1)}, TDS ${Math.round(state.tds)} ppm, skor ${state.score}).`;
    }
    if (state.logs.length > 10) state.logs.pop();
  }

  updateViewportBadges();
}

function applyScenario(id, triggerLog = true) {
  const s = SCENARIOS[id];
  if (!s) return;
  state.scenario = id;
  state.pH = s.pH;
  state.tds = s.tds;
  if (state.isRaining) {
    state.turbidity = Math.min(260, Math.max(s.turbidity, 145) + (id === 'normal' ? 0 : 20));
    if (id === 'normal') {
      // Rain muddies normal river water without pushing pH/TDS into textile range
      state.rgb = [148, 114, 78];
      state.clear = 118;
      state.deltaE = 24;
    } else {
      state.rgb = [...s.rgb];
      state.clear = s.clear;
      state.deltaE = s.deltaE;
    }
  } else {
    state.turbidity = s.turbidity;
    state.rgb = [...s.rgb];
    state.clear = s.clear;
    state.deltaE = s.deltaE;
  }
  state.confirmTicks = id === 'azo' || id === 'black' || (id === 'watch' && state.isRaining) ? 2 : 0;

  document.querySelectorAll('.scn-btn[data-scn]').forEach((b) => b.classList.toggle('active', b.dataset.scn === id));
  const rainBtn = document.getElementById('btnRainToggle');
  if (rainBtn) {
    rainBtn.classList.toggle('active', state.isRaining);
    rainBtn.setAttribute('aria-pressed', String(state.isRaining));
    rainBtn.textContent = state.isRaining ? t().rainOn : t().rainOff;
  }
  recomputeLive(true, triggerLog);
  if (state.view === 'workbench' || state.view === 'webapp') renderInspector();
  if (triggerLog) {
    const rainTxt = state.isRaining ? (isEn() ? ' + Rain' : ' + Hujan') : '';
    showToast(`${isEn() ? s.labelEn : s.label}${rainTxt} → ${levelLabel(state.level)} (${t().scoreWord} ${state.score})`);
  }
}

function updateViewportBadges() {
  const v = VERSIONS[state.version];
  const dot = document.getElementById('vpStatusDot');
  dot.className = 'dot ' + (state.level === 'BAHAYA' ? 'live-red' : state.level === 'WASPADA' ? 'live-amber' : 'live-green');
  document.getElementById('vpStatusText').textContent = `${isEn() ? v.shortEn : v.short} · ${PARTS.length} ${isEn() ? 'parts' : 'part'} · ${levelLabel(state.level)}`;
  document.getElementById('vpChipMetrics').textContent =
    `pH ${state.pH.toFixed(1).replace('.', isEn() ? '.' : ',')} · TDS ${Math.round(state.tds)} · ΔE ${Math.round(state.deltaE)} · ${t().scoreWord} ${state.score}`;

  const hidden = scene.getHiddenCount();
  const hPill = document.getElementById('vpHiddenPill');
  hPill.hidden = hidden === 0;
  document.getElementById('vpHiddenCount').textContent = `${hidden} ${t().hiddenSuffix}`;
  document.getElementById('btnShowAll').textContent = t().showAll;
}

function applyStaticLabels() {
  const L = t();
  document.getElementById('navIntro').textContent = L.navIntro;
  document.getElementById('navHow').textContent = L.navHow;
  document.getElementById('navHusk').textContent = L.navHusk;
  document.getElementById('nav3d').textContent = L.nav3d;
  document.getElementById('navSim').textContent = L.navSim;
  document.getElementById('navPoster').textContent = L.navPoster;
  document.getElementById('posterLbTitle').textContent = L.poster.lbTitle;
  document.getElementById('btnClosePosterLb').textContent = L.poster.closeLb;
  document.getElementById('phoneCaption').textContent = L.phoneHint;
  document.getElementById('btnTestBuzzerPush').textContent = isEn() ? 'Test' : 'Tes';
  document.getElementById('btnVerV1').textContent = L.verV1;
  document.getElementById('btnVerV2').textContent = L.verV2;
  document.getElementById('soundLabel').textContent = state.soundOn ? L.soundOn : L.soundOff;
  document.getElementById('btnSound').classList.toggle('active', state.soundOn);
  document.getElementById('btnBackdrop').textContent = L.backdrop[scene.backdropKey];
  document.getElementById('scnLabel').textContent = L.scnLabel;
  document.querySelectorAll('.cam-btn').forEach((b) => { b.textContent = L.cam[b.dataset.cam] || b.textContent; });
  document.querySelectorAll('.scn-btn[data-scn]').forEach((b) => { b.textContent = L.scnShort[b.dataset.scn] || b.textContent; });
  const rainBtn = document.getElementById('btnRainToggle');
  if (rainBtn) {
    rainBtn.textContent = state.isRaining ? L.rainOn : L.rainOff;
    rainBtn.classList.toggle('active', state.isRaining);
    rainBtn.setAttribute('aria-pressed', String(state.isRaining));
  }
  document.getElementById('lblExplode').textContent = L.dock.explode;
  document.getElementById('btnXray').textContent = L.dock.xray;
  document.getElementById('btnWater').textContent = L.dock.water;
  document.getElementById('btnDebris').textContent = L.dock.trash;
  document.getElementById('btnClearDebris').textContent = L.dock.cleanTrash;
  document.getElementById('btnAssembly').textContent = L.dock.asm;
  document.getElementById('btnRotate').textContent = L.dock.rotate;
  document.getElementById('btnReset').textContent = L.dock.reset;
  document.getElementById('kDims').textContent = L.partCard.dims;
  document.getElementById('kPin').textContent = L.partCard.pin;
  document.getElementById('kPrice').textContent = L.partCard.price;
  document.getElementById('kMesh').textContent = L.partCard.mesh;
  document.getElementById('btnIsolateSelected').textContent = L.partCard.isolate;
  document.getElementById('btnFocusSelected').textContent = L.partCard.focus;
  document.getElementById('btnAsmPrev').textContent = L.asmCard.prev;
  document.getElementById('btnAsmNext').textContent = L.asmCard.next;
  document.getElementById('btnAsmExit').textContent = L.asmCard.exit;
  document.getElementById('helpTitle').textContent = L.helpTitle;
  document.getElementById('helpBody').innerHTML = `
    <div class="shortcut-grid">
      ${L.shortcuts.map(([k, d]) => `<div class="sc-row"><span class="kbd">${k}</span><span>${d}</span></div>`).join('')}
    </div>
    <div class="callout info" style="margin-top:12px">${L.helpNote}</div>`;
  document.getElementById('btnLangId').classList.toggle('active', state.lang === 'id');
  document.getElementById('btnLangEn').classList.toggle('active', state.lang === 'en');
  if (state.selectedPartId) showPartDetailCard(state.selectedPartId);
  if (state.assemblyStep !== null) showAssemblyStep(state.assemblyStep);
  updateViewportBadges();
}

function showView(view, camPreset = null) {
  state.view = view;
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));

  const isSplit = view === 'workbench' || view === 'webapp';
  document.getElementById('pageIntro').hidden = view !== 'intro';
  document.getElementById('pageHow').hidden = view !== 'how';
  document.getElementById('pageHusk').hidden = view !== 'husk';
  document.getElementById('pagePoster').hidden = view !== 'poster';
  document.getElementById('workspaceRoot').hidden = !isSplit;
  document.getElementById('versionSwitcher').hidden = !isSplit;
  document.getElementById('btnBackdrop').hidden = !isSplit;
  document.getElementById('inspectorPane').hidden = view !== 'workbench';
  document.getElementById('phonePane').hidden = view !== 'webapp';

  if (view === 'intro') renderIntroPage();
  if (view === 'how') renderHowPage();
  if (view === 'husk') renderHuskPage();
  if (view === 'poster') renderPosterPage();
  if (isSplit) {
    renderTabs();
    renderInspector();
    requestAnimationFrame(() => {
      scene.forceResize();
      if (camPreset) {
        scene.setCameraPreset(camPreset);
        document.querySelectorAll('.cam-btn').forEach((x) => x.classList.toggle('active', x.dataset.cam === camPreset));
      }
    });
  }
}

// ======================== EDITORIAL PAGES ========================
const MAP_INFO = {
  industri: {
    id: 'Zona Industri Tekstil (Hulu): sumber potensial limbah pencelupan (Cr, Pb, zat warna) yang masuk ke aliran sungai bila pengolahan tidak optimal.',
    en: 'Textile Industrial Zone (Upstream): source of dyeing effluent (Cr, Pb, synthetic dyes) entering the river when treatment falls short.',
  },
  sungai: {
    id: 'Sungai Cikijing: saluran irigasi utama sepanjang kawasan Rancaekek. Rawan pembuangan limbah malam hari (midnight dumping) saat hujan.',
    en: 'Cikijing River: primary irrigation artery for Rancaekek, vulnerable to illegal night discharges during rain.',
  },
  jelegong: {
    id: 'Desa Jelegong (Area Terdampak): bagian dari >1.200 ha sawah terdampak limbah cair; lokasi kandidat utama demplot awal 0,5 ha.',
    en: 'Jelegong Village (Affected Area): part of >1,200 ha of affected paddy fields and primary candidate site for the 0.5 ha pilot.',
  },
  linggar: {
    id: 'Desa Linggar (Area Terdampak): lahan sawah produktif yang mengalami penurunan hasil panen akibat akumulasi limbah dan perubahan warna air.',
    en: 'Linggar Village (Affected Area): productive farmland facing lower yields from accumulated effluent and discolored irrigation water.',
  },
  bojongloa: {
    id: 'Desa Bojongloa (Hilir): menerima aliran lanjutan dari DAS Cikijing, membutuhkan perlindungan agar pencemaran tidak meluas ke petak baru.',
    en: 'Bojongloa Village (Downstream): receives continuing Cikijing flow and needs protection to stop further spread.',
  },
  pilot: {
    id: 'Titik Pilot AgroResilience (0,5 ha): 1 unit Smart AutoGate, filter Biochar-Zeosilika, 0,25 ha petak perlakuan + 0,25 ha petak kontrol selama 7 bulan.',
    en: 'AgroResilience Pilot (0.5 ha): 1 Smart AutoGate, Biochar-Zeosilica filter, 0.25 ha treated + 0.25 ha control plot over 7 months.',
  },
};

function renderIntroPage() {
  const d = t().intro;
  const el = document.getElementById('pageIntro');
  const mapTxt = MAP_INFO[state.mapSelected]?.[state.lang] || MAP_INFO.jelegong.id;
  el.innerHTML = `
    <div class="editorial-wrap">
      <h2 class="ed-title">${d.title}</h2>
      <p class="ed-lead">${d.lead}</p>
      <div class="cta-row">
        <button class="btn-primary" id="introHow">${d.ctaHow}</button>
        <button class="btn-moss" id="intro3d">${d.cta3d}</button>
        <button class="btn-secondary" id="introSim">${d.ctaSim}</button>
        <button class="btn-secondary" id="introPoster">${d.ctaPoster}</button>
      </div>

      <div class="stat-grid" style="margin-bottom:8px">
        ${d.stats.map(([v, l]) => `<div class="stat-card"><div class="stat-val">${v}</div><div class="stat-lbl">${l}</div></div>`).join('')}
      </div>
      <p class="source-note" style="margin-bottom:24px">${d.statsSource}</p>

      <div class="ed-card">
        <h2>${d.mapTitle}</h2>
        <p>${d.mapSub}</p>
        <div class="map-box">
          <svg viewBox="0 0 800 245" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Peta skematik DAS Cikijing Rancaekek">
            <!-- Affected paddy zone (>1,200 ha) -->
            <rect x="210" y="34" width="548" height="178" rx="18" fill="#dfe8d4" stroke="#9ab088" stroke-width="2" stroke-dasharray="6 5" />
            <text x="485" y="57" text-anchor="middle" font-size="13" font-weight="700" fill="#3a4f31" font-family="Plus Jakarta Sans, sans-serif">
              ${isEn() ? 'Affected Paddy Belt (>1,200 hectares · Rancaekek)' : 'Hamparan Sawah Terdampak (>1.200 hektare · Rancaekek)'}
            </text>

            <!-- River Cikijing flowing left to right -->
            <path d="M 30 128 C 160 112, 240 146, 390 126 C 530 108, 630 138, 770 122" fill="none" stroke="#809dad" stroke-width="18" stroke-linecap="round" />
            <path d="M 30 128 C 160 112, 240 146, 390 126 C 530 108, 630 138, 770 122" fill="none" stroke="#5b7c8e" stroke-width="2" stroke-dasharray="8 8" />

            <!-- Industrial zone -->
            <g class="map-node" data-map="industri">
              <rect x="34" y="74" width="128" height="96" rx="12" fill="#e6cdc5" stroke="#962e2a" stroke-width="${state.mapSelected === 'industri' ? 3.5 : 1.8}" />
              <text x="98" y="114" text-anchor="middle" font-size="12" font-weight="700" fill="#6b221e" font-family="Space Grotesk, sans-serif">${isEn() ? 'Textile Zone' : 'Zona Industri'}</text>
              <text x="98" y="133" text-anchor="middle" font-size="10.5" fill="#7c3631" font-family="Plus Jakarta Sans, sans-serif">${isEn() ? 'Upstream' : 'Hulu'}</text>
            </g>

            <!-- River label -->
            <g class="map-node" data-map="sungai">
              <rect x="194" y="150" width="128" height="30" rx="8" fill="#fffdf8" stroke="#5b7c8e" stroke-width="${state.mapSelected === 'sungai' ? 3 : 1.4}" />
              <text x="258" y="169" text-anchor="middle" font-size="11" font-weight="700" fill="#3a5666" font-family="Space Grotesk, sans-serif">Sungai Cikijing</text>
            </g>

            <!-- Village markers -->
            <g class="map-node" data-map="jelegong">
              <circle cx="330" cy="108" r="17" fill="#c9a276" stroke="#5c4033" stroke-width="${state.mapSelected === 'jelegong' ? 3.5 : 1.8}" />
              <text x="330" y="84" text-anchor="middle" font-size="11.5" font-weight="700" fill="#432d23" font-family="Space Grotesk, sans-serif">Jelegong</text>
            </g>
            <g class="map-node" data-map="linggar">
              <circle cx="515" cy="156" r="17" fill="#c9a276" stroke="#5c4033" stroke-width="${state.mapSelected === 'linggar' ? 3.5 : 1.8}" />
              <text x="515" y="189" text-anchor="middle" font-size="11.5" font-weight="700" fill="#432d23" font-family="Space Grotesk, sans-serif">Linggar</text>
            </g>
            <g class="map-node" data-map="bojongloa">
              <circle cx="685" cy="106" r="17" fill="#c9a276" stroke="#5c4033" stroke-width="${state.mapSelected === 'bojongloa' ? 3.5 : 1.8}" />
              <text x="685" y="82" text-anchor="middle" font-size="11.5" font-weight="700" fill="#432d23" font-family="Space Grotesk, sans-serif">Bojongloa</text>
            </g>

            <!-- Pilot marker -->
            <g class="map-node" data-map="pilot">
              <rect x="372" y="110" width="90" height="32" rx="8" fill="#4a6741" stroke="#fffdf8" stroke-width="${state.mapSelected === 'pilot' ? 3.5 : 2}" />
              <text x="417" y="130" text-anchor="middle" font-size="11" font-weight="700" fill="#fffdf8" font-family="Space Grotesk, sans-serif">Pilot 0,5 ha</text>
            </g>
          </svg>
          <div class="map-detail">${mapTxt}</div>
        </div>
        <div class="doc-grid">
          <figure class="doc-card">
            <img src="./assets/citarum_scale.jpg" alt="${isEn() ? 'Citarum River alongside rice paddies in Karawang (2025)' : 'Sungai Citarum di sisi sawah, Karawang (2025)'}" loading="lazy" />
            <figcaption class="doc-cap">
              <strong>${isEn() ? 'Citarum River beside paddies (2025)' : 'Sungai Citarum di sisi sawah (2025)'}</strong>
              ${isEn() ? 'Main river embankment next to irrigated fields.' : 'Tanggul sungai utama di tepi lahan sawah.'}
              <span class="doc-credit"><a href="https://commons.wikimedia.org/wiki/File%3ACitarum_River_in_Segaran%2C_Batujaya%2C_Karawang_%282025%29.jpg" target="_blank" rel="noopener">Cun Cun · CC BY-SA 4.0</a></span>
            </figcaption>
          </figure>
          <figure class="doc-card">
            <img src="./assets/bendung_walahar.jpg" alt="${isEn() ? 'Walahar Weir on the Citarum River' : 'Bendung Walahar di Sungai Citarum'}" loading="lazy" />
            <figcaption class="doc-cap">
              <strong>${isEn() ? 'Bendung Walahar, Citarum' : 'Bendung Walahar, Citarum'}</strong>
              ${isEn() ? 'Main river scale; AutoGate targets small village intakes.' : 'Skala sungai besar; alat menyasar pintu sadap desa.'}
              <span class="doc-credit"><a href="https://commons.wikimedia.org/wiki/File%3ABendung_Walahar.jpg" target="_blank" rel="noopener">Herusutimbul · CC BY-SA 4.0</a></span>
            </figcaption>
          </figure>
        </div>
      </div>

      <div class="ed-card">
        <h2>${d.scaleTitle}</h2>
        <div class="scale-bars">
          <div class="scale-row"><strong class="mono">${d.scaleItems[0][0]}</strong><div class="scale-track"><div class="scale-fill" style="width:100%;background:#962e2a"></div></div></div>
          <div class="scale-row"><span style="grid-column:2;margin-top:-6px;font-size:11px;color:var(--text-subtle)">${d.scaleItems[0][1]}</span></div>
          <div class="scale-row"><strong class="mono">${d.scaleItems[1][0]}</strong><div class="scale-track"><div class="scale-fill" style="width:14%;background:#a35733"></div></div></div>
          <div class="scale-row"><span style="grid-column:2;margin-top:-6px;font-size:11px;color:var(--text-subtle)">${d.scaleItems[1][1]}</span></div>
          <div class="scale-row"><strong class="mono">${d.scaleItems[2][0]}</strong><div class="scale-track"><div class="scale-fill" style="width:2.5%;min-width:14px;background:#4a6741"></div></div></div>
          <div class="scale-row"><span style="grid-column:2;margin-top:-6px;font-size:11px;color:var(--text-subtle)">${d.scaleItems[2][1]}</span></div>
        </div>
        <h3 style="font-family:var(--font-display);font-size:14px;color:var(--brown-dark);margin:16px 0 4px">${d.yieldTitle}</h3>
        <div class="yield-grid">
          <div class="yield-box">
            <div style="display:flex;justify-content:space-between;font-size:12px"><span>${d.yieldNormal}</span><strong class="mono">6 t/ha</strong></div>
            <div class="yield-bar" style="width:100%;background:#4a6741"></div>
          </div>
          <div class="yield-box">
            <div style="display:flex;justify-content:space-between;font-size:12px"><span>${d.yieldPolluted}</span><strong class="mono">${isEn() ? '2–3.5 t/ha' : '2–3,5 t/ha'}</strong></div>
            <div class="yield-bar" style="width:46%;background:#962e2a"></div>
          </div>
        </div>
        <p class="source-note" style="margin-top:8px">${d.yieldSource}</p>
      </div>

      <div class="ed-card">
        <h2>${d.whyTitle}</h2>
        <ul class="ed-list">
          ${d.whyPoints.map(([k, v]) => `<li><strong>${k}</strong> ${v}</li>`).join('')}
        </ul>
        <details class="qa-acc" style="margin-top:12px">
          <summary>${d.cmpTitle}</summary>
          <div class="qa-body">
            <table class="data-table" style="margin-bottom:6px">
              <thead><tr>${d.cmpHeaders.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
              <tbody>
                ${d.cmpRows.map((r, i) => `<tr class="${i === 3 ? 'highlight-row' : ''}">${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}
              </tbody>
            </table>
            <p class="source-note">${d.cmpNote}</p>
          </div>
        </details>
      </div>
    </div>`;
  el.querySelectorAll('[data-map]').forEach((node) => {
    node.onclick = () => { state.mapSelected = node.dataset.map; renderIntroPage(); };
  });
  el.querySelector('#introHow').onclick = () => showView('how');
  el.querySelector('#intro3d').onclick = () => showView('workbench', 'iso');
  el.querySelector('#introSim').onclick = () => showView('webapp', 'iso');
  el.querySelector('#introPoster').onclick = () => showView('poster');
}

function renderHowPage() {
  const d = t().how;
  const rows = SCORE_TABLE[state.lang];
  const m = state.howMat;
  const pollutants = [
    { name: 'Pb²⁺', charge: '+', ok: m.zeolite || m.biochar,
      why: m.zeolite ? (isEn() ? 'Caught by zeolite ion exchange' : 'Tukar ion di zeolit') : m.biochar ? (isEn() ? 'Weakly held by biochar' : 'Terserap sebagian di biochar') : (isEn() ? 'Slips through' : 'Lolos') },
    { name: 'Cr³⁺', charge: '+', ok: m.zeolite || m.biochar,
      why: m.zeolite ? (isEn() ? 'Caught in zeolite pores' : 'Masuk rongga zeolit') : m.biochar ? (isEn() ? 'Held slightly by biochar' : 'Tertahan sebagian') : (isEn() ? 'Slips through' : 'Lolos') },
    { name: 'Cr(VI)', charge: '−', ok: m.biochar || m.chitosan,
      why: m.biochar && m.chitosan ? (isEn() ? 'Reduced + bound by chitosan' : 'Direduksi biochar + diikat kitosan') : m.biochar ? (isEn() ? 'Reduced to Cr(III) by biochar' : 'Direduksi biochar jadi Cr(III)') : m.chitosan ? (isEn() ? 'Bound by −NH₃⁺' : 'Diikat gugus −NH₃⁺') : (isEn() ? 'Repelled by zeolite' : 'Ditolak zeolit (−)') },
    { name: isEn() ? 'Basic Dye' : 'Warna Basa', charge: '+', ok: m.zeolite || m.biochar,
      why: m.zeolite && m.biochar ? (isEn() ? 'Trapped in pores & (−) sites' : 'Pori biochar + muatan (−) zeolit') : m.zeolite ? (isEn() ? 'Pulled by negative zeolite' : 'Ditarik muatan (−) zeolit') : m.biochar ? (isEn() ? 'Trapped in carbon pores' : 'Masuk pori biochar') : (isEn() ? 'Slips through' : 'Lolos') },
    { name: 'Azo / Reactive', charge: '−', ok: m.chitosan,
      why: m.chitosan ? (isEn() ? 'Captured by chitosan (+)' : 'Ditarik kitosan (+)') : (isEn() ? 'Repelled without chitosan' : 'Ditolak tanpa kitosan') },
  ];

  const el = document.getElementById('pageHow');
  el.innerHTML = `
    <div class="editorial-wrap">
      <h2 class="ed-title" style="margin-bottom:16px">${d.title}</h2>

      ${d.steps.map((s) => `
        <div class="how-step">
          <div class="how-num">${s.n}</div>
          <div class="how-step-body">
            <h3>${s.title}</h3>
            <p>${s.body}</p>
          </div>
          <button class="btn-outline" data-jump-cam="${s.cam}">${d.jumpBtn}</button>
        </div>`).join('')}

      <div class="ed-card" style="margin-top:18px">
        <h2>${d.chemTitle}</h2>
        <p>${d.chemSub}</p>
        <div class="mat-toggle-row">
          <button class="mat-pill ${m.biochar ? 'active' : ''}" data-mat="biochar"><span class="dot-m"></span>Biochar (55%)</button>
          <button class="mat-pill ${m.zeolite ? 'active' : ''}" data-mat="zeolite"><span class="dot-m"></span>${isEn() ? 'Zeolite (40%)' : 'Zeolit (40%)'}</button>
          <button class="mat-pill ${m.chitosan ? 'active' : ''}" data-mat="chitosan"><span class="dot-m"></span>${isEn() ? 'Chitosan (5%)' : 'Kitosan (5%)'}</button>
        </div>
        <div class="pollutant-grid">
          ${pollutants.map((p) => `
            <div class="pol-card ${p.ok ? 'caught' : 'missed'}">
              <span class="pol-charge">${isEn() ? 'Charge' : 'Muatan'} ${p.charge}</span>
              <div class="pol-name">${p.name}</div>
              <div class="pol-state">${p.ok ? (isEn() ? 'Captured' : 'Tertangkap') : (isEn() ? 'Passes through' : 'Lolos')}</div>
              <div class="pol-why">${p.why}</div>
            </div>`).join('')}
        </div>
      </div>

      <div class="ed-card">
        <h2>${isEn() ? 'Field context & technical details' : 'Dokumentasi lapangan & tanya-jawab teknis'}</h2>
        <div class="doc-grid" style="margin-top:8px">
          <figure class="doc-card">
            <img src="./assets/pintu_tasik.jpg" alt="${isEn() ? 'Manual tertiary intake gate in Tasikmalaya, West Java' : 'Pintu sadap tersier manual di Tasikmalaya, Jawa Barat'}" loading="lazy" />
            <figcaption class="doc-cap">
              <strong>${isEn() ? 'Tertiary intake gate (Tasikmalaya)' : 'Pintu sadap tersier (Tasikmalaya)'}</strong>
              ${isEn() ? 'Small ±0.5–1.5 m frame ready for actuator retrofit.' : 'Rangka ±0,5–1,5 m siap di-retrofit aktuator & bypass.'}
              <span class="doc-credit"><a href="https://commons.wikimedia.org/wiki/File%3ACideres%2C_Sukamenak%2C_Sukaresik%2C_Tasikmalaya%2C_Jawa_Barat%2C_Indonesia_-_panoramio_%2810%29.jpg" target="_blank" rel="noopener">Wikimedia · CC BY 3.0</a></span>
            </figcaption>
          </figure>
          <figure class="doc-card">
            <img src="./assets/pintu_burangkeng.jpg" alt="${isEn() ? 'Manual screw sluice gates and overflow weir, West Java' : 'Pintu ulir manual dan pelimpah overflow, Jawa Barat'}" loading="lazy" />
            <figcaption class="doc-cap">
              <strong>${isEn() ? 'Screw gate + overflow (Situ Burangkeng)' : 'Pintu ulir + pelimpah (Situ Burangkeng)'}</strong>
              ${isEn() ? 'Overflow weir lets excess rain spill safely past.' : 'Pelimpah kiri membuang air hujan saat pintu ditutup.'}
              <span class="doc-credit"><a href="https://commons.wikimedia.org/wiki/File%3ABendung_situ_Burangkeng.jpg" target="_blank" rel="noopener">Dasnusantara · CC BY-SA 4.0</a></span>
            </figcaption>
          </figure>
        </div>

        <div class="qa-stack">
          <details class="qa-acc">
            <summary>${d.scoreTitle}</summary>
            <div class="qa-body">
              <table class="data-table" style="margin:0">
                <thead><tr><th>Parameter</th><th>+0</th><th>+1</th><th>+2</th></tr></thead>
                <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
              </table>
            </div>
          </details>
          <details class="qa-acc">
            <summary>${isEn() ? 'How does this scale to Citarum River?' : 'Bagaimana penerapan di skala Sungai Citarum?'}</summary>
            <div class="qa-body">
              <ul class="ed-list">
                ${isEn()
                  ? '<li><strong>Tertiary gates only:</strong> Installs on 0.5–1.5 m village intakes (or retrofits manual screw gates), never dams Citarum.</li><li><strong>Basin network:</strong> Wireless LoRa/4G bank nodes alert downstream gates early, complementing KLHK ONLIMO stations.</li><li><strong>Permits & funding:</strong> Permanent units coordinate with BBWS Citarum / Dinas SDA via Dana Desa, APBD, or CSR.</li>'
                  : '<li><strong>Pintu sadap tersier:</strong> Dipasang di saluran ±0,5–1,5 m (atau retrofit pintu ulir manual), bukan membendung Citarum.</li><li><strong>Jaringan DAS:</strong> Node LoRa/4G di tepi sungai utama mengirim peringatan dini sebagai pelengkap stasiun ONLIMO KLHK.</li><li><strong>Izin & dana:</strong> Koordinasi BBWS Citarum / Dinas SDA; replikasi melalui Dana Desa, APBD, atau CSR.</li>'}
              </ul>
            </div>
          </details>
          <details class="qa-acc">
            <summary>${isEn() ? 'When closed: overflow, auto-reopen & DLH enforcement' : 'Saat pintu ditutup: overflow, buka ulang & wewenang DLH'}</summary>
            <div class="qa-body">
              <ul class="ed-list">
                ${isEn()
                  ? '<li><strong>No flooding:</strong> Waste continues down the main river; an overflow spillway returns rain runoff, and the filter catches 10–15 s residue.</li><li><strong>Auto-reopen:</strong> Upstream bypass keeps sensing and reopens after score 0–1 holds for 15–30 min (plus manual PIN override).</li><li><strong>DLH authority:</strong> Students/device never issue fines; RGB/pH/TDS logs go to DLH for official inspection (Permen LHK P.16/2019 & PP 22/2021).</li>'
                  : '<li><strong>Anti-meluap:</strong> Limbah tetap mengalir di sungai utama; pelimpah overflow membuang air hujan, sisa 10–15 dtk ditahan filter.</li><li><strong>Buka otomatis:</strong> Pipa bypass hulu terus memantau dan membuka pintu saat skor 0–1 stabil 15–30 mnt (ada PIN manual).</li><li><strong>Kewenangan DLH:</strong> Alat/mahasiswa tidak memberi denda; log RGB/pH/TDS diserahkan ke DLH (Permen LHK P.16/2019 & PP 22/2021).</li>'}
              </ul>
            </div>
          </details>
          <details class="qa-acc">
            <summary>${isEn() ? 'Wired vs. wireless sensor probes?' : 'Sensor pakai kabel atau nirkabel?'}</summary>
            <div class="qa-body">
              <ul class="ed-list">
                ${isEn()
                  ? '<li><strong>Wired (1–2 m):</strong> Cheaper and storm-proof—no second ESP32 or battery needed.</li><li><strong>Wireless (50–200 m upstream):</strong> Use ESP-NOW or LoRa for earlier upstream warnings.</li>'
                  : '<li><strong>Kabel tersembunyi (1–2 m):</strong> Lebih murah dan stabil tanpa ESP32 atau baterai kedua.</li><li><strong>Nirkabel (50–200 m di hulu):</strong> Pakai ESP-NOW / LoRa bila ingin peringatan datang lebih awal.</li>'}
              </ul>
            </div>
          </details>
        </div>

        <div class="cta-row" style="margin:14px 0 0">
          <button class="btn-primary" id="howHusk">${isEn() ? 'Husk to Filter' : 'Pengolahan Sekam'}</button>
          <button class="btn-moss" id="howSim">${d.trySimBtn}</button>
          <button class="btn-secondary" id="how3d">${t().intro.cta3d}</button>
        </div>
      </div>
    </div>`;
  el.querySelectorAll('[data-jump-cam]').forEach((b) => {
    b.onclick = () => showView('workbench', b.dataset.jumpCam);
  });
  el.querySelectorAll('[data-mat]').forEach((b) => {
    b.onclick = () => {
      state.howMat[b.dataset.mat] = !state.howMat[b.dataset.mat];
      renderHowPage();
    };
  });
  el.querySelector('#howHusk').onclick = () => showView('husk');
  el.querySelector('#howSim').onclick = () => showView('webapp', 'iso');
  el.querySelector('#how3d').onclick = () => showView('workbench', 'iso');
}

const HUSK_ROUTES = {
  village: {
    label: { id: 'Jalur Desa (Pilot 0,5 ha)', en: 'Village Route (0.5 ha Pilot)' },
    note: {
      id: 'Di desa, sekam dipirolisis jadi biochar kaya silika, lalu dicampur zeolit alam dan kitosan tanpa bahan kimia keras.',
      en: 'At village scale, pyrolysis turns husk into silica-rich biochar blended with natural zeolite and chitosan without harsh chemicals.',
    },
    steps: [
      { id: { t: 'Cuci & jemur', m: 'Persiapan', d: 'Bilas sekam lalu jemur kering agar asap pirolisis tipis.' },
        en: { t: 'Wash & dry', m: 'Prep', d: 'Rinse and sun-dry husk so pyrolysis runs cleanly.' } },
      { id: { t: 'Pirolisis tertutup', m: '400–500 °C', d: 'Tungku drum tertutup menghasilkan biochar hitam berpori (~32%), bukan abu putih.' },
        en: { t: 'Closed pyrolysis', m: '400–500 °C', d: 'Closed drum kiln yields porous black biochar (~32%), not white ash.' } },
      { id: { t: 'Aktivasi zeolit', m: 'Granul 1–2 mm', d: 'Rendam zeolit 1–2 mm di air panas + asam sitrat / NaCl, lalu bilas netral.' },
        en: { t: 'Mild zeolite wash', m: '1–2 mm granules', d: 'Soak 1–2 mm zeolite in hot water with citric acid or salt, rinse neutral.' } },
      { id: { t: 'Campur & pelet', m: '55 : 40 : 5', d: 'Padukan 55% biochar, 40% zeolit, dan 5% tapioka / kitosan (cuka 1–2%).' },
        en: { t: 'Blend & pellet', m: '55 : 40 : 5', d: 'Mix 55% biochar, 40% zeolite, and 5% tapioca / chitosan (1–2% vinegar).' } },
      { id: { t: 'Muat bak filter', m: 'Kantong jaring', d: 'Kemas ke kantong mesh 0,5–0,8 mm di keranjang sekat; jenuh → kelola via DLH.' },
        en: { t: 'Load filter bay', m: 'Mesh bags', d: 'Pack into 0.5–0.8 mm mesh bags inside baffle baskets; spent → handle via DLH.' } },
    ],
  },
  lab: {
    label: { id: 'Uji Kolom & Akhir Pakai', en: 'Column Test & End-of-Life' },
    note: {
      id: 'Alur uji aliran kolom filter memakai 4 sensor air di Bulan 2 serta penanganan kantong jenuh secara aman bersama mitra DLH.',
      en: 'Month 2 column flow checks with the four water sensors plus controlled handling of spent filter bags with DLH partners.',
    },
    steps: [
      { id: { t: 'Isi 3 sekat', m: '55 : 40 : 5', d: 'Susun kantong jaring Biochar, Zeolit 1–2 mm, dan Kitosan berurutan di bak filter.' },
        en: { t: 'Pack 3 stages', m: '55 : 40 : 5', d: 'Load Biochar, 1–2 mm Zeolite, and Chitosan mesh bags sequentially.' } },
      { id: { t: 'Uji aliran', m: 'Tangki demo', d: 'Alirkan air sampel berwarna untuk memeriksa kestabilan debit dan tidak ada serbuk hanyut.' },
        en: { t: 'Flow check', m: 'Demo tank', d: 'Run dyed water through the column to check steady flow and zero washout.' } },
      { id: { t: 'Baca 4 sensor', m: 'RGB, pH, TDS', d: 'Bandingkan ΔE warna, pH, TDS, dan kekeruhan sebelum dan sesudah melewati filter.' },
        en: { t: '4-sensor check', m: 'RGB, pH, TDS', d: 'Compare color ΔE, pH, TDS, and turbidity before and after the filter.' } },
      { id: { t: 'Ganti kantong', m: '±5 menit', d: 'Angkat kantong lama saat warna keluaran naik atau debit mulai melambat.' },
        en: { t: 'Swap bags', m: '~5 minutes', d: 'Lift out spent mesh cartridges once outlet color rises or flow slows.' } },
      { id: { t: 'Kelola aman B3', m: 'Mitra DLH', d: 'Keringkan untuk stabilisasi atau serahkan ke mitra pengolah B3 DLH — tidak dibuang ke sawah.' },
        en: { t: 'Safe B3 handling', m: 'DLH partner', d: 'Dry for stabilization or hand over via DLH hazardous-waste partners — never back to fields.' } },
    ],
  },
};

const POSTER_REFS = [
  'Badan Pengawas Obat dan Makanan Republik Indonesia. (2022). Peraturan BPOM Nomor 9 Tahun 2022 tentang Persyaratan Cemaran Logam Berat dalam Pangan Olahan. Jakarta: BPOM RI.',
  'Badan Pusat Statistik Kabupaten Bandung. (2024). Kecamatan Rancaekek Dalam Angka 2024 (No. Katalog 1102001.3204110; No. Publikasi 32040.24023). Soreang: BPS Kabupaten Bandung.',
  'Badan Standardisasi Nasional. (2009). SNI 7387:2009: Batas Maksimum Cemaran Logam Berat dalam Pangan. Jakarta: BSN.',
  'Chen, W., & Li, H. (2018). Cost-effectiveness analysis for soil heavy metal contamination treatments. Water, Air, & Soil Pollution, 229(4), 126. https://doi.org/10.1007/s11270-018-3784-3',
  'Doondani, P., Gomase, V., Saravanan, D., & Jugade, R. M. (2022). Chitosan coated cotton-straw-biochar as an admirable adsorbent for reactive red dye. Results in Engineering, 15, 100515. https://doi.org/10.1016/j.rineng.2022.100515',
  'Kementerian Koordinator Bidang Perekonomian RI. (2024). Laporan Pencapaian Tujuan Pembangunan Berkelanjutan (TPB/SDGs) Indonesia 2024. Jakarta: Kemenko Perekonomian RI.',
  'Kementerian Lingkungan Hidup dan Kehutanan RI. (2019). Permen LHK Nomor P.16/MENLHK/SETJEN/KUM.1/4/2019 tentang Baku Mutu Air Limbah Industri Tekstil. Jakarta: KLHK.',
  'Kementerian Pertanian RI. (2023). Rencana Strategis Peningkatan Produksi Pangan dan Pemulihan Lahan Pertanian Kritis 2024–2029. Jakarta: Kementan RI.',
  'Khalil, U., Shakoor, M. B., Ali, S., Rizwan, M., Alyemeni, M. N., & Wijaya, L. (2020). Adsorption-reduction performance of tea waste and rice husk biochars for Cr(VI) elimination from wastewater. Journal of Saudi Chemical Society, 24(11), 799–810. https://doi.org/10.1016/j.jscs.2020.07.001',
  'Komarawidjaja, W. (2016). Sebaran limbah cair industri tekstil dan dampaknya di beberapa desa Kecamatan Rancaekek Kabupaten Bandung. Jurnal Teknologi Lingkungan, 17(2), 118–125. https://doi.org/10.29122/jtl.v17i2.1045',
  'Marselina, M., & Wijaya, M. (2024). Heavy metals in water and sediment of Cikijing River, Rancaekek District, West Java: Contamination distribution and ecological risk assessment. PLOS ONE. https://doi.org/10.1371/journal.pone.0294642',
  'Pemerintah Republik Indonesia. (2021). Peraturan Pemerintah Nomor 22 Tahun 2021 tentang Penyelenggaraan Perlindungan dan Pengelolaan Lingkungan Hidup. Jakarta: Sekretariat Negara.',
  'Pemerintah Republik Indonesia. (2024). Asta Cita: 8 Misi Menuju Indonesia Emas 2045. Jakarta: Kabinet Merah Putih.',
  'Pode, R. (2016). Potential applications of rice husk ash waste from rice husk biomass power plant. Renewable and Sustainable Energy Reviews, 53, 1468–1485. https://doi.org/10.1016/j.rser.2015.09.051',
  'Raditya, M., Pratama, I. P. E. W., Bagastyo, A. Y., Nurhayati, E., & Kalahari, B. (2024). Wastewater monitoring system in the textile industry. Bulletin of Electrical Engineering and Informatics, 13(5). https://doi.org/10.11591/eei.v13i5.7220',
  'Wan, X.-M., Lei, M., & Chen, T.-B. (2016). Cost-benefit calculation of phytoremediation technology for heavy-metal-contaminated soil. Science of the Total Environment, 563–564, 796–802. https://doi.org/10.1016/j.scitotenv.2015.12.080',
  'Wibowo, E., Rokhmat, M., Sutisna, Murniati, R., Khairurrijal, & Abdullah, M. (2017). Identification of natural zeolite from Sukabumi, West Java, Indonesia: structure, chemical composition, morphology and molecular vibration. Materials Research Express, 4(6), 064002. https://doi.org/10.1088/2053-1591/aa731d',
];

function renderPosterPage() {
  const p = t().poster;
  const el = document.getElementById('pagePoster');
  el.innerHTML = `
    <div class="editorial-wrap poster-wrap">
      <p class="kicker">${p.kicker}</p>
      <h2 class="ed-title">${p.title}</h2>
      <div class="cta-row">
        <button class="btn-primary" id="btnZoomPoster" type="button">${p.zoomBtn}</button>
        <button class="btn-secondary" id="posterTo3d" type="button">${p.open3d}</button>
        <button class="btn-secondary" id="posterToSim" type="button">${p.openSim}</button>
      </div>

      <div class="stat-grid three-cols">
        ${p.specs.map(([k, v]) => `<div class="stat-card"><div class="stat-lbl">${k}</div><div class="stat-val" style="font-size:17px;margin-top:4px">${v}</div></div>`).join('')}
      </div>

      <div class="ed-card poster-frame-card">
        <button class="poster-img-trigger" id="posterImgTrigger" type="button" aria-label="${p.zoomBtn}">
          <img src="./assets/poster-gk-2027.png" alt="${p.title}" loading="eager" />
          <span class="poster-zoom-badge">${p.zoomBtn}</span>
        </button>
        <p class="poster-caption-note">${p.hint}</p>
      </div>

      <div class="ed-card">
        <h2>${p.refsTitle}</h2>
        <p>${p.refsLead}</p>
        <ol class="poster-ref-list">
          ${POSTER_REFS.map((r) => `<li>${r}</li>`).join('')}
        </ol>
      </div>
    </div>`;

  const openLb = () => {
    document.getElementById('posterLightbox').hidden = false;
  };
  el.querySelector('#btnZoomPoster').onclick = openLb;
  el.querySelector('#posterImgTrigger').onclick = openLb;
  el.querySelector('#posterTo3d').onclick = () => showView('workbench', 'iso');
  el.querySelector('#posterToSim').onclick = () => showView('webapp', 'iso');
}

function renderHuskPage() {
  const el = document.getElementById('pageHusk');
  const route = HUSK_ROUTES[state.huskRoute];
  const stepIdx = Math.min(route.steps.length - 1, state.huskStep);
  const cur = route.steps[stepIdx][state.lang];

  const huskKg = state.huskInputKg;
  const bioKg = Math.round(huskKg * 0.32);
  const compKg = Math.round(bioKg / 0.55);
  const zeoKg = Math.round(compKg * 0.40);
  const chiKg = Math.round(compKg * 0.05);
  const bags = Math.max(1, Math.round(compKg / 10));
  const haCov = (compKg / 2500).toFixed(2).replace('.', isEn() ? '.' : ',');

  el.innerHTML = `
    <div class="editorial-wrap">
      <h2 class="ed-title" style="margin-bottom:8px">${isEn() ? 'From rice husk to filter tank' : 'Pengolahan sekam padi ke bak filter'}</h2>
      <p class="ed-lead" style="margin-bottom:16px">${route.note[state.lang]}</p>

      <div class="route-switch">
        <button class="route-btn ${state.huskRoute === 'village' ? 'active' : ''}" data-route="village">${HUSK_ROUTES.village.label[state.lang]}</button>
        <button class="route-btn ${state.huskRoute === 'lab' ? 'active' : ''}" data-route="lab">${HUSK_ROUTES.lab.label[state.lang]}</button>
      </div>

      <div class="ed-card">
        <div class="pipe-strip">
          ${route.steps.map((s, i) => `
            <button class="pipe-node ${i === stepIdx ? 'active' : ''}" data-hstep="${i}">
              <div class="pipe-num">${isEn() ? 'Step' : 'Tahap'} ${i + 1}</div>
              <div class="pipe-title">${s[state.lang].t}</div>
              <div class="pipe-meta">${s[state.lang].m}</div>
            </button>`).join('')}
        </div>
        <div class="pipe-detail">
          <strong>${stepIdx + 1}. ${cur.t} (${cur.m}):</strong> ${cur.d}
        </div>
        <div class="doc-grid four">
          <figure class="doc-card">
            <img src="./assets/rice_husk.jpg" alt="${isEn() ? 'Raw dry rice husk' : 'Sekam padi kering'}" loading="lazy" />
            <figcaption class="doc-cap">
              <strong>${isEn() ? '1. Dry rice husk' : '1. Sekam kering'}</strong>
              <span class="doc-credit"><a href="https://commons.wikimedia.org/wiki/File%3ARice_husk.jpg" target="_blank" rel="noopener">GST HBK · PD</a></span>
            </figcaption>
          </figure>
          <figure class="doc-card">
            <img src="./assets/husk_kiln.jpg" alt="${isEn() ? 'Closed pyrolysis kiln' : 'Tungku pirolisis tertutup'}" loading="lazy" />
            <figcaption class="doc-cap">
              <strong>${isEn() ? '2. Closed pyrolysis' : '2. Pirolisis tertutup'}</strong>
              <span class="doc-credit"><a href="https://commons.wikimedia.org/wiki/File%3A%E3%83%A2%E3%83%9F%E3%82%AC%E3%83%A9%E3%81%8F%E3%82%93%E7%82%AD%E3%81%A5%E3%81%8F%E3%82%8A.jpg" target="_blank" rel="noopener">Komoro no kaze · CC</a></span>
            </figcaption>
          </figure>
          <figure class="doc-card">
            <img src="./assets/rice_husk_biochar.jpg" alt="${isEn() ? 'Black porous rice husk biochar' : 'Biochar sekam padi hitam'}" loading="lazy" />
            <figcaption class="doc-cap">
              <strong>${isEn() ? '3. Black biochar' : '3. Biochar hitam'}</strong>
              <span class="doc-credit"><a href="https://commons.wikimedia.org/wiki/File%3ARice_Husk_Biochar.jpg" target="_blank" rel="noopener">Mukteshwaraiyya · CC</a></span>
            </figcaption>
          </figure>
          <figure class="doc-card">
            <img src="./assets/zeolite_natural.jpg" alt="${isEn() ? 'Natural clinoptilolite zeolite' : 'Mineral zeolit alam'}" loading="lazy" />
            <figcaption class="doc-cap">
              <strong>${isEn() ? '4. Natural zeolite' : '4. Zeolit alam'}</strong>
              <span class="doc-credit"><a href="https://commons.wikimedia.org/wiki/File%3AClinoptilolite_subgroup%2C_Quartz%2C_Calcite-996888.jpg" target="_blank" rel="noopener">Kelly Nash · CC</a></span>
            </figcaption>
          </figure>
        </div>
      </div>

      <div class="ed-card">
        <h2>${isEn() ? 'Inside the 3-layer filter tank' : 'Penampang bak filter 3 lapis'}</h2>
        <p>${isEn() ? 'Water flows left to right through three mesh cartridges.' : 'Air melewati tiga kantong jaring berurutan setelah pintu air.'}</p>
        <div class="filter-svg-box">
          <svg viewBox="0 0 800 175" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Penampang bak filter Biochar Zeolit Kitosan">
            <rect x="20" y="68" width="90" height="44" fill="#c78b84" opacity="0.65" />
            <text x="65" y="56" text-anchor="middle" font-size="11" font-weight="700" fill="#6b221e" font-family="Space Grotesk, sans-serif">${isEn() ? 'Inlet' : 'Air masuk'}</text>
            <polygon points="110,90 96,81 96,99" fill="#6b221e" />

            <!-- Tank outline -->
            <rect x="115" y="24" width="560" height="126" rx="10" fill="#fffdf8" stroke="#5c4033" stroke-width="3" />
            <!-- Layer 1 Biochar -->
            <rect x="128" y="36" width="174" height="102" rx="6" fill="#2e2723" />
            <text x="215" y="74" text-anchor="middle" font-size="13" font-weight="700" fill="#f5efe6" font-family="Space Grotesk, sans-serif">1. Biochar (55%)</text>
            <text x="215" y="95" text-anchor="middle" font-size="10.5" fill="#d8cbb8" font-family="Plus Jakarta Sans, sans-serif">${isEn() ? 'SiO₂ + carbon pores' : 'SiO₂ + pori karbon'}</text>
            <text x="215" y="112" text-anchor="middle" font-size="10" fill="#c5b49c" font-family="Plus Jakarta Sans, sans-serif">${isEn() ? 'Reduces Cr(VI) & dye' : 'Reduksi Cr(VI) & warna'}</text>
            <!-- Layer 2 Zeolite -->
            <rect x="308" y="36" width="174" height="102" rx="6" fill="#9ea58e" />
            <text x="395" y="74" text-anchor="middle" font-size="13" font-weight="700" fill="#242e1f" font-family="Space Grotesk, sans-serif">2. ${isEn() ? 'Zeolite' : 'Zeolit'} (40%)</text>
            <text x="395" y="95" text-anchor="middle" font-size="10.5" fill="#2b3626" font-family="Plus Jakarta Sans, sans-serif">${isEn() ? 'Natural / lab zeolite (−)' : 'Zeolit alam / lab (−)'}</text>
            <text x="395" y="112" text-anchor="middle" font-size="10" fill="#2b3626" font-family="Plus Jakarta Sans, sans-serif">${isEn() ? 'Captures Pb²⁺, Cr³⁺' : 'Tangkap Pb²⁺, Cr³⁺'}</text>
            <!-- Layer 3 Chitosan -->
            <rect x="488" y="36" width="174" height="102" rx="6" fill="#c3915d" />
            <text x="575" y="74" text-anchor="middle" font-size="13" font-weight="700" fill="#2b1e12" font-family="Space Grotesk, sans-serif">3. ${isEn() ? 'Chitosan' : 'Kitosan'} (5%)</text>
            <text x="575" y="95" text-anchor="middle" font-size="10.5" fill="#3b2817" font-family="Plus Jakarta Sans, sans-serif">${isEn() ? '−NH₃⁺ surface (+)' : 'Lapisan −NH₃⁺ (+)'}</text>
            <text x="575" y="112" text-anchor="middle" font-size="10" fill="#3b2817" font-family="Plus Jakarta Sans, sans-serif">${isEn() ? 'Azo/reactive dye (−)' : 'Warna azo/reaktif (−)'}</text>

            <rect x="675" y="68" width="102" height="44" fill="#b7cfc8" opacity="0.78" />
            <polygon points="782,90 766,81 766,99" fill="#3b5e55" />
            <text x="726" y="56" text-anchor="middle" font-size="11" font-weight="700" fill="#3a4f31" font-family="Space Grotesk, sans-serif">${isEn() ? 'To ditch' : 'Ke saluran'}</text>
          </svg>
        </div>
        <div class="cta-row" style="margin:12px 0 0">
          <button class="btn-moss" id="huskJump3d">${isEn() ? 'Inspect Filter in 3D' : 'Lihat Bak Filter di 3D'}</button>
        </div>
        <div class="qa-stack">
          <details class="qa-acc">
            <summary>${isEn() ? 'Why does zeolite not wash away?' : 'Kenapa zeolit tidak hanyut terbawa arus?'}</summary>
            <div class="qa-body">
              <ul class="ed-list">
                ${isEn()
                  ? '<li><strong>Granules / pellets:</strong> Graded to 1–2 mm (or starch/chitosan pellets if using lab powder), never loose dust.</li><li><strong>Mesh cartridges:</strong> Sealed in 0.5–0.8 mm mesh bags inside perforated baffle baskets.</li>'
                  : '<li><strong>Granul / pelet:</strong> Memakai ukuran 1–2 mm (atau pelet pati/kitosan jika serbuk lab), bukan bubuk lepas.</li><li><strong>Kantong jaring:</strong> Dikemas dalam mesh 0,5–0,8 mm di dalam keranjang bersekat berlubang.</li>'}
              </ul>
            </div>
          </details>
          <details class="qa-acc">
            <summary>${isEn() ? 'What happens when the filter saturates?' : 'Bagaimana jika filter mulai jenuh?'}</summary>
            <div class="qa-body">
              <ul class="ed-list">
                ${isEn()
                  ? '<li><strong>5-minute swap:</strong> Gate blocks peak dumping so media lasts longer; lift out bags when color rises or flow slows.</li><li><strong>Safe end-of-life:</strong> Dry for stabilization or DLH disposal (never dump on fields); centralized labs can regenerate with NaCl.</li>'
                  : '<li><strong>Ganti ±5 menit:</strong> Pintu otomatis menahan gelombang limbah pekat; angkat kantong saat warna keluar naik atau aliran melambat.</li><li><strong>Akhir pakai aman:</strong> Keringkan untuk stabilisasi atau serah terima DLH (bukan ke sawah); lab terpusat dapat regenerasi NaCl.</li>'}
              </ul>
            </div>
          </details>
        </div>
      </div>

      <div class="ed-card">
        <h2>${isEn() ? 'Quick batch calculator (village route)' : 'Kalkulator olahan sekam (jalur desa)'}</h2>
        <div class="slider-card" style="margin-bottom:0">
          <div class="slider-head">
            <span>${isEn() ? 'Dry rice husk input' : 'Sekam padi kering masuk'}</span>
            <span class="mono"><strong>${huskKg.toLocaleString('id-ID')} kg</strong></span>
          </div>
          <input type="range" id="huskSlider" min="100" max="5000" step="100" value="${huskKg}" style="width:100%;accent-color:var(--brown)" />
        </div>
        <div class="husk-calc-grid">
          <div class="husk-stat"><span>${isEn() ? 'Biochar (~32%)' : 'Biochar (~32%)'}</span><strong>${bioKg.toLocaleString('id-ID')} kg</strong></div>
          <div class="husk-stat"><span>${isEn() ? 'Zeolite needed' : 'Zeolit perlu'}</span><strong>${zeoKg.toLocaleString('id-ID')} kg</strong></div>
          <div class="husk-stat"><span>${isEn() ? 'Chitosan/binder' : 'Kitosan/tapioka'}</span><strong>${chiKg.toLocaleString('id-ID')} kg</strong></div>
          <div class="husk-stat"><span>${isEn() ? 'Total composite' : 'Total komposit'}</span><strong>${compKg.toLocaleString('id-ID')} kg</strong></div>
          <div class="husk-stat"><span>${isEn() ? '10 kg bags / plot' : 'Kantong 10 kg / ha'}</span><strong>${bags} · ${haCov} ha</strong></div>
        </div>
        <div class="callout danger" style="margin:12px 0 0">
          ${isEn()
            ? 'Spent filter safety: dry metal-loaded bags for stabilization or DLH-managed disposal. Never dump them back onto paddy soil.'
            : 'Filter jenuh tidak boleh dibuang kembali ke sawah. Keringkan lalu kelola lewat stabilisasi atau mitra DLH.'}
        </div>
      </div>
    </div>`;

  el.querySelectorAll('[data-route]').forEach((b) => {
    b.onclick = () => { state.huskRoute = b.dataset.route; state.huskStep = 0; renderHuskPage(); };
  });
  el.querySelectorAll('[data-hstep]').forEach((b) => {
    b.onclick = () => { state.huskStep = Number(b.dataset.hstep); renderHuskPage(); };
  });
  el.querySelector('#huskSlider').oninput = (e) => {
    state.huskInputKg = Number(e.target.value);
    renderHuskPage();
  };
  el.querySelector('#huskJump3d').onclick = () => {
    scene.setXray(true);
    document.getElementById('btnXray').classList.add('active');
    updateViewportBadges();
    showView('workbench', 'filter');
  };
}

// ======================== FLOATING CARDS ========================
function showPartDetailCard(pid) {
  const card = document.getElementById('partDetailCard');
  const p = PARTS.find((x) => x.id === pid);
  if (!p) { card.hidden = true; return; }
  document.getElementById('assemblyCard').hidden = true;
  const grpObj = PART_GROUPS.find((g) => g.id === p.group);
  document.getElementById('pdCategory').textContent = `${p.code} · ${isEn() && grpObj ? grpObj.en : p.group}`;
  document.getElementById('pdTitle').textContent = isEn() ? p.nameEn : p.name;
  document.getElementById('pdDesc').textContent = isEn() ? p.descEn : p.desc;
  document.getElementById('pdDims').textContent = `${p.dims} (${p.zone})`;
  document.getElementById('pdPin').textContent = p.pin;
  document.getElementById('pdPrice').textContent = p.price;
  document.getElementById('pdId').textContent = p.id;
  document.getElementById('btnHideSelected').textContent = scene.hiddenIds.has(pid) ? t().partCard.show : t().partCard.hide;
  card.hidden = false;
}

function showAssemblyStep(step) {
  state.assemblyStep = step;
  scene.setAssemblyStep(step);
  const card = document.getElementById('assemblyCard');
  document.getElementById('btnAssembly').classList.toggle('active', step !== null);
  if (step === null) { card.hidden = true; updateViewportBadges(); return; }
  document.getElementById('partDetailCard').hidden = true;
  const s = ASSEMBLY_STEPS[step - 1];
  document.getElementById('asmStepBadge').textContent = `${t().asmCard.step} ${step} / 8`;
  document.getElementById('asmStepTitle').textContent = isEn() ? s.titleEn : s.title;
  document.getElementById('asmStepDesc').textContent = isEn() ? s.descEn : s.desc;
  const dots = document.getElementById('asmDots');
  dots.innerHTML = ASSEMBLY_STEPS.map((x) => `<button class="asm-dot ${x.step < step ? 'done' : x.step === step ? 'active' : ''}" data-step="${x.step}"></button>`).join('');
  dots.querySelectorAll('.asm-dot').forEach((d) => { d.onclick = () => showAssemblyStep(Number(d.dataset.step)); });
  card.hidden = false;
  updateViewportBadges();
}

// ======================== INSPECTOR TABS ========================
function renderTabs() {
  const L = t();
  const list = state.view === 'workbench'
    ? Object.entries(L.tabs3d).map(([id, label]) => ({ id, label }))
    : Object.entries(L.tabsSim).map(([id, label]) => ({ id, label }));
  if (!list.some((x) => x.id === state.tab)) state.tab = list[0].id;
  if (state.view === 'webapp') {
    const nav = document.getElementById('phoneNav');
    nav.innerHTML = list.map((x) => `<button class="phone-nav-btn ${x.id === state.tab ? 'active' : ''}" data-tab="${x.id}">${x.label}</button>`).join('');
    nav.querySelectorAll('.phone-nav-btn').forEach((b) => { b.onclick = () => { state.tab = b.dataset.tab; renderTabs(); renderInspector(); }; });
  } else {
    const bar = document.getElementById('inspectorTabs');
    bar.innerHTML = list.map((x) => `<button class="tab-btn ${x.id === state.tab ? 'active' : ''}" data-tab="${x.id}">${x.label}</button>`).join('');
    bar.querySelectorAll('.tab-btn').forEach((b) => { b.onclick = () => { state.tab = b.dataset.tab; renderTabs(); renderInspector(); }; });
  }
}

function updatePhonePushBanner() {
  const push = document.getElementById('phonePush');
  const txt = document.getElementById('phonePushText');
  const btn = document.getElementById('btnTestBuzzerPush');
  if (!push || !txt || !btn) return;
  push.hidden = state.level !== 'BAHAYA';
  if (state.level !== 'BAHAYA') return;
  if (audio.buzzerState === 'ringing') {
    txt.textContent = isEn() ? 'BUZZER ON — Closing gate' : 'BUZZER AKTIF — Pintu menutup';
    btn.textContent = isEn() ? 'Mute' : 'Bisukan';
  } else {
    txt.textContent = isEn() ? 'SILENCED — Gate closed · LED on' : 'SENYAP — Pintu tertutup · LED aktif';
    btn.textContent = isEn() ? 'Test' : 'Tes';
  }
}

audio.onBuzzerChange = () => updatePhonePushBanner();

function renderInspector() {
  const body = state.view === 'webapp'
    ? document.getElementById('phoneBody')
    : document.getElementById('inspectorBody');
  // Update phone status clock & danger push alert banner
  const s = SCENARIOS[state.scenario];
  document.getElementById('phoneClock').textContent = s ? s.time.replace(' WIB', '') : '10:30';
  updatePhonePushBanner();

  if (state.tab === 'parts') return renderPartsTab(body);
  if (state.tab === 'pinout') return renderPinoutTab(body);
  if (state.tab === 'chem' || state.tab === 'lab') return renderChemTab(body);
  if (state.tab === 'size') return renderSizeTab(body);
  if (state.tab === 'bom') return renderBomTab(body);
  if (state.tab === 'monitor') return renderMonitorTab(body);
  if (state.tab === 'control') return renderControlTab(body);
  if (state.tab === 'calc') return renderCalcTab(body);
  if (state.tab === 'guide') return renderGuideTab(body);
}

function renderPartsTab(el) {
  const q = state.search.trim().toLowerCase();
  const v = VERSIONS[state.version];
  let html = `<p class="lead">${isEn() ? v.descEn : v.desc}</p>
    <div class="search-row">
      <input class="input" id="partSearch" placeholder="${t().partsSearch}" value="${state.search}" />
      <button class="btn-outline" id="btnResetPartSearch">${t().resetBtn}</button>
    </div>`;

  PART_GROUPS.forEach((grp) => {
    const items = PARTS.filter((p) => {
      const nm = isEn() ? p.nameEn : p.name;
      return p.group === grp.id && (!q || `${nm} ${p.code} ${p.pin} ${p.desc}`.toLowerCase().includes(q));
    });
    if (!items.length) return;
    html += `<div class="group-card"><div class="group-head">
      <span>${isEn() ? grp.en : grp.id}<span class="group-count">${items.length}</span></span>
      <button class="eye-btn" data-hide-grp="${grp.id}">${t().partCard.hide}</button>
    </div>`;
    items.forEach((p) => {
      const hidden = scene.hiddenIds.has(p.id) || (p.id === 'river_debris' && !state.debrisOn);
      html += `<div class="part-row ${state.selectedPartId === p.id ? 'selected' : ''} ${hidden ? 'hidden-part' : ''}" data-pid="${p.id}">
        <div style="min-width:0">
          <div><span class="part-code">${p.code}</span><span class="part-name">${isEn() ? p.nameEn : p.name}</span></div>
          <span class="part-meta">${p.dims}</span>
        </div>
        <button class="eye-btn" data-eye="${p.id}">${hidden ? t().partCard.show : t().partCard.hide}</button>
      </div>`;
    });
    html += `</div>`;
  });

  el.innerHTML = html;
  el.querySelector('#partSearch').oninput = (e) => { state.search = e.target.value; renderPartsTab(el); };
  el.querySelector('#btnResetPartSearch').onclick = () => { state.search = ''; scene.showAllParts(); updateViewportBadges(); renderPartsTab(el); };
  el.querySelectorAll('[data-hide-grp]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); scene.hideGroup(b.dataset.hideGrp); updateViewportBadges(); renderPartsTab(el); };
  });
  el.querySelectorAll('[data-eye]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); scene.toggleHidePart(b.dataset.eye); updateViewportBadges(); renderPartsTab(el); };
  });
  el.querySelectorAll('[data-pid]').forEach((row) => {
    row.onclick = () => { state.selectedPartId = row.dataset.pid; scene.selectPart(row.dataset.pid, true); showPartDetailCard(row.dataset.pid); renderPartsTab(el); };
  });
}

function renderPinoutTab(el) {
  const cats = ['Semua', 'ADC1', 'I2C', 'Kontrol', 'UART', 'Daya'];
  const rows = PINOUT_ROWS.filter((r) => state.pinFilter === 'Semua' || r.cat === state.pinFilter);
  el.innerHTML = `<p class="lead">${t().pinLead}</p>
    <div class="chip-row">${cats.map((c) => `<button class="chip ${state.pinFilter === c ? 'active' : ''}" data-pcat="${c}">${c === 'Semua' && isEn() ? 'All' : c}</button>`).join('')}</div>
    <table class="data-table"><thead><tr><th>Modul</th><th>VCC</th><th>Pin ESP32</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td><strong>${r.mod}</strong><br><span style="font-size:9.8px;color:#78675a">${r.note}</span></td><td class="mono">${r.vcc}</td><td class="mono">${r.sig}</td></tr>`).join('')}</tbody>
    </table>
    <div class="callout warn">${t().pinNote}</div>
    <div class="wire-legend">
      <div class="wire-item"><span class="swatch" style="background:#b24a3b"></span>+12V</div>
      <div class="wire-item"><span class="swatch" style="background:#c78d3c"></span>+5V</div>
      <div class="wire-item"><span class="swatch" style="background:#3b6885"></span>I2C (21/22)</div>
      <div class="wire-item"><span class="swatch" style="background:#567b4d"></span>Analog ADC1</div>
    </div>`;
  el.querySelectorAll('[data-pcat]').forEach((b) => { b.onclick = () => { state.pinFilter = b.dataset.pcat; renderPinoutTab(el); }; });
}

function renderChemTab(el) {
  const eff = computeChemEfficiency();
  const sum = Math.max(1, state.bioPct + state.zeoPct + state.chiPct);
  const bN = Math.round((state.bioPct / sum) * 100);
  const zN = Math.round((state.zeoPct / sum) * 100);
  const cN = 100 - bN - zN;
  const bar = (lbl, val, color, note) => `<div class="bar-row">
    <div class="bar-head"><span>${lbl}</span><span class="mono">${val}%</span></div>
    <div class="bar-track"><div class="bar-fill" style="width:${val}%;background:${color}"></div></div>
    <div style="font-size:9.8px;color:#78675a;margin-top:2px">${note}</div></div>`;

  el.innerHTML = `<p class="lead">${t().chemLead}</p>
    <div class="slider-card">
      <div class="slider-row"><div class="slider-head"><span>Biochar (SiO₂ + C)</span><span class="mono">${bN}%</span></div><input type="range" id="slBio" min="0" max="100" value="${state.bioPct}" /></div>
      <div class="slider-row"><div class="slider-head"><span>Zeolit Alam (−)</span><span class="mono">${zN}%</span></div><input type="range" id="slZeo" min="0" max="100" value="${state.zeoPct}" /></div>
      <div class="slider-row"><div class="slider-head"><span>Kitosan (−NH₃⁺)</span><span class="mono">${cN}%</span></div><input type="range" id="slChi" min="0" max="25" value="${state.chiPct}" /></div>
      <div style="display:flex;gap:6px;margin-top:8px">
        <button class="btn-xs primary" id="btnRecFormula">${t().recBtn}</button>
        <button class="btn-xs" id="btnZeoliteOnly">${t().zeoOnlyBtn}</button>
      </div>
    </div>
    ${bar('Pb²⁺', eff.pb, '#5c4033', isEn() ? 'Ion exchange in zeolite + biochar' : 'Tukar ion di zeolit + biochar')}
    ${bar('Cr³⁺', eff.cr3, '#4a6741', isEn() ? 'Trapped after Cr(VI) reduction' : 'Tertangkap setelah Cr(VI) tereduksi')}
    ${bar('Cr(VI)', eff.cr6, '#3b6885', isEn() ? 'Biochar reduction + chitosan (+)' : 'Reduksi biochar + kitosan (+)')}
    ${bar('Methylene Blue (+)', eff.mbPos, '#6f7e4e', isEn() ? 'Attracted to negative zeolite' : 'Tertarik ke permukaan zeolit (−)')}
    ${bar('Azo / Reactive (−)', eff.azoNeg, eff.azoNeg >= 65 ? '#4a6741' : '#962e2a', eff.azoNeg >= 65 ? (isEn() ? 'Captured by chitosan layer + biochar' : 'Tertangkap oleh kitosan + biochar') : (isEn() ? 'Repelled by raw zeolite alone' : 'Ditolak oleh zeolit murni saja'))}
    <div class="callout info" style="margin-top:10px">${t().chemHonesty}</div>
    <div class="callout danger">${t().chemEol}</div>`;

  const bind = (id, key) => {
    el.querySelector(id).oninput = (e) => {
      state[key] = Number(e.target.value);
      scene.updateTelemetry(state, computeChemEfficiency().overall / 100, state.scenario, state.isRaining);
      renderChemTab(el);
    };
  };
  bind('#slBio', 'bioPct'); bind('#slZeo', 'zeoPct'); bind('#slChi', 'chiPct');
  el.querySelector('#btnRecFormula').onclick = () => { state.bioPct = 55; state.zeoPct = 40; state.chiPct = 5; recomputeLive(); renderChemTab(el); };
  el.querySelector('#btnZeoliteOnly').onclick = () => { state.bioPct = 0; state.zeoPct = 100; state.chiPct = 0; recomputeLive(); renderChemTab(el); };
}

function renderSizeTab(el) {
  el.innerHTML = `<p class="lead">${t().asmLead}</p>
    <button class="btn-primary" id="btnStartAsm" style="width:100%;margin-bottom:10px">${t().asmStartBtn}</button>
    ${ASSEMBLY_STEPS.map((s) => `<div class="part-row" data-asm="${s.step}" style="border:1px solid var(--border);border-radius:9px;margin-bottom:6px;background:${state.assemblyStep === s.step ? 'var(--moss-soft)' : 'var(--surface)'}">
      <div><span class="part-code">S${s.step}</span><span class="part-name">${isEn() ? s.titleEn : s.title}</span><span class="part-meta" style="font-family:var(--font-sans)">${isEn() ? s.descEn : s.desc}</span></div>
    </div>`).join('')}`;
  el.querySelector('#btnStartAsm').onclick = () => { showAssemblyStep(1); renderSizeTab(el); };
  el.querySelectorAll('[data-asm]').forEach((r) => { r.onclick = () => { showAssemblyStep(Number(r.dataset.asm)); renderSizeTab(el); }; });
}

function renderBomTab(el) {
  el.innerHTML = `<p class="lead">${t().bomLead}</p>
    <table class="data-table"><thead><tr><th>Item</th><th>V1</th><th>V2</th></tr></thead>
      <tbody>${BOM_DATA.map((b) => `<tr><td><strong>${b.name}</strong><br><span style="font-size:9.6px;color:#78675a">${b.fn}</span></td><td class="mono">${b.v1}</td><td class="mono">${b.v2}</td></tr>`).join('')}</tbody>
    </table>
    <div class="calc-grid">
      <div class="calc-item"><span>1 Unit Smart AutoGate</span><strong>Rp6.500.000</strong></div>
      <div class="calc-item"><span>Demo Meja (V2)</span><strong>Rp1,52–1,95 Jt</strong></div>
      <div class="calc-item"><span>Pilot 7 Bulan (0,5 ha)</span><strong>Rp21.000.000</strong></div>
      <div class="calc-item"><span>SDG Fokus</span><strong>SDG 2 &amp; 12</strong></div>
    </div>
    <button class="btn-primary" id="btnExportBom" style="width:100%">${t().bomExport}</button>`;
  el.querySelector('#btnExportBom').onclick = () => {
    const csv = ['Komponen,Fungsi,V1,V2', ...BOM_DATA.map((b) => `"${b.name}","${b.fn}","${b.v1}","${b.v2}"`)].join('\n');
    downloadText('AGRO-RESILIENCE_BOM_2027.csv', csv);
    showToast('BOM exported (.csv)');
  };
}

function renderMonitorTab(el) {
  const L = t();
  const cls = state.level === 'BAHAYA' ? 'bahaya' : state.level === 'WASPADA' ? 'waspada' : 'aman';
  const hex = rgbToHex(state.rgb);
  el.innerHTML = `
    <div class="status-banner ${cls}">
      <div>
        <div class="status-big">${levelLabel(state.level)} · ${L.scoreWord} ${state.score}/7</div>
        <div class="status-sub">${L.statusDesc[state.level]}</div>
      </div>
      <div class="gate-pill">${state.gateClosed ? L.gateClosed : L.gateOpen}</div>
    </div>
    <div class="color-preview-card">
      <div class="color-swatch-lg" style="background:${hex}"></div>
      <div>
        <div style="font-size:11px;font-weight:700">TCS34725 (Live)</div>
        <div class="mono" style="font-size:10.8px;color:var(--text-muted)">${hex} · R${state.rgb[0]} G${state.rgb[1]} B${state.rgb[2]} · Clear ${state.clear}</div>
        <div style="font-size:10px;color:var(--text-subtle)">${L.colorNote} (ΔE = ${Math.round(state.deltaE)})</div>
      </div>
    </div>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label"><span>pH</span><span>6,0–9,0</span></div><div class="kpi-val">${state.pH.toFixed(1)}</div><div class="kpi-note">${state.pH < 5.5 || state.pH > 9.0 ? '+2' : state.pH < 6 || state.pH > 8.5 ? '+1' : '+0'}</div></div>
      <div class="kpi-card"><div class="kpi-label"><span>TDS</span><span>base 210</span></div><div class="kpi-val">${Math.round(state.tds)} <span style="font-size:11px">ppm</span></div><div class="kpi-note">${state.tds > 525 ? '+2' : state.tds > 315 ? '+1' : '+0'}</div></div>
      <div class="kpi-card"><div class="kpi-label"><span>Turbidity</span><span>${L.turbSubNote}</span></div><div class="kpi-val">${Math.round(state.turbidity)} <span style="font-size:11px">NTU</span></div><div class="kpi-note">${state.turbidity >= 100 ? '+1' : '+0'}</div></div>
      <div class="kpi-card"><div class="kpi-label"><span>${L.powerLabel}</span><span>12V</span></div><div class="kpi-val">92%</div><div class="kpi-note">${L.powerSub}</div></div>
    </div>
    <div class="section-title" style="display:flex;justify-content:space-between;align-items:center">
      <span>${L.manualTitle}</span>
      <button class="btn-outline" id="btnTestBuzzerMon" style="padding:2px 8px;font-size:10px">${L.testBuzzer}</button>
    </div>
    <div class="slider-card">
      <div class="slider-row"><div class="slider-head"><span>pH</span><span class="mono">${state.pH.toFixed(1)}</span></div><input type="range" id="simPh" min="4" max="12" step="0.1" value="${state.pH}" /></div>
      <div class="slider-row"><div class="slider-head"><span>TDS (ppm)</span><span class="mono">${Math.round(state.tds)}</span></div><input type="range" id="simTds" min="80" max="1500" step="10" value="${state.tds}" /></div>
      <div class="slider-row"><div class="slider-head"><span>ΔE (TCS34725)</span><span class="mono">${Math.round(state.deltaE)}</span></div><input type="range" id="simDe" min="0" max="100" step="1" value="${state.deltaE}" /></div>
      <div class="slider-row"><div class="slider-head"><span>Turbidity (NTU)</span><span class="mono">${Math.round(state.turbidity)}</span></div><input type="range" id="simTurb" min="5" max="260" step="1" value="${state.turbidity}" /></div>
    </div>
    <div class="section-title">${L.permTitle}</div>
    <table class="data-table"><tbody>${PERMENLHK_LIMITS.map((l) => `<tr><td>${l.label}</td><td class="mono"><strong>${l.limit}</strong></td><td>${l.unit}</td></tr>`).join('')}</tbody></table>
    <p style="font-size:9.8px;color:var(--text-subtle);margin:0">${L.permFoot}</p>`;

  const updateManual = () => {
    state.pH = Number(el.querySelector('#simPh').value);
    state.tds = Number(el.querySelector('#simTds').value);
    state.deltaE = Number(el.querySelector('#simDe').value);
    state.turbidity = Number(el.querySelector('#simTurb').value);
    state.clear = Math.max(15, Math.round(235 - state.deltaE * 2.1));
    if (state.deltaE > 65) state.rgb = [148, 36, 44];
    else if (state.deltaE > 32) state.rgb = [108, 134, 152];
    else if (state.turbidity >= 100) state.rgb = [148, 114, 78];
    else state.rgb = [188, 214, 210];
    state.confirmTicks = state.deltaE >= 60 || state.pH < 5.5 || state.pH > 9.0 ? 2 : 0;
    recomputeLive(true, false);
    renderMonitorTab(el);
  };
  el.querySelector('#btnTestBuzzerMon').onclick = () => { audio.testBuzzer(); showToast(isEn() ? 'Piezo buzzer test' : 'Tes bunyi buzzer'); };
  ['#simPh', '#simTds', '#simDe', '#simTurb'].forEach((id) => {
    el.querySelector(id).onchange = updateManual;
    el.querySelector(id).oninput = (e) => { e.target.previousElementSibling.lastElementChild.textContent = e.target.value; };
  });
}

function drawTrendChart(canvas) {
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = canvas.clientWidth * 2 || 640);
  const h = (canvas.height = 300);
  ctx.fillStyle = '#f5efe6';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#ddd0be';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) { const y = (h / 4) * i; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  const plot = (arr, maxV, color) => {
    if (arr.length < 2) return;
    ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.beginPath();
    arr.forEach((v, i) => {
      const x = (i / (arr.length - 1)) * (w - 24) + 12;
      const y = h - 22 - (Math.min(maxV, Math.max(0, v)) / maxV) * (h - 46);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  plot(state.trend.map((d) => d.tds), 1400, '#5c4033');
  plot(state.trend.map((d) => d.deltaE), 100, '#962e2a');
  plot(state.trend.map((d) => d.pH * 10), 140, '#4a6741');
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#4a6741'; ctx.fillText('pH×10', 16, 24);
  ctx.fillStyle = '#5c4033'; ctx.fillText('TDS', 96, 24);
  ctx.fillStyle = '#962e2a'; ctx.fillText('ΔE', 152, 24);
}

function renderControlTab(el) {
  const L = t();
  el.innerHTML = `<div class="telegram-box"><strong>${L.telegramLabel}</strong><br/>${state.telegramMsg}</div>
    <div class="slider-card">
      ${!state.pinUnlocked
        ? `<div style="font-size:11px;color:var(--text-muted);margin-bottom:6px">${L.pinHint}</div>
           <div class="search-row" style="margin:0"><input class="input mono" id="pinInput" type="password" placeholder="1234" maxlength="6" /><button class="btn-primary" id="btnUnlockPin">${L.unlock}</button></div>`
        : `<div style="display:flex;gap:6px;flex-wrap:wrap">
             <button class="btn-xs ${state.gateMode === 'auto' ? 'primary' : ''}" id="gmAuto">${L.modeAuto}</button>
             <button class="btn-xs ${state.gateMode === 'open' ? 'primary' : ''}" id="gmOpen">${L.modeOpen}</button>
             <button class="btn-danger" id="gmClose" style="flex:1">${L.modeClose}</button>
           </div>`}
    </div>
    <div class="section-title">${L.trendTitle}</div>
    <div class="chart-wrap"><canvas id="trendCanvas"></canvas></div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin:8px 0 5px">
      <span class="section-title" style="margin:0">${L.logTitle}</span>
      <button class="btn-outline" id="btnExportLog" style="padding:4px 9px;font-size:10.5px">${L.dlhExport}</button>
    </div>
    <table class="data-table"><thead><tr><th>Time</th><th>Status</th><th>Detail</th></tr></thead>
      <tbody>${state.logs.map((l) => `<tr><td class="mono" style="white-space:nowrap">${l.time}<br><span style="font-size:9px">${l.date}</span></td>
        <td><strong style="color:${l.type === 'BAHAYA' ? '#962e2a' : l.type === 'WASPADA' ? '#9a631b' : '#4a6741'}">${l.type}</strong></td>
        <td><span class="swatch" style="display:inline-block;width:9px;height:9px;background:${l.hex};vertical-align:middle;margin-right:4px"></span>${l.desc}<br><span style="font-size:9.5px">${l.action}</span></td></tr>`).join('')}</tbody>
    </table>`;
  drawTrendChart(el.querySelector('#trendCanvas'));
  if (!state.pinUnlocked) {
    el.querySelector('#btnUnlockPin').onclick = () => {
      if (el.querySelector('#pinInput').value === '1234') { state.pinUnlocked = true; renderControlTab(el); }
      else showToast(isEn() ? 'Wrong PIN (use 1234)' : 'PIN salah (coba 1234)');
    };
  } else {
    el.querySelector('#gmAuto').onclick = () => { state.gateMode = 'auto'; recomputeLive(); renderControlTab(el); };
    el.querySelector('#gmOpen').onclick = () => { state.gateMode = 'open'; recomputeLive(); renderControlTab(el); };
    el.querySelector('#gmClose').onclick = () => { state.gateMode = 'close'; recomputeLive(); renderControlTab(el); };
  }
  el.querySelector('#btnExportLog').onclick = () => {
    const csv = ['Date,Time,Status,Score,HEX,Detail,Action', ...state.logs.map((l) => `"${l.date}","${l.time}","${l.type}",${l.score},"${l.hex}","${l.desc}","${l.action}"`)].join('\n');
    downloadText('AGRO-RESILIENCE_DLH_Log.csv', csv);
    showToast('Log DLH exported (.csv)');
  };
}

function renderCalcTab(el) {
  const L = t();
  const ha = Math.max(0.05, state.calcAreaHa);
  const compKg = Math.round(ha * 2500);
  const bioKg = Math.round(compKg * 0.55);
  const huskKg = Math.round(bioKg / 0.32);
  const zeoKg = Math.round(compKg * 0.40);
  const chiKg = Math.round(compKg * 0.05);
  const estCost = Math.round((compKg / 1200) * 5000000);
  const weeks = Math.max(2, Math.round(4 - Math.min(2, state.deltaE / 50)));
  const vals = [
    `${huskKg.toLocaleString('id-ID')} kg`,
    `${bioKg.toLocaleString('id-ID')} kg`,
    `${zeoKg.toLocaleString('id-ID')} kg`,
    `${chiKg.toLocaleString('id-ID')} kg`,
    `${compKg.toLocaleString('id-ID')} kg`,
    `Rp${estCost.toLocaleString('id-ID')}`,
  ];
  el.innerHTML = `<p class="lead">${L.calcLead}</p>
    <div class="slider-card">
      <div class="slider-head"><span>${L.calcHa}</span><span class="mono">${ha.toFixed(2)} ha</span></div>
      <input type="range" id="calcHa" min="0.05" max="2" step="0.05" value="${ha}" style="width:100%;accent-color:var(--brown)" />
      <div style="display:flex;gap:5px;margin-top:7px">
        <button class="btn-xs" data-ha="0.25">0,25 ha</button>
        <button class="btn-xs primary" data-ha="0.5">0,50 ha</button>
        <button class="btn-xs" data-ha="1">1,00 ha</button>
      </div>
    </div>
    <div class="calc-grid">${L.calcItems.map((lbl, i) => `<div class="calc-item"><span>${lbl}</span><strong>${vals[i]}</strong></div>`).join('')}</div>
    <div class="callout info">${L.careNote} <strong>${weeks} ${L.weeks}</strong>.</div>`;
  el.querySelector('#calcHa').oninput = (e) => { state.calcAreaHa = Number(e.target.value); renderCalcTab(el); };
  el.querySelectorAll('[data-ha]').forEach((b) => { b.onclick = () => { state.calcAreaHa = Number(b.dataset.ha); renderCalcTab(el); }; });
}

function renderGuideTab(el) {
  const g = GUIDE_TEXT[state.guideLang] || GUIDE_TEXT.id;
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
      <div><div class="section-title" style="margin:0">${g.title}</div><div style="font-size:10.5px;color:var(--text-subtle)">${g.subtitle}</div></div>
      <div class="segmented">
        <button class="seg-btn ${state.guideLang === 'id' ? 'active' : ''}" data-glang="id" style="padding:3px 7px;font-size:10.5px">ID</button>
        <button class="seg-btn ${state.guideLang === 'su' ? 'active' : ''}" data-glang="su" style="padding:3px 7px;font-size:10.5px">SU</button>
        <button class="seg-btn ${state.guideLang === 'en' ? 'active' : ''}" data-glang="en" style="padding:3px 7px;font-size:10.5px">EN</button>
      </div>
    </div>
    ${g.steps.map((s) => `<div class="guide-card"><div class="guide-num">${s.n}</div><div><h4>${s.t}</h4><p>${s.d}</p></div></div>`).join('')}
    <div class="section-title">${g.riceTitle}</div>
    <table class="data-table"><tbody>${g.riceRows.map((r) => `<tr><td><strong>${r[0]}</strong></td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table>`;
  el.querySelectorAll('[data-glang]').forEach((b) => { b.onclick = () => { state.guideLang = b.dataset.glang; renderGuideTab(el); }; });
}

function downloadText(filename, content) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ======================== EVENTS ========================
document.querySelectorAll('[data-view]').forEach((b) => {
  b.onclick = () => showView(b.dataset.view);
});

document.querySelectorAll('[data-lang]').forEach((b) => {
  b.onclick = () => {
    state.lang = b.dataset.lang;
    state.guideLang = state.lang === 'en' ? 'en' : state.guideLang === 'su' ? 'su' : 'id';
    applyStaticLabels();
    if (state.view === 'intro') renderIntroPage();
    else if (state.view === 'how') renderHowPage();
    else if (state.view === 'husk') renderHuskPage();
    else if (state.view === 'poster') renderPosterPage();
    else { renderTabs(); renderInspector(); }
  };
});

document.getElementById('btnSound').onclick = () => {
  state.soundOn = !state.soundOn;
  audio.setEnabled(state.soundOn);
  audio.setState(state.scenario, state.gateClosed, state.level, state.isRaining);
  applyStaticLabels();
  showToast(state.soundOn ? (isEn() ? 'Ambient sound on' : 'Suara alam aktif') : (isEn() ? 'Sound off' : 'Suara dimatikan'));
};
document.getElementById('btnTestBuzzerPush').onclick = () => {
  if (audio.buzzerState === 'ringing') {
    audio.muteBuzzer();
    showToast(isEn() ? 'Alarm silenced (gate stays closed)' : 'Alarm disenyapkan (pintu tetap tertutup)');
  } else {
    audio.testBuzzer();
  }
};

document.querySelectorAll('[data-version]').forEach((b) => {
  b.onclick = () => {
    state.version = b.dataset.version;
    document.querySelectorAll('[data-version]').forEach((x) => x.classList.toggle('active', x.dataset.version === state.version));
    scene.setVersion(state.version);
    showAssemblyStep(null);
    document.getElementById('partDetailCard').hidden = true;
    recomputeLive();
    renderInspector();
  };
});

document.getElementById('btnBackdrop').onclick = () => {
  const key = scene.cycleBackdrop();
  document.getElementById('btnBackdrop').textContent = t().backdrop[key];
};

document.querySelectorAll('.cam-btn').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('.cam-btn').forEach((x) => x.classList.toggle('active', x === b));
    scene.setCameraPreset(b.dataset.cam);
  };
});

document.querySelectorAll('.scn-btn[data-scn]').forEach((b) => { b.onclick = () => applyScenario(b.dataset.scn); });
document.getElementById('btnRainToggle').onclick = () => {
  state.isRaining = !state.isRaining;
  applyScenario(state.scenario);
};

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

document.getElementById('btnDebris').onclick = (e) => {
  state.debrisOn = !state.debrisOn;
  scene.setDebrisVisible(state.debrisOn);
  e.target.classList.toggle('active', state.debrisOn);
  updateViewportBadges();
  if (state.tab === 'parts') renderInspector();
};

document.getElementById('btnClearDebris').onclick = () => {
  scene.clearDebris();
  audio.playSplash();
  showToast(isEn() ? 'Trash rack cleared' : 'Tumpukan sampah dibersihkan');
};

document.getElementById('btnAssembly').onclick = () => showAssemblyStep(state.assemblyStep === null ? 1 : null);
document.getElementById('btnRotate').onclick = (e) => { const n = !scene.autoRotate; scene.setAutoRotate(n); e.target.classList.toggle('active', n); };

document.getElementById('btnReset').onclick = () => {
  exRange.value = 0;
  document.getElementById('explodePct').textContent = '0%';
  scene.setExplode(0);
  scene.showAllParts();
  document.getElementById('btnXray').classList.remove('active');
  scene.setWaterVisible(true);
  document.getElementById('btnWater').classList.add('active');
  state.debrisOn = true;
  scene.setDebrisVisible(true);
  document.getElementById('btnDebris').classList.add('active');
  scene.setAutoRotate(false);
  document.getElementById('btnRotate').classList.remove('active');
  showAssemblyStep(null);
  state.selectedPartId = null;
  scene.selectPart(null, false);
  document.getElementById('partDetailCard').hidden = true;
  scene.setCameraPreset('iso');
  state.isRaining = false;
  applyScenario('normal');
  renderInspector();
};

document.getElementById('btnShowAll').onclick = () => {
  scene.showAllParts();
  document.getElementById('btnXray').classList.remove('active');
  updateViewportBadges();
  if (state.tab === 'parts') renderInspector();
};
document.getElementById('btnClosePartCard').onclick = () => { document.getElementById('partDetailCard').hidden = true; scene.selectPart(null, false); };
document.getElementById('btnHideSelected').onclick = () => { if (!state.selectedPartId) return; scene.toggleHidePart(state.selectedPartId); showPartDetailCard(state.selectedPartId); updateViewportBadges(); if (state.tab === 'parts') renderInspector(); };
document.getElementById('btnIsolateSelected').onclick = () => { if (!state.selectedPartId) return; scene.isolatePart(state.selectedPartId); updateViewportBadges(); if (state.tab === 'parts') renderInspector(); };
document.getElementById('btnFocusSelected').onclick = () => { if (state.selectedPartId) scene.selectPart(state.selectedPartId, true); };

document.getElementById('btnAsmPrev').onclick = () => showAssemblyStep(Math.max(1, (state.assemblyStep || 1) - 1));
document.getElementById('btnAsmNext').onclick = () => showAssemblyStep(Math.min(8, (state.assemblyStep || 1) + 1));
document.getElementById('btnAsmExit').onclick = () => showAssemblyStep(null);
document.getElementById('btnExitAssembly').onclick = () => showAssemblyStep(null);

const helpModal = document.getElementById('helpModal');
document.getElementById('btnHelp').onclick = () => { helpModal.hidden = false; };
document.getElementById('btnCloseHelp').onclick = () => { helpModal.hidden = true; };
helpModal.onclick = (e) => { if (e.target === helpModal) helpModal.hidden = true; };

const posterLightbox = document.getElementById('posterLightbox');
document.getElementById('btnClosePosterLb').onclick = () => { posterLightbox.hidden = true; };
document.getElementById('posterLbStage').onclick = (e) => { if (e.target === e.currentTarget) posterLightbox.hidden = true; };

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { helpModal.hidden = true; posterLightbox.hidden = true; document.getElementById('partDetailCard').hidden = true; scene.selectPart(null, false); }
  else if (k === 'e') { const n = Number(exRange.value) > 0 ? 0 : 75; exRange.value = n; scene.setExplode(n); document.getElementById('explodePct').textContent = `${n}%`; }
  else if (k === 'x') document.getElementById('btnXray').click();
  else if (k === 'a') document.getElementById('btnWater').click();
  else if (k === 's') document.getElementById('btnDebris').click();
  else if (k === 'r') document.getElementById('btnReset').click();
});

// Boot cleanly on Pendahuluan.
recomputeLive(false, false);
applyStaticLabels();
showView('intro');
