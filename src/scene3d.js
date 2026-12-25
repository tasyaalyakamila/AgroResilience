import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PARTS } from './data.js';

// Earthy, warm studio backdrops pairing soil browns and muted moss tones.
const BACKDROPS = {
  light: { bg: 0xefe8dc, grid1: 0xcabca6, grid2: 0xe0d6c6, fog: 0xefe8dc },
  dark: { bg: 0x1b1713, grid1: 0x453a30, grid2: 0x2c251f, fog: 0x1b1713 },
  blueprint: { bg: 0x162b38, grid1: 0x2e536b, grid2: 0x1f3a4b, fog: 0x162b38 },
};

const CAM_PRESETS = {
  v1: {
    iso: { pos: [6.4, 5.4, 9.8], target: [0.35, 0.25, 0.0] },
    front: { pos: [0.45, 1.85, 11.4], target: [0.45, 0.45, 0.0] },
    side: { pos: [-7.8, 2.35, 1.8], target: [-0.8, 0.45, 0.0] },
    top: { pos: [0.55, 11.4, 0.8], target: [0.55, 0.15, 0.0] },
    sensor: { pos: [-2.55, 1.88, 2.38], target: [-1.55, 0.30, 0.62] },
    filter: { pos: [1.55, 1.9, 3.7], target: [0.86, 0.35, 0.0] },
    paddy: { pos: [5.2, 2.9, 4.4], target: [4.25, 0.15, 0.0] },
  },
  v2: {
    iso: { pos: [5.8, 4.8, 8.6], target: [0.35, 0.3, 0.0] },
    front: { pos: [0.45, 1.65, 9.8], target: [0.45, 0.45, 0.0] },
    side: { pos: [-6.6, 2.0, 1.5], target: [-0.5, 0.45, 0.0] },
    top: { pos: [0.6, 9.6, 0.6], target: [0.6, 0.15, 0.0] },
    sensor: { pos: [-2.4, 1.3, 3.0], target: [-1.52, 0.38, 0.82] },
    filter: { pos: [1.45, 1.6, 3.1], target: [0.86, 0.38, 0.0] },
    paddy: { pos: [4.9, 2.4, 3.8], target: [4.05, 0.15, 0.0] },
  },
};

function makeSolarTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b2c3a';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#7ba1bd';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 192); ctx.stroke(); }
  for (let y = 0; y <= 192; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke(); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeOledTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx, tex };
}

function drawOled(oled, state) {
  const { ctx, tex } = oled;
  ctx.fillStyle = '#120e0b';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#d4b483';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = '#e6d5b8';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('AGRO-RESILIENCE', 16, 26);

  const col = state.level === 'BAHAYA' ? '#e87c73' : state.level === 'WASPADA' ? '#e6b85c' : '#96c289';
  ctx.fillStyle = col;
  ctx.font = 'bold 19px monospace';
  ctx.fillText(`${state.level}  SKOR:${state.score}`, 16, 54);

  ctx.fillStyle = '#f3ece0';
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
    this.showDebris = true;
    this.autoRotate = false;
    this.assemblyStep = null;
    this.hiddenIds = new Set();
    this.selectedId = null;

    this.gateTarget = 0;
    this.gateProgress = 0;
    this.waterColorIn = new THREE.Color('#bcd6d2');
    this.waterColorOut = new THREE.Color('#cfe4de');
    this.filterEff = 0.85;
    this.scenario = 'normal';
    this.simLevel = 'AMAN';
    this.simState = { pH: 7.1, tds: 210, score: 0, level: 'AMAN', gateClosed: false };

    this.partGroups = new Map();
    this.raycastMeshes = [];
    this.debrisItems = [];
    this.rainDrops = [];
    this.bypassParticles = [];
    this.bypassCurve = null;
    this.waterBypassMesh = null;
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
    this.scene.fog = new THREE.Fog(bd.fog, 19, 44);

    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 90);
    const p = CAM_PRESETS.v1.iso;
    this.camera.position.set(...p.pos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 22;
    this.controls.target.set(...p.target);

    this.hemi = new THREE.HemisphereLight(0xfff7ec, 0x7c6a53, 0.95);
    this.scene.add(this.hemi);

    this.dirLight = new THREE.DirectionalLight(0xfff2dc, 1.32);
    this.dirLight.position.set(8, 12, 9);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.left = -9;
    this.dirLight.shadow.camera.right = 10;
    this.dirLight.shadow.camera.top = 7;
    this.dirLight.shadow.camera.bottom = -7;
    this.scene.add(this.dirLight);

    const rim = new THREE.DirectionalLight(0xc9d8c0, 0.4);
    rim.position.set(-8, 4, -6);
    this.scene.add(rim);

    this.grid = new THREE.GridHelper(28, 28, bd.grid1, bd.grid2);
    this.grid.position.y = -0.35;
    this.scene.add(this.grid);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34),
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
    while (this.root.children.length > 0) this.root.remove(this.root.children[0]);
    this.partGroups.clear();
    this.raycastMeshes = [];
    this.waterParticles = [];
    this.bypassParticles = [];
    this.bypassCurve = null;
    this.waterBypassMesh = null;
    this.debrisItems = [];
    this.rainDrops = [];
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

    const concMat = new THREE.MeshStandardMaterial({ color: isV2 ? 0xd2be9c : 0x9b9081, roughness: 0.88, metalness: 0.04 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x6b533e, roughness: 0.96 });
    const wallMat = isV2
      ? new THREE.MeshPhysicalMaterial({ color: 0xe7efe8, transparent: true, opacity: 0.34, roughness: 0.08 })
      : new THREE.MeshStandardMaterial({ color: 0x877d6f, roughness: 0.78, metalness: 0.06 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x463d36, roughness: 0.38, metalness: 0.72 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbc7be, roughness: 0.22, metalness: 0.88 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x4a6741, roughness: 0.55, metalness: 0.08 });
    const brownMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.5, metalness: 0.1 });
    const darkPvcMat = new THREE.MeshStandardMaterial({ color: 0x2a231e, roughness: 0.55, metalness: 0.1 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xfbf7f0, transparent: true, opacity: 0.24, roughness: 0.06 });

    // S01: Upstream Canal Base (-3.8 to +1.45)
    const canal = new THREE.Group();
    const upSlab = new THREE.Mesh(new THREE.BoxGeometry(5.35, 0.24, isV2 ? 2.5 : 2.35), concMat);
    upSlab.position.set(-1.12, -0.22, 0);
    canal.add(upSlab);

    const sideBack = new THREE.Mesh(new THREE.BoxGeometry(5.25, isV2 ? 0.86 : 0.96, 0.14), wallMat);
    sideBack.position.set(-1.15, isV2 ? 0.31 : 0.36, -0.62);
    const sideFront = sideBack.clone();
    sideFront.position.z = 0.62;
    canal.add(sideBack, sideFront);

    if (isV2) {
      const beaker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.28, 0.72, 24, 1, true),
        new THREE.MeshPhysicalMaterial({ color: 0xf0ede6, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
      );
      beaker.position.set(-3.45, 1.05, 0);
      beaker.rotation.z = -0.65;
      canal.add(beaker);
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.88, 0.5), brownMat);
      stand.position.set(-3.65, 0.32, 0);
      canal.add(stand);
    } else {
      // Mud/earth river banks flanking upstream channel
      const bankBack = new THREE.Mesh(new THREE.BoxGeometry(5.25, 0.52, 0.72), soilMat);
      bankBack.position.set(-1.15, 0.14, -1.06);
      const grassStrip = new THREE.Mesh(new THREE.BoxGeometry(5.25, 0.08, 0.74), new THREE.MeshStandardMaterial({ color: 0x627345, roughness: 0.95 }));
      grassStrip.position.set(-1.15, 0.41, -1.06);
      const bankFront = new THREE.Mesh(new THREE.BoxGeometry(5.25, 0.34, 0.38), soilMat);
      bankFront.position.set(-1.15, 0.05, 0.88);
      canal.add(bankBack, grassStrip, bankFront);
    }
    this.registerPart('canal_base', canal);

    // S02: Trash Rack (X = -2.55)
    const rack = new THREE.Group();
    rack.position.set(-2.55, 0.34, 0);
    for (let z = -0.45; z <= 0.46; z += 0.15) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.08, 8), chromeMat);
      bar.position.set(0, 0, z);
      bar.rotation.z = -0.42;
      rack.add(bar);
    }
    const rTop = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.12), ironMat);
    rTop.position.set(0.2, 0.45, 0);
    rack.add(rTop);
    this.registerPart('trash_rack', rack);

    // S03: Floating River Debris (plastic bottles, crumpled sachets, dry leaves/twigs)
    const debrisGrp = new THREE.Group();
    const trashMatPalette = [0xc25e42, 0xd8c390, 0xf2eee6, 0x8b6f47, 0x6b7b4c, 0x4b778d];
    for (let i = 0; i < 18; i++) {
      let mesh;
      const kind = i % 3;
      if (kind === 0) {
        // Crushed plastic bottle
        const b = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.045, 0.18, 10),
          new THREE.MeshPhysicalMaterial({ color: i % 2 === 0 ? 0xcadce0 : 0xdfe3db, transparent: true, opacity: 0.78 })
        );
        body.rotation.z = Math.PI / 2;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.035, 8), new THREE.MeshStandardMaterial({ color: 0xa33f32 }));
        cap.rotation.z = Math.PI / 2;
        cap.position.x = 0.095;
        b.add(body, cap);
        mesh = b;
      } else if (kind === 1) {
        // Crumpled wrapper / sachet
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.022, 0.085),
          new THREE.MeshStandardMaterial({ color: trashMatPalette[i % trashMatPalette.length], roughness: 0.6 })
        );
      } else {
        // Dry leaf / twig
        mesh = new THREE.Mesh(
          new THREE.ConeGeometry(0.055, 0.16, 5),
          new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0x7c5a32 : 0x677542, roughness: 0.9 })
        );
        mesh.rotation.z = Math.PI / 2;
        mesh.scale.set(1, 1, 0.25);
      }
      const xStart = -3.72 + Math.random() * 0.92;
      const zPos = (Math.random() - 0.5) * 0.86;
      mesh.position.set(xStart, 0.40, zPos);
      mesh.rotation.y = Math.random() * Math.PI * 2;
      mesh.userData = {
        partId: 'river_debris',
        speed: 0.22 + Math.random() * 0.2,
        phase: Math.random() * Math.PI * 2,
        stopX: -2.74 - Math.random() * 0.34,
        zPos,
      };
      debrisGrp.add(mesh);
      this.debrisItems.push(mesh);
    }
    this.registerPart('river_debris', debrisGrp);

    // S04: Gate Frame
    const frame = new THREE.Group();
    frame.position.set(-0.45, 0.55, 0);
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.75, 0.11), isV2 ? darkPvcMat : ironMat);
    postL.position.set(0, 0.25, -0.58);
    const postR = postL.clone();
    postR.position.z = 0.58;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.32), isV2 ? darkPvcMat : ironMat);
    beam.position.set(0, 1.1, 0);
    frame.add(postL, postR, beam);
    this.registerPart('gate_frame', frame);

    // S05: Sluice Gate
    const gate = new THREE.Group();
    gate.position.set(-0.45, 0.96, 0);
    const doorMat = isV2
      ? new THREE.MeshPhysicalMaterial({ color: 0x4a6741, transparent: true, opacity: 0.72, roughness: 0.18 })
      : new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.42, metalness: 0.35 });
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.92, 1.06), doorMat);
    const seal = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.07, 1.08), darkPvcMat);
    seal.position.y = -0.46;
    gate.add(door, seal);
    this.gateDoorMesh = gate;
    this.registerPart('sluice_gate', gate);

    // S06: Actuator / Servo
    const act = new THREE.Group();
    act.position.set(-0.45, 1.98, 0);
    if (isV2) {
      const servo = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.44), new THREE.MeshStandardMaterial({ color: 0x3b5c7a, roughness: 0.4 }));
      servo.position.set(0, -0.1, 0);
      const horn = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.08), new THREE.MeshStandardMaterial({ color: 0xf4eee4 }));
      horn.position.set(0.18, -0.22, 0);
      this.servoHorn = horn;
      act.add(servo, horn);
    } else {
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.56, 16), ironMat);
      motor.position.y = 0.05;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 16), darkPvcMat);
      cap.position.y = 0.34;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 12), chromeMat);
      rod.position.y = -0.35;
      this.actuatorRod = rod;
      act.add(motor, cap, rod);
    }
    this.registerPart('actuator', act);

    // S07: EXTENDED CARRIER CHANNEL & SPLITTER BOX (X = +1.45 to +4.05!)
    const carrier = new THREE.Group();
    const cLen = 2.65;
    const cCenter = 2.74;
    const cSlab = new THREE.Mesh(new THREE.BoxGeometry(cLen, 0.22, isV2 ? 1.02 : 1.18), concMat);
    cSlab.position.set(cCenter, -0.22, 0);
    const cWallB = new THREE.Mesh(new THREE.BoxGeometry(cLen - 0.15, isV2 ? 0.52 : 0.62, 0.11), wallMat);
    cWallB.position.set(cCenter - 0.06, 0.15, isV2 ? -0.42 : -0.46);
    const cWallF = cWallB.clone();
    cWallF.position.z = isV2 ? 0.42 : 0.46;
    carrier.add(cSlab, cWallB, cWallF);

    if (!isV2) {
      // Gentle earthen embankment alongside carrier ditch
      const cBankB = new THREE.Mesh(new THREE.BoxGeometry(cLen, 0.30, 0.42), soilMat);
      cBankB.position.set(cCenter, -0.02, -0.74);
      const cGrassB = new THREE.Mesh(new THREE.BoxGeometry(cLen, 0.06, 0.44), new THREE.MeshStandardMaterial({ color: 0x6b7c4a, roughness: 0.96 }));
      cGrassB.position.set(cCenter, 0.16, -0.74);
      const cBankF = cBankB.clone();
      cBankF.position.z = 0.74;
      const cGrassF = cGrassB.clone();
      cGrassF.position.z = 0.74;
      carrier.add(cBankB, cGrassB, cBankF, cGrassF);
    }

    // Concrete Splitter Box (boks bagi) feeding treated + control beds
    const splitBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 1.55), concMat);
    splitBox.position.set(3.92, 0.02, 0);
    const splitCap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), brownMat);
    splitCap.position.set(3.92, 0.34, 0);
    // Two side weir spouts into the two paddy plots
    const spoutL = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.24), wallMat);
    spoutL.position.set(4.2, 0.10, -0.48);
    const spoutR = spoutL.clone();
    spoutR.position.z = 0.48;
    carrier.add(splitBox, splitCap, spoutL, spoutR);
    this.registerPart('carrier_channel', carrier);

    // D01: Solar Pole
    const pole = new THREE.Group();
    pole.position.set(-1.15, 0, -1.12);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, isV2 ? 1.85 : 2.55, 16), isV2 ? darkPvcMat : ironMat);
    tube.position.y = isV2 ? 0.85 : 1.2;
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.08, 16), ironMat);
    flange.position.y = -0.08;
    pole.add(tube, flange);
    this.registerPart('solar_pole', pole);

    // D02: Solar Panel
    const solar = new THREE.Group();
    solar.position.set(-1.15, isV2 ? 1.86 : 2.56, -1.12);
    const sFrame = new THREE.Mesh(new THREE.BoxGeometry(isV2 ? 1.1 : 1.65, 0.06, isV2 ? 0.78 : 1.15), ironMat);
    const sFace = new THREE.Mesh(
      new THREE.PlaneGeometry(isV2 ? 1.0 : 1.54, isV2 ? 0.68 : 1.04),
      new THREE.MeshStandardMaterial({ map: this.solarTex, roughness: 0.24, metalness: 0.42 })
    );
    sFace.rotation.x = -Math.PI / 2;
    sFace.position.y = 0.035;
    solar.add(sFrame, sFace);
    solar.rotation.x = 0.26;
    this.registerPart('solar_panel', solar);

    // D03: Control Box IP65
    const box = new THREE.Group();
    box.position.set(-1.15, isV2 ? 1.08 : 1.48, -0.96);
    const boxShell = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.68, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xe7dfd1, roughness: 0.5, metalness: 0.08 })
    );
    boxShell.position.z = -0.18;
    box.add(boxShell);
    this.registerPart('ctrl_box', box);

    // D04: Lid
    const lid = new THREE.Group();
    lid.position.set(-1.15, isV2 ? 1.08 : 1.48, -0.75);
    const lidMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.68, 0.04),
      new THREE.MeshPhysicalMaterial({ color: 0xfbf7ef, transparent: true, opacity: 0.28, roughness: 0.08 })
    );
    const border = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.70, 0.02), new THREE.MeshBasicMaterial({ color: 0x5c4033, wireframe: true }));
    lid.add(lidMesh, border);
    this.registerPart('ctrl_lid', lid);

    // D05: ESP32 PCB
    const esp = new THREE.Group();
    esp.position.set(-1.28, isV2 ? 1.13 : 1.53, -0.94);
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.04), new THREE.MeshStandardMaterial({ color: 0x3b5235, roughness: 0.48 }));
    const chip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.04), chromeMat);
    chip.position.set(-0.08, 0.02, 0.03);
    [0xb24a3b, 0xc78d3c, 0x3b6885, 0x567b4d].forEach((wc, idx) => {
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6), new THREE.MeshStandardMaterial({ color: wc }));
      wire.position.set(-0.14 + idx * 0.09, -0.22, 0.03);
      esp.add(wire);
    });
    esp.add(pcb, chip);
    this.registerPart('esp32_pcb', esp);

    // D06: Battery
    const batt = new THREE.Group();
    batt.position.set(-0.92, isV2 ? 0.90 : 1.30, -0.94);
    const bBody = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.22), new THREE.MeshStandardMaterial({ color: 0x35536b, roughness: 0.42 }));
    const tR = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 10), new THREE.MeshStandardMaterial({ color: 0xa33f32 }));
    tR.position.set(-0.09, 0.13, 0);
    const tB = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 10), darkPvcMat);
    tB.position.set(0.09, 0.13, 0);
    batt.add(bBody, tR, tB);
    this.registerPart('battery', batt);

    // D07: Modem 4G
    const modem = new THREE.Group();
    modem.position.set(-0.84, isV2 ? 1.24 : 1.64, -0.92);
    const mBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.05), darkPvcMat);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.56, 8), darkPvcMat);
    ant.position.set(0.06, 0.44, 0);
    modem.add(mBox, ant);
    this.registerPart('modem_4g', modem);

    // D08: OLED Live Screen
    const oledG = new THREE.Group();
    oledG.position.set(-1.32, isV2 ? 0.93 : 1.33, -0.81);
    const oledBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.04), darkPvcMat);
    const oledFace = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.19), new THREE.MeshBasicMaterial({ map: this.oled.tex }));
    oledFace.position.z = 0.022;
    oledG.add(oledBody, oledFace);
    this.registerPart('oled_screen', oledG);

    // D09: Beacon LED + Manual Override Switch
    const beacon = new THREE.Group();
    beacon.position.set(-1.52, isV2 ? 1.48 : 1.88, -0.92);
    const bBase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.06, 16), darkPvcMat);
    this.beaconMat = new THREE.MeshStandardMaterial({ color: 0x5c8550, emissive: 0x5c8550, emissiveIntensity: 0.75, roughness: 0.25 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), this.beaconMat);
    dome.position.y = 0.07;
    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.08), new THREE.MeshStandardMaterial({ color: 0x9b3a30 }));
    sw.position.set(0.36, -0.78, 0.14);
    beacon.add(bBase, dome, sw);
    this.registerPart('beacon_led', beacon);

    // Shared live water materials (also used inside the optical bypass chamber!)
    this.waterInMat = new THREE.MeshPhysicalMaterial({ color: this.waterColorIn, transparent: true, opacity: 0.86, roughness: 0.18, metalness: 0.04 });
    this.waterOutMat = new THREE.MeshPhysicalMaterial({ color: this.waterColorOut, transparent: true, opacity: 0.78, roughness: 0.14, metalness: 0.03 });

    // O01: Optical Dark Bypass Chamber (opaque shell, hidden on X-Ray to inspect submerged probes)
    const optShell = new THREE.Group();
    optShell.position.set(-1.55, 0.34, 0.86);
    const optBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, 0.44, 0.40),
      new THREE.MeshPhysicalMaterial({ color: 0x2a231e, transparent: true, opacity: isV2 ? 0.45 : 0.74, roughness: 0.5 })
    );
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.24), glassMat);
    win.position.set(0, 0, 0.205);
    const cleanCap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 16), mossMat);
    cleanCap.rotation.z = Math.PI / 2;
    cleanCap.position.set(-0.51, 0, 0);
    optShell.add(optBody, win, cleanCap);
    this.registerPart('optical_shell', optShell);

    // Physical bypass plumbing (ALWAYS visible, even when Lepas Casing hides optical_shell!)
    const plumbing = new THREE.Group();
    // Translucent polycarbonate pipes so the flowing sample droplets inside stay clearly visible
    const pipeMat = new THREE.MeshPhysicalMaterial({ color: 0xb5bcc2, transparent: true, opacity: 0.38, roughness: 0.14, metalness: 0.1, side: THREE.DoubleSide });
    const valveMat = new THREE.MeshStandardMaterial({ color: 0x2b6285, roughness: 0.4 });
    this.waterBypassMat = new THREE.MeshPhysicalMaterial({ color: this.waterColorIn, transparent: true, opacity: 0.36, roughness: 0.14 });
    const mkBypassPipe = (px, py, isInlet) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.56, 14), pipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, py, 0.60);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.05, 14), ironMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(px, py, 0.67);
      const valve = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.05), valveMat);
      valve.position.set(px, py + 0.075, 0.74);
      const coreWater = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.56, 10), this.waterBypassMat);
      coreWater.rotation.x = Math.PI / 2;
      coreWater.position.set(px, py, 0.60);
      coreWater.userData.noShadow = true;
      if (isInlet) {
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 12), chromeMat);
        tip.rotation.x = Math.PI / 2;
        tip.position.set(px, py, 0.32);
        plumbing.add(tip);
      }
      plumbing.add(pipe, collar, valve, coreWater);
    };
    mkBypassPipe(-1.92, 0.31, true);   // Inlet pipe from Cikijing River (under water surface!)
    mkBypassPipe(-1.18, 0.25, false);  // Return pipe back to river

    // Live translucent water volume inside the bypass chamber (so flowing sample droplets pop clearly!)
    this.waterBypassMesh = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.24, 0.30), this.waterBypassMat);
    this.waterBypassMesh.position.set(-1.55, 0.29, 0.86);
    this.waterBypassMesh.userData.noShadow = true;
    plumbing.add(this.waterBypassMesh);

    // Animated droplets flowing: river → inlet pipe → sensor bay (past 4 probes) → outlet pipe → river
    this.bypassCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.92, 0.33, 0.16),
      new THREE.Vector3(-1.92, 0.31, 0.56),
      new THREE.Vector3(-1.92, 0.30, 0.86),
      new THREE.Vector3(-1.72, 0.28, 0.90),
      new THREE.Vector3(-1.55, 0.31, 0.82),
      new THREE.Vector3(-1.35, 0.27, 0.90),
      new THREE.Vector3(-1.18, 0.26, 0.86),
      new THREE.Vector3(-1.18, 0.25, 0.54),
      new THREE.Vector3(-1.18, 0.25, 0.16),
    ]);
    const bpDropGeo = new THREE.SphereGeometry(0.036, 8, 8);
    this.bypassParticles = [];
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: this.waterColorIn });
      const drop = new THREE.Mesh(bpDropGeo, mat);
      drop.userData.u = i / 26;
      drop.userData.speed = 0.24 + (i % 4) * 0.025;
      plumbing.add(drop);
      this.bypassParticles.push(drop);
    }

    // Waterproof conduit cable routed cleanly from the side junction of the sensor bay
    // along the canal edge into a bottom PG7 gland on the IP65 box directly under the ESP32 PCB
    // (NOT from the top of the turbidity probe and NOT into the OLED screen!)
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.99, 0.36, 0.86),
      new THREE.Vector3(-2.16, 0.42, 0.78),
      new THREE.Vector3(-2.16, 0.92, 0.64),
      new THREE.Vector3(-2.16, 0.94, -0.64),
      new THREE.Vector3(-1.90, 0.92, -0.98),
      new THREE.Vector3(-1.28, isV2 ? 0.76 : 1.14, -0.96),
      new THREE.Vector3(-1.28, isV2 ? 0.98 : 1.38, -0.94),
    ]);
    const cable = new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 32, 0.022, 8, false), darkPvcMat);
    const glandSensor = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.08, 12), chromeMat);
    glandSensor.rotation.z = Math.PI / 2;
    glandSensor.position.set(-1.99, 0.36, 0.86);
    const glandBox = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.08, 12), chromeMat);
    glandBox.position.set(-1.28, isV2 ? 0.76 : 1.15, -0.96);
    plumbing.add(cable, glandSensor, glandBox);
    this.root.add(plumbing);

    // O02: TCS34725 + white LED
    const tcs = new THREE.Group();
    tcs.position.set(-1.55, 0.34, 0.90);
    const tcsPcb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.04), new THREE.MeshStandardMaterial({ color: 0x456078 }));
    const ledGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d9, emissiveIntensity: 1.45 })
    );
    ledGlow.position.set(0, 0, -0.05);
    tcs.add(tcsPcb, ledGlow);
    this.registerPart('sensor_tcs', tcs);

    // O03: pH Probe
    const phG = new THREE.Group();
    phG.position.set(-1.26, 0.48, 0.86);
    const phBody = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.58, 12), chromeMat);
    const phCap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0x3b6885 }));
    phCap.position.y = 0.24;
    phG.add(phBody, phCap);
    this.registerPart('sensor_ph', phG);

    // O04: TDS
    const tdsG = new THREE.Group();
    tdsG.position.set(-1.82, 0.46, 0.86);
    const tdsCap = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 12), darkPvcMat);
    tdsCap.position.y = 0.22;
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8), chromeMat);
    p1.position.set(-0.018, -0.02, 0);
    const p2 = p1.clone();
    p2.position.x = 0.018;
    tdsG.add(tdsCap, p1, p2);
    this.registerPart('sensor_tds', tdsG);

    // O05: Turbidity
    const turbG = new THREE.Group();
    turbG.position.set(-1.55, 0.62, 0.80);
    const tb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), new THREE.MeshStandardMaterial({ color: 0xc28538 }));
    const prong = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.06), darkPvcMat);
    prong.position.y = -0.18;
    turbG.add(tb, prong);
    this.registerPart('sensor_turb', turbG);

    // F01: Filter Cartridge Housing
    const fHouse = new THREE.Group();
    fHouse.position.set(0.86, 0.34, 0);
    if (isV2) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.46, 0.88, 28),
        new THREE.MeshPhysicalMaterial({ color: 0xeee9df, transparent: true, opacity: 0.34, roughness: 0.1 })
      );
      fHouse.add(col);
    } else {
      const tank = new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.86, 1.08),
        new THREE.MeshPhysicalMaterial({ color: 0x6f6253, transparent: true, opacity: 0.56, roughness: 0.4 })
      );
      fHouse.add(tank);
    }
    this.registerPart('filter_housing', fHouse);

    // F02–F04: 3 Filter Layers (Biochar charcoal | Zeolite sage-clay | Chitosan ochre)
    const mkLayer = (x, v2y, color, id) => {
      const g = new THREE.Group();
      if (isV2) {
        g.position.set(0.86, v2y, 0);
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.40, 0.22, 24), new THREE.MeshStandardMaterial({ color, roughness: 0.88 })));
      } else {
        g.position.set(x, 0.28, 0);
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.62, 0.92), new THREE.MeshStandardMaterial({ color, roughness: 0.9 })));
      }
      this.registerPart(id, g);
    };
    mkLayer(0.52, 0.08, 0x26211e, 'layer_biochar');
    mkLayer(0.86, 0.34, 0x9ea58e, 'layer_zeolite');
    mkLayer(1.20, 0.60, 0xc3915d, 'layer_chitosan');

    // L01: Paddy Plot moved further downstream (X = +4.95)
    const paddy = new THREE.Group();
    paddy.position.set(4.95, -0.02, 0);
    const mudBed = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.24, isV2 ? 2.1 : 2.5), soilMat);
    mudBed.position.y = -0.10;
    const bundMid = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.09, 0.14), soilMat);
    bundMid.position.set(0, 0.05, 0);
    const treatBed = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.06, isV2 ? 0.86 : 1.05), new THREE.MeshStandardMaterial({ color: 0x4c6e3b, roughness: 0.85 }));
    treatBed.position.set(0, 0.04, isV2 ? -0.52 : -0.64);
    const ctrlBed = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.06, isV2 ? 0.86 : 1.05), new THREE.MeshStandardMaterial({ color: 0x8b8e53, roughness: 0.9 }));
    ctrlBed.position.set(0, 0.04, isV2 ? 0.52 : 0.64);
    paddy.add(mudBed, bundMid, treatBed, ctrlBed);

    const tuftGeo = new THREE.ConeGeometry(0.068, 0.28, 6);
    for (let rx = -0.62; rx <= 0.64; rx += 0.28) {
      for (let rz = -0.34; rz <= 0.35; rz += 0.31) {
        const t1 = new THREE.Mesh(tuftGeo, new THREE.MeshStandardMaterial({ color: 0x5c8544, roughness: 0.78 }));
        t1.position.set(rx, 0.21, (isV2 ? -0.52 : -0.64) + rz);
        const t2 = new THREE.Mesh(tuftGeo, new THREE.MeshStandardMaterial({ color: 0xa29d5b, roughness: 0.86 }));
        t2.position.set(rx, 0.16, (isV2 ? 0.52 : 0.64) + rz);
        paddy.add(t1, t2);
      }
    }
    this.registerPart('paddy_plot', paddy);

    // Water Surface Ribbons (upstream + gate + long carrier channel!)
    this.waterInMesh = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.36, 1.08), this.waterInMat);
    this.waterInMesh.position.set(-2.10, 0.18, 0);
    this.waterInMesh.userData.noShadow = true;
    this.root.add(this.waterInMesh);

    this.waterMidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.28, 1.08), this.waterInMat);
    this.waterMidMesh.position.set(0.0, 0.14, 0);
    this.waterMidMesh.userData.noShadow = true;
    this.root.add(this.waterMidMesh);

    this.waterOutMesh = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.22, isV2 ? 0.74 : 0.80), this.waterOutMat);
    this.waterOutMesh.position.set(2.68, 0.08, 0);
    this.waterOutMesh.userData.noShadow = true;
    this.root.add(this.waterOutMesh);

    // Animated droplets traveling entire river → filter → long carrier ditch!
    const dropGeo = new THREE.SphereGeometry(0.056, 8, 8);
    this.waterParticles = [];
    for (let i = 0; i < 82; i++) {
      const m = new THREE.Mesh(dropGeo, new THREE.MeshBasicMaterial({ color: this.waterColorIn }));
      m.position.set(-3.65 + Math.random() * 7.45, 0.36, (Math.random() - 0.5) * 0.65);
      m.userData.speed = 0.58 + Math.random() * 0.45;
      m.userData.zBase = m.position.z;
      this.root.add(m);
      this.waterParticles.push(m);
    }

    // Rain streaks (visible only when scenario === 'rain')
    const rainGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.45, 4);
    const rainMat = new THREE.MeshBasicMaterial({ color: 0xbcd3df, transparent: true, opacity: 0.58 });
    this.rainDrops = [];
    for (let i = 0; i < 95; i++) {
      const drop = new THREE.Mesh(rainGeo, rainMat);
      drop.position.set(-4.2 + Math.random() * 10.6, Math.random() * 5.2, -2.6 + Math.random() * 5.2);
      drop.rotation.z = 0.14;
      drop.visible = this.scenario === 'rain';
      drop.userData.speed = 6.2 + Math.random() * 2.5;
      this.root.add(drop);
      this.rainDrops.push(drop);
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
    this.grid = new THREE.GridHelper(28, 28, bd.grid1, bd.grid2);
    this.grid.position.y = -0.35;
    this.scene.add(this.grid);
    return key;
  }

  cycleBackdrop() {
    const keys = ['light', 'dark', 'blueprint'];
    return this.setBackdrop(keys[(keys.indexOf(this.backdropKey) + 1) % keys.length]);
  }

  setExplode(pct) { this.explode = pct / 100; this.applyExplode(); }

  applyExplode() {
    this.partGroups.forEach(({ group, basePos, meta }) => {
      if (!meta) return;
      const [ex, ey, ez] = meta.explode || [0, 0, 0];
      group.position.set(basePos.x + ex * this.explode, basePos.y + ey * this.explode, basePos.z + ez * this.explode);
    });
  }

  setXray(on) { this.xray = on; this.applyVisibility(); }

  setWaterVisible(on) {
    this.showWater = on;
    this.waterInMesh.visible = on;
    this.waterMidMesh.visible = on;
    this.waterOutMesh.visible = on;
    if (this.waterBypassMesh) this.waterBypassMesh.visible = on;
    this.waterParticles.forEach((p) => { p.visible = on; });
    this.bypassParticles.forEach((p) => { p.visible = on; });
  }

  setDebrisVisible(on) {
    this.showDebris = on;
    if (this.partGroups.has('river_debris')) {
      this.partGroups.get('river_debris').group.visible = on && !this.hiddenIds.has('river_debris');
    }
  }

  clearDebris() {
    // Push floating debris back upstream to show trash rack cleanup
    this.debrisItems.forEach((item, i) => {
      item.position.x = -3.75 - (i % 5) * 0.08 + Math.random() * 0.25;
      item.position.z = (Math.random() - 0.5) * 0.82;
    });
  }

  setAutoRotate(on) {
    this.autoRotate = on;
    this.controls.autoRotate = on;
    this.controls.autoRotateSpeed = 1.4;
  }

  setAssemblyStep(step) { this.assemblyStep = step; this.applyVisibility(); }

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
    PARTS.forEach((p) => { if (p.id !== id) this.hiddenIds.add(p.id); });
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
      if (id === 'river_debris' && !this.showDebris) vis = false;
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
            child.material.emissive.setHex(0xb3834c);
            child.material.emissiveIntensity = 0.42;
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
      const dist = Math.max(size.length() * 1.85, 2.3);
      const offset = this.camera.position.clone().sub(this.controls.target).normalize().multiplyScalar(dist);
      this.camAnim = { toPos: center.clone().add(offset), toTarget: center };
    }
  }

  setCameraPreset(name) {
    const p = CAM_PRESETS[this.version][name] || CAM_PRESETS[this.version].iso;
    this.camAnim = { toPos: new THREE.Vector3(...p.pos), toTarget: new THREE.Vector3(...p.target) };
  }

  updateTelemetry(simState, filterEfficiency = 0.85, scenario = 'normal') {
    this.simState = simState;
    this.simLevel = simState.level;
    this.scenario = scenario;
    this.gateTarget = simState.gateClosed ? 1 : 0;
    this.filterEff = filterEfficiency;

    const [r, g, b] = simState.rgb;
    this.waterColorIn.setRGB(r / 255, g / 255, b / 255);
    const clean = new THREE.Color('#c8e0db');
    this.waterColorOut.copy(this.waterColorIn).lerp(clean, Math.max(0.15, Math.min(0.95, filterEfficiency)));

    if (this.waterInMat) this.waterInMat.color.copy(this.waterColorIn);
    if (this.waterBypassMat) this.waterBypassMat.color.copy(this.waterColorIn);
    if (this.waterOutMat) this.waterOutMat.color.copy(this.waterColorOut);

    this.rainDrops.forEach((d) => { d.visible = scenario === 'rain'; });
    drawOled(this.oled, simState);
  }

  forceResize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  bindEvents() {
    window.addEventListener('resize', () => this.forceResize());

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    this.renderer.domElement.addEventListener('pointerdown', (e) => { downPos = { x: e.clientX, y: e.clientY }; });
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
    if (this.actuatorRod) this.actuatorRod.position.y = -0.35 - this.gateProgress * 0.56;
    if (this.servoHorn) this.servoHorn.rotation.x = this.gateProgress * 0.9;

    // Beacon status LED
    if (this.beaconMat) {
      if (this.simLevel === 'BAHAYA') {
        const blink = 0.35 + 0.9 * (Math.sin(t * 9) * 0.5 + 0.5);
        this.beaconMat.color.setHex(0xb8433b);
        this.beaconMat.emissive.setHex(0xb8433b);
        this.beaconMat.emissiveIntensity = blink;
      } else if (this.simLevel === 'WASPADA') {
        this.beaconMat.color.setHex(0xc9922c);
        this.beaconMat.emissive.setHex(0xc9922c);
        this.beaconMat.emissiveIntensity = 0.85;
      } else {
        this.beaconMat.color.setHex(0x5c8550);
        this.beaconMat.emissive.setHex(0x5c8550);
        this.beaconMat.emissiveIntensity = 0.7;
      }
    }

    // Floating river debris drifting and piling against trash rack!
    if (this.showDebris) {
      this.debrisItems.forEach((item) => {
        const { speed, phase, stopX } = item.userData;
        if (item.position.x < stopX) {
          item.position.x += speed * dt * (this.scenario === 'rain' ? 1.7 : 1.0);
          item.rotation.y += dt * 0.35;
        }
        item.position.y = 0.39 + Math.sin(t * 3.1 + phase) * 0.02;
      });
    }

    // Water flow along entire river → filter → extended carrier channel!
    if (this.showWater) {
      const closed = this.gateProgress > 0.6;
      if (this.waterMidMesh) this.waterMidMesh.scale.y = closed ? 0.2 : 1.0;
      if (this.waterOutMesh) this.waterOutMesh.scale.y = closed ? 0.28 : 1.0;
      const spdBoost = this.scenario === 'rain' ? 1.45 : 1.0;
      this.waterParticles.forEach((p) => {
        if (closed && p.position.x > -0.62 && p.position.x < -0.3) {
          p.position.x = -3.65;
        } else {
          p.position.x += p.userData.speed * dt * spdBoost * (closed && p.position.x > -0.45 ? 0.22 : 1.0);
          if (p.position.x > 3.85) p.position.x = -3.68;
        }
        if (p.position.x > 1.35) {
          p.position.y = 0.21 + Math.sin(t * 3.6 + p.userData.zBase * 4) * 0.018;
          p.position.z = p.userData.zBase * 0.7;
        } else {
          p.position.y = 0.37 + Math.sin(t * 4 + p.userData.zBase * 5) * 0.024;
          p.position.z = p.userData.zBase;
        }
        p.material.color.copy(p.position.x > 1.05 ? this.waterColorOut : this.waterColorIn);
      });

      // Continuous upstream bypass loop (stays flowing even when main gate closes so ESP32 detects when river clears!)
      if (this.bypassCurve && this.bypassParticles.length) {
        const boost = this.scenario === 'rain' ? 1.5 : 1.0;
        this.bypassParticles.forEach((d) => {
          d.userData.u = (d.userData.u + d.userData.speed * boost * dt) % 1;
          this.bypassCurve.getPointAt(d.userData.u, d.position);
          d.position.y += Math.sin(t * 5 + d.userData.u * 18) * 0.014;
          d.material.color.copy(this.waterColorIn).offsetHSL(0, 0.08, 0.08);
        });
      }
    }

    // Rain fall animation
    if (this.scenario === 'rain') {
      this.rainDrops.forEach((d) => {
        d.position.y -= d.userData.speed * dt;
        d.position.x -= d.userData.speed * 0.14 * dt;
        if (d.position.y < -0.1) {
          d.position.y = 4.6 + Math.random() * 1.4;
          d.position.x = -4.2 + Math.random() * 10.6;
        }
      });
    }

    if (this.camAnim) {
      this.camera.position.lerp(this.camAnim.toPos, 0.12);
      this.controls.target.lerp(this.camAnim.toTarget, 0.12);
      if (this.camera.position.distanceTo(this.camAnim.toPos) < 0.04 && this.controls.target.distanceTo(this.camAnim.toTarget) < 0.04) {
        this.camAnim = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
