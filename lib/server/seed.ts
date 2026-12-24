import "server-only";
import type { Db, Queryable } from "./db";
import { newId, hashPassword } from "./crypto";
import { DEFAULT_COMMERCE, DEFAULT_NOTIFICATIONS, DEFAULT_SITE } from "../shared";
import { SYNC_ORDER_NUMBER_SEQ_SQL } from "./schema-sql";

const CATEGORIES = [
  { slug: "home-living", name: "Home & Living", description: "Sculptural ceramics, lighting and textiles for considered spaces.", image: "/images/cat-home.svg", order: 1 },
  { slug: "electronics", name: "Electronics", description: "Refined audio and everyday tech that looks as good as it performs.", image: "/images/cat-electronics.svg", order: 2 },
  { slug: "gifts", name: "Gifts", description: "Thoughtfully wrapped gifts and keepsakes for every occasion.", image: "/images/cat-gifts.svg", order: 3 },
  { slug: "lifestyle", name: "Lifestyle", description: "Fragrance, accessories and rituals for a slower, better day.", image: "/images/cat-lifestyle.svg", order: 4 },
];

// Product photography lives in public/images/products/<slug>.jpg and <slug>-2.jpg.
// Alt text stays aligned with scripts/fetch-product-photos.mjs for accessibility.
const PRODUCT_PHOTO_ALTS: Record<string, [string, string]> = {
  "dune-ceramic-donut-vase": ["Cream ceramic donut vase lit by soft window light", "Beige ceramic donut vase styled on a wooden side table"],
  "onyx-arch-table-lamp": ["Table lamp with an amber glass body and ivory shade beside linen curtains", "Close-up of the lamp's warm ivory shade and glass neck"],
  "woven-accent-throw": ["Grey and cream striped woven throw folded on a sofa", "Neutral woven throws stacked to show their soft texture"],
  "stoneware-pour-over-mug-set": ["Two cream stoneware mugs with satin glaze on a wooden ledge", "Detail of the stoneware mug's curved handle and glaze"],
  "marble-vanity-tray": ["Marble vanity tray holding candles on a warm wooden dresser", "Close-up of the rounded marble tray edge and tray styling"],
  "halo-wireless-headphones": ["Ivory wireless over-ear headphones on a soft neutral backdrop", "Wireless over-ear headphones shown with cushioned earcups"],
  "pebble-bluetooth-speaker": ["Compact fabric-wrapped bluetooth speaker resting on warm wood", "Close-up of the speaker's woven fabric grille and controls"],
  "echo-wireless-earbuds": ["White wireless earbuds and pebble charging case on a soft white surface", "Wireless earbuds resting open in their charging case in warm side light"],
  "arc-fast-charging-dock": ["Smartphone standing on a sculptural desktop charging stand beside a laptop", "Close-up of the charging dock's weighted base and upright phone"],
  "midnight-ribbon-gift-box": ["Two midnight-black keepsake gift boxes tied with white satin ribbon", "Detail of the satin ribbon bow on the midnight gift box"],
  "linen-bound-journal": ["Linen-bound blank journal in creamy pages resting on a soft knitted throw", "Blank spiral-bound notebook with gold rings and a slim pen on a beige desk"],
  "brass-signature-pen": ["Gold-toned pen resting on handwritten paper in warm window light", "Macro detail of the pen's polished nib"],
  "celebration-gift-set": ["Ribboned gift box with a candle and folded knitwear in warm light", "Close-up of the pale satin bow and kraft gift wrapping"],
  "amber-reed-diffuser": ["Amber glass reed diffuser with natural reeds on soft white linen", "Reed diffuser bottle with wooden cap and black reeds"],
  "minimalist-stone-watch": ["Minimalist dark-dial wristwatch with a gunmetal mesh strap on a pale surface", "Close-up of the minimalist watch face and slim markers"],
  "sahara-sunglasses": ["Round gold-rimmed sunglasses with smoke lenses on a dark surface", "Round sunglasses with a polished gold frame reflecting warm light"],
  "shea-charcoal-soap-trio": ["Handmade shea, oatmeal and activated charcoal soap bars stacked on hessian", "Close-up of the natural marbled soap bars and charcoal bar"],
  "cedar-amber-candle": ["Amber glass jar candle on a warm beige surface", "Cedar and amber candle lit with a soft flame"],
  "lidded-woven-storage-basket": ["Lidded woven storage basket holding a folded cream throw by a bright window", "Woven lidded basket with a cotton tie and leather handles in a pale room"],
  "hand-carved-serving-board": ["Round handled wooden serving board on a pale marble counter", "Long wooden serving board with a hanging hole and twine on marble"],
  "borosilicate-glass-carafe": ["Clear glass carafe filled with water on a wooden tray with soft linen", "Close-up of the glass carafe's narrow neck and clean silhouette"],
  "tactile-mechanical-keyboard": ["Compact mechanical keyboard with warm cream keycaps on a wooden desk", "Angled detail of the mechanical keyboard's tactile keycaps and case"],
  "slim-10000-power-bank": ["Smartphone paired with a compact power bank on a pale stone surface", "Phone connected to a slim black power bank on a pale wooden table"],
  "usb-c-multiport-hub": ["Aluminium USB-C multiport hub connected to a laptop on a wooden desk", "Minimal overhead view of a laptop linked to a USB-C hub on a white desk"],
  "hand-stitched-card-holder": ["Hand-stitched tan leather card holder on a cream backdrop", "Hand-stitched dark brown leather card holder on a cream backdrop"],
  "canvas-market-tote": ["Natural cotton canvas market tote hanging against a soft grey wall", "Structured canvas tote with contrast handles resting on a wooden bench"],
  "coffee-tasting-flight": ["Pour-over coffee dripper, white mug and freshly ground beans on warm oak", "Pour-over coffee filter and roasted beans scattered across a wooden table"],
  "ceremonial-tea-sampler": ["Loose-leaf tea sampler with a glass teapot, steel infuser and lemon tea cup", "Close-up of loose-leaf tea infusing beside a cup of tea with lemon"],
  "satin-contour-sleep-mask": ["Silvery blue satin sleep mask resting on soft cream bedding", "Close-up of the satin sleep mask's smooth fabric and gathered strap"],
  "shea-hand-nourishing-cream": ["Blush-toned hand cream tube standing on a pale marble ledge", "Shea hand cream tube styled on white marble with a small gold cap"],
};

export function productPhotoUrl(slug: string, index = 0): string {
  return `/images/products/${slug}${index === 0 ? "" : `-${index + 1}`}.jpg`;
}

export function productPhotoAlt(slug: string, index = 0, fallback = "Product photo"): string {
  return PRODUCT_PHOTO_ALTS[slug]?.[index] ?? fallback;
}

const VENDORS = [
  {
    slug: "sankofa-sound", email: "sankofa@example.com", owner: "Kofi Asare", business: "Sankofa Sound", category: "Electronics", location: "East Legon, Accra", city: "Accra", region: "Greater Accra",
    description: "Accra-based audio atelier curating warm, precise sound for everyday listening. Every product is tested in-house and backed by a 12-month local warranty.",
    commission: 10, status: "approved",
  },
  {
    slug: "adinkra-home", email: "adinkra@example.com", owner: "Akosua Frimpong", business: "Adinkra Home", category: "Home & Living", location: "Osu, Accra", city: "Accra", region: "Greater Accra",
    description: "Small-batch homeware blending Ghanaian craft heritage with quiet, modern silhouettes — from stoneware to woven textiles.",
    commission: null, status: "approved",
  },
  {
    slug: "nkyea-studio", email: "nkyea@example.com", owner: "Yaw Mensah", business: "Nkyea Studio", category: "Beauty & Lifestyle", location: "Kumasi, Ashanti", city: "Kumasi", region: "Ashanti",
    description: "A lifestyle studio crafting fragrances, skincare and accessories inspired by the colours and calm of the Ashanti region.",
    commission: null, status: "approved",
  },
  {
    slug: "ohemaa-gifts", email: "ohemaa@example.com", owner: "Esi Owusu", business: "Ohemaa Gifts", category: "Gifts & Stationery", location: "Community 1, Tema", city: "Tema", region: "Greater Accra",
    description: "Curated gift boxes, stationery and keepsakes designed to make gifting effortless and memorable.",
    commission: null, status: "approved",
  },
  {
    slug: "volta-leather-co", email: "hello@volta-leather.example", owner: "Kwesi Agbeko", business: "Volta Leather Co.", category: "Fashion & Accessories", location: "Ho, Volta", city: "Ho", region: "Volta",
    description: "Hand-stitched leather goods made by artisans in the Volta Region. Applying to join ORVA as a marketplace partner.",
    commission: null, status: "pending",
  },
];

type SeedProduct = {
  slug: string;
  name: string;
  category: string;
  vendor: string | null;
  price: number;
  compareAt?: number;
  stock: number;
  featured?: boolean;
  daysAgo: number;
  short: string;
  description: string;
  delivery?: string;
  variants?: { name1: string; values1: [string, number, number][]; name2?: string; values2?: [string, number, number][] };
};

const DELIVERY_DEFAULT = "Dispatched within 24 hours of payment confirmation. Delivered in 2–5 business days across Ghana; delivery fee is calculated at checkout.";

const PRODUCTS: SeedProduct[] = [
  {
    slug: "dune-ceramic-donut-vase", name: "Dune Ceramic Donut Vase", category: "home-living", vendor: null, price: 280, compareAt: 340, stock: 24, featured: true, daysAgo: 62,
    short: "A sculptural donut vase in soft cream ceramic — beautiful with, or without, stems.",
    description: "The Dune vase is slip-cast in small batches from warm cream stoneware and finished with a matte, tactile glaze. Its rounded silhouette and generous centre opening make it a quiet statement piece on a console, shelf or dining table.\n\nStyle it with a single olive or eucalyptus branch, or let it stand alone as a piece of sculpture. Each vase is hand-finished, so subtle variations in tone make yours one of a kind.\n\n• Materials: glazed stoneware ceramic\n• Dimensions: 26 cm height × 22 cm width\n• Watertight — suitable for fresh stems\n• Wipe clean with a soft, damp cloth",
  },
  {
    slug: "onyx-arch-table-lamp", name: "Onyx Arch Table Lamp", category: "home-living", vendor: "adinkra-home", price: 520, stock: 12, featured: true, daysAgo: 9,
    short: "A brass-stemmed lamp with a deep navy shade and warm, honeyed glow.",
    description: "An elegant bedside or console lamp with a brushed brass arch stem, stone base and hand-stitched navy shade. The arched silhouette throws a soft, focused pool of warm light — ideal for reading corners and evening wind-downs.\n\n• Materials: brushed brass, natural stone, linen-blend shade\n• Height: 46 cm\n• E27 fitting, warm LED bulb included\n• Inline switch on a 1.6 m braided cord",
    delivery: "Handmade to order in Accra. Dispatched in 2–3 business days; delivered in 2–5 business days across Ghana.",
  },
  {
    slug: "woven-accent-throw", name: "Woven Accent Throw", category: "home-living", vendor: null, price: 210, stock: 30, featured: false, daysAgo: 70,
    short: "A soft, heavyweight throw woven in a calm cream and ink stripe.",
    description: "Woven from a breathable cotton-wool blend, the Woven Accent Throw adds texture and warmth to sofas, reading chairs and bed ends. The understated stripe — cream against ink — was drawn from our love of quiet, tonal interiors.\n\n• Materials: 70% cotton, 30% wool\n• Weight: 1.1 kg\n• Hand-knotted fringe on both ends\n• Gentle cold wash; dry flat",
    variants: { name1: "Size", values1: [["130 × 170 cm", 0, 14], ["150 × 200 cm", 4000, 16]] },
  },
  {
    slug: "stoneware-pour-over-mug-set", name: "Stoneware Pour-Over Mug Set", category: "home-living", vendor: "adinkra-home", price: 165, compareAt: 195, stock: 36, featured: false, daysAgo: 22,
    short: "Two generously sized stoneware mugs with a satin-matte reactive glaze.",
    description: "Slow mornings deserve good vessels. This set of two stoneware mugs is thrown in Accra and finished in a satin-matte glaze that pools beautifully at the rim. The curved handle sits comfortably in hand and the wide base keeps drinks warmer for longer.\n\n• Set of 2 mugs, 320 ml each\n• Materials: high-fired stoneware\n• Dishwasher and microwave safe\n• Choose from two glaze colours",
    variants: { name1: "Colour", values1: [["Cream", 0, 20], ["Slate", 0, 16]] },
  },
  {
    slug: "marble-vanity-tray", name: "Marble Vanity Tray", category: "home-living", vendor: null, price: 190, stock: 18, featured: false, daysAgo: 6,
    short: "A rounded marble tray for perfumes, jewellery and the little things.",
    description: "Cut from natural marble with softly rounded corners and a honed, non-glossy finish, this tray brings order to dressers, bathroom counters and entryway consoles. Each tray carries its own natural veining, meaning no two are alike.\n\n• Materials: natural marble, honed finish\n• Dimensions: 30 × 18 cm\n• Protective felt pads underneath\n• Wipe clean; avoid acidic cleaners",
  },
  {
    slug: "halo-wireless-headphones", name: "Halo Wireless Headphones", category: "electronics", vendor: "sankofa-sound", price: 690, compareAt: 820, stock: 20, featured: true, daysAgo: 48,
    short: "Over-ear wireless headphones with 40-hour battery and balanced, warm sound.",
    description: "The Halo is our signature over-ear headphone: deep, cushioned earcups, a feather-light headband and a tuning that favours warm, balanced detail across everything from highlife to podcasts. Active noise cancellation softens the room without flattening the music.\n\n• Bluetooth 5.3, multipoint pairing\n• 40 hours playback (ANC on), 10 min quick-charge for 5 hours\n• 40 mm custom drivers, warm-neutral tuning\n• Memory-foam earcups wrapped in vegan leather\n• Folds flat; includes woven carry pouch and USB-C cable\n• 12-month local warranty via Sankofa Sound",
    delivery: "Ships from Sankofa Sound in Accra within 24 hours of payment. Delivered in 1–3 business days in Greater Accra, 2–5 business days nationwide.",
  },
  {
    slug: "pebble-bluetooth-speaker", name: "Pebble Bluetooth Speaker", category: "electronics", vendor: "sankofa-sound", price: 350, stock: 26, featured: true, daysAgo: 11,
    short: "A palm-sized speaker with room-filling sound and a fabric-wrapped finish.",
    description: "Small enough to carry between rooms, warm enough to fill them. The Pebble pairs a full-range driver with a passive bass radiator for a rich, friendly sound, wrapped in a woven fabric that looks at home on any shelf.\n\n• 12 hours playtime, USB-C charging\n• IPX5 splash resistance\n• Bluetooth 5.2 with 30 m range\n• Stereo pairing with a second Pebble\n• Dimensions: 9 cm diameter × 11 cm height",
    delivery: "Ships from Sankofa Sound in Accra within 24 hours of payment. Delivered in 1–3 business days in Greater Accra, 2–5 business days nationwide.",
  },
  {
    slug: "echo-wireless-earbuds", name: "Echo Wireless Earbuds", category: "electronics", vendor: null, price: 420, stock: 34, featured: false, daysAgo: 76,
    short: "Compact true-wireless earbuds with a pebble charging case and clear calls.",
    description: "Echo earbuds are tuned for everyday listening — clear voices for calls, snug silicone tips for the commute and a pocketable pebble case that tops them up three times over. Touch controls handle music, calls and voice assistants.\n\n• 6 hours per charge, 24 hours with the case\n• Dual microphones with environmental noise reduction\n• IPX4 sweat resistance\n• USB-C fast charging\n• Includes three sizes of ear tips",
  },
  {
    slug: "arc-fast-charging-dock", name: "Arc Fast Charging Dock", category: "electronics", vendor: "sankofa-sound", price: 240, stock: 22, featured: false, daysAgo: 15,
    short: "A sculptural 3-in-1 charging stand for phone, earbuds and watch.",
    description: "A desk-worthy charging dock with a weighted stone base and an arched aluminium arm. Charge your phone upright so notifications stay visible, with dedicated pads for earbuds and a smartwatch.\n\n• 15 W fast wireless charging for phones\n• 3-in-1: phone + earbuds + watch\n• Weighted stone base, non-slip underside\n• Includes USB-C cable; wall adapter not included\n• Foreign object detection for safe charging",
    delivery: "Ships from Sankofa Sound in Accra within 24 hours of payment. Delivered in 1–3 business days in Greater Accra, 2–5 business days nationwide.",
  },
  {
    slug: "midnight-ribbon-gift-box", name: "Midnight Ribbon Gift Box", category: "gifts", vendor: "ohemaa-gifts", price: 320, stock: 28, featured: true, daysAgo: 58,
    short: "A deep navy keepsake box, wrapped by hand with a satin ribbon bow.",
    description: "Our signature gift box arrives hand-wrapped in deep midnight navy with a matching satin ribbon and a blank cream gift card. Empty and ready to fill with something personal — or let our team curate the contents for you.\n\n• Rigid keepsake box with magnetic close\n• Dimensions: 26 × 20 × 10 cm (Classic) or 34 × 26 × 12 cm (Grand)\n• Includes satin ribbon, tissue wrap and gift card\n• Outer protective delivery carton included",
    delivery: "Hand-wrapped by Ohemaa Gifts in Tema within 24 hours of payment. Delivered in 2–5 business days across Ghana.",
    variants: { name1: "Size", values1: [["Classic", 0, 14], ["Grand", 9000, 14]] },
  },
  {
    slug: "linen-bound-journal", name: "Linen Bound Journal", category: "gifts", vendor: null, price: 95, stock: 60, featured: false, daysAgo: 4,
    short: "A linen-bound notebook with gold foil detailing and 192 lay-flat pages.",
    description: "A daily writing companion with a linen-wrapped cover, gold foil detailing and a matching elastic closure. Inside, 192 pages of thick, fountain-pen-friendly cream paper lie flat thanks to the stitched binding.\n\n• A5 (14.8 × 21 cm), 192 pages\n• 120 gsm acid-free paper, dot grid\n• Linen hardcover with gold foil\n• Elastic closure, ribbon marker and back pocket",
  },
  {
    slug: "brass-signature-pen", name: "Brass Signature Pen", category: "gifts", vendor: "ohemaa-gifts", price: 120, compareAt: 150, stock: 45, featured: false, daysAgo: 33,
    short: "A weighty brass rollerball pen that ages beautifully with use.",
    description: "Balanced, weighty and quietly handsome. The Signature Pen is machined from solid brass with a smooth black ink rollerball refill, developing a warm patina that is uniquely yours over time. Supplied in a slim gift sleeve.\n\n• Solid brass body, brushed finish\n• Schmidt-style rollerball refill (black, 0.7 mm)\n• Length: 13.8 cm, weight: 34 g\n• Refillable — standard rollerball refills fit",
    delivery: "Dispatched by Ohemaa Gifts in Tema within 24 hours of payment. Delivered in 2–5 business days across Ghana.",
  },
  {
    slug: "celebration-gift-set", name: "Celebration Gift Set", category: "gifts", vendor: "ohemaa-gifts", price: 450, stock: 16, featured: true, daysAgo: 20,
    short: "A ready-to-give trio: scented candle, diffuser and brass pen in a ribboned box.",
    description: "Our most-loved gift set brings together three ORVA favourites in one hand-wrapped keepsake box: a Cedar & Amber candle, an Amber Reed Diffuser (100 ml) and a Brass Signature Pen. A cream message card is included so you can add a personal note at checkout.\n\n• Cedar & Amber Candle (220 g)\n• Amber Reed Diffuser (100 ml)\n• Brass Signature Pen in gift sleeve\n• Arrives in a Midnight Ribbon Gift Box",
    delivery: "Hand-wrapped by Ohemaa Gifts in Tema within 24 hours of payment. Delivered in 2–5 business days across Ghana.",
  },
  {
    slug: "amber-reed-diffuser", name: "Amber Reed Diffuser", category: "lifestyle", vendor: "nkyea-studio", price: 260, compareAt: 300, stock: 32, featured: true, daysAgo: 54,
    short: "Amber, cedarwood and a hint of citrus — slowly released through black reeds.",
    description: "A warm, grounding home fragrance blending amber, cedarwood and a bright lift of citrus. The apothecary-style amber glass and matte black reeds sit beautifully on a shelf or bedside table, releasing scent for up to twelve weeks.\n\n• Notes: amber, cedarwood, bergamot\n• Up to 12 weeks of fragrance\n• Includes 6 black fibre reeds\n• Do not place directly on polished or painted surfaces",
    delivery: "Blended and bottled by Nkyea Studio in Kumasi. Dispatched within 24 hours; delivered in 2–5 business days across Ghana.",
    variants: { name1: "Size", values1: [["100 ml", 0, 18], ["200 ml", 10000, 14]] },
  },
  {
    slug: "minimalist-stone-watch", name: "Minimalist Stone Watch", category: "lifestyle", vendor: null, price: 580, stock: 14, featured: true, daysAgo: 8,
    short: "A pared-back timepiece with a gunmetal mesh strap and sapphire glass.",
    description: "Clean lines, a deep navy dial and a slim gunmetal mesh strap. The Minimalist Stone Watch is designed to go everywhere — office, dinner, weekend — with sapphire crystal glass and 5 ATM water resistance.\n\n• 38 mm stainless case, gunmetal finish\n• Japanese quartz movement\n• Sapphire crystal glass, 5 ATM water resistant\n• Milanaise mesh strap with quick-release clasp\n• 2-year movement warranty",
  },
  {
    slug: "sahara-sunglasses", name: "Sahara Sunglasses", category: "lifestyle", vendor: "nkyea-studio", price: 220, stock: 0, featured: false, daysAgo: 27,
    short: "Round acetate frames with warm gold rims and UV400 smoke lenses.",
    description: "Round, slightly oversized frames in glossy ink acetate with warm gold rims and UV400 smoke lenses. Lightweight enough for all-day wear and flattering on most face shapes.\n\n• UV400 protective smoke lenses\n• Hand-polished acetate frame, gold-tone metal rim\n• Includes vegan leather case and microfibre cloth\n• Frame width: 146 mm",
    delivery: "Dispatched by Nkyea Studio in Kumasi within 24 hours of payment. Delivered in 2–5 business days across Ghana.",
  },
  {
    slug: "shea-charcoal-soap-trio", name: "Shea & Charcoal Soap Trio", category: "lifestyle", vendor: "nkyea-studio", price: 130, stock: 50, featured: false, daysAgo: 39,
    short: "Three cold-pressed bars — shea butter, activated charcoal and oat milk.",
    description: "A trio of cold-pressed bars made in Kumasi with unrefined shea butter, activated charcoal and colloidal oat milk. Gently cleansing and richly moisturising, with no synthetic fragrance or palm oil.\n\n• 3 × 110 g bars\n• Shea Butter, Activated Charcoal, Oat Milk\n• Palm-oil free, cold-pressed, plastic-free wrapping\n• Suitable for face and body",
    delivery: "Dispatched by Nkyea Studio in Kumasi within 24 hours of payment. Delivered in 2–5 business days across Ghana.",
  },
  {
    slug: "cedar-amber-candle", name: "Cedar & Amber Candle", category: "lifestyle", vendor: null, price: 180, compareAt: 210, stock: 40, featured: false, daysAgo: 66,
    short: "A hand-poured soy candle with cedarwood, amber and soft smoke.",
    description: "Hand-poured in frosted glass with a natural cotton wick and a cotton-linen label. Cedar & Amber fills a room with warm woodsmoke, soft amber and a touch of vetiver — our idea of an evening well spent.\n\n• 220 g natural soy wax, approximately 45 hours burn time\n• Notes: cedarwood, amber, vetiver\n• Cotton wick, phthalate-free fragrance\n• Trim wick to 5 mm before each burn",
    variants: { name1: "Size", values1: [["220 g", 0, 24], ["400 g", 12000, 16]] },
  },
];

// Added in the catalogue expansion: applied to fresh seeds and synced into existing databases.
const ADDITIONAL_PRODUCTS: SeedProduct[] = [
  {
    slug: "lidded-woven-storage-basket", name: "Lidded Woven Storage Basket", category: "home-living", vendor: "adinkra-home", price: 230, compareAt: 260, stock: 24, featured: true, daysAgo: 5,
    short: "A hand-woven lidded basket with leather handles for throws, laundry or small toys.",
    description: "Woven by artisans in Bolgatanga from durable elephant grass and finished with soft leather handles, this lidded basket brings quiet order to any room. Its fitted lid keeps contents neat and dust-free.\n\n• Hand-woven elephant grass with leather handles\n• Medium: 32 cm diameter × 38 cm height\n• Large: 38 cm diameter × 45 cm height\n• Spot clean with a damp cloth; air dry away from direct sun\n• Each basket is hand-woven, so shape and tone vary slightly",
    variants: { name1: "Size", values1: [["Medium", 0, 14], ["Large", 5000, 10]] },
  },
  {
    slug: "hand-carved-serving-board", name: "Hand-Carved Serving Board", category: "home-living", vendor: "adinkra-home", price: 175, compareAt: 200, stock: 26, featured: false, daysAgo: 12,
    short: "A solid teak serving board shaped and finished by hand, with a hanging hole.",
    description: "Cut from a single plank of sustainably sourced teak and shaped by hand in Accra, this serving board moves easily from kitchen prep to a table spread of breads and cheeses. The rounded handle makes it easy to hang when not in use.\n\n• Solid teak wood, food-safe oil finish\n• Dimensions: 38 × 18 × 1.8 cm\n• Rounded handle with hanging hole\n• Hand wash in warm soapy water and dry immediately\n• Re-oil monthly with food-grade mineral or coconut oil\n• Natural grain varies from board to board",
  },
  {
    slug: "borosilicate-glass-carafe", name: "Borosilicate Glass Carafe", category: "home-living", vendor: "adinkra-home", price: 145, stock: 32, featured: false, daysAgo: 18,
    short: "A light, hand-blown glass carafe with a quiet silhouette for water, juice or flowers.",
    description: "Blown from heat-resistant borosilicate glass, this carafe is light in hand and clear enough to showcase water, iced tea or a few flowers from the garden. The narrow neck holds a steady pour; the two-glass set includes a matching tumbler.\n\n• Borosilicate glass, heat resistant up to 120°C\n• 1 L carafe, 18 cm height\n• Two-glass set includes one 300 ml tumbler\n• Dishwasher safe; hand wash recommended\n• Not suitable for stovetop or open flame",
    variants: { name1: "Set", values1: [["Carafe only", 0, 20], ["Carafe + 2 glasses", 6000, 12]] },
  },
  {
    slug: "tactile-mechanical-keyboard", name: "Tactile Mechanical Keyboard", category: "electronics", vendor: "sankofa-sound", price: 540, compareAt: 620, stock: 18, featured: true, daysAgo: 7,
    short: "A compact 68-key mechanical keyboard with warm cream keycaps and a soft, quiet thock.",
    description: "A desk companion built for long writing sessions. The aluminium case, gasket mount and pre-lubed tactile switches give every keystroke a soft, rounded response without disturbing the room. Connects over Bluetooth to three devices, 2.4 GHz, or USB-C.\n\n• 68-key compact layout, tactile switches\n• Gasket-mounted aluminium case with sound-dampening foam\n• PBT keycaps in warm cream and ink tones\n• Tri-mode: Bluetooth 5.1 (3 devices), 2.4 GHz, wired USB-C\n• Approx. 3,000 mAh battery; up to 120 hours with backlight off\n• Includes keycap puller, USB-C cable and quick-start guide\n• 12-month local warranty via Sankofa Sound",
    delivery: "Ships from Sankofa Sound in Accra within 24 hours of payment. Delivered in 1–3 business days in Greater Accra, 2–5 business days nationwide.",
  },
  {
    slug: "slim-10000-power-bank", name: "Slim 10,000 mAh Power Bank", category: "electronics", vendor: "sankofa-sound", price: 185, compareAt: 220, stock: 40, featured: false, daysAgo: 14,
    short: "A pocket-thin 10,000 mAh power bank with 20 W USB-C fast charging.",
    description: "Small enough for a jacket pocket and powerful enough to charge a phone three times over. The Slim delivers 20 W USB-C PD output and a 18 W USB-A port, and recharges itself quickly between trips.\n\n• 10,000 mAh capacity, 20 W USB-C PD output\n• Additional 18 W USB-A port\n• Digital indicator for remaining charge\n• Recharges in about 4 hours with a 20 W charger\n• Includes USB-C to USB-C cable and travel pouch\n• Airline-friendly capacity; over-charge and short-circuit protection",
    delivery: "Ships from Sankofa Sound in Accra within 24 hours of payment. Delivered in 1–3 business days in Greater Accra, 2–5 business days nationwide.",
  },
  {
    slug: "usb-c-multiport-hub", name: "USB-C Multiport Hub", category: "electronics", vendor: "sankofa-sound", price: 260, stock: 28, featured: false, daysAgo: 20,
    short: "A seven-port aluminium hub that adds HDMI, card readers and fast data to any USB-C laptop.",
    description: "Turn one USB-C port into a full desk setup. The sculpted aluminium hub adds 4K HDMI, gigabit Ethernet, two USB-A ports, USB-C data, SD and microSD readers — all in a slim body that travels in a laptop sleeve.\n\n• HDMI up to 4K at 30 Hz\n• Gigabit Ethernet, 2× USB-A 3.2 Gen 1, USB-C data\n• SD and microSD UHS-I card readers\n• 100 W USB-C pass-through charging\n• Plug and play with Windows, macOS, iPadOS and Android\n• Aluminium casing; braided 20 cm tail\n• 12-month local warranty via Sankofa Sound",
    delivery: "Ships from Sankofa Sound in Accra within 24 hours of payment. Delivered in 1–3 business days in Greater Accra, 2–5 business days nationwide.",
  },
  {
    slug: "hand-stitched-card-holder", name: "Hand-Stitched Card Holder", category: "gifts", vendor: "nkyea-studio", price: 150, stock: 34, featured: false, daysAgo: 10,
    short: "A slim vegetable-tanned leather card holder, cut and saddle-stitched by hand.",
    description: "Made for the person who carries only the essentials. Four card slots and a central pocket for folded notes sit in a slim profile that slips into a front pocket. The vegetable-tanned leather is burnished at the edges and softens into a rich patina with daily use.\n\n• Full-grain vegetable-tanned leather\n• Four card slots and a central note pocket\n• Hand-saddle-stitched with waxed linen thread\n• Dimensions: 10.5 × 7.5 cm\n• Choice of tan or espresso\n• Arrives in a cotton dust bag; no plastic packaging",
    variants: { name1: "Colour", values1: [["Tan", 0, 20], ["Espresso", 0, 14]] },
  },
  {
    slug: "canvas-market-tote", name: "Canvas Market Tote", category: "gifts", vendor: "adinkra-home", price: 140, compareAt: 165, stock: 42, featured: false, daysAgo: 8,
    short: "A sturdy organic-cotton tote with an inside pocket and reinforced leather handles.",
    description: "Built for market runs, beach days and everyday errands, this roomy tote is cut from heavyweight organic cotton canvas and finished with vegetable-tanned leather handles. A boxed base helps it stand upright, and an interior pocket keeps keys and phone in reach.\n\n• 16 oz organic cotton canvas, unbleached\n• Dimensions: 38 × 40 × 12 cm; handle drop 24 cm\n• Reinforced leather handles and base gusset\n• Interior slip pocket; magnetic closure\n• Machine wash cold on gentle, air dry\n• Holds up to 12 kg",
  },
  {
    slug: "coffee-tasting-flight", name: "Coffee Tasting Flight", category: "lifestyle", vendor: "nkyea-studio", price: 245, stock: 30, featured: true, daysAgo: 3,
    short: "Three single-origin Ghanaian roasts with a glass pour-over dripper and paper filters.",
    description: "A slow-morning tour of three small-lot coffees roasted in Accra — bright Volta highlands, rounded Ashanti honey and deep cocoa-toned forest blend. Each is ground to order or supplied as whole beans, with a glass dripper and filters to brew them at home.\n\n• 3 × 150 g single-origin coffees\n• Glass pour-over dripper + 40 natural paper filters\n• Tasting card with origin, notes and brew recipe\n• Choice of whole bean or ground for filter\n• Roasted to order and dispatched within 24 hours\n• Best enjoyed within 6 weeks of roasting",
    variants: { name1: "Grind", values1: [["Whole bean", 0, 18], ["Filter ground", 0, 12]] },
  },
  {
    slug: "ceremonial-tea-sampler", name: "Ceremonial Tea Sampler", category: "lifestyle", vendor: "nkyea-studio", price: 195, stock: 32, featured: false, daysAgo: 16,
    short: "Six loose-leaf teas — from bright hibiscus to grassy green — with a steel infuser.",
    description: "Six generous pouches of loose-leaf tea make this a gentle way to explore a new ritual. From tart hibiscus and ginger to sencha, rooibos, jasmine green and a smoky black, each is packed in a resealable kraft pouch with steeping notes.\n\n• 6 × 40 g loose-leaf teas\n• Includes stainless-steel ball infuser tongs\n• Notes: hibiscus, ginger, sencha, rooibos, jasmine green, smoky black\n• Caffeine-free options included\n• Resealable, plastic-free kraft pouches\n• Steeping guide inside the lid",
  },
  {
    slug: "satin-contour-sleep-mask", name: "Satin Contour Sleep Mask", category: "lifestyle", vendor: "nkyea-studio", price: 95, stock: 48, featured: false, daysAgo: 24,
    short: "A padded satin eye mask with contoured eye cups and a soft adjustable strap.",
    description: "A small ritual for deeper rest. The padded contour cups sit away from the eyes so there is no pressure or smudged skincare, while the silky satin front feels cool and gentle against the skin. An adjustable strap keeps it comfortably in place all night.\n\n• Mulberry satin front, breathable cotton lining\n• Contoured padded eye cups block light without pressure\n• Adjustable elastic strap with soft slider\n• One size fits most adults\n• Hand wash cold, dry flat; do not bleach\n• Includes a matching satin travel pouch",
  },
  {
    slug: "shea-hand-nourishing-cream", name: "Shea Hand Nourishing Cream", category: "lifestyle", vendor: "nkyea-studio", price: 85, compareAt: 100, stock: 56, featured: false, daysAgo: 19,
    short: "A rich, fast-absorbing hand cream with unrefined shea butter and a clean cedar-amber scent.",
    description: "Blended in Kumasi with unrefined shea butter, coconut oil and vitamin E, this rich cream melts into dry hands without a greasy finish. A soft trace of cedarwood and amber leaves a calm, clean scent that lingers lightly.\n\n• 60 ml aluminium tube; recyclable cap\n• Key ingredients: unrefined shea butter, coconut oil, glycerin, vitamin E\n• Notes: cedarwood, amber, soft citrus\n• Free from parabens, mineral oil and synthetic dyes\n• Scented with essential oils and phthalate-free fragrance\n• Patch test on a small area first; for external use only",
  },
];

const DEMO_CUSTOMERS = [
  { first: "Ama", last: "Mensah", email: "ama@example.com", phone: "024 555 0101", city: "East Legon", region: "Greater Accra", line1: "14 Boundary Road, East Legon", label: "Home" },
  { first: "Kwame", last: "Boateng", email: "kwame@example.com", phone: "020 555 0102", city: "Kumasi", region: "Ashanti", line1: "7 Ahodwo Roundabout", label: "Home" },
  { first: "Efua", last: "Asante", email: "efua@example.com", phone: "055 555 0103", city: "Cantonments", region: "Greater Accra", line1: "3 Liberation Close", label: "Home" },
];
type SeedItem = { slug: string; qty: number; variantIndex?: number };
type SeedOrder = {
  number: string;
  customer: number;
  daysAgo: number;
  status: string;
  items: SeedItem[];
  fulfilment?: "delivery" | "pickup";
  note?: string;
  refund?: { amountRatio: number; reason: string; restock: boolean };
};

export const DEMO_PASSWORD = "OrvaDemo123";
export const VENDOR_DEMO_PASSWORD = "VendorDemo123";

/**
 * Upgrades the demo catalogue's generated SVG placeholders to the curated
 * product photography shipped in public/images/products/. Runs once per
 * database and never overwrites images an admin has replaced with uploads.
 */
export async function syncDemoProductPhotos(db: Db): Promise<void> {
  const done = await db.query<{ value: any }>("SELECT value FROM settings WHERE key = 'catalog_photos_v2'");
  if (done.rows[0]) return;
  await db.tx(async (q) => {
    await q.query("SELECT pg_advisory_xact_lock(hashtext('orva_catalog_photos_v2'))");
    const again = await q.query<{ value: any }>("SELECT value FROM settings WHERE key = 'catalog_photos_v2'");
    if (again.rows[0]) return;

    for (const [slug, alts] of Object.entries(PRODUCT_PHOTO_ALTS)) {
      const oldPrimary = `/images/products/${slug}.svg`;
      const oldAlternate = `/images/products/${slug}-2.svg`;
      await q.query("UPDATE product_images SET url = $3, alt = $4 WHERE url = $2 AND product_id IN (SELECT id FROM products WHERE slug = $1)", [
        slug, oldPrimary, productPhotoUrl(slug, 0), alts[0],
      ]);
      await q.query("UPDATE product_images SET url = $3, alt = $4 WHERE url = $2 AND product_id IN (SELECT id FROM products WHERE slug = $1)", [
        slug, oldAlternate, productPhotoUrl(slug, 1), alts[1],
      ]);
      await q.query("UPDATE order_items SET image_url = $2 WHERE image_url = $1", [oldPrimary, productPhotoUrl(slug, 0)]);
    }

    await q.query("INSERT INTO settings (key, value) VALUES ('catalog_photos_v2', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()", [
      JSON.stringify({ version: 2, appliedAt: new Date().toISOString(), products: Object.keys(PRODUCT_PHOTO_ALTS).length }),
    ]);
  });
}

function ago(days: number, hour = 10, minute = 15): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function roundMoney(minor: number): number {
  return Math.round(minor);
}

export async function bootstrapSeed(db: Db): Promise<void> {
  const existing = await db.query<{ value: any }>("SELECT value FROM settings WHERE key = 'bootstrap'");
  if (existing.rows[0]) return;

  await db.tx(async (q) => {
    // Re-check inside the transaction (Postgres advisory lock guards multi-instance boots).
    await q.query("SELECT pg_advisory_xact_lock(hashtext('orva_bootstrap_seed'))");
    const again = await q.query<{ value: any }>("SELECT value FROM settings WHERE key = 'bootstrap'");
    if (again.rows[0]) return;

    await q.query(
      `INSERT INTO settings (key, value) VALUES ('site', $1::jsonb), ('commerce', $2::jsonb), ('notifications', $3::jsonb) ON CONFLICT (key) DO NOTHING`,
      [JSON.stringify(DEFAULT_SITE), JSON.stringify(DEFAULT_COMMERCE), JSON.stringify(DEFAULT_NOTIFICATIONS)],
    );

    const catCount = await q.query<{ c: number }>("SELECT count(*)::int AS c FROM categories");
    let seededDemo = false;
    if (Number(catCount.rows[0]?.c ?? 0) === 0) {
      await seedCatalog(q);
      // Demo data is opt-in in production (SEED_DEMO=true) and on by default only in development.
      const demo = process.env.SEED_DEMO === "true" || (process.env.SEED_DEMO === undefined && process.env.NODE_ENV !== "production");
      if (demo) {
        seededDemo = await seedDemo(q);
      }
    }
    // Demo orders use fixed numbers (ORV-1001…); move the sequence past them before any
    // real checkout calls nextval(), otherwise the first order collides with a seeded one.
    await q.query(SYNC_ORDER_NUMBER_SEQ_SQL);
    await q.query("INSERT INTO settings (key, value) VALUES ('bootstrap', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [
      JSON.stringify({ version: 1, catalogSeeded: true, demoSeeded: seededDemo, seededAt: new Date().toISOString() }),
    ]);
  });
}

async function seedCatalog(q: Queryable): Promise<void> {
  const catIds = new Map<string, string>();
  for (const c of CATEGORIES) {
    const id = newId("cat");
    catIds.set(c.slug, id);
    await q.query("INSERT INTO categories (id, name, slug, description, image_url, sort_order, is_active) VALUES ($1,$2,$3,$4,$5,$6,TRUE)", [id, c.name, c.slug, c.description, c.image, c.order]);
  }
  const vendorIds = new Map<string, string>();
  for (const v of VENDORS) {
    const id = newId("ven");
    vendorIds.set(v.slug, id);
    const pw = await hashPassword(VENDOR_DEMO_PASSWORD);
    const created = ago(v.status === "approved" ? 90 : 2);
    await q.query(
      `INSERT INTO vendors (id, slug, owner_name, business_name, email, phone, password_hash, description, business_category, location, city, region,
         status, commission_rate, email_verified_at, approved_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$17)`,
      [id, v.slug, v.owner, v.business, v.email, "030 000 0000", pw, v.description, v.category, v.location, v.city, v.region, v.status, v.commission, v.status === "approved" ? created : null, v.status === "approved" ? created : null, created],
    );
    await q.query("INSERT INTO vendor_status_history (id, vendor_id, status, note, actor_type) VALUES ($1,$2,$3,$4,'system')", [
      newId("vsh"),
      id,
      "pending",
      "Vendor application submitted.",
    ]);
    if (v.status === "approved") {
      await q.query("INSERT INTO vendor_status_history (id, vendor_id, status, note, actor_type, created_at) VALUES ($1,$2,'approved','Application approved. Store published on ORVA.','system',$3)", [
        newId("vsh"),
        id,
        created,
      ]);
    }
  }
  await seedProducts(q, PRODUCTS, vendorIds, catIds);
  await seedProducts(q, ADDITIONAL_PRODUCTS, vendorIds, catIds);
}

async function seedProducts(q: Queryable, list: SeedProduct[], vendorIds: Map<string, string>, catIds: Map<string, string>): Promise<void> {
  for (const p of list) {
    const id = newId("prd");
    const created = ago(p.daysAgo, 9 + (p.slug.length % 8));
    await q.query(
      `INSERT INTO products (id, vendor_id, category_id, name, slug, description, short_description, price_minor, compare_at_price_minor, sku, stock_quantity,
         low_stock_threshold, status, approval_status, is_featured, delivery_info, published_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,5,'published','approved',$12,$13,$14,$14,$14)`,
      [
        id,
        p.vendor ? vendorIds.get(p.vendor) : null,
        catIds.get(p.category),
        p.name,
        p.slug,
        p.description,
        p.short,
        Math.round(p.price * 100),
        p.compareAt ? Math.round(p.compareAt * 100) : null,
        `ORV-${p.slug.slice(0, 10).toUpperCase().replace(/[^A-Z0-9]/g, "")}-${p.slug.length}`,
        p.variants ? p.variants.values1.reduce((s, v) => s + v[2], 0) : p.stock,
        Boolean(p.featured),
        p.delivery || DELIVERY_DEFAULT,
        created,
      ],
    );
    await q.query("INSERT INTO product_images (id, product_id, url, alt, sort_order, created_at) VALUES ($1,$2,$3,$4,0,$5), ($6,$2,$7,$8,1,$5)", [
      newId("pim"),
      id,
      productPhotoUrl(p.slug, 0),
      productPhotoAlt(p.slug, 0, p.name),
      created,
      newId("pim"),
      productPhotoUrl(p.slug, 1),
      productPhotoAlt(p.slug, 1, `${p.name} — alternate view`),
    ]);
    if (p.variants) {
      const v = p.variants;
      let order = 0;
      if (v.name2 && v.values2) {
        for (const [val1, delta1, stock1] of v.values1) {
          for (const [val2, delta2, stock2] of v.values2) {
            await q.query(
              "INSERT INTO product_variants (id, product_id, option1_name, option1_value, option2_name, option2_value, price_minor, stock_quantity, sku, is_active, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,$10)",
              [newId("var"), id, v.name1, val1, v.name2, val2, Math.round(p.price * 100) + delta1 + delta2, Math.min(stock1, stock2), `${p.slug.slice(0, 12)}-${order}`, order],
            );
            order += 1;
          }
        }
      } else {
        for (const [val1, delta1, stock1] of v.values1) {
          await q.query(
            "INSERT INTO product_variants (id, product_id, option1_name, option1_value, price_minor, stock_quantity, sku, is_active, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8)",
            [newId("var"), id, v.name1, val1, Math.round(p.price * 100) + delta1, stock1, `${p.slug.slice(0, 12)}-${order}`, order],
          );
          order += 1;
        }
      }
    }
  }
}

/**
 * Adds the catalogue-expansion products to an already-seeded database (local PGlite
 * or hosted Supabase Postgres) exactly once. Fresh installs already receive them
 * via bootstrapSeed, so this is a no-op there.
 */
export async function syncExpandedCatalog(db: Db): Promise<void> {
  const done = await db.query<{ value: any }>("SELECT value FROM settings WHERE key = 'catalog_expansion_v1'");
  if (done.rows[0]) return;
  await db.tx(async (q) => {
    await q.query("SELECT pg_advisory_xact_lock(hashtext('orva_catalog_expansion_v1'))");
    const again = await q.query<{ value: any }>("SELECT value FROM settings WHERE key = 'catalog_expansion_v1'");
    if (again.rows[0]) return;

    const existing = await q.query<{ slug: string }>("SELECT slug FROM products");
    const existingSlugs = new Set(existing.rows.map((r) => r.slug));
    const missing = ADDITIONAL_PRODUCTS.filter((p) => !existingSlugs.has(p.slug));

    if (missing.length) {
      const [vendors, cats] = await Promise.all([
        q.query<{ id: string; slug: string }>("SELECT id, slug FROM vendors"),
        q.query<{ id: string; slug: string }>("SELECT id, slug FROM categories"),
      ]);
      const vendorIds = new Map(vendors.rows.map((v) => [v.slug, v.id]));
      const catIds = new Map(cats.rows.map((c) => [c.slug, c.id]));
      await seedProducts(q, missing, vendorIds, catIds);
    }

    await q.query("INSERT INTO settings (key, value) VALUES ('catalog_expansion_v1', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()", [
      JSON.stringify({ version: 1, added: missing.map((p) => p.slug), appliedAt: new Date().toISOString() }),
    ]);
  });
}

/* ------------------------------------------------------------- demo history --- */
async function seedDemo(q: Queryable): Promise<boolean> {
  const customerIds: string[] = [];
  const pw = await hashPassword(DEMO_PASSWORD);
  for (const c of DEMO_CUSTOMERS) {
    const id = newId("cus");
    customerIds.push(id);
    const created = ago(80 + customerIds.length * 3);
    await q.query(
      "INSERT INTO customers (id, first_name, last_name, email, phone, password_hash, email_verified_at, created_at, updated_at, last_login_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$8)",
      [id, c.first, c.last, c.email, c.phone, pw, created, created],
    );
    await q.query(
      "INSERT INTO customer_addresses (id, customer_id, label, full_name, phone, line1, city, region, country, is_default, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Ghana',TRUE,$9,$9)",
      [newId("adr"), id, c.label, `${c.first} ${c.last}`, c.phone, c.line1, c.city, c.region, created],
    );
  }

  const products = (await q.query("SELECT * FROM products")).rows;
  const prodBySlug = new Map(products.map((p) => [p.slug, p]));
  const variantsByProduct = new Map<string, any[]>();
  for (const v of (await q.query("SELECT * FROM product_variants ORDER BY sort_order")).rows) {
    const list = variantsByProduct.get(v.product_id) || [];
    list.push(v);
    variantsByProduct.set(v.product_id, list);
  }
  const settings = (await q.query("SELECT value FROM settings WHERE key = 'commerce'")).rows[0]?.value || DEFAULT_COMMERCE;
  const commissionDefault = Number(settings.commissionRate ?? 12);

  const ORVA_A = "order placed via web checkout";
  const plans: SeedOrder[] = [
    { number: "ORV-1001", customer: 0, daysAgo: 44, status: "completed", items: [{ slug: "dune-ceramic-donut-vase", qty: 1 }, { slug: "cedar-amber-candle", qty: 2, variantIndex: 0 }] },
    { number: "ORV-1002", customer: 1, daysAgo: 41, status: "completed", items: [{ slug: "halo-wireless-headphones", qty: 1 }, { slug: "arc-fast-charging-dock", qty: 1 }] },
    { number: "ORV-1003", customer: 2, daysAgo: 37, status: "completed", items: [{ slug: "amber-reed-diffuser", qty: 1, variantIndex: 1 }, { slug: "shea-charcoal-soap-trio", qty: 1 }] },
    { number: "ORV-1004", customer: 0, daysAgo: 33, status: "completed", items: [{ slug: "woven-accent-throw", qty: 1, variantIndex: 1 }, { slug: "linen-bound-journal", qty: 1 }] },
    { number: "ORV-1005", customer: 1, daysAgo: 29, status: "completed", items: [{ slug: "midnight-ribbon-gift-box", qty: 1, variantIndex: 1 }, { slug: "brass-signature-pen", qty: 1 }] },
    { number: "ORV-1006", customer: 2, daysAgo: 24, status: "completed", items: [{ slug: "onyx-arch-table-lamp", qty: 1 }, { slug: "stoneware-pour-over-mug-set", qty: 1, variantIndex: 0 }] },
    { number: "ORV-1007", customer: 0, daysAgo: 20, status: "completed", items: [{ slug: "minimalist-stone-watch", qty: 1 }, { slug: "pebble-bluetooth-speaker", qty: 1 }] },
    { number: "ORV-1008", customer: 1, daysAgo: 16, status: "completed", items: [{ slug: "celebration-gift-set", qty: 1 }] },
    { number: "ORV-1009", customer: 2, daysAgo: 12, status: "completed", items: [{ slug: "echo-wireless-earbuds", qty: 1 }, { slug: "marble-vanity-tray", qty: 1 }] },
    { number: "ORV-1010", customer: 0, daysAgo: 8, status: "delivered", items: [{ slug: "halo-wireless-headphones", qty: 1 }, { slug: "cedar-amber-candle", qty: 1, variantIndex: 1 }] },
    { number: "ORV-1011", customer: 1, daysAgo: 5, status: "shipped", items: [{ slug: "stoneware-pour-over-mug-set", qty: 1, variantIndex: 1 }, { slug: "midnight-ribbon-gift-box", qty: 2, variantIndex: 0 }] },
    { number: "ORV-1012", customer: 2, daysAgo: 3, status: "processing", items: [{ slug: "amber-reed-diffuser", qty: 1, variantIndex: 0 }, { slug: "linen-bound-journal", qty: 2 }] },
    { number: "ORV-1013", customer: 0, daysAgo: 1, status: "paid", items: [{ slug: "pebble-bluetooth-speaker", qty: 1 }] },
    { number: "ORV-1014", customer: 1, daysAgo: 6, status: "refunded", items: [{ slug: "sahara-sunglasses", qty: 1 }], refund: { amountRatio: 1, reason: "Item arrived damaged — full refund issued after return.", restock: false } },
    { number: "ORV-1015", customer: 2, daysAgo: 2, status: "cancelled", items: [{ slug: "woven-accent-throw", qty: 1, variantIndex: 0 }] },
    { number: "ORV-1016", customer: 1, daysAgo: 0, status: "pending_payment", items: [{ slug: "onyx-arch-table-lamp", qty: 1 }] },
    { number: "ORV-1017", customer: 0, daysAgo: 1, status: "payment_failed", items: [{ slug: "echo-wireless-earbuds", qty: 1 }] },
  ];

  // For ORV-1014 (refunded sunglasses) stock starts at 0 in catalog, so use the journal instead to keep stock feasible.
  plans[13].items = [{ slug: "brass-signature-pen", qty: 1 }];
  plans[13].refund = { amountRatio: 1, reason: "Customer changed their mind — full refund issued before dispatch.", restock: true };

  const reviewSeeds: { customer: number; slug: string; rating: number; title: string; body: string; reply?: string }[] = [
    { customer: 0, slug: "dune-ceramic-donut-vase", rating: 5, title: "Even better in person", body: "The glaze is beautiful and it looks stunning on my console with a single eucalyptus stem. Packed very carefully too.", reply: "Thank you Ama — enjoy styling it!" },
    { customer: 1, slug: "halo-wireless-headphones", rating: 5, title: "Superb sound, all-day comfort", body: "Warm, clear sound and the earcups are genuinely comfortable through a full workday. Battery easily lasts the week." },
    { customer: 2, slug: "amber-reed-diffuser", rating: 5, title: "My whole room smells expensive", body: "Amber and cedar without being overpowering. The 200 ml bottle has lasted over a month already." },
    { customer: 0, slug: "woven-accent-throw", rating: 4, title: "Lovely weight and texture", body: "Great quality and the larger size is perfect for the sofa. Slightly darker cream than pictured, but still lovely." },
    { customer: 1, slug: "brass-signature-pen", rating: 5, title: "Feels wonderful to write with", body: "Nice weight, smooth ink, and the brass is developing a lovely patina. Ideal gift." },
    { customer: 2, slug: "onyx-arch-table-lamp", rating: 5, title: "Warm, calm light", body: "The brass and navy combination is gorgeous at night. Sankofa delivered it quickly and well protected." },
    { customer: 0, slug: "minimalist-stone-watch", rating: 4, title: "Beautiful, understated watch", body: "Looks far more expensive than it is and the dial is a lovely deep navy. Strap sized easily." },
    { customer: 1, slug: "celebration-gift-set", rating: 5, title: "Perfect gift, beautifully wrapped", body: "Sent this to a friend for her birthday — the ribbon box and card made it feel really special." },
    { customer: 2, slug: "echo-wireless-earbuds", rating: 4, title: "Great everyday earbuds", body: "Clear calls and a compact case. Bass is decent for the price — happy with them." },
    { customer: 0, slug: "pebble-bluetooth-speaker", rating: 5, title: "Big sound for its size", body: "The fabric finish is lovely and it fills my living room easily. Pairing was instant." },
    { customer: 2, slug: "linen-bound-journal", rating: 5, title: "Paper quality is superb", body: "No bleed-through with my fountain pen and it lies completely flat. Will buy again." },
    { customer: 0, slug: "cedar-amber-candle", rating: 4, title: "Cosy evening scent", body: "Warm and woody without being smoky. Burns cleanly and evenly." },
  ];

  // Only include reviews for items actually covered by completed/paid orders.
  const orderItemByCustomerProduct = new Map<string, string>();
  const committed = new Map<string, number>(); // track stock decrements per product/variant to avoid overselling demo data

  for (const plan of plans) {
    await createSeedOrder(q, plan, { customerIds, prodBySlug, variantsByProduct, commissionDefault, orderItemByCustomerProduct, committed });
  }

  // Reviews (verified where an order item exists)
  for (const r of reviewSeeds) {
    const p = prodBySlug.get(r.slug);
    if (!p) continue;
    const custId = customerIds[r.customer];
    const orderItemId = orderItemByCustomerProduct.get(`${custId}:${p.id}`) || null;
    if (!orderItemId) continue;
    await q.query(
      "INSERT INTO reviews (id, product_id, customer_id, order_item_id, rating, title, body, status, vendor_reply, vendor_reply_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,'published',$8,$9,$10)",
      [newId("rev"), p.id, custId, orderItemId, r.rating, r.title, r.body, r.reply || null, r.reply ? ago(2) : null, ago(1 + (r.slug.length % 9))],
    );
  }
  await q.query(
    `UPDATE products SET
       rating_avg = COALESCE((SELECT ROUND(AVG(rating)::numeric, 2) FROM reviews WHERE product_id = products.id AND status = 'published'), 0),
       rating_count = (SELECT count(*)::int FROM reviews WHERE product_id = products.id AND status = 'published')`,
  );

  // Demo support conversation (customer + AI assistant) so the admin inbox is populated.
  const convId = newId("cnv");
  const ama = customerIds[0];
  await q.query(
    "INSERT INTO support_conversations (id, customer_id, subject, status, mode, last_message_at, created_at, updated_at) VALUES ($1,$2,$3,'open','ai',$4,$4,$4)",
    [convId, ama, "Delivery time for my recent order", ago(1, 16, 5)],
  );
  const msgs: [string, string, number][] = [
    ["customer", "Hi ORVA, how long does delivery take to East Legon?", 16],
    ["ai", "Hello Ama! Standard delivery to East Legon (Greater Accra) is 1–3 business days after payment is confirmed. Orders over GH₵500 qualify for complimentary delivery. You can see live updates for your orders under Account → Orders. Is there a specific order you'd like me to check?", 16],
    ["customer", "Thanks. Also, can I return an item if it isn't right?", 15],
    ["ai", "Yes — eligible items can be returned within 7 days of delivery in their original condition. Start from Account → Orders, or reply here and our support team will help. For damaged or incorrect items, please contact us within 48 hours of delivery.", 15],
  ];
  let minute = 5;
  for (const [sender, body, hr] of msgs) {
    const ts = ago(1, hr, minute);
    minute += 2;
    await q.query("INSERT INTO chat_messages (id, conversation_id, sender_type, body, created_at) VALUES ($1,$2,$3,$4,$5)", [newId("msg"), convId, sender, body, ts]);
  }

  // A few in-app notifications from real seeded events.
  await q.query("INSERT INTO notifications (id, audience, recipient_id, type, title, body, link, created_at) VALUES ($1,'admin',NULL,$2,$3,$4,$5,$6)", [
    newId("ntf"), "seed_summary", "Demo history loaded", "ORVA was seeded with the launch catalog and clearly-labelled demo orders so dashboards show real records.", "/admin/orders", ago(0, 8, 0),
  ]);
  return true;
}

async function createSeedOrder(
  q: Queryable,
  plan: SeedOrder,
  env: {
    customerIds: string[];
    prodBySlug: Map<string, any>;
    variantsByProduct: Map<string, any[]>;
    commissionDefault: number;
    orderItemByCustomerProduct: Map<string, string>;
    committed: Map<string, number>;
  },
): Promise<void> {
  const { customerIds, prodBySlug, variantsByProduct, commissionDefault, orderItemByCustomerProduct } = env;
  const customerId = customerIds[plan.customer];
  const cust = (await q.query("SELECT * FROM customers WHERE id = $1", [customerId])).rows[0];
  const address = (await q.query("SELECT * FROM customer_addresses WHERE customer_id = $1 ORDER BY is_default DESC LIMIT 1", [customerId])).rows[0];
  const placed = ago(plan.daysAgo, 10, 20 + (plan.number.charCodeAt(plan.number.length - 1) % 30));
  const paidStatuses = ["paid", "processing", "shipped", "delivered", "completed", "refunded"];
  const paid = paidStatuses.includes(plan.status);
  const orderId = newId("ord");
  const fulfilment = plan.fulfilment || "delivery";

  let subtotal = 0;
  const items: any[] = [];
  for (const si of plan.items) {
    const p = prodBySlug.get(si.slug);
    if (!p) throw new Error(`Seed product missing: ${si.slug}`);
    const variants = variantsByProduct.get(p.id) || [];
    const variant = si.variantIndex !== undefined ? variants[si.variantIndex] : null;
    if (variants.length > 0 && !variant) throw new Error(`Seed product ${si.slug} requires a variant index`);
    const unit = variant ? Number(variant.price_minor) : Number(p.price_minor);
    const qty = si.qty;
    subtotal += unit * qty;
    items.push({ product: p, variant, qty, unit, lineTotal: unit * qty });
  }
  const threshold = Number(DEFAULT_COMMERCE.freeDeliveryThresholdMinor);
  const deliveryFee = fulfilment === "pickup" ? 0 : subtotal >= threshold ? 0 : Number(DEFAULT_COMMERCE.deliveryFeeMinor);
  const total = subtotal + deliveryFee;

  const stockState = plan.status === "cancelled" || plan.status === "payment_failed" ? "released" : plan.status === "refunded" ? "restored" : plan.status === "pending_payment" ? "reserved" : "deducted";
  const orderStatus = plan.status;
  const paymentStatus = plan.status === "pending_payment" ? "pending" : plan.status === "payment_failed" ? "failed" : plan.status === "refunded" ? "refunded" : "paid";
  const amountPaid = paid ? total : 0;
  const amountRefunded = plan.status === "refunded" && plan.refund ? roundMoney(total * plan.refund.amountRatio) : 0;
  const paidAt = paid ? new Date(placed.getTime() + 4 * 60_000) : null;
  const expiry = plan.status === "pending_payment" ? new Date(Date.now() + 20 * 60_000) : null;

  await q.query(
    `INSERT INTO orders (id, order_number, customer_id, email, phone, status, payment_status, fulfilment_type, subtotal_minor, discount_minor, delivery_fee_minor, tax_minor,
       total_minor, amount_paid_minor, amount_refunded_minor, currency, delivery_address, customer_note, stock_state, payment_expires_at, placed_at, paid_at, shipped_at, delivered_at, completed_at, cancelled_at, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0,$10,0,$11,$12,$13,'GHS',$14::jsonb,$15,$16,$17,$18,$19,$20,$21,$22,$23,$18,$18)`,
    [
      orderId, plan.number, customerId, cust.email, cust.phone, orderStatus, paymentStatus, fulfilment, subtotal, deliveryFee, total, amountPaid, amountRefunded,
      address ? JSON.stringify({ fullName: address.full_name, phone: address.phone, line1: address.line1, line2: "", city: address.city, region: address.region, country: "Ghana", postalCode: "" }) : null,
      plan.note || null, stockState, expiry, placed, paidAt,
      ["shipped", "delivered", "completed"].includes(plan.status) ? new Date(placed.getTime() + 26 * 3600_000) : null,
      ["delivered", "completed"].includes(plan.status) ? new Date(placed.getTime() + 2 * 86400_000) : null,
      plan.status === "completed" ? new Date(placed.getTime() + 5 * 86400_000) : null,
      plan.status === "cancelled" ? new Date(placed.getTime() + 3600_000) : null,
    ],
  );

  const vendorAgg = new Map<string, { subtotal: number; earn: number; commission: number }>();
  for (const it of items) {
    const p = it.product;
    const v = it.variant;
    const rate = p.vendor_id ? Number(p.vendor_commission_rate ?? commissionDefault) : 0;
    const commission = p.vendor_id ? Math.round((it.lineTotal * rate) / 100) : 0;
    const vendorEarn = p.vendor_id ? it.lineTotal - commission : 0;
    const orvaEarn = p.vendor_id ? commission : it.lineTotal;
    const label = v ? `${v.option1_name}: ${v.option1_value}${v.option2_name ? ` · ${v.option2_name}: ${v.option2_value}` : ""}` : null;
    const itemId = newId("oi");
    items[items.indexOf(it)].itemId = itemId;
    await q.query(
      `INSERT INTO order_items (id, order_id, product_id, variant_id, vendor_id, product_name, variant_label, sku, image_url, unit_price_minor, compare_at_price_minor, quantity, line_total_minor, commission_rate, commission_minor, vendor_earn_minor, orva_earn_minor, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      [itemId, orderId, p.id, v?.id || null, p.vendor_id, p.name, label, v?.sku || p.sku, productPhotoUrl(p.slug, 0), it.unit, p.compare_at_price_minor, it.qty, it.lineTotal, rate, commission, vendorEarn, orvaEarn, placed],
    );
    if (!orderItemByCustomerProduct.has(`${customerId}:${p.id}`) && paid && plan.status !== "refunded") {
      orderItemByCustomerProduct.set(`${customerId}:${p.id}`, itemId);
    }
    if (p.vendor_id) {
      const g = vendorAgg.get(p.vendor_id) || { subtotal: 0, earn: 0, commission: 0 };
      g.subtotal += it.lineTotal;
      g.earn += vendorEarn;
      g.commission += commission;
      vendorAgg.set(p.vendor_id, g);
    }

    // Stock + sold_count effects mirror the live checkout flow.
    if (stockState !== "released") {
      await q.query("UPDATE products SET stock_quantity = GREATEST(stock_quantity - $1, 0) WHERE id = $2", [it.qty, p.id]);
      if (v) await q.query("UPDATE product_variants SET stock_quantity = GREATEST(stock_quantity - $1, 0) WHERE id = $2", [it.qty, v.id]);
      if (stockState === "restored" && plan.refund?.restock) {
        await q.query("UPDATE products SET stock_quantity = stock_quantity + $1 WHERE id = $2", [it.qty, p.id]);
        if (v) await q.query("UPDATE product_variants SET stock_quantity = stock_quantity + $1 WHERE id = $2", [it.qty, v.id]);
      }
      if (stockState === "deducted") {
        await q.query("UPDATE products SET sold_count = sold_count + $1 WHERE id = $2", [it.qty, p.id]);
      }
    }
  }

  // Vendor fulfilments
  const fStatus = plan.status === "cancelled" ? "cancelled" : plan.status === "paid" || plan.status === "pending_payment" || plan.status === "payment_failed" || plan.status === "refunded" || plan.status === "processing" ? (plan.status === "processing" ? "processing" : "pending") : plan.status === "shipped" ? "shipped" : "delivered";
  for (const [vendorId, g] of vendorAgg) {
    await q.query(
      "INSERT INTO vendor_fulfillments (id, order_id, vendor_id, status, items_subtotal_minor, vendor_earn_minor, commission_minor, courier, tracking_number, shipped_at, delivered_at, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12)",
      [
        newId("ful"), orderId, vendorId, fStatus, g.subtotal, g.earn, g.commission,
        ["shipped", "delivered"].includes(fStatus) ? "ORVA Express" : null,
        ["shipped", "delivered"].includes(fStatus) ? `ORV${plan.number.slice(-4)}GH` : null,
        ["shipped", "delivered"].includes(fStatus) ? new Date(placed.getTime() + 26 * 3600_000) : null,
        fStatus === "delivered" ? new Date(placed.getTime() + 2 * 86400_000) : null,
        placed,
      ],
    );
  }

  // Status history
  const hist: [string, string, Date][] = [["order_placed", "Order placed — awaiting payment.", placed]];
  if (paid) hist.push(["paid", "Payment confirmed (seed demo record).", paidAt as Date]);
  if (["processing", "shipped", "delivered", "completed", "refunded"].includes(plan.status)) hist.push(["processing", "Order accepted and being prepared.", new Date(placed.getTime() + 5 * 3600_000)]);
  if (["shipped", "delivered", "completed"].includes(plan.status)) hist.push(["shipped", "Handed to courier (seed demo record).", new Date(placed.getTime() + 26 * 3600_000)]);
  if (["delivered", "completed"].includes(plan.status)) hist.push(["delivered", "Delivered to customer.", new Date(placed.getTime() + 2 * 86400_000)]);
  if (plan.status === "completed") hist.push(["completed", "Order completed.", new Date(placed.getTime() + 5 * 86400_000)]);
  if (plan.status === "cancelled") hist.push(["cancelled", "Unpaid order cancelled by customer care. Reserved stock released.", new Date(placed.getTime() + 3600_000)]);
  if (plan.status === "payment_failed") hist.push(["payment_failed", "Payment attempt failed — insufficient funds (seed demo record).", new Date(Date.now() - 1800_000)]);
  if (plan.status === "refunded") {
    hist.push(["refunded", "Full refund processed (seed demo record). Stock restored.", new Date(placed.getTime() + 2 * 86400_000)]);
  }
  for (const [status, note, ts] of hist) {
    await q.query("INSERT INTO order_status_history (id, order_id, status, note, actor_type, created_at) VALUES ($1,$2,$3,$4,'system',$5)", [newId("osh"), orderId, status, note, ts]);
  }

  // Payments + allocations + commissions
  const refBase = `ORV-SEED-${plan.number.slice(-4)}`;
  const payAttempts: { reference: string; status: string; note: string; ts: Date }[] = [];
  if (plan.status === "pending_payment") payAttempts.push({ reference: refBase, status: "pending", note: "Awaiting customer payment.", ts: placed });
  else if (plan.status === "payment_failed") payAttempts.push({ reference: refBase, status: "failed", note: "Insufficient funds", ts: new Date(Date.now() - 1800_000) });
  else if (plan.status === "cancelled") payAttempts.push({ reference: refBase, status: "pending", note: "Checkout abandoned before payment.", ts: placed });
  else payAttempts.push({ reference: refBase, status: "success", note: "Seed demo payment (no funds moved).", ts: paidAt as Date });

  for (const att of payAttempts) {
    const paymentId = newId("pay");
    await q.query(
      `INSERT INTO payments (id, order_id, reference, provider, mode, status, amount_minor, currency, channel, fees_minor, gateway_response, failure_reason, verified_at, paid_at, split_type, split_payload, split_applied, created_at, updated_at)
       VALUES ($1,$2,$3,'seed','mock',$4,$5,'GHS',$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16)`,
      [
        paymentId, orderId, att.reference, att.status, total, att.status === "success" ? "card" : null, att.status === "success" ? Math.round(total * 0.0195) : 0,
        att.status === "success" ? "Seed demo approval" : att.note, att.status === "failed" ? att.note : null,
        att.status === "success" ? att.ts : null, att.status === "success" ? att.ts : null,
        vendorAgg.size > 0 ? "flat" : null,
        vendorAgg.size > 0 ? JSON.stringify({ type: "flat", bearer_type: "account", subaccounts: [...vendorAgg.keys()].map((vid) => ({ subaccount: `ACCT_seed_${vid.slice(-6)}`, share: vendorAgg.get(vid)!.earn })) }) : null,
        att.status === "success" && vendorAgg.size > 0,
        att.ts, att.ts,
      ],
    );
    const allocStatus = att.status === "success" ? (plan.status === "refunded" ? "reversed" : "simulated") : att.status === "failed" ? "failed" : "pending";
    for (const [vendorId, g] of vendorAgg) {
      await q.query(
        "INSERT INTO payment_allocations (id, payment_id, order_id, vendor_id, beneficiary_type, paystack_subaccount_code, basis, amount_minor, status, created_at) VALUES ($1,$2,$3,$4,'vendor',$5,'flat_share',$6,$7,$8)",
        [newId("alc"), paymentId, orderId, vendorId, `ACCT_seed_${vendorId.slice(-6)}`, g.earn, allocStatus, att.ts],
      );
    }
    const orvaShare = total - [...vendorAgg.values()].reduce((s, g) => s + g.earn, 0);
    await q.query(
      "INSERT INTO payment_allocations (id, payment_id, order_id, vendor_id, beneficiary_type, basis, amount_minor, status, created_at) VALUES ($1,$2,$3,NULL,'orva','remainder',$4,$5,$6)",
      [newId("alc"), paymentId, orderId, orvaShare, allocStatus, att.ts],
    );

    if (att.status === "success") {
      for (const it of items) {
        if (!it.product.vendor_id) continue;
        const rate = Number(it.product.vendor_commission_rate ?? commissionDefault);
        const commission = Math.round((it.lineTotal * rate) / 100);
        await q.query(
          "INSERT INTO commission_records (id, order_id, order_item_id, payment_id, vendor_id, base_amount_minor, commission_rate, commission_minor, vendor_share_minor, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
          [newId("com"), orderId, it.itemId, paymentId, it.product.vendor_id, it.lineTotal, rate, commission, it.lineTotal - commission, att.ts],
        );
      }
      if (plan.refund) {
        const refundAmount = roundMoney(total * plan.refund.amountRatio);
        await q.query(
          "INSERT INTO refunds (id, order_id, payment_id, amount_minor, reason, status, restock, paystack_response, created_at, updated_at, processed_at) VALUES ($1,$2,$3,$4,$5,'processed',$6,$7::jsonb,$8,$8,$8)",
          [newId("ref"), orderId, paymentId, refundAmount, plan.refund.reason, plan.refund.restock, JSON.stringify({ seed: true, note: "Seed demo refund — no funds moved." }), new Date(placed.getTime() + 2 * 86400_000)],
        );
      }
    }
  }
}
