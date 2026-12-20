import { site } from "@/data/site";

export interface FAQ {
  question: string;
  answer: string;
}

const fullAddress = `${site.address.line1}, ${site.address.suburb} ${site.address.state} ${site.address.postcode}`;

const where: FAQ = {
  question: "Where is Arrow Industries based?",
  answer: `Our workshop is at ${fullAddress} — north of Melbourne, easy access from the Hume Freeway and the Western and Metropolitan Ring Roads.`,
};

/**
 * The questions under the home page. Every figure here is one a product or
 * service page already states: change it there and here together.
 */
export function homeFAQs({ roadworthy }: { roadworthy: boolean }): FAQ[] {
  return [
    where,
    {
      question: "Do you build to spec or work from a catalogue?",
      answer:
        "Every Arrow body and trailer is built to your spec. We work from your application, payload and chassis to size and configure the unit — there's no off-the-shelf range.",
    },
    {
      question: "What lead times should I expect?",
      answer:
        "Lead times depend on workload and spec. Most tipper builds run 6–12 weeks from confirmed order, dog trailers typically 8–14 weeks and semi tipper trailers typically 10–16 weeks. We confirm a delivery date in writing before you commit.",
    },
    {
      question: "Do you repair tippers and trailers you didn't build?",
      answer:
        "Yes. Our workshop repairs and maintains tipper bodies and trailers of any make.",
    },
    ...(roadworthy
      ? [
          {
            question: "Can I book a roadworthy inspection with Arrow?",
            answer:
              "Yes. Arrow Industries is a VicRoads licensed vehicle tester (EX 12409) and inspects heavy vehicles and trailers at the Campbellfield workshop. Allow 60–120 minutes, and book online on the roadworthy page.",
          },
        ]
      : []),
  ];
}

/** The questions under the contact page, built from the same facts the page shows. */
export function contactFAQs({ roadworthy }: { roadworthy: boolean }): FAQ[] {
  const open = site.hours.filter((h) => h.time !== "Closed");
  const closed = site.hours.filter((h) => h.time === "Closed").map((h) => h.label);
  return [
    where,
    {
      question: "What are the workshop's opening hours?",
      answer:
        `${open.map((h) => `${h.label}, ${h.time}`).join("; ")}.` +
        (closed.length ? ` Closed ${closed.join(" and ")}.` : "") +
        (roadworthy ? " Roadworthy inspections are by appointment and keep their own hours, shown on the roadworthy page." : ""),
    },
    {
      question: "How do I get a quote?",
      answer: `Send the request a quote form with your chassis, payload and application, or call ${site.phone}. Written quotes are free, with no obligation.`,
    },
    ...(roadworthy
      ? [
          {
            question: "How do I book a roadworthy inspection?",
            answer:
              "Book online on the roadworthy page. Pick a date and we confirm your inspection by email or phone, usually within the same business day.",
          },
        ]
      : []),
  ];
}
