/* =========================================================
   PPTutor — video guru pemandu dengan latar TRANSPARAN (WebM alfa).
   Tampil mengambang di pojok kiri bawah, tidak menerima klik
   (pointer-events: none) sehingga tidak menutupi / mengganggu tombol aplikasi.

   URUTAN VIDEO (sesuai urutan unggah):
     tutor1 → layar pembuka (splash)
     tutor2, tutor3 → jendela "Masuk sebagai… Guru / Siswa"
     tutor4, tutor5, tutor6 → halaman isi nama / pendaftaran (profil siswa & guru)
   Ubah FLOW di bawah bila ingin mengatur ulang.
   Tiap kelompok diputar sekali per pemuatan halaman. Tombol "Lewati" tersedia.
   ========================================================= */
(function () {
  'use strict';
  const BASE = 'assets/video/tutor/';
  const FLOW = { splash: [1], role: [2, 3], profil: [4, 5, 6] };
  const src = n => BASE + 'tutor' + n + '.webm';
  const played = {};
  let box, vid, cur = null, queue = [], gen = 0, needUnmute = false, alphaChecked = false, alphaOk = true, deb = 0, last = null;

  const css = `
  #ppTutor{position:fixed;left:0;bottom:env(safe-area-inset-bottom,0px);z-index:80;width:min(100vw,calc(62vh*16/9),600px);aspect-ratio:16/9;pointer-events:none;opacity:0;transition:opacity .35s ease;}
  #ppTutor.on{opacity:1}
  #ppTutor video{width:100%;height:100%;object-fit:contain;display:block;background:transparent;pointer-events:none}
  #ppTutor button{position:absolute;left:8px;top:8px;pointer-events:auto;border:0;border-radius:999px;padding:5px 12px;font:700 12px/1 Nunito,system-ui,sans-serif;color:#fff;background:rgba(40,28,16,.72);cursor:pointer}
  #ppTutor button:hover{background:rgba(40,28,16,.9)}
  @media print{#ppTutor{display:none!important}}`;

  function build() {
    if (box) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    box = document.createElement('div'); box.id = 'ppTutor'; box.setAttribute('aria-hidden', 'true');
    vid = document.createElement('video');
    vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.preload = 'auto'; vid.disablePictureInPicture = true;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Lewati ✕'; b.setAttribute('aria-label', 'Lewati video tutor');
    b.onclick = () => stop();
    box.append(vid, b); document.body.appendChild(box);
    vid.addEventListener('ended', next);
    vid.addEventListener('error', next);
    vid.addEventListener('playing', () => { duck(!vid.muted); if (!alphaChecked) { alphaChecked = true; setTimeout(testAlpha, 300); } });
    vid.addEventListener('pause', () => duck(false));
    document.addEventListener('visibilitychange', () => { if (document.hidden) vid.pause(); else if (box.classList.contains('on')) vid.play().catch(() => { }); });
    const unlock = () => { if (needUnmute && vid && !vid.paused) { vid.muted = false; needUnmute = false; duck(true); } };
    ['pointerdown', 'keydown', 'touchstart'].forEach(e => document.addEventListener(e, unlock, { passive: true }));
  }

  /* kecilkan musik latar selama guru bicara (memakai mekanisme duck yang sama dengan PPVideo) */
  function duck(on) { try { const A = window.PPAudio; if (A) { A.duck = on ? 0.25 : 1; A.emit && A.emit(); } } catch (e) { } }

  /* uji: apakah peramban benar-benar mendukung transparansi WebM? Jika tidak (mis. Safari), sembunyikan agar tidak muncul kotak hitam. */
  function testAlpha() {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 8;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(vid, 0, 0, 8, 8);
      const d = x.getImageData(0, 0, 8, 8).data; let t = false;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { t = true; break; }
      if (!t) { alphaOk = false; stop(); }
    } catch (e) { }
  }

  function play() {
    const g = gen; vid.muted = false;
    const p = vid.play();
    if (p && p.catch) p.catch(() => { if (g !== gen) return; vid.muted = true; needUnmute = true; vid.play().catch(() => { }); });
  }
  function next() {
    if (!queue.length) return stop();
    const n = queue.shift();
    vid.src = src(n); box.classList.add('on'); play();
  }
  function stop() {
    gen++; queue = [];
    if (!box) return;
    box.classList.remove('on'); duck(false);
    try { vid.pause(); } catch (e) { }
  }
  function start(name) {
    if (!alphaOk || !FLOW[name] || played[name]) return;
    played[name] = true; build(); gen++;
    queue = FLOW[name].slice(); next();
  }

  /* tentukan layar aktif */
  function state() {
    if (document.querySelector('#modal:not([hidden]) .login-pilih')) return 'role';
    const s = document.body.dataset.screen;
    if (s === 'splash') return 'splash';
    if ((s === 'profil' || s === 'profil-guru') && !(window.PP && PP.registered && PP.registered())) return 'profil';
    return null;
  }
  function check() {
    const s = state();
    if (s === cur) return;
    const prev = cur; cur = s;
    stop();
    if (!s) return;
    if (s === 'splash' && prev === 'role') return;   // jendela dibatalkan: jangan ulang video pembuka
    start(s);
  }
  function schedule() { clearTimeout(deb); deb = setTimeout(check, 150); }

  function init() {
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-screen'] });
    const m = document.getElementById('modal');
    if (m) mo.observe(m, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.PPTutor = { stop };
})();
