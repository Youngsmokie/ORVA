// Generates ORVA's original editorial-style SVG artwork (category covers + product images).
// Run: node scripts/generate-images.mjs
import fs from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "public", "images");
fs.mkdirSync(path.join(OUT, "products"), { recursive: true });

const CREAM = { bg1: "#f1e9dd", bg2: "#d9cdbd", floor: "#c9b9a5", accent: "#0b1b2b", metal: "#b79256" };
const NAVY = { bg1: "#16304a", bg2: "#08131f", floor: "#050c14", accent: "#f1e9dd", metal: "#d6b25e" };
const SAND = { bg1: "#e9dfd0", bg2: "#c8b8a2", floor: "#b8a58d", accent: "#0b1b2b", metal: "#b79256" };

function frame(inner, pal, opts = {}) {
  const { warm = false, id = "x" } = opts;
  const glow = warm ? "#fff7ea" : pal.bg1;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" role="img">
<defs>
  <linearGradient id="bg-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pal.bg1}"/><stop offset="1" stop-color="${pal.bg2}"/></linearGradient>
  <radialGradient id="light-${id}" cx="0.28" cy="0.18" r="0.85"><stop offset="0" stop-color="${glow}" stop-opacity="0.95"/><stop offset="0.55" stop-color="${glow}" stop-opacity="0.25"/><stop offset="1" stop-color="${pal.bg2}" stop-opacity="0"/></radialGradient>
  <linearGradient id="floor-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal.floor}"/><stop offset="1" stop-color="${pal.floor}" stop-opacity="0.55"/></linearGradient>
  <linearGradient id="dark-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b4258"/><stop offset="0.5" stop-color="#122436"/><stop offset="1" stop-color="#0a1622"/></linearGradient>
  <linearGradient id="ink-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16293c"/><stop offset="1" stop-color="#060e17"/></linearGradient>
  <linearGradient id="cream-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbf6ee"/><stop offset="0.55" stop-color="#e8dccb"/><stop offset="1" stop-color="#c9b79f"/></linearGradient>
  <linearGradient id="gold-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0d38f"/><stop offset="0.5" stop-color="${pal.metal}"/><stop offset="1" stop-color="#7a5c2c"/></linearGradient>
  <linearGradient id="amber-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9a441"/><stop offset="0.5" stop-color="#8a5a17"/><stop offset="1" stop-color="#3f260a"/></linearGradient>
  <linearGradient id="leaf-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4d6b43"/><stop offset="1" stop-color="#1f3320"/></linearGradient>
  <radialGradient id="shadow-${id}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#000" stop-opacity="0.38"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
  <linearGradient id="arch-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#223a52"/><stop offset="1" stop-color="#0a1826"/></linearGradient>
</defs>
<rect width="800" height="800" fill="url(#bg-${id})"/>
<rect width="800" height="800" fill="url(#light-${id})"/>
<path d="M0 0 H300 L140 800 H0 Z" fill="#fff" opacity="0.05"/>
<path d="M430 0 H520 L360 800 H270 Z" fill="#fff" opacity="0.045"/>
<rect x="0" y="600" width="800" height="200" fill="url(#floor-${id})"/>
<rect x="0" y="596" width="800" height="2" fill="#fff" opacity="0.14"/>
${inner}
</svg>`;
}

const shadow = (cx, cy, rx, ry, id) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#shadow-${id})"/>`;

const leaf = (x, y, rot, s, id) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0 0 C28 -26 78 -26 112 0 C76 26 28 26 0 0 Z" fill="url(#leaf-${id})"/><path d="M4 0 H106" stroke="#9db58a" stroke-width="2" opacity="0.55"/></g>`;

/* ------------------------------------------------------------------ motifs --- */
const motifs = {
  vase(pal, id, alt = false) {
    const o = alt ? -40 : 0;
    return `${shadow(400 + o, 660, 230, 36, id)}
<g transform="translate(${o} 0)">
  <path d="M400 250 C392 190 420 120 470 70" stroke="#3c5233" stroke-width="6" fill="none" stroke-linecap="round"/>
  <path d="M404 220 C370 170 330 140 290 130" stroke="#3c5233" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M412 190 C450 150 500 140 540 150" stroke="#3c5233" stroke-width="5" fill="none" stroke-linecap="round"/>
  ${leaf(478, 78, -32, 1.15, id)}${leaf(430, 150, -118, 1.05, id)}${leaf(456, 132, -48, 1, id)}${leaf(308, 140, -152, 1.02, id)}${leaf(528, 148, -20, 0.95, id)}${leaf(392, 190, -160, 0.8, id)}${leaf(430, 92, -86, 0.9, id)}
  <path d="M400 250 C318 250 244 330 244 432 C244 548 312 646 400 646 C488 646 556 548 556 432 C556 330 482 250 400 250 Z" fill="url(#cream-${id})"/>
  <path d="M400 250 C482 250 556 330 556 432 C556 548 488 646 400 646 C452 560 468 470 452 392 C440 330 420 282 400 250 Z" fill="#8d7a63" opacity="0.18"/>
  <ellipse cx="400" cy="432" rx="74" ry="82" fill="${pal.bg2}"/>
  <ellipse cx="400" cy="432" rx="74" ry="82" fill="none" stroke="#8d7a63" stroke-width="8" opacity="0.35"/>
  <path d="M300 520 C330 590 370 618 410 620" stroke="#fff" stroke-width="10" fill="none" opacity="0.25" stroke-linecap="round"/>
</g>`;
  },

  lamp(pal, id, alt = false) {
    const o = alt ? 40 : 0;
    return `${shadow(400 + o, 650, 210, 32, id)}
<g transform="translate(${o} 0)">
  <rect x="350" y="562" width="100" height="86" rx="16" fill="url(#cream-${id})"/>
  <rect x="370" y="612" width="60" height="8" rx="4" fill="#00000022"/>
  <path d="M400 562 V286" stroke="url(#gold-${id})" stroke-width="14" stroke-linecap="round"/>
  <path d="M262 330 C262 190 538 190 538 330 Z" fill="url(#dark-${id})"/>
  <path d="M262 330 C262 190 538 190 538 330 Z" fill="none" stroke="#ffffff22" stroke-width="3"/>
  <path d="M286 350 C300 420 500 420 514 350 Z" fill="url(#gold-${id})" opacity="0.9"/>
  <ellipse cx="400" cy="350" rx="114" ry="22" fill="#0a1622"/>
  <ellipse cx="400" cy="352" rx="78" ry="13" fill="#ffe2a6" opacity="0.55"/>
  <circle cx="400" cy="268" r="12" fill="url(#gold-${id})"/>
</g>`;
  },

  throw(pal, id, alt = false) {
    const o = alt ? -30 : 0;
    return `${shadow(400 + o, 660, 250, 34, id)}
<g transform="translate(${o} 0)">
  <rect x="190" y="520" width="420" height="112" rx="30" fill="url(#cream-${id})"/>
  <rect x="190" y="520" width="420" height="112" rx="30" fill="none" stroke="#00000018" stroke-width="4"/>
  <rect x="206" y="420" width="388" height="112" rx="30" fill="url(#dark-${id})"/>
  <rect x="230" y="450" width="340" height="10" rx="5" fill="#ffffff2e"/>
  <rect x="230" y="476" width="300" height="6" rx="3" fill="#ffffff1f"/>
  <rect x="226" y="326" width="348" height="106" rx="30" fill="url(#cream-${id})"/>
  <path d="M250 356 H550 M250 386 H520" stroke="#0b1b2b" stroke-width="7" opacity="0.5" stroke-linecap="round"/>
  <path d="M430 326 C424 300 448 288 470 292 C462 314 452 326 430 326 Z" fill="#0b1b2b" opacity="0.75"/>
  <path d="M430 326 C406 300 384 296 362 302 C378 322 402 332 430 326 Z" fill="#0b1b2b" opacity="0.6"/>
</g>`;
  },

  mug(pal, id, alt = false) {
    const o = alt ? 36 : 0;
    return `${shadow(400 + o, 640, 230, 30, id)}
<g transform="translate(${o} 0)">
  <path d="M300 250 C280 210 320 190 300 150" stroke="#fff" stroke-width="7" fill="none" opacity="0.4" stroke-linecap="round"/>
  <path d="M380 230 C362 196 398 176 380 140" stroke="#fff" stroke-width="7" fill="none" opacity="0.35" stroke-linecap="round"/>
  <path d="M470 256 C454 224 484 206 470 174" stroke="#fff" stroke-width="6" fill="none" opacity="0.3" stroke-linecap="round"/>
  <path d="M470 380 C560 380 560 520 470 520" stroke="url(#cream-${id})" stroke-width="30" fill="none" stroke-linecap="round"/>
  <path d="M250 320 H470 V520 C470 590 430 630 360 630 C290 630 250 590 250 520 Z" fill="url(#cream-${id})"/>
  <ellipse cx="360" cy="320" rx="110" ry="28" fill="#f7f1e7"/>
  <ellipse cx="360" cy="322" rx="88" ry="18" fill="#3a2a1a"/>
  <path d="M250 320 H470 V340 C430 360 290 360 250 340 Z" fill="#00000014"/>
  <path d="M488 330 H590 V520 C590 588 548 628 492 630 Z" fill="url(#dark-${id})"/>
  <ellipse cx="539" cy="330" rx="51" ry="15" fill="#1c3247"/>
  <ellipse cx="539" cy="332" rx="38" ry="9" fill="#2c2016"/>
  <path d="M290 470 C296 540 320 580 352 590" stroke="#fff" stroke-width="10" fill="none" opacity="0.35" stroke-linecap="round"/>
</g>`;
  },

  tray(pal, id, alt = false) {
    const o = alt ? -30 : 0;
    return `${shadow(400 + o, 640, 270, 34, id)}
<g transform="translate(${o} 0)">
  <rect x="250" y="390" width="120" height="190" rx="26" fill="url(#dark-${id})"/>
  <rect x="286" y="322" width="48" height="76" rx="10" fill="url(#gold-${id})"/>
  <rect x="292" y="300" width="36" height="30" rx="8" fill="#0b1622"/>
  <circle cx="470" cy="500" r="56" fill="url(#cream-${id})"/>
  <ellipse cx="452" cy="482" rx="20" ry="14" fill="#fff" opacity="0.35"/>
  <ellipse cx="400" cy="596" rx="250" ry="52" fill="url(#cream-${id})"/>
  <ellipse cx="400" cy="584" rx="226" ry="40" fill="#f7f1e6"/>
  <path d="M190 584 C250 560 330 598 410 580 C480 566 560 592 610 580" stroke="#b7a48c" stroke-width="4" fill="none" opacity="0.7"/>
  <path d="M230 610 C300 640 500 640 570 610" stroke="#00000022" stroke-width="6" fill="none"/>
</g>`;
  },

  headphones(pal, id, alt = false) {
    const o = alt ? 30 : 0;
    return `${shadow(400 + o, 668, 220, 28, id)}
<g transform="translate(${o} 0)">
  <path d="M230 470 C230 180 570 180 570 470" stroke="url(#ink-${id})" stroke-width="46" fill="none" stroke-linecap="round"/>
  <path d="M230 470 C230 180 570 180 570 470" stroke="#ffffff1c" stroke-width="6" fill="none" stroke-linecap="round" transform="translate(0 -12)"/>
  <path d="M262 372 C270 250 530 250 538 372" stroke="#2c4459" stroke-width="16" fill="none" stroke-linecap="round"/>
  <rect x="160" y="420" width="120" height="230" rx="58" fill="url(#ink-${id})"/>
  <rect x="186" y="452" width="68" height="166" rx="34" fill="#1b3045"/>
  <rect x="520" y="420" width="120" height="230" rx="58" fill="url(#ink-${id})"/>
  <rect x="546" y="452" width="68" height="166" rx="34" fill="#1b3045"/>
  <rect x="176" y="446" width="12" height="178" rx="6" fill="#ffffff20"/>
  <rect x="536" y="446" width="12" height="178" rx="6" fill="#ffffff20"/>
  <circle cx="220" cy="640" r="6" fill="url(#gold-${id})"/><circle cx="580" cy="640" r="6" fill="url(#gold-${id})"/>
</g>`;
  },

  speaker(pal, id, alt = false) {
    const o = alt ? -34 : 0;
    return `${shadow(400 + o, 652, 200, 30, id)}
<g transform="translate(${o} 0)">
  <rect x="262" y="252" width="276" height="392" rx="76" fill="url(#dark-${id})"/>
  <rect x="262" y="252" width="276" height="392" rx="76" fill="none" stroke="#ffffff1f" stroke-width="4"/>
  <rect x="292" y="300" width="216" height="268" rx="40" fill="#0b1723"/>
  ${Array.from({ length: 8 }, (_, r) => Array.from({ length: 6 }, (_, c) => `<circle cx="${318 + c * 33}" cy="${332 + r * 30}" r="6" fill="#ffffff12"/>`).join("")).join("")}
  <rect x="296" y="584" width="208" height="12" rx="6" fill="url(#gold-${id})" opacity="0.85"/>
  <circle cx="400" cy="270" r="7" fill="#ffffff2e"/>
  <path d="M540 300 C600 280 640 320 640 380" stroke="#fff" stroke-width="5" fill="none" opacity="0.18" stroke-linecap="round"/>
  <path d="M560 250 C650 230 700 290 700 380" stroke="#fff" stroke-width="5" fill="none" opacity="0.12" stroke-linecap="round"/>
</g>`;
  },

  earbuds(pal, id, alt = false) {
    const o = alt ? 30 : 0;
    return `${shadow(400 + o, 650, 210, 30, id)}
<g transform="translate(${o} 0)">
  <rect x="210" y="420" width="380" height="214" rx="72" fill="url(#cream-${id})"/>
  <rect x="210" y="420" width="380" height="60" rx="30" fill="#ffffff55"/>
  <path d="M210 500 H590" stroke="#00000022" stroke-width="5"/>
  <circle cx="400" cy="556" r="9" fill="${pal.metal}"/>
  <g transform="translate(318 250) rotate(-18)">
    <ellipse cx="0" cy="0" rx="76" ry="86" fill="url(#cream-${id})"/>
    <ellipse cx="-12" cy="-8" rx="44" ry="52" fill="url(#ink-${id})"/>
    <rect x="-20" y="58" width="40" height="150" rx="20" fill="url(#cream-${id})"/>
    <rect x="-20" y="136" width="40" height="72" rx="20" fill="url(#ink-${id})"/>
  </g>
  <g transform="translate(492 250) rotate(18)">
    <ellipse cx="0" cy="0" rx="76" ry="86" fill="url(#cream-${id})"/>
    <ellipse cx="12" cy="-8" rx="44" ry="52" fill="url(#ink-${id})"/>
    <rect x="-20" y="58" width="40" height="150" rx="20" fill="url(#cream-${id})"/>
    <rect x="-20" y="136" width="40" height="72" rx="20" fill="url(#ink-${id})"/>
  </g>
</g>`;
  },

  charger(pal, id, alt = false) {
    const o = alt ? -30 : 0;
    return `${shadow(400 + o, 648, 240, 32, id)}
<g transform="translate(${o} 0)">
  <ellipse cx="330" cy="584" rx="186" ry="62" fill="url(#cream-${id})"/>
  <ellipse cx="330" cy="566" rx="170" ry="54" fill="#f8f2e8"/>
  <ellipse cx="330" cy="562" rx="118" ry="36" fill="none" stroke="${pal.metal}" stroke-width="5"/>
  <circle cx="330" cy="562" r="10" fill="${pal.metal}"/>
  <g transform="translate(520 250)">
    <rect x="-70" y="70" width="140" height="56" rx="18" fill="url(#dark-${id})"/>
    <path d="M-60 70 V-20 C-60 -70 60 -70 60 -20 V70 Z" fill="url(#dark-${id})"/>
    <rect x="-36" y="-46" width="72" height="86" rx="12" fill="#0a1622"/>
    <circle cx="0" cy="-2" r="22" fill="none" stroke="url(#gold-${id})" stroke-width="6"/>
    <path d="M0 118 V250" stroke="url(#ink-${id})" stroke-width="16" stroke-linecap="round"/>
    <rect x="-42" y="236" width="84" height="36" rx="12" fill="url(#dark-${id})"/>
  </g>
</g>`;
  },

  giftbox(pal, id, alt = false) {
    const o = alt ? 30 : 0;
    const dark = pal === NAVY;
    const box = dark ? "url(#cream-" + id + ")" : "url(#dark-" + id + ")";
    const ribbon = dark ? "url(#dark-" + id + ")" : "url(#gold-" + id + ")";
    return `${shadow(400 + o, 664, 240, 34, id)}
<g transform="translate(${o} 0)">
  <rect x="206" y="400" width="388" height="248" rx="14" fill="${box}"/>
  <rect x="184" y="330" width="432" height="92" rx="14" fill="${box}"/>
  <rect x="184" y="330" width="432" height="92" rx="14" fill="#fff" opacity="0.06"/>
  <rect x="376" y="330" width="48" height="318" fill="${ribbon}"/>
  <rect x="184" y="330" width="432" height="16" fill="#000" opacity="0.14"/>
  <path d="M400 330 C300 320 250 210 322 196 C376 186 398 268 400 330 Z" fill="${ribbon}"/>
  <path d="M400 330 C500 320 550 210 478 196 C424 186 402 268 400 330 Z" fill="${ribbon}"/>
  <path d="M400 330 C330 300 290 250 300 228" stroke="#000" stroke-width="5" opacity="0.14" fill="none"/>
  <path d="M400 330 C470 300 510 250 500 228" stroke="#000" stroke-width="5" opacity="0.14" fill="none"/>
  <ellipse cx="400" cy="332" rx="34" ry="26" fill="${box}"/>
  <path d="M196 560 H604" stroke="#fff" stroke-width="4" opacity="0.12"/>
</g>`;
  },

  journal(pal, id, alt = false) {
    const o = alt ? -34 : 0;
    return `${shadow(400 + o, 650, 230, 30, id)}
<g transform="translate(${o} 0) rotate(-8 400 460)">
  <rect x="236" y="252" width="320" height="410" rx="22" fill="#c9b79f"/>
  <rect x="256" y="232" width="320" height="410" rx="22" fill="url(#cream-${id})"/>
  <rect x="256" y="232" width="300" height="410" rx="22" fill="url(#dark-${id})" opacity="0.92" transform="translate(26 0)"/>
  <rect x="318" y="232" width="14" height="410" fill="#000" opacity="0.25"/>
  <rect x="420" y="330" width="86" height="112" rx="6" fill="none" stroke="url(#gold-${id})" stroke-width="4"/>
  <path d="M440 362 H486 M440 382 H486 M440 402 H470" stroke="url(#gold-${id})" stroke-width="4" stroke-linecap="round"/>
  <rect x="560" y="252" width="26" height="370" rx="8" fill="url(#gold-${id})" opacity="0.85"/>
</g>`;
  },

  pen(pal, id, alt = false) {
    const o = alt ? 34 : 0;
    return `${shadow(400 + o, 640, 240, 30, id)}
<g transform="translate(${o} 0)">
  <circle cx="300" cy="470" r="96" fill="url(#cream-${id})"/>
  <circle cx="300" cy="470" r="72" fill="none" stroke="#00000018" stroke-width="5"/>
  <g transform="translate(408 180) rotate(34)">
    <rect x="0" y="0" width="40" height="440" rx="20" fill="url(#ink-${id})"/>
    <rect x="0" y="0" width="14" height="440" rx="7" fill="#fff" opacity="0.12"/>
    <path d="M0 40 V120" stroke="url(#gold-${id})" stroke-width="10"/>
    <rect x="34" y="150" width="12" height="130" rx="6" fill="url(#gold-${id})"/>
    <path d="M0 420 L40 420 L20 488 Z" fill="url(#gold-${id})"/>
    <circle cx="20" cy="14" r="14" fill="url(#gold-${id})"/>
  </g>
</g>`;
  },

  giftset(pal, id, alt = false) {
    const o = alt ? -26 : 0;
    const dark = pal === NAVY;
    const box = dark ? "url(#cream-" + id + ")" : "url(#dark-" + id + ")";
    return `${shadow(400 + o, 660, 260, 34, id)}
<g transform="translate(${o} 0)">
  <rect x="150" y="430" width="330" height="214" rx="16" fill="${box}"/>
  <rect x="130" y="368" width="370" height="80" rx="14" fill="${box}"/>
  <rect x="303" y="368" width="34" height="276" fill="url(#gold-${id})"/>
  <path d="M320 368 C260 350 230 280 280 272 C312 268 320 320 320 368 Z" fill="url(#gold-${id})"/>
  <path d="M320 368 C380 350 410 280 360 272 C328 268 320 320 320 368 Z" fill="url(#gold-${id})"/>
  <g transform="translate(560 320)">
    <rect x="-50" y="60" width="100" height="264" rx="20" fill="url(#amber-${id})"/>
    <ellipse cx="0" cy="60" rx="50" ry="14" fill="#f1e0bd"/>
    <rect x="-16" y="52" width="32" height="30" rx="6" fill="url(#gold-${id})"/>
    <path d="M0 22 C-14 2 12 -14 0 -44 C-8 -22 -22 -4 0 22 Z" fill="#ffcf7a"/>
    <path d="M0 8 C-7 -2 6 -12 0 -28 C-4 -16 -11 -6 0 8 Z" fill="#fff3d1"/>
    <rect x="-50" y="150" width="100" height="70" fill="#fff" opacity="0.14"/>
  </g>
</g>`;
  },

  diffuser(pal, id, alt = false) {
    const o = alt ? 34 : 0;
    return `${shadow(400 + o, 664, 220, 30, id)}
<g transform="translate(${o} 0)">
  <g stroke="#0c0c0c" stroke-width="7" stroke-linecap="round">
    <path d="M372 360 L292 96"/><path d="M388 356 L358 70"/><path d="M404 356 L438 76"/><path d="M420 362 L520 104"/><path d="M396 358 L398 58"/>
  </g>
  <rect x="350" y="316" width="100" height="48" rx="10" fill="url(#gold-${id})"/>
  <rect x="372" y="300" width="56" height="24" rx="6" fill="#111"/>
  <rect x="286" y="356" width="228" height="262" rx="34" fill="url(#amber-${id})"/>
  <rect x="306" y="380" width="30" height="206" rx="15" fill="#fff" opacity="0.18"/>
  <rect x="326" y="470" width="150" height="88" rx="8" fill="url(#cream-${id})" opacity="0.92"/>
  <path d="M350 500 H452 M350 522 H430" stroke="#0b1b2b" stroke-width="6" stroke-linecap="round" opacity="0.7"/>
  <circle cx="150" cy="580" r="58" fill="url(#cream-${id})"/>
  <ellipse cx="132" cy="560" rx="20" ry="14" fill="#fff" opacity="0.3"/>
</g>`;
  },

  watch(pal, id, alt = false) {
    const o = alt ? -34 : 0;
    return `${shadow(400 + o, 660, 190, 28, id)}
<g transform="translate(${o} 0)">
  <rect x="352" y="120" width="96" height="300" rx="30" fill="url(#ink-${id})"/>
  <rect x="352" y="390" width="96" height="290" rx="30" fill="url(#ink-${id})"/>
  ${Array.from({ length: 7 }, (_, i) => `<rect x="360" y="${150 + i * 34}" width="80" height="6" rx="3" fill="#ffffff14"/><rect x="360" y="${420 + i * 34}" width="80" height="6" rx="3" fill="#ffffff14"/>`).join("")}
  <circle cx="400" cy="400" r="146" fill="url(#gold-${id})"/>
  <circle cx="400" cy="400" r="132" fill="#0a1520"/>
  <circle cx="400" cy="400" r="112" fill="url(#dark-${id})"/>
  ${Array.from({ length: 12 }, (_, i) => { const a = (i * 30 * Math.PI) / 180; return `<line x1="${400 + Math.cos(a) * 96}" y1="${400 + Math.sin(a) * 96}" x2="${400 + Math.cos(a) * 106}" y2="${400 + Math.sin(a) * 106}" stroke="#f1e9dd" stroke-width="${i % 3 === 0 ? 5 : 2}" opacity="0.7"/>`; }).join("")}
  <path d="M400 400 V316" stroke="#f6efe4" stroke-width="9" stroke-linecap="round"/>
  <path d="M400 400 L462 438" stroke="url(#gold-${id})" stroke-width="7" stroke-linecap="round"/>
  <circle cx="400" cy="400" r="10" fill="url(#gold-${id})"/>
  <rect x="540" y="384" width="22" height="32" rx="6" fill="url(#gold-${id})"/>
</g>`;
  },

  sunglasses(pal, id, alt = false) {
    const o = alt ? 30 : 0;
    return `${shadow(400 + o, 640, 250, 30, id)}
<g transform="translate(${o} 0)">
  <path d="M120 372 C200 330 290 336 356 384" stroke="url(#gold-${id})" stroke-width="16" fill="none" stroke-linecap="round"/>
  <path d="M680 372 C600 330 510 336 444 384" stroke="url(#gold-${id})" stroke-width="16" fill="none" stroke-linecap="round"/>
  <path d="M356 384 C380 360 420 360 444 384" stroke="url(#gold-${id})" stroke-width="16" fill="none"/>
  <circle cx="268" cy="470" r="128" fill="url(#ink-${id})"/>
  <circle cx="532" cy="470" r="128" fill="url(#ink-${id})"/>
  <circle cx="268" cy="470" r="128" fill="none" stroke="url(#gold-${id})" stroke-width="14"/>
  <circle cx="532" cy="470" r="128" fill="none" stroke="url(#gold-${id})" stroke-width="14"/>
  <path d="M186 420 C226 386 286 392 318 430" stroke="#fff" stroke-width="12" fill="none" opacity="0.22" stroke-linecap="round"/>
  <path d="M450 420 C490 386 550 392 582 430" stroke="#fff" stroke-width="12" fill="none" opacity="0.22" stroke-linecap="round"/>
</g>`;
  },

  soap(pal, id, alt = false) {
    const o = alt ? -28 : 0;
    return `${shadow(400 + o, 650, 240, 32, id)}
<g transform="translate(${o} 0)">
  <rect x="196" y="496" width="408" height="120" rx="44" fill="url(#dark-${id})"/>
  <ellipse cx="400" cy="512" rx="176" ry="30" fill="#2a4258" opacity="0.65"/>
  <rect x="236" y="388" width="328" height="118" rx="42" fill="url(#cream-${id})"/>
  <ellipse cx="400" cy="404" rx="140" ry="24" fill="#fff" opacity="0.4"/>
  <rect x="284" y="284" width="232" height="112" rx="40" fill="url(#cream-${id})"/>
  <ellipse cx="400" cy="298" rx="98" ry="18" fill="#fff" opacity="0.5"/>
  <circle cx="400" cy="340" r="34" fill="none" stroke="#0b1b2b" stroke-width="5" opacity="0.55"/>
  <path d="M384 340 C392 328 408 328 416 340 C408 352 392 352 384 340 Z" fill="#0b1b2b" opacity="0.55"/>
  <circle cx="620" cy="560" r="26" fill="url(#cream-${id})"/><circle cx="668" cy="520" r="14" fill="url(#cream-${id})"/><circle cx="176" cy="580" r="16" fill="url(#cream-${id})"/>
</g>`;
  },

  candle(pal, id, alt = false) {
    const o = alt ? 34 : 0;
    return `${shadow(400 + o, 652, 210, 30, id)}
<g transform="translate(${o} 0)">
  <path d="M400 146 C356 200 356 250 400 268 C444 250 444 200 400 146 Z" fill="#ffcf7a" opacity="0.95"/>
  <path d="M400 190 C380 220 380 246 400 256 C420 246 420 220 400 190 Z" fill="#fff6dd"/>
  <path d="M400 268 V300" stroke="#2a1c0c" stroke-width="6"/>
  <ellipse cx="400" cy="306" rx="96" ry="22" fill="#f3e3c2"/>
  <rect x="290" y="306" width="220" height="316" rx="34" fill="url(#cream-${id})"/>
  <rect x="290" y="450" width="220" height="120" fill="#0b1b2b" opacity="0.92"/>
  <path d="M330 488 H462 M330 516 H436 M330 544 H450" stroke="#f1e9dd" stroke-width="7" stroke-linecap="round" opacity="0.85"/>
  <rect x="308" y="330" width="26" height="264" rx="13" fill="#fff" opacity="0.3"/>
  <ellipse cx="400" cy="622" rx="110" ry="16" fill="#000" opacity="0.14"/>
  <path d="M560 380 C600 330 660 330 690 370" stroke="#4d6b43" stroke-width="7" fill="none" stroke-linecap="round"/>
  ${leaf(640, 350, -40, 0.7, id)}${leaf(676, 368, -10, 0.62, id)}
</g>`;
  },
};

/* --------------------------------------------------------------- variations --- */
function render(motif, palette, alt) {
  const id = `${motif}${alt ? "b" : "a"}${palette === NAVY ? "n" : palette === SAND ? "s" : "c"}`;
  return frame(motifs[motif](palette, id, alt), palette, { warm: palette !== NAVY, id });
}

export const CATEGORY_IMAGES = {
  "cat-home": render("vase", SAND, false),
  "cat-electronics": render("headphones", NAVY, false),
  "cat-gifts": render("giftbox", { ...SAND, bg1: "#e6dccd", bg2: "#bfae97" }, false),
  "cat-lifestyle": render("diffuser", NAVY, false),
};

for (const [name, svg] of Object.entries(CATEGORY_IMAGES)) {
  fs.writeFileSync(path.join(OUT, `${name}.svg`), svg, "utf8");
}

export const PRODUCTS = [
  { slug: "dune-ceramic-donut-vase", motif: "vase", palette: SAND },
  { slug: "onyx-arch-table-lamp", motif: "lamp", palette: SAND },
  { slug: "woven-accent-throw", motif: "throw", palette: SAND },
  { slug: "stoneware-pour-over-mug-set", motif: "mug", palette: SAND },
  { slug: "marble-vanity-tray", motif: "tray", palette: SAND },
  { slug: "halo-wireless-headphones", motif: "headphones", palette: NAVY },
  { slug: "pebble-bluetooth-speaker", motif: "speaker", palette: NAVY },
  { slug: "echo-wireless-earbuds", motif: "earbuds", palette: SAND },
  { slug: "arc-fast-charging-dock", motif: "charger", palette: NAVY },
  { slug: "midnight-ribbon-gift-box", motif: "giftbox", palette: SAND },
  { slug: "linen-bound-journal", motif: "journal", palette: SAND },
  { slug: "brass-signature-pen", motif: "pen", palette: SAND },
  { slug: "celebration-gift-set", motif: "giftset", palette: NAVY },
  { slug: "amber-reed-diffuser", motif: "diffuser", palette: NAVY },
  { slug: "minimalist-stone-watch", motif: "watch", palette: SAND },
  { slug: "sahara-sunglasses", motif: "sunglasses", palette: NAVY },
  { slug: "shea-charcoal-soap-trio", motif: "soap", palette: SAND },
  { slug: "cedar-amber-candle", motif: "candle", palette: SAND },
];

for (const p of PRODUCTS) {
  const main = render(p.motif, p.palette, false);
  const altPalette = p.palette === NAVY ? SAND : NAVY;
  const alt = render(p.motif, altPalette, true);
  fs.writeFileSync(path.join(OUT, "products", `${p.slug}.svg`), main, "utf8");
  fs.writeFileSync(path.join(OUT, "products", `${p.slug}-2.svg`), alt, "utf8");
}

console.log(`Generated ${Object.keys(CATEGORY_IMAGES).length} category covers and ${PRODUCTS.length * 2} product images.`);
