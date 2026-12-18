const fs = require('fs');
const [src, mapFile, out] = process.argv.slice(2);
let h = fs.readFileSync(src, 'utf8');
if (!h.startsWith('<!DOCTYPE html>')) { console.error('La page source ne commence pas par <!DOCTYPE html>'); process.exit(1); }
const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const missing = [];
// Les textes les plus longs d'abord
for (const fr of Object.keys(map).sort((a, b) => b.length - a.length)) {
  const en = map[fr];
  let n = 0;
  h = h.replace(new RegExp('(>\\s*)' + esc(fr) + '(\\s*<)', 'g'), (m, a, b) => { n++; return a + en + b; });
  h = h.replace(new RegExp('(\\s(?:aria-label|alt|content|title)=")' + esc(fr) + '(")', 'g'), (m, a, b) => { n++; return a + en + b; });
  if (!n) missing.push(fr);
}
const BASE = 'https://mokaba-lab.github.io/mouctarkaba.github.io/';
const rep = (a, b) => { if (!h.includes(a)) missing.push('[structure] ' + a); h = h.split(a).join(b); };
rep('<html lang="fr">', '<html lang="en">');
rep('href="style.css"', 'href="../style.css"');
rep('src="script.js"', 'src="../script.js"');
h = h.replace(/(href|src)="assets\//g, '$1="../assets/');
rep('../assets/cv/CV-Mouctar-KABA.pdf', '../assets/cv/CV-Mouctar-KABA-EN.pdf');
rep('<link rel="canonical" href="' + BASE + '">', '<link rel="canonical" href="' + BASE + 'en/">');
rep('<meta property="og:url" content="' + BASE + '">', '<meta property="og:url" content="' + BASE + 'en/">');
rep('og-image.png', 'og-image-en.png');
h = h.replace(/<meta property="og:locale" content="fr_FR">(\r?\n)<meta property="og:locale:alternate" content="en_US">/, '<meta property="og:locale" content="en_US">$1<meta property="og:locale:alternate" content="fr_FR">');
rep('data-suffix=" ans+"', 'data-suffix=" years+"');
rep('data-suffix=" kWc"', 'data-suffix=" kWp"');
rep('<a href="en/" class="lang-switch" lang="en" hreflang="en" aria-label="English version">EN</a>', '<a href="../" class="lang-switch" lang="fr" hreflang="fr" aria-label="Version française">FR</a>');
fs.writeFileSync(out, h);
console.log(missing.length ? 'NON APPLIQUÉS :\n' + missing.join('\n') : 'tout appliqué');