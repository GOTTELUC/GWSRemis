// Licencia por equipo: firmada con la clave privada del dueño; aquí solo se verifica.
(async () => {
  const LK = 'gwsremis.lic', DK = 'gwsremis.device', SK = 'gwsremis.seen';
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const b64 = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
  let device = get(DK);
  if (!device) {
    device = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2,'0')).join('').toUpperCase();
    put(DK, device);
  }
  async function check(token) {
    if (!window.GWS_PUBLIC_KEY) return 'La app todavía no fue activada por GWS Solutions.';
    try {
      const [body, sig] = token.trim().split('.');
      const key = await crypto.subtle.importKey('jwk', window.GWS_PUBLIC_KEY, { name:'ECDSA', namedCurve:'P-256' }, false, ['verify']);
      if (!await crypto.subtle.verify({ name:'ECDSA', hash:'SHA-256' }, key, b64(sig), b64(body))) return 'La licencia no coincide con la clave de la app. Revisá que el clave-publica.js publicado sea del mismo par que tu clave privada.';
      const l = JSON.parse(new TextDecoder().decode(b64(body)));
      if (l.d !== device) return 'Esta licencia es de otro equipo.';
      const d = new Date(), today = new Date(d - d.getTimezoneOffset()*60000).toISOString().slice(0,10);
      const seen = [get(SK) || '', today].sort()[1];   // evita atrasar el reloj
      put(SK, seen);
      if (l.e && seen > l.e) return 'La licencia venció el ' + l.e.split('-').reverse().join('/') + '.';
      return '';
    } catch { return 'Licencia no válida.'; }
  }
  const saved = get(LK);
  let error = saved ? await check(saved) : '';
  if (saved && !error) return;
  document.body.classList.add('locked');
  const box = document.createElement('div');
  box.id = 'lock';
  box.innerHTML = `<div class="card"><h3>GWS Remis Manager</h3><p>Para activar, enviá este código a GWS Solutions:</p>
    <p class="code">${device.replace(/[^A-Z0-9]/g,'')}</p><button class="big" id="lCopy">Copiar código</button>
    <label>Pegá tu licencia<textarea id="lKey" rows="4"></textarea></label>
    <button class="big primary" id="lOk">Activar</button><p class="note" id="lErr"></p><p class="note" id="lKeyId"></p>
    <button class="link" id="lBack">Exportar mis datos</button></div>`;
  document.body.append(box);
  const q = s => box.querySelector(s);
  q('#lErr').textContent = error || (window.GWS_PUBLIC_KEY ? '' : 'La app todavía no fue activada por GWS Solutions.');
  q('#lKeyId').textContent = 'Clave de la app: ' + (window.GWS_PUBLIC_KEY?.x?.slice(0,8) || 'FALTA');
  q('#lCopy').onclick = () => navigator.clipboard?.writeText(device);
  q('#lOk').onclick = async () => {
    const t = q('#lKey').value.replace(/\s/g,''), e = await check(t);
    if (e) return q('#lErr').textContent = e;
    put(LK, t); location.reload();
  };
  q('#lBack').onclick = () => document.querySelector('#exportar').click();
})();

// Presentación al iniciar (se cierra sola o al tocar)
(() => {
  const s = document.createElement('div');
  s.id = 'intro';
  s.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:24px;background:linear-gradient(160deg,#0b1f3a,#1457a8);color:#fff;transition:opacity .4s';
  s.innerHTML = '<div style="width:130px;height:130px;border:4px solid #c9d1dc;border-radius:28px;display:flex;align-items:center;justify-content:center;font:800 40px system-ui">GWS</div>'
    + '<div style="font:700 28px system-ui">GWS Remis Manager</div><div style="font:17px system-ui;color:#c9d1dc">Una solución de GWS Solutions</div>';
  document.body.append(s);
  const close = () => { s.style.opacity = '0'; setTimeout(() => s.remove(), 400); };
  s.onclick = close;
  setTimeout(close, 2200);
})();
