// Downloads ORVA's product photography from Pexels (free Pexels license) and
// renders consistent 1200x1200 JPEGs into public/images/products/.
//
// Run: node scripts/fetch-product-photos.mjs [slug ...]
// Source photos are cached in the OS temp directory; nothing is bundled except
// the final optimized JPEGs. Photo credits live in docs/PRODUCT_IMAGE_CREDITS.md.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

const OUT_DIR = path.join(process.cwd(), "public", "images", "products");
const CACHE_DIR = path.join(os.tmpdir(), "orva-product-photo-cache");
const SIZE = 1200;
const JPEG_QUALITY = 84;

// Each product has a primary packshot and an alternate/second detail view.
// `photo` = Pexels photo id. `fx`/`fy` = focal point (0–1 of source width/height).
// `zoom` > 1 tightens the square crop into a detail view of the same photo.
// `rotate` is applied before cropping to straighten a tilted product.
export const PHOTO_MANIFEST = {
  "dune-ceramic-donut-vase": [
    { photo: 8516708, fx: 0.5, fy: 0.5, alt: "Cream ceramic donut vase lit by soft window light" },
    { photo: 6580016, fx: 0.42, fy: 0.46, zoom: 1.12, alt: "Beige ceramic donut vase styled on a wooden side table" },
  ],
  "onyx-arch-table-lamp": [
    { photo: 32168984, fx: 0.48, fy: 0.56, zoom: 1.12, alt: "Table lamp with an amber glass body and ivory shade beside linen curtains" },
    { photo: 32168984, fx: 0.48, fy: 0.38, zoom: 2.05, alt: "Close-up of the lamp's warm ivory shade and glass neck" },
  ],
  "woven-accent-throw": [
    { photo: 30982316, fx: 0.5, fy: 0.5, alt: "Grey and cream striped woven throw folded on a sofa" },
    { photo: 11125918, fx: 0.52, fy: 0.5, alt: "Neutral woven throws stacked to show their soft texture" },
  ],
  "stoneware-pour-over-mug-set": [
    { photo: 13360743, fx: 0.5, fy: 0.52, alt: "Two cream stoneware mugs with satin glaze on a wooden ledge" },
    { photo: 13360743, fx: 0.56, fy: 0.52, zoom: 1.75, alt: "Detail of the stoneware mug's curved handle and glaze" },
  ],
  "marble-vanity-tray": [
    { photo: 6311975, fx: 0.5, fy: 0.54, alt: "Marble vanity tray holding candles on a warm wooden dresser" },
    { photo: 6311975, fx: 0.52, fy: 0.66, zoom: 1.65, alt: "Close-up of the rounded marble tray edge and tray styling" },
  ],
  "halo-wireless-headphones": [
    { photo: 3394650, fx: 0.5, fy: 0.5, alt: "Ivory wireless over-ear headphones on a soft neutral backdrop" },
    { photo: 3394665, fx: 0.5, fy: 0.5, alt: "Wireless over-ear headphones shown with cushioned earcups" },
  ],
  "pebble-bluetooth-speaker": [
    { photo: 6039721, fx: 0.5, fy: 0.5, alt: "Compact fabric-wrapped bluetooth speaker resting on warm wood" },
    { photo: 6039721, fx: 0.53, fy: 0.5, zoom: 1.85, alt: "Close-up of the speaker's woven fabric grille and controls" },
  ],
  "echo-wireless-earbuds": [
    { photo: 3825517, fx: 0.5, fy: 0.5, alt: "White wireless earbuds and pebble charging case on a soft white surface" },
    { photo: 36625733, fx: 0.5, fy: 0.5, alt: "Wireless earbuds resting open in their charging case in warm side light" },
  ],
  "arc-fast-charging-dock": [
    { photo: 33072751, fx: 0.5, fy: 0.5, alt: "Smartphone standing on a sculptural desktop charging stand beside a laptop" },
    { photo: 33072751, fx: 0.45, fy: 0.56, zoom: 1.8, alt: "Close-up of the charging dock's weighted base and upright phone" },
  ],
  "midnight-ribbon-gift-box": [
    { photo: 5872362, fx: 0.5, fy: 0.54, alt: "Two midnight-black keepsake gift boxes tied with white satin ribbon" },
    { photo: 5872362, fx: 0.37, fy: 0.56, zoom: 1.95, alt: "Detail of the satin ribbon bow on the midnight gift box" },
  ],
  "linen-bound-journal": [
    { photo: 6682959, fx: 0.54, fy: 0.5, alt: "Linen-bound blank journal in creamy pages resting on a soft knitted throw" },
    { photo: 8947463, fx: 0.5, fy: 0.5, alt: "Blank spiral-bound notebook with gold rings and a slim pen on a beige desk" },
  ],
  "brass-signature-pen": [
    { photo: 9786294, fx: 0.55, fy: 0.56, alt: "Gold-toned pen resting on handwritten paper in warm window light" },
    { photo: 372748, fx: 0.5, fy: 0.5, alt: "Macro detail of the pen's polished nib" },
  ],
  "celebration-gift-set": [
    { photo: 30263632, fx: 0.44, fy: 0.52, alt: "Ribboned gift box with a candle and folded knitwear in warm light" },
    { photo: 30263632, fx: 0.33, fy: 0.55, zoom: 1.9, alt: "Close-up of the pale satin bow and kraft gift wrapping" },
  ],
  "amber-reed-diffuser": [
    { photo: 6603480, fx: 0.5, fy: 0.55, alt: "Amber glass reed diffuser with natural reeds on soft white linen" },
    { photo: 8533213, fx: 0.5, fy: 0.56, alt: "Reed diffuser bottle with wooden cap and black reeds" },
  ],
  "minimalist-stone-watch": [
    { photo: 20022436, fx: 0.48, fy: 0.5, alt: "Minimalist dark-dial wristwatch with a gunmetal mesh strap on a pale surface" },
    { photo: 20022436, fx: 0.4, fy: 0.36, zoom: 1.9, alt: "Close-up of the minimalist watch face and slim markers" },
  ],
  "sahara-sunglasses": [
    { photo: 3999780, fx: 0.5, fy: 0.52, alt: "Round gold-rimmed sunglasses with smoke lenses on a dark surface" },
    { photo: 700728, fx: 0.48, fy: 0.48, alt: "Round sunglasses with a polished gold frame reflecting warm light" },
  ],
  "shea-charcoal-soap-trio": [
    { photo: 6187542, fx: 0.5, fy: 0.54, alt: "Handmade shea, oatmeal and activated charcoal soap bars stacked on hessian" },
    { photo: 6187542, fx: 0.52, fy: 0.46, zoom: 1.75, alt: "Close-up of the natural marbled soap bars and charcoal bar" },
  ],
  "cedar-amber-candle": [
    { photo: 7004674, fx: 0.5, fy: 0.55, alt: "Amber glass jar candle on a warm beige surface" },
    { photo: 7004682, fx: 0.46, fy: 0.55, alt: "Cedar and amber candle lit with a soft flame" },
  ],
  "lidded-woven-storage-basket": [
    { photo: 31390657, fx: 0.54, fy: 0.5, alt: "Lidded woven storage basket holding a folded cream throw by a bright window" },
    { photo: 8286097, fx: 0.5, fy: 0.5, alt: "Woven lidded basket with a cotton tie and leather handles in a pale room" },
  ],
  "hand-carved-serving-board": [
    { photo: 30910208, fx: 0.5, fy: 0.5, alt: "Round handled wooden serving board on a pale marble counter" },
    { photo: 30910231, fx: 0.5, fy: 0.5, alt: "Long wooden serving board with a hanging hole and twine on marble" },
  ],
  "borosilicate-glass-carafe": [
    { photo: 8183769, fx: 0.5, fy: 0.5, alt: "Clear glass carafe filled with water on a wooden tray with soft linen" },
    { photo: 8183769, fx: 0.52, fy: 0.48, zoom: 1.78, alt: "Close-up of the glass carafe's narrow neck and clean silhouette" },
  ],
  "tactile-mechanical-keyboard": [
    { photo: 32313567, fx: 0.5, fy: 0.5, alt: "Compact mechanical keyboard with warm cream keycaps on a wooden desk" },
    { photo: 32313566, fx: 0.5, fy: 0.5, alt: "Angled detail of the mechanical keyboard's tactile keycaps and case" },
  ],
  "slim-10000-power-bank": [
    { photo: 10104285, fx: 0.5, fy: 0.5, alt: "Smartphone paired with a compact power bank on a pale stone surface" },
    { photo: 14706040, fx: 0.42, fy: 0.5, alt: "Phone connected to a slim black power bank on a pale wooden table" },
  ],
  "usb-c-multiport-hub": [
    { photo: 4195408, fx: 0.52, fy: 0.5, alt: "Aluminium USB-C multiport hub connected to a laptop on a wooden desk" },
    { photo: 5576311, fx: 0.5, fy: 0.5, alt: "Minimal overhead view of a laptop linked to a USB-C hub on a white desk" },
  ],
  "hand-stitched-card-holder": [
    { photo: 37326681, fx: 0.5, fy: 0.5, alt: "Hand-stitched tan leather card holder on a cream backdrop" },
    { photo: 37326704, fx: 0.5, fy: 0.5, alt: "Hand-stitched dark brown leather card holder on a cream backdrop" },
  ],
  "canvas-market-tote": [
    { photo: 9869067, fx: 0.5, fy: 0.5, alt: "Natural cotton canvas market tote hanging against a soft grey wall" },
    { photo: 35685426, fx: 0.5, fy: 0.5, alt: "Structured canvas tote with contrast handles resting on a wooden bench" },
  ],
  "coffee-tasting-flight": [
    { photo: 8004552, fx: 0.5, fy: 0.5, alt: "Pour-over coffee dripper, white mug and freshly ground beans on warm oak" },
    { photo: 8004544, fx: 0.5, fy: 0.5, alt: "Pour-over coffee filter and roasted beans scattered across a wooden table" },
  ],
  "ceremonial-tea-sampler": [
    { photo: 8329979, fx: 0.5, fy: 0.5, alt: "Loose-leaf tea sampler with a glass teapot, steel infuser and lemon tea cup" },
    { photo: 8329985, fx: 0.5, fy: 0.5, alt: "Close-up of loose-leaf tea infusing beside a cup of tea with lemon" },
  ],
  "satin-contour-sleep-mask": [
    { photo: 6541429, fx: 0.43, fy: 0.52, zoom: 1.62, alt: "Silvery blue satin sleep mask resting on soft cream bedding" },
    { photo: 6541428, fx: 0.62, fy: 0.63, zoom: 1.65, alt: "Close-up of the satin sleep mask's smooth fabric and gathered strap" },
  ],
  "shea-hand-nourishing-cream": [
    { photo: 4938446, fx: 0.5, fy: 0.5, alt: "Blush-toned hand cream tube standing on a pale marble ledge" },
    { photo: 4736015, fx: 0.52, fy: 0.5, alt: "Shea hand cream tube styled on white marble with a small gold cap" },
  ],
};

const photoJobs = new Map();
async function downloadPhoto(id) {
  if (photoJobs.has(id)) return photoJobs.get(id);
  const job = (async () => {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const file = path.join(CACHE_DIR, `${id}.jpg`);
    if (fs.existsSync(file) && fs.statSync(file).size > 5000) return file;
    const tmp = `${file}.${process.pid}.part`;
    const url = `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1800`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Pexels photo ${id} returned HTTP ${res.status}`);
    fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
    fs.renameSync(tmp, file);
    return file;
  })().catch((err) => {
    photoJobs.delete(id);
    throw err;
  });
  photoJobs.set(id, job);
  return job;
}

async function render(entry) {
  const srcPath = await downloadPhoto(entry.photo);
  const meta = await sharp(srcPath).metadata();
  const fx = entry.fx ?? 0.5;
  const fy = entry.fy ?? 0.5;
  const zoom = entry.zoom ?? 1;
  const side = Math.floor(Math.min(meta.width, meta.height) / zoom);
  let left = Math.round(fx * meta.width - side / 2);
  let top = Math.round(fy * meta.height - side / 2);
  left = Math.max(0, Math.min(meta.width - side, left));
  top = Math.max(0, Math.min(meta.height - side, top));
  return sharp(srcPath)
    .extract({ left, top, width: side, height: side })
    .resize(SIZE, SIZE, { fit: "cover" })
    .modulate({ brightness: 1.015, saturation: 0.97 })
    .sharpen({ sigma: 0.6 })
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true, progressive: true })
    .toBuffer();
}

const requested = process.argv.slice(2);
const slugs = requested.length ? requested : Object.keys(PHOTO_MANIFEST);
fs.mkdirSync(OUT_DIR, { recursive: true });

let queue = slugs.flatMap((slug) => {
  const entries = PHOTO_MANIFEST[slug];
  if (!entries) throw new Error(`Unknown slug: ${slug}`);
  return entries.map((entry, i) => ({ slug, entry, out: path.join(OUT_DIR, i === 0 ? `${slug}.jpg` : `${slug}-${i + 1}.jpg`) }));
});
let failures = 0;
await Promise.all(
  Array.from({ length: 5 }, async () => {
    while (queue.length) {
      const job = queue.shift();
      try {
        const buf = await render(job.entry);
        fs.writeFileSync(job.out, buf);
        console.log(`ok  ${path.basename(job.out)}  ${(buf.length / 1024).toFixed(0)} KB  (Pexels ${job.entry.photo})`);
      } catch (err) {
        failures += 1;
        console.error(`FAIL ${job.out}: ${err?.message || err}`);
      }
    }
  }),
);
if (failures) process.exitCode = 1;
