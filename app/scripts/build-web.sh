#!/bin/bash
# Test sitesini derler. Çıktı: $1 (varsayılan dist). GitHub Pages "web" dalından yayınlar.
set -e
cd "$(dirname "$0")/.."
OUT="${1:-dist}"
export WEB_BASE=/budget-app
rm -rf "$OUT"
npx expo export --platform web --output-dir "$OUT"
cp assets/images/icon.png "$OUT/icon.png"
node - "$OUT" <<'JS'
const fs = require('fs'), f = process.argv[2] + '/index.html';
const tags = `<meta name="robots" content="noindex"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Family Budget"><link rel="apple-touch-icon" href="/budget-app/icon.png">`;
const html = fs.readFileSync(f, 'utf8').replace('</head>', tags + '</head>').replace(/<title>.*?<\/title>/, '<title>Family Budget</title>');
fs.writeFileSync(f, html);
JS
cp "$OUT/index.html" "$OUT/404.html" # alt sayfa yenilenince de uygulama açılsın
touch "$OUT/.nojekyll"               # yoksa _expo klasörü yayınlanmaz
