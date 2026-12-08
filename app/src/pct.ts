import i18n from './i18n';

// Yüzde yazımı dile göre: Türkçede %40, İngilizcede 40%
export function pct(n: number | string) {
  return i18n.language.startsWith('tr') ? `%${n}` : `${n}%`;
}
