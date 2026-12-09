/* =========================================================
   Panduan Guru di Menu Utama — HANYA untuk akun guru.
   Video tutor transparan (assets/video/panduan_guru.webm) ditaruh di sel kosong paling akhir
   pada kisi menu (sebelah kartu terakhir), jadi tidak menimpa kartu/tombol/video lain.
   - Tidak putar otomatis (video lain di Menu Utama sudah putar otomatis): guru menekan tombol putar.
   - Saat diputar: video planning di samping dijeda, musik latar dikecilkan.
   - Setiap menu yang disebut tutor berdenyut: PPDenyut() dari js/denyut_guru.js (harus dimuat lebih dulu).
   Dimuat SETELAH rotasi.js (kartu Station Rotation) supaya membungkus PP.screens.menu paling luar.
   Posisi memakai CSS "order" (bukan urutan DOM) karena jsetup.js menyusun ulang kartu dengan appendChild.
   ========================================================= */
(function () {
  'use strict';
  if (!window.PP || !PP.screens || typeof PP.screens.menu !== 'function') return;
  const SRC = 'assets/video/panduan_guru.webm', POSTER = 'assets/video/panduan_guru.png';

  const st = document.createElement('style'); st.id = 'pg-css';
  st.textContent = `
.pg-cell{order:99;grid-column:span var(--pg-span,1);position:relative;min-width:0;min-height:0;overflow:hidden;display:flex;align-items:center;justify-content:center;
  background:linear-gradient(#a9dcff 0 56%,#7ccf5c 56% 100%);border:4px solid var(--line,#5e3716);border-radius:16px;
  box-shadow:inset 0 4px 0 rgba(255,255,255,.32),0 5px 0 var(--line,#5e3716)}
.pg-cell video{width:100%;height:100%;object-fit:contain;display:block;background:transparent}
.pg-tag{position:absolute;top:5px;right:6px;z-index:2;max-width:70%;padding:2px 9px;border-radius:999px;background:rgba(38,22,8,.78);color:#fff;
  font:800 .66rem/1.25 'Nunito',system-ui,sans-serif;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.pg-play{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);z-index:2;display:inline-flex;align-items:center;gap:6px;cursor:pointer;
  border:3px solid #5e3716;border-radius:999px;padding:5px 12px;background:#ffd54a;color:#3b2314;font:900 .82rem/1 'Nunito',system-ui,sans-serif;
  box-shadow:0 3px 0 #5e3716;transition:transform .12s}
.pg-play:hover{transform:translateX(-50%) scale(1.06)}
.pg-cell.pg-on .pg-play,.pg-cell.pg-on .pg-tag{display:none}
@media (max-aspect-ratio:1/1){.pg-cell{grid-column:1/-1;aspect-ratio:16/9}}
@media (max-height:499px) and (min-aspect-ratio:1/1){.pg-cell{display:none}}`;
  document.head.appendChild(st);

  const duck = on => { try { const A = window.PPAudio; if (A) { A.duck = on ? 0.25 : 1; A.emit && A.emit(); } } catch (e) { } };

  /* Lebar sel: 2 kolom bila baris terakhir kisi masih punya >= 2 sel kosong (hampir 16:9), selain itu 1 kolom.
     Layar potret: CSS membuatnya selebar satu baris penuh. */
  function fit(cell) {
    const g = cell.parentElement; if (!g) return;
    const cols = getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
    const n = Array.from(g.children).filter(el => el !== cell && el.classList.contains('menu-card') && el.offsetParent !== null).length;
    const free = cols - (n % cols || cols);
    cell.style.setProperty('--pg-span', free >= 2 ? 2 : 1);
  }

  function init(root) {
    const cell = root && root.querySelector && root.querySelector('.pg-cell'); if (!cell) return null;
    fit(cell); let rz = 0; const onRz = () => { clearTimeout(rz); rz = setTimeout(() => fit(cell), 150); };
    window.addEventListener('resize', onRz);
    const v = cell.querySelector('video'), btn = cell.querySelector('.pg-play');
    if (window.PPDenyut) PPDenyut(v);
    const start = () => {
      cell.classList.add('pg-on'); v.controls = true; v.muted = false;
      const o = document.querySelector('#hubVid video'); if (o) { try { o.pause(); } catch (e) { } }
      const p = v.play(); if (p && p.catch) p.catch(() => { v.muted = true; v.play().catch(() => { }); });
    };
    btn.addEventListener('click', start);
    v.addEventListener('play', () => duck(!v.muted));
    v.addEventListener('volumechange', () => { if (!v.paused) duck(!v.muted); });
    ['pause', 'ended'].forEach(e => v.addEventListener(e, () => duck(false)));
    return () => { window.removeEventListener('resize', onRz); clearTimeout(rz); try { v.pause(); } catch (e) { } duck(false); };
  }

  const base = PP.screens.menu;
  PP.screens.menu = function () {
    const r = base.apply(null, arguments);
    if (!r || typeof r.html !== 'string' || !PP.isTeacher || !PP.isTeacher()) return r;
    try {
      const t = document.createElement('template'); t.innerHTML = r.html;
      const g = t.content.querySelector('.menu-grid');
      if (g && !t.content.querySelector('.pg-cell')) {
        g.insertAdjacentHTML('beforeend',
          '<div class="pg-cell" data-view="panduan-guru"><span class="pg-tag">Panduan Guru</span>' +
          '<video playsinline preload="metadata" poster="' + POSTER + '" src="' + SRC + '" disablepictureinpicture controlslist="nodownload noremoteplayback" aria-label="Video panduan menu untuk guru"></video>' +
          '<button type="button" class="pg-play nosfx" aria-label="Putar video panduan guru">▶ Putar</button></div>');
        r.html = t.innerHTML;
        const m0 = r.mount, u0 = r.unmount; let stop = null;
        r.mount = function (root) { const o = m0 ? m0.apply(this, arguments) : undefined; try { stop = init(root); } catch (e) { console.warn('[panduan_guru]', e); } return o; };
        r.unmount = function () { try { if (stop) stop(); } catch (e) { } stop = null; return u0 ? u0.apply(this, arguments) : undefined; };
      }
    } catch (e) { console.warn('[panduan_guru]', e); }
    return r;
  };
})();
