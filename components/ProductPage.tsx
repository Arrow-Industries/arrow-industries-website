import Link from "next/link";
import type { ReactNode } from "react";
import { Action, Feat, Head, PageOpen, Pair, Shots, type Crumb, type Pic } from "@/components/Blocks";
import { CTASection } from "@/components/CTASection";
import { SectionBar } from "@/components/SectionBar";
import type { FAQ } from "@/data/faqs";
import { range, type RangeKey } from "@/data/range";

export interface ProductPageProps {
  /** Which product this is, so the page can point to the other two. */
  product: RangeKey;
  crumbs: Crumb[];
  /** The page heading, in two lines. The second is set in red. */
  title: [string, string];
  sub: string;
  photo?: Pic;
  /** Shown in place of a photograph until a real one exists. */
  typePanel?: ReactNode;
  facts: [string, string][];
  points: { label: string; heading: ReactNode; note: string; items: [string, string][]; xl?: boolean };
  /** The kinds of work this product is built for. */
  tags?: string[];
  options: string[];
  recent?: (Pic & { title: string; tag: string })[];
  setup: { heading: ReactNode; bullets: string[] };
  faqs: FAQ[];
  configureHref: string;
}

/**
 * One layout for every product, in the order a buyer asks: what is it and does
 * it fit my truck, how can it be set up, what can I add, has Arrow built one,
 * and what do I do next. The next step is the same on every product: ask for a
 * quote. Configuring a build first is offered beside it, never instead of it.
 */
export function ProductPage(p: ProductPageProps) {
  const hasBuilds = !!p.recent && p.recent.length > 0;
  const others = range.filter((r) => r.key !== p.product);
  return (
    <>
      <SectionBar
        title={p.crumbs[p.crumbs.length - 1].label}
        items={[
          { id: "chassis", label: "Overview" },
          { id: "options", label: "Options" },
          ...(hasBuilds ? [{ id: "builds", label: "Recent builds" }] : []),
          { id: "faq", label: "Questions" },
        ]}
        cta={{ href: "/request-a-quote", label: "Request a quote" }}
      />
      <PageOpen
        crumbs={p.crumbs}
        title={
          <>
            {p.title[0]}
            <br />
            <span className="red">{p.title[1]}</span>
          </>
        }
        sub={p.sub}
        actions={
          <>
            <Action href="/request-a-quote">Request a quote</Action>
            <Action href={p.configureHref} tone="line" arrow={false}>
              Configure your build
            </Action>
          </>
        }
        photo={p.photo}
        typePanel={p.typePanel}
        facts={p.facts}
      />

      <section className="sec" id="chassis">
        <div className="wrap">
          <Head label={p.points.label} note={p.points.note}>
            {p.points.heading}
          </Head>
          <Feat items={p.points.items} xl={p.points.xl} />
          {p.tags && (
            <div className="suits reveal">
              <p className="mlabel">Built for</p>
              <ul className="tags">
                {p.tags.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      <section className="sec flush" id="options">
        <div className="wrap spec">
          <div className="spec-side reveal">
            <p className="mlabel">Build options</p>
            <h2>
              Spec it
              <br />
              your <span className="red">way.</span>
            </h2>
            <p>
              Choose what the job needs. We confirm the specification with you, and drawings are signed off before
              steel is cut.
            </p>
            <p className="spec-link">
              <Link href={p.configureHref}>
                Try the options in the configurator <span aria-hidden>→</span>
              </Link>
            </p>
          </div>
          <ul className="list2 reveal">
            {p.options.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </div>
      </section>

      {p.recent && p.recent.length > 0 && (
        <section className="sec flush" id="builds">
          <div className="wrap">
            <Head
              label="Recent builds"
              action={
                <Action href="/builds" tone="line">
                  See all builds
                </Action>
              }
            >
              Off the <span className="red">floor.</span>
            </Head>
            <Shots items={p.recent} />
          </div>
        </section>
      )}

      <Pair id="faq" label="The complete setup" heading={p.setup.heading} bullets={p.setup.bullets} faqs={p.faqs} />

      <section className="sec flush">
        <div className="wrap">
          <Head label="The rest of the range">
            Also <span className="red">built here.</span>
          </Head>
          <div className="rows">
            {others.map((o) => (
              <Link key={o.key} className="semi reveal" href={o.href}>
                <div>
                  <b>{o.title}</b>
                  <span className="note">
                    {o.rows[1][1]}. Typical build {o.rows[3][1]}.
                  </span>
                </div>
                <span className="btn btn-line">
                  View{" "}
                  <span className="arrow" aria-hidden>
                    →
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <CTASection
        eyebrow="Request a quote"
        heading={
          <>
            Discuss your <span className="red">next build.</span>
          </>
        }
        secondaryCta={{ label: "Configure your build", href: p.configureHref }}
      />
    </>
  );
}
