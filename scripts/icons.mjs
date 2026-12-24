#!/usr/bin/env node
/* Generates every icon and splash image from one vector master: resources/icon.svg

     npm run icons

   Web (PWA)   -> src/icons/*, src/splash/* (+ src/splash/index.json, read by the build)
   Native      -> resources/{icon-only,icon-foreground,icon-background,splash,splash-dark}.png
                  (inputs for `npx @capacitor/assets generate`, see package.json "icons:native")
   Stores      -> resources/store/icon-1024.png (App Store), icon-512.png (Google Play)

   To change the icon, replace resources/icon.svg (keep the <g id="bg"> and <g id="art"> groups) and re-run. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => path.join(root, ...p);
const BG = '#0f1117';                       // app background (manifest background_color, splash)
const GRID = 180;                           // the master's design grid

const src = fs.readFileSync(at('resources/icon.svg'), 'utf8');
const pick = (re, what) => { const m = src.match(re); if (!m) throw new Error(`resources/icon.svg: ${what} not found`); return m[0]; };
const defs = pick(/<defs>[\s\S]*?<\/defs>/, '<defs>');
const bg = pick(/<g id="bg">[\s\S]*?<\/g>/, '<g id="bg">');
const artStart = src.indexOf('<g id="art">');
if (artStart < 0) throw new Error('resources/icon.svg: <g id="art"> not found');
const art = src.slice(artStart, src.lastIndexOf('</g>') + 4);

const doc = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${GRID} ${GRID}">${defs}${inner}</svg>`;
const scaled = (k) => `<g transform="translate(90 90) scale(${k}) translate(-90 -90)">${art}</g>`;
const variants = {
  full: doc(bg + art),                                                              // square, edge to edge (iOS masks it itself)
  rounded: doc(`<clipPath id="rr"><rect width="${GRID}" height="${GRID}" rx="40"/></clipPath><g clip-path="url(#rr)">${bg}${art}</g>`),
  maskable: doc(bg + scaled(0.8)),                                                  // Android adaptive: art inside the 80% safe zone
  foreground: doc(scaled(0.85)),                                                    // Android adaptive foreground (transparent); @capacitor/assets adds the outer inset
  background: doc(bg),
};
const render = (variant, size) => sharp(Buffer.from(variants[variant]), { density: (72 * size) / GRID }).resize(size, size).png({ compressionLevel: 9 });
const out = async (img, file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); await img.toFile(file); return file; };
const made = [];
const save = async (variant, size, rel, { flatten } = {}) => {
  let img = render(variant, size);
  if (flatten) img = img.flatten({ background: BG });
  made.push(path.relative(root, await out(img, at(rel))));
};

// ---- web icons
await save('rounded', 192, 'src/icons/icon-192.png');
await save('rounded', 512, 'src/icons/icon-512.png');
await save('maskable', 192, 'src/icons/icon-maskable-192.png');
await save('maskable', 512, 'src/icons/icon-maskable-512.png');
await save('full', 180, 'src/icons/apple-touch-icon.png');
await save('rounded', 32, 'src/icons/favicon-32.png');
await save('full', 600, 'src/icons/share.png');                                     // link-preview image (og:image)

// ---- store listing icons
await save('full', 1024, 'resources/store/icon-1024.png');
await save('full', 512, 'resources/store/icon-512.png');

// ---- inputs for @capacitor/assets (native icons + splash)
await save('full', 1024, 'resources/icon-only.png');
await save('foreground', 1024, 'resources/icon-foreground.png');
await save('background', 1024, 'resources/icon-background.png');
const splash = async (w, h, iconPx) => {
  const icon = await render('rounded', iconPx).toBuffer();
  return sharp({ create: { width: w, height: h, channels: 4, background: BG } }).composite([{ input: icon, gravity: 'centre' }]).png({ compressionLevel: 9 });
};
for (const name of ['splash', 'splash-dark']) made.push(path.relative(root, await out(await splash(2732, 2732, 520), at(`resources/${name}.png`))));

// ---- iOS home-screen launch images (portrait). iOS only shows a splash for an exact device match.
// [css width, css height, pixel ratio]
const IOS = [
  [320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3], [428, 926, 3],
  [393, 852, 3], [430, 932, 3], [402, 874, 3], [440, 956, 3], [420, 912, 3],
  [744, 1133, 2], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1112, 2], [834, 1194, 2], [834, 1210, 2], [1024, 1366, 2], [1032, 1376, 2],
];
fs.rmSync(at('src/splash'), { recursive: true, force: true });
const index = [];
for (const [w, h, r] of IOS) {
  const file = `splash/ios-${w * r}x${h * r}.png`;
  const iconPx = Math.round(Math.min(w, 520) * 0.3 * r);
  await out(await splash(w * r, h * r, iconPx), at('src', file));
  index.push({ href: file, media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)` });
}
fs.writeFileSync(at('src/splash/index.json'), JSON.stringify(index, null, 1) + '\n');

console.log(made.map((f) => '  ' + f.replace(/\\/g, '/')).join('\n'));
console.log(`  src/splash/: ${index.length} iOS launch images`);
