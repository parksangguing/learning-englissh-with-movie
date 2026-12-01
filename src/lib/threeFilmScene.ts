import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CharacterMood, CharacterSpec, SceneConfig, StoryboardBeat, VisualStyle } from '../types';
import { MasterTimeline } from './clipRenderer';

interface ArticulatedCharacterRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  mouthMesh: THREE.Mesh;
  leftLid: THREE.Mesh;
  rightLid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  basketGroup: THREE.Group;
  bandageMesh: THREE.Mesh;
}

interface ZombieRig {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  baseX: number;
  baseZ: number;
}

function detectSoftwareGl(): boolean {
  try {
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createGroundTexture(maxAniso: number, style: VisualStyle): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = style === 'realistic' ? '#657D58' : style === 'live_action' ? '#5E7454' : '#739166';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle organic grass blades & soil variation
  for (let i = 0; i < 4200; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * 512;
    const y = (Math.sin(i * 78.233) * 19341.123 % 1 + 1) % 1 * 512;
    const shade = i % 3 === 0 ? '#7E9B6E' : i % 3 === 1 ? '#576D4B' : '#8BA479';
    ctx.fillStyle = shade;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(x, y, 2, 6);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createWoodTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#B89572';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? '#A98460' : '#C09D7A';
    ctx.fillRect(0, y, 256, 30);
    ctx.fillStyle = '#7E5E40';
    ctx.fillRect(0, y + 30, 256, 2);
  }
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#6A4E34';
  for (let i = 0; i < 220; i++) {
    const x = (i * 47) % 256;
    const y = (i * 29) % 256;
    ctx.fillRect(x, y, 28, 1.5);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function buildCharacterRig(
  spec: CharacterSpec,
  style: VisualStyle,
  woodTex: THREE.CanvasTexture
): ArticulatedCharacterRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.skinTone),
    roughness: style === '3d_animation' ? 0.55 : 0.48,
    metalness: 0.02,
  });

  const coatMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.outfitColor),
    roughness: 0.82,
    metalness: 0.04,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentColor),
    roughness: 0.78,
    metalness: 0.02,
  });

  const pantsMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#343F3D'),
    roughness: 0.85,
    metalness: 0.03,
  });

  const shoeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2A2421'),
    roughness: 0.45,
    metalness: 0.08,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.hairColor),
    roughness: 0.65,
    metalness: 0.05,
  });

  // Ground contact shadow disc
  const contactGeo = new THREE.CircleGeometry(0.44, 24);
  const contactMat = new THREE.MeshBasicMaterial({
    color: 0x16221c,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const contactDisc = new THREE.Mesh(contactGeo, contactMat);
  contactDisc.rotation.x = -Math.PI / 2;
  contactDisc.position.y = 0.015;
  root.add(contactDisc);

  // Shoes (grounded at y=0)
  [-0.14, 0.14].forEach((lx) => {
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.28), shoeMat);
    shoe.position.set(lx, 0.05, 0.04);
    shoe.castShadow = true;
    shoe.receiveShadow = true;
    bodyGroup.add(shoe);

    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.56, 6, 12), pantsMat);
    leg.position.set(lx, 0.44, 0);
    leg.castShadow = true;
    leg.receiveShadow = true;
    bodyGroup.add(leg);
  });

  // Torso coat/cardigan
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.52, 8, 16), coatMat);
  torso.scale.set(1.06, 1, 0.74);
  torso.position.set(0, 1.06, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Accent shirt collar & buttons
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.18, 14), accentMat);
  collar.position.set(0, 1.38, 0.04);
  bodyGroup.add(collar);

  for (let b = 0; b < 3; b++) {
    const btn = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#EAE5D8', roughness: 0.3, metalness: 0.2 })
    );
    btn.position.set(0, 1.24 - b * 0.14, 0.19);
    bodyGroup.add(btn);
  }

  // Left Arm Pivot
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.3, 1.34, 0);
  bodyGroup.add(leftArmPivot);

  const lSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.44, 6, 12), coatMat);
  lSleeve.position.set(0, -0.24, 0);
  lSleeve.castShadow = true;
  leftArmPivot.add(lSleeve);

  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 12), skinMat);
  lHand.position.set(0, -0.51, 0);
  lHand.castShadow = true;
  leftArmPivot.add(lHand);

  // Empty food basket (attached to left hand, visible in Beat 2)
  const basketGroup = new THREE.Group();
  basketGroup.position.set(0, -0.58, 0.14);
  const basketBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.15, 0.2, 14),
    new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85 })
  );
  basketBase.castShadow = true;
  basketGroup.add(basketBase);
  const basketHandle = new THREE.Mesh(
    new THREE.TorusGeometry(0.18, 0.018, 8, 18, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#8A6440', roughness: 0.75 })
  );
  basketHandle.position.y = 0.08;
  basketGroup.add(basketHandle);
  basketGroup.visible = false;
  leftArmPivot.add(basketGroup);

  // Right Arm Pivot
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.3, 1.34, 0);
  bodyGroup.add(rightArmPivot);

  const rSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.44, 6, 12), coatMat);
  rSleeve.position.set(0, -0.24, 0);
  rSleeve.castShadow = true;
  rightArmPivot.add(rSleeve);

  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 12), skinMat);
  rHand.position.set(0, -0.51, 0);
  rHand.castShadow = true;
  rightArmPivot.add(rHand);

  // Comical bandage for zombie bite (visible in Beat 2 & 3)
  const bandageMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.084, 0.084, 0.12, 14),
    new THREE.MeshStandardMaterial({ color: '#FAF8F5', roughness: 0.7 })
  );
  bandageMesh.position.set(0, -0.32, 0);
  bandageMesh.visible = false;
  rightArmPivot.add(bandageMesh);

  // Neck + Articulated Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.14, 12), skinMat);
  neck.position.set(0, 1.46, 0);
  bodyGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.69, 0);
  bodyGroup.add(headGroup);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 20), skinMat);
  headMesh.scale.set(0.95, 1.06, 0.96);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Subtle nose for 3D profile depth
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), skinMat);
  nose.scale.set(0.9, 1.1, 1.25);
  nose.position.set(0, -0.02, 0.23);
  headGroup.add(nose);

  // Sculpted Hair
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.255, 22, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairCap.position.set(0, 0.02, -0.015);
  hairCap.rotation.x = -0.18;
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  if (spec.hairStyle === 'bob') {
    [-0.21, 0.21].forEach((hx) => {
      const sideLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.2, 6, 10), hairMat);
      sideLock.position.set(hx, -0.05, -0.02);
      sideLock.castShadow = true;
      headGroup.add(sideLock);
    });
    const backBob = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.16), hairMat);
    backBob.position.set(0, -0.06, -0.18);
    headGroup.add(backBob);
  }

  // Glossy 3D Eyes
  const scleraMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.15 });
  const irisMat = new THREE.MeshStandardMaterial({ color: '#1E2421', roughness: 0.1, metalness: 0.1 });

  [-0.085, 0.085].forEach((ex) => {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), scleraMat);
    sclera.scale.set(1, 1.1, 0.65);
    sclera.position.set(ex, 0.025, 0.205);
    headGroup.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), irisMat);
    iris.position.set(ex, 0.025, 0.228);
    headGroup.add(iris);
  });

  // Eyelids for blinking
  const leftLid = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.04), skinMat);
  leftLid.position.set(-0.085, 0.068, 0.22);
  leftLid.visible = false;
  headGroup.add(leftLid);

  const rightLid = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.04), skinMat);
  rightLid.position.set(0.085, 0.068, 0.22);
  rightLid.visible = false;
  headGroup.add(rightLid);

  // Expressive Eyebrows
  const browMat = new THREE.MeshStandardMaterial({ color: spec.hairColor, roughness: 0.7 });
  const leftBrow = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.03), browMat);
  leftBrow.position.set(-0.085, 0.1, 0.22);
  headGroup.add(leftBrow);

  const rightBrow = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.03), browMat);
  rightBrow.position.set(0.085, 0.1, 0.22);
  headGroup.add(rightBrow);

  // Articulated 3D Mouth for lip-sync
  const mouthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.042, 12, 10),
    new THREE.MeshStandardMaterial({ color: '#7A352C', roughness: 0.4 })
  );
  mouthMesh.scale.set(1.2, 0.35, 0.5);
  mouthMesh.position.set(0, -0.105, 0.218);
  headGroup.add(mouthMesh);

  return {
    root,
    bodyGroup,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    mouthMesh,
    leftLid,
    rightLid,
    leftBrow,
    rightBrow,
    basketGroup,
    bandageMesh,
  };
}

function buildFriendlyZombieRig(x: number, z: number): ZombieRig {
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  const body = new THREE.Group();
  root.add(body);

  const zSkinMat = new THREE.MeshStandardMaterial({ color: '#8BB88E', roughness: 0.65 });
  const zCoatMat = new THREE.MeshStandardMaterial({ color: '#5E7266', roughness: 0.85 });
  const zHairMat = new THREE.MeshStandardMaterial({ color: '#3F4F46', roughness: 0.75 });

  [-0.12, 0.12].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.45, 5, 10), zCoatMat);
    leg.position.set(lx, 0.32, 0);
    leg.castShadow = true;
    body.add(leg);
  });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.44, 6, 12), zCoatMat);
  torso.position.set(0, 0.86, 0);
  torso.castShadow = true;
  body.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 16), zSkinMat);
  head.position.set(0, 1.38, 0);
  head.castShadow = true;
  body.add(head);

  const hairTuft = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.16, 7), zHairMat);
  hairTuft.position.set(0, 1.61, 0);
  body.add(hairTuft);

  const eyeWhite = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.2 });
  const pupil = new THREE.MeshStandardMaterial({ color: '#1A211D', roughness: 0.2 });
  [-0.08, 0.08].forEach((ex) => {
    const ew = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), eyeWhite);
    ew.position.set(ex, 1.4, 0.18);
    body.add(ew);
    const ep = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), pupil);
    ep.position.set(ex, 1.4, 0.225);
    body.add(ep);
  });

  // Surprised 'O' mouth
  const zMouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.04, 0.015, 8, 16),
    new THREE.MeshStandardMaterial({ color: '#304037', roughness: 0.6 })
  );
  zMouth.position.set(0, 1.27, 0.21);
  body.add(zMouth);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.26, 1.08, 0);
  const laMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.38, 5, 10), zSkinMat);
  laMesh.position.set(0, -0.2, 0);
  leftArm.add(laMesh);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.26, 1.08, 0);
  const raMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.38, 5, 10), zSkinMat);
  raMesh.position.set(0, -0.2, 0);
  rightArm.add(raMesh);
  body.add(rightArm);

  return { root, body, leftArm, rightArm, baseX: x, baseZ: z };
}

function buildHouseGroup(woodTex: THREE.CanvasTexture, scale = 1): THREE.Group {
  const house = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#EDE0CA',
    roughness: 0.85,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.78,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#B8644B',
    roughness: 0.72,
  });
  const glassGlowMat = new THREE.MeshStandardMaterial({
    color: '#FFE7A3',
    emissive: '#FFCC66',
    emissiveIntensity: 0.7,
    roughness: 0.2,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.6), wallMat);
  body.position.y = 1.1;
  body.castShadow = true;
  body.receiveShadow = true;
  house.add(body);

  // Pitched roof
  const roofGeo = new THREE.ConeGeometry(2.65, 1.4, 4);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 2.88;
  roof.castShadow = true;
  house.add(roof);

  // Chimney
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 1.1, 0.45),
    new THREE.MeshStandardMaterial({ color: '#8A847C', roughness: 0.9 })
  );
  chimney.position.set(0.9, 3.0, -0.5);
  chimney.castShadow = true;
  house.add(chimney);

  // Door & Porch
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.35, 0.1), timberMat);
  door.position.set(0, 0.72, 1.31);
  house.add(door);

  const porch = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 0.9), timberMat);
  porch.position.set(0, 0.09, 1.68);
  porch.receiveShadow = true;
  house.add(porch);

  // Glowing windows
  [-0.95, 0.95].forEach((wx) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.58, 0.08), glassGlowMat);
    win.position.set(wx, 1.25, 1.31);
    house.add(win);
  });

  house.scale.setScalar(scale);
  return house;
}

export class ThreeFilmDirector {
  private renderer: THREE.WebGLRenderer | null = null;
  private webglCanvas: HTMLCanvasElement;
  private threeScene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private charARig: ArticulatedCharacterRig;
  private charBRig: ArticulatedCharacterRig;
  private zombies: ZombieRig[] = [];
  private centerHouse: THREE.Group;
  private sunLight: THREE.DirectionalLight;
  private style: VisualStyle;
  private isFallback2D = false;

  // Reusable scratch objects (Zero GC in render loop)
  private camPosTarget = new THREE.Vector3();
  private camLookCurrent = new THREE.Vector3(0, 1.15, 0);
  private camLookTarget = new THREE.Vector3(0, 1.15, 0);

  constructor(sceneConfig: SceneConfig, width = 1280, height = 720) {
    this.style = sceneConfig.style;
    this.webglCanvas = document.createElement('canvas');
    this.webglCanvas.width = width;
    this.webglCanvas.height = height;

    this.threeScene = new THREE.Scene();

    const fov = sceneConfig.style === 'live_action' ? 35 : sceneConfig.style === 'realistic' ? 40 : 44;
    this.camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 160);
    this.camera.position.set(0, 1.75, 5.8);
    this.camera.lookAt(0, 1.15, 0);

    const isSoftwareGl = detectSoftwareGl();
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.webglCanvas,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      this.renderer.setSize(width, height, false);
      this.renderer.setPixelRatio(1);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = sceneConfig.style === 'live_action' ? 1.04 : 1.12;
      this.renderer.shadowMap.enabled = !isSoftwareGl;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.threeScene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      this.isFallback2D = true;
    }

    const skyColor =
      sceneConfig.style === 'live_action'
        ? new THREE.Color('#D8DDD6')
        : sceneConfig.style === 'realistic'
        ? new THREE.Color('#DAE5DE')
        : new THREE.Color('#D5ECE6');
    this.threeScene.background = skyColor;
    this.threeScene.fog = new THREE.FogExp2(skyColor.getHex(), 0.022);

    // 3-Point Warm/Cool Studio + Outdoor Daylight Rig
    const hemi = new THREE.HemisphereLight(0xd9eef7, 0x6b7c59, 0.82);
    this.threeScene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 1.85);
    this.sunLight.position.set(6, 9, 6);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 35;
    const d = 10;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.threeScene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0xd4e8ff, 0.65);
    rimLight.position.set(-5, 4, -6);
    this.threeScene.add(rimLight);

    const maxAniso = this.renderer?.capabilities.getMaxAnisotropy() ?? 1;
    const groundTex = createGroundTexture(maxAniso, sceneConfig.style);
    const woodTex = createWoodTexture(maxAniso);

    // Extended natural rolling terrain (no boxed rectangular walls)
    const groundGeo = new THREE.PlaneGeometry(90, 90, 48, 48);
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const gx = pos.getX(i);
      const gy = pos.getY(i); // maps to -Z after rotation
      const dist = Math.hypot(gx, gy);
      if (dist > 6.5) {
        const hill = Math.sin(gx * 0.22) * Math.cos(gy * 0.22) * Math.min(3.5, (dist - 6.5) * 0.18);
        pos.setZ(i, Math.max(0, hill));
      }
    }
    groundGeo.computeVertexNormals();
    const ground = new THREE.Mesh(
      groundGeo,
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.94, metalness: 0.0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.threeScene.add(ground);

    // Environment adapted gently to place
    const placeLower = sceneConfig.place.toLowerCase();
    const isCafe = placeLower.includes('cafe') || placeLower.includes('coffee');
    const isRooftop = placeLower.includes('rooftop') || placeLower.includes('city');

    if (isCafe) {
      const patioFloor = new THREE.Mesh(
        new THREE.BoxGeometry(10, 0.06, 8),
        new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.8 })
      );
      patioFloor.position.set(0, 0.03, 0);
      patioFloor.receiveShadow = true;
      this.threeScene.add(patioFloor);

      const tableTop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.65, 0.08, 20),
        new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.6 })
      );
      tableTop.position.set(0, 0.78, 0.45);
      tableTop.castShadow = true;
      this.threeScene.add(tableTop);

      const tableLeg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.14, 0.78, 12),
        new THREE.MeshStandardMaterial({ color: '#3B3F3D', roughness: 0.5, metalness: 0.4 })
      );
      tableLeg.position.set(0, 0.39, 0.45);
      this.threeScene.add(tableLeg);
    } else if (isRooftop) {
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(12, 0.1, 10),
        new THREE.MeshStandardMaterial({ color: '#C6C4BC', roughness: 0.9 })
      );
      deck.position.set(0, 0.05, 0);
      deck.receiveShadow = true;
      this.threeScene.add(deck);

      // Distant city skyline silhouettes
      const bMat = new THREE.MeshStandardMaterial({ color: '#8C9B97', roughness: 0.85 });
      for (let b = -6; b <= 6; b++) {
        const bh = 4 + ((Math.abs(b) * 3) % 5);
        const bMesh = new THREE.Mesh(new THREE.BoxGeometry(2.2, bh, 2.2), bMat);
        bMesh.position.set(b * 3.2, bh / 2 - 1, -18 - (Math.abs(b) % 2) * 3);
        this.threeScene.add(bMesh);
      }
    } else {
      // Countryside wooden split-rail fence
      const fenceMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85 });
      for (let fx = -8; fx <= 8; fx += 2.2) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), fenceMat);
        post.position.set(fx, 0.52, -2.4);
        post.castShadow = true;
        this.threeScene.add(post);
      }
      [0.42, 0.78].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(18, 0.08, 0.07), fenceMat);
        rail.position.set(0, ry, -2.4);
        rail.castShadow = true;
        this.threeScene.add(rail);
      });

      // Background cozy farmhouse
      const farHouse = buildHouseGroup(woodTex, 0.72);
      farHouse.position.set(-4.6, 0, -6.4);
      farHouse.rotation.y = 0.32;
      this.threeScene.add(farHouse);

      // Instanced stylized pine trees ringing the distant hills
      const treeCount = 28;
      const trunkGeo = new THREE.CylinderGeometry(0.14, 0.2, 1.2, 8);
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#6E523A', roughness: 0.9 });
      const foliageGeo = new THREE.ConeGeometry(0.95, 2.4, 9);
      const foliageMat = new THREE.MeshStandardMaterial({ color: '#4B6F52', roughness: 0.85 });

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
      const canopies = new THREE.InstancedMesh(foliageGeo, foliageMat, treeCount);
      trunks.castShadow = true;
      canopies.castShadow = true;

      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      for (let i = 0; i < treeCount; i++) {
        const angle = (i / treeCount) * Math.PI * 1.4 - Math.PI * 0.7;
        const radius = 11 + (i % 4) * 3.2;
        const tx = Math.sin(angle) * radius;
        const tz = -Math.cos(angle) * radius - 3;
        const sc = 0.85 + (i % 5) * 0.12;

        dummy.position.set(tx, 0.6 * sc, tz);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tx, 1.9 * sc, tz);
        dummy.updateMatrix();
        canopies.setMatrixAt(i, dummy.matrix);

        tint.setHSL(0.34 + (i % 3) * 0.015, 0.25, 0.35 + (i % 4) * 0.03);
        canopies.setColorAt(i, tint);
      }
      trunks.computeBoundingSphere();
      canopies.computeBoundingSphere();
      this.threeScene.add(trunks);
      this.threeScene.add(canopies);
    }

    // Center hero house for Beat 4 ("building a house right in the middle")
    this.centerHouse = buildHouseGroup(woodTex, 0.95);
    this.centerHouse.position.set(0, 0, -4.2);
    this.centerHouse.visible = false;
    this.threeScene.add(this.centerHouse);

    // Characters A and B (consistent outfits & colors across all 4 beats!)
    this.charARig = buildCharacterRig(sceneConfig.charA, sceneConfig.style, woodTex);
    this.charARig.root.position.set(-1.05, 0, 0);
    this.charARig.root.rotation.y = 0.38;
    this.threeScene.add(this.charARig.root);

    this.charBRig = buildCharacterRig(sceneConfig.charB, sceneConfig.style, woodTex);
    this.charBRig.root.position.set(1.05, 0, 0);
    this.charBRig.root.rotation.y = -0.38;
    this.threeScene.add(this.charBRig.root);

    // 3 Friendly Zombies for Beat 3 & 4
    this.zombies = [
      buildFriendlyZombieRig(2.2, -3.1),
      buildFriendlyZombieRig(3.15, -3.6),
      buildFriendlyZombieRig(1.4, -3.9),
    ];
    this.zombies.forEach((z) => {
      z.root.visible = false;
      this.threeScene.add(z.root);
    });

    if (this.renderer && !isSoftwareGl) {
      this.renderer.compile(this.threeScene, this.camera);
    }
  }

  public isWebGLReady(): boolean {
    return !this.isFallback2D && this.renderer !== null;
  }

  private applyMoodAndSpeaking(
    rig: ArticulatedCharacterRig,
    mood: CharacterMood,
    isSpeaking: boolean,
    t: number
  ) {
    // Natural periodic blink
    const blinkCycle = (t * 0.65) % 4.1;
    const blinking = blinkCycle > 3.95;
    rig.leftLid.visible = blinking;
    rig.rightLid.visible = blinking;

    // Eyebrow tilt by mood
    if (mood === 'worried') {
      rig.leftBrow.rotation.z = 0.22;
      rig.rightBrow.rotation.z = -0.22;
      rig.leftBrow.position.y = 0.1;
      rig.rightBrow.position.y = 0.1;
    } else if (mood === 'surprised') {
      rig.leftBrow.rotation.z = 0;
      rig.rightBrow.rotation.z = 0;
      rig.leftBrow.position.y = 0.135;
      rig.rightBrow.position.y = 0.135;
    } else {
      rig.leftBrow.rotation.z = -0.05;
      rig.rightBrow.rotation.z = 0.05;
      rig.leftBrow.position.y = 0.105;
      rig.rightBrow.position.y = 0.105;
    }

    // Mouth lip-sync
    if (isSpeaking) {
      const open = 0.35 + Math.abs(Math.sin(t * 16)) * 0.95;
      rig.mouthMesh.scale.set(1.25, open, 0.6);
    } else if (mood === 'surprised') {
      rig.mouthMesh.scale.set(0.9, 0.95, 0.6);
    } else if (mood === 'happy' || mood === 'warm') {
      rig.mouthMesh.scale.set(1.45, 0.42, 0.55);
    } else {
      rig.mouthMesh.scale.set(1.1, 0.26, 0.5);
    }

    // Gentle breathing & expressive arm gestures
    const breath = Math.sin(t * 2.4) * 0.015;
    rig.bodyGroup.position.y = breath;

    if (isSpeaking) {
      rig.leftArmPivot.rotation.x = -0.35 + Math.sin(t * 7.5) * 0.22;
      rig.rightArmPivot.rotation.x = -0.42 + Math.cos(t * 6.8) * 0.24;
      rig.headGroup.rotation.y = Math.sin(t * 3.1) * 0.08;
      rig.headGroup.rotation.x = Math.sin(t * 4.5) * 0.05;
    } else {
      rig.leftArmPivot.rotation.x = Math.sin(t * 1.8) * 0.05;
      rig.rightArmPivot.rotation.x = -Math.sin(t * 1.8) * 0.05;
      rig.headGroup.rotation.y = Math.sin(t * 1.1) * 0.03;
      rig.headGroup.rotation.x = 0;
    }
  }

  public renderToCanvas(
    targetCtx: CanvasRenderingContext2D,
    w: number,
    h: number,
    timeline: MasterTimeline,
    timeSec: number
  ): boolean {
    if (!this.renderer || this.isFallback2D) return false;

    const activeBeat =
      timeline.beats.find((b) => timeSec >= b.startSec && timeSec < b.endSec) ??
      timeline.beats[timeline.beats.length - 1];
    if (!activeBeat) return false;

    const beat: StoryboardBeat = activeBeat.beat;
    const localT = Math.max(0, timeSec - activeBeat.startSec);
    const propType = beat.visualCue.propType;

    // Reset character props & poses cleanly per beat
    this.charARig.basketGroup.visible = propType === 'empty_pantry';
    this.charBRig.bandageMesh.visible =
      propType === 'empty_pantry' || propType === 'friendly_zombies';

    // Character positions & facing per beat choreography
    if (propType === 'friendly_zombies') {
      this.charARig.root.position.set(-1.35, 0, 0.15);
      this.charARig.root.rotation.y = 0.65;
      this.charBRig.root.position.set(-0.2, 0, 0.35);
      this.charBRig.root.rotation.y = 0.55;
    } else {
      this.charARig.root.position.set(-1.05, 0, 0);
      this.charARig.root.rotation.y = 0.42;
      this.charBRig.root.position.set(1.05, 0, 0);
      this.charBRig.root.rotation.y = -0.42;
    }

    // Friendly zombies animation (scared & stepping backward in Beat 3, watching from afar in Beat 4)
    const showZombies = propType === 'friendly_zombies' || propType === 'building_house';
    this.zombies.forEach((z, idx) => {
      z.root.visible = showZombies;
      if (!showZombies) return;
      if (propType === 'friendly_zombies') {
        const retreat = Math.min(1.6, localT * 0.25);
        z.root.position.set(
          z.baseX + retreat * 0.7,
          Math.abs(Math.sin(localT * 6 + idx)) * 0.06,
          z.baseZ - retreat
        );
        z.root.rotation.y = -0.5 + Math.sin(localT * 10 + idx) * 0.08;
        z.leftArm.rotation.x = -1.2 + Math.sin(localT * 9 + idx) * 0.25;
        z.rightArm.rotation.x = -1.2 - Math.sin(localT * 9 + idx) * 0.25;
      } else {
        z.root.position.set(z.baseX + 2.4, 0, z.baseZ - 2.2);
        z.root.rotation.y = -0.7;
        z.leftArm.rotation.x = -0.3;
        z.rightArm.rotation.x = -0.3;
      }
    });

    // Center house rising smoothly in Beat 4
    if (propType === 'building_house') {
      this.centerHouse.visible = true;
      const rise = Math.min(1, localT / 1.8);
      const eased = 1 - Math.pow(1 - rise, 3);
      this.centerHouse.scale.setScalar(0.35 + 0.6 * eased);
      this.centerHouse.position.y = (1 - eased) * -0.4;
    } else {
      this.centerHouse.visible = false;
    }

    // Active speaking character
    const activeLine = activeBeat.lines.find(
      (l) => timeSec >= l.startSec && timeSec <= l.endSec
    );
    this.applyMoodAndSpeaking(
      this.charARig,
      beat.visualCue.charAMood,
      activeLine?.speaker === 'A',
      timeSec
    );
    this.applyMoodAndSpeaking(
      this.charBRig,
      beat.visualCue.charBMood,
      activeLine?.speaker === 'B',
      timeSec + 0.7
    );

    // Cinematic camera choreography per beat
    if (beat.beatNumber === 1) {
      this.camPosTarget.set(-0.3 + localT * 0.08, 1.72, 5.4);
      this.camLookTarget.set(0, 1.12, 0);
    } else if (beat.beatNumber === 2) {
      const focusX = activeLine?.speaker === 'A' ? -0.45 : activeLine?.speaker === 'B' ? 0.45 : 0;
      this.camPosTarget.set(focusX * 0.6, 1.62, 4.45);
      this.camLookTarget.set(focusX * 0.35, 1.15, 0);
    } else if (beat.beatNumber === 3) {
      this.camPosTarget.set(-1.35 + localT * 0.14, 1.85, 5.2 - localT * 0.06);
      this.camLookTarget.set(0.6, 1.1, -1.6);
    } else {
      this.camPosTarget.set(0, 1.9 + localT * 0.06, 5.6 + localT * 0.15);
      this.camLookTarget.set(0, 1.25, -1.2);
    }

    if (this.style === 'live_action') {
      this.camPosTarget.x += Math.sin(timeSec * 1.4) * 0.03;
      this.camPosTarget.y += Math.cos(timeSec * 1.9) * 0.02;
    }

    this.camera.position.lerp(this.camPosTarget, 0.18);
    this.camLookCurrent.lerp(this.camLookTarget, 0.18);
    this.camera.lookAt(this.camLookCurrent);

    // Warm golden-hour shift on Beat 4
    this.sunLight.color.setHex(beat.beatNumber === 4 ? 0xffd9a0 : 0xfff0d4);

    this.renderer.render(this.threeScene, this.camera);
    targetCtx.drawImage(this.webglCanvas, 0, 0, w, h);
    return true;
  }

  public dispose() {
    this.threeScene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.renderer?.dispose();
    this.renderer = null;
  }
}
