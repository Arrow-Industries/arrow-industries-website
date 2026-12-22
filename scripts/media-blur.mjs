/**
 * Makes the tiny soft previews shown while a photograph loads.
 *
 * Run after adding or replacing a photo in public/images/site:
 *   node scripts/media-blur.mjs
 * It rewrites data/media-blur.ts, one small image per photo, keyed by file name.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const dir = "public/images/site";
const out = "data/media-blur.ts";

const files = fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f)).sort();
const lines = [];
for (const file of files) {
  const buf = await sharp(path.join(dir, file)).resize(20, 20, { fit: "inside" }).jpeg({ quality: 55 }).toBuffer();
  lines.push(`  ${JSON.stringify(file)}: "data:image/jpeg;base64,${buf.toString("base64")}",`);
}

fs.writeFileSync(
  out,
  `/** Written by scripts/media-blur.mjs. Do not edit by hand: run the script again instead. */\nexport const mediaBlur: Record<string, string> = {\n${lines.join("\n")}\n};\n`,
);
console.log(`${files.length} previews written to ${out}`);
