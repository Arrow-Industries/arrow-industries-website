"use client";

import { useEffect, useRef } from "react";

/**
 * The home page build, moved by the scroll. It opens on the bare truck as
 * a CAD wireframe, the body goes on a part at a time while the truck turns,
 * and the finished drawing comes side-on and becomes the real truck from
 * the film. Nothing is ever cropped.
 *
 * The wireframe is a 3D line model: the truck is drawn for this page and the
 * body is taken from Arrow's own CAD. It is drawn fresh at the screen's own
 * sharpness on every step. Only the real truck at the end is film: stills
 * cut from it, loaded after the page has drawn.
 */

/** The groups of lines in the model file, in its order, and how each arrives. */
const GROUPS: { name: string; span: [number, number]; from: [number, number, number] }[] = [
  { name: "truck", span: [-1, 0], from: [0, 0, 0] },
  { name: "subframe", span: [0.04, 0.15], from: [0, 1100, 0] },
  { name: "hoist", span: [0.12, 0.22], from: [0, 1500, 0] },
  { name: "body", span: [0.2, 0.36], from: [0, 2400, 0] },
  { name: "tailgate", span: [0.33, 0.43], from: [2200, 0, 0] },
  { name: "tarp", span: [0.4, 0.5], from: [0, 1300, 0] },
  { name: "guards", span: [0.46, 0.55], from: [0, 350, 0] },
  // The maker's name on the front of the cab: part of the truck, shown only while the front faces the viewer.
  { name: "name", span: [-1, 0], from: [0, 0, 0] },
  // What Arrow fits besides the body: oil tank, tow member, mud flaps, latches, name and marking tape.
  { name: "fittings", span: [0.5, 0.6], from: [0, 260, 0] },
  // Side and rear lamps come on last, in their own colours.
  { name: "amber", span: [0.56, 0.63], from: [0, 0, 0] },
  { name: "red", span: [0.56, 0.63], from: [0, 0, 0] },
  // The name on the mud flaps faces the rear, so it shows once the back of the truck has come round.
  { name: "rearname", span: [0.5, 0.6], from: [0, 260, 0] },
];
const NAME = 7;
const REAR_NAME = 11;
/** Lamps are drawn in the colour they shine. */
const LAMP: Record<number, string> = { 9: "255, 184, 77", 10: "255, 92, 80" };
/** Dimension lines come on last. */
const DIMS: [number, number] = [0.52, 0.62];
/** How much of the build runs while the stage is still rising into place. */
const LEAD = 0.12;
/** The truck turns, from its front corner to where the film's truck stands, over this stretch. */
const SPIN: [number, number] = [0, 0.66];
/** The drawing fades and the film's first still comes up in its place. */
const TURN: [number, number] = [0.66, 0.75];
/** The film of the real truck runs across this stretch, then holds. */
const FILM: [number, number] = [0.74, 0.97];
/** The film's stills, from its first sharp one of the real truck to its last frame. */
const FIRST = 64;
const LAST = 121;
const COUNT = LAST - FIRST + 1;
const DIR = "/images/home/film-v1";
const MODEL = "/images/home/cad/tipper-10x4-v4";

/**
 * The view. Each is: turn, tilt (both in degrees), how far back the camera
 * stands (mm), scale (screen widths per mm), and where the middle of the
 * truck's footprint sits on the screen. The last view is measured from the
 * film's first still, so the drawing ends exactly where the real truck stands.
 */
const CENTRE = [5050, 1400, 0];
const VIEW_FROM = [-40, 6, 30000, 0.098 / 1280, 650 / 1280, 565 / 720];
const VIEW_TO = [31.14, 0.36, 19579, 0.09084 / 1280, 705 / 1280, 542.1 / 720];
/**
 * A phone is tall and narrow, and a truck seen from the side can never be wider than the screen. So on a
 * phone the truck opens on its front corner, turns right round as the page starts to move, and is built
 * while seen along its length from the rear corner and a little above, drawn as large as the screen
 * allows. It keeps that size until the lamps are on, then settles into the film's own view just as the film
 * starts to show. Each row is [scroll, yaw, pitch, distance]; the last row is the film's view.
 */
const PATH_SMALL = [
  [0, -60, 11, 30000],
  [0.24, 56, 12, 30000],
  [0.585, 50, 10, 30000],
  [0.675, VIEW_TO[0], VIEW_TO[1], VIEW_TO[2]],
];
/** The space the whole build takes up, sizes included: what has to fit on a phone. */
const BOX = [-250, 10400, 0, 3720, -1330, 1330];

/** Line weight and strength for the three weights of line, near side and far side. */
const WEIGHT = [1.7, 1.05, 0.7];
const NEAR = [1, 0.92, 0.6];
const FAR = [0.62, 0.46, 0.27];
const BLUE = "143, 208, 255";
/**
 * Arrow's own parts are drawn in a brighter, heavier line than the truck they go onto, and the
 * truck steps back to a deeper blue as they arrive, so the body stands out from the chassis.
 */
const OURS = "236, 248, 255";
const OURS_WEIGHT = 1.45;
const OURS_NEAR = [1, 1, 0.84];
const OURS_FAR = [0.82, 0.66, 0.42];
const TRUCK_BACK = [66, 122, 214];
const BACK: [number, number] = [0.04, 0.3];
const TRUCK_NOTES_OFF: [number, number] = [0.2, 0.3];

/** Names on the drawing: text, the point named, and where the text sits from it on screen. */
const NOTES: { text: string; group: number; at: [number, number, number]; dx: number; dy: number }[] = [
  { text: "ENGINE", group: 0, at: [1100, 1250, -290], dx: -30, dy: 250 },
  { text: "GEARBOX AND PTO", group: 0, at: [2250, 960, -250], dx: 40, dy: 205 },
  { text: "FUEL TANK", group: 0, at: [4800, 500, -1235], dx: 30, dy: 130 },
  { text: "SUBFRAME", group: 1, at: [7000, 1160, -380], dx: 60, dy: 215 },
  { text: "IN-WELL HOIST", group: 2, at: [3446, 2760, 0], dx: 70, dy: -150 },
  { text: "TAILGATE", group: 4, at: [10110, 2500, -1000], dx: -210, dy: -175 },
  { text: "HYDRAULIC TANK", group: 8, at: [2455, 2440, -600], dx: -250, dy: -150 },
  { text: "TOW MEMBER", group: 8, at: [10260, 700, 0], dx: -70, dy: 150 },
];

type Chunk = { g: number; c: number; v: Int16Array; i: Uint16Array; s: Float32Array };

const src = (set: "d" | "m", n: number) => `${DIR}/${set}/${String(FIRST + n).padStart(3, "0")}.webp`;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const span = (p: number, [a, b]: [number, number]) => clamp((p - a) / (b - a));
const settle = (t: number) => 1 - (1 - t) ** 3;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Read the model file: a short description, then each chunk's corners and lines. */
function unpack(buf: ArrayBuffer): Chunk[] {
  const size = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size))) as {
    chunks: { g: number; c: number; nv: number; ns: number; o: number }[];
  };
  const base = 4 + size;
  return head.chunks.map(({ g, c, nv, ns, o }) => ({
    g,
    c,
    v: new Int16Array(buf, base + o, nv * 3),
    i: new Uint16Array(buf, base + o + nv * 6, ns * 2),
    s: new Float32Array(nv * 3),
  }));
}

export function ScrollFilm({
  skipTo,
  skipLabel = "Skip",
}: {
  /** Where the link on the film goes, so nobody has to scroll through it: an id on the page. */
  skipTo?: string;
  skipLabel?: string;
} = {}) {
  const track = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const drawing = useRef<HTMLCanvasElement>(null);
  const film = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = track.current;
    const stage = pin.current;
    const body = group.current;
    const cad = drawing.current;
    const cv = film.current;
    if (!el || !stage || !body || !cad || !cv) return;

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const pen = cad.getContext("2d");
    // A screen too short to hold the stage and its caption shows the still.
    if (calm || saving || window.innerHeight < 520 || !pen) {
      el.dataset.scrub = "still";
      return;
    }
    el.dataset.scrub = "on";

    const small = window.matchMedia("(max-width: 700px)").matches;
    const set = small ? "m" : "d";
    const ctx = cv.getContext("2d");
    const frames: (HTMLImageElement | undefined)[] = new Array(COUNT);
    const face = getComputedStyle(cad).fontFamily;
    let model: Chunk[] | null = null;
    /** On a phone: how far the drawing reaches above the film's frame, and how much of that is out of sight. */
    let room = 0;
    let hidden = 0;
    let drawn = -1;
    let inked = "";
    let shown = 0;
    let target = 0;
    let raf = 0;
    let live = true;

    /** The nearest still that has arrived, looking back first. */
    const nearest = (n: number) => {
      for (let d = 0; d < COUNT; d++) {
        if (frames[n - d]) return n - d;
        if (frames[n + d]) return n + d;
      }
      return -1;
    };

    const draw = (n: number) => {
      const at = nearest(n);
      if (at < 0 || at === drawn || !ctx) return;
      const img = frames[at]!;
      if (cv.width !== img.naturalWidth) {
        cv.width = img.naturalWidth;
        cv.height = img.naturalHeight;
      }
      ctx.drawImage(img, 0, 0);
      drawn = at;
    };

    /** Draw the wireframe as it stands at this point in the scroll. */
    const ink = (p: number) => {
      if (!model) return;
      const turn = smooth(span(p, TURN));
      const wide = cad.clientWidth;
      const tall = cad.clientHeight;
      if (!wide || !tall) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.round(wide * dpr);
      const H = Math.round(tall * dpr);
      const key = `${W}x${H}:${turn >= 1 ? "off" : `${p.toFixed(4)}:${hidden.toFixed(1)}`}`;
      if (key === inked) return;
      inked = key;
      if (cad.width !== W || cad.height !== H) {
        cad.width = W;
        cad.height = H;
      }
      pen.clearRect(0, 0, W, H);
      if (turn >= 1) return;

      const along = smooth(span(p, SPIN));
      const view = VIEW_FROM.map((v, n) => v + (VIEW_TO[n] - v) * along);
      // How far the phone's own view has given way to the film's.
      let hand = 1;
      if (small) {
        for (let n = 0; n < 3; n++) view[n] = PATH_SMALL[0][n + 1];
        for (let leg = 1; leg < PATH_SMALL.length; leg++) {
          hand = smooth(span(p, [PATH_SMALL[leg - 1][0], PATH_SMALL[leg][0]]));
          for (let n = 0; n < 3; n++) view[n] += (PATH_SMALL[leg][n + 1] - PATH_SMALL[leg - 1][n + 1]) * hand;
        }
        for (let n = 3; n < 6; n++) view[n] = VIEW_TO[n];
      }
      const yaw = (view[0] * Math.PI) / 180;
      const pitch = (view[1] * Math.PI) / 180;
      const far = view[2];
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      // The film's own frame is the bottom of the canvas; on a phone the canvas has spare room above it.
      const over = H - Math.round((cad.parentElement?.clientHeight ?? tall) * dpr);
      let k = view[3] * W;
      let ox = W * view[4];
      let oy = over + (H - over) * view[5];
      if (small) {
        // Fit the whole build to the screen, then ease to the film's size and place for the handover.
        let x0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        let y0 = Infinity;
        for (let n = 0; n < 8; n++) {
          const x = BOX[n & 1] - CENTRE[0];
          const y = BOX[2 + ((n >> 1) & 1)] - CENTRE[1];
          const z = BOX[4 + ((n >> 2) & 1)];
          const xa = x * cy + z * sy;
          const za = z * cy - x * sy;
          const s = far / (far + za * cp - y * sp);
          const ux = xa * s;
          const uy = -((y * cp + za * sp) * s + CENTRE[1]);
          x0 = Math.min(x0, ux);
          x1 = Math.max(x1, ux);
          y0 = Math.min(y0, uy);
          y1 = Math.max(y1, uy);
        }
        const edge = 8 * dpr;
        const top = Math.min(over, hidden * dpr);
        const fit = Math.max(k, Math.min((W - edge * 2) / (x1 - x0), (H - top - edge * 2) / (y1 - y0)));
        ox += (W / 2 - (fit * (x0 + x1)) / 2 - ox) * (1 - hand);
        oy += ((H + top) / 2 - (fit * (y0 + y1)) / 2 - oy) * (1 - hand);
        k += (fit - k) * (1 - hand);
      }
      const put = (x: number, y: number, z: number, out: Float32Array | number[], at: number) => {
        x -= CENTRE[0];
        y -= CENTRE[1];
        const x1 = x * cy + z * sy;
        const z1 = z * cy - x * sy;
        const y2 = y * cp + z1 * sp;
        const z2 = z1 * cp - y * sp;
        const s = far / (far + z2);
        out[at] = ox + x1 * s * k;
        out[at + 1] = oy - (y2 * s + CENTRE[1]) * k;
        out[at + 2] = z2;
      };
      const thick = dpr * Math.min(1.15, Math.max(0.55, wide / 1150));
      pen.lineCap = "round";
      pen.lineJoin = "round";

      // The floor: a faint grid the truck stands on, so the turn reads as a turn.
      const a = [0, 0, 0];
      const b = [0, 0, 0];
      pen.beginPath();
      for (let x = -2000; x <= 12000; x += 1000) {
        put(x, 0, -3000, a, 0);
        put(x, 0, 3000, b, 0);
        pen.moveTo(a[0], a[1]);
        pen.lineTo(b[0], b[1]);
      }
      for (let z = -3000; z <= 3000; z += 1000) {
        put(-2000, 0, z, a, 0);
        put(12000, 0, z, b, 0);
        pen.moveTo(a[0], a[1]);
        pen.lineTo(b[0], b[1]);
      }
      pen.lineWidth = 0.8 * thick;
      pen.strokeStyle = `rgba(${BLUE}, 0.13)`;
      pen.stroke();

      const here = GROUPS.map(({ span: s }) => settle(span(p, s)));
      const back = smooth(span(p, BACK));
      const truck = BLUE.split(", ").map((c, n) => Math.round(+c + (TRUCK_BACK[n] - +c) * back)).join(", ");
      for (const chunk of model) {
        const t = here[chunk.g];
        const ours = chunk.g > 0 && chunk.g !== NAME;
        // Seen through the cab from behind, the name would read backwards, so it goes as the front turns away.
        const facing = chunk.g === NAME ? clamp(-view[0] / 14) : chunk.g === REAR_NAME ? clamp(view[0] / 14) : 1;
        const alpha = Math.min(1, t * 2.5) * (ours ? 1 : 1 - 0.56 * back) * facing;
        if (alpha <= 0) continue;
        const [fx, fy, fz] = GROUPS[chunk.g].from;
        const lift = 1 - t;
        const { v, i, s } = chunk;
        for (let n = 0; n < v.length; n += 3) put(v[n] + fx * lift, v[n + 1] + fy * lift, v[n + 2] + fz * lift, s, n);
        pen.lineWidth = WEIGHT[chunk.c] * thick * (ours ? OURS_WEIGHT : 1 - 0.2 * back);
        for (let side = 0; side < 2; side++) {
          pen.beginPath();
          for (let n = 0; n < i.length; n += 2) {
            const p0 = i[n] * 3;
            const p1 = i[n + 1] * 3;
            if (s[p0 + 2] + s[p1 + 2] > 0 !== (side === 1)) continue;
            pen.moveTo(s[p0], s[p0 + 1]);
            pen.lineTo(s[p1], s[p1 + 1]);
          }
          const strength = (ours ? (side ? OURS_FAR : OURS_NEAR) : side ? FAR : NEAR)[chunk.c];
          pen.strokeStyle = `rgba(${LAMP[chunk.g] ?? (ours ? OURS : truck)}, ${(strength * alpha).toFixed(3)})`;
          pen.stroke();
        }
      }

      // Names and sizes, on screens with room for them.
      const type = Math.round((small ? 9.5 : 11.5) * dpr);
      pen.font = `500 ${type}px ${face}`;
      if ("letterSpacing" in pen) (pen as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(1.2 * dpr).toFixed(1)}px`;
      pen.textBaseline = "middle";
      const unit = (wide / 1300) * dpr;
      if (!small) {
        for (const note of NOTES) {
          const t = note.group ? here[note.group] : span(p, [0.01, 0.06]);
          if (t <= 0.5) continue;
          // The truck's own labels go once the body starts to arrive: from there the names are Arrow's parts only.
          const alpha = (t - 0.5) * 2 * (note.group ? 1 : 1 - smooth(span(p, TRUCK_NOTES_OFF)));
          if (alpha <= 0) continue;
          const [fx, fy, fz] = GROUPS[note.group].from;
          const lift = 1 - here[note.group];
          put(note.at[0] + fx * lift, note.at[1] + fy * lift, note.at[2] + fz * lift, a, 0);
          const tx = a[0] + note.dx * unit;
          const ty = a[1] + note.dy * unit;
          pen.beginPath();
          pen.arc(a[0], a[1], 2.4 * dpr, 0, Math.PI * 2);
          const ink = note.group ? OURS : BLUE;
          pen.fillStyle = `rgba(${ink}, ${alpha.toFixed(3)})`;
          pen.fill();
          pen.beginPath();
          pen.moveTo(a[0], a[1]);
          pen.lineTo(tx, ty);
          pen.lineTo(tx + 14 * dpr, ty);
          pen.lineWidth = 0.9 * thick;
          pen.strokeStyle = `rgba(${ink}, ${(alpha * 0.75).toFixed(3)})`;
          pen.stroke();
          pen.textAlign = "left";
          pen.fillText(note.text, tx + 20 * dpr, ty);
        }
      }
      const sized = smooth(span(p, DIMS));
      if (sized > 0) {
        const rule = (from: number[], to: number[], tick: number[], text: string, up: number) => {
          const c = [0, 0, 0];
          pen.beginPath();
          put(from[0], from[1], from[2], a, 0);
          put(to[0], to[1], to[2], b, 0);
          pen.moveTo(a[0], a[1]);
          pen.lineTo(b[0], b[1]);
          for (const end of [from, to]) {
            put(end[0] - tick[0], end[1] - tick[1], end[2], c, 0);
            pen.moveTo(c[0], c[1]);
            put(end[0] + tick[0], end[1] + tick[1], end[2], c, 0);
            pen.lineTo(c[0], c[1]);
          }
          pen.lineWidth = thick;
          pen.strokeStyle = `rgba(${OURS}, ${(sized * 0.9).toFixed(3)})`;
          pen.stroke();
          pen.fillStyle = `rgba(${OURS}, ${sized.toFixed(3)})`;
          pen.textAlign = "center";
          // A size along the truck reads above its line; an upright one is turned to run up beside it.
          pen.save();
          // On a phone the length sits a little way back along its line, clear of the tarp roller behind it.
          const at = small && up ? 0.64 : 0.5;
          pen.translate(a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at);
          if (!up) pen.rotate(-Math.PI / 2);
          pen.fillText(text, 0, -type * 1.1);
          pen.restore();
        };
        // The body's length inside, and the height of its side walls.
        rule([3010, 3520, -1235], [9985, 3520, -1235], [0, 130], "7,000 mm", 1);
        rule([8650, 1383, -1240], [8650, 2633, -1240], [110, 0], "1,250", 0);
      }
    };

    /** Put everything where it belongs at this point in the scroll. */
    const paint = (p: number) => {
      el.style.setProperty("--turn", smooth(span(p, TURN)).toFixed(3));
      el.style.setProperty("--p", p.toFixed(4));
      el.dataset.phase = p < GROUPS[3].span[0] ? "truck" : p < TURN[0] + 0.05 ? "body" : "built";
      ink(p);
      draw(Math.round(span(p, FILM) * (COUNT - 1)));
    };

    const measure = () => {
      const bar = parseFloat(getComputedStyle(stage).top) || 0;
      const start = el.getBoundingClientRect().top + window.scrollY - bar;
      const length = el.offsetHeight - stage.offsetHeight;
      const y = window.scrollY;
      const rise = start > 0 ? clamp(y / start) : 1;
      const held = length > 0 ? clamp((y - start) / length) : 0;
      target = LEAD * rise + (1 - LEAD) * held;
      // The stage's contents sit at its top at first and settle into the
      // middle as the stage reaches the top of the screen.
      const slack = Math.max(0, (stage.offsetHeight - body.offsetHeight) / 2);
      const down = slack * smooth(rise);
      body.style.transform = `translate3d(0, ${down.toFixed(1)}px, 0)`;
      if (small) {
        // A phone has height to spare above the film's frame, and the drawing takes it. Until the stage
        // has come to rest, the top of that space is still off the stage.
        if (Math.abs(slack - room) > 1) {
          room = Math.round(slack);
          el.style.setProperty("--room", `${room}px`);
        }
        hidden = Math.max(0, room - down);
      }
      el.dataset.moved = y > 24 ? "true" : "false";
    };

    const tick = () => {
      raf = 0;
      const gap = target - shown;
      shown = Math.abs(gap) < 0.0015 ? target : shown + gap * 0.2;
      paint(shown);
      if (shown !== target) raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      measure();
      if (!raf) raf = requestAnimationFrame(tick);
    };

    // The model is one small file. Without it there is nothing to build, so the still is shown.
    fetch(`${MODEL}${small ? "-m" : ""}.bin`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => {
        if (!live) return;
        model = unpack(buf);
        el.dataset.ready = "true";
        inked = "";
        ink(shown);
      })
      .catch(() => {
        if (live) el.dataset.scrub = "still";
      });

    // Stills arrive in film order, a few at a time, once the page is idle.
    let next = 0;
    const pull = () => {
      if (!live || next >= COUNT) return;
      const n = next++;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        frames[n] = img;
        if (live && (drawn < 0 || Math.abs(n - Math.round(span(shown, FILM) * (COUNT - 1))) <= 1)) {
          drawn = -1;
          draw(Math.round(span(shown, FILM) * (COUNT - 1)));
        }
        pull();
      };
      img.onerror = pull;
      img.src = src(set, n);
    };
    const begin = () => {
      for (let i = 0; i < 6; i++) pull();
    };
    // Safari on older phones has no idle callback, so a short wait stands in.
    const canIdle = "requestIdleCallback" in window;
    const idle = canIdle ? window.requestIdleCallback(begin, { timeout: 1500 }) : window.setTimeout(begin, 300);

    measure();
    shown = target;
    paint(shown);
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    const sized = new ResizeObserver(kick);
    sized.observe(stage);
    sized.observe(body);

    return () => {
      live = false;
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
      sized.disconnect();
      if (raf) cancelAnimationFrame(raf);
      if (canIdle) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, []);

  return (
    <div className="sfilm" ref={track} data-phase="truck">
      {/* Without scripts there is nothing to move the build, so show the truck. */}
      <noscript>
        <style>{`.sfilm{--turn:1}.sfilm-cad{display:none}.sfilm-still{display:block}.sfilm-pin{position:static;height:auto}.sfilm [data-step="built"]{opacity:1;transform:none}.sfilm [data-step="truck"]{opacity:0}`}</style>
      </noscript>
      <div className="sfilm-pin" ref={pin}>
        {skipTo && (
          <a className="sfilm-skip" href={skipTo}>
            {skipLabel} <span aria-hidden>↓</span>
          </a>
        )}
        <div className="sfilm-group" ref={group}>
          <div className="sfilm-screen">
            <canvas
              className="sfilm-cad"
              ref={drawing}
              role="img"
              aria-label="CAD drawing of a 10x4 truck: an Arrow tipper body goes onto it a part at a time as the page is scrolled"
            />
            <canvas className="sfilm-film" ref={film} aria-hidden />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="sfilm-still"
              src="/images/home/hero-stage-v1.jpg"
              alt="An Arrow tipper body in graphite"
              width={1920}
              height={1080}
              loading="lazy"
            />
            <p className="sfilm-hint" aria-hidden>
              Scroll <span>↓</span>
            </p>
          </div>
          <div className="sfilm-cap">
            <div className="sfilm-line" aria-hidden>
              <i />
            </div>
            <div className="sfilm-words">
              <div data-step="truck">
                <p className="mlabel">01 · Your truck</p>
                <p className="big">
                  Any <span className="red">truck.</span>
                </p>
                <p className="sfilm-note">For any make or model.</p>
              </div>
              <div data-step="body">
                <p className="mlabel">02 · Our body</p>
                <p className="big">
                  Our <span className="red">body.</span>
                </p>
                <p className="sfilm-note">Built to the chassis, the load and the work.</p>
              </div>
              <div data-step="built">
                <p className="mlabel">03 · Hand over</p>
                <p className="big">
                  Ready for <span className="red">work.</span>
                </p>
                <p className="sfilm-note">Tested, plated and ready for work.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
