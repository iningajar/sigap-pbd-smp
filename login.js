/* SIGAP PBD SMP — gerbang login (NIP + kata sandi dari admin).
   Aktif bila window.SIGAP_LOGIN_API diisi di config.js. Login tersimpan di perangkat selama 7 hari. */
(function () {
  const API = window.SIGAP_LOGIN_API;
  if (!API) return;
  const KUNCI = 'sigap-pbd-smp-login';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const baca = () => { try { return JSON.parse(localStorage.getItem(KUNCI) || 'null'); } catch (e) { return null; } };
  const simpan = o => { try { o ? localStorage.setItem(KUNCI, JSON.stringify(o)) : localStorage.removeItem(KUNCI); } catch (e) {} };
  async function panggil(aksi, q) {
    const r = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ aksi }, q)) });
    const o = await r.json(); if (!o.ok) { const e = new Error(o.pesan || 'Server menolak permintaan.'); e.server = true; throw e; } return o;
  }

  const gerbang = document.createElement('div');
  gerbang.id = 'gerbang';
  gerbang.innerHTML = `<div class="gb-kotak" role="dialog" aria-labelledby="gbJudul">
    <div class="brand" style="margin-bottom:14px"><div class="brand-mark" aria-hidden="true">SP</div><div><div class="brand-name" id="gbJudul">SIGAP PBD SMP</div><div class="brand-sub">Disdikpora Kabupaten Kudus</div></div></div>
    <p class="small" style="margin:0 0 14px">Masuk dengan <b>NIP</b> dan <b>kata sandi</b> yang diberikan admin.</p>
    <form id="gbForm" autocomplete="on">
      <div class="field"><label for="gbNip">NIP</label><input id="gbNip" name="username" inputmode="numeric" autocomplete="username" required></div>
      <div class="field"><label for="gbSandi">Kata sandi</label><input id="gbSandi" name="password" type="password" autocomplete="current-password" required></div>
      <div id="gbPesan" class="small" role="alert" style="min-height:1.4em;color:#b42318"></div>
      <button class="btn primary" type="submit" id="gbTombol" style="width:100%">Masuk</button>
    </form>
    <p class="small" style="margin:14px 0 0">Belum punya akun atau lupa kata sandi? Hubungi admin SIGAP PBD SMP.</p>
  </div>`;
  const css = document.createElement('style');
  css.textContent = `#gerbang{position:fixed;inset:0;z-index:100;background:var(--bg,#f4f6f9);display:none;align-items:center;justify-content:center;padding:16px;overflow:auto}
#gerbang.buka{display:flex}#gerbang .gb-kotak{background:#fff;border:1px solid var(--line,#d8dee8);border-radius:14px;padding:24px;width:100%;max-width:380px;box-shadow:0 6px 24px rgba(0,0,0,.08)}
#gerbang .brand-mark{background:var(--navy,#16325c);color:#fff}#gerbang .brand-name{color:var(--navy,#16325c)}#gerbang .brand-sub{color:var(--muted,#5b6575);opacity:1}
#gerbang .field{margin-bottom:10px}#gerbang input{width:100%}
.akun-info{font-size:12.5px;opacity:.9;display:flex;gap:8px;align-items:center}.akun-info a{color:#fff;text-decoration:underline;cursor:pointer}`;
  document.head.appendChild(css);
  document.body.appendChild(gerbang);

  function tampilInfo(akun) {
    let el = document.getElementById('akunInfo');
    const wadah = document.querySelector('.top-actions');
    if (!el && wadah) { el = document.createElement('span'); el.id = 'akunInfo'; el.className = 'akun-info'; wadah.prepend(el); }
    if (el) el.innerHTML = `<span>${esc(akun.nama)}</span><a id="btnKeluar" role="button" tabindex="0">Keluar</a>`;
  }
  function isiNpsn(akun) {
    const S = window.SIGAP && window.SIGAP.S; if (!S || !akun.npsn || S.identitas.npsn) return;
    const inp = document.getElementById('f_identitas_npsn');
    if (inp) { inp.value = akun.npsn; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  function tutup(akun) { gerbang.classList.remove('buka'); document.documentElement.style.overflow = ''; tampilInfo(akun); setTimeout(() => isiNpsn(akun), 300); }
  function buka(pesan) {
    simpan(null); const el = document.getElementById('akunInfo'); if (el) el.remove();
    gerbang.classList.add('buka'); document.documentElement.style.overflow = 'hidden';
    document.getElementById('gbPesan').textContent = pesan || '';
    setTimeout(() => document.getElementById('gbNip').focus(), 50);
  }

  document.getElementById('gbForm').addEventListener('submit', async e => {
    e.preventDefault();
    const b = document.getElementById('gbTombol'), p = document.getElementById('gbPesan');
    b.disabled = true; b.textContent = 'Memeriksa…'; p.textContent = '';
    try {
      const o = await panggil('masuk', { nip: document.getElementById('gbNip').value.trim(), sandi: document.getElementById('gbSandi').value });
      simpan({ token: o.token, akun: o.akun }); document.getElementById('gbSandi').value = ''; tutup(o.akun);
    } catch (err) { p.textContent = err.server ? err.message : 'Tidak dapat terhubung ke server. Periksa internet lalu coba lagi.'; }
    finally { b.disabled = false; b.textContent = 'Masuk'; }
  });
  document.addEventListener('click', e => { if (e.target.id === 'btnKeluar' && confirm('Keluar dari SIGAP PBD SMP? Isian tetap tersimpan di perangkat ini.')) buka(); });
  document.addEventListener('keydown', e => { if (e.target.id === 'btnKeluar' && e.key === 'Enter') e.target.click(); });

  const ada = baca();
  if (!ada || !ada.token) { buka(); return; }
  // sudah pernah masuk: langsung tampil, lalu pastikan akun masih aktif
  window.addEventListener('DOMContentLoaded', () => tampilInfo(ada.akun || {}));
  panggil('cek', { token: ada.token })
    .then(o => { simpan({ token: ada.token, akun: o.akun }); tampilInfo(o.akun); })
    .catch(err => { if (err.server) buka(err.message); });
})();
