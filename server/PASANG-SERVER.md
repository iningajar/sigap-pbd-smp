# Memasang server login SIGAP PBD SMP

Server ini menyimpan daftar akun (NIP dan kata sandi tersandi) di Google Sheets milik akun Google admin.
Kata sandi tidak pernah disimpan apa adanya.

1. Masuk ke Google dengan akun admin, buka https://script.google.com, klik **New project**.
2. Hapus isi editor, tempel seluruh isi `Code.gs`, beri nama proyek **SIGAP PBD SMP Login**, simpan.
3. Pilih fungsi **setup** di toolbar, klik **Run**, lalu izinkan akses (Advanced → Go to … → Allow).
   Spreadsheet **SIGAP PBD SMP - Akun** otomatis dibuat di Google Drive.
4. **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone** → **Deploy**.
   Salin alamat Web app (…/exec).
5. Isi alamat itu di `config.js`: `window.SIGAP_LOGIN_API = '…/exec';`
6. Buka `admin.html` (mis. https://iningajar.github.io/sigap-pbd-smp/admin.html), pasang NIP dan kata sandi admin
   (hanya sekali), lalu tambahkan akun pengguna.

Jika Code.gs diperbarui: Deploy → Manage deployments → ✏️ → Version: New version → Deploy (alamat tetap sama).

Catatan keamanan: login membatasi siapa yang dapat memakai aplikasi. Kode aplikasi tetap dapat dilihat di repositori publik.
