// A 10x4 cab-over truck as 3D line work, in millimetres.
// X from the front bumper back, Y up from the ground, Z across (minus is the near side in the film).
// The hoist, its well, the mudguards, the tarp roller and the fittings are drawn here too: the CAD files do not hold them.
//
// node truck.mjs truck.json
import { writeFileSync } from "node:fs";
const out = {};
let cur = "truck";
const TAU = Math.PI * 2;
const push = (cls, a, b) => (out[cur] ??= [[], [], []])[cls].push(a[0], a[1], a[2], b[0], b[1], b[2]);
const line = (pts, cls = 1, closed = false) => {
  for (let i = 0; i + 1 < pts.length; i++) push(cls, pts[i], pts[i + 1]);
  if (closed && pts.length > 2) push(cls, pts[pts.length - 1], pts[0]);
};
const box = (x0, x1, y0, y1, z0, z1, cls = 1) => {
  for (const [y, z] of [[y0, z0], [y0, z1], [y1, z0], [y1, z1]]) push(cls, [x0, y, z], [x1, y, z]);
  for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) push(cls, [x, y0, z], [x, y1, z]);
  for (const [x, y] of [[x0, y0], [x0, y1], [x1, y0], [x1, y1]]) push(cls, [x, y, z0], [x, y, z1]);
};
const on = (axis, c, u, v) => (axis === "z" ? [c[0] + u, c[1] + v, c[2]] : axis === "x" ? [c[0], c[1] + u, c[2] + v] : [c[0] + u, c[1], c[2] + v]);
const circ = (axis, c, r, cls = 1, n = 28, a0 = 0, a1 = TAU) => {
  const pts = [];
  const full = Math.abs(a1 - a0 - TAU) < 1e-6;
  for (let i = 0; i <= n - (full ? 1 : 0); i++) { const a = a0 + ((a1 - a0) * i) / n; pts.push(on(axis, c, Math.cos(a) * r, Math.sin(a) * r)); }
  line(pts, cls, full);
};
const along = (axis, c, d) => (axis === "z" ? [c[0], c[1], c[2] + d] : axis === "x" ? [c[0] + d, c[1], c[2]] : [c[0], c[1] + d, c[2]]);
// A cylinder: c is the centre of one end, len runs along the axis.
const cyl = (axis, c, len, r, { cls = 1, n = 24, gens = 4, rings = 0, gcls = 2, r2 = r } = {}) => {
  circ(axis, c, r, cls, n);
  circ(axis, along(axis, c, len), r2, cls, n);
  for (let i = 1; i <= rings; i++) circ(axis, along(axis, c, (len * i) / (rings + 1)), r + ((r2 - r) * i) / (rings + 1), gcls, n);
  for (let i = 0; i < gens; i++) { const a = (TAU * i) / gens + 0.4; push(gcls, on(axis, c, Math.cos(a) * r, Math.sin(a) * r), on(axis, along(axis, c, len), Math.cos(a) * r2, Math.sin(a) * r2)); }
};
// A tube between any two points.
const tube = (a, b, r, { cls = 1, n = 12, gens = 4 } = {}) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
  const w = d.map((v) => v / L);
  let u = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const dot = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  u = u.map((v, i) => v - dot * w[i]); const ul = Math.hypot(...u); u = u.map((v) => v / ul);
  const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  const ringAt = (p) => Array.from({ length: n }, (_, i) => { const t = (TAU * i) / n; return p.map((q, k) => q + r * (Math.cos(t) * u[k] + Math.sin(t) * v[k])); });
  const ra = ringAt(a), rb = ringAt(b);
  line(ra, cls, true); line(rb, cls, true);
  for (let i = 0; i < gens; i++) { const k = Math.round((n * i) / gens); push(cls, ra[k], rb[k]); }
};
const corners = (p, closed) => p.map((_, i) => {
  if (!closed && (i === 0 || i === p.length - 1)) return true;
  const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
  const t = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]));
  return Math.min(t, TAU - t) > 0.42;
});
// A side profile [x, y] carried across the truck from z0 to z1.
const prismZ = (p, z0, z1, { cls = 1, closed = true, jcls = cls, ends = true } = {}) => {
  if (ends) { line(p.map(([x, y]) => [x, y, z0]), cls, closed); line(p.map(([x, y]) => [x, y, z1]), cls, closed); }
  corners(p, closed).forEach((c, i) => c && push(jcls, [p[i][0], p[i][1], z0], [p[i][0], p[i][1], z1]));
};
// A cross-section [z, y] carried along the truck from x0 to x1.
const prismX = (p, x0, x1, { cls = 1, closed = true, jcls = cls } = {}) => {
  line(p.map(([z, y]) => [x0, y, z]), cls, closed); line(p.map(([z, y]) => [x1, y, z]), cls, closed);
  corners(p, closed).forEach((c, i) => c && push(jcls, [x0, p[i][1], p[i][0]], [x1, p[i][1], p[i][0]]));
};
const arc = (cx, cy, r, a0, a1, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
const rrect = (u0, u1, v0, v1, r, n = 5) => [...arc(u1 - r, v1 - r, r, 0, 90, n), ...arc(u0 + r, v1 - r, r, 90, 180, n), ...arc(u0 + r, v0 + r, r, 180, 270, n), ...arc(u1 - r, v0 + r, r, 270, 360, n)];
const both = (fn) => { fn(-1); fn(1); };
const steps = (a, b, by) => { const o = []; for (let v = a; v <= b + 1e-6; v += by) o.push(v); return o; };

const R = 535, AY = R; // tyre radius, axle height
const STEER = [1310, 3450], DRIVE = [6340, 7710, 9080];
const TOP = 1080, RAIL_H = 300; // chassis rail

function tyre(x, zc, w, detail) {
  const c = (z) => [x, AY, z];
  for (const s of [-1, 1]) {
    circ("z", c(zc + s * (w / 2 - 38)), R, 1, 36);
    circ("z", c(zc + s * (w / 2)), R - 34, 1, 36);
    circ("z", c(zc + s * (w / 2)), 300, 1, 30);
    if (detail) circ("z", c(zc + s * (w / 2)), 420, 2, 30);
  }
  circ("z", c(zc - w * 0.16), R, 2, 36); circ("z", c(zc + w * 0.16), R, 2, 36);
  if (detail) for (let i = 0; i < 30; i++) { const a = (TAU * i) / 30; push(2, [x + Math.cos(a) * R, AY + Math.sin(a) * R, zc - w / 2 + 38], [x + Math.cos(a + 0.07) * R, AY + Math.sin(a + 0.07) * R, zc + w / 2 - 38]); }
}
function rim(x, zf, s, dished) {
  // zf is the outer face of the wheel, s the side it faces.
  const c = (d) => [x, AY, zf + s * d];
  circ("z", c(-12), 286, 1, 30);
  if (dished) { // a drive wheel: the disc sits deep inside the rim, the hub stands out
    circ("z", c(-150), 250, 1, 28); circ("z", c(-150), 170, 2, 24);
    cyl("z", c(-150), s * 170, 150, { n: 20, gens: 5, r2: 120 }); circ("z", c(20), 70, 1, 14);
    for (let i = 0; i < 10; i++) { const a = (TAU * i) / 10; circ("z", [x + Math.cos(a) * 205, AY + Math.sin(a) * 205, zf + s * -150], 15, 2, 6); }
    for (let i = 0; i < 5; i++) { const a = (TAU * i) / 5 + 0.3; push(2, [x + Math.cos(a) * 250, AY + Math.sin(a) * 250, zf + s * -150], [x + Math.cos(a) * 286, AY + Math.sin(a) * 286, zf + s * -12]); }
  } else { // a steer wheel: the disc bulges out
    circ("z", c(10), 255, 1, 28); circ("z", c(55), 200, 1, 24); circ("z", c(70), 120, 1, 18);
    cyl("z", c(70), s * 60, 95, { n: 16, gens: 4, r2: 80 });
    for (let i = 0; i < 10; i++) { const a = (TAU * i) / 10; circ("z", [x + Math.cos(a) * 168, AY + Math.sin(a) * 168, zf + s * 62], 15, 2, 6); circ("z", [x + Math.cos(a + 0.31) * 228, AY + Math.sin(a + 0.31) * 228, zf + s * 30], 24, 2, 8); }
  }
  cyl("z", c(-330), s * 200, 208, { cls: 2, n: 20, gens: 0 }); // brake drum
}

// ---------- chassis ----------
cur = "truck";
both((s) => {
  // C-section rail, open to the inside
  const zo = s * 380, zi = s * 292;
  prismX([[zi, TOP], [zo, TOP], [zo, TOP - RAIL_H], [zi, TOP - RAIL_H]], 240, 10030, { closed: false });
  prismX([[zi, TOP - 9], [zo - s * 9, TOP - 9], [zo - s * 9, TOP - RAIL_H + 9], [zi, TOP - RAIL_H + 9]], 240, 10030, { cls: 2, closed: false });
  for (const x of steps(2500, 9900, 185)) { circ("x", [x, TOP - 60, zo], 9, 2, 6); circ("x", [x, TOP - RAIL_H + 60, zo], 9, 2, 6); }
});
for (const x of [330, 2380, 2900, 4500, 5650, 7020, 8390, 9740]) { box(x, x + 110, TOP - RAIL_H + 30, TOP - 30, -292, 292, 2); line([[x, TOP - 30, -292], [x + 110, TOP - RAIL_H + 30, 292]], 2); }
box(9990, 10040, TOP - RAIL_H, TOP, -380, 380); // rear closing member

// ---------- wheels and axles ----------
for (const x of STEER) both((s) => {
  tyre(x, s * 1055, 385, true); rim(x, s * 1247, s, false);
  // leaf spring, hangers and shock
  for (let i = 0; i < 4; i++) line(arc(x, 1620 - i * 26, 1000 + 0, 270 - 36 + i * 4, 270 + 36 - i * 4, 10).map(([u, v]) => [u, v - 20, s * 420]), i ? 2 : 1);
  for (let i = 0; i < 2; i++) line(arc(x, 1620, 1000, 234, 306, 10).map(([u, v]) => [u, v - 20, s * (385 + i * 70)]), 2);
  box(x - 640, x - 560, 700, 800, s * 380, s * 460, 2); box(x + 560, x + 640, 690, 800, s * 380, s * 460, 2);
  box(x - 70, x + 70, 540, 640, s * 370, s * 470, 2);
  tube([x + 190, 520, s * 470], [x + 300, 1010, s * 400], 34, { cls: 2, n: 8 });
  // stub axle, kingpin and steering arm
  tube([x, AY - 90, s * 880], [x, AY + 90, s * 860], 32, { n: 8 }); tube([x, AY, s * 880], [x, AY, s * 1050], 52, { n: 10 });
  line([[x + 60, AY - 60, s * 860], [x + 280, AY - 70, s * 800]], 1);
});
for (const x of STEER) {
  // I-beam axle, dropped in the middle, and the tie rod
  prismZ([[x - 45, 470], [x + 45, 470], [x + 45, 560], [x - 45, 560]], -640, 640);
  both((s) => { line([[x - 45, 470, s * 640], [x - 40, 500, s * 870]]); line([[x + 45, 560, s * 640], [x + 40, 590, s * 870]]); line([[x - 45, 560, s * 640], [x - 40, 590, s * 870]]); line([[x + 45, 470, s * 640], [x + 40, 500, s * 870]]); });
  tube([x + 280, AY - 70, -800], [x + 280, AY - 70, 800], 22, { cls: 2, n: 6, gens: 2 });
}
tube([1310 + 120, AY + 40, 840], [760, 760, 470], 20, { cls: 2, n: 6, gens: 2 }); // drag link
tube([1310 + 120, AY + 60, 840], [3450 - 120, AY + 60, 840], 18, { cls: 2, n: 6, gens: 2 }); // second steer link
box(640, 860, 720, 960, 400, 540); cyl("z", [750, 760, 540], 60, 60, { n: 12, gens: 3 }); // steering box
DRIVE.forEach((x, k) => {
  both((s) => {
    tyre(x, s * 1092, 315, true); tyre(x, s * 742, 315, false); rim(x, s * 1249, s, true);
    cyl("z", [x, AY, s * 250], s * 330, 82, { n: 14, gens: 3 });
    // air bags, trailing arm and hanger
    cyl("y", [x + 330, 610, s * 400], 170, 135, { n: 16, gens: 4, rings: 2 }); box(x + 190, x + 470, 780, 800, s * 290, s * 520, 2);
    line([[x - 520, 730, s * 370], [x - 60, 600, s * 370], [x + 470, 600, s * 370], [x + 470, 560, s * 370], [x - 60, 500, s * 370], [x - 520, 690, s * 370]], 1, true);
    line([[x - 520, 730, s * 450], [x - 60, 600, s * 450], [x + 470, 600, s * 450], [x + 470, 560, s * 450], [x - 60, 500, s * 450], [x - 520, 690, s * 450]], 1, true);
    prismZ([[x - 600, TOP - RAIL_H], [x - 440, TOP - RAIL_H], [x - 470, 660], [x - 570, 660]], s * 380, s * 470, { cls: 2 });
    tube([x - 190, 540, s * 500], [x - 130, 1000, s * 420], 34, { cls: 2, n: 8 });
  });
  if (k < 2) { // driven axle: differential housing with its nose
    circ("z", [x, AY, 0], 262, 1, 26); circ("x", [x, AY, 0], 262, 1, 26); circ("y", [x, AY, 0], 262, 2, 26);
    circ("x", [x + 60, AY, 0], 250, 2, 24); circ("x", [x - 60, AY, 0], 250, 2, 24);
    cyl("x", [x - 262, AY + 20, 0], -150, 120, { n: 14, gens: 4, r2: 85 });
    for (let i = 0; i < 12; i++) { const a = (TAU * i) / 12; circ("x", [x + 262 * 0.38, AY + Math.cos(a) * 225, Math.sin(a) * 225], 11, 2, 5); }
  } else { cyl("z", [x, AY, -250], 500, 82, { n: 14, gens: 3 }); box(x - 40, x + 40, AY - 110, AY + 110, -60, 60, 2); }
  // torque rods
  both((s) => tube([x - 40, AY + 240, s * 60], [x - 620, TOP - 60, s * 290], 26, { cls: 2, n: 6, gens: 2 }));
});

// ---------- engine, gearbox and driveline ----------
const EY = 60; // engine sits between the rails, under the cab
box(600, 1640, 700 + EY, 1230 + EY, -290, 250); // block
prismZ([[600, 1230 + EY], [1640, 1230 + EY], [1640, 1390 + EY], [600, 1390 + EY]], -270, 230); // head
prismZ([[620, 1390 + EY], [640, 1480 + EY], [1600, 1480 + EY], [1620, 1390 + EY]], -200, 160, { closed: false }); // rocker cover
for (const x of steps(700, 1540, 168)) {
  circ("y", [x, 1480 + EY, -20], 62, 2, 14); circ("y", [x, 1480 + EY, -20], 22, 1, 8); line([[x, 1480 + EY, -20], [x, 1560 + EY, -20]], 2);
  box(x - 60, x + 60, 1250 + EY, 1370 + EY, 230, 330, 2); // exhaust ports
  line([[x - 84, 700 + EY, -290], [x - 84, 1230 + EY, -290]], 2); line([[x - 84, 700 + EY, 250], [x - 84, 1230 + EY, 250]], 2);
  for (const z of [-290, 250]) circ("z", [x, 960 + EY, z], 66, 2, 14); // cylinder bores seen through the block
}
tube([640, 1310 + EY, 330], [1600, 1310 + EY, 330], 55, { n: 10 }); // exhaust manifold
tube([640, 1330 + EY, -330], [1600, 1330 + EY, -330], 60, { n: 10, cls: 2 }); // intake manifold
prismZ([[680, 700 + EY], [720, 470 + EY], [1380, 470 + EY], [1560, 560 + EY], [1640, 700 + EY]], -240, 200, { closed: false }); // sump
cyl("z", [1180, 1010 + EY, -290], -150, 62, { n: 12, gens: 3 }); cyl("z", [1380, 1010 + EY, -290], -170, 55, { n: 12, gens: 3 }); // oil filters
cyl("x", [1250, 820 + EY, -350], 330, 72, { n: 12, gens: 3 }); // starter
// turbocharger and its pipes
cyl("x", [1040, 1330 + EY, 420], 110, 130, { n: 16, gens: 4 }); cyl("x", [1150, 1330 + EY, 420], 120, 105, { n: 16, gens: 4 });
circ("x", [1040, 1330 + EY, 420], 60, 1, 10);
line([[1270, 1330 + EY, 420], [1500, 1300 + EY, 520], [1900, 1000, 560], [2150, 800, 560]], 1);
line([[1270, 1250 + EY, 420], [1500, 1220 + EY, 520], [1900, 920, 560], [2150, 720, 560]], 1);
line([[1000, 1400 + EY, 420], [520, 1450 + EY, 300], [360, 1400, 200]], 2); line([[1000, 1300 + EY, 480], [520, 1350 + EY, 380], [360, 1300, 280]], 2);
// accessory drive at the front
circ("x", [590, 820 + EY, -20], 150, 1, 20); circ("x", [590, 820 + EY, -20], 60, 1, 10);
circ("x", [590, 1150 + EY, -20], 95, 1, 16); circ("x", [590, 1260 + EY, 190], 62, 1, 12); circ("x", [590, 1040 + EY, -220], 70, 1, 12);
line([[590, 970 + EY, -20 - 150], [590, 1040 + EY - 70, -220 - 10], [590, 1040 + EY + 70, -220]], 2); line([[590, 820 + EY + 150, 0], [590, 1260 + EY, 250], [590, 1260 + EY + 62, 190]], 2);
cyl("x", [600, 1260 + EY, 190], 200, 80, { n: 12, gens: 3 }); // alternator
cyl("x", [600, 1040 + EY, -220], 260, 85, { n: 12, gens: 3 }); // air conditioning compressor
// fan, shroud and cooling pack
circ("x", [470, 1150 + EY, -20], 390, 1, 30); circ("x", [520, 1150 + EY, -20], 400, 2, 30); circ("x", [470, 1150 + EY, -20], 110, 1, 14);
for (let i = 0; i < 9; i++) { const a = (TAU * i) / 9; line([[470, 1150 + EY + Math.cos(a) * 110, -20 + Math.sin(a) * 110], [440, 1150 + EY + Math.cos(a + 0.35) * 385, -20 + Math.sin(a + 0.35) * 385], [500, 1150 + EY + Math.cos(a + 0.6) * 385, -20 + Math.sin(a + 0.6) * 385], [470, 1150 + EY + Math.cos(a + 0.5) * 110, -20 + Math.sin(a + 0.5) * 110]], 2); }
box(250, 370, 640, 1640, -470, 430); box(180, 240, 760, 1560, -430, 390, 2); box(120, 170, 900, 1450, -380, 340, 2);
for (const y of steps(680, 1620, 47)) line([[250, y, -470], [250, y, 430]], 2);
for (const z of steps(-380, 340, 90)) line([[250, 640, z], [250, 1640, z]], 2);
box(280, 360, 1640, 1760, -300, 100, 2); // header tank
// flywheel housing and gearbox
cyl("x", [1640, 900 + EY, -20], 160, 330, { n: 24, gens: 6, r2: 300 });
cyl("x", [1800, 900 + EY, -20], 520, 265, { n: 20, gens: 8, rings: 3, r2: 245 });
cyl("x", [2320, 900 + EY, -20], 250, 215, { n: 18, gens: 6, rings: 1, r2: 170 });
circ("x", [2570, 900 + EY, -20], 95, 1, 12);
box(1880, 2240, 1150 + EY, 1250 + EY, -140, 100, 2); // gear selector housing
box(2000, 2260, 660, 820, -330, -230, 2); // oil cooler
// power take-off and hydraulic pump for the hoist
cyl("x", [2320, 1020, 230], 170, 80, { n: 12, gens: 3 }); cyl("x", [2490, 1020, 230], 150, 62, { n: 12, gens: 3 });
line([[2640, 1020, 230], [2800, 900, 200], [3300, 880, 120], [3440, 1040, 60]], 1); line([[2640, 990, 260], [2800, 870, 240], [3320, 850, 160]], 2);
// propeller shafts with their joints and the centre bearing
const shaft = (a, b, r = 58) => { tube(a, b, r, { n: 12, gens: 4 }); for (const p of [a, b]) { circ("z", p, r + 28, 1, 10); circ("y", p, r + 28, 2, 10); } };
shaft([2590, 955, -20], [4420, 760, 0]); shaft([4520, 750, 0], [6340 - 420, AY + 22, 0]);
box(4420, 4520, 650, 860, -110, 110); line([[4420, 860, -110], [4420, TOP - RAIL_H, -292]], 2); line([[4420, 860, 110], [4420, TOP - RAIL_H, 292]], 2);
shaft([6340 + 262, AY + 60, 0], [7710 - 420, AY + 22, 0], 50);

// ---------- tanks and boxes on the chassis ----------
// fuel tank, near side
prismX(rrect(-1235, -470, 420, 1040, 150, 5), 4080, 5560, { jcls: 2 });
for (const x of [4330, 5310]) line(rrect(-1243, -462, 412, 1048, 154, 5).map(([z, y]) => [x, y, z]), 1, true);
cyl("y", [4250, 1040, -850], 40, 55, { n: 10, gens: 0 });
box(4080, 5560, 300, 400, -1230, -900, 2); // step under the tank
// far side: AdBlue tank, battery box and exhaust treatment box
prismX(rrect(470, 1235, 420, 1040, 120, 4), 4080, 4620, { jcls: 2 });
box(4700, 5560, 420, 1040, 470, 1235); for (const y of steps(520, 940, 105)) line([[4700, y, 1235], [5560, y, 1235]], 2);
cyl("x", [4760, 730, 850], 740, 250, { cls: 2, n: 18, gens: 4, rings: 2 });
line([[2150, 760, 560], [3000, 700, 700], [4700, 730, 850]], 1); line([[2150, 680, 560], [3000, 620, 700], [4700, 650, 850]], 2);
// air tanks between the axles
for (const [x0, z] of [[2620, -600], [2620, -900], [5720, -620], [5720, 620]]) cyl("x", [x0, 620, z], 560, 125, { n: 14, gens: 3 });
// second steer mudguards
both((s) => { prismZ(arc(3450, AY, 640, 8, 172, 14), s * 860, s * 1250, { closed: false, jcls: 2 }); prismZ(arc(3450, AY, 610, 8, 172, 14), s * 860, s * 1250, { cls: 2, closed: false, ends: true, jcls: 2 }); box(3450 + 600, 3450 + 640, 330, 640, s * 880, s * 1250, 2); });

// ---------- behind the cab ----------
cyl("y", [2420, 1080, -900], 2180, 95, { n: 14, gens: 4, rings: 5 }); cyl("y", [2420, 3260, -900], 130, 70, { n: 12, gens: 3 }); // exhaust stack
cyl("y", [2420, 1500, -900], 1300, 140, { cls: 2, n: 14, gens: 8, rings: 8 }); // heat shield
box(2330, 2500, 1500, 3050, 760, 1040); cyl("y", [2415, 3050, 900], 260, 120, { n: 14, gens: 4, rings: 1 }); circ("y", [2415, 3310, 900], 170, 1, 14); // air intake
line([[2415, 1500, 900], [2300, 1300, 700], [1400, 1560, 420]], 2);
line([[2400, 1120, 0], [2600, 1000, 200]], 2);

// ---------- cab ----------
const CW = 1235, FR = 240; // half width, and the radius of the front corners seen from above
const pull = (z) => { const d = Math.abs(z) - (CW - FR); return d <= 0 ? 0 : FR - Math.sqrt(Math.max(0, FR * FR - d * d)); };
const ZS = [-CW, -CW + 22, -CW + 75, -CW + 150, -CW + FR, CW - FR, CW - 150, CW - 75, CW - 22, CW];
// A side profile carried across the cab, with the front pulled back round the corners.
const loft = (p, { cls = 1, jcls = 1, closed = true, reach = 420, inset = 0 } = {}) => {
  const at = ([x, y], z) => [x + pull(z) * Math.max(0, Math.min(1, (reach - x) / (reach - 60))), y, z < 0 ? z + inset : z - inset];
  for (const z of [-CW, CW]) line(p.map((q) => at(q, z)), cls, closed);
  for (const z of [-CW + FR, CW - FR]) line(p.filter(([x]) => x < reach).map((q) => at(q, z)), 2);
  corners(p, closed).forEach((c, i) => c && line(ZS.map((z) => at(p[i], z)), jcls));
};
// The cab is shaped as a Scania day cab: upright front, deep slatted grille that narrows
// towards the bumper, lamps set low in a heavy bumper, corner air deflectors and a stepped side window.
const side = [[60, 900], [45, 1500], [55, 1950], [250, 2950], [300, 3080], [400, 3180], [560, 3235], [800, 3250], [2200, 3250], [2280, 3215], [2300, 3140], [2300, 1000], [1770, 1000], ...arc(1310, AY, 655, 45, 135, 10), [850, 1000], [250, 900]];
loft(side, { cls: 0 });
for (const q of [[300, 3080], [400, 3180], [560, 3235]]) line(ZS.map((z) => [q[0] + pull(z) * 0.4, q[1], z]), 2);
// roof: side rounding and hatch
both((s) => line([[560, 3235, s * (CW - 120)], [800, 3250, s * (CW - 120)], [2200, 3250, s * (CW - 120)], [2280, 3215, s * (CW - 120)]], 2));
box(1050, 1700, 3250, 3285, -360, 360, 2); line([[1050, 3285, -360], [1700, 3285, 360]], 2);
// windscreen, wipers and sun visor
const WZ = CW - 140;
const fx = (y) => (y < 1500 ? 60 - (15 * (y - 900)) / 600 : y < 1950 ? 45 + (10 * (y - 1500)) / 450 : 55 + 0.195 * (y - 1950)) - 4;
line([[fx(2010), 2010, -WZ], [fx(2010), 2010, WZ], [fx(2885), 2885, WZ - 30], [fx(2885), 2885, -WZ + 30]], 1, true);
line([[fx(2045), 2045, -WZ + 34], [fx(2045), 2045, WZ - 34], [fx(2850), 2850, WZ - 62], [fx(2850), 2850, -WZ + 62]], 2, true);
both((s) => { line([[fx(2010), 2010, s * WZ], [150, 2000, s * CW], [330, 1985, s * (CW + 2)]], 2); line([[fx(2885), 2885, s * (WZ - 30)], [320, 2900, s * CW]], 2); });
both((s) => { line([[fx(2025), 2025, s * 380], [fx(2400), 2400, s * 380 - 640]], 1); line([[fx(2025), 2025, s * 380 + 40], [fx(2400), 2400, s * 380 - 600]], 2); });
loft([[255, 2960], [40, 2890], [30, 2945], [330, 3110]], { reach: 700, inset: 30, jcls: 1 });
// front: the name panel above, then the grille's heavy slats, narrowing towards the bumper
const hw = (y) => 730 + (190 * (y - 1000)) / 900;
const across = (y, cls, d = 0) => line([[fx(y) + d, y, -hw(y)], [fx(y) + d, y, hw(y)]], cls);
line([[fx(1000), 1000, -hw(1000)], [fx(1900), 1900, -hw(1900)], [fx(1900), 1900, hw(1900)], [fx(1000), 1000, hw(1000)]], 1, true);
across(1630, 1); across(1660, 2);
// the maker's name across the panel, as on the truck itself; it reads left to right from the front.
// It is kept as its own group so the page can leave it out once the front has turned away.
cur = "name";
line([[fx(1750), 1750, -470], [fx(1750), 1750, 470], [fx(1872), 1872, 470], [fx(1872), 1872, -470]], 2, true);
const GLYPH = {
  S: [[[1, 0.84], [0.8, 1], [0.2, 1], [0, 0.84], [0, 0.62], [0.2, 0.5], [0.8, 0.5], [1, 0.38], [1, 0.16], [0.8, 0], [0.2, 0], [0, 0.16]]],
  C: [[[1, 0.8], [0.8, 1], [0.2, 1], [0, 0.8], [0, 0.2], [0.2, 0], [0.8, 0], [1, 0.2]]],
  A: [[[0, 0], [0.5, 1], [1, 0]], [[0.19, 0.36], [0.81, 0.36]]],
  N: [[[0, 0], [0, 1], [1, 0], [1, 1]]],
  I: [[[0.5, 0], [0.5, 1]]],
};
[..."SCANIA"].forEach((ch, i) => {
  const z0 = 425 - i * 150; // the letter's left edge, seen from the front
  for (const stroke of GLYPH[ch]) line(stroke.map(([u, v]) => { const y = 1764 + v * 94; return [fx(y) - 3, y, z0 - u * 100]; }), 1);
});
cur = "truck";
circ("x", [fx(1695) - 2, 1695, 0], 44, 1, 16); circ("x", [fx(1695) - 2, 1695, 0], 30, 2, 12); // roundel
for (const y of [1030, 1150, 1270, 1390, 1510]) {
  across(y, 1); across(y + 78, 1); across(y + 10, 2, 46); across(y + 68, 2, 46);
  both((s) => { line([[fx(y), y, s * hw(y)], [fx(y + 78), y + 78, s * hw(y + 78)]], 1); line([[fx(y), y, s * hw(y)], [fx(y) + 46, y + 10, s * (hw(y) - 14)]], 2); line([[fx(y + 78), y + 78, s * hw(y + 78)], [fx(y) + 46, y + 68, s * (hw(y + 78) - 14)]], 2); });
}
for (const z of [-360, 0, 360]) line([[fx(1030) + 46, 1030, z], [fx(1600) + 46, 1600, z]], 2);
both((s) => {
  // corner air deflectors: an upright vane standing off each front corner
  const zv = s * (CW + 26);
  line([[150, 1080, zv], [120, 1930, zv], [300, 1940, zv], [330, 1080, zv]], 1, true);
  line([[150, 1080, zv], [fx(1080) + 8, 1080, s * (hw(1080) + 150)]], 2); line([[120, 1930, zv], [fx(1930) + 8, 1930, s * (hw(1900) + 60)]], 2);
  line([[fx(1080), 1080, s * hw(1080)], [fx(1080) + 8, 1080, s * (hw(1080) + 150)], [fx(1930) + 8, 1930, s * (hw(1900) + 60)], [fx(1900), 1900, s * hw(1900)]], 2);
  box(70, 110, 1960, 2000, s * (WZ - 60), s * (WZ + 40), 2);
});
// bumper: heavy and square, standing forward, with the tow pin in the middle
loft([[-110, 420], [-110, 830], [-40, 900], [250, 900], [290, 400], [-60, 400]], { cls: 0, reach: 600 });
line([[-110, 640, -WZ], [-110, 640, WZ]], 2);
box(-150, -110, 520, 760, -150, 150); cyl("y", [-130, 500, 0], 280, 26, { n: 8, gens: 2 }); line([[-150, 640, -150], [-150, 640, 150]], 2);
line([[-110, 440, -620], [-110, 440, 620], [-110, 600, 620], [-110, 600, -620]], 2, true);
for (const z of steps(-465, 465, 155)) line([[-110, 440, z], [-110, 600, z]], 2);
both((s) => {
  // lamps: an angular unit low in each corner, with the fog lamp under it
  const lamp = [[-112, 690, s * 660], [-112, 830, s * 660], [-70, 850, s * 1030], [70, 840, s * 1200], [70, 720, s * 1200], [-70, 700, s * 1030]];
  line(lamp, 1, true); line(lamp.map(([x, y, z]) => [x, y < 760 ? y + 22 : y - 22, z - s * 24]), 2, true);
  circ("x", [-112, 765, s * 760], 52, 1, 12); circ("x", [-112, 765, s * 885], 52, 1, 12); circ("x", [-66, 770, s * 1050], 42, 2, 10);
  line([[-112, 450, s * 680], [-112, 600, s * 680], [-70, 600, s * 1040], [-70, 450, s * 1040]], 2, true); circ("x", [-112, 525, s * 850], 44, 2, 10);
  // steps into the cab, ahead of the front wheel
  line([[300, 900, s * 1240], [300, 430, s * 1240], [820, 430, s * 1240], [850, 1000, s * 1240]], 1);
  box(330, 800, 470, 520, s * 1020, s * 1240); box(360, 800, 720, 770, s * 1060, s * 1240);
  for (const x of steps(370, 770, 80)) { line([[x, 520, s * 1040], [x, 520, s * 1240]], 2); line([[x, 770, s * 1070], [x, 770, s * 1240]], 2); }
  // door, the stepped side glass, handle and grab rails
  const z = s * (CW + 2);
  const door = [[450, 1010], [410, 1930], [575, 2960], [660, 3030], [1730, 3045], [1730, 1220], ...arc(1310, AY, 700, 50, 137, 9), [800, 1010]];
  line(door.map(([x, y]) => [x, y, z]), 1, true);
  line([[485, 1975], [640, 2900], [700, 2950], [1655, 2960], [1655, 2170], [1060, 2170], [940, 1975]].map(([x, y]) => [x, y, z]), 1, true);
  line([[522, 2006], [662, 2878], [712, 2920], [1625, 2930], [1625, 2200], [1074, 2200], [954, 2006]].map(([x, y]) => [x, y, z]), 2, true);
  line([[1010, 2200, z], [1040, 2925, z]], 2);
  // the shoulder line steps up with the glass and runs to the back of the cab; a second crease rises below it
  line([[330, 1940, z], [940, 1940, z], [1060, 2135, z], [2300, 2135, z]], 1);
  line([[330, 1330, z], [1730, 1560, z], [2300, 1600, z]], 2); line([[440, 1450, z], [1730, 1640, z]], 2);
  line(rrect(1555, 1690, 1690, 1900, 30, 3).map(([x, y]) => [x, y, z]), 1, true); box(1590, 1655, 1730, 1860, z, z + s * 26, 2);
  tube([340, 1250, z + s * 34], [330, 1900, z + s * 34], 16, { cls: 2, n: 6, gens: 2 }); tube([1810, 1300, z + s * 34], [1810, 2100, z + s * 34], 16, { cls: 2, n: 6, gens: 2 });
  line([[1810, 2190], [1810, 2940], [2190, 2945], [2190, 2190]].map(([x, y]) => [x, y, z]), 1, true); // rear quarter glass
  line([[1770, 1000, z], [1790, 1560, z]], 2);
  line(arc(1310, AY, 655, 45, 135, 10).map(([x, y]) => [x, y, s * 860]), 2); // inner wheel arch
  // squared wheel arch flare
  const flare = [[800, 1000], [860, 1150], [1000, 1250], [1620, 1250], [1760, 1150], [1820, 1000]];
  line(flare.map(([x, y]) => [x, y, s * (CW + 36)]), 1); flare.forEach(([x, y], i) => i % 5 === 0 || line([[x, y, s * (CW + 36)], [x, y - 30, s * CW]], 2));
  // mirrors: one tall housing on two arms, with the kerb mirror at the corner
  tube([330, 2860, s * CW], [250, 2880, s * 1480], 16, { n: 6, gens: 2 }); tube([200, 2030, s * CW], [240, 2050, s * 1480], 16, { n: 6, gens: 2 });
  prismZ(rrect(180, 310, 2060, 2870, 50, 3), s * 1410, s * 1580, { jcls: 2 });
  line(rrect(196, 296, 2380, 2850, 36, 3).map(([x, y]) => [x + 62, y, s * 1495]), 2, true); line(rrect(196, 296, 2080, 2350, 36, 3).map(([x, y]) => [x + 62, y, s * 1495]), 2, true);
  tube([80, 2010, s * 1060], [-130, 2300, s * 1150], 14, { cls: 2, n: 6, gens: 2 }); circ("x", [-135, 2310, s * 1150], 95, 1, 12); circ("x", [-120, 2310, s * 1150], 80, 2, 12);
  // cab mounts
  cyl("y", [2200, TOP, s * 340], 180, 60, { cls: 2, n: 10, gens: 3, rings: 2 }); box(260, 420, TOP - 60, TOP + 120, s * 300, s * 420, 2);
});
// inside the cab: floor, engine tunnel, dash, wheel and seats
line([[330, 1560, -CW], [2300, 1560, -CW]], 2); line([[330, 1560, CW], [2300, 1560, CW]], 2);
prismZ([[420, 1560], [520, 1760], [1700, 1760], [1800, 1560]], -420, 380, { cls: 2, closed: false });
prismZ([[150, 1940], [300, 2080], [560, 2060], [620, 1900], [520, 1600]], -CW + 240, CW - 240, { closed: false, jcls: 2 });
box(330, 520, 1980, 2090, 300, 800, 2); // instrument binnacle
const wheelC = [760, 2010, 560];
{ const n = 20, r = 225, t = 0.42, pts = [], pts2 = []; for (let i = 0; i < n; i++) { const a = (TAU * i) / n; const u = Math.cos(a) * r, v = Math.sin(a) * r; pts.push([wheelC[0] + v * Math.sin(t), wheelC[1] + v * Math.cos(t), wheelC[2] + u]); pts2.push([wheelC[0] + v * 0.82 * Math.sin(t) - 12, wheelC[1] + v * 0.82 * Math.cos(t) + 6, wheelC[2] + u * 0.82]); } line(pts, 1, true); line(pts2, 2, true); line([pts[0], wheelC, pts[10]], 2); line([wheelC, pts[15]], 2); }
tube(wheelC, [560, 1620, 560], 30, { cls: 2, n: 6, gens: 2 });
for (const zc of [560, -560]) {
  box(980, 1480, 1790, 1900, zc - 250, zc + 250); prismZ([[1440, 1900], [1560, 2620], [1680, 2600], [1560, 1880]], zc - 240, zc + 240, { jcls: 2 });
  box(1560, 1680, 2660, 2860, zc - 130, zc + 130, 2); box(1080, 1400, 1560, 1790, zc - 170, zc + 170, 2);
  line([[1040, 1900, zc - 250], [1040, 2080, zc - 250], [1420, 2080, zc - 250]], 2);
}
box(2260, 2290, 1600, 3100, -1100, 1100, 2); // back wall panel

// ---------- rear of the chassis ----------
box(9960, 10040, 800, 960, -1200, 1200); both((s) => { box(10040, 10070, 810, 950, s * 760, s * 1190); for (const z of [840, 960, 1080]) circ("x", [10070, 880, s * z], 48, 2, 10); });
prismZ(rrect(9950, 10060, 430, 540, 20, 2), -1180, 1180, { jcls: 2 }); both((s) => line([[9990, 540, s * 340], [9990, TOP - RAIL_H, s * 340]], 1));
line([[10042, 820, -260], [10042, 940, -260], [10042, 940, 260], [10042, 820, 260]], 2, true);

// ---------- the hoist, standing in its well at the front of the body ----------
cur = "hoist";
const HX = 3446, FLOOR = 1389;
box(HX - 130, HX + 130, 1100, 1180, -300, 300); // cradle on the hoist cross member
both((s) => { prismZ([[HX - 110, 1180], [HX + 110, 1180], [HX + 60, 1330], [HX - 60, 1330]], s * 150, s * 190); cyl("z", [HX, 1270, s * 120], s * 110, 38, { n: 10, gens: 2 }); });
cyl("y", [HX, 1210, 0], 1310, 122, { n: 22, gens: 6, rings: 2 });
cyl("y", [HX, 2520, 0], 70, 104, { n: 20, gens: 4 }); cyl("y", [HX, 2590, 0], 62, 88, { n: 18, gens: 4 }); cyl("y", [HX, 2652, 0], 56, 72, { n: 16, gens: 4 });
circ("y", [HX, 2520, 0], 130, 1, 22); circ("y", [HX, 2590, 0], 110, 2, 20); circ("y", [HX, 2652, 0], 94, 2, 18);
cyl("z", [HX, 2760, -110], 220, 58, { n: 14, gens: 3 }); circ("z", [HX, 2760, -110], 28, 2, 8); circ("z", [HX, 2760, 110], 28, 2, 8);
both((s) => prismZ([[HX - 90, 2700], [HX + 90, 2700], [HX + 60, 2850], [HX - 60, 2850]], s * 120, s * 150));
line([[HX + 122, 1290, 60], [HX + 220, 1240, 60], [HX + 220, 1120, 60]], 2); cyl("x", [HX + 122, 1290, 60], 40, 22, { cls: 2, n: 6, gens: 0 });

// ---------- the well in the body, and the fittings the CAD files leave out ----------
cur = "well";
box(3016, 3790, FLOOR, 2900, -330, 330, 1); line([[3790, 2900, -330], [3900, FLOOR, -330]], 2); line([[3790, 2900, 330], [3900, FLOOR, 330]], 2); line([[3900, FLOOR, -330], [3900, FLOOR, 330]], 2);

cur = "guards";
both((s) => {
  const z0 = s * 560, z1 = s * 1250;
  const p = [...arc(DRIVE[0], AY + 20, 640, 178, 100, 6), ...arc(DRIVE[2], AY + 20, 640, 80, 2, 6)];
  prismZ(p, z0, z1, { closed: false, jcls: 2 }); prismZ(p.map(([x, y]) => [x, y - 26]), z0, z1, { cls: 2, closed: false, jcls: 2 });
  for (const x of [DRIVE[0], DRIVE[1], DRIVE[2]]) tube([x, 1160, s * 380], [x, 1160, z1], 22, { cls: 2, n: 6, gens: 2 });
  for (const x of [DRIVE[0] - 660]) { box(x, x + 14, 250, 700, s * 620, z1); line([[x, 420, s * 700], [x, 420, s * 1170]], 2); }
});
cur = "tarproll";
cyl("z", [2905, 3330, -1120], 2240, 120, { n: 18, gens: 6, rings: 3 }); cyl("z", [2905, 3330, -1180], 60, 140, { n: 16, gens: 3 }); cyl("z", [2905, 3330, 1120], 110, 100, { n: 14, gens: 3 });
// the hood over the rolled tarp, the pull bar and its strap, and the tie hooks under the top rail
const hood = arc(2905, 3330, 178, -20, 205, 9);
prismZ(hood, -1150, 1150, { closed: false, jcls: 2 }); for (const z of [-575, 0, 575]) line(hood.map(([x, y]) => [x, y, z]), 2);
both((s) => line([...hood.map(([x, y]) => [x, y, s * 1150]), [2905, 3330, s * 1150]], 1, true));
tube([3040, 3290, -1100], [3040, 3290, 1100], 20, { cls: 2, n: 6, gens: 2 });
line([[3040, 3290, -1100], [3030, 2500, -1222], [3030, 1900, -1222]], 2); box(3010, 3050, 1840, 1900, -1240, -1215, 2);
both((s) => { for (const x of steps(3700, 9300, 800)) line([[x, 2545, s * 1214], [x, 2490, s * 1236], [x + 46, 2490, s * 1236], [x + 46, 2520, s * 1236]], 2); });

// ---------- what Arrow fits besides the body ----------
cur = "fittings";
const GL = {
  ...GLYPH,
  R: [[[0, 0], [0, 1], [0.72, 1], [1, 0.86], [1, 0.62], [0.72, 0.48], [0, 0.48]], [[0.5, 0.48], [1, 0]]],
  O: [[[0.22, 0], [0.78, 0], [1, 0.2], [1, 0.8], [0.78, 1], [0.22, 1], [0, 0.8], [0, 0.2], [0.22, 0]]],
  W: [[[0, 1], [0.24, 0], [0.5, 0.72], [0.76, 0], [1, 1]]],
};
// Lettering on a flat upright panel: o is its bottom-left corner as read, ux the way it reads.
const label = (str, o, ux, h, w, pitch, cls = 1, slant = 0.22) => [...str].forEach((ch, i) => {
  for (const st of GL[ch]) line(st.map(([u, v]) => { const d = i * pitch + (u + v * slant) * w; return [o[0] + ux[0] * d, o[1] + v * h, o[2] + ux[2] * d]; }), cls);
});

// hydraulic oil tank behind the cab, upright on its own frame, with filler, return filter, sight gauge and hoses
const T = [2330, 2580, 1340, 2440, -760, -100];
box(...T);
for (const y of [T[2] + 260, T[3] - 260]) line([[T[0] - 8, y, T[4] - 8], [T[1] + 8, y, T[4] - 8], [T[1] + 8, y, T[5] + 8], [T[0] - 8, y, T[5] + 8]], 2, true);
for (const y of [T[2] + 290, T[3] - 230]) line([[T[0] - 8, y, T[4] - 8], [T[1] + 8, y, T[4] - 8], [T[1] + 8, y, T[5] + 8], [T[0] - 8, y, T[5] + 8]], 2, true);
cyl("y", [2455, T[3], -600], 70, 64, { n: 14, gens: 4 }); circ("y", [2455, T[3] + 70, -600], 40, 2, 10); // filler and breather
cyl("y", [2455, T[3], -270], 200, 74, { n: 14, gens: 4, rings: 1 }); box(2395, 2515, T[3] + 200, T[3] + 250, -340, -200, 2); // return filter
line([[2425, 1720, T[4] - 4], [2485, 1720, T[4] - 4], [2485, 2180, T[4] - 4], [2425, 2180, T[4] - 4]], 1, true); line([[2455, 1740, T[4] - 4], [2455, 2160, T[4] - 4]], 2); // sight gauge
circ("z", [2455, 1690, T[4] - 4], 14, 2, 6); circ("z", [2455, 2210, T[4] - 4], 14, 2, 6);
box(2350, 2470, 1270, T[2], -790, 400, 2); box(2350, 2470, TOP, 1270, -400, -292, 2); box(2350, 2470, TOP, 1270, 292, 400, 2); // frame onto the rails
tube([2455, T[2], -250], [2455, 1150, 60], 34, { n: 8, gens: 2 }); tube([2455, 1150, 60], [2420, 1040, 230], 34, { n: 8, gens: 2 }); // suction to the pump
tube([2540, T[3] + 225, -270], [2760, 2300, -200], 20, { cls: 2, n: 6, gens: 2 }); tube([2760, 2300, -200], [2900, 1300, -120], 20, { cls: 2, n: 6, gens: 2 }); // return line
cyl("x", [T[1], 1420, -430], 70, 30, { cls: 2, n: 8, gens: 2 }); line([[T[1] + 70, 1420, -430], [T[1] + 70, 1500, -430], [T[1] + 150, 1500, -430]], 2); // outlet valve

// tow member across the end of the chassis, with its coupling, air and electrical connections
const TWX = 10030;
box(TWX, TWX + 40, 560, TOP, -450, 450);
both((s) => { line([[TWX - 260, TOP - 20, s * 380], [TWX, 600, s * 380], [TWX, TOP - 20, s * 380]], 1, true); line([[TWX - 260, TOP - 20, s * 292], [TWX, 600, s * 292]], 2); });
for (const z of [-300, 300]) for (const y of [640, 980]) circ("x", [TWX + 42, y, z], 16, 2, 6);
box(TWX + 40, TWX + 70, 660, 920, -150, 150); for (const z of [-110, 110]) for (const y of [700, 880]) circ("x", [TWX + 72, y, z], 15, 2, 6);
box(TWX + 70, TWX + 190, 720, 860, -85, 85);
for (const [dx, r] of [[190, 80], [250, 118], [310, 165]]) line(rrect(-r * 1.25, r * 1.25, 790 - r, 790 + r, r * 0.45, 3).map(([z, y]) => [TWX + dx, y, z]), dx === 310 ? 1 : 2, true); // the bell mouth
for (const [z, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) line([[TWX + 190, 790 + y * 62, z * 82], [TWX + 310, 790 + y * 132, z * 180]], 2);
cyl("y", [TWX + 140, 640, 0], 330, 27, { n: 10, gens: 2 }); line([[TWX + 140, 970, 0], [TWX + 60, 1010, 0], [TWX + 60, 950, 0]], 1); // pin and its handle
both((s) => { cyl("x", [TWX + 40, 990, s * 250], 60, 26, { cls: 2, n: 8, gens: 2 }); line([[TWX + 40, 600, s * 330], [TWX + 110, 600, s * 330], [TWX + 110, 660, s * 330], [TWX + 40, 660, s * 330]], 2); }); // air couplings, chain eyes
cyl("x", [TWX + 40, 880, -330], 50, 34, { cls: 2, n: 8, gens: 2 }); // trailer socket

// rear lamp panels, one each side of the tow member
both((s) => { box(TWX, TWX + 50, 860, 1020, s * 560, s * 1230); circ("x", [TWX + 52, 940, s * 700], 50, 2, 12); });

// Arrow mud flaps behind the last axle, hung from a rail, with the name across them and a weight strip
both((s) => {
  const x = DRIVE[2] + 660, z0 = s * 640, z1 = s * 1232;
  box(x, x + 14, 230, 770, z0, z1); box(x - 20, x + 34, 770, 812, z0 - s * 14, z1 + s * 10, 2);
  line([[x + 15, 280, z0], [x + 15, 280, z1]], 2); line([[x + 15, 250, z0], [x + 15, 250, z1]], 2);
  // The name faces the rear, so it is kept apart: the page shows it once the back of the truck has come round.
  cur = "rearname"; label("ARROW", [x + 16, 470, Math.min(z0, z1) + 46], [0, 0, 1], 110, 76, 100); cur = "fittings";
});

// the name high on the body side at the rear, and the marking tape and labels. The far side's name is
// left off: through a see-through body it could only ever be read backwards.
label("ARROW", [9085, 2415, -1188], [1, 0, 0], 118, 92, 124);
both((s) => {
  const z = s * 1190;
  line([[3900, 1340, z], [9650, 1340, z], [9650, 1392, z], [3900, 1392, z]], 2, true); for (const x of steps(4130, 9500, 230)) line([[x, 1340, z], [x, 1392, z]], 2);
  line([[3090, 1420, z], [3200, 1420, z], [3200, 1530, z], [3090, 1530, z]], 2, true); line([[3105, 1435, z], [3185, 1435, z], [3145, 1512, z]], 2, true);
  line([[9420, 1430, z], [9660, 1430, z], [9660, 1492, z], [9420, 1492, z]], 2, true);
  // latch lever on each rear corner post, and the grab handle low on the side
  box(9850, 9965, 1890, 1960, s * 1232, s * 1262, 2); tube([9905, 1925, s * 1272], [9945, 2235, s * 1272], 13, { n: 6, gens: 2 }); circ("z", [9945, 2250, s * 1272], 24, 1, 8);
  line([[7345, 1500, z], [7345, 1610, s * 1232]], 1); tube([7265, 1610, s * 1232], [7425, 1610, s * 1232], 12, { n: 6, gens: 2 });
});

// ---------- lamps, drawn in their own colours ----------
cur = "amber";
const lamp = (x, y, z, s) => { box(x, x + 110, y, y + 36, z, z + s * 22, 1); line([[x + 18, y + 18, z + s * 22], [x + 92, y + 18, z + s * 22]], 1); };
both((s) => { for (const x of steps(3060, 8700, 1128)) lamp(x, 1218, s * 1196, s); });
both((s) => { circ("x", [TWX + 52, 940, s * 860], 50, 1, 12); circ("x", [TWX + 52, 940, s * 860], 30, 1, 8); }); // indicators
cur = "red";
both((s) => {
  lamp(9590, 1218, s * 1196, s);
  for (const z of [1010, 1150]) { circ("x", [TWX + 52, 940, s * z], 50, 1, 12); circ("x", [TWX + 52, 940, s * z], 30, 1, 8); }
});

let n = 0; for (const g in out) { const c = out[g].map((a) => a.length / 6); n += c[0] + c[1] + c[2]; console.log(g.padEnd(10), c.join(" ")); }
console.log("truck model segments", n);
writeFileSync(process.argv[2], JSON.stringify(out));
