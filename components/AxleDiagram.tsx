/**
 * A side view of the vehicle being booked, with every axle drawn and
 * numbered, so the customer can check the axle count they picked against
 * the vehicle in front of them. The outline follows the vehicle type; the
 * wheels follow the axle count.
 */

type Shape = "rigid" | "prime" | "bus" | "semi" | "dog" | "pig" | "dolly";

const GROUND = 92;
const R = 13;
const WY = GROUND - R;
const GAP = 30;

/** The outline to draw for a vehicle type from the booking list. */
function shapeFor(kind: "truck" | "trailer", type: string): Shape {
  if (kind === "truck") {
    if (/prime mover/i.test(type)) return "prime";
    if (/\b(bus|coach|motorhome)\b/i.test(type)) return "bus";
    return "rigid";
  }
  if (/dog|road train/i.test(type)) return "dog";
  if (/pig/i.test(type)) return "pig";
  if (/dolly/i.test(type)) return "dolly";
  return "semi";
}

/** Wheel positions, front to rear, split into a front and a rear group. */
function layout(shape: Shape, n: number): { front: number[]; rear: number[] } {
  const back = (last: number, k: number) => Array.from({ length: k }, (_, i) => last - GAP * (k - 1 - i));
  const from = (first: number, k: number) => Array.from({ length: k }, (_, i) => first + GAP * i);
  const centred = (mid: number, k: number) => from(mid - (GAP * (k - 1)) / 2, k);
  switch (shape) {
    case "rigid":
    case "bus": {
      const f = n <= 3 ? 1 : 2;
      const k = n - f;
      return { front: from(shape === "bus" ? 62 : 50, f), rear: back(k === 1 ? 250 : 280, k) };
    }
    case "prime": {
      const f = n <= 3 ? 1 : 2;
      const k = n - f;
      return { front: from(50, f), rear: back(k === 1 ? 190 : 80 + GAP * f + GAP * k + 34, k) };
    }
    case "dog": {
      const f = Math.floor(n / 2);
      return { front: from(72, f), rear: back(284, n - f) };
    }
    case "pig":
      return { front: [], rear: centred(190, n) };
    case "dolly":
      return { front: [], rear: centred(180, n) };
    default:
      return { front: [], rear: back(284, n) };
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function AxleDiagram({ kind, type, axles }: { kind: "truck" | "trailer"; type: string; axles: number }) {
  const shape = shapeFor(kind, type);
  const { front, rear } = layout(shape, axles);
  const wheels = [...front, ...rear];
  const last = wheels[wheels.length - 1];
  const first = wheels[0];

  const split =
    front.length > 0
      ? `${front.length} at the front, ${rear.length} at the rear`
      : shape === "semi"
        ? "all at the rear"
        : "in one group";
  const noun = kind === "truck" ? "truck" : "trailer";
  const label = `Wheel layout for a ${noun} with ${plural(axles, "axle")}: ${split}.`;

  const line = { fill: "none", stroke: "var(--ink)", strokeWidth: 2, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  const panel = { ...line, fill: "#fff" };

  return (
    <figure className="axle-fig">
      <svg viewBox="0 0 320 112" role="img" aria-label={label}>
        <line x1="6" x2="314" y1={GROUND} y2={GROUND} stroke="var(--line)" strokeWidth="2" strokeLinecap="round" />

        {shape === "rigid" && (
          <g>
            <rect x="18" y="64" width="282" height="6" rx="2" fill="var(--ink)" />
            <path d="M20 66 V40 L32 22 H76 V66 Z" {...panel} />
            <path d="M28 42 L36 28 H56 V42 Z" {...line} strokeWidth={1.6} />
            <rect x="88" y="24" width="212" height="38" rx="3" {...panel} />
          </g>
        )}

        {shape === "prime" && (
          <g>
            <rect x="18" y="64" width={last + 26 - 18} height="6" rx="2" fill="var(--ink)" />
            <path d="M20 66 V34 L32 16 H88 V66 Z" {...panel} />
            <path d="M28 38 L36 22 H60 V38 Z" {...line} strokeWidth={1.6} />
            <path d={`M${rear[0] - 22} 62 H${last + 6} L${last} 56 H${rear[0] - 16} Z`} fill="var(--ink)" />
          </g>
        )}

        {shape === "bus" && (
          <g>
            <path d="M18 70 V30 Q18 20 30 20 H292 Q302 20 302 30 V70 Z" {...panel} />
            <path d="M26 30 H294 V44 H26 Z" {...line} strokeWidth={1.6} />
            {[70, 114, 158, 202, 246].map((x) => (
              <line key={x} x1={x} x2={x} y1="30" y2="44" stroke="var(--ink)" strokeWidth="1.6" />
            ))}
          </g>
        )}

        {shape === "semi" && (
          <g>
            <rect x="24" y="24" width="276" height="38" rx="3" {...panel} />
            <rect x="24" y="62" width="276" height="6" rx="2" fill="var(--ink)" />
            <path d="M50 68 h16 l-8 9 Z" fill="var(--ink)" />
            <path d={`M${Math.min(first - 34, 104)} 68 V${GROUND - 2} m-7 0 h14`} {...line} />
          </g>
        )}

        {(shape === "dog" || shape === "pig") && (
          <g>
            <rect x="46" y="24" width="254" height="38" rx="3" {...panel} />
            <rect x="46" y="62" width="254" height="6" rx="2" fill="var(--ink)" />
            <path d="M46 66 L16 72" {...line} strokeWidth={3} />
            <circle cx="12" cy="73" r="4" {...line} />
          </g>
        )}

        {shape === "dolly" && (
          <g>
            <rect x={first - 26} y="62" width={last - first + 52} height="7" rx="2" fill="var(--ink)" />
            <path d={`M${(first + last) / 2 - 22} 62 h44 l-6 -8 h-32 Z`} fill="var(--ink)" />
            <path d={`M${first - 26} 66 L${first - 70} 72`} {...line} strokeWidth={3} />
            <circle cx={first - 74} cy="73" r="4" {...line} />
          </g>
        )}

        {wheels.map((x, i) => (
          <g key={x}>
            <circle cx={x} cy={WY} r={R} fill="var(--ink)" />
            <circle cx={x} cy={WY} r={5} fill="#f4f3ef" />
            <text x={x} y="108" textAnchor="middle" className="axle-n">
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
