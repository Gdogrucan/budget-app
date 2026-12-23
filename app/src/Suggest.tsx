import { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pct as fmtPct } from './pct';
import { webNarrow } from './web';
import { money, numLocale } from './store';
import type { Item, Plan, PlanMode } from './store';

export type PlanCfg = { plan: Plan; planMode: PlanMode; planAmt: Plan };
// Tutar modunda kalem tutarları sabit; yüzde modunda undefined döner
export const amtOf = (c: PlanCfg) => (c.planMode === 'amt' ? c.planAmt : undefined);
import { PLAN_CATS, PLAN_KEYS, EXTRA_KEY, DEFAULT_PLAN, catLabel, FIXED_CATS, LOAN_CATS, EXTRA_INCOME_CATS, OPENING_CAT, groupOf } from './categories';

// Öneri kutuları gerçek kayıtlardan ayrı görünsün diye kendi renkleri var (mor, kesikli çerçeve)
const SUG = '#6c4fd8';
const SUG_BG = '#f3efff';

export type PlanLine = { cat: string; amount: number };
type Props = {
  items: Item[]; // seçili ayın kalemleri
  cfg: PlanCfg;
  setCfg: (c: PlanCfg) => void;
  currency: string;
  lang: 'tr' | 'en';
  confirmed: boolean; // bu ay öneri daha önce onaylandı mı
  onConfirm: (lines: PlanLine[]) => void;
  limit?: number; // Kalan bütçe ve kart ödemeleriyle sınır
};

// Sabit = her ay tekrarlanan. Öneri kalemlerindeki tekrarlar (ör. otomatik birikim) sabit gider sayılmaz,
// o kalemin harcamasına yazılır.
// Ekstra gelir (tekrarlanmayan gelir): yüzde plan.extra kadarı dağıtılabilir paraya eklenir, kalanı yatırım önerisi olur.
// Hiç tekrarlanan gelir yoksa bütün gelir sabit sayılır (maaşını tek seferlik girenler için).
// limit: kart ödemeleri ve Kalan bütçe hesaba katılınca dağıtılabilecek en fazla tutar (budget.ts spendBase)
export function computeSuggestion(items: Item[], plan: Plan, amt?: Plan, limit?: number) {
  // Devreden para önceden kazanılmış paradır, bu ayın dağıtımına girmez
  const income = items.filter((x) => x.type === 'income' && x.cat !== OPENING_CAT).reduce((s, x) => s + x.amount, 0);
  // Yatırım getirisi tekrarlansa da sabit gelir sayılmaz
  const fixedIncRaw = items.filter((x) => x.type === 'income' && x.rid && !EXTRA_INCOME_CATS.includes(x.cat ?? '')).reduce((s, x) => s + x.amount, 0);
  const noFixedInc = fixedIncRaw <= 0;
  const fixedInc = noFixedInc ? income : fixedIncRaw;
  const fixed = items
    // Sabit gider: sabit kalemdeki her gider (fatura, okul, kira, kredi...), tek seferlik girilse de
    .filter((x) => x.type === 'expense' && !x.fromPlan && (FIXED_CATS.includes(x.cat ?? '') || groupOf(x.cat) === 'fixed'))
    .reduce((s, x) => s + x.amount, 0);
  const extra = income - fixedInc;
  const extraPct = plan[EXTRA_KEY] ?? DEFAULT_PLAN[EXTRA_KEY];
  const extraSpend = (extra * extraPct) / 100;
  const extraInvest = extra - extraSpend;
  const base0 = fixedInc - fixed + extraSpend;
  const base = limit !== undefined ? Math.min(base0, limit) : base0;
  const rows = PLAN_CATS.map((key) => {
    // Tutar modunda kalem tutarı sabittir, yüzde sadece bilgi için hesaplanır
    const amount = amt ? (base > 0 ? Math.min(amt[key] ?? 0, base) : 0) : base > 0 ? (base * (plan[key] ?? 0)) / 100 : 0;
    const pct = amt ? (base > 0 ? Math.round((amount / base) * 100) : 0) : plan[key] ?? 0;
    // Onaylanmış öneri giderleri gerçek harcama sayılmaz
    const spent = items.filter((x) => x.type === 'expense' && groupOf(x.cat) === key && !x.fromPlan).reduce((s, x) => s + x.amount, 0);
    return { key, pct, amount, spent };
  });
  const totalPct = PLAN_CATS.reduce((s, k) => s + (plan[k] ?? 0), 0);
  const free = base - rows.reduce((s, r) => s + r.amount, 0);
  return { income, fixedInc, noFixedInc, fixed, extra, extraPct, extraSpend, extraInvest: base > 0 ? extraInvest : 0, base, base0, rows, free, freePct: Math.max(0, 100 - totalPct) };
}

// Onaylanınca (ya da yeniden dağıtılınca) gidere yazılacak kalemler: bütçe = önerilen tutar
export function planLines(items: Item[], plan: Plan, amt?: Plan, limit?: number): PlanLine[] {
  const { rows, extraInvest, base } = computeSuggestion(items, plan, amt, limit);
  if (base <= 0) return [];
  // Ekstra gelirden gelen yatırım önerisi Yatırım bütçesine eklenir
  return rows
    .map((r) => ({ cat: r.key, amount: Math.round(r.amount + (r.key === 'save' ? extraInvest : 0)) }))
    .filter((x) => x.amount > 0);
}

export function SuggestPanel({ items, cfg, setCfg, currency, lang, confirmed, onConfirm, limit }: Props) {
  const plan = cfg.plan;
  const amt = amtOf(cfg);
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const [editing, setEditing] = useState(false);
  // Sade panel: dağıtılacak tutar, kalem başına öneri, yatırım önerisi ve Onayla
  const { income, noFixedInc, extraPct, extraInvest, base, base0, rows } = computeSuggestion(items, plan, amt, limit);

  return (
    <View style={s.panel}>
      <Text style={s.badge}>{L('💡 HARCAMA ÖNERİSİ', '💡 SPENDING SUGGESTION')}</Text>
      {base > 0 ? (
        <Text style={s.formula}>
          {L('Dağıtılacak', 'To split')} <Text style={{ fontWeight: '700' }}>{money(base, currency)}</Text>
        </Text>
      ) : null}
      {base > 0 ? (
        <Text style={s.tip}>
          {limit !== undefined
            ? L('Sabit gelir − sabit giderler − kart ödemeleri; Kalan bütçeyi aşmaz.', 'Fixed income − fixed costs − card payments; never above budget left.')
            : L('Sabit gelir − sabit giderler.', 'Fixed income − fixed costs.')}
        </Text>
      ) : null}
      {noFixedInc && income > 0 ? (
        <Text style={s.tip}>
          {L(
            'İpucu: maaşı "Her ay tekrarla" ile girersen ekstra gelir ayrı hesaplanır.',
            'Tip: enter your salary with "Repeat every month" so extra income is handled separately.'
          )}
        </Text>
      ) : null}

      {income <= 0 ? (
        <Text style={s.msg}>{L('Bu ay dağıtılacak para yok: önce bu aya gelir ekle.', 'Nothing to split this month: add income first.')}</Text>
      ) : base <= 0 ? (
        <Text style={s.msg}>
          {base0 > 0
            ? L('Bu ay harcama önerisi yok: kart ödemeleri ve giderlerden sonra bütçe ekside. Bütçe sayfasında açığı ve asgari ödeme seçeneğini gör.', 'No spending suggestion: after card payments and expenses the budget is negative. See the Budget tab.')
            : L('Bu ay dağıtılacak para yok: sabit giderler geliri aşıyor.', 'Nothing to split this month: fixed expenses exceed income.')}
        </Text>
      ) : (
        <>
          <View style={s.grid}>
            {rows.map((r) => (
              <View key={r.key} style={s.box}>
                <Text style={s.boxTitle} numberOfLines={1}>
                  {catLabel(r.key, lang)} <Text style={s.boxPct}>{fmtPct(r.pct)}</Text>
                </Text>
                <Text style={s.boxAmt}>{money(r.amount, currency)}</Text>
              </View>
            ))}
          </View>
          {extraInvest > 0 ? (
            <View style={[s.box, s.investBox]}>
              <Text style={s.boxTitle}>{L('Yatırım önerisi', 'Invest suggestion')}</Text>
              <Text style={[s.boxAmt, { color: '#1e8449' }]}>{money(extraInvest, currency)}</Text>
              <Text style={s.boxPct}>
                {L(`Ekstra gelirin %${100 - extraPct}'u`, `${100 - extraPct}% of extra income`)}
              </Text>
            </View>
          ) : null}
          <TouchableOpacity
            style={s.confirmBtn}
            onPress={() =>
              onConfirm(planLines(items, plan, amt, limit))
            }
          >
            <Text style={s.confirmText}>{confirmed ? L('✓ Onaylandı · Güncelle', '✓ Confirmed · Update') : L('Onayla', 'Confirm')}</Text>
          </TouchableOpacity>
        </>
      )}
      <TouchableOpacity onPress={() => setEditing(true)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ marginTop: 8 }}>
        <Text style={s.link}>{L('Dağılımı ayarla', 'Adjust split')}</Text>
      </TouchableOpacity>

      <PlanEditor visible={editing} cfg={cfg} base={base} currency={currency} lang={lang} onClose={() => setEditing(false)} onSave={(c) => {
        setCfg(c);
        setEditing(false);
      }} />
    </View>
  );
}

function PlanEditor({
  visible,
  cfg,
  base,
  currency,
  lang,
  onClose,
  onSave,
}: {
  visible: boolean;
  cfg: PlanCfg;
  base: number;
  currency: string;
  lang: 'tr' | 'en';
  onClose: () => void;
  onSave: (c: PlanCfg) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[s.sheet, { paddingBottom: Math.max(36, insets.bottom + 12) }]}>
          <ScrollView keyboardShouldPersistTaps="handled">
            {visible ? <PlanForm cfg={cfg} base={base} currency={currency} lang={lang} onSave={onSave} onCancel={onClose} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const num = (v: string) => Number((v ?? '').replace(/\./g, '').replace(',', '.'));
const pctNum = (v: string) => Number((v ?? '').replace(',', '.'));
const short = (n: number) => new Intl.NumberFormat(numLocale(), { maximumFractionDigits: 0 }).format(Math.round(n));

// Dağılım formu: ana ekrandaki pencerede ve Ayarlar'da aynısı. Yüzde ya da tutar; her kalem tek satır,
// yanında diğer birimdeki karşılığı (bu ayın dağıtılacak parasına göre). Çağıran taraf değişince key verir.
export function PlanForm({
  cfg,
  base,
  currency,
  lang,
  onSave,
  onCancel,
  onDirty,
}: {
  cfg: PlanCfg;
  base: number; // bu ay sabitlerden sonra dağıtılacak para (karşılıkları göstermek için)
  currency: string;
  lang: 'tr' | 'en';
  onSave: (c: PlanCfg) => void;
  onCancel?: () => void;
  onDirty?: (c: PlanCfg | null) => void; // kaydedilmemiş değişiklik varsa o hali, yoksa null
}) {
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const [mode, setMode] = useState(cfg.planMode);
  const [pct, setPct] = useState<Record<string, string>>(() => Object.fromEntries(PLAN_KEYS.map((k) => [k, String(cfg.plan[k] ?? DEFAULT_PLAN[k])])));
  const [amt, setAmt] = useState<Record<string, string>>(() =>
    Object.fromEntries(PLAN_CATS.map((k) => [k, cfg.planAmt[k] !== undefined ? String(Math.round(cfg.planAmt[k])) : base > 0 ? String(Math.round((base * (cfg.plan[k] ?? 0)) / 100)) : '']))
  );

  const [touched, setTouched] = useState<string[]>([]); // elle değiştirilen kutular (orantılı dağıtta korunur)
  const p = Object.fromEntries(PLAN_KEYS.map((k) => [k, pctNum(pct[k])]));
  const a = Object.fromEntries(PLAN_CATS.map((k) => [k, amt[k].trim() === '' ? 0 : num(amt[k])]));
  const pctOk = PLAN_KEYS.every((k) => pct[k] !== '' && isFinite(p[k]) && p[k] >= 0 && p[k] <= 100);
  const amtOk = PLAN_CATS.every((k) => isFinite(a[k]) && a[k] >= 0);
  const totalPct = PLAN_CATS.reduce((s, k) => s + (isFinite(p[k]) ? p[k] : 0), 0);
  const totalAmt = PLAN_CATS.reduce((s, k) => s + (isFinite(a[k]) ? a[k] : 0), 0);
  const tooMuch = mode === 'pct' && totalPct > 100;
  const canSave = pctOk && (mode === 'pct' ? !tooMuch : amtOk);
  const changed =
    mode !== cfg.planMode ||
    PLAN_KEYS.some((k) => p[k] !== (cfg.plan[k] ?? DEFAULT_PLAN[k])) ||
    (mode === 'amt' && PLAN_CATS.some((k) => a[k] !== Math.round(cfg.planAmt[k] ?? -1)));
  const pending = canSave && changed ? JSON.stringify({ plan: p, planMode: mode, planAmt: mode === 'amt' ? a : cfg.planAmt }) : '';
  useEffect(() => {
    onDirty?.(pending ? JSON.parse(pending) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  // Orantılı dağıt: elle değiştirilmeyen kutular kalan farkı mevcut oranlarına göre paylaşır
  const target = mode === 'pct' ? 100 : base;
  const curTotal = mode === 'pct' ? totalPct : totalAmt;
  const canSpread = target > 0 && Math.abs(curTotal - target) >= 1 && (mode === 'pct' ? pctOk : amtOk);
  function spread() {
    const vals: Record<string, number> = Object.fromEntries(PLAN_CATS.map((k) => [k, mode === 'pct' ? p[k] : a[k]]));
    let free = PLAN_CATS.filter((k) => !touched.includes(k));
    if (!free.length) free = [...PLAN_CATS];
    const fixedSum = PLAN_CATS.filter((k) => !free.includes(k)).reduce((n, k) => n + vals[k], 0);
    const rest = Math.max(0, target - fixedSum);
    const freeSum = free.reduce((n, k) => n + vals[k], 0);
    const out = { ...vals };
    free.forEach((k) => (out[k] = Math.round(freeSum > 0 ? (rest * vals[k]) / freeSum : rest / free.length)));
    // Yuvarlama farkı en büyük kutuya
    const diff = Math.round(target - PLAN_CATS.reduce((n, k) => n + out[k], 0));
    if (diff && fixedSum <= target) {
      const big = free.reduce((m, k) => (out[k] > out[m] ? k : m), free[0]);
      out[big] += diff;
    }
    if (mode === 'pct') setPct({ ...pct, ...Object.fromEntries(PLAN_CATS.map((k) => [k, String(out[k])])) });
    else setAmt(Object.fromEntries(PLAN_CATS.map((k) => [k, String(out[k])])));
  }

  // Mod değişince diğer birimdeki karşılıklarla doldur ki baştan yazmak gerekmesin
  function switchMode(m: PlanMode) {
    if (m === mode) return;
    if (base > 0) {
      if (m === 'amt') setAmt(Object.fromEntries(PLAN_CATS.map((k) => [k, isFinite(p[k]) ? String(Math.round((base * p[k]) / 100)) : amt[k]])));
      else setPct({ ...pct, ...Object.fromEntries(PLAN_CATS.map((k) => [k, isFinite(a[k]) ? String(Math.round((a[k] / base) * 100)) : pct[k]])) });
    }
    setMode(m);
  }

  return (
    <View>
      <Text style={s.sheetTitle}>{L('Harcama dağılımı', 'Spending split')}</Text>
      <Text style={s.hint}>{L('Sabit giderlerden sonra kalan para kalemlere nasıl dağılsın?', 'How should money left after fixed costs be split?')}</Text>
      <View style={[s.row, { marginBottom: 4 }]}>
        {(['pct', 'amt'] as const).map((m) => (
          <TouchableOpacity key={m} style={[s.seg, mode === m && s.segOn]} onPress={() => switchMode(m)}>
            <Text style={[s.segText, mode === m && { color: 'white' }]}>{m === 'pct' ? L('Yüzde', 'Percent') : L('Tutar', 'Amount')}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {PLAN_CATS.map((k) => (
        <View key={k} style={s.editRow}>
          <Text style={s.editLabel}>{catLabel(k, lang)}</Text>
          <View style={s.inWrap}>
            <Text style={s.pctSign}>{mode === 'pct' ? '%' : currency === 'TRY' ? '₺' : currency}</Text>
            <TextInput
              style={s.pctInput}
              value={mode === 'pct' ? pct[k] : amt[k]}
              onChangeText={(v) => {
                if (!touched.includes(k)) setTouched([...touched, k]);
                if (mode === 'pct') setPct({ ...pct, [k]: v });
                else setAmt({ ...amt, [k]: v });
              }}
              selectTextOnFocus
              keyboardType="decimal-pad"
              maxLength={mode === 'pct' ? 5 : 12}
             
            />
          </View>
          <Text style={s.other} numberOfLines={1}>
            {base > 0 ? (mode === 'pct' ? (isFinite(p[k]) ? short((base * p[k]) / 100) : '') : isFinite(a[k]) ? fmtPct(Math.round((a[k] / base) * 100)) : '') : ''}
          </Text>
        </View>
      ))}
      <Text style={[s.total, (tooMuch || (mode === 'amt' && base > 0 && totalAmt > base)) && { color: '#c0392b' }]}>
        {mode === 'pct'
          ? L(`Toplam %${totalPct}`, `Total ${totalPct}%`) + (tooMuch ? L(' · 100\'ü geçemez', ' · max 100') : totalPct < 100 ? L(` · %${100 - totalPct} dağıtılmamış`, ` · ${100 - totalPct}% unassigned`) : ' ✓')
          : L(`Toplam ${short(totalAmt)}`, `Total ${short(totalAmt)}`) +
            (base > 0 ? (totalAmt > base ? L(` · bu ay ${short(totalAmt - base)} fazla`, ` · ${short(totalAmt - base)} over this month`) : totalAmt < base ? L(` · ${short(base - totalAmt)} dağıtılmamış`, ` · ${short(base - totalAmt)} unassigned`) : ' ✓') : '')}
      </Text>
      {canSpread ? (
        <TouchableOpacity onPress={spread} style={s.spreadBtn}>
          <Text style={s.spreadText}>{L('Orantılı dağıt', 'Spread proportionally')}</Text>
        </TouchableOpacity>
      ) : null}
      {base > 0 ? (
        <Text style={s.hint}>{L(`Bu ay dağıtılacak: ${money(base, currency)}`, `To split this month: ${money(base, currency)}`)}</Text>
      ) : (
        <Text style={s.warn}>{L('Bu ay dağıtılacak para yok: gelir girilmemiş ya da sabit giderler geliri aşıyor. Kaydettiğin oranlar gelir girilince uygulanır.', 'Nothing to split this month: no income yet, or fixed costs exceed income.')}</Text>
      )}

      <View style={[s.editRow, { marginTop: 14 }]}>
        <Text style={s.editLabel}>{L('Ekstra gelir', 'Extra income')}</Text>
        <View style={s.inWrap}>
          <Text style={s.pctSign}>%</Text>
          <TextInput style={s.pctInput} value={pct[EXTRA_KEY]} onChangeText={(v) => setPct({ ...pct, [EXTRA_KEY]: v })} keyboardType="decimal-pad" selectTextOnFocus maxLength={5} />
        </View>
        <Text style={s.other} numberOfLines={1}>
          {isFinite(p[EXTRA_KEY]) ? L(`%${Math.max(0, 100 - p[EXTRA_KEY])} yatırım`, `${Math.max(0, 100 - p[EXTRA_KEY])}% invest`) : ''}
        </Text>
      </View>
      <Text style={s.hint}>{L('Prim, ek iş gibi tekrarlanmayan gelirin harcamaya giden kısmı; kalanı yatırım önerisi olur.', 'Share of non-recurring income (bonuses) used for spending; the rest is suggested for investing.')}</Text>

      <TouchableOpacity
        onPress={() => {
          setPct(Object.fromEntries(PLAN_KEYS.map((k) => [k, String(DEFAULT_PLAN[k])])));
          setMode('pct');
        }}
        style={{ marginTop: 6 }}
      >
        <Text style={s.link}>{L('Varsayılana dön', 'Reset to default')}</Text>
      </TouchableOpacity>
      <View style={[s.row, { marginTop: 14 }]}>
        {onCancel ? (
          <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={onCancel}>
            <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Vazgeç', 'Cancel')}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[s.btn, { backgroundColor: canSave ? '#FFD60A' : '#eee' }]}
          disabled={!canSave}
          onPress={() => onSave({ plan: p, planMode: mode, planAmt: mode === 'amt' ? a : cfg.planAmt })}
        >
          <Text style={[s.btnText, { color: canSave ? '#0B1F4B' : '#aaa' }]}>{L('Kaydet', 'Save')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  panel: {
    marginBottom: 8,
    backgroundColor: SUG_BG,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: SUG,
    borderStyle: 'dashed',
    padding: 8,
  },
  badge: { color: SUG, fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  link: { color: SUG, fontWeight: '700', fontSize: 13, textDecorationLine: 'underline' },
  formula: { fontSize: 12, color: '#4a3d8f', marginTop: 6 },
  msg: { fontSize: 14, color: '#4a3d8f', marginTop: 10 },
  grid: { gap: 8, marginTop: 8 },
  box: {
    backgroundColor: 'white',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: SUG,
    borderStyle: 'dashed',
    padding: 10,
  },
  boxTitle: { fontSize: 14, fontWeight: '700', color: '#0B1F4B' },
  boxAmt: { fontSize: 17, fontWeight: '700', color: SUG, marginTop: 4 },
  boxPct: { fontSize: 12, color: '#7a6fb0', fontWeight: '600' },
  bar: { height: 6, backgroundColor: '#e6e0fb', borderRadius: 3, marginTop: 6, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  boxSpent: { fontSize: 11, color: '#5b6785', marginTop: 4, fontWeight: '600' },
  confirmBtn: { marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: SUG, alignItems: 'center' },
  confirmText: { color: 'white', fontWeight: '700', fontSize: 14 },
  tip: { fontSize: 11, color: '#7a6fb0', marginTop: 6, fontStyle: 'italic' },
  investBox: { marginTop: 8, borderColor: '#1e8449', backgroundColor: '#eefaf2' },
  free: { fontSize: 12, color: '#4a3d8f', marginTop: 8 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36, maxHeight: '88%', ...webNarrow },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#0B1F4B', marginBottom: 6 },
  hint: { fontSize: 13, color: '#7a859f', marginBottom: 8 },
  editRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 8 },
  inWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, paddingHorizontal: 8, width: 110 },
  other: { width: 76, fontSize: 12, color: '#7a859f', textAlign: 'right' },
  seg: { paddingVertical: 7, paddingHorizontal: 16, borderRadius: 16, backgroundColor: '#e8ecf6' },
  segOn: { backgroundColor: '#0B1F4B' },
  segText: { color: '#0B1F4B', fontWeight: '700', fontSize: 13 },
  editLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: '#0B1F4B' },
  stepBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#e8ecf6', alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 20, fontWeight: '700', color: '#0B1F4B' },
  pctWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, paddingHorizontal: 8, width: 76 },
  pctSign: { color: '#7a859f', fontSize: 15 },
  pctInput: { flex: 1, paddingVertical: 8, fontSize: 16, textAlign: 'right', minWidth: 0 },
  spreadBtn: { alignSelf: 'flex-start', marginTop: 6, marginBottom: 4, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1.5, borderColor: SUG },
  spreadText: { color: SUG, fontWeight: '700', fontSize: 13 },
  warn: { fontSize: 13, color: '#a04000', backgroundColor: '#fff4e5', borderRadius: 8, padding: 8, marginTop: 4, marginBottom: 8 },
  total: { fontSize: 14, fontWeight: '700', color: '#0B1F4B', marginTop: 12, marginBottom: 2 },
  row: { flexDirection: 'row', gap: 8 },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontWeight: '700', fontSize: 16 },
});
