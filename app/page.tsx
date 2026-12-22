import Image from "next/image";
import Link from "next/link";
import { Acc, Action, Facts, Head, Shots, Split, Steps } from "@/components/Blocks";
import { JsonLd } from "@/components/JsonLd";
import { RangeCards } from "@/components/RangeCards";
import { ScrollFilm } from "@/components/ScrollFilm";
import { CTASection } from "@/components/CTASection";
import { media } from "@/data/media";
import { partners } from "@/data/partners";
import { site } from "@/data/site";
import { homeFAQs } from "@/data/faqs";
import { flags } from "@/data/flags";
import { faqPageSchema } from "@/lib/schema";

// Canonical for the home page is emitted directly in JSX (not via the
// Metadata.alternates.canonical API) so the trailing slash is preserved.
// Next.js's metadata pipeline calls stripTrailingSlash on canonical URLs,
// and flipping trailingSlash: true in next.config would force trailing
// slashes on every other page too — which we don't want. The other pages
// keep using Metadata.alternates.canonical (no trailing slash, matches
// their URL) as normal.

// Finished work, shown early. The tag on each is only what the photograph itself shows.
const recent = [
  { ...media.truckAndDogDusk, title: "Truck and dog combination", tag: "Scania" },
  { ...media.mercedes, title: "Tipper body", tag: "Mercedes-Benz" },
  { ...media.dogWhite, title: "Dog trailer", tag: "3-axle" },
];

// A quiet row, so only the partners with a clean mark are shown.
const partnerRow = ["SAF-Holland", "JOST", "Hella", "Bartlett", "Base Air", "Wurth", "Bulla Tarps"];

export default function HomePage() {
  const faqs = homeFAQs({ roadworthy: flags.roadworthyAvailable });
  const logos = partners.filter((p) => p.logo && partnerRow.includes(p.name));

  return (
    <>
      <link rel="canonical" href={`${site.url}/`} />
      <JsonLd data={faqPageSchema(faqs)} />

      {/*
        The opening says what Arrow is, gives the two next steps and the proof,
        all before any animation. The build film follows as its own moment, and
        can be skipped: "See the range" and the link on the film both go
        straight past it.
      */}
      <section className="hero">
        <div className="wrap">
          <div className="hero-grid">
            <div>
              <p className="mlabel">Family-owned · Campbellfield, Melbourne</p>
              <h1>
                Built for
                <br />
                <span className="red">real work.</span>
              </h1>
            </div>
            <div className="hero-side">
              <p>
                Arrow Industries builds tipper bodies for any make or model of truck, and dog and semi tipper
                trailers, in Campbellfield, Melbourne, for civil, quarry and fleet operators across Victoria.
              </p>
              <div className="actions">
                <Action href="/request-a-quote">Request a quote</Action>
                <Action href="#range" tone="line" arrow={false}>
                  See the range
                </Action>
              </div>
            </div>
          </div>
          <Facts
            items={[
              ["25+", "Years’ experience"],
              ["Any", "Make or model of truck"],
              ["In-house", "Built, painted and inspected"],
              ["Roadworthy", "VicRoads licensed tester · EX 12409"],
            ]}
          />
        </div>
        {/* The build goes together as the page is scrolled. Nothing is ever cropped. */}
        <ScrollFilm skipTo="#range" skipLabel="Skip to the range" />
      </section>

      <section className="sec" id="range">
        <div className="wrap">
          <Head label="The range" note="Built in our Campbellfield workshop, to the chassis, the load and the work.">
            What we <span className="red">build.</span>
          </Head>
          <RangeCards rows={3} />
          <Link className="semi reveal" href="/dog-trailers">
            <div>
              <b>Truck &amp; dog sets</b>
              <span className="note">A tipper and its dog trailer, built together as one combination.</span>
            </div>
            <span className="btn btn-line">
              View <span className="arrow" aria-hidden>→</span>
            </span>
          </Link>
        </div>
      </section>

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
          <Shots items={recent} />
        </div>
      </section>

      <section className="sec ruled">
        <div className="wrap">
          <Head label="How we build" note="One workshop, start to finish: built, painted and inspected in-house.">
            Steel to <span className="red">site.</span>
          </Head>
          <Steps
            items={[
              ["Review", "Chassis, payload and application."],
              ["Specify", "Drawings signed off before steel is cut."],
              ["Fabricate", "Built in our Campbellfield workshop."],
              ["Fit off", "Hydraulics, electrical and paint."],
              ["Hand over", "Tested, plated and ready for work."],
            ]}
          />
        </div>
      </section>

      {/* Two different jobs, kept apart: an inspection is booked; a repair starts with an enquiry. */}
      <section className="sec flush" id="services">
        <div className="wrap">
          <Head
            label="Workshop services"
            note="Two different jobs. A roadworthy inspection is booked online for a day. A repair starts with an enquiry and a written quote."
          >
            Inspect or <span className="red">repair.</span>
          </Head>
          <div className="service">
            <div className="svc dark reveal" id="roadworthy">
              <p className="mlabel">VicRoads LVT · EX 12409</p>
              <h3>
                Roadworthy
                <br />
                on site.
              </h3>
              <p>Heavy vehicle and trailer inspections at our Campbellfield workshop, by appointment.</p>
              <div className="meta">
                <span>60–120 minutes</span>
                <Action href="/licensed-vehicle-testing">Book a roadworthy</Action>
              </div>
            </div>
            <div className="svc reveal" id="repairs">
              <p className="mlabel">Repairs &amp; servicing</p>
              <h3>
                Fixed by the people
                <br />
                who <span className="red">build them.</span>
              </h3>
              <p>Tipper bodies and trailers of any make, repaired and maintained. Quoted in writing before work starts.</p>
              <div className="meta">
                <span>Any make</span>
                <Action href="/repairs-servicing" tone="ink">
                  Repairs &amp; servicing
                </Action>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="sec flush">
        <div className="wrap">
          <div className="logos reveal">
            <p className="mlabel">Component partners</p>
            {logos.map((p) => (
              <Image key={p.name} src={p.logo as string} alt={p.name} width={160} height={56} />
            ))}
          </div>
        </div>
      </section>

      <Split
        id="questions"
        label="Questions"
        heading={
          <>
            Asked <span className="red">often.</span>
          </>
        }
      >
        <Acc plain items={faqs.map((f) => ({ q: f.question, a: f.answer }))} />
      </Split>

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
