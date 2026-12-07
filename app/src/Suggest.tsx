import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { money } from './store';
import type { Item, Plan } from './store';
import { PLAN_CATS, PLAN_KEYS, EXTRA_KEY, DEFAULT_PLAN, catLabel } from './categories';

// Öneri kutuları gerçek kayıtlardan ayrı görünsün diye kendi renkleri var (mor, kesikli çerçeve)
const SUG = '#6c4fd8';
const SUG_BG = '#f3efff';

export type PlanLine = { cat: string; amount: number };
type Props = {
  items: Item[]; // seçili ayın kalemleri
  plan: Plan;
  setPlan: (p: Plan) => void;
  currency: string;
  lang: 'tr' | 'en';
  confirmed: boolean; // bu ay öneri daha önce onaylandı mı
  onConfirm: (lines: PlanLine[]) => void;
};

// Sabit = her ay tekrarlanan. Öneri kalemlerindeki tekrarlar (ör. otomatik birikim) sabit gider sayılmaz,
// o kalemin harcamasına yazılır.
// Ekstra gelir (tekrarlanmayan gelir): yüzde plan.extra kadarı dağıtılabilir paraya eklenir, kalanı yatırım önerisi olur.
// Hiç tekrarlanan gelir yoksa bütün gelir sabit sayılır (maaşını tek seferlik girenler için).
export function computeSuggestion(items: Item[], plan: Plan) {
  const income = items.filter((x) => x.type === 'income').reduce((s, x) => s + x.amount, 0);
  const fixedIncRaw = items.filter((x) => x.type === 'income' && x.rid).reduce((s, x) => s + x.amount, 0);
  const noFixedInc = fixedIncRaw <= 0;
  const fixedInc = noFixedInc ? income : fixedIncRaw;
  const fixed = items
    .filter((x) => x.type === 'expense' && x.rid && !PLAN_CATS.includes(x.cat ?? ''))
    .reduce((s, x) => s + x.amount, 0);
  const extra = income - fixedInc;
  const extraPct = plan[EXTRA_KEY] ?? DEFAULT_PLAN[EXTRA_KEY];
  const extraSpend = (extra * extraPct) / 100;
  const extraInvest = extra - extraSpend;
  const base = fixedInc - fixed + extraSpend;
  const rows = PLAN_CATS.map((key) => {
    const pct = plan[key] ?? 0;
    const amount = base > 0 ? (base * pct) / 100 : 0;
    // Onaylanmış öneri giderleri gerçek harcama sayılmaz
    const spent = items.filter((x) => x.type === 'expense' && x.cat === key && !x.fromPlan).reduce((s, x) => s + x.amount, 0);
    return { key, pct, amount, spent };
  });
  const totalPct = PLAN_CATS.reduce((s, k) => s + (plan[k] ?? 0), 0);
  return { income, fixedInc, noFixedInc, fixed, extra, extraPct, extraSpend, extraInvest, base, rows, freePct: Math.max(0, 100 - totalPct) };
}

// Onaylanınca (ya da yeniden dağıtılınca) gidere yazılacak kalemler: bütçe = önerilen tutar
export function planLines(items: Item[], plan: Plan): PlanLine[] {
  const { rows, extraInvest, base } = computeSuggestion(items, plan);
  if (base <= 0) return [];
  return [
    ...rows.map((r) => ({ cat: r.key, amount: Math.round(r.amount) })),
    { cat: 'invest', amount: Math.round(extraInvest) },
  ].filter((x) => x.amount > 0);
}

export function SuggestPanel({ items, plan, setPlan, currency, lang, confirmed, onConfirm }: Props) {
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const [editing, setEditing] = useState(false);
  const { income, fixedInc, noFixedInc, fixed, extra, extraPct, extraSpend, extraInvest, base, rows, freePct } =
    computeSuggestion(items, plan);

  return (
    <View style={s.panel}>
      <Text style={s.badge}>{L('💡 HARCAMA ÖNERİSİ', '💡 SPENDING SUGGESTION')}</Text>
      <Text style={s.formula}>
        {noFixedInc ? L('Gelir', 'Income') : L('Sabit gelir', 'Fixed income')} {money(fixedInc, currency)}
        {'\n'}− {L('sabit gider', 'fixed')} {money(fixed, currency)}
        {extra > 0 ? '\n+ ' + L(`ekstra gelirin %${extraPct}'u`, `${extraPct}% of extra income`) + ' ' + money(extraSpend, currency) : ''}
        {'\n'}= <Text style={{ fontWeight: '700' }}>{money(base, currency)}</Text>
      </Text>
      {noFixedInc && income > 0 ? (
        <Text style={s.tip}>
          {L(
            'İpucu: maaşı "Her ay tekrarla" ile girersen ekstra gelir ayrı hesaplanır.',
            'Tip: enter your salary with "Repeat every month" so extra income is handled separately.'
          )}
        </Text>
      ) : null}

      {income <= 0 ? (
        <Text style={s.msg}>{L('Öneri için önce bu aya gelir ekle.', 'Add income for this month to get a suggestion.')}</Text>
      ) : base <= 0 ? (
        <Text style={s.msg}>
          {L('Sabit giderler geliri aşıyor, dağıtılacak para kalmadı.', 'Fixed expenses exceed income, nothing left to split.')}
        </Text>
      ) : (
        <>
          <View style={s.grid}>
            {rows.map((r) => {
              const over = r.spent > r.amount;
              const ratio = r.amount > 0 ? Math.min(1, r.spent / r.amount) : r.spent > 0 ? 1 : 0;
              return (
                <View key={r.key} style={s.box}>
                  <Text style={s.boxTitle} numberOfLines={1}>
                    {catLabel(r.key, lang)}
                  </Text>
                  <Text style={s.boxAmt}>{money(r.amount, currency)}</Text>
                  <Text style={s.boxPct}>%{r.pct}</Text>
                  <View style={s.bar}>
                    <View style={[s.barFill, { width: `${ratio * 100}%`, backgroundColor: over ? '#c0392b' : SUG }]} />
                  </View>
                  <Text style={[s.boxSpent, over && { color: '#c0392b' }]}>
                    {over
                      ? L(`${money(r.spent - r.amount, currency)} aşıldı`, `${money(r.spent - r.amount, currency)} over`)
                      : L(`Harcanan ${money(r.spent, currency)}`, `Spent ${money(r.spent, currency)}`)}
                  </Text>
                </View>
              );
            })}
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
          {freePct > 0 ? (
            <Text style={s.free}>
              {L(
                `Dağıtılmamış %${freePct}: ${money((base * freePct) / 100, currency)}`,
                `Unassigned ${freePct}%: ${money((base * freePct) / 100, currency)}`
              )}
            </Text>
          ) : null}
          <TouchableOpacity
            style={s.confirmBtn}
            onPress={() =>
              onConfirm(planLines(items, plan))
            }
          >
            <Text style={s.confirmText}>{confirmed ? L('✓ Onaylandı · Güncelle', '✓ Confirmed · Update') : L('Onayla', 'Confirm')}</Text>
          </TouchableOpacity>
        </>
      )}
      <TouchableOpacity onPress={() => setEditing(true)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ marginTop: 8 }}>
        <Text style={s.link}>{L('Oranları ayarla', 'Adjust %')}</Text>
      </TouchableOpacity>

      <PlanEditor visible={editing} plan={plan} lang={lang} onClose={() => setEditing(false)} onSave={(p) => {
        setPlan(p);
        setEditing(false);
      }} />
    </View>
  );
}

function PlanEditor({
  visible,
  plan,
  lang,
  onClose,
  onSave,
}: {
  visible: boolean;
  plan: Plan;
  lang: 'tr' | 'en';
  onClose: () => void;
  onSave: (p: Plan) => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            {visible ? <PlanForm plan={plan} lang={lang} onSave={onSave} onCancel={onClose} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Oran düzenleme formu: ana ekrandaki pencerede ve Ayarlar sekmesinde aynısı kullanılır.
// Kayıtlı oranlar değişince yeniden başlatmak için çağıran taraf key verir.
export function PlanForm({
  plan,
  lang,
  onSave,
  onCancel,
}: {
  plan: Plan;
  lang: 'tr' | 'en';
  onSave: (p: Plan) => void;
  onCancel?: () => void;
}) {
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(PLAN_KEYS.map((k) => [k, String(plan[k] ?? DEFAULT_PLAN[k])]))
  );

  const nums = Object.fromEntries(PLAN_KEYS.map((k) => [k, Number((draft[k] ?? '').replace(',', '.'))]));
  const valid = PLAN_KEYS.every((k) => (draft[k] ?? '') !== '' && isFinite(nums[k]) && nums[k] >= 0 && nums[k] <= 100);
  const total = PLAN_CATS.reduce((s, k) => s + (isFinite(nums[k]) ? nums[k] : 0), 0);
  const tooMuch = total > 100;
  const changed = PLAN_KEYS.some((k) => nums[k] !== (plan[k] ?? DEFAULT_PLAN[k]));
  const canSave = valid && !tooMuch && (changed || !!onCancel);

  function step(k: string, d: number) {
    const v = isFinite(nums[k]) ? nums[k] : 0;
    setDraft({ ...draft, [k]: String(Math.max(0, Math.min(100, v + d))) });
  }

  return (
    <View>
      <Text style={s.sheetTitle}>{L('Harcama önerisi', 'Spending suggestion')}</Text>
      <Text style={s.hint}>
        {L(
          'Sabit giderlerden sonra kalan paranın kaçta kaçı hangi kaleme gitsin?',
          'How should the money left after fixed expenses be split?'
        )}
      </Text>
      {PLAN_CATS.map((k) => (
        <View key={k} style={s.editRow}>
          <Text style={s.editLabel}>{catLabel(k, lang)}</Text>
          <TouchableOpacity style={s.stepBtn} onPress={() => step(k, -5)}>
            <Text style={s.stepText}>−</Text>
          </TouchableOpacity>
          <View style={s.pctWrap}>
            <Text style={s.pctSign}>%</Text>
            <TextInput
              style={s.pctInput}
              value={draft[k] ?? ''}
              onChangeText={(v) => setDraft({ ...draft, [k]: v })}
              keyboardType="decimal-pad"
              maxLength={5}
            />
          </View>
          <TouchableOpacity style={s.stepBtn} onPress={() => step(k, 5)}>
            <Text style={s.stepText}>+</Text>
          </TouchableOpacity>
        </View>
      ))}
      <Text style={[s.total, tooMuch && { color: '#c0392b' }]}>
        {L(`Toplam: %${total}`, `Total: ${total}%`)}
        {tooMuch ? L(' — 100\'ü geçemez', ' — cannot exceed 100') : total < 100 ? L(` (%${100 - total} dağıtılmamış)`, ` (${100 - total}% unassigned)`) : ' ✓'}
      </Text>
      <Text style={[s.sheetTitle, { fontSize: 16, marginTop: 22 }]}>{L('Ekstra gelir', 'Extra income')}</Text>
      <Text style={s.hint}>
        {L(
          `Her ay tekrarlanmayan gelirin (prim, ek iş) ne kadarı harcamaya eklensin? Kalan %${isFinite(nums[EXTRA_KEY]) ? Math.max(0, 100 - nums[EXTRA_KEY]) : '-'} yatırım önerisi olur.`,
          `How much of non-recurring income (bonus, side job) goes to spending? The other ${isFinite(nums[EXTRA_KEY]) ? Math.max(0, 100 - nums[EXTRA_KEY]) : '-'}% is suggested for investing.`
        )}
      </Text>
      <View style={s.editRow}>
          <Text style={s.editLabel}>{L('Ekstra gelirden harcamaya', 'Extra income to spending')}</Text>
          <TouchableOpacity style={s.stepBtn} onPress={() => step(EXTRA_KEY, -5)}>
            <Text style={s.stepText}>−</Text>
          </TouchableOpacity>
          <View style={s.pctWrap}>
            <Text style={s.pctSign}>%</Text>
            <TextInput
              style={s.pctInput}
              value={draft[EXTRA_KEY] ?? ''}
              onChangeText={(v) => setDraft({ ...draft, [EXTRA_KEY]: v })}
              keyboardType="decimal-pad"
              maxLength={5}
            />
          </View>
          <TouchableOpacity style={s.stepBtn} onPress={() => step(EXTRA_KEY, 5)}>
            <Text style={s.stepText}>+</Text>
          </TouchableOpacity>
        </View>
      <TouchableOpacity
        onPress={() => setDraft(Object.fromEntries(PLAN_KEYS.map((k) => [k, String(DEFAULT_PLAN[k])])))}
        style={{ marginTop: 12 }}
      >
        <Text style={s.link}>{L('Varsayılana dön', 'Reset to default')}</Text>
      </TouchableOpacity>
      <View style={[s.row, { marginTop: 18 }]}>
        {onCancel ? (
          <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={onCancel}>
            <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Vazgeç', 'Cancel')}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[s.btn, { backgroundColor: canSave ? '#FFD60A' : '#eee' }]}
          disabled={!canSave}
          onPress={() => onSave(nums)}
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
  sheet: { backgroundColor: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36, maxHeight: '88%' },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#0B1F4B', marginBottom: 6 },
  hint: { fontSize: 13, color: '#7a859f', marginBottom: 8 },
  editRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 8 },
  editLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: '#0B1F4B' },
  stepBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#e8ecf6', alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 20, fontWeight: '700', color: '#0B1F4B' },
  pctWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, paddingHorizontal: 8, width: 76 },
  pctSign: { color: '#7a859f', fontSize: 15 },
  pctInput: { flex: 1, paddingVertical: 8, fontSize: 16, textAlign: 'right', minWidth: 0 },
  total: { fontSize: 15, fontWeight: '700', color: '#0B1F4B', marginTop: 16 },
  row: { flexDirection: 'row', gap: 8 },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontWeight: '700', fontSize: 16 },
});
