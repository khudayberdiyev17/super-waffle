/**
 * All drawings, for the game page and for the administrator's view of a base (src/school/Game.tsx): plain shapes in isometric view, no image files. The style is toy blocks of clay and
 * wood. Nothing here copies a real monument, on purpose: children attack these bases.
 */
export const TW = 64, TH = 32;
/** Tile coordinates to pixels; z is height in pixels. */
export const iso = (x, y, z = 0) => [((x - y) * TW) / 2, ((x + y) * TH) / 2 - z];

function poly(g, pts, fill) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  // A hairline in the same colour hides seams between faces.
  g.strokeStyle = fill;
  g.lineWidth = 0.6;
  g.stroke();
}
/** Block: c = [top, left side, right side]. */
function box(g, x, y, w, d, z, h, c) {
  poly(g, [iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], c[1]);
  poly(g, [iso(x + w, y + d, z), iso(x + w, y, z), iso(x + w, y, z + h), iso(x + w, y + d, z + h)], c[2]);
  poly(g, [iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], c[0]);
}
function roof(g, x, y, w, d, z, h, c) {
  const top = iso(x + w / 2, y + d / 2, z + h);
  poly(g, [iso(x, y + d, z), iso(x + w, y + d, z), top], c[1]);
  poly(g, [iso(x + w, y + d, z), iso(x + w, y, z), top], c[2]);
}
function shadow(g, x, y, s) {
  const [cx, cy] = iso(x + s / 2, y + s / 2);
  g.fillStyle = "#2B4A2E33";
  g.beginPath();
  g.ellipse(cx + 5, cy + 3, s * 31, s * 15.5, 0, 0, 7);
  g.fill();
}
const CLAY = [["#EBCB9A", "#D3A86F", "#B98A52"], ["#EFD3A6", "#D9AF78", "#BD8E57"], ["#F0C9A0", "#D99B69", "#B97B4B"], ["#F3D9B8", "#D9AE86", "#B78A66"], ["#F4E6D2", "#D8C2A6", "#B49C80"], ["#FAF1E2", "#E2D2B8", "#BFAC90"]];
const WOOD = ["#B9824A", "#96622F", "#7A4D22"];
const TILE = [["#3FB6B2", "#23908F", "#176F72"], ["#3BA7C9", "#1F80A3", "#155F7E"], ["#E9A23B", "#C87E1C", "#A0610F"]];
const roofOf = (l) => TILE[l < 3 ? 0 : l < 5 ? 1 : 2];
const clay = (l) => CLAY[Math.min(Math.max(l, 1), 6) - 1];

/** Zigzag band like an atlas (ikat) pattern along both visible sides. */
function band(g, x, y, w, d, z, colour) {
  g.strokeStyle = colour;
  g.lineWidth = 2;
  for (const right of [false, true]) {
    g.beginPath();
    const n = Math.round((right ? d : w) * 6);
    for (let i = 0; i <= n; i++) {
      const t = i / n, zz = z + (i % 2 ? 5 : 0);
      const p = right ? iso(x + w, y + d - d * t, zz) : iso(x + w * t, y + d, zz);
      i ? g.lineTo(...p) : g.moveTo(...p);
    }
    g.stroke();
  }
}
function flag(g, x, y, z, t, colour) {
  const [px, py] = iso(x, y, z);
  g.strokeStyle = WOOD[2];
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(px, py);
  g.lineTo(px, py - 26);
  g.stroke();
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(px, py - 26);
  for (let i = 0; i <= 6; i++) g.lineTo(px + i * 3.2, py - 26 + Math.sin(t / 260 + i * 0.8) * 1.6);
  for (let i = 6; i >= 0; i--) g.lineTo(px + i * 3.2, py - 15 + Math.sin(t / 260 + i * 0.8) * 1.6);
  g.fill();
}

const DRAW = {
  castle(g, x, y, l, t) {
    const c = clay(l), r = roofOf(l), h = 26 + l * 4, th = h + 12;
    box(g, x + 0.1, y + 0.1, 2.8, 2.8, 0, 5, ["#D9B98A", "#B79263", "#9A774B"]);
    const tower = (tx, ty) => {
      box(g, tx, ty, 0.75, 0.75, 5, th, c);
      box(g, tx - 0.06, ty - 0.06, 0.87, 0.87, 5 + th, 5, WOOD);
      roof(g, tx - 0.06, ty - 0.06, 0.87, 0.87, 10 + th, 18 + l, r);
    };
    tower(x + 0.2, y + 0.2);
    tower(x + 2.05, y + 0.2);
    tower(x + 0.2, y + 2.05);
    box(g, x + 0.5, y + 0.5, 2, 2, 5, h, c);
    band(g, x + 0.5, y + 0.5, 2, 2, h - 6, r[1]);
    box(g, x + 0.95, y + 0.95, 1.1, 1.1, 5 + h, 14 + l * 2, c);
    roof(g, x + 0.85, y + 0.85, 1.3, 1.3, 19 + h + l * 2, 24, r);
    // Gate on the left-hand side.
    poly(g, [iso(x + 1.15, y + 2.5, 5), iso(x + 1.85, y + 2.5, 5), iso(x + 1.85, y + 2.5, 21), iso(x + 1.5, y + 2.5, 27), iso(x + 1.15, y + 2.5, 21)], WOOD[2]);
    tower(x + 2.05, y + 2.05);
    flag(g, x + 1.5, y + 1.5, 41 + h + l * 2, t, "#E4572E");
  },
  mine(g, x, y, l, t, b) {
    box(g, x + 0.1, y + 0.1, 1.8, 1.8, 0, 6, ["#C89B63", "#A2743F", "#855C2F"]);
    box(g, x + 0.3, y + 0.25, 1.1, 0.9, 6, 12 + l * 2, ["#A88A6B", "#86694C", "#6D5338"]);
    poly(g, [iso(x + 0.55, y + 1.15, 6), iso(x + 1.15, y + 1.15, 6), iso(x + 1.15, y + 1.15, 16), iso(x + 0.55, y + 1.15, 16)], "#3A2716");
    box(g, x + 0.45, y + 1.12, 0.12, 0.12, 6, 14, WOOD);
    box(g, x + 1.13, y + 1.12, 0.12, 0.12, 6, 14, WOOD);
    box(g, x + 0.4, y + 1.1, 0.95, 0.16, 19, 4, WOOD);
    box(g, x + 1.15, y + 1.2, 0.6, 0.55, 8, 9, WOOD);
    const full = b?.hold ? Math.min(1, b.gold / b.hold) : 0.5;
    if (full > 0.02) {
      const [cx, cy] = iso(x + 1.45, y + 1.47, 17);
      g.fillStyle = "#F7B924";
      g.beginPath();
      g.ellipse(cx, cy, 15, 5 + full * 9, 0, Math.PI, 0);
      g.ellipse(cx, cy, 15, 6, 0, 0, Math.PI);
      g.fill();
      g.fillStyle = "#FFE28A";
      for (let i = 0; i < 4; i++) g.fillRect(cx - 9 + i * 5, cy - 3 - ((i * 7) % 5) * full, 3, 2);
    }
  },
  vault(g, x, y, l) {
    const r = roofOf(l), h = 15 + l * 2;
    box(g, x + 0.12, y + 0.12, 1.76, 1.76, 0, 5, ["#D9B98A", "#B79263", "#9A774B"]);
    box(g, x + 0.3, y + 0.35, 1.4, 1.3, 5, h, WOOD);
    for (const a of [0.42, 1.38]) box(g, x + a, y + 1.62, 0.16, 0.06, 5, h, ["#FFD75E", "#E8A91C", "#C58708"]);
    box(g, x + 0.22, y + 0.27, 1.56, 1.46, 5 + h, 5, r);
    box(g, x + 0.4, y + 0.45, 1.2, 1.1, 10 + h, 6, r);
    poly(g, [iso(x + 0.88, y + 1.74, h - 3), iso(x + 1.12, y + 1.74, h - 3), iso(x + 1.12, y + 1.74, h + 9), iso(x + 0.88, y + 1.74, h + 9)], "#FFD75E");
  },
  hut(g, x, y) {
    // A felt tent, the builder's home.
    const [cx, cy] = iso(x + 1, y + 1);
    g.fillStyle = "#CDB892";
    g.beginPath();
    g.ellipse(cx, cy, 45, 22, 0, 0, 7);
    g.fill();
    g.fillStyle = "#F3EAD9";
    g.beginPath();
    g.moveTo(cx - 34, cy);
    g.lineTo(cx - 34, cy - 20);
    g.quadraticCurveTo(cx - 20, cy - 46, cx, cy - 47);
    g.quadraticCurveTo(cx + 20, cy - 46, cx + 34, cy - 20);
    g.lineTo(cx + 34, cy);
    g.ellipse(cx, cy, 34, 16, 0, 0, Math.PI);
    g.fill();
    g.fillStyle = "#D8CBB3";
    g.beginPath();
    g.moveTo(cx + 8, cy + 15.5);
    g.lineTo(cx + 8, cy - 46);
    g.quadraticCurveTo(cx + 24, cy - 42, cx + 34, cy - 20);
    g.lineTo(cx + 34, cy);
    g.quadraticCurveTo(cx + 30, cy + 12, cx + 8, cy + 15.5);
    g.fill();
    g.strokeStyle = "#C8452D";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx - 34, cy - 19);
    g.quadraticCurveTo(cx, cy - 2, cx + 34, cy - 19);
    g.stroke();
    g.fillStyle = "#8A4B22";
    g.beginPath();
    g.roundRect(cx - 16, cy - 10, 14, 24, [6, 6, 0, 0]);
    g.fill();
    g.fillStyle = "#8A6D49";
    g.beginPath();
    g.ellipse(cx, cy - 46, 7, 3, 0, 0, 7);
    g.fill();
  },
  tower(g, x, y, l, t) {
    const c = clay(l), h = 34 + l * 5;
    box(g, x + 0.3, y + 0.3, 1.4, 1.4, 0, 8, ["#D9B98A", "#B79263", "#9A774B"]);
    box(g, x + 0.5, y + 0.5, 1, 1, 8, h, c);
    band(g, x + 0.5, y + 0.5, 1, 1, 8 + h * 0.55, roofOf(l)[1]);
    box(g, x + 0.35, y + 0.35, 1.3, 1.3, 8 + h, 6, WOOD);
    for (const [a, b] of [[0.4, 0.4], [1.45, 0.4], [0.4, 1.45], [1.45, 1.45]]) box(g, x + a, y + b, 0.14, 0.14, 14 + h, 13, WOOD);
    roof(g, x + 0.28, y + 0.28, 1.44, 1.44, 27 + h, 20, roofOf(l));
    if (l > 2) flag(g, x + 1, y + 1, 45 + h, t, "#3BA7C9");
  },
  camp(g, x, y, l, t) {
    // An open training ground: a rail, two straw targets and a banner.
    box(g, x + 0.08, y + 0.08, 1.84, 1.84, 0, 4, ["#DDBF8C", "#B79263", "#9A774B"]);
    box(g, x + 0.2, y + 0.2, 1, 0.8, 4, 10 + l, WOOD);
    roof(g, x + 0.1, y + 0.1, 1.2, 1, 14 + l, 12 + l, roofOf(l));
    for (const [a, b] of [[1.55, 0.6], [0.6, 1.55]]) {
      const [cx, cy] = iso(x + a, y + b, 4);
      g.fillStyle = WOOD[2];
      g.fillRect(cx - 1.5, cy - 12, 3, 12);
      for (const [r, c] of [[9, "#F5EDDD"], [6, "#C8452D"], [2.6, "#F5EDDD"]]) {
        g.fillStyle = c;
        g.beginPath();
        g.arc(cx, cy - 18, r, 0, 7);
        g.fill();
      }
    }
    flag(g, x + 1.5, y + 1.5, 4, t, l < 3 ? "#E4572E" : l < 5 ? "#3BA7C9" : "#E9A23B");
  },
  wall(g, x, y, l) {
    const c = l < 2 ? WOOD : clay(l), h = 12 + l * 2.5;
    box(g, x + 0.04, y + 0.04, 0.92, 0.92, 0, h, c);
    box(g, x + 0.04, y + 0.04, 0.34, 0.34, h, 5, c);
    box(g, x + 0.62, y + 0.04, 0.34, 0.34, h, 5, c);
    box(g, x + 0.04, y + 0.62, 0.34, 0.34, h, 5, c);
    box(g, x + 0.62, y + 0.62, 0.34, 0.34, h, 5, c);
  },
};

export function drawBuilding(g, kind, x, y, size, level, t, info) {
  if (kind !== "wall") shadow(g, x, y, size);
  if (level > 0) DRAW[kind](g, x, y, level, t, info);
  else box(g, x + 0.1, y + 0.1, size - 0.2, size - 0.2, 0, 5, ["#D9B98A", "#B79263", "#9A774B"]);
}
/** Back-to-front order: a building is drawn after everything that stands behind it. */
export function depth(list) {
  const behind = (a, b) => a.x + a.size <= b.x || a.y + a.size <= b.y;
  const left = [...list].sort((a, b) => a.x + a.y - b.x - b.y), out = [];
  while (left.length) {
    let i = left.findIndex((b) => !left.some((a) => a !== b && behind(a, b) && !behind(b, a)));
    if (i < 0) i = 0;
    out.push(...left.splice(i, 1));
  }
  return out;
}
/** Wooden poles around something being built. */
export function scaffold(g, x, y, size, t) {
  const h = 20 + size * 8, a = 0.12, b = size - 0.22;
  for (const [px, py] of [[a, a], [b, a], [a, b], [b, b]]) box(g, x + px, y + py, 0.1, 0.1, 0, h, WOOD);
  g.strokeStyle = WOOD[0];
  g.lineWidth = 3;
  for (const z of [h * 0.5, h]) {
    g.beginPath();
    g.moveTo(...iso(x + a, y + b, z));
    g.lineTo(...iso(x + b, y + b, z));
    g.lineTo(...iso(x + b, y + a, z));
    g.stroke();
  }
  person(g, x + size * 0.5, y + size + 0.15, t, "#E4572E", true);
}
/** A villager in a doʻppi; works = swinging a hammer. */
export function person(g, x, y, t, colour, works) {
  const [px, py] = iso(x, y), hop = works ? 0 : Math.abs(Math.sin(t / 130)) * 2;
  g.fillStyle = "#2B4A2E33";
  g.beginPath();
  g.ellipse(px, py, 7, 3, 0, 0, 7);
  g.fill();
  g.fillStyle = colour;
  g.beginPath();
  g.roundRect(px - 5, py - 15 - hop, 10, 14, 4);
  g.fill();
  g.fillStyle = "#EFC199";
  g.beginPath();
  g.arc(px, py - 19 - hop, 5, 0, 7);
  g.fill();
  g.fillStyle = "#22313A";
  g.fillRect(px - 5, py - 25 - hop, 10, 4);
  g.fillStyle = "#fff";
  g.fillRect(px - 1, py - 24 - hop, 2, 2);
  if (works) {
    const a = -0.9 + Math.abs(Math.sin(t / 170)) * 1.2;
    g.save();
    g.translate(px + 5, py - 11);
    g.rotate(a);
    g.fillStyle = WOOD[1];
    g.fillRect(0, -1, 11, 2.4);
    g.fillStyle = "#6B7280";
    g.fillRect(9, -4, 4, 8);
    g.restore();
  }
}
function tree(g, x, y, r, blossom) {
  const [px, py] = iso(x, y);
  g.fillStyle = "#2B4A2E33";
  g.beginPath();
  g.ellipse(px + 3, py + 1, r, r / 2, 0, 0, 7);
  g.fill();
  g.fillStyle = "#7A4D22";
  g.fillRect(px - 2.5, py - r, 5, r);
  const c = blossom ? ["#E58FA6", "#F4B3C2", "#FBD5DD"] : ["#3E8E57", "#57A86C", "#7CC288"];
  [[0, -r * 1.5, r], [-r * 0.35, -r * 1.7, r * 0.75], [-r * 0.2, -r * 2, r * 0.45]].forEach(([dx, dy, q], i) => {
    g.fillStyle = c[i];
    g.beginPath();
    g.arc(px + dx, py + dy, q, 0, 7);
    g.fill();
  });
}
/** Ground, canal and trees never change, so they are drawn once. */
export function ground(n) {
  const k = 2, pad = 5, w = (n + pad * 2) * TW, h = (n + pad * 2) * TH + 80;
  const cv = document.createElement("canvas");
  cv.width = w * k;
  cv.height = h * k;
  const g = cv.getContext("2d");
  g.scale(k, k);
  g.translate(w / 2, pad * TH + 60);
  // Same picture on every visit: a tiny seeded generator.
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const E = pad - 0.6;
  box(g, -E, -E, n + E * 2, n + E * 2, -16, 16, ["#8CCB84", "#A97B4C", "#8C6238"]);
  box(g, -0.5, -0.5, n + 1, n + 1, 0, 1, ["#E2CFA0", "#C9B482", "#B49E6C"]);
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) poly(g, [iso(x, y, 1), iso(x + 1, y, 1), iso(x + 1, y + 1, 1), iso(x, y + 1, 1)], (x + y) % 2 ? "#A5D993" : "#9DD38C");
  // The ariq: a canal along one side.
  poly(g, [iso(-E, -2.4), iso(n + E, -2.4), iso(n + E, -1.5), iso(-E, -1.5)], "#D8C08A");
  poly(g, [iso(-E, -2.25), iso(n + E, -2.25), iso(n + E, -1.65), iso(-E, -1.65)], "#4FB3D1");
  const trees = [];
  for (let i = 0; i < 46; i++) {
    const side = i % 4, a = rnd() * (n + 6) - 3, b = 1.4 + rnd() * 2.4;
    const [x, y] = side === 0 ? [a, -2.9 - rnd()] : side === 1 ? [-b, Math.max(a, -1)] : side === 2 ? [a, n + b] : [n + b, Math.max(a, -1)];
    trees.push([x, y, 11 + rnd() * 6, rnd() < 0.3]);
  }
  trees.sort((p, q) => p[0] + p[1] - q[0] - q[1]).forEach((p) => tree(g, ...p));
  return { cv, x: -w / 2, y: -(pad * TH + 60), w, h };
}
/** Units, at screen point (px, py). swing 0…1 = in the middle of a strike. */
export function soldier(g, px, py, t, kind, swing = 0) {
  const hop = t ? Math.abs(Math.sin(t / 110)) * 3 : 0;
  g.fillStyle = "#2B4A2E44";
  g.beginPath();
  g.ellipse(px, py, kind === "ram" ? 12 : 7, kind === "ram" ? 5 : 3, 0, 0, 7);
  g.fill();
  g.save();
  g.translate(px + swing * 4, py - hop);
  const circle = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const block = (x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  if (kind === "ram") {
    for (const x of [-8, -4, 4, 8]) block(x - 1.5, -6, 3, 6, 1, "#4A3524");
    for (const [x, y, r] of [[-7, -11, 6], [0, -13, 7], [6, -11, 6], [-2, -8, 7]]) circle(x, y, r, "#F5EDDD");
    block(-8, -15, 14, 5, 2, "#C8452D");
    circle(12, -14, 5, "#5B4028");
    g.strokeStyle = "#D9A441";
    g.lineWidth = 2.6;
    g.beginPath();
    g.arc(11, -16, 4.5, 0.4, 5.4);
    g.stroke();
    circle(14, -15, 0.9, "#fff");
  } else {
    const archer = kind === "archer";
    block(-4, -5, 3, 5, 1, "#4A3524");
    block(1, -5, 3, 5, 1, "#4A3524");
    block(-5.5, -17, 11, 13, 4, archer ? "#2E8B57" : "#C8452D");
    block(-5.5, -10, 11, 2.4, 0, "#F2C14E");
    circle(0, -21, 5, "#EFC199");
    // A pointed felt hat for the archer, a round helmet for the fighter.
    g.fillStyle = archer ? "#F5EDDD" : "#8896A5";
    g.beginPath();
    if (archer) { g.moveTo(-6, -22); g.lineTo(0, -33); g.lineTo(6, -22); } else g.arc(0, -22, 5.6, Math.PI, 0);
    g.fill();
    if (archer) {
      g.strokeStyle = "#7A4D22";
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(5, -12, 8, -1.2, 1.2);
      g.stroke();
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(8, -19.5); g.lineTo(6 - swing * 5, -12); g.lineTo(8, -4.5);
      g.stroke();
    } else {
      circle(-6, -11, 4.6, "#7A4D22");
      circle(-6, -11, 1.8, "#F2C14E");
      g.translate(6, -11);
      g.rotate(-0.7 + swing * 1.7);
      // A wooden club: this is a contest, not a war.
      block(-1.2, -13, 2.6, 13, 1, "#96622F");
      block(-2.6, -17, 5.4, 7, 2.6, "#B9824A");
    }
  }
  g.restore();
}
