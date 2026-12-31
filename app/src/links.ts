// Mağaza sayfaları: public/ klasöründeki sabit HTML dosyaları, web derlemesiyle birlikte yayınlanır.
// Aynı adresler App Store Connect'e de girilir; değiştirme.
const BASE = 'https://gdogrucan.github.io/budget-app';
export const privacyUrl = (lang: 'tr' | 'en') => `${BASE}/${lang === 'tr' ? 'gizlilik' : 'privacy'}.html`;
export const supportUrl = (lang: 'tr' | 'en') => `${BASE}/${lang === 'tr' ? 'destek' : 'support'}.html`;
