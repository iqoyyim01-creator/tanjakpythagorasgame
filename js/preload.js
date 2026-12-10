/* =========================================================
   LAYAR LOADING — Petualangan Pythagoras
   ---------------------------------------------------------
   Tujuan: sebelum masuk aplikasi, semua suara, musik, dan video tutor sudah
   dimuat (dan disimpan di cache), jadi tidak ada lagi lag saat diputar.

   Cara kerja:
   1. Membaca daftar aset dari pp-assets.json.
   2. TAHAP A (wajib, ditunggu): efek suara, musik utama, semua video tutor, gambar karakter.
   3. Setelah tahap A selesai muncul tombol "Mulai Petualangan". Ketukan itu juga membuka
      kunci suara di browser, sehingga video tutor bisa langsung berbunyi.
   4. TAHAP B (latar belakang, tanpa menunggu): sisa musik, video, dan gambar.
      Dilewati bila pengguna menyalakan Penghemat Data atau koneksinya lambat (2G/3G).
   5. Berkas yang sudah tersimpan tidak diunduh lagi, jadi kunjungan berikutnya cepat.
   Tombol "Lewati loading" muncul setelah beberapa detik agar tidak pernah terjebak.

   Sinyal ke bagian lain:
     window.PPLoadActive   true selama layar loading tampil
     event 'pp-ready'      dikirim ke document saat layar loading selesai (video tutor mulai)
   ========================================================= */
(function () {
  'use strict';
  const D = document;
  if (!D.body || window.PPLoadActive !== undefined) return;
  window.PPLoadActive = true;

  const MEDIA = 'pp-media';                       // nama gudang yang sama dengan sw.js
  const MSG = [
    'Mengasah pensil dan penggaris…', 'Menghitung sisi miring…', 'Membangunkan Pak Guru…',
    'Memanaskan musik latar…', 'Menyusun segitiga siku-siku…', 'Menyiapkan papan tulis…',
    'Memanggil para penjelajah…', 'Merapikan rumus Pythagoras…'
  ];

  /* ---------- tampilan ---------- */
  const css = `
  #ppLoad{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;
    background:#7ec8f0 url(assets/img/bg_village.svg) center bottom/cover no-repeat;font-family:Nunito,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
    padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);transition:opacity .5s ease}
  #ppLoad.pl-out{opacity:0;pointer-events:none}
  #ppLoad::before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 50% 55%,rgba(0,0,0,0) 35%,rgba(20,12,4,.5) 100%)}
  .pl-box{position:relative;display:flex;flex-direction:column;align-items:center;gap:12px;width:min(86vw,560px);text-align:center}
  .pl-logo{width:min(72vw,380px,32vh * 1.677);height:auto;filter:drop-shadow(0 6px 0 rgba(0,0,0,.22));animation:plBob 2.6s ease-in-out infinite}
  .pl-bar{position:relative;width:100%;height:26px;padding:3px;border-radius:15px;background:#fff;box-shadow:0 4px 0 rgba(0,0,0,.28);overflow:hidden;box-sizing:border-box}
  .pl-fill{display:block;height:100%;width:0;border-radius:11px;background:linear-gradient(#6df5b6,#1fbd80);box-shadow:inset 0 -4px 0 rgba(0,0,0,.12);position:relative;overflow:hidden}
  .pl-fill::after{content:"";position:absolute;top:0;bottom:0;width:40%;left:-45%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:plShine 1.5s linear infinite}
  .pl-msg{margin:0;min-height:1.7em;color:#fff;font-weight:800;font-size:clamp(1rem,2.8vw,1.35rem);text-shadow:0 2px 0 rgba(0,0,0,.55),0 0 10px rgba(0,0,0,.45)}
  .pl-pct{margin:-6px 0 0;color:#fff;font-weight:800;font-size:.85rem;opacity:.9;text-shadow:0 1px 0 rgba(0,0,0,.5)}
  .pl-go{display:none;margin-top:4px;padding:13px 30px;border:4px solid #3a2418;border-radius:18px;cursor:pointer;color:#fff;font:900 clamp(1.1rem,3.4vw,1.45rem) Nunito,system-ui,sans-serif;
    background:linear-gradient(#69d65b,#2f9e2f);box-shadow:0 6px 0 #3a2418,0 10px 18px rgba(0,0,0,.3);text-shadow:0 2px 0 rgba(0,0,0,.35);animation:plPulse 1.3s ease-in-out infinite}
  .pl-go:active{transform:translateY(3px);box-shadow:0 3px 0 #3a2418}
  .pl-skip{display:none;padding:6px 14px;border-radius:999px;border:2px solid rgba(255,255,255,.45);background:rgba(58,36,24,.78);color:#fff;font:800 .85rem Nunito,system-ui,sans-serif;cursor:pointer}
  #ppLoad.pl-ready .pl-go{display:inline-block}
  #ppLoad.pl-ready .pl-skip{display:none!important}
  #ppLoad.pl-canskip:not(.pl-ready) .pl-skip{display:inline-block}
  @keyframes plBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
  @keyframes plShine{to{left:110%}}
  @keyframes plPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}}
  @media (prefers-reduced-motion:reduce){.pl-logo,.pl-fill::after,.pl-go{animation:none}#ppLoad{transition:none}}`;
  const st = D.createElement('style'); st.id = 'pp-load-css'; st.textContent = css; D.head.appendChild(st);

  const ov = D.createElement('div');
  ov.id = 'ppLoad'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Memuat aplikasi');
  ov.innerHTML = `<div class="pl-box">
    <img class="pl-logo" src="assets/img/logo.png" alt="Petualangan Pythagoras" draggable="false">
    <div class="pl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="pl-fill"></span></div>
    <p class="pl-msg" aria-live="polite"></p>
    <p class="pl-pct">0%</p>
    <button type="button" class="pl-go">▶ Mulai Petualangan</button>
    <button type="button" class="pl-skip">Lewati loading</button>
  </div>`;
  D.body.appendChild(ov);
  const $ = s => ov.querySelector(s);
  const fill = $('.pl-fill'), bar = $('.pl-bar'), msg = $('.pl-msg'), pct = $('.pl-pct'), go = $('.pl-go'), skip = $('.pl-skip');

  /* pesan berganti-ganti (tanpa mengulang berturut-turut) */
  let mi = Math.floor(Math.random() * MSG.length), msgTimer = 0;
  const say = t => { msg.textContent = t; };
  say(MSG[mi]);
  msgTimer = setInterval(() => { mi = (mi + 1 + Math.floor(Math.random() * (MSG.length - 1))) % MSG.length; say(MSG[mi]); }, 2300);

  /* progres halus: angka yang tampil mengejar angka sebenarnya */
  let target = 0, shown = 0, raf = 0, finished = false;
  const tick = () => {
    shown += (target - shown) * 0.12; if (target - shown < 0.15) shown = target;
    const p = Math.max(0, Math.min(100, shown));
    fill.style.width = p + '%'; pct.textContent = Math.round(p) + '%'; bar.setAttribute('aria-valuenow', String(Math.round(p)));
    if (!finished || shown < 100) raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  /* ---------- selesai → tombol Mulai ---------- */
  let entered = false;
  function enter() {
    if (entered) return; entered = true;
    clearInterval(msgTimer); finished = true; target = 100;
    try { window.PPAudio && PPAudio.unlock && PPAudio.unlock(); } catch (e) { }   // ketukan ini membuka kunci suara
    ov.classList.add('pl-out');
    window.PPLoadActive = false;
    try { D.dispatchEvent(new Event('pp-ready')); } catch (e) { }
    setTimeout(() => { cancelAnimationFrame(raf); ov.remove(); st.remove(); }, 600);
    startBackground();
  }
  function ready() {
    if (entered || ov.classList.contains('pl-ready')) return;
    clearInterval(msgTimer); say('Siap berpetualang! 🎉');
    target = 100; shown = 100; finished = true; cancelAnimationFrame(raf); tick();      // bar langsung penuh
    ov.classList.add('pl-ready'); try { go.focus({ preventScroll: true }); } catch (e) { }
  }
  go.addEventListener('click', enter);
  skip.addEventListener('click', enter);
  setTimeout(() => ov.classList.add('pl-canskip'), 6000);

  /* ---------- daftar aset ---------- */
  const enc = p => encodeURI(p);
  let cacheP = null;
  const openCache = () => cacheP || (cacheP = (window.caches ? caches.open(MEDIA).catch(() => null) : Promise.resolve(null)));
  let tierB = [];

  /* unduh satu berkas → simpan ke gudang 'pp-media'; kembalikan jumlah byte yang diterima */
  async function getOne(p, size, onBytes) {
    const u = enc(p), c = await openCache();
    try {
      if (c && await c.match(u, { ignoreSearch: true, ignoreVary: true })) { onBytes(size || 0); return; }   // sudah tersimpan
      const r = await fetch(u);
      if (!r.ok) { onBytes(size || 0); return; }
      const put = c && r.status === 200 ? c.put(u, r.clone()).catch(() => { }) : null;
      const rd = r.body && r.body.getReader ? r.body.getReader() : null;
      if (rd) { for (; ;) { const x = await rd.read(); if (x.done) break; onBytes(x.value.length); } }
      else { const b = await r.arrayBuffer(); onBytes(b.byteLength); }
      if (put) await put;
    } catch (e) { onBytes(size || 0); }      // gagal satu berkas tidak menghentikan yang lain
  }
  async function runQueue(list, conc, onBytes) {
    let i = 0;
    const worker = async () => { while (i < list.length) { const a = list[i++]; await getOne(a[0], a[1], onBytes); } };
    await Promise.all(Array.from({ length: conc }, worker));
  }
  function startBackground() {
    const cn = navigator.connection || {};
    if (cn.saveData || /^(slow-2g|2g|3g)$/.test(cn.effectiveType || '') || !tierB.length) return;
    const go2 = () => runQueue(tierB, 2, () => { });
    if (window.requestIdleCallback) requestIdleCallback(go2, { timeout: 4000 }); else setTimeout(go2, 1500);
  }

  (async function main() {
    const t0 = Date.now(), MINMS = 1200;
    let list = null;
    try { const r = await fetch('pp-assets.json', { cache: 'no-store' }); if (r.ok) list = await r.json(); } catch (e) { }
    if (!list) { await new Promise(ok => setTimeout(ok, 600)); ready(); return; }      // tanpa daftar: langsung siap

    const all = (list.assets || []).concat(list.bgm || []);
    const isA = p =>
      /^assets\/audio\/sfx\//.test(p) || p === 'assets/audio/bgm/bgm_main_theme.mp3' ||
      /^assets\/video\/tutor\/.+\.webm$/.test(p) ||
      /^assets\/img\/(boy\d?_|girl\d?_|hijab\d?_|guru_|logo\.png|bg_village\.svg)/.test(p);
    const A = all.filter(a => isA(a[0]));
    const rest = all.filter(a => !isA(a[0]));
    const rank = p => /^assets\/audio\//.test(p) ? 0 : /^assets\/video\//.test(p) ? 1 : /^assets\/img\//.test(p) ? 2 : 3;
    tierB = rest.slice().sort((x, y) => rank(x[0]) - rank(y[0]));

    const total = A.reduce((s, a) => s + (a[1] || 0), 0) || 1;
    let got = 0;
    await runQueue(A, 4, n => { got += n; target = Math.min(99, got / total * 100); });
    const wait = MINMS - (Date.now() - t0); if (wait > 0) await new Promise(ok => setTimeout(ok, wait));
    ready();
  })().catch(() => ready());
})();
