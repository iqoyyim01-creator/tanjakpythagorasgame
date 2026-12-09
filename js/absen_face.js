/* =========================================================
   PPAbsenFace — Absen Face Scan (khusus guru), bagian dari fitur Absen Kehadiran.

   Cara kerja
   1) "Daftarkan Wajah": guru mengunggah / memotret foto tiap siswa. Aplikasi mengubah wajah menjadi
      data numerik (128 angka) + gambar mini 72px. FOTO ASLI TIDAK DISIMPAN.
   2) "Pindai Wajah": kamera membaca wajah di depan kamera, mencocokkannya dengan data terdaftar,
      lalu otomatis menandai siswa tersebut HADIR. Hasilnya ditulis ke penyimpanan absen yang sama
      dengan Absen Manual, sehingga langsung tersinkron (tidak perlu menekan tombol manual lagi).
   3) "Selesai": siswa yang belum terisi otomatis diisi ALPA (tidak hadir).
      Izin/Sakit yang sudah dicatat guru tidak pernah ditimpa.

   Privasi: data wajah HANYA di perangkat guru (IndexedDB 'pp_face_v1'), tidak dikirim ke server/Firebase.
   Mesin: face-api.js (@vladmandic/face-api, lisensi MIT) — dijalankan penuh di peramban, tanpa internet
   setelah file model termuat (lib/face-api.js + assets/models/).

   Ketelitian (agar konsisten & tidak salah nama):
   - jarak wajah ≤ 0.50 (lebih ketat dari bawaan 0.60)
   - kandidat terbaik harus unggul ≥ 0.04 dari kandidat kedua (menolak wajah yang mirip dua siswa)
   - wajah harus dikenali 3 kali beruntun sebelum dicatat hadir
   ========================================================= */
(function () {
  'use strict';
  const LIB = 'lib/face-api.js', MODELS = 'assets/models';
  const THRESH = 0.5, MARGIN = 0.04, NEED = 3, MAXDESC = 3;
  const ST = { H: 'Hadir', I: 'Izin', S: 'Sakit', A: 'Alpa' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

  /* ---------- penyimpanan lokal (IndexedDB) ---------- */
  const DB = 'pp_face_v1', STORE = 'faces';
  let dbp = null;
  const idb = () => dbp || (dbp = new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('IndexedDB tidak tersedia'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(STORE, mode); const r = fn(t.objectStore(STORE)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  const dbAll = () => tx('readonly', s => s.getAll());
  const dbPut = v => tx('readwrite', s => s.put(v));
  const dbDel = k => tx('readwrite', s => s.delete(k));

  /* ---------- muat pustaka + model (sekali) ---------- */
  let libP = null;
  const loadLib = () => libP || (libP = new Promise((res, rej) => {
    if (window.faceapi) return res();
    const s = document.createElement('script'); s.src = LIB; s.onload = res; s.onerror = () => rej(new Error('Pustaka pengenal wajah gagal dimuat.')); document.head.appendChild(s);
  }).then(async () => {
    const f = window.faceapi;
    try { await f.tf.setBackend('webgl'); } catch (e) { try { await f.tf.setBackend('cpu'); } catch (e2) { } }
    try { await f.tf.ready(); } catch (e) { }
    await f.nets.tinyFaceDetector.loadFromUri(MODELS);
    await f.nets.faceLandmark68Net.loadFromUri(MODELS);
    await f.nets.faceRecognitionNet.loadFromUri(MODELS);
  }).catch(e => { libP = null; throw e; }));

  const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); };
  let actx = null;
  const beep = () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; g.gain.value = 0.07; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.12); } catch (e) { } };

  /* ---------- foto → kanvas (menghormati rotasi EXIF, maks 900px) ---------- */
  async function fileToCanvas(file) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { bmp = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('File bukan gambar yang valid.')); i.src = URL.createObjectURL(file); }); }
    const w0 = bmp.width, h0 = bmp.height, sc = Math.min(1, 900 / Math.max(w0, h0));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w0 * sc)); c.height = Math.max(1, Math.round(h0 * sc));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  }
  async function detectOne(canvas) {
    const f = window.faceapi;
    const res = await f.detectAllFaces(canvas, new f.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.5 })).withFaceLandmarks().withFaceDescriptors();
    if (!res.length) throw new Error('Wajah tidak terdeteksi. Pakai foto lurus ke depan dengan cahaya cukup.');
    res.sort((a, b) => b.detection.box.area - a.detection.box.area);
    if (res.length > 1 && res[1].detection.box.area > res[0].detection.box.area * 0.35) throw new Error('Ada lebih dari satu wajah di foto.');
    const b = res[0].detection.box;
    if (b.width < 90 && b.width < canvas.width * 0.12) throw new Error('Wajah terlalu kecil di foto. Dekatkan kamera.');
    return res[0];
  }
  function thumbOf(canvas, box) {
    const m = box.width * 0.35, x = Math.max(0, box.x - m), y = Math.max(0, box.y - m);
    const s = Math.max(8, Math.min(canvas.width - x, canvas.height - y, box.width + 2 * m));
    const t = document.createElement('canvas'); t.width = t.height = 72;
    t.getContext('2d').drawImage(canvas, x, y, s, s, 0, 0, 72, 72);
    return t.toDataURL('image/jpeg', 0.7);
  }

  /* =========================================================
     mount(host, api) → { refresh, destroy }
     api: guru(), kelas(), room(), date(), siswa(), rec(), mark(id,v), markMany(obj), toast(m), confirm(m,ok,cb)
     ========================================================= */
  function mount(host, api) {
    let sub = 'scan', gen = 0, stream = null, facing = 'user', faces = {}, facesKey = '', busy = false;
    let video = null, canvas = null, hits = {}, via = new Set(), warned = {}, pendingId = null, rosterSig = '';
    const keyOf = id => api.room() + '|' + api.kelas() + '|' + id;
    const $ = (s, r) => (r || host).querySelector(s);

    async function loadFaces() {
      const k = api.room() + '|' + api.kelas(); facesKey = k; faces = {};
      if (!api.kelas()) return;
      try { (await dbAll() || []).forEach(r => { if (r.key.indexOf(k + '|') === 0) faces[r.id] = r; }); }
      catch (e) { msg('Penyimpanan wajah di perangkat ini tidak tersedia.', true); }
    }
    const enrolled = () => api.siswa().filter(s => faces[s.id] && faces[s.id].descs && faces[s.id].descs.length);

    /* ---------- kerangka ---------- */
    function shell() {
      host.innerHTML = `<div class="fc">
        <div class="fc-sub" role="tablist"><button class="fc-st ${sub === 'scan' ? 'on' : ''}" data-sub="scan" role="tab" aria-selected="${sub === 'scan'}">📷 Pindai Wajah</button><button class="fc-st ${sub === 'daftar' ? 'on' : ''}" data-sub="daftar" role="tab" aria-selected="${sub === 'daftar'}">🧑‍🎓 Daftarkan Wajah</button></div>
        <p class="fc-msg small" id="fcMsg" aria-live="polite" hidden></p>
        <div id="fcBody"></div>
        <p class="fc-priv small">🔒 Data wajah disimpan <b>hanya di perangkat guru ini</b> (bukan foto asli, tidak dikirim ke server). Pastikan sekolah dan orang tua/wali siswa menyetujui penggunaan pemindaian wajah.</p>
      </div>`;
    }
    function msg(t, bad) { const m = $('#fcMsg'); if (!m) return; m.hidden = !t; m.textContent = t || ''; m.classList.toggle('bad', !!bad); }

    /* ---------- tampilan: DAFTAR ---------- */
    function renderDaftar() {
      stopCam();
      const body = $('#fcBody'); if (!body) return;
      if (!api.kelas()) { body.innerHTML = '<p class="small" style="text-align:center">Pilih kelas SMP dulu.</p>'; return; }
      const sis = api.siswa();
      if (!sis.length) { body.innerHTML = '<p class="small" style="text-align:center">Daftar siswa kelas ini masih kosong. Tambahkan nama di <b>Absen Manual</b> (atau impor dari pemain) lebih dulu.</p>'; return; }
      rosterSig = sis.map(x => x.id + x.nama).join('|');
      const n = enrolled().length;
      body.innerHTML = `<div class="fc-tip"><b>${n}/${sis.length}</b> siswa sudah terdaftar wajahnya. Foto lurus ke depan, cahaya cukup, <b>satu wajah</b> per foto. Tambah 2–3 foto (ekspresi/sudut sedikit berbeda) agar pengenalan lebih konsisten.</div>
        <div class="row"><button class="btn sm blue" id="fcBulk">🖼️ Unggah banyak foto</button></div>
        <p class="small" style="margin:2px 0 6px">Unggah banyak: beri <b>nama file = nama siswa</b> (mis. <i>Budi Santoso.jpg</i>) supaya dicocokkan otomatis.</p>
        <div class="ab-list scrollbox fc-list" id="fcList">${sis.map(s => { const r = faces[s.id], c = r && r.descs ? r.descs.length : 0; return `<div class="fc-row" data-id="${s.id}"><span class="fc-th">${r && r.thumb ? `<img alt="" src="${r.thumb}">` : '<i>?</i>'}</span><span class="fc-nm">${esc(s.nama)}<small>${c ? '✓ ' + c + ' foto terdaftar' : 'Belum ada wajah'}</small></span><span class="fc-acts"><button class="btn sm" data-cam="${s.id}" aria-label="Ambil foto ${esc(s.nama)}">📷</button><button class="btn sm" data-up="${s.id}" aria-label="Unggah foto ${esc(s.nama)}">🖼️</button>${c ? `<button class="btn sm red" data-rm="${s.id}" aria-label="Hapus wajah ${esc(s.nama)}">🗑️</button>` : ''}</span></div>`; }).join('')}</div>
        <input type="file" accept="image/*" capture="user" id="fcInCam" hidden><input type="file" accept="image/*" id="fcInUp" hidden><input type="file" accept="image/*" multiple id="fcInBulk" hidden>`;
    }

    async function ensureModels() {
      msg('Memuat mesin pengenal wajah… (pertama kali butuh beberapa detik)');
      try { await loadLib(); msg(''); return true; } catch (e) { msg(e.message || 'Gagal memuat model wajah.', true); return false; }
    }
    async function enrollFile(sis, file) {
      const c = await fileToCanvas(file), r = await detectOne(c);
      const old = faces[sis.id], descs = ((old && old.descs) || []).concat([Array.from(r.descriptor)]).slice(-MAXDESC);
      const rec = { key: keyOf(sis.id), id: sis.id, kelas: api.kelas(), nama: sis.nama, descs, thumb: thumbOf(c, r.detection.box), t: Date.now() };
      await dbPut(rec); faces[sis.id] = rec;
    }
    async function onFiles(files, forId) {
      if (busy || !files.length) return; busy = true;
      try {
        if (!(await ensureModels())) return;
        const sis = api.siswa(); let ok = 0; const bad = [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i]; msg('Memproses foto ' + (i + 1) + ' dari ' + files.length + '…');
          let s = forId ? sis.find(x => x.id === forId) : matchName(sis, f.name);
          if (!s) { bad.push(f.name + ' (nama tidak cocok)'); continue; }
          try { await enrollFile(s, f); ok++; } catch (e) { bad.push(s.nama + ': ' + (e.message || 'gagal')); }
        }
        msg(ok ? '✓ ' + ok + ' wajah tersimpan.' + (bad.length ? ' Gagal: ' + bad.slice(0, 4).join('; ') + (bad.length > 4 ? ' …' : '') : '') : (bad[0] || 'Tidak ada foto yang diproses.'), !ok);
        renderDaftar();
      } finally { busy = false; }
    }
    function matchName(sis, fn) {
      const n = norm(String(fn).replace(/\.[^.]+$/, '').replace(/[\s_-]*\(?\d+\)?\s*$/, '')); if (!n) return null;
      let c = sis.filter(s => norm(s.nama) === n);
      if (c.length !== 1) c = n.length >= 4 ? sis.filter(s => { const m = norm(s.nama); return m.indexOf(n) === 0 || n.indexOf(m) === 0 || m.indexOf(n) >= 0; }) : [];
      return c.length === 1 ? c[0] : null;
    }

    /* ---------- tampilan: PINDAI ---------- */
    function renderScan() {
      const body = $('#fcBody'); if (!body) return;
      if (!api.kelas()) { body.innerHTML = '<p class="small" style="text-align:center">Pilih kelas SMP dulu.</p>'; return; }
      const sis = api.siswa();
      if (!sis.length) { body.innerHTML = '<p class="small" style="text-align:center">Daftar siswa kelas ini masih kosong. Tambahkan di <b>Absen Manual</b> lebih dulu.</p>'; return; }
      body.innerHTML = `${enrolled().length ? '' : '<div class="fc-tip warn">Belum ada wajah terdaftar untuk kelas ini. Buka tab <b>Daftarkan Wajah</b> dulu.</div>'}
        <div class="fc-stage" id="fcStage"><video id="fcVid" playsinline muted></video><canvas id="fcCan"></canvas><div class="fc-idle" id="fcIdle"><span>📷</span>Kamera belum aktif</div></div>
        <div class="row center fc-ctl"><button class="btn green" id="fcStart">▶ Mulai Kamera</button><button class="btn sm" id="fcFlip">🔄 Balik Kamera</button><button class="btn sm" id="fcStop">⏹ Stop</button></div>
        <div class="ab-sum" id="fcSum"></div>
        <div class="row center"><button class="btn gold" id="fcFinish">✅ Selesai · Isi yang belum hadir = Alpa</button></div>
        <div class="ab-list scrollbox fc-list" id="fcList"></div>`;
      video = $('#fcVid'); canvas = $('#fcCan');
      renderList();
    }
    function renderList() {
      const L = $('#fcList'); if (!L || sub !== 'scan') return;
      const sis = api.siswa(), r = api.rec();
      const c = { H: 0, I: 0, S: 0, A: 0, N: 0 }; sis.forEach(s => { const v = r[s.id]; if (c[v] !== undefined) c[v]++; else c.N++; });
      const S = $('#fcSum'); if (S) S.innerHTML = `<span class="pill ok">Hadir ${c.H}/${sis.length}</span><span class="pill">Izin ${c.I}</span><span class="pill">Sakit ${c.S}</span><span class="pill no">Alpa ${c.A}</span><span class="pill">Belum ${c.N}</span>`;
      const html = sis.map(s => { const v = r[s.id], f = faces[s.id], has = f && f.descs && f.descs.length; return `<div class="fc-row ${v || ''}"><span class="fc-th">${f && f.thumb ? `<img alt="" src="${f.thumb}">` : '<i>?</i>'}</span><span class="fc-nm">${esc(s.nama)}${has ? '' : '<small>⚠ wajah belum terdaftar</small>'}</span><span class="fc-chip ${v || 'N'}">${v ? ST[v] : 'Belum'}${v === 'H' && via.has(s.id) ? ' · wajah' : ''}</span></div>`; }).join('');
      if (L.dataset.h !== html) { L.dataset.h = html; L.innerHTML = html; }
    }

    /* ---------- kamera ---------- */
    function stopCam() {
      gen++; hits = {};
      if (stream) { stream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } }); stream = null; }
      if (video) { try { video.pause(); video.srcObject = null; } catch (e) { } }
      if (canvas) { const x = canvas.getContext('2d'); x && x.clearRect(0, 0, canvas.width, canvas.height); }
      const idle = $('#fcIdle'); if (idle) idle.hidden = false;
    }
    async function startCam() {
      if (!api.kelas() || !video) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return msg('Kamera hanya bisa dipakai lewat alamat HTTPS (aman).', true);
      if (!enrolled().length) return msg('Belum ada wajah terdaftar. Buka tab Daftarkan Wajah dulu.', true);
      stopCam();
      if (!(await ensureModels())) return;
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
      catch (e) { return msg(e && e.name === 'NotAllowedError' ? 'Izin kamera ditolak. Izinkan kamera pada pengaturan peramban lalu coba lagi.' : (e && e.name === 'NotFoundError' ? 'Kamera tidak ditemukan di perangkat ini.' : 'Kamera tidak dapat dibuka: ' + (e && e.message || e)), true); }
      video.srcObject = stream; video.style.transform = facing === 'user' ? 'scaleX(-1)' : 'none';
      try { await video.play(); } catch (e) { }
      await new Promise(r => { if (video.videoWidth) r(); else video.onloadedmetadata = () => r(); });
      canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      const st = $('#fcStage'), ratio = video.videoWidth / video.videoHeight;
      st.style.aspectRatio = String(ratio); st.style.maxWidth = 'calc(52vh * ' + ratio.toFixed(3) + ')';
      const idle = $('#fcIdle'); if (idle) idle.hidden = true;
      msg('Arahkan wajah siswa ke kamera, tahan sebentar sampai kotak hijau muncul.');
      hits = {}; const g = ++gen; loop(g);
    }
    async function loop(g) {
      if (g !== gen || !stream) return;
      const t0 = performance.now();
      try {
        const f = window.faceapi;
        const dets = await f.detectAllFaces(video, new f.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 })).withFaceLandmarks().withFaceDescriptors();
        if (g !== gen) return;
        handle(dets);
      } catch (e) { console.error(e); }
      setTimeout(() => loop(g), Math.max(60, 240 - (performance.now() - t0)));
    }
    function classify(desc) {
      const cand = [];
      enrolled().forEach(s => { let d = 9; faces[s.id].descs.forEach(x => { const v = dist(desc, x); if (v < d) d = v; }); cand.push({ s, d }); });
      cand.sort((a, b) => a.d - b.d);
      if (!cand.length || cand[0].d > THRESH) return null;
      if (cand[1] && cand[1].d - cand[0].d < MARGIN) return null;   // terlalu mirip dengan siswa lain → jangan menebak
      return cand[0];
    }
    function handle(dets) {
      const W = canvas.width, H = canvas.height, ctx = canvas.getContext('2d'), mir = facing === 'user';
      ctx.clearRect(0, 0, W, H);
      const fs = Math.max(14, Math.round(W / 38)); ctx.font = '800 ' + fs + 'px Nunito, system-ui, sans-serif'; ctx.lineWidth = Math.max(3, W / 300);
      const best = {}, out = [];
      dets.forEach(d => { const m = classify(d.descriptor); out.push({ d, m }); if (m && (!best[m.s.id] || m.d < best[m.s.id].d)) best[m.s.id] = m; });
      const now = new Set(Object.keys(best));
      Object.keys(hits).forEach(id => { if (!now.has(id)) hits[id] = 0; });
      now.forEach(id => { hits[id] = (hits[id] || 0) + 1; });
      out.forEach(o => {
        const b = o.d.detection.box, x = mir ? W - (b.x + b.width) : b.x, ok = o.m && best[o.m.s.id] === o.m;
        const col = ok ? '#2ecc40' : '#e5484d'; ctx.strokeStyle = col; ctx.strokeRect(x, b.y, b.width, b.height);
        const label = ok ? o.m.s.nama + (hits[o.m.s.id] < NEED ? ' …' : ' ✓') : 'Tidak dikenal';
        const tw = ctx.measureText(label).width + 12, ty = Math.max(0, b.y - fs - 8);
        ctx.fillStyle = col; ctx.fillRect(x, ty, tw, fs + 8); ctx.fillStyle = '#fff'; ctx.fillText(label, x + 6, ty + fs);
        if (ok && hits[o.m.s.id] >= NEED) confirm(o.m.s);
      });
    }
    function confirm(s) {
      const v = api.rec()[s.id];
      if (v === 'H') return;
      if (v === 'I' || v === 'S') { if (!warned[s.id]) { warned[s.id] = 1; api.toast(s.nama + ' terdeteksi, tetapi tercatat ' + ST[v] + ' (tidak diubah).'); } return; }
      api.mark(s.id, 'H'); via.add(s.id); beep(); api.toast('✓ ' + s.nama + ' hadir'); renderList();
    }
    function finish() {
      const r = api.rec(), sis = api.siswa(), blank = sis.filter(s => !r[s.id]);
      if (!blank.length) { api.toast('Semua siswa sudah terisi.'); stopCam(); return; }
      const noFace = blank.filter(s => !(faces[s.id] && faces[s.id].descs && faces[s.id].descs.length)).length;
      api.confirm(blank.length + ' siswa belum terdeteksi hadir akan diisi ALPA (tidak hadir). Izin/Sakit yang sudah ada tidak diubah.' + (noFace ? ' Catatan: ' + noFace + ' di antaranya belum terdaftar wajahnya, jadi cek lagi di Absen Manual.' : '') + ' Lanjutkan?', 'Ya, isi Alpa', () => {
        const o = {}; blank.forEach(s => { o[s.id] = 'A'; }); api.markMany(o); stopCam(); renderList(); msg('Selesai. Hasil sudah tersinkron ke Absen Manual.'); api.toast('Absen face scan selesai.');
      });
    }

    /* ---------- interaksi ---------- */
    host.addEventListener('click', e => {
      const t = e.target.closest('button'); if (!t || !host.contains(t)) return;
      if (t.dataset.sub) { if (sub === t.dataset.sub) return; sub = t.dataset.sub; stopCam(); msg(''); shell(); sub === 'scan' ? renderScan() : renderDaftar(); return; }
      if (t.id === 'fcStart') return void startCam();
      if (t.id === 'fcStop') { stopCam(); msg(''); return; }
      if (t.id === 'fcFlip') { facing = facing === 'user' ? 'environment' : 'user'; if (stream) startCam(); return; }
      if (t.id === 'fcFinish') return void finish();
      if (t.id === 'fcBulk') return void $('#fcInBulk').click();
      if (t.dataset.cam) { pendingId = t.dataset.cam; return void $('#fcInCam').click(); }
      if (t.dataset.up) { pendingId = t.dataset.up; return void $('#fcInUp').click(); }
      if (t.dataset.rm) { const id = t.dataset.rm, s = api.siswa().find(x => x.id === id); api.confirm('Hapus data wajah ' + (s ? s.nama : '') + '?', 'Ya, hapus', async () => { try { await dbDel(keyOf(id)); } catch (er) { } delete faces[id]; renderDaftar(); }); }
    });
    host.addEventListener('change', e => {
      const i = e.target; if (!i || i.type !== 'file') return;
      const files = Array.from(i.files || []); i.value = '';
      if (i.id === 'fcInBulk') onFiles(files, null); else onFiles(files.slice(0, 1), pendingId);
    });

    async function init() { shell(); await loadFaces(); renderScan(); }
    init();

    return {
      refresh() {
        const k = api.room() + '|' + api.kelas();
        if (k !== facesKey) { stopCam(); loadFaces().then(() => { sub === 'scan' ? renderScan() : renderDaftar(); }); return; }
        if (sub === 'scan') renderList(); else if (!busy) { const sig = api.siswa().map(x => x.id + x.nama).join('|'); if (sig !== rosterSig) { rosterSig = sig; renderDaftar(); } }
      },
      destroy() { stopCam(); }
    };
  }

  /* Panaskan pustaka + model sejak menu Absen dibuka (guru masih memilih kartu), jadi Face Scan langsung siap saat diklik. */
  const warm = () => { try { loadLib().catch(() => { }); } catch (e) { } };
  try {
    new MutationObserver(() => { if (document.body.dataset.screen === 'absen') setTimeout(warm, 400); })
      .observe(document.body, { attributes: true, attributeFilter: ['data-screen'] });
  } catch (e) { }
  window.PPAbsenFace = { mount, warm };
})();
