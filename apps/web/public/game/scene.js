/**
 * The 3D world: loads the models and draws a base, its people and a battle. It knows nothing about the
 * rules; the page tells it what stands where. One tile is one unit, tile (x, y) lies at (x, 0, y).
 * Used by the game page and by the administrator's view of a base (src/school/Game.tsx).
 */
import * as T from "./three.js";

const MODELS = new URL("./models/", import.meta.url).href;
const HERO = 0.46, LITE = "edunis.game.lite";
const remembered = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const remember = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: it is measured again next time */ } };
const rand = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/* ───── models ───── */
async function load() {
  const gltf = new T.GLTFLoader(), tex = new T.TextureLoader();
  const names = ["batir", "archer", "builder"];
  const paint = async (n, change) => {
    let t = await tex.loadAsync(`${MODELS}${n}.png`);
    if (change) t = change(t.image);
    t.flipY = false;
    t.colorSpace = T.SRGBColorSpace;
    return new T.MeshLambertMaterial({ map: t });
  };
  const [town, moves, townMat, rivalMat, ...rest] = await Promise.all([
    gltf.loadAsync(MODELS + "town.glb"), gltf.loadAsync(MODELS + "moves.glb"), paint("town"), paint("town", redRoofs),
    ...names.map((n) => gltf.loadAsync(`${MODELS}${n}.glb`)), ...names.map((n) => paint(n)),
  ]);
  const parts = {};
  for (const n of town.scene.children) parts[n.name.replace("building_", "").replace("_blue", "")] = flat(n);
  const heroes = Object.fromEntries(names.map((n, i) => [n, hero(rest[i].scene, rest[i + 3])]));
  return { parts, townMat, rivalMat, heroes, clips: Object.fromEntries(moves.animations.map((c) => [c.name, c])) };
}
/** The rival's town: everything blue becomes red. */
function redRoofs(image) {
  const cv = document.createElement("canvas");
  [cv.width, cv.height] = [image.width, image.height];
  const g = cv.getContext("2d");
  g.drawImage(image, 0, 0);
  const d = g.getImageData(0, 0, cv.width, cv.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) if (p[i + 2] > p[i] * 1.35 && p[i + 2] > 60) [p[i], p[i + 1], p[i + 2]] = [Math.min(255, p[i + 2] * 1.02), p[i + 1] * 0.42, p[i] * 0.75];
  g.putImageData(d, 0, 0);
  return new T.CanvasTexture(cv);
}
/** The ram is our own model: a log with horns under a small roof, on four wheels. It looks towards +z. */
function ramShape() {
  const list = [], piece = (geo, color, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const c = new T.Color(color), n = geo.attributes.position.count, data = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute("color", new T.BufferAttribute(data, 3));
    list.push(geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z));
  };
  const half = Math.PI / 2;
  for (const x of [-0.42, 0.42]) {
    piece(new T.BoxGeometry(0.1, 0.12, 1.3), "#8A5A33", x, 0.34, 0);
    for (const z of [-0.45, 0.45]) {
      piece(new T.CylinderGeometry(0.24, 0.24, 0.12, 14), "#6B4324", x * 1.25, 0.24, z, 0, 0, half);
      piece(new T.CylinderGeometry(0.08, 0.08, 0.16, 8), "#B9BEC6", x * 1.28, 0.24, z, 0, 0, half);
      piece(new T.BoxGeometry(0.09, 0.66, 0.09), "#7A4E2B", x, 0.66, z);
    }
    piece(new T.BoxGeometry(0.72, 0.07, 1.4), "#D9482F", x * 0.7, 1.08, 0, 0, 0, x < 0 ? 0.5 : -0.5);
  }
  piece(new T.BoxGeometry(0.12, 0.1, 1.44), "#F2B92E", 0, 1.26, 0);
  piece(new T.CylinderGeometry(0.17, 0.17, 1.7, 12), "#A9713F", 0, 0.66, 0.2, half);
  piece(new T.BoxGeometry(0.4, 0.4, 0.34), "#C9CED6", 0, 0.68, 1.1);
  piece(new T.BoxGeometry(0.24, 0.2, 0.2), "#AEB4BE", 0, 0.6, 1.32);
  for (const x of [-1, 1]) {
    piece(new T.TorusGeometry(0.16, 0.06, 8, 14, 4.6), "#F0E2C0", x * 0.27, 0.8, 1.08, 0, half, 0);
    piece(new T.BoxGeometry(0.06, 0.07, 0.04), "#2B2118", x * 0.12, 0.76, 1.28);
  }
  return T.mergeGeometries(list);
}
/** Copies one mesh as plain floats, moved by a matrix, so that different meshes can be joined. */
function plain(mesh, matrix, bone = -1) {
  const from = mesh.geometry, n = from.attributes.position.count, out = new T.BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2], ...(bone > -2 ? [["skinIndex", 4], ["skinWeight", 4]] : [])]) {
    const src = from.attributes[name], data = name === "skinIndex" ? new Uint16Array(n * 4) : new Float32Array(n * size);
    for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) data[i * size + k] = src ? src.getComponent(i, k) : k ? 0 : name === "skinIndex" ? bone : 1;
    out.setAttribute(name, new T.BufferAttribute(data, size));
  }
  out.setIndex([...from.index.array]);
  return out.applyMatrix4(matrix);
}
/** A model with all its pieces in one geometry. */
function flat(node) {
  node.updateMatrixWorld(true);
  const list = [];
  node.traverse((m) => m.isMesh && list.push(plain(m, m.matrixWorld, -2)));
  return list.length > 1 ? T.mergeGeometries(list) : list[0];
}
/** Joins body, clothes and weapon into one skinned mesh: one draw call for each soldier. */
function hero(scene, material) {
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse((m) => m.isMesh && meshes.push(m));
  const { skeleton, bindMatrix } = meshes.find((m) => m.isSkinnedMesh), list = [];
  for (const m of meshes) {
    if (m.isSkinnedMesh) { list.push(plain(m, bindMatrix)); continue; }
    let b = m.parent;
    while (!skeleton.bones.includes(b)) b = b.parent;
    const i = skeleton.bones.indexOf(b);
    list.push(plain(m, skeleton.boneInverses[i].clone().invert().multiply(b.matrixWorld.clone().invert()).multiply(m.matrixWorld), i));
  }
  for (const m of meshes) m.removeFromParent();
  const body = new T.SkinnedMesh(T.mergeGeometries(list), material);
  body.castShadow = true;
  body.frustumCulled = false;
  scene.add(body);
  body.bind(skeleton, new T.Matrix4());
  return scene;
}

/* ───── what a building looks like: [part, scale, x, z, turn] from its centre ───── */
const Q = Math.PI / 2;
const LOOK = {
  castle: (l) => l < 3
    ? [["barracks", 1.2 + l * 0.2, 0, 0], ["flag", 2.4, 1.2, 1.25], ["barrel", 1.5, -1.25, 1.2]]
    : [["castle", 0.86 + l * 0.06, 0, 0], ["flag", 2.6, 1.3, 1.3], ["flag", 2.6, -1.3, 1.3]],
  tower: (l) => [[l < 2 ? "tower_base" : l < 4 ? "tower_A" : "tower_B", 1.15 + (l % 2) * 0.1, 0, 0], ["crate_A_big", 1.4, 0.75, 0.6, 0.4]],
  mine: (l) => [["mine", 0.92 + l * 0.02, 0, -0.1], ["wheelbarrow", 1.7, 0.72, 0.72, -0.6], ...(l > 2 ? [["resource_stone", 1.3, -0.72, 0.75, 0.3]] : [])],
  vault: (l) => [["tavern", 1.12 + l * 0.03, 0, 0], ["crate_open", 1.8, 0.75, 0.75, 0.3], ...(l > 2 ? [["sack", 2.6, -0.75, 0.8]] : [])],
  hut: () => [["home_A", 1.55, -0.1, -0.1], ["resource_lumber", 1.1, 0.5, 0.8, 0.1]],
  camp: (l) => [["tent", 1.7, -0.5, -0.45, 0.5], ["tent", 1.7, 0.5, -0.5, -0.4], ["target", 2, -0.6, 0.65, 0.5], ["weaponrack", 2, 0.65, 0.6, -0.5], ["flag", 2.6, 0, -0.1], ...(l > 3 ? [["barrel", 1.6, 0.05, 0.75]] : [])],
};
const HIGH = { castle: 4.6, tower: 3, mine: 1.5, vault: 2, hut: 1.8, camp: 1.4, wall: 0.9 };

let loading = null;
export async function createWorld(canvas, grid = 18, { calm = false } = {}) {
  loading ??= load();
  loading.catch(() => { loading = null; });
  const { parts, townMat, rivalMat, heroes, clips } = await loading;
  const lite = remembered(LITE) === "1";
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  const sharp = { ratio: Math.min(devicePixelRatio, lite ? 1.25 : 2), shadows: !lite };
  renderer.setPixelRatio(sharp.ratio);
  renderer.shadowMap.enabled = sharp.shadows;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(26, 1, 5, 220), mid = grid / 2;
  scene.background = new T.Color("#8FD3EE");
  scene.fog = new T.Fog("#8FD3EE", 75, 150);
  scene.add(new T.HemisphereLight("#EAF6FF", "#7C9A4A", 1.75));
  const sun = new T.DirectionalLight("#FFE9C2", 2.7);
  sun.position.set(mid - 14, 24, mid + 5);
  sun.target.position.set(mid, 0, mid);
  sun.castShadow = true;
  const small = matchMedia("(pointer: coarse)").matches;
  sun.shadow.mapSize.setScalar(small ? 1536 : 2048);
  renderer.shadowMap.autoUpdate = false;
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 2, far: 60 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  /* ───── land ───── */
  const water = land(scene, parts, townMat, grid);
  const clouds = ["cloud_big", "cloud_small", "cloud_small"].map((p, i) => {
    const m = new T.Mesh(parts[p], new T.MeshLambertMaterial({ color: "#fff", emissive: "#9FB4C4", transparent: true, opacity: 0.92 }));
    m.position.set(-14 + i * 17, 9, [-9, -17, -13][i]);
    m.scale.setScalar(1.6);
    scene.add(m);
    return m;
  });

  /* ───── buildings ───── */
  const town = new T.Group();
  scene.add(town);
  let items = new Map(), walls = null, wallKey = "", stone = townMat;
  const dim = (m) => { const t = m.clone(); t.color.set("#8d8a86"); return t; }, tired = new Map([[townMat, dim(townMat)], [rivalMat, dim(rivalMat)]]);
  const ghostMat = new T.MeshLambertMaterial({ map: townMat.map, transparent: true, opacity: 0.75 }), pads = new Map();
  const padOf = (size) => pads.get(size) ?? pads.set(size, rounded(size - 0.16, 0.32, 0.05)).get(size);
  const pad = new T.MeshLambertMaterial({ color: "#C9A368" });
  /** One building without its ground, standing at the origin. */
  function model(b, material) {
    const body = new T.Group();
    for (const [part, s, x, z, r = 0] of b.level < 1 ? [["resource_lumber", 1.4, -0.25, 0.4, 0.2], ["resource_stone", 1.3, 0.4, -0.3]] : LOOK[b.kind](b.level)) {
      const m = new T.Mesh(parts[part], material);
      m.position.set(x, 0.04, z);
      m.rotation.y = r;
      m.scale.setScalar(s);
      m.castShadow = m.receiveShadow = true;
      body.add(m);
    }
    return body;
  }
  function put(b) {
    const g = new T.Group(), body = model(b, stone), floor = new T.Mesh(padOf(b.size), pad);
    floor.receiveShadow = true;
    g.add(floor, body);
    if (b.busy) {
      const s = new T.Mesh(parts.scaffolding, townMat);
      s.scale.set(b.size * 0.46, b.size * 0.62, b.size * 0.42);
      s.castShadow = true;
      g.add(s);
    }
    g.position.set(b.x + b.size / 2, 0, b.y + b.size / 2);
    town.add(g);
    return { b, g, body, fall: 0, bump: 0, pop: 1, look: "" };
  }
  /** Walls are drawn as copies of three shapes; a straight run is one piece per tile, the rest get a post. */
  function putWalls(list) {
    walls?.children.forEach((c) => c.dispose());
    walls?.removeFromParent();
    walls = new T.Group();
    town.add(walls);
    const has = new Set(list.filter((w) => !w.down).map((w) => w.x + "," + w.y)), on = (x, y) => has.has(x + "," + y);
    const runs = [], posts = [], m = new T.Object3D();
    const add = (to, w, x, z, turn, sx, sy, sz) => { m.position.set(w.x + 0.5 + x, 0, w.y + 0.5 + z); m.rotation.y = turn; m.scale.set(sx, sy, sz); m.updateMatrix(); to.push(m.matrix.clone()); };
    for (const w of list) {
      if (w.down) continue;
      const h = 0.62 + w.level * 0.05, x0 = on(w.x - 1, w.y), x1 = on(w.x + 1, w.y), y0 = on(w.x, w.y - 1), y1 = on(w.x, w.y + 1);
      if (x0 && x1 && !y0 && !y1) add(runs, w, 0, 0, 0, 0.5, h, 0.8);
      else if (y0 && y1 && !x0 && !x1) add(runs, w, 0, 0, Q, 0.5, h, 0.8);
      else {
        add(posts, w, 0, 0, 0, 1.02, h * 0.92, 0.9);
        if (x0) add(runs, w, -0.25, 0, 0, 0.25, h, 0.8);
        if (x1) add(runs, w, 0.25, 0, 0, 0.25, h, 0.8);
        if (y0) add(runs, w, 0, -0.25, Q, 0.25, h, 0.8);
        if (y1) add(runs, w, 0, 0.25, Q, 0.25, h, 0.8);
      }
    }
    for (const [part, at] of [["wall_straight", runs], ["tower_base", posts]]) {
      if (!at.length) continue;
      const im = new T.InstancedMesh(parts[part], stone, at.length);
      at.forEach((x, i) => im.setMatrixAt(i, x));
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      walls.add(im);
    }
  }
  // In a battle buildings go by their place in the list, as in battle.js.
  const idOf = (b) => b.i ?? b.id ?? b.x + "," + b.y;
  /** Shows these buildings. Only what changed is rebuilt, and it pops up. */
  function setBase(list, { rival = false, fresh = false } = {}) {
    fresh ||= stone !== (rival ? rivalMat : townMat) || !items.size;
    if (fresh) {
      for (const i of items.values()) i.g.removeFromParent();
      items = new Map();
      wallKey = "";
      stone = rival ? rivalMat : townMat;
    }
    const seen = new Set();
    for (const b of list) {
      if (b.kind === "wall") continue;
      const id = idOf(b), look = [b.kind, b.level, b.x, b.y, !!b.busy].join(), old = items.get(id);
      seen.add(id);
      if (old?.look === look && !old.fall) { old.b = b; continue; }
      old?.g.removeFromParent();
      const it = put(b);
      it.look = look;
      it.g.visible = id !== hidden;
      if (!fresh && !calm) { it.pop = 0; puff(b.x + b.size / 2, 0.2, b.y + b.size / 2, 14, "#E9DCC3", 1.3); }
      items.set(id, it);
    }
    for (const [id, it] of items) if (!seen.has(id)) { it.g.removeFromParent(); items.delete(id); }
    const rows = list.filter((b) => b.kind === "wall" && idOf(b) !== hidden), key = rows.map((w) => [w.x, w.y, w.level, !!w.down].join()).join(";");
    if (key !== wallKey) { wallKey = key; putWalls(rows); }
  }

  /* ───── placing and marks ───── */
  let hidden = null, ghost = null, ghostKey = "";
  const flatMat = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const mark = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Q), flatMat("#fff", 0.5)), lines = [];
  for (let i = 0; i <= grid; i++) lines.push(new T.PlaneGeometry(grid, 0.035).rotateX(-Q).translate(mid, 0, i), new T.PlaneGeometry(0.035, grid).rotateX(-Q).translate(i, 0, mid));
  const net = new T.Mesh(T.mergeGeometries(lines), flatMat("#fff", 0.35)), edge = new T.Group();
  net.position.y = 0.02;
  mark.position.y = 0.03;
  for (const [x, z, w, d] of [[mid, -1.5, grid + 6, 3], [mid, grid + 1.5, grid + 6, 3], [-1.5, mid, 3, grid], [grid + 1.5, mid, 3, grid]]) {
    const m = new T.Mesh(new T.PlaneGeometry(w, d).rotateX(-Q), flatMat("#F2FF8A", 0.3));
    m.position.set(x, 0.015, z);
    edge.add(m);
  }
  net.visible = mark.visible = edge.visible = false;
  scene.add(net, mark, edge);
  /** at: { kind, x, y, size, level, id? } being placed, ok: whether it fits there; null ends placing. */
  function place(at, ok, list) {
    const id = at?.id ?? null;
    if (id !== hidden) {
      const old = items.get(hidden), now = items.get(id);
      if (old) old.g.visible = true;
      if (now) now.g.visible = false;
      hidden = id;
      setBase(list, { rival: stone === rivalMat });
    }
    const key = at ? at.kind + at.level : "";
    if (key !== ghostKey) {
      ghost?.removeFromParent();
      ghost = at && (at.kind === "wall" ? new T.Group().add(new T.Mesh(parts.tower_base, ghostMat)) : model({ ...at, level: Math.max(1, at.level) }, ghostMat));
      if (at?.kind === "wall") ghost.children[0].scale.set(1.02, 0.66, 0.9);
      if (ghost) scene.add(ghost);
      ghostKey = key;
    }
    net.visible = !!at;
    if (at) { ghost.position.set(at.x + at.size / 2, 0.12, at.y + at.size / 2); ghostMat.color.set(ok ? "#fff" : "#ff8a80"); }
    show(at, at ? (ok ? "#22C36B" : "#E5383B") : "#fff");
    // Seen through buildings, or a place behind the castle could not be found.
    mark.material.depthTest = !at;
  }
  function show(b, color = "#fff") {
    mark.visible = !!b;
    if (!b) return;
    mark.material.color.set(color);
    mark.position.set(b.x + b.size / 2, 0.06, b.y + b.size / 2);
    mark.scale.set(b.size + 0.12, 1, b.size + 0.12);
  }
  /** The building under a point of the screen. */
  function pick(sx, sy, list) {
    const [tx, ty] = toTile(sx, sy), hits = ray.intersectObjects([...items.values()].map((i) => i.g), true);
    for (let o = hits[0]?.object; o; o = o.parent) for (const it of items.values()) if (it.g === o) return it.b;
    return list.find((b) => tx >= b.x && ty >= b.y && tx < b.x + b.size && ty < b.y + b.size);
  }

  /* ───── people ───── */
  const people = new Map();
  const ramGeo = ramShape(), ramMat = new T.MeshLambertMaterial({ vertexColors: true });
  /** The ram has no skeleton: it rocks while rolling and lunges when it strikes. */
  function ram(id) {
    const node = new T.Group(), m = new T.Mesh(ramGeo, ramMat);
    m.castShadow = true;
    node.add(m);
    node.scale.setScalar(0.85);
    scene.add(node);
    let t = 0, name = "";
    const p = {
      node, gone: 0, get now() { return name; },
      mixer: { update(dt) {
        t += dt;
        const hit = name.includes("Attack") ? Math.sin(Math.min(1, t / 0.5) * Math.PI) : 0;
        m.position.set(0, name === "Running_A" ? Math.abs(Math.sin(t * 9)) * 0.06 : 0, hit * 0.45);
        m.rotation.z = name === "Death_A" ? Math.min(1, t * 2) * 1.3 : name === "Running_A" ? Math.sin(t * 9) * 0.03 : 0;
      }, stopAllAction() {} },
      play(n, { once = false } = {}) { if (n !== name || (once && n !== "Death_A")) { name = n; t = 0; } },
      to: turnTo(node),
    };
    people.set(id, p);
    return p;
  }
  const turnTo = (node) => (x, y, face) => {
    node.position.set(x, 0.02, y);
    if (face === undefined) return;
    node.rotation.y += Math.atan2(Math.sin(face - node.rotation.y), Math.cos(face - node.rotation.y)) * 0.22;
  };
  function person(id, kind) {
    if (kind === "ram") return ram(id);
    const node = T.cloneSkinned(heroes[kind]), mixer = new T.AnimationMixer(node), acts = {};
    node.scale.setScalar(HERO);
    scene.add(node);
    const p = {
      node, mixer, now: "", gone: 0,
      play(name, { once = false, speed = 1 } = {}) {
        if (p.now === name && !once) return;
        const a = (acts[name] ??= mixer.clipAction(clips[name]));
        a.reset().setLoop(once ? T.LoopOnce : T.LoopRepeat, Infinity).setEffectiveTimeScale(speed);
        a.clampWhenFinished = once;
        if (p.now && acts[p.now] !== a) acts[p.now].fadeOut(0.14);
        a.fadeIn(p.now ? 0.14 : 0).play();
        p.now = name;
      },
      to: turnTo(node),
    };
    people.set(id, p);
    return p;
  }
  function removePerson(id) {
    const p = people.get(id);
    if (!p) return;
    p.mixer.stopAllAction();
    p.node.removeFromParent();
    people.delete(id);
  }

  /* ───── effects ───── */
  const puffs = [], shots = [], dust = new T.InstancedMesh(new T.IcosahedronGeometry(0.22, 1), new T.MeshLambertMaterial({ color: "#fff", emissive: "#6b6257" }), 220), dot = new T.Object3D();
  dust.frustumCulled = false;
  scene.add(dust);
  const tint = new T.Color();
  function puff(x, y, z, n, color = "#E9DCC3", force = 1) {
    for (let i = 0; i < n && puffs.length < 220; i++) {
      const a = Math.random() * 6.283, s = (0.4 + Math.random()) * force;
      puffs.push({ x, y, z, vx: Math.cos(a) * s, vy: (0.6 + Math.random() * 1.4) * force, vz: Math.sin(a) * s, t: 0, life: 0.45 + Math.random() * 0.5, size: (0.5 + Math.random()) * Math.min(1.5, force), color });
    }
  }
  const arrow = new T.CylinderGeometry(0.03, 0.03, 0.55, 5).rotateX(Q), arrowMat = new T.MeshLambertMaterial({ color: "#5B3A1E" });
  function shoot(from, to, done) {
    const m = new T.Mesh(arrow, arrowMat);
    scene.add(m);
    shots.push({ m, a: from, b: to, t: 0, time: 0.12 + from.distanceTo(to) * 0.045, done });
  }
  /* ───── battle ───── */
  let war = null;
  /** Shows a battle of battle.js. Call battleStep after every step(), and pass how far the next one is. */
  function startBattle(b) {
    for (const id of [...people.keys()]) removePerson(id);
    hidden = null;
    items.forEach((i) => i.g.removeFromParent());
    items = new Map();
    setBase(b.bs, { rival: true });
    war = b;
  }
  function endBattle() {
    for (const id of [...people.keys()]) removePerson(id);
    war = null;
    edge.visible = false;
    items.forEach((i) => i.g.removeFromParent());
    items = new Map();
  }
  const centre = (s, h) => new T.Vector3(s.x + s.size / 2, h, s.y + s.size / 2);
  function battleStep() {
    let wallsChanged = false;
    for (const e of war.events) {
      if (e.hit) {
        const p = people.get(e.hit.n), u = e.hit, f = e.foe, it = items.get(f.i);
        if (p) {
          p.busy = 0.75;
          p.face = Math.atan2(f.x + f.size / 2 - u.x, f.y + f.size / 2 - u.y);
          p.play(u.kind === "archer" ? "2H_Ranged_Shoot" : u.n % 2 ? "1H_Melee_Attack_Chop" : "1H_Melee_Attack_Slice_Diagonal", { once: true, speed: 1.25 });
        }
        const land = () => { if (it) it.bump = 1; puff(u.x + (f.x + f.size / 2 - u.x) * 0.55, 0.5, u.y + (f.y + f.size / 2 - u.y) * 0.55, 3, f.kind === "wall" ? "#B9B4AC" : "#E9DCC3", 0.6); };
        if (u.kind === "archer") shoot(new T.Vector3(u.x, 0.6, u.y), centre(f, 0.8), land);
        else setTimeout(land, 330);
      } else if (e.shot) {
        const u = e.unit;
        shoot(centre(e.shot, HIGH[e.shot.kind] * 0.8), new T.Vector3(u.x, 0.5, u.y), () => puff(u.x, 0.5, u.y, 4, "#FFF0B8", 0.7));
      } else if (e.down) {
        const s = e.down;
        puff(s.x + s.size / 2, 0.4, s.y + s.size / 2, s.kind === "wall" ? 8 : 34, "#D8CDBB", s.kind === "wall" ? 0.9 : 1.9);
        if (s.kind === "wall") wallsChanged = true;
        else items.get(s.i).fall = 0.001;
      }
    }
    if (wallsChanged) putWalls(war.bs.filter((s) => s.kind === "wall"));
  }
  function drawBattle(dt, part) {
    edge.visible = !war.over;
    for (const u of war.units) {
      let p = people.get(u.n);
      if (p === undefined) {
        p = person(u.n, u.kind);
        puff(u.x, 0.2, u.y, 6);
        p.node.rotation.y = Math.atan2(mid - u.x, mid - u.y);
      }
      if (!p) continue;
      if (u.away) {
        if (!p.gone) p.play("Death_A", { once: true });
        p.gone += dt;
        if (p.gone > 1.5) { puff(u.x, 0.3, u.y, 8, "#fff"); removePerson(u.n); people.set(u.n, null); }
        continue;
      }
      const px = u.px ?? u.x, py = u.py ?? u.y, dx = u.x - px, dy = u.y - py, moving = dx * dx + dy * dy > 1e-5;
      p.busy = Math.max(0, (p.busy ?? 0) - dt);
      if (moving) p.play("Running_A", { speed: 1.15 });
      else if (!p.busy) p.play(war.over ? "Cheer" : "Idle");
      p.to(px + dx * part, py + dy * part, moving ? Math.atan2(dx, dy) : p.face);
    }
  }

  /* ───── camera ───── */
  const view = { x: mid, z: mid, yaw: Math.PI / 4, pitch: 0.74, far: 46 };
  const ray = new T.Raycaster(), floorPlane = new T.Plane(new T.Vector3(0, 1, 0), 0), hit = new T.Vector3(), ndc = new T.Vector2();
  function aim() {
    view.x = Math.max(-2, Math.min(grid + 2, view.x));
    view.z = Math.max(-2, Math.min(grid + 2, view.z));
    view.far = Math.max(14, Math.min(90, view.far));
    view.pitch = Math.max(0.5, Math.min(1.25, view.pitch));
    const flat = Math.cos(view.pitch) * view.far;
    camera.position.set(view.x + Math.sin(view.yaw) * flat, Math.sin(view.pitch) * view.far, view.z + Math.cos(view.yaw) * flat);
    camera.lookAt(view.x, 0.6, view.z);
    camera.updateMatrixWorld();
  }
  /** The tile under a point of the screen, as fractions. */
  function toTile(sx, sy) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(ndc.set(((sx - r.left) / r.width) * 2 - 1, 1 - ((sy - r.top) / r.height) * 2), camera);
    return ray.ray.intersectPlane(floorPlane, hit) ? [hit.x, hit.z] : [NaN, NaN];
  }
  /** Where a point of the world is on the screen, in CSS pixels. */
  function toScreen(x, y, high = 0) {
    hit.set(x, high, y).project(camera);
    return [((hit.x + 1) / 2) * canvas.clientWidth, ((1 - hit.y) / 2) * canvas.clientHeight];
  }
  function pan(from, to) {
    const a = toTile(...from), b = toTile(...to);
    if (Number.isNaN(a[0] + b[0])) return;
    view.x += a[0] - b[0];
    view.z += a[1] - b[1];
    aim();
  }
  function zoom(k, sx, sy) {
    const a = toTile(sx, sy);
    view.far /= k;
    aim();
    const b = toTile(sx, sy);
    if (Number.isNaN(a[0] + b[0])) return;
    view.x += a[0] - b[0];
    view.z += a[1] - b[1];
    aim();
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  /** Whole base in view. */
  function fit(wide = false) {
    Object.assign(view, { x: mid, z: mid, yaw: Math.PI / 4, pitch: 0.74, far: Math.min(84, (wide ? 48 : 44) * Math.max(1, 1.12 / camera.aspect)) });
    aim();
  }

  /* ───── small pictures for buttons ───── */
  const photos = new Map();
  let studio = null;
  /** A picture of a building or a soldier as a canvas. */
  function photo(kind, level = 1) {
    const W = 192, H = 176, key = kind + level, cv = Object.assign(document.createElement("canvas"), { width: W, height: H }), g = cv.getContext("2d");
    if (!photos.has(key)) {
      if (!studio) {
        const s = new T.Scene(), light = new T.DirectionalLight("#FFE9C2", 2.7);
        light.position.set(-3, 6, 4);
        s.add(new T.HemisphereLight("#fff", "#C9B48A", 2), light);
        studio = { s, cam: new T.PerspectiveCamera(24, W / H, 0.1, 60), to: new T.WebGLRenderTarget(W, H, { samples: 4 }) };
      }
      let o, high, wide;
      if (kind === "ram") [o, high, wide] = [new T.Mesh(ramGeo, ramMat), 1.4, 2];
      else if (heroes[kind]) {
        o = T.cloneSkinned(heroes[kind]);
        const mixer = new T.AnimationMixer(o);
        mixer.clipAction(clips.Idle).play();
        mixer.update(0.1);
        [high, wide] = [2.6, 1.7];
      } else if (kind === "wall") {
        o = new T.Mesh(parts.wall_straight, townMat);
        [high, wide] = [1.1, 1.7];
      } else {
        o = model({ kind, level }, townMat);
        [high, wide] = [HIGH[kind] * 0.9, 2.2];
      }
      o.rotation.y = kind === "ram" ? -0.5 : heroes[kind] ? 0.5 : 0;
      studio.s.add(o);
      const far = Math.max(high, wide) * 2.5;
      studio.cam.position.set(far * 0.5, high / 2 + far * 0.5, far * 0.72);
      studio.cam.lookAt(0, high * 0.48, 0);
      renderer.setRenderTarget(studio.to);
      renderer.setClearColor(0, 0);
      renderer.clear();
      renderer.render(studio.s, studio.cam);
      const raw = new Uint8Array(W * H * 4), out = new ImageData(W, H);
      renderer.readRenderTargetPixels(studio.to, 0, 0, W, H, raw);
      renderer.setRenderTarget(null);
      o.removeFromParent();
      // The picture comes upside down and in linear light.
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = ((H - 1 - y) * W + x) * 4, j = (y * W + x) * 4, a = raw[i + 3];
        for (let c = 0; c < 3; c++) { const v = a ? Math.min(1, raw[i + c] / a) : 0; out.data[j + c] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); }
        out.data[j + 3] = a;
      }
      photos.set(key, out);
    }
    g.putImageData(photos.get(key), 0, 0);
    return cv;
  }

  /* ───── frame ───── */
  let time = 0, slow = 0, odd = false;
  function render(dt, part = 0) {
    time += dt;
    // A phone that cannot keep up loses the shadows and some sharpness, once and for good.
    slow = dt > 0.045 && document.visibilityState === "visible" ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 90 && sharp.shadows) {
      sharp.shadows = false;
      renderer.shadowMap.enabled = false;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
      scene.traverse((o) => o.material && (o.material.needsUpdate = true));
      remember(LITE, "1");
      resize();
    }
    if (war) drawBattle(dt, part);
    for (const p of people.values()) p?.mixer.update(dt);
    for (const it of items.values()) {
      it.bump = Math.max(0, it.bump - dt * 6);
      it.pop = Math.min(1, it.pop + dt * 2.6);
      it.g.scale.setScalar(it.pop < 1 ? 1 - Math.cos(it.pop * 7) * (1 - it.pop) ** 2 : 1);
      const k = 1 + Math.sin(it.bump * 3.14) * 0.05;
      if (it.fall) {
        if (it.fall < 0.01) it.body.traverse((o) => o.isMesh && (o.material = tired.get(o.material) ?? o.material));
        it.fall = Math.min(1, it.fall + dt * 2.2);
        const f = it.fall * it.fall;
        it.body.scale.set(1 + f * 0.06, 1 - f * 0.72, 1 + f * 0.06);
        it.body.rotation.z = f * 0.07;
      } else it.body.scale.set(k, 2 - k, k);
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.t += dt / s.time;
      if (s.t >= 1) { s.m.removeFromParent(); shots.splice(i, 1); s.done?.(); continue; }
      const at = (t) => new T.Vector3().lerpVectors(s.a, s.b, t).add(new T.Vector3(0, Math.sin(t * Math.PI) * 0.7, 0));
      s.m.position.copy(at(s.t));
      s.m.lookAt(at(Math.min(1, s.t + 0.05)));
    }
    let n = 0;
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.t += dt / p.life;
      if (p.t >= 1) { puffs.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= dt * 1.6;
      dot.position.set(p.x, Math.max(0.05, p.y), p.z);
      dot.scale.setScalar(p.size * Math.sin(Math.PI * Math.min(1, 0.25 + p.t * 0.75)));
      dot.updateMatrix();
      dust.setMatrixAt(n, dot.matrix);
      dust.setColorAt(n++, tint.set(p.color));
    }
    dust.count = n;
    dust.instanceMatrix.needsUpdate = true;
    if (dust.instanceColor) dust.instanceColor.needsUpdate = true;
    if (!calm) water.offset.set(time * 0.006, time * 0.004);
    if (!calm) clouds.forEach((c, i) => { c.position.x += dt * (0.25 + i * 0.08); if (c.position.x > grid + 24) c.position.x = -24; });
    aim();
    // Shadows move every second frame: half the work, and nobody sees it.
    if ((odd = !odd)) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  }
  resize();
  fit();
  function dispose() {
    for (const id of [...people.keys()]) removePerson(id);
    studio?.to.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return { view, grid, setBase, place, show, pick, person, removePerson, people, puff, toTile, toScreen, pan, zoom, resize, fit, photo, render, startBattle, battleStep, endBattle, dispose, HIGH, info: renderer.info, sharp };
}

/* ───── land ───── */
function rounded(size, r, h) {
  const s = new T.Shape(), a = size / 2;
  s.moveTo(-a + r, -a);
  s.lineTo(a - r, -a); s.quadraticCurveTo(a, -a, a, -a + r);
  s.lineTo(a, a - r); s.quadraticCurveTo(a, a, a - r, a);
  s.lineTo(-a + r, a); s.quadraticCurveTo(-a, a, -a, a - r);
  s.lineTo(-a, -a + r); s.quadraticCurveTo(-a, -a, -a + r, -a);
  return new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2);
}
function painted(size, draw) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  draw(cv.getContext("2d"), size);
  const t = new T.CanvasTexture(cv);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function land(scene, parts, mat, grid) {
  const mid = grid / 2, wide = grid + 18, r = rand(7);
  const add = (geo, material, y, shadow = true) => {
    const m = new T.Mesh(geo, material);
    m.position.set(mid, y, mid);
    m.receiveShadow = shadow;
    scene.add(m);
    return m;
  };
  add(rounded(wide + 0.5, 6, 1.6), new T.MeshLambertMaterial({ color: "#A9794B" }), -1.95);
  add(rounded(wide, 6, 0.4), new T.MeshLambertMaterial({ color: "#7DBB45" }), -0.41);
  add(rounded(wide + 2.4, 7, 0.1), new T.MeshLambertMaterial({ color: "#E8D3A0" }), -1.5);
  // The field with its tiles, and the strip where an attacker may land.
  const n = grid + 6, field = painted(1536, (g, px) => {
    const k = px / n;
    g.fillStyle = "#7DBB45";
    g.fillRect(0, 0, px, px);
    for (let i = 0; i < 260; i++) { g.fillStyle = r() < 0.5 ? "#86C44C" : "#74B13E"; g.beginPath(); g.ellipse(r() * px, r() * px, 8 + r() * 26, 5 + r() * 14, r() * 3, 0, 7); g.fill(); }
    g.fillStyle = "#D9BE86";
    g.beginPath(); g.roundRect(3 * k - 9, 3 * k - 9, grid * k + 18, grid * k + 18, 26); g.fill();
    for (let x = 0; x < grid; x++) for (let y = 0; y < grid; y++) { g.fillStyle = (x + y) % 2 ? "#93CF56" : "#8AC64E"; g.fillRect((x + 3) * k, (y + 3) * k, k + 0.6, k + 0.6); }
    for (let i = 0; i < 420; i++) { g.fillStyle = ["#A4DB66", "#7FBB45", "#F6F1C6", "#F3B4C6"][i % 14 > 11 ? i % 14 - 10 : i % 2]; g.fillRect((3 + r() * grid) * k, (3 + r() * grid) * k, 5, 5); }
  });
  add(new T.PlaneGeometry(n, n).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ map: field }), 0);
  const waves = painted(512, (g, px) => {
    g.fillStyle = "#3FA9DC";
    g.fillRect(0, 0, px, px);
    g.strokeStyle = "rgba(255,255,255,.22)";
    g.lineWidth = 5;
    g.lineCap = "round";
    for (let i = 0; i < 26; i++) { const x = 40 + r() * (px - 120), y = 20 + r() * (px - 40); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 18, y - 12, x + 36, y); g.stroke(); }
  });
  waves.wrapS = waves.wrapT = 1000;
  waves.repeat.set(26, 26);
  add(new T.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ map: waves }), -1.42);

  // Trees and rocks stand only outside the landing strip.
  const spots = {}, o = new T.Object3D();
  for (let i = 0; i < 300; i++) {
    const x = -8.3 + r() * (grid + 16.6), y = -8.3 + r() * (grid + 16.6), out = Math.max(-x, -y, x - grid, y - grid);
    if (out < 3.6 || Math.hypot(Math.max(0, Math.abs(x - mid) - mid - 3), Math.max(0, Math.abs(y - mid) - mid - 3)) > 6.2) continue;
    const part = ["tree_single_A", "tree_single_B", "tree_single_B", "tree_single_A", "rock_single_C", "rock_single_E", "trees_B_small", "trees_A_medium"][Math.floor(r() * 8)];
    o.position.set(x, 0, y);
    o.rotation.y = r() * 6.28;
    o.scale.setScalar(part.startsWith("trees") ? 1.15 : 1.35 + r() * 0.5);
    o.updateMatrix();
    (spots[part] ??= []).push(o.matrix.clone());
  }
  for (const [part, x, y, s, turn] of [["mountain_A", -6, -5.6, 2, 0.4], ["trees_A_medium", mid - 2, -6, 1.7, 0], ["trees_A_medium", -6, mid + 3, 1.7, 2], ["mountain_A", grid + 5.4, -5.4, 1.6, 2.4]]) {
    o.position.set(x, 0, y); o.rotation.y = turn; o.scale.setScalar(s); o.updateMatrix();
    (spots[part] ??= []).push(o.matrix.clone());
  }
  for (const [part, at] of Object.entries(spots)) {
    const im = new T.InstancedMesh(parts[part], mat, at.length);
    at.forEach((x, i) => im.setMatrixAt(i, x));
    im.castShadow = im.receiveShadow = true;
    im.frustumCulled = false;
    scene.add(im);
  }
  return waves;
}
