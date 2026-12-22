import { media } from "@/data/media";

/**
 * The three things Arrow builds, with the short facts a buyer compares them
 * on. The home page, the range page and each product page all read from here.
 *
 * Every figure below is one a product page already states (its facts row or
 * its questions): change it there and here together, and add nothing here
 * that a product page does not say.
 */
export const range = [
  {
    key: "tipper",
    href: "/tipper-truck-bodies",
    configure: "/configure?product=tipper",
    title: "Tipper bodies",
    line: "For any make or model of truck.",
    photo: media.tipperGraphite,
    rows: [
      ["Fits", "Any make or model of truck"],
      ["Chassis", "4x2, 6x4, 8x4 and 10x4"],
      ["Suits", "Civil, quarry, demolition, construction and fleet work"],
      ["Typical build", "6–12 weeks"],
    ],
  },
  {
    key: "dog",
    href: "/dog-trailers",
    configure: "/configure?product=dog",
    title: "Dog trailers",
    line: "Matched to your tipper.",
    photo: media.dogSide,
    rows: [
      ["Towed by", "Your tipper truck, on a drawbar"],
      ["Axles", "3-axle and 4-axle"],
      ["Suits", "Civil and quarry fleets"],
      ["Typical build", "8–14 weeks"],
    ],
  },
  {
    key: "semi",
    href: "/semi-trailers",
    configure: "/configure?product=semi",
    title: "Semi tipper trailers",
    line: "Behind your prime mover.",
    photo: media.bodyPainted,
    rows: [
      ["Towed by", "Your prime mover, on its fifth wheel"],
      ["Axles", "2-axle and 3-axle"],
      ["Suits", "Bulk haulage and quarry work"],
      ["Typical build", "10–16 weeks"],
    ],
  },
] as const satisfies readonly {
  key: string;
  href: string;
  configure: string;
  title: string;
  line: string;
  photo: { src: string; alt: string; blur?: string; position?: string };
  rows: readonly (readonly [string, string])[];
}[];

export type RangeKey = (typeof range)[number]["key"];
