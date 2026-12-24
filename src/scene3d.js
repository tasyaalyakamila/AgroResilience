import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PARTS } from './data.js';

const BACKDROPS = {
  light: { label: 'Studio Terang', bg: 0xf1f5f9, grid1: 0xcbd5e1, grid2: 0xe2e8f0, fog: 0xf1f5f9 },
  dark: { label: 'Lab Gelap', bg: 0x0f172a, grid1: 0x334155, grid2: 0x1e293b, fog: 0x0f172a },
  blueprint: { label: 'Blueprint', bg: 0x0b2545, grid1: 0x1d4e89, grid2: 0x133c6e, fog: 0x0b2545 },
};

const CAM_PRESETS = {
  v1: {
    iso: { pos: [5.4, 4.1, 6.2], target: [0.0, 0.55, 0.0] },
    front: { pos: [-0.2, 1.5, 7.6], target: [-0.2, 0.65, 0.0] },
    side: { pos: [-7.2, 2.2, 0.4], target: [-0.2, 0.6, 0.0] },
    top: { pos: [-0.1, 9.2, 0.6], target: [-0.1, 0.2, 0.0] },
    sensor: { pos: [-2.65, 1.55, 3.25], target: [-1.38, 0.36, 0.85] },
    filter: { pos: [1.45, 1.85, 3.65], target: [0.85, 0.35, 0.0] },
  },
  v2: {
    iso: { pos: [4.6, 3.4, 5.1], target: [0.0, 0.55, 0.0] },
    front: { pos: [0.0, 1.35, 6.2], target: [0.0, 0.55, 0.0] },
    side: { pos: [-6.0, 1.9, 0.3], target: [0.0, 0.55, 0.0] },
    top: { pos: [0.0, 7.6, 0.4], target: [0.0, 0.2, 0.0] },
    sensor: { pos: [-1.45, 1.15, 2.8], target: [-1.35, 0.4, 0.72] },
    filter: { pos: [1.3, 1.45, 2.85], target: [0.95, 0.45, 0.0] },
  },
};

function makeSolarTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f294a';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 192); ctx.stroke();
  }
  for (let y = 0; y <= 192; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeOledTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx, tex };
}

function drawOled(oled, state) {
  const { ctx, tex } = oled;
  ctx.fillStyle = '#050b14';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 17px monospace';
  ctx.fillText('AGRO-RESILIENCE', 16, 26);

  const col = state.level === 'BAHAYA' ? '#f87171' : state.level === 'WASPADA' ? '#fbbf24' : '#34d399';
  ctx.fillStyle = col;
  ctx.font = 'bold 19px monospace';
  ctx.fillText(`${state.level}  SKOR:${state.score}`, 16, 54);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '16px monospace';
  ctx.fillText(`pH:${state.pH.toFixed(1)} TDS:${Math.round(state.tds)}`, 16, 82);

  ctx.fillStyle = col;
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`GATE: ${state.gateClosed ? 'CLOSED' : 'OPEN'}`, 16, 110);
  tex.needsUpdate = true;
}

export class AgroScene3D {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onSelectPart = callbacks.onSelectPart || (() => {});
    this.version = 'v1';
    this.backdropKey = 'light';
    this.explode = 0;
    this.xray = false;
    this.showWater = true;
    this.autoRotate = false;
    this.assemblyStep = null; // null = normal, 1..8 = step mode
    this.hiddenIds = new Set();
    this.selectedId = null;

    this.gateTarget = 0; // 0 = open, 1 = closed
    this.gateProgress = 0;
    this.waterColorIn = new THREE.Color('#cce8ec');
    this.waterColorOut = new THREE.Color('#d7f1f4');
    this.filterEff = 0.85;
    this.simLevel = 'AMAN';
    this.simState = { pH: 7.1, tds: 210, score: 0, level: 'AMAN', gateClosed: false };

    this.partGroups = new Map(); // partId -> { group, basePos, meta }
    this.raycastMeshes = [];
    this.camAnim = null;
    this.clock = new THREE.Clock();

    this.initRenderer();
    this.buildScene();
    this.bindEvents();
    this.animate();
  }

  initRenderer() {
    this.scene = new THREE.Scene();
    const bd = BACKDROPS[this.backdropKey];
    this.scene.background = new THREE.Color(bd.bg);
    this.scene.fog = new THREE.Fog(bd.fog, 16, 36);

    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 80);
    const p = CAM_PRESETS.v1.iso;
    this.camera.position.set(...p.pos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 18;
    this.controls.target.set(...p.target);

    // Lights
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 0.95);
    this.scene.add(this.hemi);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    this.dirLight.position.set(7, 11, 8);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.left = -7;
    this.dirLight.shadow.camera.right = 7;
    this.dirLight.shadow.camera.top = 7;
    this.dirLight.shadow.camera.bottom = -7;
    this.scene.add(this.dirLight);

    const rim = new THREE.DirectionalLight(0x99f6e4, 0.45);
    rim.position.set(-7, 4, -6);
    this.scene.add(rim);

    // Grid
    this.grid = new THREE.GridHelper(22, 22, bd.grid1, bd.grid2);
    this.grid.position.y = -0.35;
    this.scene.add(this.grid);

    // Floor shadow receiver
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 28),
      new THREE.ShadowMaterial({ opacity: 0.14 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.345;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.oled = makeOledTexture();
    drawOled(this.oled, this.simState);
    this.solarTex = makeSolarTexture();

    this.root = new THREE.Group();
    this.scene.add(this.root);
  }

  registerPart(id, group) {
    const meta = PARTS.find((p) => p.id === id);
    group.userData.partId = id;
    group.traverse((child) => {
      if (child.isMesh) {
        child.userData.partId = id;
        child.castShadow = child.userData.noShadow !== true;
        child.receiveShadow = true;
        if (child.material && child.material.emissive) {
          child.userData.origEmissive = child.material.emissive.getHex();
          child.userData.origEmissiveIntensity = child.material.emissiveIntensity ?? 0;
        }
        this.raycastMeshes.push(child);
      }
    });
    this.root.add(group);
    this.partGroups.set(id, { group, basePos: group.position.clone(), meta });
  }

  clearScene() {
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.partGroups.clear();
    this.raycastMeshes = [];
    this.waterParticles = [];
    this.gateDoorMesh = null;
    this.actuatorRod = null;
    this.servoHorn = null;
    this.beaconMat = null;
    this.waterInMat = null;
    this.waterOutMat = null;
  }

  buildScene() {
    this.clearScene();
    const isV2 = this.version === 'v2';

    // Materials
    const concMat = new THREE.MeshStandardMaterial({ color: isV2 ? 0xd8c3a5 : 0xb6bec6, roughness: 0.85, metalness: 0.05 });
    const wallMat = isV2
      ? new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.34, roughness: 0.08, transmission: 0.15 })
      : new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.72, metalness: 0.1 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.78 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.18, metalness: 0.92 });
    const tealMat = new THREE.MeshStandardMaterial({ color: 0x0d7368, roughness: 0.42, metalness: 0.18 });
    const greenPcbMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.45, metalness: 0.25 });
    const darkPvcMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.12 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.26, roughness: 0.06, metalness: 0.0 });

    // S01: Canal / Tabletop Base
    const canal = new THREE.Group();
    const baseLen = isV2 ? 5.6 : 6.4;
    const baseW = isV2 ? 2.6 : 2.3;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(baseLen, 0.22, baseW), concMat);
    slab.position.set(-0.2, -0.22, 0);
    canal.add(slab);

    const sideBack = new THREE.Mesh(new THREE.BoxGeometry(isV2 ? 4.4 : 5.0, isV2 ? 0.85 : 0.95, 0.14), wallMat);
    sideBack.position.set(-0.85, isV2 ? 0.31 : 0.36, -0.62);
    canal.add(sideBack);

    const sideFront = new THREE.Mesh(new THREE.BoxGeometry(isV2 ? 4.4 : 5.0, isV2 ? 0.85 : 0.95, 0.14), wallMat);
    sideFront.position.set(-0.85, isV2 ? 0.31 : 0.36, 0.62);
    canal.add(sideFront);

    if (isV2) {
      // Inlet pouring beaker for tabletop demo
      const beaker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.28, 0.72, 24, 1, true),
        new THREE.MeshPhysicalMaterial({ color: 0xe2f5fb, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
      );
      beaker.position.set(-2.95, 1.05, 0);
      beaker.rotation.z = -0.65;
      canal.add(beaker);
      const bkStand = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.85, 0.5), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }));
      bkStand.position.set(-3.15, 0.32, 0);
      canal.add(bkStand);
    } else {
      // River banks for field scene
      const bankMat = new THREE.MeshStandardMaterial({ color: 0x7c6a53, roughness: 0.95 });
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.52, 0.65), bankMat);
      b1.position.set(-0.85, 0.15, -1.02);
      canal.add(b1);
    }
    this.registerPart('canal_base', canal);

    // S02: Trash Rack
    const rack = new THREE.Group();
    rack.position.set(-2.35, 0.34, 0);
    for (let z = -0.45; z <= 0.46; z += 0.15) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.06, 8), chromeMat);
      bar.position.set(0, 0, z);
      bar.rotation.z = -0.42;
      rack.add(bar);
    }
    const rTop = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.12), steelMat);
    rTop.position.set(0.2, 0.45, 0);
    rack.add(rTop);
    this.registerPart('trash_rack', rack);

    // S03: Gate Frame
    const frame = new THREE.Group();
    frame.position.set(-0.45, 0.55, 0);
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.75, 0.11), isV2 ? darkPvcMat : steelMat);
    postL.position.set(0, 0.25, -0.58);
    const postR = postL.clone();
    postR.position.z = 0.58;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.32), isV2 ? darkPvcMat : steelMat);
    beam.position.set(0, 1.1, 0);
    frame.add(postL, postR, beam);
    this.registerPart('gate_frame', frame);

    // S04: Sluice Gate (animated vertically)
    const gate = new THREE.Group();
    gate.position.set(-0.45, 0.92, 0);
    const doorMat = isV2
      ? new THREE.MeshPhysicalMaterial({ color: 0x14b8a6, transparent: true, opacity: 0.72, roughness: 0.15 })
      : new THREE.MeshStandardMaterial({ color: 0x0d7368, roughness: 0.35, metalness: 0.5 });
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.92, 1.06), doorMat);
    const seal = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 1.08), darkPvcMat);
    seal.position.y = -0.46;
    gate.add(door, seal);
    this.gateDoorMesh = gate;
    this.registerPart('sluice_gate', gate);

    // S05: Actuator / Servo MG996R
    const act = new THREE.Group();
    act.position.set(-0.45, 1.98, 0);
    if (isV2) {
      const servo = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.44), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4 }));
      servo.position.set(0, -0.1, 0);
      const horn = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.08), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
      horn.position.set(0.18, -0.22, 0);
      this.servoHorn = horn;
      act.add(servo, horn);
    } else {
      const motorBody = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.56, 16), steelMat);
      motorBody.position.y = 0.05;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 16), darkPvcMat);
      cap.position.y = 0.34;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 12), chromeMat);
      rod.position.y = -0.45;
      this.actuatorRod = rod;
      act.add(motorBody, cap, rod);
    }
    this.registerPart('actuator', act);

    // D01: Solar Pole
    const pole = new THREE.Group();
    pole.position.set(-1.15, 0, -1.08);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, isV2 ? 1.85 : 2.55, 16), isV2 ? darkPvcMat : steelMat);
    tube.position.y = isV2 ? 0.85 : 1.2;
    const baseFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.08, 16), steelMat);
    baseFlange.position.y = -0.08;
    pole.add(tube, baseFlange);
    this.registerPart('solar_pole', pole);

    // D02: Solar Panel
    const solar = new THREE.Group();
    solar.position.set(-1.15, isV2 ? 1.86 : 2.56, -1.08);
    const sFrame = new THREE.Mesh(new THREE.BoxGeometry(isV2 ? 1.1 : 1.65, 0.06, isV2 ? 0.78 : 1.15), steelMat);
    const sFace = new THREE.Mesh(
      new THREE.PlaneGeometry(isV2 ? 1.0 : 1.54, isV2 ? 0.68 : 1.04),
      new THREE.MeshStandardMaterial({ map: this.solarTex, roughness: 0.22, metalness: 0.45 })
    );
    sFace.rotation.x = -Math.PI / 2;
    sFace.position.y = 0.035;
    solar.add(sFrame, sFace);
    solar.rotation.x = 0.26;
    this.registerPart('solar_panel', solar);

    // D03: Control Box IP65 (X-Ray hides!)
    const box = new THREE.Group();
    box.position.set(-1.15, isV2 ? 1.08 : 1.48, -0.92);
    const boxShell = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.68, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.1 })
    );
    boxShell.position.z = -0.18;
    box.add(boxShell);
    this.registerPart('ctrl_box', box);

    // D04: Translucent Lid (X-Ray hides!)
    const lid = new THREE.Group();
    lid.position.set(-1.15, isV2 ? 1.08 : 1.48, -0.71);
    const lidMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.68, 0.04),
      new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.28, roughness: 0.08 })
    );
    const sealBorder = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.70, 0.02), new THREE.MeshBasicMaterial({ color: 0x0d7368, wireframe: true }));
    lid.add(lidMesh, sealBorder);
    this.registerPart('ctrl_lid', lid);

    // D05: ESP32 PCB + Wire Harnesses
    const esp = new THREE.Group();
    esp.position.set(-1.28, isV2 ? 1.13 : 1.53, -0.90);
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.04), greenPcbMat);
    const chip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.04), chromeMat);
    chip.position.set(-0.08, 0.02, 0.03);
    // Tiny color-coded wires
    const wColors = [0xef4444, 0xf97316, 0x3b82f6, 0x10b981];
    wColors.forEach((wc, idx) => {
      const wire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6),
        new THREE.MeshStandardMaterial({ color: wc, roughness: 0.4 })
      );
      wire.position.set(-0.14 + idx * 0.09, -0.22, 0.03);
      esp.add(wire);
    });
    esp.add(pcb, chip);
    this.registerPart('esp32_pcb', esp);

    // D06: Battery LiFePO4 12V
    const batt = new THREE.Group();
    batt.position.set(-0.92, isV2 ? 0.90 : 1.30, -0.90);
    const bBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.22, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 })
    );
    const termR = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 10), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
    termR.position.set(-0.09, 0.13, 0);
    const termB = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 10), darkPvcMat);
    termB.position.set(0.09, 0.13, 0);
    batt.add(bBody, termR, termB);
    this.registerPart('battery', batt);

    // D07: Modem 4G LTE + Antenna
    const modem = new THREE.Group();
    modem.position.set(-0.84, isV2 ? 1.24 : 1.64, -0.88);
    const mBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.05), darkPvcMat);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.56, 8), darkPvcMat);
    ant.position.set(0.06, 0.44, 0);
    modem.add(mBox, ant);
    this.registerPart('modem_4g', modem);

    // D08: OLED Live Screen
    const oledG = new THREE.Group();
    oledG.position.set(-1.32, isV2 ? 0.93 : 1.33, -0.77);
    const oledBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.04), darkPvcMat);
    const oledFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.19),
      new THREE.MeshBasicMaterial({ map: this.oled.tex })
    );
    oledFace.position.z = 0.022;
    oledG.add(oledBody, oledFace);
    this.registerPart('oled_screen', oledG);

    // D09: Beacon LED + Manual Override Switch
    const beacon = new THREE.Group();
    beacon.position.set(-1.52, isV2 ? 1.48 : 1.88, -0.88);
    const bBase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.06, 16), darkPvcMat);
    this.beaconMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.9, roughness: 0.2 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), this.beaconMat);
    dome.position.y = 0.07;
    const swBox = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.08), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
    swBox.position.set(0.36, -0.78, 0.14);
    beacon.add(bBase, dome, swBox);
    this.registerPart('beacon_led', beacon);

    // O01: Optical Dark Bypass Chamber (X-Ray hides!)
    const optShell = new THREE.Group();
    optShell.position.set(-1.45, 0.34, 0.86);
    const optBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.44, 0.40),
      isV2
        ? new THREE.MeshPhysicalMaterial({ color: 0x0f172a, transparent: true, opacity: 0.42 })
        : new THREE.MeshPhysicalMaterial({ color: 0x1e293b, transparent: true, opacity: 0.72, roughness: 0.48 })
    );
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.24), glassMat);
    win.position.set(0, 0, 0.205);
    const cleanCap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 16), new THREE.MeshStandardMaterial({ color: 0x0284c7 }));
    cleanCap.rotation.z = Math.PI / 2;
    cleanCap.position.set(-0.50, 0, 0);
    optShell.add(optBody, win, cleanCap);
    this.registerPart('optical_shell', optShell);

    // O02: Sensor Warna TCS34725 + LED Putih
    const tcs = new THREE.Group();
    tcs.position.set(-1.45, 0.34, 0.90);
    const tcsPcb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.04), new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.4 }));
    const ledGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff7ed, emissiveIntensity: 1.5 })
    );
    ledGlow.position.set(0, 0, -0.05);
    tcs.add(tcsPcb, ledGlow);
    this.registerPart('sensor_tcs', tcs);

    // O03: Probe pH
    const phG = new THREE.Group();
    phG.position.set(-1.18, 0.48, 0.86);
    const phBody = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.58, 12), chromeMat);
    const phCap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0x2563eb }));
    phCap.position.y = 0.24;
    phG.add(phBody, phCap);
    this.registerPart('sensor_ph', phG);

    // O04: Sensor TDS
    const tdsG = new THREE.Group();
    tdsG.position.set(-1.72, 0.46, 0.86);
    const tdsCap = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 12), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
    tdsCap.position.y = 0.22;
    const pin1 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8), chromeMat);
    pin1.position.set(-0.018, -0.02, 0);
    const pin2 = pin1.clone();
    pin2.position.x = 0.018;
    tdsG.add(tdsCap, pin1, pin2);
    this.registerPart('sensor_tds', tdsG);

    // O05: Sensor Turbidity
    const turbG = new THREE.Group();
    turbG.position.set(-1.45, 0.62, 0.80);
    const tb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 }));
    const prong = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.06), darkPvcMat);
    prong.position.y = -0.18;
    turbG.add(tb, prong);
    this.registerPart('sensor_turb', turbG);

    // F01: Filter Cartridge Housing (X-Ray hides!)
    const fHouse = new THREE.Group();
    fHouse.position.set(0.86, 0.34, 0);
    if (isV2) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.46, 0.88, 28),
        new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.32, roughness: 0.1 })
      );
      fHouse.add(col);
    } else {
      const tank = new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.86, 1.08),
        new THREE.MeshPhysicalMaterial({ color: 0x64748b, transparent: true, opacity: 0.55, roughness: 0.35 })
      );
      fHouse.add(tank);
    }
    this.registerPart('filter_housing', fHouse);

    // F02, F03, F04: 3 Filter Layers (Biochar | Zeolite | Chitosan)
    const mkLayer = (x, v2y, color, id) => {
      const g = new THREE.Group();
      if (isV2) {
        g.position.set(0.86, v2y, 0);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.40, 0.22, 24), new THREE.MeshStandardMaterial({ color, roughness: 0.86 }));
        g.add(m);
      } else {
        g.position.set(x, 0.28, 0);
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.62, 0.92), new THREE.MeshStandardMaterial({ color, roughness: 0.88 }));
        g.add(m);
      }
      this.registerPart(id, g);
    };
    mkLayer(0.52, 0.08, 0x1e293b, 'layer_biochar');
    mkLayer(0.86, 0.34, 0x9aa88f, 'layer_zeolite');
    mkLayer(1.20, 0.60, 0xd4a373, 'layer_chitosan');

    // L01: Demplot Sawah 0,5 ha (Perlakuan vs Kontrol)
    const paddy = new THREE.Group();
    paddy.position.set(2.38, -0.02, 0);
    const mudMat = new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.95 });
    const treatMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.75 });
    const ctrlMat = new THREE.MeshStandardMaterial({ color: 0x84a948, roughness: 0.82 });

    const plotBase = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.24, isV2 ? 1.8 : 2.15), mudMat);
    plotBase.position.y = -0.10;
    const bund = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.12), mudMat);
    bund.position.set(0, 0.05, 0);
    const treatBed = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, isV2 ? 0.72 : 0.90), treatMat);
    treatBed.position.set(0, 0.04, isV2 ? -0.45 : -0.54);
    const ctrlBed = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, isV2 ? 0.72 : 0.90), ctrlMat);
    ctrlBed.position.set(0, 0.04, isV2 ? 0.45 : 0.54);
    paddy.add(plotBase, bund, treatBed, ctrlBed);

    // Stylized rice tufts
    const tuftGeo = new THREE.ConeGeometry(0.065, 0.26, 6);
    for (let r = -0.5; r <= 0.52; r += 0.25) {
      for (let z = -0.3; z <= 0.31; z += 0.28) {
        const t1 = new THREE.Mesh(tuftGeo, new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.7 }));
        t1.position.set(r, 0.20, (isV2 ? -0.45 : -0.54) + z);
        paddy.add(t1);
        const t2 = new THREE.Mesh(tuftGeo, new THREE.MeshStandardMaterial({ color: 0xa3b952, roughness: 0.78 }));
        t2.position.set(r, 0.15, (isV2 ? 0.45 : 0.54) + z);
        paddy.add(t2);
      }
    }
    this.registerPart('paddy_plot', paddy);

    // Water Surface Ribbons & Particles
    this.waterInMat = new THREE.MeshPhysicalMaterial({
      color: this.waterColorIn, transparent: true, opacity: 0.88, roughness: 0.16, metalness: 0.06,
    });
    this.waterOutMat = new THREE.MeshPhysicalMaterial({
      color: this.waterColorOut, transparent: true, opacity: 0.78, roughness: 0.12, metalness: 0.04,
    });

    this.waterInMesh = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.38, 1.08), this.waterInMat);
    this.waterInMesh.position.set(-1.90, 0.18, 0);
    this.waterInMesh.userData.noShadow = true;
    this.root.add(this.waterInMesh);

    this.waterMidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.30, 1.08), this.waterInMat);
    this.waterMidMesh.position.set(0.0, 0.14, 0);
    this.waterMidMesh.userData.noShadow = true;
    this.root.add(this.waterMidMesh);

    this.waterOutMesh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 1.08), this.waterOutMat);
    this.waterOutMesh.position.set(1.56, 0.12, 0);
    this.waterOutMesh.userData.noShadow = true;
    this.root.add(this.waterOutMesh);

    // Flowing water droplets
    const dropGeo = new THREE.SphereGeometry(0.06, 8, 8);
    this.waterParticles = [];
    for (let i = 0; i < 65; i++) {
      const m = new THREE.Mesh(dropGeo, new THREE.MeshBasicMaterial({ color: this.waterColorIn }));
      m.position.set(-3.2 + Math.random() * 4.9, 0.38 + Math.random() * 0.07, (Math.random() - 0.5) * 0.85);
      m.userData.speed = 0.55 + Math.random() * 0.5;
      m.userData.zBase = m.position.z;
      this.root.add(m);
      this.waterParticles.push(m);
    }

    this.applyVisibility();
    this.applyExplode();
  }

  setVersion(v) {
    this.version = v;
    this.buildScene();
    this.setCameraPreset('iso');
  }

  setBackdrop(key) {
    this.backdropKey = key;
    const bd = BACKDROPS[key] || BACKDROPS.light;
    this.scene.background.setHex(bd.bg);
    this.scene.fog.color.setHex(bd.fog);
    this.scene.remove(this.grid);
    this.grid = new THREE.GridHelper(22, 22, bd.grid1, bd.grid2);
    this.grid.position.y = -0.35;
    this.scene.add(this.grid);
    return bd.label;
  }

  cycleBackdrop() {
    const keys = ['light', 'dark', 'blueprint'];
    const next = keys[(keys.indexOf(this.backdropKey) + 1) % keys.length];
    return this.setBackdrop(next);
  }

  setExplode(pct) {
    this.explode = pct / 100;
    this.applyExplode();
  }

  applyExplode() {
    this.partGroups.forEach(({ group, basePos, meta }) => {
      if (!meta) return;
      const [ex, ey, ez] = meta.explode || [0, 0, 0];
      group.position.set(
        basePos.x + ex * this.explode,
        basePos.y + ey * this.explode,
        basePos.z + ez * this.explode
      );
    });
  }

  setXray(on) {
    this.xray = on;
    this.applyVisibility();
  }

  setWaterVisible(on) {
    this.showWater = on;
    this.waterInMesh.visible = on;
    this.waterMidMesh.visible = on;
    this.waterOutMesh.visible = on;
    this.waterParticles.forEach((p) => { p.visible = on; });
  }

  setAutoRotate(on) {
    this.autoRotate = on;
    this.controls.autoRotate = on;
    this.controls.autoRotateSpeed = 1.6;
  }

  setAssemblyStep(step) {
    this.assemblyStep = step;
    this.applyVisibility();
  }

  toggleHidePart(id) {
    if (this.hiddenIds.has(id)) this.hiddenIds.delete(id);
    else this.hiddenIds.add(id);
    this.applyVisibility();
  }

  hideGroup(groupName) {
    const ids = PARTS.filter((p) => p.group === groupName).map((p) => p.id);
    const allHidden = ids.every((id) => this.hiddenIds.has(id));
    ids.forEach((id) => (allHidden ? this.hiddenIds.delete(id) : this.hiddenIds.add(id)));
    this.applyVisibility();
  }

  isolatePart(id) {
    this.hiddenIds.clear();
    PARTS.forEach((p) => {
      if (p.id !== id) this.hiddenIds.add(p.id);
    });
    this.applyVisibility();
  }

  showAllParts() {
    this.hiddenIds.clear();
    this.xray = false;
    this.applyVisibility();
  }

  applyVisibility() {
    this.partGroups.forEach(({ group, meta }, id) => {
      let vis = true;
      if (this.hiddenIds.has(id)) vis = false;
      if (this.xray && meta?.xray) vis = false;
      if (this.assemblyStep !== null && meta && meta.step > this.assemblyStep) vis = false;
      group.visible = vis;
    });
  }

  getHiddenCount() {
    let count = 0;
    this.partGroups.forEach(({ group }) => { if (!group.visible) count++; });
    return count;
  }

  selectPart(id, focus = true) {
    this.selectedId = id;
    this.partGroups.forEach(({ group }, pid) => {
      group.traverse((child) => {
        if (child.isMesh && child.material && child.material.emissive && child.userData.origEmissive !== undefined) {
          if (pid === id) {
            child.material.emissive.setHex(0x14b8a6);
            child.material.emissiveIntensity = 0.45;
          } else if (child.material !== this.beaconMat) {
            child.material.emissive.setHex(child.userData.origEmissive);
            child.material.emissiveIntensity = child.userData.origEmissiveIntensity;
          }
        }
      });
    });

    if (focus && id && this.partGroups.has(id)) {
      const { group } = this.partGroups.get(id);
      const box = new THREE.Box3().setFromObject(group);
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(size);
      const dist = Math.max(size.length() * 1.9, 2.2);
      const offset = this.camera.position.clone().sub(this.controls.target).normalize().multiplyScalar(dist);
      this.camAnim = {
        toPos: center.clone().add(offset),
        toTarget: center,
      };
    }
  }

  setCameraPreset(name) {
    const p = CAM_PRESETS[this.version][name] || CAM_PRESETS[this.version].iso;
    this.camAnim = {
      toPos: new THREE.Vector3(...p.pos),
      toTarget: new THREE.Vector3(...p.target),
    };
  }

  updateTelemetry(simState, filterEfficiency = 0.85) {
    this.simState = simState;
    this.simLevel = simState.level;
    this.gateTarget = simState.gateClosed ? 1 : 0;
    this.filterEff = filterEfficiency;

    const [r, g, b] = simState.rgb;
    this.waterColorIn.setRGB(r / 255, g / 255, b / 255);
    const clean = new THREE.Color('#ccecf2');
    this.waterColorOut.copy(this.waterColorIn).lerp(clean, Math.max(0.15, Math.min(0.95, filterEfficiency)));

    if (this.waterInMat) this.waterInMat.color.copy(this.waterColorIn);
    if (this.waterOutMat) this.waterOutMat.color.copy(this.waterColorOut);

    drawOled(this.oled, simState);
  }

  bindEvents() {
    this.onResize = () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      if (!w || !h) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', this.onResize);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      downPos = { x: e.clientX, y: e.clientY };
    });

    this.renderer.domElement.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, this.camera);
      const hits = raycaster.intersectObjects(this.raycastMeshes.filter((m) => m.parent?.visible), false);
      if (hits.length > 0) {
        const pid = hits[0].object.userData.partId;
        if (pid) {
          this.selectPart(pid, true);
          this.onSelectPart(pid);
        }
      }
    });
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.getElapsedTime();

    // Smooth gate movement
    this.gateProgress += (this.gateTarget - this.gateProgress) * Math.min(1, dt * 4.5);
    if (this.gateDoorMesh) {
      const openY = 0.96 + this.explode * 0.9;
      const closedY = 0.28 + this.explode * 0.9;
      this.gateDoorMesh.position.y = openY + (closedY - openY) * this.gateProgress;
    }
    if (this.actuatorRod) {
      this.actuatorRod.position.y = -0.35 - this.gateProgress * 0.56;
    }
    if (this.servoHorn) {
      this.servoHorn.rotation.x = this.gateProgress * 0.9;
    }

    // Beacon status LED
    if (this.beaconMat) {
      if (this.simLevel === 'BAHAYA') {
        const blink = 0.4 + 0.9 * (Math.sin(t * 9) * 0.5 + 0.5);
        this.beaconMat.color.setHex(0xef4444);
        this.beaconMat.emissive.setHex(0xef4444);
        this.beaconMat.emissiveIntensity = blink;
      } else if (this.simLevel === 'WASPADA') {
        this.beaconMat.color.setHex(0xf59e0b);
        this.beaconMat.emissive.setHex(0xf59e0b);
        this.beaconMat.emissiveIntensity = 0.85;
      } else {
        this.beaconMat.color.setHex(0x10b981);
        this.beaconMat.emissive.setHex(0x10b981);
        this.beaconMat.emissiveIntensity = 0.7;
      }
    }

    // Animate flowing water particles
    if (this.showWater) {
      const closed = this.gateProgress > 0.6;
      if (this.waterMidMesh) this.waterMidMesh.scale.y = closed ? 0.22 : 1.0;
      if (this.waterOutMesh) this.waterOutMesh.scale.y = closed ? 0.18 : 1.0;
      this.waterParticles.forEach((p) => {
        if (closed && p.position.x > -0.62 && p.position.x < -0.3) {
          p.position.x = -3.2;
        } else {
          p.position.x += p.userData.speed * dt * (closed && p.position.x > -0.45 ? 0.22 : 1.0);
          if (p.position.x > 1.72) p.position.x = -3.25;
        }
        p.position.y = 0.39 + Math.sin(t * 4 + p.userData.zBase * 5) * 0.025;
        if (p.position.x > 1.05) {
          p.material.color.copy(this.waterColorOut);
        } else {
          p.material.color.copy(this.waterColorIn);
        }
      });
    }

    // Camera animation easing
    if (this.camAnim) {
      this.camera.position.lerp(this.camAnim.toPos, 0.12);
      this.controls.target.lerp(this.camAnim.toTarget, 0.12);
      if (
        this.camera.position.distanceTo(this.camAnim.toPos) < 0.04 &&
        this.controls.target.distanceTo(this.camAnim.toTarget) < 0.04
      ) {
        this.camAnim = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
