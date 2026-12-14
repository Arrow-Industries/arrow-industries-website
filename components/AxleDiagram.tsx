/**
 * A side view of the vehicle being booked, with every axle drawn and
 * numbered, so the customer can check the axle count they picked against
 * the vehicle in front of them. The outline follows the vehicle type; the
 * wheels follow the axle count.
 *
 * It is drawn in the configurator's studio look, from the same parts: the
 * same cab, wheels, landing legs and lighting, at the same scale (one unit
 * is ten millimetres).
 */

import type { ReactNode } from "react";
import { Kingpin, LandingLeg } from "@/components/BuildDrawingFittings";
import { RealCab, RealDefs, RealFuelTank, RealStage, RealWheel } from "@/components/BuildDrawingReal";

type Shape = "rigid" | "prime" | "bus" | "semi" | "dog" | "pig" | "dolly";
type Body = "bin" | "box" | "tank" | "deck";

const G = 400; // ground
const R = 52; // wheel radius
const CH_TOP = G - 105;
const CH_BOT = G - 85;
const SUB = 12; // subframe under a body
const TOP = 46;
const BOTTOM = 462;
const PAINT = "#e4e2dd";
const edge = { stroke: "#000", strokeOpacity: 0.5, strokeWidth: 0.8 } as const;

/** The outline to draw for a vehicle type from the booking list. */
function shapeFor(kind: "truck" | "trailer", type: string): Shape {
  if (kind === "truck") {
    if (/prime mover/i.test(type)) return "prime";
    if (/\b(bus|coach|motorhome)\b/i.test(type)) return "bus";
    return "rigid";
  }
  if (/dog/i.test(type)) return "dog";
  if (/pig/i.test(type)) return "pig";
  if (/dolly/i.test(type)) return "dolly";
  return "semi";
}

/** What the vehicle carries, as far as its name says. */
function bodyFor(type: string): Body {
  if (/tipper|dog|pig|skip|hooklift/i.test(type)) return "bin";
  if (/tank|water|vacuum|agitator/i.test(type)) return "tank";
  if (/flat top|drop deck|low loader|skeletal|crane|service/i.test(type)) return "deck";
  return "box";
}

interface Plan {
  front: number[];
  rear: number[];
  /** Where the body or frame starts and ends. */
  bx1: number;
  end: number;
  /** The leftmost point drawn. */
  x0: number;
}

/** Where every axle sits, front to rear, and how long the vehicle is for them. */
function plan(shape: Shape, n: number): Plan {
  const gap = (k: number) => (k >= 4 ? 120 : 132);
  const from = (first: number, k: number) => Array.from({ length: k }, (_, i) => first + gap(k) * i);
  const span = (k: number) => gap(k) * (k - 1);
  switch (shape) {
    case "rigid": {
      const front = n <= 3 ? [140] : [140, 322];
      const k = n - front.length;
      const first = Math.max(front[front.length - 1] + 200, (k === 1 ? 760 : 798) - span(k));
      return { front, rear: from(first, k), bx1: 270, end: first + span(k) + (k === 1 ? 150 : 112), x0: -20 };
    }
    case "prime": {
      const front = n <= 3 ? [140] : [140, 322];
      const k = n - front.length;
      const first = front[front.length - 1] + 262;
      return { front, rear: from(first, k), bx1: 200, end: first + span(k) + 84, x0: -20 };
    }
    case "bus": {
      const front = n <= 3 ? [196] : [196, 328];
      const k = n - front.length;
      const first = Math.max(front[front.length - 1] + 250, 780 - span(k));
      return { front, rear: from(first, k), bx1: 0, end: first + span(k) + 236, x0: -6 };
    }
    case "dog": {
      const f = Math.floor(n / 2);
      const front = from(f === 1 ? 265 : 245, f);
      const k = n - f;
      const first = Math.max(front[f - 1] + 210, 760 - span(k));
      return { front, rear: from(first, k), bx1: 170, end: first + span(k) + 115, x0: -14 };
    }
    case "pig": {
      const end = Math.max(820, 170 + span(n) + 330);
      const first = 170 + (end - 170) * 0.54 - span(n) / 2;
      return { front: [], rear: from(first, n), bx1: 170, end, x0: -14 };
    }
    case "dolly": {
      const first = 250;
      return { front: [], rear: from(first, n), bx1: first - 78, end: first + span(n) + 78, x0: -14 };
    }
    default: {
      const first = Math.max(430, 830 - span(n));
      return { front: [], rear: from(first, n), bx1: 60, end: first + span(n) + 130, x0: 54 };
    }
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A painted panel: its colour, then the studio's sky and floor reflected in it. */
function Panel({ x, y, w, h, rx = 3, fill = PAINT }: { x: number; y: number; w: number; h: number; rx?: number; fill?: string }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx={rx} fill={fill} {...edge} />
      <rect x={x} y={y} width={w} height={h} rx={rx} fill="url(#bd-r-gloss)" />
    </>
  );
}

/** What sits on the chassis between bx1 and end. */
function Load({ body, x, w, truck }: { body: Body; x: number; w: number; truck: boolean }) {
  const yB = CH_TOP - SUB;
  const sub = (
    <>
      <rect x={x} y={yB} width={w} height={SUB} rx={1.5} fill="#34373c" {...edge} />
      <rect x={x} y={yB} width={w} height={SUB} rx={1.5} fill="url(#bd-r-tube)" />
    </>
  );
  if (body === "bin") {
    const h = 108;
    const y = yB - h;
    const ribs = Math.max(2, Math.round(w / 150));
    return (
      <g>
        {sub}
        <Panel x={x} y={y} w={w} h={h} />
        {/* Top rail, floor band and the pressed ribs of a tipping body */}
        <rect x={x} y={y} width={w} height={15} rx={3} fill="rgb(0 0 0 / .17)" />
        <rect x={x} y={y + 15} width={w} height={1.1} fill="rgb(255 255 255 / .4)" />
        <rect x={x} y={yB - 10} width={w} height={10} fill="rgb(0 0 0 / .2)" />
        {Array.from({ length: ribs - 1 }, (_, i) => {
          const rx = x + ((i + 1) * w) / ribs;
          return (
            <g key={i}>
              <rect x={rx - 3} y={y + 16} width={6} height={h - 26} fill="rgb(0 0 0 / .1)" />
              <rect x={rx + 3} y={y + 16} width={1} height={h - 26} fill="rgb(255 255 255 / .45)" />
            </g>
          );
        })}
        {/* Headboard at the front, tailgate at the rear */}
        <rect x={x - 2} y={y - (truck ? 14 : 4)} width={9} height={h + (truck ? 14 : 4)} rx={2} fill="rgb(0 0 0 / .22)" />
        {truck && <rect x={x - 46} y={y - 16} width={54} height={7} rx={2.5} fill="#3a3d42" {...edge} />}
        <rect x={x + w - 8} y={y - 2} width={8} height={h + 2} rx={2} fill="rgb(0 0 0 / .25)" />
        <circle cx={x + w - 4} cy={y + 3} r={4.4} fill="url(#bd-r-dome)" {...edge} />
      </g>
    );
  }
  if (body === "tank") {
    const h = 132;
    const y = yB - h - 6;
    const bands = Math.max(2, Math.round(w / 190));
    return (
      <g>
        {sub}
        {Array.from({ length: bands + 1 }, (_, i) => (
          <rect key={i} x={x + 34 + (i * (w - 80)) / bands} y={yB - 14} width={12} height={14} fill="#2a2c2f" />
        ))}
        <rect x={x} y={y} width={w} height={h} rx={h / 2} fill="#d5d8db" {...edge} />
        <rect x={x} y={y} width={w} height={h} rx={h / 2} fill="url(#bd-r-tube)" opacity=".85" />
        {Array.from({ length: bands - 1 }, (_, i) => (
          <rect key={i} x={x + ((i + 1) * w) / bands - 2} y={y + 1} width={4} height={h - 2} fill="rgb(0 0 0 / .2)" />
        ))}
        <rect x={x + w * 0.5 - 22} y={y - 9} width={44} height={11} rx={3} fill="url(#bd-r-alloy)" {...edge} />
        <path d={`M${x + 60} ${y + 24} H${x + w - 60}`} stroke="#fff" strokeOpacity=".75" strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }
  if (body === "deck") {
    const y = yB - 14;
    return (
      <g>
        {sub}
        <rect x={x} y={y} width={w} height={14} rx={2} fill="#3a3d42" {...edge} />
        <rect x={x} y={y} width={w} height={14} rx={2} fill="url(#bd-r-tube)" />
        {Array.from({ length: Math.floor(w / 62) }, (_, i) => (
          <rect key={i} x={x + 28 + i * 62} y={y + 4} width={9} height={6} rx={1.5} fill="#0e0f10" />
        ))}
        {truck && (
          <>
            <Panel x={x} y={y - 96} w={10} h={96} rx={2} fill="#3a3d42" />
            <path d={`M${x + 10} ${y - 84} h10 v70 h-10`} fill="none" stroke="#3a3d42" strokeWidth="3" />
          </>
        )}
      </g>
    );
  }
  const h = truck ? 212 : 226;
  const y = yB - h;
  const seams = Math.max(2, Math.round(w / 120));
  return (
    <g>
      {sub}
      <Panel x={x} y={y} w={w} h={h} rx={4} fill="#eeece8" />
      {Array.from({ length: seams - 1 }, (_, i) => {
        const sx = x + ((i + 1) * w) / seams;
        return (
          <g key={i}>
            <rect x={sx} y={y + 9} width={1} height={h - 18} fill="rgb(0 0 0 / .16)" />
            <rect x={sx + 1} y={y + 9} width={1} height={h - 18} fill="rgb(255 255 255 / .5)" />
          </g>
        );
      })}
      <rect x={x} y={y} width={w} height={9} rx={4} fill="url(#bd-r-alloy)" opacity=".9" />
      <rect x={x} y={yB - 9} width={w} height={9} fill="url(#bd-r-alloy)" opacity=".9" />
      <rect x={x + w - 7} y={y + 9} width={7} height={h - 18} fill="rgb(0 0 0 / .16)" />
    </g>
  );
}

/** A coach: one long painted body with a band of glass. */
function Coach({ end, arches }: { end: number; arches: number[] }) {
  const y = 96;
  const shell = `M0 ${G - 62} V${y + 44} Q0 ${y} 44 ${y} H${end - 22} Q${end} ${y} ${end} ${y + 24} V${G - 62} Z`;
  const pillars = Math.max(3, Math.round((end - 250) / 150));
  return (
    <g>
      <defs>
        <clipPath id="axle-coach">
          <path d={shell} />
        </clipPath>
      </defs>
      <path d={shell} fill="#eeece8" {...edge} />
      <g clipPath="url(#axle-coach)">
        <rect x={0} y={y} width={end} height={G - 62 - y} fill="url(#bd-r-gloss)" />
        <rect x={0} y={G - 132} width={end} height={70} fill="rgb(0 0 0 / .07)" />
        <path d={`M0 ${G - 133} H${end}`} stroke="rgb(255 255 255 / .8)" strokeWidth="1" />
        {/* Windscreen, then the side glass in one band */}
        <path d={`M4 ${y + 132} V${y + 52} Q6 ${y + 20} 40 ${y + 18} H62 V${y + 132} Z`} fill="url(#bd-r-glass)" stroke="#0a0b0c" strokeWidth="1.4" />
        <rect x={72} y={y + 18} width={end - 110} height={84} rx={7} fill="#0a0b0c" />
        <rect x={75} y={y + 21} width={end - 116} height={78} rx={5} fill="url(#bd-r-glass)" />
        {Array.from({ length: pillars }, (_, i) => (
          <rect key={i} x={75 + ((i + 1) * (end - 116)) / (pillars + 1) - 2.5} y={y + 21} width={5} height={78} fill="#0a0b0c" />
        ))}
        <path d={`M110 ${y + 21} l34 0 l-30 78 l-26 0 Z`} fill="#fff" opacity=".08" />
        {/* Door, luggage bays and engine grille */}
        <path d={`M72 ${y + 108} H128 V${G - 66} H72 Z`} fill="none" stroke="rgb(0 0 0 / .4)" strokeWidth="1" />
        <rect x={80} y={y + 112} width={40} height={70} rx={4} fill="url(#bd-r-glass)" opacity=".85" />
        {arches.length > 1 && arches[1] - arches[0] > 330 && (
          <path d={`M${arches[0] + 86} ${G - 124} H${arches[1] - 86} V${G - 68} H${arches[0] + 86} Z M${(arches[0] + arches[1]) / 2} ${G - 124} V${G - 68}`} fill="none" stroke="rgb(0 0 0 / .32)" strokeWidth="1" />
        )}
        {Array.from({ length: 6 }, (_, i) => (
          <rect key={i} x={end - 150} y={G - 150 + i * 9} width={104} height={3.4} rx={1.5} fill="rgb(0 0 0 / .45)" />
        ))}
        {arches.map((x) => (
          <circle key={x} cx={x} cy={G - R} r={63} fill="#0d0e0f" />
        ))}
      </g>
      {/* Lamps and mirror */}
      <rect x={-3} y={G - 118} width={14} height={22} rx={4} fill="url(#bd-r-lens)" {...edge} />
      <rect x={-3} y={G - 92} width={12} height={7} rx={2.5} fill="#ff9a1a" />
      <rect x={end - 9} y={G - 150} width={10} height={34} rx={3} fill="url(#bd-r-red)" {...edge} />
      <path d={`M10 ${y + 40} L-14 ${y + 62}`} stroke="#18191b" strokeWidth="2.6" strokeLinecap="round" />
      <rect x={-22} y={y + 58} width={12} height={46} rx={4.5} fill="url(#bd-r-plastic)" {...edge} />
      <rect x={-6} y={G - 74} width={end + 10} height={14} rx={5} fill="url(#bd-r-plastic)" {...edge} />
    </g>
  );
}

export function AxleDiagram({ kind, type, axles }: { kind: "truck" | "trailer"; type: string; axles: number }) {
  const shape = shapeFor(kind, type);
  const body = bodyFor(type);
  const { front, rear, bx1, end, x0 } = plan(shape, axles);
  const wheels = [...front, ...rear];
  const truck = kind === "truck";
  const last = wheels[wheels.length - 1];

  // The frame keeps one scale across axle counts where the vehicle allows it.
  const width = Math.max(1060, end - x0 + 150);
  const minX = (x0 + end) / 2 - width / 2;
  const maxX = minX + width;

  const split =
    front.length > 0
      ? `${front.length} at the front, ${rear.length} at the rear`
      : shape === "semi"
        ? "all at the rear"
        : "in one group";
  const label = `Wheel layout for a ${truck ? "truck" : "trailer"} with ${plural(axles, "axle")}: ${split}.`;

  // The running gear every group shares: hangers between axles and a beam under them.
  const gear = (group: number[]): ReactNode =>
    group.length > 0 && (
      <g>
        {group.slice(1).map((x, i) => {
          const cx = (x + group[i]) / 2;
          return <path key={i} d={`M${cx - 17} ${CH_BOT} H${cx + 17} L${cx + 9} ${G - 54} H${cx - 9} Z`} fill="url(#bd-r-plastic)" {...edge} />;
        })}
        <rect x={group[0] - 20} y={G - 62} width={group[group.length - 1] - group[0] + 40} height={6} rx={2} fill="#101112" />
      </g>
    );
  const rail = (x: number, to: number) => (
    <g>
      <rect x={x} y={CH_TOP} width={to - x} height={20} rx={2} fill="url(#bd-r-rail)" {...edge} />
      <rect x={x} y={CH_TOP + 0.6} width={to - x} height={1} fill="rgb(255 255 255 / .22)" />
      {Array.from({ length: Math.max(0, Math.floor((to - x - 30) / 46)) }, (_, i) => (
        <circle key={i} cx={x + 24 + i * 46} cy={CH_TOP + 12} r={1.5} fill="#6a6d72" />
      ))}
    </g>
  );
  // A drawbar from the towing eye back to the frame.
  const drawbar = (to: number) => (
    <g>
      <path d={`M9 ${G - 84} L${to} ${G - 101} L${to} ${G - 80} Z`} fill="url(#bd-r-rail)" {...edge} />
      <path d={`M12 ${G - 85.4} L${to} ${G - 100}`} stroke="rgb(255 255 255 / .3)" strokeWidth="1" />
      <circle cx={0} cy={G - 83} r={9} fill="none" stroke="#8d9196" strokeWidth="4" />
      <circle cx={0} cy={G - 83} r={11} fill="none" stroke="rgb(0 0 0 / .5)" strokeWidth=".8" />
    </g>
  );
  const guards = (group: number[]) =>
    group.map((x) => (
      <path key={x} d={`M${x - 62} ${G - R - 14} A62 62 0 0 1 ${x + 62} ${G - R - 14}`} fill="none" stroke="#1b1c1e" strokeWidth="7" strokeLinecap="round" />
    ));
  const lamps = (x: number) => (
    <g>
      <rect x={x - 4} y={CH_TOP + 2} width={7} height={16} rx={2} fill="url(#bd-r-red)" {...edge} />
      <rect x={x - 3} y={CH_BOT + 2} width={5} height={30} rx={1.5} fill="#1d1e20" />
    </g>
  );
  const turntable = (cx: number) => (
    <g>
      <path d={`M${cx - 62} ${CH_TOP} l14 -15 h82 l22 15 Z`} fill="url(#bd-r-plastic)" {...edge} />
      <rect x={cx - 54} y={CH_TOP - 21} width={108} height={7} rx={3} fill="#3e4146" {...edge} />
      <rect x={cx - 54} y={CH_TOP - 21} width={108} height={7} rx={3} fill="url(#bd-r-tube)" />
    </g>
  );

  return (
    <figure className="axle-fig">
      <svg viewBox={`${minX} ${TOP} ${width} ${BOTTOM - TOP}`} role="img" aria-label={label}>
        <defs>
          <RealDefs floorTop={G} floorBottom={BOTTOM} />
          <linearGradient id="bd-metal" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#9c9a94" />
            <stop offset=".45" stopColor="#f2f0eb" />
            <stop offset="1" stopColor="#a8a6a0" />
          </linearGradient>
        </defs>
        <RealStage minX={minX} maxX={maxX} top={TOP} bottom={BOTTOM} from={wheels[0] - 60} to={end} />

        {shape === "rigid" && (
          <g>
            {rail(200, end + 4)}
            {gear(rear)}
            <Load body={body} x={bx1} w={end - bx1} truck />
            {rear[0] - front[front.length - 1] > 250 && (
              <g transform={`translate(${front[front.length - 1] + R + 16} ${CH_BOT + 4})`}>
                <RealFuelTank w={Math.min(110, rear[0] - front[front.length - 1] - 2 * R - 34)} partition={false} />
              </g>
            )}
            {lamps(end)}
            <RealCab />
          </g>
        )}

        {shape === "prime" && (
          <g>
            {rail(200, end)}
            {gear(rear)}
            <g transform={`translate(${front[front.length - 1] + R + 16} ${CH_BOT + 4})`}>
              <RealFuelTank w={110} partition={false} />
            </g>
            {turntable((rear[0] + last) / 2)}
            {/* Air lines up the back of the cab */}
            <path d={`M226 ${G - 250} q26 40 6 ${250 - 106}`} fill="none" stroke="#c8102e" strokeWidth="2.4" strokeLinecap="round" />
            <path d={`M226 ${G - 262} q34 46 12 ${262 - 106}`} fill="none" stroke="#1d5fbf" strokeWidth="2.4" strokeLinecap="round" />
            {guards(rear)}
            {lamps(end)}
            <RealCab />
          </g>
        )}

        {shape === "bus" && <Coach end={end} arches={wheels} />}

        {shape === "semi" && (
          <g>
            {rail(bx1 + 30, end + 4)}
            {gear(rear)}
            <g transform={`translate(${bx1 + 100} ${CH_BOT})`}>
              <Kingpin />
            </g>
            <g transform={`translate(${bx1 + 250} ${CH_BOT})`}>
              <LandingLeg drop={G - CH_BOT - 1} />
            </g>
            <Load body={body} x={bx1} w={end - bx1} truck={false} />
            {lamps(end)}
          </g>
        )}

        {(shape === "dog" || shape === "pig") && (
          <g>
            {rail(bx1 - 6, end + 4)}
            {drawbar(shape === "dog" ? front[0] - 46 : bx1 + 4)}
            {shape === "dog" && (
              <>
                <rect x={front[0] - 52} y={CH_BOT} width={front[front.length - 1] - front[0] + 104} height={9} rx={3} fill="#3a3d42" {...edge} />
                <rect x={front[0] - 52} y={CH_BOT} width={front[front.length - 1] - front[0] + 104} height={9} rx={3} fill="url(#bd-r-tube)" />
              </>
            )}
            {gear(front)}
            {gear(rear)}
            <Load body={body} x={bx1} w={end - bx1} truck={false} />
            {lamps(end)}
          </g>
        )}

        {shape === "dolly" && (
          <g>
            {rail(bx1, end)}
            {drawbar(bx1 + 4)}
            {gear(rear)}
            {turntable((rear[0] + last) / 2)}
            {guards(rear)}
            {lamps(end)}
          </g>
        )}

        {wheels.map((x, i) => (
          <g key={x}>
            <g transform={`translate(${x} ${G - R})`}>
              <RealWheel steer={truck && i < front.length} trailer={!truck} />
            </g>
            <circle cx={x} cy={G + 36} r={17} className="axle-dot" />
            <text x={x} y={G + 46} textAnchor="middle" className="axle-n">
              {i + 1}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        <b>{plural(axles, "axle")}</b> · {split}. Check this matches your vehicle.
      </figcaption>
    </figure>
  );
}
