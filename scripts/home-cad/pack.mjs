// Pack the truck and the real body into one small file for the page.
// Layout: uint32 header length, header JSON, then for each chunk its corners (int16 x, y, z in mm)
// and its lines (uint16 pairs of corner numbers). No part names or materials are kept.
import { readFileSync, writeFileSync } from "node:fs";
//
// node pack.mjs truck.json body.json public/images/home/cad/tipper-10x4-v4.bin
// node pack.mjs truck.json body.json public/images/home/cad/tipper-10x4-v4-m.bin light
const [, , truckFile, bodyFile, outFile, light] = process.argv;
const truck = JSON.parse(readFileSync(truckFile, "utf8"));
const step = JSON.parse(readFileSync(bodyFile, "utf8"));
const ORDER = ["truck", "subframe", "hoist", "body", "tailgate", "tarp", "guards", "name", "fittings", "amber", "red", "rearname"];
const src = {
  truck: [truck.truck], subframe: [[[], ...step.subframe]], hoist: [truck.hoist],
  body: [[[], ...step.body], truck.well], tailgate: [[[], ...step.tailgate]],
  tarp: [[[], ...step.tarp], truck.tarproll], guards: [truck.guards], name: [truck.name], fittings: [truck.fittings], amber: [truck.amber], red: [truck.red], rearname: [truck.rearname],
};
const chunks = [];
let total = 0;
ORDER.forEach((g, gi) => {
  for (let c = 0; c < 3; c++) {
    const seen = new Set(), ids = new Map(), verts = [], idx = [];
    const vid = (x, y, z) => { const k = x + "," + y + "," + z; let i = ids.get(k); if (i === undefined) { i = verts.length / 3; ids.set(k, i); verts.push(x, y, z); } return i; };
    for (const part of src[g]) {
      const a = part[c] || [];
      for (let i = 0; i < a.length; i += 6) {
        const p = [0, 1, 2, 3, 4, 5].map((k) => Math.round(a[i + k]));
        const len = Math.hypot(p[3] - p[0], p[4] - p[1], p[5] - p[2]);
        if (len < 1) continue;
        if (light && (len < 16 || (c === 2 && len < 60))) continue;
        const A = p.slice(0, 3).join(","), B = p.slice(3).join(",");
        const key = A < B ? A + "|" + B : B + "|" + A;
        if (seen.has(key)) continue;
        seen.add(key);
        idx.push(vid(p[0], p[1], p[2]), vid(p[3], p[4], p[5]));
      }
    }
    if (!idx.length) continue;
    // A chunk holds at most 65,535 corners, so it is split if it would hold more.
    if (verts.length / 3 > 65535) throw new Error("chunk too large: " + g);
    chunks.push({ g: gi, c, verts: Int16Array.from(verts), idx: Uint16Array.from(idx) });
    total += idx.length / 2;
  }
});
let off = 0;
const head = chunks.map((k) => { const h = { g: k.g, c: k.c, nv: k.verts.length / 3, ns: k.idx.length / 2, o: off }; off += k.verts.byteLength + k.idx.byteLength; return h; });
let json = JSON.stringify({ v: 1, groups: ORDER, chunks: head });
while ((4 + Buffer.byteLength(json)) % 4) json += " ";
const hb = Buffer.from(json);
const buf = Buffer.alloc(4 + hb.length + off);
buf.writeUInt32LE(hb.length, 0); hb.copy(buf, 4);
let at = 4 + hb.length;
for (const k of chunks) { Buffer.from(k.verts.buffer).copy(buf, at); at += k.verts.byteLength; Buffer.from(k.idx.buffer).copy(buf, at); at += k.idx.byteLength; }
writeFileSync(outFile, buf);
console.log(outFile.split("/").pop(), "lines", total, "bytes", buf.length);
