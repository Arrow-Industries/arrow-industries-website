// Read the 7 m tipper assembly and turn it into line work in truck coordinates (mm):
// X from the front bumper back, Y up from the ground, Z across from the centre line.
//
// node body.mjs "7000mm Tipper Assembly.STEP" body.json 2 0.4
//
// The STEP file stays in the CAD library and is never copied into this project.
// This needs the occt-import-js package beside it (npm install occt-import-js in a
// scratch folder); it is not a dependency of the site.
import occtimportjs from "occt-import-js";
import { readFileSync, writeFileSync } from "node:fs";
const [, , file, outFile, lin = "2", ang = "0.4"] = process.argv;
const occt = await occtimportjs();
const res = occt.ReadStepFile(new Uint8Array(readFileSync(file)), { linearUnit: "millimeter", linearDeflectionType: "absolute_value", linearDeflection: +lin, angularDeflection: +ang });
if (!res.success) throw new Error("read failed");

export const BODY_FRONT_X = 3010, CHASSIS_TOP = 1080;
const Z0 = 6559, Y0 = 2081, XC = -9085;
const toTruck = (x, y, z) => [z - Z0 + BODY_FRONT_X, y - Y0 + CHASSIS_TOP, x - XC];

const groupOf = (name, parent) => {
  if (/Subframe/.test(parent)) return "subframe";
  if (/CANOPY|HORSE_HEAD|TARP_BRKT|FRONT_SHEET_STRAP/.test(name)) return "tarp";
  if (/^Tailgate|TAILGATE|TG_|TOP_PIN|FINGER_PIVOT|AIR_CYL|LOCKING_BAR_BUSH/.test(name)) return "tailgate";
  return "body";
};
const parents = new Map();
const walk = (n, parent) => { for (const i of n.meshes) parents.set(i, parent); n.children.forEach((c) => walk(c, /Subframe|Bin/.test(n.name) ? n.name : c.name)); };
walk(res.root, "");

const COS = Math.cos((30 * Math.PI) / 180);
const groups = {};
res.meshes.forEach((m, mi) => {
  const g = groupOf(m.name || "", parents.get(mi) || "");
  const G = (groups[g] ??= [[], []]);
  const P = m.attributes.position.array, I = m.index.array;
  const faceOf = new Int32Array(I.length / 3).fill(-1);
  m.brep_faces.forEach((f, fi) => { for (let t = f.first; t <= f.last; t++) faceOf[t] = fi; });
  const ids = new Map(), V = [];
  const vid = new Int32Array(P.length / 3);
  for (let v = 0; v < vid.length; v++) {
    const k = `${Math.round(P[v * 3] * 10)},${Math.round(P[v * 3 + 1] * 10)},${Math.round(P[v * 3 + 2] * 10)}`;
    let id = ids.get(k);
    if (id === undefined) { id = V.length / 3; ids.set(k, id); V.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
    vid[v] = id;
  }
  const edges = new Map(), N = [];
  for (let t = 0; t < I.length / 3; t++) {
    const a = vid[I[t * 3]], b = vid[I[t * 3 + 1]], c = vid[I[t * 3 + 2]];
    const ux = V[b * 3] - V[a * 3], uy = V[b * 3 + 1] - V[a * 3 + 1], uz = V[b * 3 + 2] - V[a * 3 + 2];
    const vx = V[c * 3] - V[a * 3], vy = V[c * 3 + 1] - V[a * 3 + 1], vz = V[c * 3 + 2] - V[a * 3 + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    N.push(nx / l, ny / l, nz / l);
    if (a === b || b === c || a === c) continue;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = p < q ? p * 1e7 + q : q * 1e7 + p;
      const e = edges.get(k);
      if (e) e.t.push(t); else edges.set(k, { p, q, t: [t] });
    }
  }
  for (const { p, q, t } of edges.values()) {
    let cls;
    if (t.length !== 2) cls = 0;
    else {
      if (faceOf[t[0]] === faceOf[t[1]]) continue; // inside one face: only a facet line
      const d = N[t[0] * 3] * N[t[1] * 3] + N[t[0] * 3 + 1] * N[t[1] * 3 + 1] + N[t[0] * 3 + 2] * N[t[1] * 3 + 2];
      cls = d < COS ? 0 : 1; // a real corner, or the soft line where a bend starts
    }
    G[cls].push(...toTruck(V[p * 3], V[p * 3 + 1], V[p * 3 + 2]), ...toTruck(V[q * 3], V[q * 3 + 1], V[q * 3 + 2]));
  }
});
for (const g in groups) console.log(g.padEnd(10), "corner", groups[g][0].length / 6, "bend", groups[g][1].length / 6);
writeFileSync(outFile, JSON.stringify(groups));
