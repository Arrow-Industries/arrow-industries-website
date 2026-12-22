import Link from "next/link";
import { Photo, SpecList } from "@/components/Blocks";
import { range } from "@/data/range";

/**
 * The three things Arrow builds, side by side and laid out alike, so they can
 * be compared at a glance: the same rows in the same order on each card.
 * `rows` says how many of the short facts to show.
 */
export function RangeCards({ heading = "h3", rows = 4 }: { heading?: "h2" | "h3"; rows?: number }) {
  const Title = heading;
  return (
    <div className="range">
      {range.map((r) => (
        <Link key={r.key} className="rcard reveal" href={r.href}>
          <div className="ph">
            <Photo pic={r.photo} sizes="(min-width: 860px) 33vw, 100vw" />
          </div>
          <div className="txt">
            <div className="rhead">
              <div>
                <Title className="rcard-title">{r.title}</Title>
                <p>{r.line}</p>
              </div>
              <span className="go" aria-hidden>
                →
              </span>
            </div>
            <SpecList rows={r.rows.slice(0, rows).map(([k, v]) => [k, v] as [string, string])} />
          </div>
        </Link>
      ))}
    </div>
  );
}
