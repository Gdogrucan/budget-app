import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { money } from './store';
import type { Item, Plan } from './store';
import { PLAN_CATS, DEFAULT_PLAN, catLabel } from './categories';

// Öneri kutuları gerçek kayıtlardan ayrı görünsün diye kendi renkleri var (mor, kesikli çerçeve)
const SUG = '#6c4fd8';
const SUG_BG = '#f3efff';

type Props = {
  items: Item[]; // seçili ayın kalemleri
  plan: Plan;
  setPlan: (p: Plan) => void;
  currency: string;
  lang: 'tr' | 'en';
};

// Sabit gider = her ay tekrarlanan gider. Öneri kalemlerindeki tekrarlar (ör. otomatik birikim) sabit sayılmaz,
// o kalemin harcamasına yazılır.
export function computeSuggestion(items: Item[], plan: Plan) {
  const income = items.filter((x) => x.type === 'income').reduce((s, x) => s + x.amount, 0);
  const fixed = items
    .filter((x) => x.type === 'expense' && x.rid && !PLAN_CATS.includes(x.cat ?? ''))
    .reduce((s, x) => s + x.amount, 0);
  const base = income - fixed;
  const rows = PLAN_CATS.map((key) => {
    const pct = plan[key] ?? 0;
    const amount = base > 0 ? (base * pct) / 100 : 0;
    const spent = items.filter((x) => x.type === 'expense' && x.cat === key).reduce((s, x) => s + x.amount, 0);
    return { key, pct, amount, spent };
  });
  const totalPct = PLAN_CATS.reduce((s, k) => s + (plan[k] ?? 0), 0);
  return { income, fixed, base, rows, freePct: Math.max(0, 100 - totalPct) };
}

export function SuggestPanel({ items, plan, setPlan, currency, lang }: Props) {
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const [editing, setEditing] = useState(false);
  const { income, fixed, base, rows, freePct } = computeSuggestion(items, plan);

  return (
    <View style={s.panel}>
      <View style={s.headRow}>
        <Text style={s.badge}>{L('💡 ÖNERİ', '💡 SUGGESTION')}</Text>
        <TouchableOpacity onPress={() => setEditing(true)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.link}>{L('Oranları ayarla', 'Adjust %')}</Text>
        </TouchableOpacity>
      </View>
      <Text style={s.formula}>
        {L('Gelir', 'Income')} {money(income, currency)} − {L('sabit giderler', 'fixed expenses')} {money(fixed, currency)} ={' '}
        <Text style={{ fontWeight: '700' }}>{money(base, currency)}</Text>
      </Text>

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
          {freePct > 0 ? (
            <Text style={s.free}>
              {L(
                `Dağıtılmamış %${freePct}: ${money((base * freePct) / 100, currency)}`,
                `Unassigned ${freePct}%: ${money((base * freePct) / 100, currency)}`
              )}
            </Text>
          ) : null}
        </>
      )}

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
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [opened, setOpened] = useState(false);

  // Her açılışta kayıtlı oranlarla başla
  if (visible && !opened) {
    setOpened(true);
    setDraft(Object.fromEntries(PLAN_CATS.map((k) => [k, String(plan[k] ?? 0)])));
  } else if (!visible && opened) {
    setOpened(false);
  }

  const nums = Object.fromEntries(PLAN_CATS.map((k) => [k, Number((draft[k] ?? '').replace(',', '.'))]));
  const valid = PLAN_CATS.every((k) => (draft[k] ?? '') !== '' && isFinite(nums[k]) && nums[k] >= 0 && nums[k] <= 100);
  const total = PLAN_CATS.reduce((s, k) => s + (isFinite(nums[k]) ? nums[k] : 0), 0);
  const tooMuch = total > 100;

  function step(k: string, d: number) {
    const v = isFinite(nums[k]) ? nums[k] : 0;
    setDraft({ ...draft, [k]: String(Math.max(0, Math.min(100, v + d))) });
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={s.sheetTitle}>{L('Öneri oranları', 'Suggestion split')}</Text>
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
            <TouchableOpacity
              onPress={() => setDraft(Object.fromEntries(PLAN_CATS.map((k) => [k, String(DEFAULT_PLAN[k])])))}
              style={{ marginTop: 12 }}
            >
              <Text style={s.link}>{L('Varsayılana dön', 'Reset to default')}</Text>
            </TouchableOpacity>
            <View style={[s.row, { marginTop: 18 }]}>
              <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={onClose}>
                <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Vazgeç', 'Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.btn, { backgroundColor: valid && !tooMuch ? '#FFD60A' : '#eee' }]}
                disabled={!valid || tooMuch}
                onPress={() => onSave(nums)}
              >
                <Text style={[s.btnText, { color: valid && !tooMuch ? '#0B1F4B' : '#aaa' }]}>{L('Kaydet', 'Save')}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  panel: {
    marginTop: 14,
    backgroundColor: SUG_BG,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: SUG,
    borderStyle: 'dashed',
    padding: 12,
  },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { color: SUG, fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  link: { color: SUG, fontWeight: '700', fontSize: 14, textDecorationLine: 'underline' },
  formula: { fontSize: 12, color: '#4a3d8f', marginTop: 6 },
  msg: { fontSize: 14, color: '#4a3d8f', marginTop: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  box: {
    flexGrow: 1,
    flexBasis: '45%',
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
