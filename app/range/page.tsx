import type { Metadata } from "next";
import Link from "next/link";
import { Action, Head, PageOpen } from "@/components/Blocks";
import { CTASection } from "@/components/CTASection";
import { RangeCards } from "@/components/RangeCards";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "What We Build — Tipper Bodies, Dog & Semi Trailers, Melbourne",
  description:
    "Arrow Industries builds tipper truck bodies for any make or model, and Arrow dog and semi trailers, in Campbellfield, Melbourne.",
  path: "/range",
});

const more = [
  { href: "/configure", title: "Configure your build", note: "Choose your options, then send it to the workshop for a quote." },
  { href: "/builds", title: "Recent builds", note: "Finished work from the Campbellfield workshop." },
  { href: "/finance", title: "Finance", note: "Asset finance, arranged through our partner Linx Australia Group." },
];

export default function RangePage() {
  return (
    <>
      <PageOpen
        crumbs={[{ label: "Home", href: "/" }, { label: "Build" }]}
        title={
          <>
            What we <span className="red">build.</span>
          </>
        }
        sub="Tipper bodies, dog trailers and semi tipper trailers, built in Campbellfield, Melbourne, to the chassis, the load and the work, for operators across Victoria."
        actions={
          <>
            <Action href="/request-a-quote">Request a quote</Action>
            <Action href="/configure" tone="line" arrow={false}>
              Configure your build
            </Action>
          </>
        }
      />

      <section className="sec tight">
        <div className="wrap">
          <RangeCards heading="h2" />
        </div>
      </section>

      <section className="sec flush">
        <div className="wrap">
          <Head label="Next steps">
            Plan your <span className="red">build.</span>
          </Head>
          <div className="rows">
            {more.map((m) => (
              <Link key={m.href} className="semi reveal" href={m.href}>
                <div>
                  <b>{m.title}</b>
                  <span className="note">{m.note}</span>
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
        heading={
          <>
            Get a quote for your <span className="red">next build.</span>
          </>
        }
        secondaryCta={{ label: "Configure your build", href: "/configure" }}
      />
    </>
  );
}
