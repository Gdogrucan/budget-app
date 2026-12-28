import { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { webNarrow } from './web';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore, money, monthAdd, today, showDate, numLocale } from './store';
import type { Item } from './store';
import { catLabel, catColor, subColor, groupOf } from './categories';
import { KINDS } from './assets';
import { cachedPrices, unitPrice } from './prices';
import type { Prices } from './prices';
import { Pie } from './Pie';
import { cardLabel } from './names';
import { monthBudget } from './budget';

// Analiz: seçilen ayda para nereden geldi, nereye gitti; bütçe tuttu mu; geçen aya göre ne değişti;
// hangi kartla ne harcandı; yatırıma ne ayrıldı.
// Ana sayfanın üstünde tam ekran açılır (ayrı sayfa değil)
export function AnalysisView({ start, onClose }: { start: string; onClose: () => void }) {
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { data } = useStore();
  // Yatırım sayfasıyla aynı rakam: son alınan fiyatlarla güncel değer (fiyat yoksa alış değeri)
  const [prices, setPrices] = useState<Prices>({});
  useEffect(() => {
    cachedPrices().then(setPrices).catch(() => {});
  }, []);
  const [ym, setYm] = useState(/^\d{4}-\d{2}$/.test(start) ? start : today().slice(0, 7));
  const cur = data.currency;
  const fmt = (n: number) => {
    try {
      return new Intl.NumberFormat(numLocale(), { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n);
    } catch {
      return `${Math.round(n)} ${cur}`;
    }
  };

  // Dar yerler için (özet kutuları, pasta ortası): para birimi kodu olmadan
  const n0 = (n: number) => {
    try {
      return new Intl.NumberFormat(numLocale(), { maximumFractionDigits: 0 }).format(n);
    } catch {
      return String(Math.round(n));
    }
  };
  // Yatırım ve birikim harcama değildir: artması iyi, en büyük harcamalar listesine girmez
  const isSaving = (k?: string) => groupOf(k) === 'save';

  const monthTitle = (m: string) => {
    try {
      return new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(new Date(`${m}-15T12:00:00`));
    } catch {
      return m;
    }
  };

  // Ayın gerçek rakamları (onaylanmış bütçeler gider sayılmaz)
  const sums = (m: string) => {
    const { items, carry } = monthBudget(data, m, lang); // Bütçe sayfasıyla aynı rakamlar
    const inc = items.filter((x) => x.type === 'income');
    const exp = items.filter((x) => x.type === 'expense' && !x.fromPlan);
    const byCat = (list: Item[]) => {
      const o: Record<string, number> = {};
      for (const x of list) o[x.cat || 'other'] = (o[x.cat || 'other'] ?? 0) + x.amount;
      return o;
    };
    return {
      items,
      carry,
      inc,
      exp,
      income: inc.reduce((s, x) => s + x.amount, 0),
      expense: exp.reduce((s, x) => s + x.amount, 0),
      incByCat: byCat(inc),
      expByCat: byCat(exp),
      // Giderin ana kalemlere göre toplamı (pasta ve geçen ay karşılaştırması bununla)
      expByGroup: exp.reduce((o, x) => ((o[groupOf(x.cat)] = (o[groupOf(x.cat)] ?? 0) + x.amount), o), {} as Record<string, number>),
    };
  };

  const now = sums(ym);
  const prev = sums(monthAdd(ym, -1));
  const carry = now.carry;
  const net = now.income + carry - now.expense;

  // Geçen aya göre en çok değişen kalemler
  const cats = new Set([...Object.keys(now.expByGroup), ...Object.keys(prev.expByGroup)]);
  const changes = [...cats]
    .map((k) => ({ k, a: now.expByGroup[k] ?? 0, b: prev.expByGroup[k] ?? 0 }))
    .map((x) => ({ ...x, d: x.a - x.b }))
    .filter((x) => Math.abs(x.d) >= 1)
    .sort((x, y) => Math.abs(y.d) - Math.abs(x.d))
    .slice(0, 4);
  const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
  const expChange = pct(now.expense, prev.expense);

  // Bütçe ve gerçekleşen (onaylanmış öneriler)
  const budgets = now.items
    .filter((x) => x.fromPlan && x.budget !== undefined)
    .map((x) => ({ cat: x.cat!, budget: x.budget!, spent: x.spent ?? 0 }));

  // En büyük harcamalar
  const biggest = now.exp.filter((x) => !isSaving(x.cat)).sort((a, b) => b.amount - a.amount).slice(0, 5);

  // Ödeme yöntemine göre
  const byPay: Record<string, number> = {};
  for (const x of now.exp) if (!x.cardDue) byPay[x.pay ?? ''] = (byPay[x.pay ?? ''] ?? 0) + x.amount;
  const payRows = Object.entries(byPay)
    .map(([id, v]) => {
      const c = data.cards.find((k) => k.id === id);
      return { id, v, label: c ? cardLabel(c, data.cards, lang) : L('Nakit', 'Cash') };
    })
    .sort((a, b) => b.v - a.v);

  // Yatırım: bu ay yatırıma/birikime ayrılan + portföyün güncel değeriyle dağılımı (para birimine göre ayrı)
  const putAway = now.expByGroup.save ?? 0;
  const portfolio: Record<string, { kind: string; cur: string; v: number }> = {};
  for (const a of data.assets) {
    const k = `${a.kind}|${a.cur}`;
    portfolio[k] = portfolio[k] ?? { kind: a.kind, cur: a.cur, v: 0 };
    portfolio[k].v += a.qty * (unitPrice(a, a.cur, prices).price ?? a.buy);
  }
  const portRows = Object.values(portfolio).sort((a, b) => b.v - a.v);
  const kindLabel = (k: string) => {
    const f = KINDS.find((x) => x.key === k);
    return f ? f[lang] : k;
  };

  const empty = now.income === 0 && now.expense === 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f4f6fb', ...webNarrow }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={s.headRow}>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={s.back}>‹ {L('Geri', 'Back')}</Text>
          </TouchableOpacity>
          <Text style={s.h1}>{L('Analiz', 'Analysis')}</Text>
          <View style={{ width: 50 }} />
        </View>
        <View style={s.monthRow}>
          <TouchableOpacity style={s.arrow} onPress={() => setYm(monthAdd(ym, -1))}>
            <Text style={s.arrowText}>‹</Text>
          </TouchableOpacity>
          <Text style={s.month}>{monthTitle(ym)}</Text>
          <TouchableOpacity style={s.arrow} onPress={() => setYm(monthAdd(ym, 1))}>
            <Text style={s.arrowText}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Özet */}
        <View style={s.summary}>
          {[
            [L('Gelir', 'Income'), now.income, '#2e9e5b'],
            [L('Gider', 'Expenses'), now.expense, '#c0392b'],
            [L('Kalan', 'Left'), net, net < 0 ? '#c0392b' : '#0B1F4B'],
          ].map(([k, v, c]) => (
            <View key={k as string} style={s.sumCell}>
              <Text style={s.sumK}>
                {k as string} <Text style={s.sumCur}>{cur}</Text>
              </Text>
              <Text style={[s.sumV, { color: c as string }]} numberOfLines={1} adjustsFontSizeToFit>
                {n0(v as number)}
              </Text>
            </View>
          ))}
        </View>
        {carry !== 0 ? (
          <Text style={s.note}>
            {L('Kalan, geçen aydan devreden', 'Left includes carried over')} {fmt(carry)} {L('dahil.', '')}
          </Text>
        ) : null}
        {expChange !== null ? (
          <Text style={[s.note, { color: expChange > 0 ? '#c0392b' : '#2e9e5b', fontWeight: '700' }]}>
            {expChange > 0
              ? L(`Gider geçen aya göre %${expChange} fazla`, `Spending is ${expChange}% higher than last month`)
              : expChange < 0
                ? L(`Gider geçen aya göre %${-expChange} az`, `Spending is ${-expChange}% lower than last month`)
                : L('Gider geçen ayla aynı', 'Spending is the same as last month')}
          </Text>
        ) : null}

        {empty ? <Text style={s.empty}>{L('Bu ay için kayıt yok.', 'No records for this month.')}</Text> : null}

        {now.expense > 0 ? (
          <View style={s.box}>
            <Text style={s.h2}>{L('Gider', 'Expenses')}</Text>
            <Pie
              slices={Object.entries(now.expByGroup).map(([k, v]) => ({ key: k, label: catLabel(k, lang), value: v, color: catColor(k) }))}
              center={n0(now.expense)}
              centerSub={`${cur} · ${L('gider', 'spent')}`}
              format={fmt}
              otherLabel={L('Diğer kalemler', 'Other categories')}
            />
            {(() => {
              // Detay: türe göre en çok harcananlar (türü seçilmemişse ana kalem adıyla)
              const rows = Object.entries(now.expByCat).sort((x, y) => y[1] - x[1]).slice(0, 6);
              if (rows.length < 2) return null;
              return (
                <View style={{ marginTop: 14 }}>
                  <Text style={s.sub}>{L('Detay', 'Breakdown')}</Text>
                  {rows.map(([k, v]) => (
                    <View key={k} style={s.line}>
                      <View style={[s.dot, { backgroundColor: subColor(k) }]} />
                      <Text style={s.lineName}>
                        {catLabel(k, lang)}
                        {groupOf(k) !== k ? <Text style={{ color: '#7a859f' }}> · {catLabel(groupOf(k), lang)}</Text> : null}
                      </Text>
                      <Text style={s.lineAmt}>{fmt(v)}</Text>
                    </View>
                  ))}
                </View>
              );
            })()}
          </View>
        ) : null}

        {now.income > 0 ? (
          <View style={s.box}>
            <Text style={s.h2}>{L('Gelir', 'Income')}</Text>
            <Pie
              slices={Object.entries(now.incByCat).map(([k, v]) => ({ key: k, label: catLabel(k, lang), value: v, color: catColor(k) }))}
              center={n0(now.income)}
              centerSub={`${cur} · ${L('gelir', 'income')}`}
              format={fmt}
              otherLabel={L('Diğer kalemler', 'Other categories')}
            />
          </View>
        ) : null}

        {budgets.length ? (
          <View style={s.box}>
            <Text style={s.h2}>{L('Bütçe', 'Budget')}</Text>
            {budgets.map((b) => {
              const r = b.budget > 0 ? b.spent / b.budget : 0;
              const over = b.spent > b.budget;
              return (
                <View key={b.cat} style={{ marginBottom: 10 }}>
                  <View style={s.line}>
                    <Text style={s.lineName}>{catLabel(b.cat, lang)}</Text>
                    <Text style={[s.lineAmt, over && { color: '#c0392b' }]}>
                      {fmt(b.spent)} / {fmt(b.budget)}
                    </Text>
                  </View>
                  <View style={s.track}>
                    <View style={{ width: `${Math.min(100, r * 100)}%`, height: '100%', borderRadius: 4, backgroundColor: over ? '#e74c3c' : r >= 0.8 ? '#f1c40f' : catColor(b.cat) }} />
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {changes.length && prev.expense > 0 ? (
          <View style={s.box}>
            <Text style={s.h2}>{L('Geçen aya göre', 'Compared to last month')}</Text>
            {changes.map((x) => (
              <View key={x.k} style={s.line}>
                <Text style={s.lineName}>{catLabel(x.k, lang)}</Text>
                <Text style={[s.lineAmt, { color: (x.d > 0) !== isSaving(x.k) ? '#c0392b' : '#2e9e5b' }]}>
                  {x.d > 0 ? '▲ ' : '▼ '}
                  {fmt(Math.abs(x.d))}
                  {pct(x.a, x.b) !== null ? ` (%${Math.abs(pct(x.a, x.b)!)})` : ` (${L('yeni', 'new')})`}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {biggest.length ? (
          <View style={s.box}>
            <Text style={s.h2}>{L('En büyük harcamalar', 'Biggest expenses')}</Text>
            {biggest.map((x) => (
              <View key={x.id} style={s.line}>
                <Text style={s.lineDate}>{showDate(x.date).slice(0, 5)}</Text>
                <Text style={s.lineName} numberOfLines={1}>
                  {catLabel(x.cat, lang)}
                  {x.tag ? ` · ${x.tag}` : ''}
                </Text>
                <Text style={s.lineAmt}>{money(x.amount, cur)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {payRows.length > 1 || (payRows.length === 1 && payRows[0].id) ? (
          <View style={s.box}>
            <Text style={s.h2}>{L('Ödeme şekli', 'Payment method')}</Text>
            {payRows.map((x) => (
              <View key={x.id || 'cash'} style={s.line}>
                <Text style={s.lineName}>{x.id ? '💳 ' : '💵 '}{x.label}</Text>
                <Text style={s.lineAmt}>{fmt(x.v)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={s.box}>
          <Text style={s.h2}>{L('Yatırım', 'Investments')}</Text>
          <View style={s.line}>
            <Text style={s.lineName}>{L('Bu ay yatırıma ve birikime ayrılan', 'Put into investments and savings this month')}</Text>
            <Text style={[s.lineAmt, { color: '#1e8449' }]}>{fmt(putAway)}</Text>
          </View>
          {portRows.length ? (
            <>
              <Text style={s.sub}>{L('Portföy (güncel değer, Yatırım sekmesiyle aynı)', 'Portfolio (current value, as in Investments)')}</Text>
              {portRows.map((x) => (
                <View key={x.kind + x.cur} style={s.line}>
                  <View style={[s.dot, { backgroundColor: KINDS.find((k) => k.key === x.kind)?.color ?? '#999' }]} />
                  <Text style={s.lineName}>{kindLabel(x.kind)}</Text>
                  <Text style={s.lineAmt}>{money(x.v, x.cur)}</Text>
                </View>
              ))}
            </>
          ) : (
            <Text style={s.sub}>{L('Yatırım sekmesine varlık eklersen burada dağılımı görünür.', 'Add assets in Investments to see the breakdown here.')}</Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { fontSize: 16, color: '#6c4fd8', fontWeight: '700', width: 60 },
  h1: { fontSize: 22, fontWeight: '700', color: '#0B1F4B' },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, marginVertical: 12 },
  arrow: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'white', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#d5dbea' },
  arrowText: { fontSize: 20, color: '#0B1F4B', fontWeight: '700', marginTop: -2 },
  month: { fontSize: 17, fontWeight: '700', color: '#0B1F4B', textTransform: 'capitalize', minWidth: 140, textAlign: 'center' },
  summary: { flexDirection: 'row', gap: 8 },
  sumCell: { flex: 1, backgroundColor: 'white', borderRadius: 12, padding: 10 },
  sumK: { fontSize: 12, color: '#7a859f' },
  sumCur: { fontSize: 10, color: '#7a859f' },
  sumV: { fontSize: 16, fontWeight: '800', marginTop: 2 },
  note: { fontSize: 13, color: '#5b6785', marginTop: 8 },
  empty: { fontSize: 14, color: '#7a859f', marginTop: 24, textAlign: 'center' },
  box: { backgroundColor: 'white', borderRadius: 14, padding: 14, marginTop: 14 },
  h2: { fontSize: 16, fontWeight: '700', color: '#0B1F4B', marginBottom: 12 },
  sub: { fontSize: 12, color: '#7a859f', marginTop: 10, marginBottom: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  lineDate: { fontSize: 12, color: '#7a859f', width: 42 },
  lineName: { flex: 1, fontSize: 14, color: '#0B1F4B' },
  lineAmt: { fontSize: 14, fontWeight: '700', color: '#0B1F4B' },
  track: { height: 8, backgroundColor: '#eef0f6', borderRadius: 4, marginTop: 4, overflow: 'hidden' },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
