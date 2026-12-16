/**
 * Les muscles du corps humain — exploration 3D continue (Sultan PS)
 * ---------------------------------------------------------------------
 * UNE seule scene Three.js, un seul modele anatomique reel :
 * l'atlas « full-body-male-mobile.glb » (Z-Anatomy / BodyParts3D, CC BY-SA 4.0),
 * 221 maillages nominaux (218 muscles + squelette + tissu conjonctif).
 *
 * Les chapitres ne sont pas des diapositives : ce sont des ETATS de la meme
 * scene. Chaque chapitre declare un etat complet (camera, rotation du corps,
 * surbrillance, opacite, morphologie) ; la transition est un tween d'un etat
 * vers l'autre, donc reversible par construction.
 *
 * L'echelle micro (faisceau / fibre / myofibrille / sarcomere) est un SCHEMA
 * 3D place dans le biceps du modele reel : la camera y entre vraiment.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = window.matchMedia('(pointer: coarse)').matches;

/* ------------------------------------------------------------------ palette */

const COL = {
  lit: new THREE.Color(0xff6a45),
  dim: new THREE.Color(0x2b2724),
  muscleSuperficial: new THREE.Color(0xa34a3f),
  muscleDeep: new THREE.Color(0x7c3a33),
  bone: new THREE.Color(0xd9d1c0),
  connective: new THREE.Color(0x8b8070),
  actin: new THREE.Color(0xf1e7d3),
  myosin: new THREE.Color(0x9e2f2b),
  zdisc: new THREE.Color(0x8b95a3),
  titin: new THREE.Color(0x6d7a87),
  nucleus: new THREE.Color(0x4e5560),
};

/* Noms francais des muscles utilises dans les etiquettes. */
const FR = {
  pectoralis_major_clavicular: 'Grand pectoral — partie haute',
  pectoralis_major_sternocostal: 'Grand pectoral — partie sternale',
  pectoralis_major_abdominal: 'Grand pectoral — partie abdominale',
  pectoralis_minor: 'Petit pectoral',
  deltoid_anterior: 'Deltoïde — partie antérieure',
  deltoid_lateral: 'Deltoïde — partie latérale',
  deltoid_posterior: 'Deltoïde — partie postérieure',
  serratus_anterior: 'Dentelé antérieur',
  serratus_posterior_superior: 'Dentelé postérieur supérieur',
  serratus_posterior_inferior: 'Dentelé postérieur inférieur',
  // le modele nomme "upper" la partie basse du trapeze : on suit l'anatomie visible
  trapezius_upper: 'Trapèze — partie inférieure',
  trapezius_middle: 'Trapèze — partie moyenne',
  trapezius_lower: 'Trapèze — partie supérieure',
  latissimus_dorsi: 'Dorsal large',
  rhomboid_major: 'Grand rhomboïde',
  rhomboid_minor: 'Petit rhomboïde',
  levator_scapulae: 'Élevateur de la scapula',
  teres_major: 'Grand rond',
  teres_minor: 'Petit rond',
  supraspinatus: 'Sus-épineux',
  infraspinatus: 'Sous-épineux',
  subscapularis: 'Sous-scapulaire',
  biceps_brachii_long: 'Biceps brachial — longue tête',
  biceps_brachii_short: 'Biceps brachial — courte tête',
  brachialis: 'Brachial',
  coracobrachialis: 'Coracobrachial',
  triceps_long: 'Triceps — longue tête',
  triceps_lateral: 'Triceps — tête latérale',
  triceps_medial: 'Triceps — tête médiale',
  rectus_abdominis: 'Grand droit de l’abdomen',
  external_oblique: 'Oblique externe',
  internal_oblique: 'Oblique interne',
  transversus_abdominis: 'Transverse de l’abdomen',
  sternocleidomastoid: 'Sterno-cléido-mastoïdien',
  rectus_femoris: 'Droit fémoral',
  vastus_lateralis: 'Vaste latéral',
  vastus_medialis: 'Vaste médial',
  vastus_intermedius: 'Vaste intermédiaire',
  biceps_femoris_long: 'Biceps fémoral — longue tête',
  biceps_femoris_short: 'Biceps fémoral — courte tête',
  semitendinosus: 'Demi-tendineux',
  semimembranosus: 'Demi-membraneux',
  sartorius: 'Couturier',
  adductor_longus: 'Droit interne — long',
  adductor_magnus: 'Droit interne — grand',
  gluteus_maximus: 'Grand fessier',
  gluteus_medius: 'Fessier moyen',
  gluteus_minimus: 'Fessier petit',
  gastrocnemius_medial: 'Gastrocnémien — tête médiale',
  gastrocnemius_lateral: 'Gastrocnémien — tête latérale',
  soleus: 'Soléaire',
  plantaris: 'Plantaire',
  tibialis_anterior: 'Tibial antérieur',
  iliacus: 'Iliaque',
  psoas_major: 'Grand psoas',
  tensor_fasciae_latae: 'Tenseur du fascia lata',
  piriformis: 'Pyriforme',
};

/* --------------------------------------------------------------- geometries */

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3(1, 1, 1);

function hexPack(radius, spacing) {
  const pts = [];
  const rows = Math.ceil(radius / spacing) + 1;
  for (let j = -rows; j <= rows; j++) {
    const y = j * spacing * 0.866;
    const off = j % 2 === 0 ? 0 : spacing / 2;
    const cols = Math.ceil(radius / spacing) + 1;
    for (let i = -cols; i <= cols; i++) {
      const x = i * spacing + off;
      if (Math.hypot(x, y) <= radius) pts.push([x, y]);
    }
  }
  return pts;
}

function striationTexture(bands, colA, colB) {
  const cv = document.createElement('canvas');
  cv.width = 8; cv.height = 1024;
  const ctx = cv.getContext('2d');
  const h = cv.height / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 ? colB : colA;
    ctx.fillRect(0, i * h, cv.width, h);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/* ================================================================== DECK */

class Deck {
  constructor(payload) {
    this.data = payload;
    this.total = payload.chapters.length;
    this.index = 0;
    this.timeline = null;
    this.muscles = new Map();   // muscleId -> muscle
    this.byKey = new Map();     // key -> { left, right }
    this.anchorObjs = new Map();
    this.focusKey = null;

    this.rig = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 32, light: 0.4 };
    this.state = { modelY: 0, bodyOpacity: 1, micro: 0, sarco: 0, grow: 1 };

    this.buildDOM();
    this.initScene();
    this.bindNav();
    this.mount(this.indexFromHash());
  }

  /* ------------------------------------------------------------------ DOM */

  buildDOM() {
    const root = $('#chapters');
    root.innerHTML = '';
    this.chapterEls = this.data.chapters.map((ch, i) => {
      const sec = document.createElement('section');
      sec.className = 'chapter';
      sec.id = `chapter-${i}`;
      sec.setAttribute('aria-hidden', 'true');
      sec.setAttribute('aria-label', `Chapitre ${i + 1} sur ${this.total} : ${ch.heading || ''}`);

      const box = document.createElement('div');
      box.className = 'chapter__text';
      if (ch.eyebrow) box.append(el('p', 'eyebrow', ch.eyebrow));
      if (ch.heading) box.append(el('h2', 'chapter__heading', ch.heading));
      if (ch.text) box.append(el('p', '', ch.text));
      if (ch.note) {
        const tag = el('span', 'chapter__note', ch.note);
        tag.dataset.note = ch.note;
        box.append(tag);
      }
      sec.append(box);

      (ch.labels || []).forEach((l) => {
        const node = el('span', 'anno', typeof l === 'string' ? (FR[l] || l) : (l.text || ''));
        const dot = el('span', 'anno-dot');
        sec.append(node, dot);
      });

      root.append(sec);
      return sec;
    });
    $('#total').textContent = String(this.total);

    // calque SVG pour les lignes de rappel
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('id', 'leaders');
    this.svg.setAttribute('aria-hidden', 'true');
    Object.assign(this.svg.style, {
      position: 'fixed', inset: '0', zIndex: '2', pointerEvents: 'none', width: '100%', height: '100%',
    });
    document.body.append(this.svg);
  }

  /* --------------------------------------------------------------- scene */

  initScene() {
    const canvas = $('#scene');
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas, antialias: true, powerPreference: 'high-performance',
        logarithmicDepthBuffer: true,
      });
    } catch (err) {
      console.warn('[deck] WebGL indisponible.', err);
      canvas.hidden = true;
      $('#scene-fallback').hidden = false;
      return;
    }

    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
    r.setSize(window.innerWidth, window.innerHeight);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07090b);
    this.scene.fog = new THREE.FogExp2(0x07090b, 0.16);

    this.camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.0002, 60);

    this.ambient = new THREE.HemisphereLight(0x9db2cc, 0x120f0e, 0.55);
    this.key = new THREE.DirectionalLight(0xfff2e0, 2.5);
    this.fill = new THREE.DirectionalLight(0x7d9ecb, 0.8);
    this.rim = new THREE.DirectionalLight(0xff8a6a, 0.6);
    this.scene.add(this.ambient, this.key, this.key.target, this.fill, this.rim);

    try {
      const pmrem = new THREE.PMREMGenerator(r);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.05).texture;
      pmrem.dispose();
    } catch (err) {
      console.warn('[deck] environnement indisponible', err);
    }

    // sol : une piscine de lumiere qui se fond dans le noir
    const fc = document.createElement('canvas');
    fc.width = fc.height = 256;
    const fx = fc.getContext('2d');
    const fg = fx.createRadialGradient(128, 128, 8, 128, 128, 126);
    fg.addColorStop(0, 'rgba(38,44,52,0.95)');
    fg.addColorStop(0.45, 'rgba(20,24,29,0.6)');
    fg.addColorStop(1, 'rgba(10,12,15,0)');
    fx.fillStyle = fg; fx.fillRect(0, 0, 256, 256);
    const floorTex = new THREE.CanvasTexture(fc);
    floorTex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(3.4, 64),
      new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.002, 0);
    this.scene.add(floor);

    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const cx = cv.getContext('2d');
    const gr = cx.createRadialGradient(128, 128, 10, 128, 128, 126);
    gr.addColorStop(0, 'rgba(0,0,0,0.72)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 256, 256);
    const shadowTex = new THREE.CanvasTexture(cv);
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.6),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.9 }),
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.004;
    this.scene.add(contact);

    this.bodyGroup = new THREE.Group();
    this.scene.add(this.bodyGroup);

    this.gltf = new GLTFLoader();
    this.last = performance.now();
    r.setAnimationLoop(() => this.frame());
    window.addEventListener('resize', () => this.resize());

    this.loadModel();
  }

  resize() {
    if (!this.renderer) return;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
  }

  /* --------------------------------------------------------- chargement */

  async loadModel() {
    const loader = el('div', 'loader');
    loader.innerHTML = '<p>Chargement de l’atlas anatomique…</p>';
    Object.assign(loader.style, {
      position: 'fixed', inset: '0', zIndex: '6', display: 'grid', placeItems: 'center',
      background: '#07090b', color: '#98a0a9',
      font: "500 0.72rem/1 var(--font-mono)", letterSpacing: '0.16em', textTransform: 'uppercase',
      transition: 'opacity .6s ease',
    });
    document.body.append(loader);

    try {
      const gltf = await this.gltf.loadAsync(this.data.model);
      this.model = gltf.scene;
      this.bodyGroup.add(this.model);
      this.indexModel();
      this.buildMicro();
      loader.style.opacity = '0';
      setTimeout(() => loader.remove(), 700);
      this.mount(this.index);
    } catch (err) {
      console.error('[deck] modele indisponible', err);
      loader.innerHTML = '<p>Modèle anatomique indisponible.</p>';
      const note = el('p', 'asset-error', 'Le modèle 3D n’a pas pu être chargé.');
      this.chapterEls[this.index].querySelector('.chapter__text').append(note);
    }
  }

  /** Un materiau par muscle : la mise en evidence est individuelle. */
  indexModel() {
    const boneMat = new THREE.MeshStandardMaterial({ color: COL.bone, roughness: 0.6 });
    const connMat = new THREE.MeshStandardMaterial({ color: COL.connective, roughness: 0.72 });
    const faceMat = new THREE.MeshStandardMaterial({ color: 0x8e4038, roughness: 0.68 });

    this.model.updateMatrixWorld(true);
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      const ex = o.userData || {};
      const src = o.material;
      const name = (o.name || '').toLowerCase();

      if (ex.muscleId) {
        const mat = src.clone();
        // palette anatomique : superficiel en rouge clair, profond en lie-de-vin
        const base = ex.layer === 'deep' ? COL.muscleDeep.clone() : COL.muscleSuperficial.clone();
        mat.color.copy(base);
        mat.emissive = new THREE.Color(0x000000);
        mat.emissiveIntensity = 1;
        mat.roughness = 0.64;
        mat.metalness = 0.0;
        o.material = mat;
        o.geometry.computeBoundingBox();
        const c = o.geometry.boundingBox.getCenter(new THREE.Vector3());
        const centre = o.localToWorld(c.clone());
        this.muscles.set(ex.muscleId, {
          id: ex.muscleId,
          key: ex.key,
          group: ex.group,
          side: ex.side,
          layer: ex.layer,
          label: ex.label,
          mesh: o,
          mat,
          base,
          centre,
        });
        if (!this.byKey.has(ex.key)) this.byKey.set(ex.key, {});
        this.byKey.get(ex.key)[ex.side] = this.muscles.get(ex.muscleId);
      } else if (name.includes('connective')) {
        o.material = connMat;
      } else if (name.includes('head_hands_feet')) {
        o.material = faceMat;          // muscles de la face, de la main et du pied
      } else {
        o.material = boneMat;           // squelette
      }
    });

    this.boneMat = boneMat;
    this.connMat = connMat;
    this.faceMat = faceMat;

    // point d'ancrage : centre du biceps (muscle le plus explore)
    const bset = this.byKey.get('biceps_brachii_long');
    const b = bset && (bset.left || bset.right);
    if (b) {
      const marker = new THREE.Object3D();
      marker.position.copy(b.centre);          // b.centre est en espace local du modele
      this.model.add(marker);
      this.bicepsMarker = marker;
      this.anchorObjs.set('biceps', marker);
    }
  }

  /* ------------------------------------------------- monde micro (schema) */

  buildMicro() {
    const micro = new THREE.Group();
    micro.visible = false;
    if (this.bicepsMarker) {
      micro.position.copy(this.bicepsMarker.position);
      // legere sortie vers l'avant pour degager le schema de l'humerus
      micro.position.z += 0.012;
    }
    this.model.add(micro);
    this.micro = micro;

    const matShell = new THREE.MeshStandardMaterial({
      color: 0xd9cdb8, roughness: 0.42, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false,
    });
    const matFibre = new THREE.MeshStandardMaterial({
      color: 0xb4574c, roughness: 0.68, transparent: true, opacity: 0.34, depthWrite: false,
    });
    const matFibreCore = new THREE.MeshStandardMaterial({
      color: 0xc2665a, roughness: 0.6, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
    });
    const matMyofib = new THREE.MeshStandardMaterial({
      map: striationTexture(90, '#d4897a', '#8d3a33'), color: 0xc06a5c, roughness: 0.66,
      transparent: true, depthWrite: false,
    });
    const matActin = new THREE.MeshStandardMaterial({ color: COL.actin, roughness: 0.48, transparent: true });
    const matMyosin = new THREE.MeshStandardMaterial({ color: COL.myosin, roughness: 0.52, transparent: true });
    const matZ = new THREE.MeshStandardMaterial({ color: COL.zdisc, roughness: 0.4, metalness: 0.2, emissive: 0x39434e, emissiveIntensity: 0.5, transparent: true });
    const matHead = new THREE.MeshStandardMaterial({ color: 0xd4513f, roughness: 0.45, transparent: true });
    const matTitin = new THREE.MeshStandardMaterial({ color: COL.titin, roughness: 0.7, transparent: true });

    /* --- le faisceau : gaine + fibres, axe selon Z (vers la camera) --- */
    const fascicle = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 44, 1, true), matShell);
    shell.rotation.x = Math.PI / 2;
    fascicle.add(shell);

    const fibreGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.15, 14, 1);
    fibreGeo.rotateX(Math.PI / 2);
    const pts = hexPack(0.033, 0.0195);
    const fibres = new THREE.InstancedMesh(fibreGeo, matFibre, pts.length);
    pts.forEach(([x, y], i) => {
      tmpM.compose(tmpV.set(x, y, 0), tmpQ.identity(), tmpS.set(1, 1, 1));
      fibres.setMatrixAt(i, tmpM);
    });
    fibres.instanceMatrix.needsUpdate = true;
    fascicle.add(fibres);

    /* --- la fibre centrale : coque + myofibrilles --- */
    const core = new THREE.Group();
    const coreShell = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.145, 30, 1, true), matFibreCore);
    coreShell.rotation.x = Math.PI / 2;
    core.add(coreShell);

    // point de visee : legerement sous la fibre, pour la laisser respirer au-dessus du titre
    const fibreView = new THREE.Object3D();
    fibreView.position.set(0, -0.012, 0);
    core.add(fibreView);
    this.anchorObjs.set('fibreView', fibreView);

    const myoGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 0.14, 10, 1);
    myoGeo.rotateX(Math.PI / 2);
    const mpts = hexPack(0.0062, 0.0037);
    const myos = new THREE.InstancedMesh(myoGeo, matMyofib, mpts.length);
    mpts.forEach(([x, y], i) => {
      tmpM.compose(tmpV.set(x, y, 0), tmpQ.identity(), tmpS.set(1, 1, 1));
      myos.setMatrixAt(i, tmpM);
    });
    myos.instanceMatrix.needsUpdate = true;
    core.add(myos);
    fascicle.add(core);
    micro.add(fascicle);
    this.anchorObjs.set('fascicle', fascicle);
    this.anchorObjs.set('fibre', core);

    // points d'ancrage des etiquettes de la coupe
    const wallMark = new THREE.Object3D();
    wallMark.position.set(0.0106, 0.0022, 0.05);
    core.add(wallMark);
    this.anchorObjs.set('fibreWall', wallMark);

    const sheathMark = new THREE.Object3D();
    sheathMark.position.set(0, 0.048, 0.02);
    fascicle.add(sheathMark);
    this.anchorObjs.set('fascicleWall', sheathMark);

    const fpt = mpts.find(([x, y]) => Math.hypot(x, y) < 0.006) || [0, 0];
    const myoMark = new THREE.Object3D();
    myoMark.position.set(fpt[0], fpt[1], 0.026);
    core.add(myoMark);
    this.anchorObjs.set('myofibril', myoMark);

    /* --- le sarcomere, dans la myofibrille la plus frontale --- */
    const sarco = new THREE.Group();
    const DISC = 0.00225, THICK_HALF = 0.0018, THIN = 0.00095, RING = 0.00052;

    const mkSide = (sign) => {
      const side = new THREE.Group();
      side.position.z = sign * DISC;
      side.userData.sign = sign;
      // disque Z : un anneau fin, pas une plaque pleine
      const z = new THREE.Mesh(new THREE.TorusGeometry(0.00056, 0.000045, 8, 44), matZ);
      side.add(z);
      const thinGeo = new THREE.CylinderGeometry(0.000038, 0.000038, THIN, 12, 1);
      thinGeo.rotateX(Math.PI / 2);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const t = new THREE.Mesh(thinGeo, matActin);
        t.position.set(Math.sin(a) * RING, Math.cos(a) * RING, -sign * THIN / 2);
        side.add(t);
      }
      const titGeo = new THREE.CylinderGeometry(0.000009, 0.000009, 1, 6);
      titGeo.rotateX(Math.PI / 2);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.6;
        const t = new THREE.Mesh(titGeo, matTitin);
        t.userData.titin = true;
        t.userData.sign = sign;
        t.position.set(Math.sin(a) * RING * 1.3, Math.cos(a) * RING * 1.3, 0);
        side.add(t);
      }
      sarco.add(side);
      return side;
    };
    const sideL = mkSide(-1);
    const sideR = mkSide(1);

    const thickGeo = new THREE.CylinderGeometry(0.00009, 0.00009, THICK_HALF * 2, 18, 1);
    thickGeo.rotateX(Math.PI / 2);
    const thick = new THREE.Mesh(thickGeo, matMyosin);
    sarco.add(thick);

    // ligne M : le plan median du filament epais
    const mLine = new THREE.Mesh(new THREE.TorusGeometry(0.0001, 0.000025, 6, 24), matZ);
    sarco.add(mLine);

    const headGeo = new THREE.SphereGeometry(0.000032, 10, 8);
    const heads = new THREE.InstancedMesh(headGeo, matHead, 34);
    sarco.add(heads);

    // le sarcomere loge dans la myofibrille frontale
    const host = new THREE.Object3D();
    const front = mpts.find(([x, y]) => Math.hypot(x, y) < 0.006);
    host.position.set(front ? front[0] : 0, front ? front[1] : 0, 0.058);
    core.add(host);
    host.add(sarco);
    this.sarco = { group: sarco, sideL, sideR, thick, heads, matTitin, DISC, THICK_HALF };
    this.anchorObjs.set('sarcomere', sarco);
    this.anchorObjs.set('actin', sideL.children[1]);   // 1er filament fin
    this.anchorObjs.set('zdisc', sideL.children[0]);    // disque Z
    this.anchorObjs.set('myosin', thick);

    /* --- la section d'une fibre (hypertrophie / atrophie) --- */
    const section = new THREE.Group();
    section.position.set(0, 0, 0.076);

    // cercle de reference : le diametre au repos, il ne bouge jamais
    const matRef = new THREE.MeshBasicMaterial({ color: 0xd2493a, transparent: true, opacity: 0.55 });
    const refRing = new THREE.Mesh(new THREE.TorusGeometry(0.0105, 0.000085, 6, 80), matRef);
    refRing.position.z = 0.0018;
    section.add(refRing);

    const rimMark = new THREE.Object3D();
    rimMark.position.set(0.0105, 0, 0.002);
    section.add(rimMark);
    this.anchorObjs.set('sectionRim', rimMark);

    const body = new THREE.Group();
    section.add(body);

    const matFibreSec = new THREE.MeshStandardMaterial({ color: 0x642722, roughness: 0.95, side: THREE.DoubleSide, transparent: true });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.0105, 64), matFibreSec);
    body.add(disc);

    // myofibrilles : petites et nombreuses, comme sur une coupe histologique
    const dotGeo = new THREE.CylinderGeometry(0.00026, 0.00026, 0.0004, 10);
    dotGeo.rotateX(Math.PI / 2);
    const secPts = hexPack(0.0097, 0.00102);
    const matDot = new THREE.MeshStandardMaterial({ color: 0xdcb6a2, roughness: 0.66, transparent: true });
    const dots = new THREE.InstancedMesh(dotGeo, matDot, secPts.length);
    secPts.forEach(([x, y], i) => {
      tmpM.compose(tmpV.set(x, y, 0.0003), tmpQ.identity(), tmpS.set(1, 1, 1));
      dots.setMatrixAt(i, tmpM);
    });
    dots.instanceMatrix.needsUpdate = true;
    body.add(dots);

    // noyaux, refoules a la peripherie de la fibre
    const nucGeo = new THREE.SphereGeometry(0.0004, 8, 6);
    const matNuc = new THREE.MeshStandardMaterial({ color: 0x4d5864, roughness: 0.6, transparent: true });
    const nucs = new THREE.InstancedMesh(nucGeo, matNuc, 9);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      tmpM.compose(tmpV.set(Math.sin(a) * 0.0099, Math.cos(a) * 0.0099, 0.0004), tmpQ.identity(), tmpS.set(1, 1, 0.35));
      nucs.setMatrixAt(i, tmpM);
    }
    nucs.instanceMatrix.needsUpdate = true;
    body.add(nucs);

    micro.add(section);
    this.section = { group: section, body, disc, refRing, dots, nucs };
    this.anchorObjs.set('section', section);

    // opacite de reference : le monde micro apparait en fondu
    micro.traverse((o) => {
      if (o.isMesh && o.material) o.userData.baseOpacity = o.material.opacity;
    });

    // lumiere propre au monde micro : a cette echelle la scene est trop loin
    this.microLight = new THREE.PointLight(0xfff2e2, 0, 1.4, 2.0);
    this.microLight.position.set(0.06, 0.10, 0.16);
    micro.add(this.microLight);

    // lumiere d'appoint, cote gauche : evite les filaments totalement noirs
    this.microFill = new THREE.PointLight(0xffe6d2, 0, 1.4, 2.0);
    this.microFill.position.set(-0.12, 0.05, 0.10);
    micro.add(this.microFill);

    this.mShell = matShell; this.shellBase = matShell.opacity;
    this.mFibre = matFibre; this.fibreBase = matFibre.opacity;
    this.mCore = matFibreCore; this.coreBase = matFibreCore.opacity;
    this.mMyo = matMyofib; this.myoBase = matMyofib.opacity;
    this.sarcoMats = [matActin, matMyosin, matZ, matHead, matTitin];
    this.secMats = [matFibreSec, matDot, matNuc];
    this.matRef = matRef;
  }

  /* --------------------------------------------------- etat de la scene */

  chapterState(ch) {
    return {
      modelY: ch.modelY ?? 0,
      bodyOpacity: ch.bodyOpacity ?? 1,
      micro: ch.micro ?? 0,
      level: ch.level ?? 0,
      sarcoVis: ch.sarcoVis ?? 0,
      sectionVis: ch.sectionVis ?? 0,
      sarco: ch.sarco ?? 0,
      grow: ch.grow ?? 1,
    };
  }

  applyState() {
    const s = this.state;

    if (this.model) this.model.rotation.y = s.modelY;
    if (this.micro) {
      this.micro.visible = s.micro > 0.01;
      this.micro.traverse((o) => {
        if (o.isMesh && o.material && o.material.transparent) {
          o.material.opacity = o.userData.baseOpacity !== undefined
            ? o.userData.baseOpacity * s.micro
            : o.material.opacity;
        }
      });
      if (this.microLight) this.microLight.intensity = s.micro * 0.18;
      if (this.microFill) this.microFill.intensity = s.micro * 0.09;

      // niveau de nidification : chaque contenant s'efface quand on descend
      // 0 = faisceau (gaine + fibres) | 1 = fibre (coque + myofibrilles)
      // 2 = sarcomere : plus aucun contenant, la camera est a l'interieur
      const lv = s.level;
      const fade = (mat, base, keep) => { mat.opacity = base * s.micro * keep; };
      if (this.mShell) fade(this.mShell, this.shellBase, lv < 0.5 ? 1 : 0);
      if (this.mFibre) fade(this.mFibre, this.fibreBase, lv < 0.5 ? 1 : 0);
      if (this.mCore) fade(this.mCore, this.coreBase, lv < 1.5 ? 1 : 0);
      if (this.mMyo) fade(this.mMyo, this.myoBase, lv < 1.5 ? 1 : 0);

      // vues exclusives : le sarcomere OU la section, jamais les deux
      const sv = s.sarcoVis, cv = s.sectionVis;
      this.sarcoMats.forEach((m) => { m.opacity = sv; m.visible = sv > 0.02; });
      this.secMats.forEach((m) => { m.opacity = cv; m.visible = cv > 0.02; });
      if (this.matRef) { this.matRef.opacity = cv * 0.5; this.matRef.visible = cv > 0.02; }
      if (this.section) {
        this.section.dots.visible = cv > 0.02;
        this.section.disc.visible = cv > 0.02;
        this.section.nucs.visible = cv > 0.02;
        this.section.refRing.visible = cv > 0.02;
      }
    }

    // opacite du corps reel
    const op = s.bodyOpacity;
    this.muscles.forEach((m) => {
      const mat = m.mat;
      if (mat.opacity !== op) {
        mat.opacity = op;
        const t = op < 0.995;
        if (mat.transparent !== t) { mat.transparent = t; mat.needsUpdate = true; }
        mat.depthWrite = op > 0.92;
      }
    });
    if (this.boneMat) {
      this.boneMat.opacity = op * 0.9;
      this.boneMat.transparent = op < 0.995;
      this.boneMat.depthWrite = op > 0.92;
      this.boneMat.visible = op > 0.45;      // le squelette s'efface a l'entree dans le muscle
    }
    if (this.connMat) {
      this.connMat.opacity = op * 0.8;
      this.connMat.transparent = op < 0.995;
      this.connMat.depthWrite = op > 0.92;
      this.connMat.visible = op > 0.45;
    }
    if (this.faceMat) {
      this.faceMat.opacity = op;
      this.faceMat.transparent = op < 0.995;
      this.faceMat.depthWrite = op > 0.92;
      this.faceMat.visible = op > 0.45;
    }

    // le sarcomere : les filaments glissent, ils ne raccourcissent pas
    if (this.sarco) {
      const slide = 0.00085 * s.sarco;
      this.sarco.sideL.position.z = -(this.sarco.DISC - slide);
      this.sarco.sideR.position.z = this.sarco.DISC - slide;
      const gap = Math.max(0.00002, (this.sarco.DISC - slide) - this.sarco.THICK_HALF);
      [this.sarco.sideL, this.sarco.sideR].forEach((side) => {
        const sgn = side.userData.sign || 1;
        side.children.forEach((c) => {
          if (c.userData.titin) {
            c.scale.z = gap;
            c.position.z = (-sgn * gap) / 2;
          }
        });
      });
      const heads = this.sarco.heads;
      for (let i = 0; i < heads.count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const row = Math.floor(i / 2);
        const z = -0.0016 + (row % 7) * 0.00052;
        const a = (row * 2.1) % (Math.PI * 2);
        tmpV.set(Math.sin(a) * 0.00016, Math.cos(a) * 0.00016, z);
        tmpQ.setFromAxisAngle(tmpS.set(1, 0, 0), side * (0.5 + s.sarco * 0.7));
        tmpM.compose(tmpV, tmpQ, new THREE.Vector3(1, 1, 1));
        heads.setMatrixAt(i, tmpM);
      }
      heads.instanceMatrix.needsUpdate = true;
    }

    // la section : la fibre grossit (ou fond), le cercle de reference ne bouge pas
    if (this.section) {
      this.section.body.scale.setScalar(s.grow);
    }
  }

  /* --------------------------------------------- surbrillance des muscles */

  highlightSpec() {
    const ch = this.data.chapters[this.index];
    return (ch && ch.highlight) || {};
  }

  paintMuscle(m, mode) {
    m.mode = mode;
    const base = m.base;
    if (mode === 'lit') {
      m.targetColor = base.clone().lerp(COL.lit, 0.45);
      m.targetEmissive = COL.lit.clone();
      m.targetEmissiveI = 0.20;
    } else if (mode === 'dim') {
      m.targetColor = base.clone().lerp(COL.dim, 0.82);
      m.targetEmissive = new THREE.Color(0x000000);
      m.targetEmissiveI = 0;
    } else if (mode === 'soft') {
      m.targetColor = base.clone().lerp(COL.dim, 0.34);
      m.targetEmissive = new THREE.Color(0x000000);
      m.targetEmissiveI = 0;
    } else {
      m.targetColor = base.clone();
      m.targetEmissive = new THREE.Color(0x000000);
      m.targetEmissiveI = 0;
    }
  }

  /** Les couleurs s'interpolent : la surbrillance accompagne le mouvement. */
  blendHighlight(dt) {
    const k = Math.min(1, dt * 7);
    this.muscles.forEach((m) => {
      if (!m.targetColor) return;
      m.mat.color.lerp(m.targetColor, k);
      m.mat.emissive.lerp(m.targetEmissive, k);
      m.mat.emissiveIntensity += (m.targetEmissiveI - m.mat.emissiveIntensity) * k;
    });
  }

  applyHighlight() {
    const h = this.highlightSpec();
    if (h.focus) return;               // pilote par le focus de camera
    const groups = new Set(h.groups || []);
    const keys = new Set(h.keys || []);
    const any = groups.size > 0 || keys.size > 0;
    this.muscles.forEach((m) => {
      const on = groups.has(m.group) || keys.has(m.key) || keys.has(m.id);
      this.paintMuscle(m, any ? (on ? 'lit' : 'dim') : 'rest');
    });
  }

  /** Chapitre « muscle par muscle » : on allume le muscle le plus proche du regard. */
  updateFocus() {
    const h = this.highlightSpec();
    if (!h.focus || !this.model) return;
    let best = null, bestD = Infinity;
    const t = this.rig.target;
    this.muscles.forEach((m) => {
      const c = this.model.localToWorld(m.centre.clone());
      const d = c.distanceToSquared(t);
      if (d < bestD) { bestD = d; best = m; }
    });
    if (best && best.key !== this.focusKey) {
      this.focusKey = best.key;
      this.muscles.forEach((m) => this.paintMuscle(m, m === best ? 'lit' : 'soft'));
    }
  }

  /* --------------------------------------------------------- camera */

  anchorPoint(name, modelY) {
    const o = this.anchorObjs.get(name);
    if (!o || !this.model) return null;
    const prev = this.model.rotation.y;
    this.model.rotation.y = modelY ?? this.state.modelY;
    this.model.updateMatrixWorld(true);
    const p = o.getWorldPosition(new THREE.Vector3());
    this.model.rotation.y = prev;
    this.model.updateMatrixWorld(true);
    return p;
  }

  cameraFor(ch) {
    const cam = ch.camera || {};
    const fov = cam.fov ?? 34;
    let pos, target;
    if (cam.anchor) {
      const p = this.anchorPoint(cam.anchor, ch.modelY);
      if (p) {
        const dir = new THREE.Vector3(...(cam.dir || [0, 0, 1])).normalize();
        pos = p.clone().add(dir.multiplyScalar(cam.dist || 0.4));
        target = p.clone();
      }
    }
    if (!pos) {
      pos = new THREE.Vector3(...(cam.pos || [0, 1, 3]));
      target = new THREE.Vector3(...(cam.target || [0, 0.9, 0]));
    }

    // decalage de cadre : le sujet se decale a droite, le texte garde la gauche
    const frame = cam.frame ?? 0;
    if (frame) {
      const dist = pos.distanceTo(target);
      const halfW = dist * Math.tan((fov * Math.PI) / 360) * this.camera.aspect;
      const dir = target.clone().sub(pos).normalize();
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
      const off = frame * halfW;
      pos.addScaledVector(right, -off);
      target.addScaledVector(right, -off);
    }
    return { pos, target, fov };
  }

  applyRig() {
    const { pos, target, fov, light } = this.rig;
    this.camera.position.copy(pos);
    this.camera.lookAt(target);
    if (Math.abs(this.camera.fov - fov) > 0.005) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.key.position.set(Math.cos(light) * 2.2, 2.6, Math.sin(light) * 2.2 + 1.2);
    this.key.target.position.copy(target);
    this.fill.position.set(-2.4, 1.4, 1.6);
    this.rim.position.set(0.4, 0.9, -2.6);
  }

  /* ------------------------------------------------------------ boucle */

  frame() {
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;

    if (this.renderer && this.scene) {
      this.applyRig();
      this.applyState();
      this.blendHighlight(dt);
      this.updateFocus();
      this.renderer.render(this.scene, this.camera);
      this.positionLabels();
    }
  }

  /* ------------------------------------------------------- etiquettes */

  /**
   * Chaque libelle est pose a l'EXTERIEUR de la silhouette : un point reste
   * sur le muscle, une ligne de rappel relie le point au cartel.
   */
  positionLabels() {
    const ch = this.data.chapters[this.index];
    if (!ch || !ch.labels) return;
    const nodes = this.chapterEls[this.index].querySelectorAll('.anno');
    const dots = this.chapterEls[this.index].querySelectorAll('.anno-dot');
    const W = window.innerWidth, H = window.innerHeight;

    // centre ecran du corps : sert a choisir le cote du cartel
    let cx = W / 2;
    if (this.model) {
      const o = this.model.localToWorld(new THREE.Vector3(0, 0.85, 0)).project(this.camera);
      cx = (o.x * 0.5 + 0.5) * W;
    }
    const placed = [];

    ch.labels.forEach((l, i) => {
      const node = nodes[i];
      const dot = dots[i];
      if (!node || !dot) return;
      const key = typeof l === 'string' ? l : l.at;
      let p = null;
      if (key && this.byKey.has(key)) {
        const pair = this.byKey.get(key);
        const m = pair.left || pair.right;
        p = this.model.localToWorld(m.centre.clone());
      } else {
        const o = this.anchorObjs.get(key);
        if (o) p = o.getWorldPosition(new THREE.Vector3());
      }
      if (!p) { node.classList.remove('is-on'); dot.classList.remove('is-on'); return; }

      p.project(this.camera);
      const ax = (p.x * 0.5 + 0.5) * W;
      const ay = (-p.y * 0.5 + 0.5) * H;
      const vis = p.z < 1 && ax > -40 && ax < W + 40 && ay > -40 && ay < H + 40;
      node.classList.toggle('is-on', vis);
      dot.classList.toggle('is-on', vis);
      if (!vis) return;

      // cote du cartel : vers l'exterieur du corps, hors de la colonne de texte
      let side = ax >= cx ? 1 : -1;
      const w = node.offsetWidth || 130;
      const gap = ch.micro ? 72 : 46;
      let lx = ax + side * (gap + w / 2);
      if (lx < W * 0.26) { side = 1; lx = ax + side * (gap + w / 2); }
      if (lx > W - 14) { side = -1; lx = ax - side * (gap + w / 2); }

      placed.push({ node, dot, ax, ay, ly: ay, lx, w, side, vis, i });
    });

    // de-collision verticale des cartels
    placed.sort((a, b) => a.ly - b.ly);
    for (let i = 1; i < placed.length; i++) {
      const prev = placed[i - 1];
      const cur = placed[i];
      if (Math.abs(cur.ly - prev.ly) < 30 && Math.abs(cur.lx - prev.lx) < (cur.w + prev.w) / 2 + 14) {
        cur.ly = prev.ly + (ch.micro ? 36 : 30);
      }
    }

    placed.forEach((L) => {
      L.dot.style.left = `${L.ax}px`;
      L.dot.style.top = `${L.ay}px`;
      L.node.style.left = `${L.lx}px`;
      L.node.style.top = `${L.ly}px`;
      L.node.dataset.side = L.side > 0 ? 'right' : 'left';

      let line = this.svg.querySelector(`line[data-i="${L.i}"]`);
      if (!line) {
        line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.dataset.i = String(L.i);
        this.svg.append(line);
      }
      const x1 = L.ax + L.side * 6;
      const x2 = L.lx - L.side * (L.w / 2 + 4);
      const y2 = L.ly;
      line.setAttribute('x1', x1); line.setAttribute('y1', L.ay);
      line.setAttribute('x2', x2); line.setAttribute('y2', y2);
      line.setAttribute('class', L.vis ? 'leader is-on' : 'leader');
    });

    // nettoie les lignes des chapitres precedents
    this.svg.querySelectorAll('line').forEach((l) => {
      if (Number(l.dataset.i) >= ch.labels.length) l.setAttribute('class', 'leader');
    });
  }

  /* ---------------------------------------------------------- chapters */

  mount(index) {
    this.index = index;
    document.documentElement.classList.add('deck-ready');
    const ch = this.data.chapters[index];

    this.chapterEls.forEach((node, i) => {
      const active = i === index;
      node.classList.toggle('is-active', active);
      node.setAttribute('aria-hidden', String(!active));
      gsap.set(node.querySelector('.chapter__text'), { opacity: active ? 1 : 0, y: 0 });
      node.querySelectorAll('.anno, .anno-dot').forEach((n) => n.classList.remove('is-on'));
    });

    const p = this.cameraFor(ch);
    this.rig.pos.copy(p.pos);
    this.rig.target.copy(p.target);
    this.rig.fov = p.fov;
    Object.assign(this.state, this.chapterState(ch));
    this.focusKey = null;
    this.applyState();
    this.applyHighlight();
    this.syncChrome();
    this.updateHash(index);
    this.startLoop(ch);
  }

  goTo(index) {
    const next = Math.max(0, Math.min(this.total - 1, index));
    const from = this.index;
    if (next === from) return;
    this.index = next;

    if (this.timeline) { this.timeline.kill(); this.timeline = null; }
    this.stopLoop();

    const ch = this.data.chapters[next];
    const outEl = this.chapterEls[from].querySelector('.chapter__text');
    const inEl = this.chapterEls[next].querySelector('.chapter__text');

    this.chapterEls[from].classList.remove('is-active');
    this.chapterEls[from].setAttribute('aria-hidden', 'true');
    this.chapterEls[next].classList.add('is-active');
    this.chapterEls[next].setAttribute('aria-hidden', 'false');
    this.chapterEls[from].querySelectorAll('.anno, .anno-dot').forEach((n) => n.classList.remove('is-on'));

    this.syncChrome();
    this.updateHash(next);
    // la surbrillance change pendant le mouvement, pas apres
    this.focusKey = null;
    this.applyHighlight();

    const dur = reduced ? 0.001 : (ch.dur ?? 1.25);
    const p = this.cameraFor(ch);
    const st = this.chapterState(ch);

    if (reduced) {
      gsap.set(outEl, { opacity: 0, y: 0 });
      gsap.set(inEl, { opacity: 1, y: 0 });
      this.rig.pos.copy(p.pos);
      this.rig.target.copy(p.target);
      this.rig.fov = p.fov;
      Object.assign(this.state, st);
      this.applyState();
      this.applyHighlight();
      this.startLoop(ch);
      return;
    }

    const tl = gsap.timeline();
    this.timeline = tl;

    // le texte part dans le sens du mouvement
    tl.to(outEl, { opacity: 0, y: -18, duration: 0.22, ease: 'power1.in' }, 0);
    tl.to(this.rig.pos, { x: p.pos.x, y: p.pos.y, z: p.pos.z, duration: dur, ease: 'expo.inOut' }, 0);
    tl.to(this.rig.target, { x: p.target.x, y: p.target.y, z: p.target.z, duration: dur, ease: 'expo.inOut' }, 0);
    tl.to(this.rig, { fov: p.fov, duration: dur, ease: 'expo.inOut' }, 0);
    tl.to(this.state, {
      modelY: st.modelY, bodyOpacity: st.bodyOpacity, micro: st.micro,
      level: st.level, sarcoVis: st.sarcoVis, sectionVis: st.sectionVis,
      sarco: st.sarco, grow: st.grow,
      duration: dur * 0.92, ease: 'power2.inOut',
    }, 0);

    tl.fromTo(inEl,
      { opacity: 0, y: 20 },
      { opacity: 1, y: 0, duration: Math.max(0.3, dur * 0.45), ease: 'power2.out' },
      dur * 0.6);

    tl.eventCallback('onComplete', () => {
      this.focusKey = null;
      this.applyHighlight();
      this.startLoop(ch);
    });
  }

  /* ------------------------------- demonstrations animees (boucles) */

  startLoop(ch) {
    this.stopLoop();
    if (reduced || !ch) return;
    if (ch.id === 'contraction') {
      this.loop = gsap.timeline({ repeat: -1 })
        .to(this.state, { sarco: 1, duration: 1.1, ease: 'power2.inOut' })
        .to(this.state, { sarco: 1, duration: 0.9 })
        .to(this.state, { sarco: 0, duration: 1.1, ease: 'power2.inOut' })
        .to(this.state, { sarco: 0, duration: 0.9 });
    } else if (ch.id === 'volume') {
      this.loop = gsap.timeline({ repeat: -1 })
        .to(this.state, { grow: 1.45, duration: 1.8, ease: 'power2.inOut' })
        .to(this.state, { grow: 1.45, duration: 1.1 })
        .to(this.state, { grow: 0.62, duration: 1.8, ease: 'power2.inOut' })
        .to(this.state, { grow: 0.62, duration: 1.1 });
    }
  }

  stopLoop() {
    if (this.loop) { this.loop.kill(); this.loop = null; }
  }

  /* ---------------------------------------------------------- chrome */

  syncChrome() {
    $('#current').textContent = String(this.index + 1);
    const pct = ((this.index + 1) / this.total) * 100;
    $('#progress-fill').style.width = `${pct}%`;
    const bar = document.querySelector('.dock-progress');
    bar.setAttribute('aria-valuenow', String(this.index + 1));
    bar.setAttribute('aria-valuemax', String(this.total));
    $('#prev').disabled = this.index === 0;
    $('#next').disabled = this.index === this.total - 1;
    $('#live').textContent = `Chapitre ${this.index + 1} sur ${this.total} : ${this.data.chapters[this.index].heading || ''}`;
  }

  updateHash(index) {
    try { history.replaceState(null, '', `#${index + 1}`); } catch { /* file:// */ }
  }

  indexFromHash() {
    const n = parseInt((location.hash || '').replace('#', ''), 10);
    return Number.isFinite(n) ? Math.max(0, Math.min(this.total - 1, n - 1)) : 0;
  }

  /* ------------------------------------------------------ navigation */

  bindNav() {
    $('#next').addEventListener('click', (e) => { e.stopPropagation(); this.goTo(this.index + 1); });
    $('#prev').addEventListener('click', (e) => { e.stopPropagation(); this.goTo(this.index - 1); });

    document.addEventListener('click', (e) => {
      if (e.target.closest('button, a, input, textarea, select, [data-interactive]')) return;
      this.goTo(this.index + 1);
    });

    window.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;
      switch (e.key) {
        case 'ArrowRight': case 'PageDown': case ' ': case 'Spacebar':
          e.preventDefault(); this.goTo(this.index + 1); break;
        case 'ArrowLeft': case 'PageUp':
          e.preventDefault(); this.goTo(this.index - 1); break;
        case 'Home': e.preventDefault(); this.goTo(0); break;
        case 'End': e.preventDefault(); this.goTo(this.total - 1); break;
        case 'f': case 'F': this.toggleFullscreen(); break;
        case '?': this.toggleHelp(); break;
        case 'Escape': this.closeHelp(); break;
        default: break;
      }
    });

    $('#fs').addEventListener('click', (e) => { e.stopPropagation(); this.toggleFullscreen(); });
    const syncFs = () => {
      const on = !!(document.fullscreenElement || document.webkitFullscreenElement);
      const btn = $('#fs');
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? 'Quitter le plein écran' : 'Passer en plein écran');
      setTimeout(() => this.resize(), 60);
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    document.addEventListener('fullscreenerror', () => {
      syncFs();
      this.toast('Plein écran refusé ici. Ouvrez la page dans un nouvel onglet, puis appuyez sur F.');
    });

    $('#help-btn').addEventListener('click', (e) => { e.stopPropagation(); this.toggleHelp(); });
    $('#help').addEventListener('click', (e) => { if (e.target.id === 'help') this.closeHelp(); });

    let sx = 0, sy = 0;
    window.addEventListener('touchstart', (e) => {
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    }, { passive: true });
    window.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      this.goTo(this.index + (dx < 0 ? 1 : -1));
    }, { passive: true });

    window.addEventListener('hashchange', () => {
      const i = this.indexFromHash();
      if (i !== this.index) this.goTo(i);
    });
  }

  /** Message bref, en francais, au-dessus du dock. */
  toast(message) {
    let node = $('#toast');
    if (!node) {
      node = el('p', 'toast');
      node.id = 'toast';
      node.setAttribute('role', 'status');
      node.setAttribute('aria-live', 'polite');
      document.body.append(node);
    }
    node.textContent = message;
    node.classList.add('is-on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => node.classList.remove('is-on'), 6000);
  }

  toggleFullscreen() {
    // Une page integree dans un apercu (iframe) ne peut pas passer en plein ecran :
    // on ouvre la presentation seule dans un nouvel onglet.
    if (window.self !== window.top) {
      this.toast('Ouverture dans un nouvel onglet pour activer le plein écran.');
      const opened = window.open(location.href, '_blank', 'noopener');
      if (!opened) this.toast('Autorisez les fenêtres surgissantes, ou ouvrez index.html directement.');
      return;
    }

    const doc = document;
    const elRoot = doc.documentElement;
    const active = doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement;
    if (active) {
      const exit = doc.exitFullscreen || doc.webkitExitFullscreen || doc.msExitFullscreen;
      if (exit) {
        try { const p = exit.call(doc); if (p && p.catch) p.catch(() => this.toast('Impossible de quitter le plein écran.')); }
        catch { this.toast('Impossible de quitter le plein écran.'); }
      }
      return;
    }

    const request = elRoot.requestFullscreen || elRoot.webkitRequestFullscreen || elRoot.msRequestFullscreen;
    if (!doc.fullscreenEnabled && !elRoot.webkitRequestFullscreen) {
      this.toast('Plein écran désactivé par ce navigateur.');
      return;
    }
    if (!request) {
      this.toast('Plein écran non pris en charge par ce navigateur.');
      return;
    }
    try {
      const p = request.call(elRoot);
      if (p && p.catch) p.catch(() => this.toast('Plein écran refusé : cliquez sur le bouton ou appuyez sur F avec la page active.'));
    } catch {
      this.toast('Plein écran indisponible ici.');
    }
  }

  toggleHelp() {
    const help = $('#help');
    const open = help.hidden;
    help.hidden = !open;
    $('#help-btn').setAttribute('aria-expanded', String(open));
  }

  closeHelp() {
    $('#help').hidden = true;
    $('#help-btn').setAttribute('aria-expanded', 'false');
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const deck = new Deck(JSON.parse($('#deck-data').textContent));
window.deck = deck;
