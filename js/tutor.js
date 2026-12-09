/* =========================================================
   PPTutor — video guru pemandu dengan latar TRANSPARAN (WebM alfa).
   Tampil mengambang di pojok kiri bawah, tidak menerima klik
   (pointer-events: none) sehingga tidak menutupi / mengganggu tombol aplikasi.

   URUTAN VIDEO:
     tutor1 lalu tutor2 (berurutan)  → layar pembuka (splash)
     tutor3                          → jendela "Masuk sebagai… Guru / Siswa"
     SISWA (profil siswa)            → tutor8 (Lengkapi Data Diri) → tutor5 (pilih server) → tutor7 (Kode Ruangan) → tutor6 (Simpan & Lanjutkan)
     GURU  (profil guru)             → tutor4 (isi data diri) → tutor5 → tutor7 → tutor6
   tutor4 khusus guru (isinya sama dengan tutor8 yang khusus siswa).
   tutor3, tutor4, tutor7, tutor8 berukuran penuh (karakter + papan info + kaki utuh): lebih besar, tanpa penutup kaki.
   Ubah FLOW di bawah bila ingin mengatur ulang.
   Video diputar ulang setiap kali pengguna masuk/kembali ke layar tersebut (mis. lewat tombol Kembali). Tombol "Lewati" tersedia.
   ========================================================= */
(function () {
  'use strict';
  const BASE = 'assets/video/tutor/';
  const FLOW = { splash: [1, 2], role: [3], 'profil-siswa': [8, 5, 7, 6], 'profil-guru': [4, 5, 7, 6] };
  const WIDE = { 3: 1, 4: 1, 7: 1, 8: 1 }, RATIO_WIDE = 960 / 544;   // video berukuran penuh: karakter + papan info
  const src = n => BASE + 'tutor' + n + '.webm';
  const played = {};
  let box, vid, cur = null, queue = [], gen = 0, needUnmute = false, alphaChecked = false, alphaOk = true, curN = 1, deb = 0, last = null;

  /* Ukuran kecil & menyesuaikan layar: lebar kotak 190–360px (maks 26% lebar / 46% tinggi layar).
     Karakter di dalam video ada di tengah-kiri bingkai, jadi kotak digeser sedikit ke kiri agar karakter menempel di tepi.
     Di luar layar pembuka, kotak naik di atas dock bawah supaya tidak menutupi menu. */
  const css = `
  #ppTutor{--w:260px;position:fixed;left:0;top:0;z-index:80;width:var(--w);aspect-ratio:16/9;pointer-events:none;opacity:0;transition:opacity .35s ease;}
  #ppTutor.on{opacity:1}
  #a11yRead{z-index:90!important}   /* tombol suara tetap di atas video, jadi tidak pernah tertutup */
  #ppTutor video{width:100%;height:100%;object-fit:contain;display:block;background:transparent;pointer-events:none}
  #ppTutor button{z-index:3;position:absolute;left:61%;top:6px;pointer-events:auto;border:0;border-radius:999px;padding:5px 12px;font:700 12px/1 Nunito,system-ui,sans-serif;color:#fff;background:rgba(40,28,16,.72);cursor:pointer}
  #ppTutor button:hover{background:rgba(40,28,16,.9)}
  #ppTutor .snd{position:absolute;left:6px;top:-34px;pointer-events:none;border-radius:999px;padding:6px 12px;font:800 12px/1 Nunito,system-ui,sans-serif;color:#4a2d0a;background:#ffd84d;box-shadow:0 2px 0 #b8860b,0 4px 10px rgba(0,0,0,.25);white-space:nowrap;display:none;animation:ppSnd 1.1s ease-in-out infinite}
  #ppTutor.mute .snd{display:block}
  @keyframes ppSnd{50%{transform:translateY(-3px)}}
  @media print{#ppTutor{display:none!important}}`;

  function build() {
    if (box) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    box = document.createElement('div'); box.id = 'ppTutor'; box.setAttribute('aria-hidden', 'true');
    vid = document.createElement('video');
    vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.preload = 'auto'; vid.disablePictureInPicture = true;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Lewati ✕'; b.setAttribute('aria-label', 'Lewati video tutor');
    b.onclick = () => stop();
    const sn = document.createElement('span'); sn.className = 'snd'; sn.textContent = '🔊 Ketuk layar untuk suara';
    box.append(vid, b, sn); document.body.appendChild(box);
    vid.addEventListener('ended', next);
    vid.addEventListener('error', () => { try { console.warn('PPTutor: video gagal dimuat →', vid.currentSrc || vid.src); } catch (e) { } next(); });
    vid.addEventListener('playing', () => { duck(!vid.muted); if (!alphaChecked) { alphaChecked = true; setTimeout(testAlpha, 300); } setTimeout(prefetch, 1200); });
    vid.addEventListener('pause', () => duck(false));
    document.addEventListener('visibilitychange', () => { if (document.hidden) vid.pause(); else if (box.classList.contains('on')) vid.play().catch(() => { }); });
    /* Peramban melarang suara otomatis sebelum pengguna menyentuh layar. Kalau klip pembuka tadi terpaksa diputar TANPA suara,
       maka pada sentuhan pertama klip diulang dari awal dengan suara, supaya penjelasan guru tetap terdengar. */
    const unlock = () => {
      if (!needUnmute) return; needUnmute = false; vid.muted = false; hint(false);
      const idle = () => !document.querySelector('#modal:not([hidden])');
      if (cur === 'splash') setTimeout(() => { if (cur === 'splash' && state() === 'splash' && idle()) { stop(); start('splash'); } }, 120);
      else if (!vid.paused) duck(true);
    };
    ['pointerdown', 'mousedown', 'keydown', 'touchstart', 'touchend', 'click'].forEach(e => document.addEventListener(e, unlock, { passive: true, capture: true }));
  }


  /* Cari tempat kosong: video hanya tampil di area yang TIDAK ada tombol/kolom isian/kartu/menu.
     Coba ukuran besar dulu (maks 360px), lalu mengecil sampai 130px. Posisi: sudut kiri dulu, lalu kanan,
     lalu "berdiri" di atas tombol/menu yang ada. Kalau tidak ada tempat kosong, video tidak ditampilkan. */
  const OBST = '#hud,#dock,.sp-main,.sp-hello,.modal-card,.panel,button,input,select,textarea,a[href],label,[data-go]';
  function obstacles(W, H) {
    const out = [];
    document.querySelectorAll(OBST).forEach(el => {
      if (box && (el === box || box.contains(el))) return;
      if (el.id === 'a11yRead') return;               // tombol ini sudah di atas video (z-index), aman
      const r = el.getBoundingClientRect();
      if (r.width < 3 || r.height < 3 || r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.05) return;
      out.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
    });
    return out;
  }
  function place(n) {
    if (!box) return false;
    const wide = !!WIDE[n], ratio = wide ? RATIO_WIDE : 16 / 9;
    const W = window.innerWidth, H = window.innerHeight;
    /* LAYAR PEMBUKA: posisi SELALU sama — berdiri di tanah, mentok kiri-bawah. Tidak menghindari rintangan,
       karena teks sapaan ("Selamat datang kembali…") dan bilah status bisa muncul/hilang dan dulu membuat video naik & terpotong.
       Video tidak bisa diklik (pointer-events:none), jadi aman menimpa dekorasi. */
    if (cur === 'splash' && !wide) {
      const w = Math.round(Math.max(190, Math.min(0.26 * W, 0.46 * H, 360))), h = w / ratio;
      box.style.setProperty('--w', w + 'px'); box.style.width = w + 'px'; box.style.aspectRatio = String(ratio); box.classList.remove('wide');
      box.style.left = '0px'; box.style.top = Math.round(H - h) + 'px';
      const bt = box.querySelector('button'); if (bt) { bt.style.left = Math.round(0.61 * w) + 'px'; bt.style.top = '6px'; }
      return true;
    }
    const ob = obstacles(W, H), G = 6;
    const wMax = wide ? Math.max(220, Math.min(0.36 * W, 0.62 * H * ratio, 520)) : Math.max(190, Math.min(0.26 * W, 0.46 * H, 360));
    for (let w = wMax; w >= (wide ? 200 : 130); w *= 0.88) {
      const h = w / ratio, zl = wide ? 0 : 0.22 * w, zr = wide ? w : 0.70 * w;   // zona uji: video penuh = seluruh kotak; video biasa = tempat karakter berdiri
      const up = wide ? 34 : 0;                                        // ruang untuk tombol Lewati di atas kotak
      const xs = [0];                                                  // utama: mentok tepi kiri layar
      for (let k = 1; k <= 8; k++) xs.push(k * 0.25 * w);              // cadangan: geser ke kanan
      xs.push(W - w);                                                  // cadangan: mentok tepi kanan
      for (let k = 1; k <= 4; k++) xs.push(W - w - k * 0.25 * w);
      const free = (x, y) => !ob.some(o => !(x + zr + G <= o.l || x + zl - G >= o.r || y + h + G <= o.t || y - up - G >= o.b));
      let best = null;                                                 // pilih yang paling bawah (berdiri di tanah), lalu paling kiri
      for (const x of xs) {
        if (x < -1 || x + w > W + 1) continue;
        const ys = [H - h];
        ob.forEach(o => { if (o.r > x + zl - G && o.l < x + zr + G) { ys.push(o.t - h - G - 1); ys.push(o.b + G + 1); } });
        for (const y of ys) {
          if (y - up < 0 || y + h > H + 1) continue;
          if (free(x, y) && (!best || y > best.y + 0.5)) best = { x, y };
        }
      }
      if (best) {
        box.style.setProperty('--w', Math.round(w) + 'px');
        box.style.width = Math.round(w) + 'px'; box.style.aspectRatio = String(ratio); box.classList.toggle('wide', wide);
        box.style.left = Math.round(best.x) + 'px'; box.style.top = Math.round(best.y) + 'px';
        const bt = box.querySelector('button');
        if (bt) {
          if (wide) { bt.style.left = '6px'; bt.style.top = '-30px'; }
          else { bt.style.left = Math.max(zl, Math.min(0.61 * w, W - best.x - 88)) + 'px'; bt.style.top = '6px'; }
        }
        return true;
      }
    }
    return false;
  }

  /* Pramuat semua video tutor di latar belakang (satu per satu, setelah video pertama jalan) lewat fetch biasa,
     supaya tersimpan di cache (service worker) → klip berikutnya langsung main tanpa menunggu unduhan, dan tetap ada saat offline. */
  let prefetched = false;
  function prefetch() {
    if (prefetched) return; prefetched = true;
    try { if (navigator.connection && navigator.connection.saveData) return; } catch (e) { }
    (async () => { for (let n = 1; n <= 8; n++) { try { const r = await fetch(src(n)); await r.arrayBuffer(); } catch (e) { } } })();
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

  function hint(on) { if (box) box.classList.toggle('mute', !!on); }
  function play() {
    const g = gen; vid.muted = false;
    const p = vid.play();
    if (p && p.catch) p.catch(() => { if (g !== gen) return; vid.muted = true; needUnmute = true; hint(true); vid.play().catch(() => { }); });
    else hint(false);
  }
  function next() {
    while (queue.length) {
      const n = queue.shift();
      if (!place(n)) continue;                       // tidak muat di layar ini → lewati, lanjut video berikutnya
      curN = n; vid.src = src(n); box.classList.add('on'); play(); return;
    }
    stop();
  }
  function stop() {
    gen++; queue = [];
    if (!box) return;
    box.classList.remove('on', 'mute'); duck(false);
    try { vid.pause(); } catch (e) { }
  }
  function start(name) {
    if (!alphaOk || !FLOW[name]) return;
    build(); if (!FLOW[name].some(n => place(n))) return;            // tidak ada tempat kosong → jangan tampil
    gen++;
    queue = FLOW[name].slice(); next();
  }

  /* tentukan layar aktif */
  function state() {
    if (document.querySelector('#modal:not([hidden]) .login-pilih')) return 'role';
    const s = document.body.dataset.screen;
    if (s === 'splash') return 'splash';
    if ((s === 'profil' || s === 'profil-guru') && !(window.PP && PP.registered && PP.registered())) return s === 'profil' ? 'profil-siswa' : 'profil-guru';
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
  function schedule() { clearTimeout(deb); deb = setTimeout(check, 80); }

  function init() {
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-screen'] });
    const m = document.getElementById('modal');
    if (m) mo.observe(m, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    let rz = 0; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (box && box.classList.contains('on') && !place(curN)) stop(); }, 200); });
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.PPTutor = { stop };
})();
