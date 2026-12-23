import { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, StyleSheet, Platform, KeyboardAvoidingView, ScrollView } from 'react-native';
import { useStore, money, monthAdd, monthItems, carryFor, parseNum, today } from './store';
import { catLabel, groupOf, GROUPS, OPENING_CAT } from './categories';
import { setFlags, useFlags } from './flags';
import { MONTHS } from './DateField';
import { pct } from './pct';
import { cardLabel } from './names';
import { backupDue, exportBackup } from './backup';

const LANGS = [
  { code: 'tr', name: 'Türkçe' },
  { code: 'en', name: 'English' },
];
const CURRENCIES = ['TRY', 'PHP', 'USD', 'EUR', 'GBP'];

// ---------- İlk kullanım rehberi: dil, banka hesabı, maaş, kredi kartı; her adımda Atla ----------
// Yalnızca hiç verisi olmayan yeni kullanıcıda açılır; eski kullanıcının verisine dokunmaz.
// Hesap maaştan önce sorulur ki maaşın yattığı hesap seçilebilsin. Hesap ve kart ayrı adımlar, banka alanları da ayrı.
const STEPS = 4;
export function Onboarding() {
  const { data, loaded, setLang, setCurrency, addRec, addCard, addTx, setRecon } = useStore();
  const flags = useFlags();
  const lang = data.lang.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const [step, setStep] = useState(0);
  const [salary, setSalary] = useState('');
  const [payDay, setPayDay] = useState('');
  const [salaryTo, setSalaryTo] = useState<string | null>(null); // null: henüz seçilmedi (ilk hesap varsayılan)
  const [accBank, setAccBank] = useState('');
  const [balance, setBalance] = useState('');
  const [cardBank, setCardBank] = useState('');
  const [limit, setLimit] = useState('');
  const [cutDay, setCutDay] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [used, setUsed] = useState('');
  const [stmt, setStmt] = useState('');
  const [err, setErr] = useState('');

  const fresh = data.txs.length === 0 && data.recs.length === 0 && data.cards.length === 0 && data.assets.length === 0;
  // Rehber başladıktan sonra adımlarda eklenen maaş/kart yüzünden kapanmasın
  const [started, setStarted] = useState(false);
  const visible = loaded && !!flags && !flags.onboarded && (fresh || started);
  useEffect(() => {
    if (visible && !started) setStarted(true);
  }, [visible, started]);
  // Verisi olan (eski) kullanıcıda rehber hiç açılmaz, bir daha da sorulmaz
  useEffect(() => {
    if (loaded && flags && !flags.onboarded && !fresh && !started) setFlags({ onboarded: true });
  }, [loaded, flags, fresh, started]);

  const accounts = data.cards.filter((c) => c.kind === 'debit');
  const salaryAcc = salaryTo ?? accounts[0]?.id ?? '';

  const finish = () => setFlags({ onboarded: true });
  const next = () => {
    setErr('');
    if (step >= STEPS - 1) finish();
    else setStep(step + 1);
  };
  const day = (s: string) => {
    const n = Number(s);
    return Number.isInteger(n) && n >= 1 && n <= 31 ? n : NaN;
  };

  function saveAccount() {
    if (!accBank.trim()) return setErr(L('Banka adını yaz ya da Atla de', 'Enter the bank or tap Skip'));
    const b = balance.trim() ? parseNum(balance, lang) : 0;
    if (!isFinite(b)) return setErr(L('Bakiyeyi sayı olarak yaz', 'Enter the balance as a number'));
    const now = Date.now();
    addCard({ kind: 'debit', bank: accBank.trim(), name: '', balance: b, balanceAt: now });
    // Bakiye burada girildi: ana sayfa "bakiyeleri gir" demesin. Ana sayfadaki ilk güncellemeyle aynı iş: ay başındaki para = bugünkü bakiye
    if (balance.trim()) {
      addTx({ type: 'income', title: catLabel(OPENING_CAT, lang), cat: OPENING_CAT, tag: '', amount: Math.round(b * 100) / 100, date: `${today().slice(0, 7)}-01`, recon: true });
      setRecon({ ts: now, total: Math.round(b * 100) / 100 });
    }
    next();
  }
  function saveSalary() {
    const n = parseNum(salary, lang);
    const d = day(payDay);
    if (!(n > 0)) return setErr(L('Maaşını yaz ya da Atla de', 'Enter your salary or tap Skip'));
    if (!isFinite(d)) return setErr(L('Maaş günü 1-31 arası olmalı', 'Pay day must be 1-31'));
    addRec({ type: 'income', cat: 'salary', tag: '', amount: n, day: d, from: today().slice(0, 7), ...(salaryAcc ? { pay: salaryAcc } : {}) });
    next();
  }
  function saveCard() {
    if (!cardBank.trim()) return setErr(L('Banka adını yaz ya da Atla de', 'Enter the bank or tap Skip'));
    const lim = parseNum(limit, lang);
    const c = day(cutDay);
    const du = day(dueDay);
    if (!(lim > 0)) return setErr(L('Kart limitini yaz', 'Enter the card limit'));
    if (!isFinite(c)) return setErr(L('Hesap kesim günü 1-31 arası olmalı', 'Statement day must be 1-31'));
    if (!isFinite(du)) return setErr(L('Son ödeme günü 1-31 arası olmalı', 'Due day must be 1-31'));
    const u = used.trim() ? parseNum(used, lang) : 0;
    const st = stmt.trim() ? parseNum(stmt, lang) : 0;
    if (!(u >= 0)) return setErr(L('Güncel borcu sayı olarak yaz', 'Enter the current balance as a number'));
    if (!(st >= 0)) return setErr(L('Dönem borcunu sayı olarak yaz', 'Enter the statement amount as a number'));
    addCard({
      kind: 'credit',
      bank: cardBank.trim(),
      name: '',
      limit: lim,
      cutDay: c,
      dueDay: du,
      ...(u > 0 ? { opening: Math.round(u * 100) / 100 } : {}),
      ...(st > 0 ? { carry: Math.round(st * 100) / 100, carryAt: today() } : {}),
    });
    next();
  }

  const save = [next, saveAccount, saveSalary, saveCard][step];
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={finish}>
      <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.pop}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={s.step}>{L(`Adım ${step + 1} / ${STEPS}`, `Step ${step + 1} of ${STEPS}`)}</Text>
            {step === 0 ? (
              <>
                <Text style={s.title}>{L('Hoş geldin! Dil ve para birimi', 'Welcome! Language and currency')}</Text>
                <View style={s.chips}>
                  {LANGS.map((l) => (
                    <TouchableOpacity key={l.code} style={[s.chip, data.lang === l.code && s.chipOn]} onPress={() => {
                      setLang(l.code);
                      // Kurulumda (hiç kayıt yokken) dil para birimini önerir; kullanıcı hemen altta değiştirebilir
                      if (!data.txs.length) { if (l.code === 'tr') setCurrency('TRY'); else if (data.currency === 'TRY') setCurrency('USD'); }
                    }}>
                      <Text style={[s.chipText, data.lang === l.code && s.chipTextOn]}>{l.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={[s.chips, { marginTop: 10 }]}>
                  {CURRENCIES.map((c) => (
                    <TouchableOpacity key={c} style={[s.chip, data.currency === c && s.chipOn]} onPress={() => setCurrency(c)}>
                      <Text style={[s.chipText, data.currency === c && s.chipTextOn]}>{c}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={s.note}>{L('Sonra Ayarlar\'dan değiştirebilirsin.', 'You can change these later in Settings.')}</Text>
              </>
            ) : step === 1 ? (
              <>
                <Text style={s.title}>{L('Maaşının yattığı banka hesabı', 'The bank account your salary goes into')}</Text>
                <Text style={s.note}>{L('Bakiyeni takip ederim; gelir ve ödemeleri hangi hesaba işlediğini sorarım. Başka hesapları sonra Cüzdan\'dan eklersin.', 'I track its balance and ask which account each payment uses. Add more in Wallet later.')}</Text>
                <TextInput style={s.input} value={accBank} onChangeText={setAccBank} placeholder={L('Banka (ör. Ziraat)', 'Bank (e.g. BDO)')} placeholderTextColor="#b3bccf" maxLength={30} />
                <TextInput style={s.input} value={balance} onChangeText={setBalance} keyboardType="decimal-pad" selectTextOnFocus placeholder={L('Şu anki bakiye', 'Current balance')} placeholderTextColor="#b3bccf" />
              </>
            ) : step === 2 ? (
              <>
                <Text style={s.title}>{L('Aylık maaşın ne kadar?', 'What is your monthly salary?')}</Text>
                <Text style={s.note}>{L('Her ay kendiliğinden gelir olarak yazılır. Eşinin maaşını sonra ayrı gelir olarak eklersin.', 'It is added as income every month. Add other incomes later.')}</Text>
                <TextInput style={s.input} value={salary} onChangeText={setSalary} keyboardType="decimal-pad" selectTextOnFocus placeholder={L('Tutar', 'Amount')} placeholderTextColor="#b3bccf" />
                <TextInput style={s.input} value={payDay} onChangeText={setPayDay} keyboardType="number-pad" selectTextOnFocus maxLength={2} placeholder={L('Ayın kaçında yatıyor (ör. 15)', 'Pay day of month (e.g. 15)')} placeholderTextColor="#b3bccf" />
                {accounts.length ? (
                  <>
                    <Text style={[s.note, { fontWeight: '700', color: '#0B1F4B' }]}>{L('Hangi hesaba yatıyor?', 'Into which account?')}</Text>
                    <View style={s.chips}>
                      {[...accounts.map((c) => ({ id: c.id, label: cardLabel(c, data.cards, lang) })), { id: '', label: L('Nakit', 'Cash') }].map((o) => (
                        <TouchableOpacity key={o.id || 'cash'} style={[s.chip, salaryAcc === o.id && s.chipOn]} onPress={() => setSalaryTo(o.id)}>
                          <Text style={[s.chipText, salaryAcc === o.id && s.chipTextOn]}>{o.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                ) : null}
              </>
            ) : (
              <>
                <Text style={s.title}>{L('Kredi kartın var mı?', 'Do you have a credit card?')}</Text>
                <Text style={s.note}>{L('İstersen. Son ödeme gününü, limiti ve borcunu takip edersin. Başka kartları sonra Cüzdan\'dan eklersin.', 'Optional. Track its due date, limit and balance. Add more in Wallet later.')}</Text>
                <TextInput style={s.input} value={cardBank} onChangeText={setCardBank} placeholder={L('Banka (ör. Garanti)', 'Bank (e.g. BDO)')} placeholderTextColor="#b3bccf" maxLength={30} />
                <TextInput style={s.input} value={limit} onChangeText={setLimit} keyboardType="decimal-pad" selectTextOnFocus placeholder={L('Limit', 'Limit')} placeholderTextColor="#b3bccf" />
                <View style={s.chips}>
                  <TextInput style={[s.input, { flex: 1 }]} value={cutDay} onChangeText={setCutDay} keyboardType="number-pad" selectTextOnFocus maxLength={2} placeholder={L('Kesim günü', 'Statement day')} placeholderTextColor="#b3bccf" />
                  <TextInput style={[s.input, { flex: 1 }]} value={dueDay} onChangeText={setDueDay} keyboardType="number-pad" selectTextOnFocus maxLength={2} placeholder={L('Son ödeme günü', 'Due day')} placeholderTextColor="#b3bccf" />
                </View>
                <TextInput style={s.input} value={used} onChangeText={setUsed} keyboardType="decimal-pad" selectTextOnFocus placeholder={L('Güncel borç (bankadaki, taksitler dahil)', 'Current balance at the bank (incl. installments)')} placeholderTextColor="#b3bccf" />
                <TextInput style={s.input} value={stmt} onChangeText={setStmt} keyboardType="decimal-pad" selectTextOnFocus placeholder={L('Bu ay ödenecek ekstre (dönem borcu)', 'Statement amount due this month')} placeholderTextColor="#b3bccf" />
                <Text style={s.note}>{L('💡 Kartta taksitlerin varsa sonra Gider > kart > Taksit ile ekleyebilirsin; her ay kendiliğinden gelir.', '💡 Have installments on the card? Add them later via Expense > card > Installments.')}</Text>
              </>
            )}
            {err ? <Text style={s.err}>{err}</Text> : null}
            <View style={[s.chips, { marginTop: 18 }]}>
              <TouchableOpacity style={[s.btn, { backgroundColor: '#eef0f6' }]} onPress={next}>
                <Text style={[s.btnText, { color: '#5b6785' }]}>{L('Atla', 'Skip')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btn, { backgroundColor: '#0B1F4B' }]} onPress={save}>
                <Text style={[s.btnText, { color: 'white' }]}>{step === STEPS - 1 ? L('Bitir', 'Finish') : L('Devam', 'Next')}</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={finish} style={{ alignItems: 'center', marginTop: 12 }}>
              <Text style={{ color: '#7a859f', fontWeight: '600' }}>{L('Rehberi kapat', 'Close the guide')}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- 'Ana Ekrana Ekle' uyarısı (yalnız web) ----------
// iPhone Safari, 7 gün açılmayan sitenin verisini silebiliyor; ana ekrana eklenen uygulamada bu olmaz.
// Chrome (Android ve bilgisayar) kurulum penceresini kendisi açabiliyor: olay erkenden yakalanır, "Ekle" düğmesi onu açar.
type InstallEvt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let installEvt: InstallEvt | null = null;
const installSubs = new Set<() => void>();
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvt = e as InstallEvt;
    installSubs.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => {
    installEvt = null;
    setFlags({ a2hsDismissed: true });
  });
}
function standalone() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return true;
  const nav = navigator as Navigator & { standalone?: boolean };
  return !!nav.standalone || !!window.matchMedia?.('(display-mode: standalone)').matches;
}
function a2hsSteps(lang: 'tr' | 'en') {
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) {
    const safari = !/CriOS|FxiOS|EdgiOS/i.test(ua);
    return safari
      ? L('Alttaki Paylaş düğmesi (□↑) → aşağı kaydır → "Ana Ekrana Ekle" → Ekle.', 'Share button (□↑) at the bottom → scroll down → "Add to Home Screen" → Add.')
      : L('Sağ üstteki Paylaş (□↑) → "Ana Ekrana Ekle". Çıkmazsa siteyi Safari\'de aç.', 'Share (□↑) at the top right → "Add to Home Screen". If missing, open the site in Safari.');
  }
  if (/Android/i.test(ua)) return L('Sağ üstteki menü (⋮) → "Ana ekrana ekle" ya da "Uygulamayı yükle".', 'Menu (⋮) at the top right → "Add to Home screen" or "Install app".');
  return L('Adres çubuğunun sağındaki yükle simgesi (⊕) ya da menü (⋮) → "Yayınla, kaydet ve paylaş" → "Sayfayı uygulama olarak yükle".', 'The install icon (⊕) at the right of the address bar, or menu (⋮) → "Cast, save and share" → "Install page as app".');
}
export function AddToHomeBanner({ lang }: { lang: 'tr' | 'en' }) {
  const flags = useFlags();
  const [canInstall, setCanInstall] = useState(!!installEvt);
  useEffect(() => {
    const f = () => setCanInstall(!!installEvt);
    installSubs.add(f);
    return () => {
      installSubs.delete(f);
    };
  }, []);
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  if (!flags || !flags.onboarded || flags.a2hsDismissed || standalone()) return null;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  async function install() {
    const e = installEvt;
    if (!e) return;
    installEvt = null;
    setCanInstall(false);
    await e.prompt();
    const r = await e.userChoice.catch(() => ({ outcome: '' }));
    if (r.outcome === 'accepted') setFlags({ a2hsDismissed: true });
  }
  return (
    <View style={s.banner}>
      <Text style={s.bannerTitle}>📲 {L('Uygulamayı ana ekrana ekle', 'Add the app to your home screen')}</Text>
      <Text style={s.bannerText}>
        {ios
          ? L('Kayıtların bu telefonda duruyor. iPhone, Safari\'de 7 gün açılmayan sitenin verisini silebilir; ana ekrana eklersen silinmez.', 'Your records live on this phone. Safari may delete data of sites not opened for 7 days; added to the home screen, it stays.')
          : L('Kayıtların bu cihazda duruyor. Ana ekrana eklersen uygulama gibi tek dokunuşla açılır.', 'Your records live on this device. Added to the home screen, it opens like an app.')}
      </Text>
      {canInstall ? null : <Text style={s.bannerText}>{a2hsSteps(lang)}</Text>}
      <View style={s.bannerRow}>
        {canInstall ? (
          <TouchableOpacity style={s.bannerAdd} onPress={install}>
            <Text style={s.bannerAddText}>{L('Ekle', 'Add')}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity onPress={() => setFlags({ a2hsDismissed: true })} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.bannerBtn}>{L('İstemiyorum', 'No thanks')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ---------- Aylık yedek uyarısı: veriler sadece bu telefonda, ayda bir yedeğini paylaş ----------
export function BackupBanner({ lang }: { lang: 'tr' | 'en' }) {
  const flags = useFlags();
  const { data } = useStore();
  const [busy, setBusy] = useState(false);
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  if (!flags || !flags.onboarded || !data.txs.length) return null;
  if (flags.backupSnooze && flags.backupSnooze > Date.now()) return null;
  const first = data.txs.reduce((m, x) => (x.ts && x.ts < m ? x.ts : m), Date.now());
  if (!backupDue(flags.lastBackup, first)) return null;
  return (
    <View style={s.banner}>
      <Text style={s.bannerTitle}>📤 {L('Yedeğini paylaş', 'Share your backup')}</Text>
      <Text style={s.bannerText}>
        {flags.lastBackup
          ? L('Son yedeğin üzerinden bir ay geçti. Kayıtların sadece bu telefonda; telefon kaybolursa yedekle geri gelir.', 'A month since your last backup. Your records live only on this phone.')
          : L('Kayıtların sadece bu telefonda. Ayda bir yedeği kendine gönder (mail, WhatsApp...); telefon değişirse ya da kaybolursa onunla geri yüklersin.', 'Your records live only on this phone. Send yourself a backup once a month (mail, WhatsApp...).')}
      </Text>
      <View style={s.bannerRow}>
        <TouchableOpacity
          style={s.bannerAdd}
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            await exportBackup(data).catch(() => null);
            setBusy(false);
          }}
        >
          <Text style={s.bannerAddText}>{L('Paylaş', 'Share')}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setFlags({ backupSnooze: Date.now() + 7 * 86400000 })} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.bannerBtn}>{L('Sonra', 'Later')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ---------- Ay sonu özeti ----------
export type MonthSum = { ym: string; income: number; expense: number; start: number; left: number; top: { key: string; amount: number }[] };
export function monthSummary(data: ReturnType<typeof useStore>['data'], ym: string): MonthSum {
  const items = monthItems(data, ym);
  const income = items.filter((x) => x.type === 'income' && x.cat !== OPENING_CAT).reduce((n, x) => n + x.amount, 0);
  const opening = items.filter((x) => x.type === 'income' && x.cat === OPENING_CAT).reduce((n, x) => n + x.amount, 0);
  const exps = items.filter((x) => x.type === 'expense' && !x.fromPlan);
  const expense = exps.reduce((n, x) => n + x.amount, 0);
  const start = carryFor(data, ym) + opening;
  // En çok harcanan: ana kalem bazında (Sabit, Yaşam, Keyif...) değil, tür bazında (Market, Kira...) daha anlaşılır
  const by: Record<string, number> = {};
  for (const x of exps) {
    const k = x.cat || 'other';
    by[k] = (by[k] ?? 0) + x.amount;
  }
  const top = Object.entries(by)
    .map(([key, amount]) => ({ key, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3);
  return { ym, income, expense, start, left: start + income - expense, top };
}

export function MonthSummaryModal({ ym, onClose }: { ym: string | null; onClose: () => void }) {
  const { data } = useStore();
  const lang = data.lang.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  if (!ym) return null;
  const m = monthSummary(data, ym);
  const name = `${MONTHS[lang][Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
  const cur = data.currency;
  const groupColor = (k: string) => GROUPS.find((g) => g.key === groupOf(k))?.color ?? '#95a5a6';
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.pop}>
          <Text style={s.step}>{L('Ay sonu özeti', 'Month in review')}</Text>
          <Text style={s.title}>{name}</Text>
          <View style={s.sumRow}>
            <Text style={s.sumLbl}>{L('Gelir', 'Income')}</Text>
            <Text style={[s.sumAmt, { color: '#2e9e5b' }]}>{money(m.income, cur)}</Text>
          </View>
          <View style={s.sumRow}>
            <Text style={s.sumLbl}>{L('Gider', 'Expenses')}</Text>
            <Text style={[s.sumAmt, { color: '#c0392b' }]}>{money(m.expense, cur)}</Text>
          </View>
          {Math.abs(m.start) >= 0.5 ? (
            <View style={s.sumRow}>
              <Text style={s.sumLbl}>{L('Ay başında vardı', 'At the start')}</Text>
              <Text style={s.sumAmt}>{money(m.start, cur)}</Text>
            </View>
          ) : null}
          <View style={[s.sumRow, { borderBottomWidth: 0 }]}>
            <Text style={[s.sumLbl, { fontWeight: '800', color: '#0B1F4B' }]}>{L('Kalan', 'Left')}</Text>
            <Text style={[s.sumAmt, { fontSize: 20, color: m.left < 0 ? '#c0392b' : '#0B1F4B' }]}>{money(m.left, cur)}</Text>
          </View>
          {m.top.length ? (
            <>
              <Text style={[s.note, { fontWeight: '700', marginTop: 14 }]}>{L('En çok nereye harcandı', 'Where most of it went')}</Text>
              {m.top.map((x) => (
                <View key={x.key} style={s.topRow}>
                  <View style={[s.dot, { backgroundColor: groupColor(x.key) }]} />
                  <Text style={s.topName}>{catLabel(x.key, lang)}</Text>
                  <Text style={s.topAmt}>
                    {money(x.amount, cur)} <Text style={s.topPct}>· {pct(String(m.expense > 0 ? Math.round((x.amount / m.expense) * 100) : 0))}</Text>
                  </Text>
                </View>
              ))}
            </>
          ) : null}
          <TouchableOpacity style={[s.btn, { backgroundColor: '#0B1F4B', marginTop: 18 }]} onPress={onClose}>
            <Text style={[s.btnText, { color: 'white' }]}>{L('Tamam', 'OK')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// Yeni ay başlayınca geçen ayın özeti bir kez kendiliğinden açılır (geçen ay kayıt varsa)
export function useAutoSummary(): [string | null, () => void] {
  const { data, loaded } = useStore();
  const flags = useFlags();
  const prev = monthAdd(today().slice(0, 7), -1);
  const [show, setShow] = useState<string | null>(null);
  const had = data.txs.some((x) => x.date.startsWith(prev) && !x.fromPlan);
  useEffect(() => {
    if (!loaded || !flags || !flags.onboarded || flags.summarySeen === prev) return;
    if (had) setShow(prev);
    else setFlags({ summarySeen: prev });
  }, [loaded, flags, prev, had]);
  return [
    show,
    () => {
      setShow(null);
      setFlags({ summarySeen: prev });
    },
  ];
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.45)' },
  pop: { backgroundColor: 'white', borderRadius: 18, padding: 20, width: '100%', maxWidth: 420, maxHeight: '90%' },
  step: { fontSize: 12, fontWeight: '700', color: '#6c4fd8', textTransform: 'uppercase', letterSpacing: 0.4 },
  title: { fontSize: 20, fontWeight: '800', color: '#0B1F4B', marginTop: 4, marginBottom: 8 },
  note: { fontSize: 13, color: '#5b6785', marginTop: 8 },
  input: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 12, marginTop: 10, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: 'white' },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontWeight: '700', fontSize: 16 },
  err: { color: '#c0392b', marginTop: 10, fontWeight: '600' },
  banner: { backgroundColor: '#eaf3ff', borderWidth: 1, borderColor: '#3b82f6', borderRadius: 10, padding: 10, marginBottom: 10 },
  bannerTitle: { color: '#0B1F4B', fontWeight: '800', fontSize: 14 },
  bannerText: { color: '#0B1F4B', fontSize: 13, marginTop: 4, lineHeight: 18 },
  bannerBtn: { color: '#5b6785', fontWeight: '700' },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 },
  bannerAdd: { backgroundColor: '#3b82f6', borderRadius: 8, paddingHorizontal: 18, paddingVertical: 7 },
  bannerAddText: { color: 'white', fontWeight: '800' },
  sumRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#eef0f6' },
  sumLbl: { flex: 1, fontSize: 15, color: '#5b6785' },
  sumAmt: { fontSize: 16, fontWeight: '800', color: '#0B1F4B' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  topName: { flex: 1, fontSize: 14, color: '#0B1F4B', fontWeight: '600' },
  topAmt: { fontSize: 14, fontWeight: '700', color: '#0B1F4B' },
  topPct: { fontSize: 12, fontWeight: '500', color: '#7a859f' },
});
