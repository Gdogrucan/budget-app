#!/bin/bash
# Test sitesini derler. Çıktı: $1 (varsayılan dist). GitHub Pages "web" dalından yayınlar.
set -e
cd "$(dirname "$0")/.."
OUT="${1:-dist}"
export WEB_BASE=/budget-app
# Mağaza sayfalarında (gizlilik, destek) doldurulmamış alan kaldıysa yayınlama
if [ -z "$ALLOW_PLACEHOLDERS" ] && grep -ln "__[A-Z_]*__" public/*.html; then echo "Yukarıdaki sayfalarda doldurulmamış alan var (e-posta ya da tarih)"; exit 1; fi
rm -rf "$OUT"
npx expo export --platform web --output-dir "$OUT"
cp assets/images/icon.png "$OUT/icon.png"
cp assets/images/pwa-192.png assets/images/pwa-512.png "$OUT/"
# Chrome'un "uygulamayı yükle" penceresi için tanım dosyası (Ana Ekrana Ekle afişindeki Ekle düğmesi)
cat > "$OUT/manifest.webmanifest" <<'JSON'
{
  "name": "Family Budget",
  "short_name": "Family Budget",
  "id": "/budget-app/",
  "start_url": "/budget-app/",
  "scope": "/budget-app/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#0B1F4B",
  "icons": [
    { "src": "/budget-app/pwa-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/budget-app/pwa-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" }
  ]
}
JSON
node - "$OUT" <<'JS'
const fs = require('fs'), f = process.argv[2] + '/index.html';
const tags = `<meta name="robots" content="noindex"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Family Budget"><link rel="apple-touch-icon" href="/budget-app/icon.png"><link rel="manifest" href="/budget-app/manifest.webmanifest"><meta name="theme-color" content="#0B1F4B">`;
// viewport-fit=cover: iPhone alttaki güvenli boşluğu bildirsin; yoksa alt menü yazıları yuvarlak köşede kesilir
const html = fs.readFileSync(f, 'utf8').replace(/(<meta name="viewport" content="[^"]*)"/, '$1, viewport-fit=cover"').replace('</head>', tags + '</head>').replace(/<title>.*?<\/title>/, '<title>Family Budget</title>');
fs.writeFileSync(f, html);
JS
cp "$OUT/index.html" "$OUT/404.html" # alt sayfa yenilenince de uygulama açılsın
touch "$OUT/.nojekyll"               # yoksa _expo klasörü yayınlanmaz
