import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, StyleSheet, KeyboardAvoidingView, Platform, RefreshControl, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useStore, money, today, showDate, parseNum, numText } from '../store';
import type { Asset, AssetKind } from '../store';
import { confirmAction } from '../confirm';
import { DateField } from '../DateField';
import { KINDS, assetName, choices, isLive } from '../assets';
import { cachedPrices, convert, refreshPrices, unitPrice } from '../prices';
import type { Prices } from '../prices';

const GREEN = '#2e9e5b';
const RED = '#c0392b';

export default function Invest() {
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { data, loaded, addAsset, updateAsset, removeAsset } = useStore();
  const { assets, currency } = data;

  const [prices, setPrices] = useState<Prices>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef<Prices | null>(null);
  const running = useRef<Promise<void>>(Promise.resolve());

  const refresh = useCallback(() => {
    running.current = running.current.then(async () => {
      const old = latest.current ?? (await cachedPrices());
      setPrices(old);
      const r = await refreshPrices(old, assets, currency);
      latest.current = r.prices;
      setPrices(r.prices);
      setFailed(r.failed);
    });
    return running.current;
  }, [assets, currency]);

  useFocusEffect(
    useCallback(() => {
      if (loaded) refresh();
    }, [loaded, refresh])
  );

  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Asset | null>(null);
  const [kind, setKind] = useState<AssetKind>('gold');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [buy, setBuy] = useState('');
  const [manual, setManual] = useState('');
  const [buyCur, setBuyCur] = useState(''); // alış hangi parayla yapıldı (ör. doları TL ile)
  const [date, setDate] = useState(today());
  const [err, setErr] = useState('');
  useEffect(() => setErr(''), [kind, code, name, qty, buy, manual, date, buyCur]);

  // Doviz alırken aynı para olamaz: USD uygulamasında dolar varsayılan olarak TL ile alınmış sayılır
  const sameAsAsset = (c: string) => kind === 'fx' && code === c;
  const formCur = buyCur || (edit ? edit.cur : sameAsAsset(currency) ? (currency === 'TRY' ? 'USD' : 'TRY') : currency);
  const curChoices = Array.from(new Set([currency, 'TRY', 'USD', 'EUR'])).filter((c) => !sameAsAsset(c));
  const qtyN = parseNum(qty, lang);
  const buyN = parseNum(buy, lang);

  function show(a: Asset | null) {
    setEdit(a);
    setKind(a?.kind ?? 'gold');
    setCode(a?.code ?? 'gram');
    setName(a?.name ?? '');
    setQty(a ? numText(a.qty, lang) : '');
    setBuy(a ? numText(a.buy, lang) : '');
    setManual(a?.manual !== undefined ? numText(a.manual, lang) : '');
    setDate(a?.date ?? today());
    setBuyCur('');
    setErr('');
    setOpen(true);
  }
  function pickKind(k: AssetKind) {
    setKind(k);
    setCode(choices(k)[0]?.code ?? '');
  }

  function save() {
    const man = manual.trim() ? parseNum(manual, lang) : undefined;
    if (!isLive(kind) && !name.trim()) return setErr(L('Varlığın adını yaz', 'Enter a name'));
    if (!(qtyN > 0) || !isFinite(qtyN)) return setErr(L('Geçerli bir miktar yaz', 'Enter a valid quantity'));
    if (!(buyN > 0) || !isFinite(buyN)) return setErr(L('Geçerli bir alış fiyatı yaz', 'Enter a valid buy price'));
    if (sameAsAsset(formCur)) return setErr(L('Hangi parayla aldığını seç', 'Pick the currency you paid with'));
    if (man !== undefined && (!(man > 0) || !isFinite(man))) return setErr(L('Güncel fiyat geçersiz', 'Current price is not valid'));
    const a = { kind, code, name: isLive(kind) ? '' : name.trim(), qty: qtyN, buy: buyN, cur: formCur, date, manual: man };
    if (edit) updateAsset(edit.id, a);
    else addAsset(a);
    setOpen(false);
  }

  function remove(a: Asset) {
    confirmAction({
      title: L('Varlık silinsin mi?', 'Delete this asset?'),
      message: assetName(a, lang),
      yes: L('Sil', 'Delete'),
      no: L('Vazgeç', 'Cancel'),
      onYes: () => {
        removeAsset(a.id);
        setOpen(false);
      },
    });
  }

  const rows = assets.map((a) => {
    const { price, at } = unitPrice(a, currency, prices);
    const cost = convert(a.buy * a.qty, a.cur, currency, prices);
    const value = price === undefined ? undefined : price * a.qty;
    return { a, price, at, cost, value };
  });
  // Toplama yalnızca hem maliyeti hem güncel değeri bilinenler girer
  const known = rows.filter((r) => r.value !== undefined && r.cost !== undefined);
  const total = known.reduce((n, r) => n + (r.value ?? 0), 0);
  const cost = known.reduce((n, r) => n + (r.cost ?? 0), 0);
  const missing = rows.length - known.length;

  function gain(value: number, base: number) {
    const diff = value - base;
    const pct = numText(Math.abs(Math.round((diff / base) * 1000) / 10), lang);
    const sign = diff < 0 ? '-' : '+';
    return `${sign}${money(Math.abs(diff), currency)} (${sign}${lang === 'tr' ? `%${pct}` : `${pct}%`})`;
  }
  function stamp(ms: number) {
    const d = new Date(ms);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  const used = (k: AssetKind) => assets.some((a) => a.kind === k && a.manual === undefined);
  const sources = [
    used('gold') ? { label: 'Gold: xaus.com', url: 'https://xaus.com' } : null,
    used('crypto') ? { label: 'Powered by CoinGecko', url: 'https://www.coingecko.com' } : null,
    prices.fx ? { label: 'Rates By Exchange Rate API', url: 'https://www.exchangerate-api.com' } : null,
  ].filter((x) => x !== null);

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView
        contentContainerStyle={{ padding: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={busy}
            onRefresh={async () => {
              setBusy(true);
              await refresh();
              setBusy(false);
            }}
          />
        }
      >
        <Text style={s.h1}>{L('Yatırımlar', 'Investments')}</Text>

        <View style={s.card}>
          <Text style={s.label}>{L('Güncel değer', 'Current value')}</Text>
          <Text style={s.big}>{money(total, currency)}</Text>
          {cost > 0 ? (
            <Text style={[s.gain, { color: total < cost ? '#ff8a80' : '#7ee2a8' }]}>{gain(total, cost)}</Text>
          ) : null}
          <Text style={s.label}>
            {L('Maliyet: ', 'Cost: ')}
            {money(cost, currency)}
          </Text>
          {missing > 0 ? (
            <Text style={s.warn}>
              {L(`${missing} varlığın güncel fiyatı yok, toplama dahil değil`, `${missing} without a current price, not in the total`)}
            </Text>
          ) : null}
        </View>

        <TouchableOpacity style={s.addBtn} onPress={() => show(null)}>
          <Text style={s.addText}>{L('+ Varlık ekle', '+ Add asset')}</Text>
        </TouchableOpacity>

        {failed ? (
          <Text style={s.fail}>
            {L('Bazı fiyatlar alınamadı. Varsa son bilinen fiyat gösteriliyor, yenilemek için aşağı çek.', 'Some prices could not be loaded. Last known prices are shown if available. Pull down to retry.')}
          </Text>
        ) : null}

        {rows.length === 0 ? (
          <Text style={s.empty}>
            {L('Henüz varlık yok. Altın, döviz ve kriptonun fiyatı otomatik gelir; hisse ve fonda elle yazarsın.', 'No assets yet. Gold, currency and crypto prices load automatically; enter stock and fund prices yourself.')}
          </Text>
        ) : null}

        {rows.map(({ a, price, at, cost: c, value }) => (
          <TouchableOpacity
            key={a.id}
            activeOpacity={0.7}
            onPress={() => show(a)}
            style={[s.item, { borderLeftColor: KINDS.find((k) => k.key === a.kind)?.color }]}
          >
            <View style={s.line}>
              <Text style={s.title} numberOfLines={1}>
                {assetName(a, lang)}
              </Text>
              <Text style={s.value}>{value === undefined ? '—' : money(value, currency)}</Text>
            </View>
            <View style={s.line}>
              <Text style={s.meta}>
                {numText(a.qty, lang)} × {money(a.buy, a.cur)}
              </Text>
              {value !== undefined && c !== undefined ? (
                <Text style={[s.itemGain, { color: value < c ? RED : GREEN }]}>{gain(value, c)}</Text>
              ) : (
                <Text style={[s.itemGain, { color: '#d35400' }]}>
                  {isLive(a.kind) ? L('Fiyat bekleniyor', 'Waiting for price') : L('Güncel fiyatı yaz', 'Enter current price')}
                </Text>
              )}
            </View>
            <Text style={s.meta}>
              {L('Alış: ', 'Bought: ')}
              {showDate(a.date)}
              {price !== undefined ? L('  ·  Şimdi: ', '  ·  Now: ') + money(price, currency) : ''}
              {price !== undefined ? (at ? ` (${stamp(at)})` : L(' (elle)', ' (manual)')) : ''}
            </Text>
          </TouchableOpacity>
        ))}

        {used('gold') ? (
          <Text style={s.foot}>
            {L('Altın, uluslararası ons fiyatından hesaplanır. Kuyumcu fiyatı, özellikle çeyrek ve tamda, farklı olabilir.', 'Gold is calculated from the international spot price. Dealer prices can differ, especially for coins.')}
          </Text>
        ) : null}
        {rows.length > 0
          ? sources.map((x) => (
              <Text key={x.url} style={s.link} onPress={() => Linking.openURL(x.url)}>
                {x.label}
              </Text>
            ))
          : null}
      </ScrollView>

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.sheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={s.sheetTitle}>{edit ? L('Varlığı düzenle', 'Edit asset') : L('Varlık ekle', 'Add asset')}</Text>

              <View style={s.chips}>
                {KINDS.map((k) => (
                  <TouchableOpacity key={k.key} style={[s.chip, kind === k.key && { backgroundColor: k.color }]} onPress={() => pickKind(k.key)}>
                    <Text style={[s.chipText, kind === k.key && s.chipTextOn]}>{k[lang]}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {isLive(kind) ? (
                <>
                  <Text style={s.fieldLabel}>{L('Hangisi', 'Which one')}</Text>
                  <View style={s.chips}>
                    {choices(kind).map((c) => (
                      <TouchableOpacity key={c.code} style={[s.chip, code === c.code && s.chipOn]} onPress={() => setCode(c.code)}>
                        <Text style={[s.chipText, code === c.code && s.chipTextOn]}>{c[lang]}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              ) : (
                <>
                  <Text style={s.fieldLabel}>{L('Adı', 'Name')}</Text>
                  <TextInput style={s.input} value={name} onChangeText={setName} placeholder={L('ör. THYAO, fon kodu, arsa', 'e.g. AAPL, fund code, land')} />
                </>
              )}

              <Text style={s.fieldLabel}>{L('Miktar', 'Quantity')}</Text>
              <TextInput style={s.input} value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder={L('ör. 10', 'e.g. 10')} />

              <Text style={s.fieldLabel}>{L('Hangi parayla aldın', 'Paid in')}</Text>
              <View style={[s.chips, { marginBottom: 4 }]}>
                {curChoices.map((c) => (
                  <TouchableOpacity key={c} style={[s.chip, formCur === c && s.chipOn]} onPress={() => setBuyCur(c)}>
                    <Text style={[s.chipText, formCur === c && s.chipTextOn]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={s.fieldLabel}>{L(`1 adedin alış fiyatı (${formCur})`, `Buy price per unit (${formCur})`)}</Text>
              <TextInput style={s.input} value={buy} onChangeText={setBuy} keyboardType="decimal-pad" />
              {qtyN > 0 && buyN > 0 ? (
                <Text style={s.note}>
                  {L('Toplam maliyet: ', 'Total cost: ')}
                  {money(qtyN * buyN, formCur)}
                </Text>
              ) : null}

              <Text style={s.fieldLabel}>{L('Alış tarihi', 'Buy date')}</Text>
              <DateField value={date} onChange={setDate} lang={lang} max={today()} />

              <Text style={s.fieldLabel}>
                {isLive(kind)
                  ? L(`1 adedin güncel fiyatı (${formCur}) · boşsa otomatik`, `Current price per unit (${formCur}) · automatic if empty`)
                  : L(`1 adedin güncel fiyatı (${formCur})`, `Current price per unit (${formCur})`)}
              </Text>
              <TextInput style={s.input} value={manual} onChangeText={setManual} keyboardType="decimal-pad" />

              {edit ? (
                <TouchableOpacity style={s.delBtn} onPress={() => remove(edit)}>
                  <Text style={s.delText}>{L('Varlığı sil', 'Delete asset')}</Text>
                </TouchableOpacity>
              ) : null}
              {err ? <Text style={s.err}>{err}</Text> : null}
              <View style={s.btnRow}>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => setOpen(false)}>
                  <Text style={s.btnText}>{L('Vazgeç', 'Cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={save}>
                  <Text style={s.btnText}>{L('Kaydet', 'Save')}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f4f6fb' },
  h1: { fontSize: 28, fontWeight: '700', color: '#0B1F4B', marginBottom: 12 },
  card: { backgroundColor: '#0B1F4B', borderRadius: 16, padding: 18 },
  label: { color: '#aab6d6', fontSize: 13 },
  big: { color: 'white', fontSize: 34, fontWeight: '700', marginVertical: 4 },
  gain: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  warn: { color: '#FFD60A', fontSize: 13, marginTop: 8 },
  addBtn: { backgroundColor: '#FFD60A', padding: 14, borderRadius: 12, alignItems: 'center', marginTop: 14, marginBottom: 14 },
  addText: { color: '#0B1F4B', fontWeight: '700', fontSize: 16 },
  fail: { color: '#d35400', fontSize: 13, marginBottom: 12 },
  empty: { color: '#7a859f', fontSize: 15, lineHeight: 21 },
  item: { backgroundColor: 'white', borderRadius: 10, padding: 12, marginBottom: 8, borderLeftWidth: 5 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 3 },
  title: { flexShrink: 1, fontSize: 16, fontWeight: '700', color: '#0B1F4B' },
  value: { fontSize: 16, fontWeight: '700', color: '#0B1F4B' },
  itemGain: { fontSize: 13, fontWeight: '700' },
  meta: { flexShrink: 1, fontSize: 12, color: '#7a859f' },
  foot: { fontSize: 12, color: '#7a859f', marginTop: 8, marginBottom: 6 },
  link: { fontSize: 12, color: '#2980b9', paddingVertical: 4 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36, maxHeight: '90%' },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#0B1F4B', marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 12, marginTop: 8, fontSize: 16 },
  fieldLabel: { fontSize: 13, color: '#7a859f', marginTop: 16 },
  note: { fontSize: 13, color: '#0B1F4B', marginTop: 8 },
  err: { fontSize: 14, color: '#c0392b', marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: 'white' },
  delBtn: { marginTop: 18, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: '#c0392b', alignItems: 'center' },
  delText: { color: '#c0392b', fontWeight: '700', fontSize: 15 },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 18 },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#0B1F4B', fontWeight: '700', fontSize: 16 },
});
