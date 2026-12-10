"""Menyamakan ukuran file di pp-assets.json dengan file asli, lalu menaikkan nomor versi.
Jalankan dari folder utama proyek SETIAP kali kamu mengganti isi file di folder assets/ (nama file tetap sama):
    python tools_syncsizes.py
Aplikasi memakai ukuran ini untuk mengetahui file mana yang sudah berubah, sehingga salinan lama di
perangkat siswa otomatis diganti. Daftar file (core/assets/bgm/cdn) TIDAK diubah; hanya ukuran dan versi."""
import os, json
F = 'pp-assets.json'
j = json.load(open(F, encoding='utf-8'))
ubah, hilang = [], []
for key in ('assets', 'bgm'):
    for a in j.get(key, []):
        if not os.path.exists(a[0]):
            hilang.append(a[0]); continue
        n = os.path.getsize(a[0])
        if n != a[1]:
            ubah.append((a[0], a[1], n)); a[1] = n
if ubah:
    j['v'] = int(j.get('v', 0)) + 1
    json.dump(j, open(F, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
for x in ubah: print('diperbarui:', x[0], x[1], '->', x[2])
for x in hilang: print('PERINGATAN: ada di daftar tetapi file tidak ditemukan:', x)
print('Selesai. File berubah:', len(ubah), '| versi sekarang:', j.get('v'), '| upload pp-assets.json ke repo.' if ubah else '| tidak ada perubahan.')
