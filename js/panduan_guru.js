/* =========================================================
   Panduan Guru di Menu Utama — HANYA untuk akun guru.
   Video tutor transparan (assets/video/panduan_guru.webm) berdiri di kolom kanan Menu Utama,
   TANPA kotak/latar apa pun (hanya karakter + ikon di atas pemandangan aplikasi).
   - Otomatis mulai begitu guru masuk Menu Utama. Bila peramban menolak suara otomatis,
     video tetap jalan tanpa suara dan suaranya menyala pada sentuhan/klik pertama.
   - Saat diputar: video planning di samping dijeda (lanjut lagi setelah tutor selesai), musik latar dikecilkan.
   - Menu yang disebut tutor berdenyut: PPDenyut() dari js/denyut_guru.js (harus dimuat lebih dulu).
   - Tombol kecil: jeda/lanjut/ulangi dan suara.
   Hanya tampil di layar lebar (landscape); di HP/potret disembunyikan agar menu tidak sempit (lihat css/menu_ringkas.css).
   Dimuat SETELAH rotasi.js supaya membungkus PP.screens.menu paling luar.
   ========================================================= */
(function () {
  'use strict';
  if (!window.PP || !PP.screens || typeof PP.screens.menu !== 'function') return;
  const SRC = 'assets/video/panduan_guru.webm', POSTER = 'assets/video/panduan_guru.png';

  const st = document.createElement('style'); st.id = 'pg-css';
  st.textContent = `
.pg-cell{display:none;position:relative;min-width:0;min-height:0;pointer-events:none}
.pg-cell video{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:transparent;pointer-events:none}
.pg-btns{position:absolute;top:2px;left:2px;display:flex;gap:5px;z-index:2;pointer-events:auto}
.pg-btns button{width:28px;height:28px;padding:0;border-radius:50%;border:2px solid #5e3716;background:#fff3d0;color:#3b2314;font:900 13px/1 'Nunito',system-ui,sans-serif;
  cursor:pointer;box-shadow:0 2px 0 #5e3716;display:grid;place-items:center;opacity:.85}
.pg-btns button:hover{opacity:1}
.pg-cell.pg-needsound .pg-m{background:#ffd54a;animation:pgPulse 1s ease-in-out infinite}
@keyframes pgPulse{50%{transform:scale(1.15)}}`;
  document.head.appendChild(st);

  const duck = on => { try { const A = window.PPAudio; if (A) { A.duck = on ? 0.25 : 1; A.emit && A.emit(); } } catch (e) { } };
  const other = () => document.querySelector('#hubVid video');

  function init(root) {
    const cell = root && root.querySelector && root.querySelector('.pg-cell'); if (!cell) return null;
    const v = cell.querySelector('video'), bP = cell.querySelector('.pg-p'), bM = cell.querySelector('.pg-m');
    if (window.PPDenyut) PPDenyut(v);
    let needSound = false, dead = false;
    const sync = () => {
      bP.textContent = v.ended ? '↻' : v.paused ? '▶' : '❚❚';
      bP.setAttribute('aria-label', v.ended ? 'Ulangi video' : v.paused ? 'Putar video' : 'Jeda video');
      bM.textContent = v.muted ? '🔇' : '🔊'; bM.setAttribute('aria-label', v.muted ? 'Nyalakan suara' : 'Matikan suara');
      cell.classList.toggle('pg-needsound', needSound && v.muted);
    };
    const kickOther = () => { const o = other(); if (o && !o.paused) { try { o.pause(); } catch (e) { } } };
    v.addEventListener('playing', () => { kickOther(); duck(!v.muted); sync(); });
    v.addEventListener('pause', () => { duck(false); sync(); });
    v.addEventListener('ended', () => { duck(false); sync(); const o = other(); if (o) o.play().catch(() => { }); });
    v.addEventListener('volumechange', () => { if (!v.paused) duck(!v.muted); sync(); });
    const o0 = other(); if (o0) o0.addEventListener('play', () => { if (!v.paused && !v.ended) { try { o0.pause(); } catch (e) { } } });

    bP.onclick = () => { if (v.ended) { v.currentTime = 0; v.play().catch(() => { }); } else if (v.paused) v.play().catch(() => { }); else v.pause(); };
    bM.onclick = () => { v.muted = !v.muted; needSound = false; sync(); };
    const unlock = () => { if (needSound && v.muted) { v.muted = false; needSound = false; sync(); } };
    ['pointerdown', 'keydown', 'touchstart'].forEach(e => document.addEventListener(e, unlock, { passive: true }));

    /* mulai otomatis: coba dengan suara; ditolak → tanpa suara dulu */
    v.muted = false;
    const pr = v.play();
    if (pr && pr.catch) pr.catch(() => { if (dead) return; v.muted = true; needSound = true; v.play().catch(() => { }); sync(); });
    sync();
    return () => {
      dead = true; ['pointerdown', 'keydown', 'touchstart'].forEach(e => document.removeEventListener(e, unlock));
      try { v.pause(); } catch (e) { } duck(false);
    };
  }

  const base = PP.screens.menu;
  PP.screens.menu = function () {
    const r = base.apply(null, arguments);
    if (!r || typeof r.html !== 'string' || !PP.isTeacher || !PP.isTeacher()) return r;
    try {
      const t = document.createElement('template'); t.innerHTML = r.html;
      const hub = t.content.querySelector('.hub');
      if (hub && !t.content.querySelector('.pg-cell')) {
        hub.classList.add('pg-has');
        hub.insertAdjacentHTML('beforeend',
          '<div class="pg-cell" data-view="panduan-guru">' +
          '<video playsinline preload="auto" poster="' + POSTER + '" src="' + SRC + '" disablepictureinpicture aria-label="Video panduan menu untuk guru"></video>' +
          '<div class="pg-btns"><button type="button" class="pg-p nosfx" aria-label="Jeda video">❚❚</button><button type="button" class="pg-m nosfx" aria-label="Matikan suara">🔊</button></div></div>');
        r.html = t.innerHTML;
        const m0 = r.mount, u0 = r.unmount; let stop = null;
        r.mount = function (root) { const o = m0 ? m0.apply(this, arguments) : undefined; try { stop = init(root); } catch (e) { console.warn('[panduan_guru]', e); } return o; };
        r.unmount = function () { try { if (stop) stop(); } catch (e) { } stop = null; return u0 ? u0.apply(this, arguments) : undefined; };
      }
    } catch (e) { console.warn('[panduan_guru]', e); }
    return r;
  };
})();
