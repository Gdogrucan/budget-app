import { Alert, Platform } from 'react-native';

type Options = { title: string; message?: string; yes: string; no: string; onYes: () => void; onNo?: { text: string; run: () => void } };

// Alert.alert web'de çalışmaz, orada tarayıcının kendi onay penceresi kullanılır.
// onNo verilirse üç seçenek olur (ör. "İkisini de sil" / "Sadece gideri sil" / "Vazgeç").
// Tarayıcının onay penceresi üç düğme gösteremediği için web'de o durumda küçük bir pencere çizilir.
export function confirmAction({ title, message, yes, no, onYes, onNo }: Options) {
  if (Platform.OS === 'web') {
    if (onNo) return webChoice(title, message, [
      { text: yes, run: onYes, color: '#c0392b' },
      { text: onNo.text, run: onNo.run, color: '#0B1F4B' },
      { text: no, run: () => {}, color: '#7a859f' },
    ]);
    if (window.confirm([title, message].filter(Boolean).join('\n\n'))) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: no, style: 'cancel' },
    ...(onNo ? [{ text: onNo.text, onPress: onNo.run }] : []),
    { text: yes, style: 'destructive' as const, onPress: onYes },
  ]);
}

// Tek düğmeli bilgi penceresi
export function notify(title: string, message?: string) {
  if (Platform.OS === 'web') {
    window.alert([title, message].filter(Boolean).join('\n\n'));
    return;
  }
  Alert.alert(title, message);
}

function webChoice(title: string, message: string | undefined, btns: { text: string; run: () => void; color: string }[]) {
  const back = document.createElement('div');
  back.style.cssText = 'position:fixed;inset:0;background:rgba(11,31,75,.45);display:flex;align-items:center;justify-content:center;z-index:99999;padding:20px;font-family:system-ui,-apple-system,sans-serif';
  const box = document.createElement('div');
  box.setAttribute('role', 'dialog');
  box.style.cssText = 'background:#fff;border-radius:14px;padding:18px;max-width:340px;width:100%;box-shadow:0 10px 30px rgba(0,0,0,.2)';
  const h = document.createElement('div');
  h.textContent = title;
  h.style.cssText = 'font-weight:800;font-size:16px;color:#0B1F4B';
  box.appendChild(h);
  if (message) {
    const m = document.createElement('div');
    m.textContent = message;
    m.style.cssText = 'margin-top:8px;font-size:14px;color:#3d4763;white-space:pre-line;line-height:1.4';
    box.appendChild(m);
  }
  const close = () => back.remove();
  for (const b of btns) {
    const el = document.createElement('button');
    el.textContent = b.text;
    el.style.cssText = `display:block;width:100%;margin-top:10px;padding:11px;border:1px solid #e3e7f0;border-radius:10px;background:#fff;font-size:15px;font-weight:700;cursor:pointer;color:${b.color}`;
    el.onclick = () => {
      close();
      b.run();
    };
    box.appendChild(el);
  }
  back.onclick = (e) => {
    if (e.target === back) close();
  };
  back.appendChild(box);
  document.body.appendChild(back);
}
