/**
 * SIGAP PBD SMP — server login (Google Apps Script).
 * Data disimpan di Google Drive akun yang memasang skrip ini, dalam spreadsheet "SIGAP PBD SMP - Akun":
 *   - Akun : daftar pengguna (NIP, nama, peran, sekolah, kata sandi tersandi, status, catatan masuk)
 *   - Log  : riwayat masuk (berhasil/gagal) untuk memantau penggunaan
 * Kata sandi tidak pernah disimpan apa adanya, hanya sidik jarinya (SHA-256 + garam).
 * Cara pasang: lihat PASANG-SERVER.md. Jalankan setup() sekali, lalu Deploy sebagai Web app
 * (Execute as: Me, Who has access: Anyone).
 */

var TZ = 'Asia/Jakarta';
var HARI_SESI = 7;          // lama login tersimpan di perangkat
var BATAS_GAGAL = 5;        // salah kata sandi berturut-turut sebelum dikunci sementara
var MENIT_KUNCI = 15;

function setup() {
  var P = PropertiesService.getScriptProperties();
  if (!P.getProperty('SHEET_ID')) {
    var ss = SpreadsheetApp.create('SIGAP PBD SMP - Akun');
    var sh = ss.getSheets()[0]; sh.setName('Akun');
    sh.appendRow(['nip', 'nama', 'peran', 'npsn', 'sekolah', 'sandiHash', 'aktif', 'dibuat', 'terakhirMasuk', 'jumlahMasuk']);
    ss.insertSheet('Log').appendRow(['waktu', 'nip', 'aksi', 'hasil', 'keterangan']);
    P.setProperty('SHEET_ID', ss.getId());
  }
  if (!P.getProperty('GARAM')) P.setProperty('GARAM', Utilities.getUuid());
  if (!P.getProperty('RAHASIA')) P.setProperty('RAHASIA', Utilities.getUuid() + Utilities.getUuid());
  Logger.log('Siap. Spreadsheet: https://docs.google.com/spreadsheets/d/' + P.getProperty('SHEET_ID'));
}

/* ---------- dasar ---------- */
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function sheet_(n) { return SpreadsheetApp.openById(prop_('SHEET_ID')).getSheetByName(n); }
function rows_(n) { var v = sheet_(n).getDataRange().getValues(); var h = v.shift(); return v.map(function (r, i) { var o = { _row: i + 2 }; h.forEach(function (k, j) { var x = r[j]; o[k] = x instanceof Date ? Utilities.formatDate(x, TZ, "yyyy-MM-dd HH:mm") : String(x == null ? '' : x); }); return o; }); }
function now_() { return "'" + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function hex_(b) { return b.map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join(''); }
function sha_(t) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8)); }
function hashSandi_(nip, s) { return sha_(prop_('GARAM') + ':' + nip + ':' + s); }
function nip_(x) { x = String(x || '').replace(/\s+/g, ''); if (!/^[0-9A-Za-z.\-]{4,30}$/.test(x)) throw new Error('NIP tidak valid.'); return x; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function log_(nip, aksi, hasil, ket) { try { sheet_('Log').appendRow([now_(), "'" + nip, aksi, hasil, ket || '']); } catch (e) {} }

/* token tanpa penyimpanan: nip|kedaluwarsa|tanda HMAC */
function tanda_(s) { return hex_(Utilities.computeHmacSha256Signature(s, prop_('RAHASIA'))).slice(0, 32); }
function buatToken_(nip, jenis) { var exp = Date.now() + HARI_SESI * 864e5; var isi = jenis + '|' + nip + '|' + exp; return Utilities.base64EncodeWebSafe(isi + '|' + tanda_(isi)); }
function bacaToken_(t, jenis) {
  try {
    var p = Utilities.newBlob(Utilities.base64DecodeWebSafe(String(t || ''))).getDataAsString().split('|');
    if (p.length !== 4 || p[0] !== jenis) return null;
    if (tanda_(p[0] + '|' + p[1] + '|' + p[2]) !== p[3]) return null;
    if (Date.now() > +p[2]) return null;
    return p[1];
  } catch (e) { return null; }
}

/* kunci sementara setelah salah kata sandi berulang */
function cekKunci_(kunci) { var c = CacheService.getScriptCache(); if (+(c.get('gagal_' + kunci) || 0) >= BATAS_GAGAL) throw new Error('Terlalu banyak percobaan. Coba lagi ' + MENIT_KUNCI + ' menit lagi.'); }
function catatGagal_(kunci) { var c = CacheService.getScriptCache(); c.put('gagal_' + kunci, String(+(c.get('gagal_' + kunci) || 0) + 1), MENIT_KUNCI * 60); }
function hapusGagal_(kunci) { CacheService.getScriptCache().remove('gagal_' + kunci); }

function sandiAcak_() { var h = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', s = ''; var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Date.now()); for (var i = 0; i < 8; i++) s += h.charAt((b[i] & 255) % h.length); return s; }
function akun_(nip) { return rows_('Akun').filter(function (r) { return r.nip === nip; })[0]; }
function publik_(r) { return { nip: r.nip, nama: r.nama, peran: r.peran, npsn: r.npsn, sekolah: r.sekolah, aktif: r.aktif !== 'tidak', dibuat: r.dibuat, terakhirMasuk: r.terakhirMasuk, jumlahMasuk: +r.jumlahMasuk || 0 }; }

/* ---------- pintu masuk ---------- */
function doGet() { return out_({ ok: true, app: 'SIGAP PBD SMP - login', versi: 1 }); }
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var q = JSON.parse(e.postData.contents || '{}');
    var f = AKSI[q.aksi]; if (!f) throw new Error('Aksi tidak dikenal.');
    lock.waitLock(20000);
    return out_(Object.assign({ ok: true }, f(q) || {}));
  } catch (err) { return out_({ ok: false, pesan: String(err.message || err) }); }
  finally { try { lock.releaseLock(); } catch (x) {} }
}

function admin_(q) { var a = bacaToken_(q.token, 'admin'); if (!a || a !== prop_('ADMIN_NIP')) throw new Error('Sesi admin berakhir. Silakan masuk lagi.'); return a; }

var AKSI = {
  /* ----- pengguna (sekolah) ----- */
  masuk: function (q) {
    var nip = nip_(q.nip); cekKunci_(nip);
    var r = akun_(nip);
    if (!r || r.sandiHash !== hashSandi_(nip, String(q.sandi || ''))) { catatGagal_(nip); log_(nip, 'masuk', 'gagal', 'NIP/kata sandi salah'); throw new Error('NIP atau kata sandi salah.'); }
    if (r.aktif === 'tidak') { log_(nip, 'masuk', 'gagal', 'akun nonaktif'); throw new Error('Akun ini dinonaktifkan admin.'); }
    hapusGagal_(nip);
    var sh = sheet_('Akun'); sh.getRange(r._row, 9, 1, 2).setValues([[now_(), (+r.jumlahMasuk || 0) + 1]]);
    log_(nip, 'masuk', 'berhasil', r.sekolah);
    return { token: buatToken_(nip, 'user'), akun: publik_(r) };
  },
  cek: function (q) {
    var nip = bacaToken_(q.token, 'user'); if (!nip) throw new Error('Sesi berakhir. Silakan masuk lagi.');
    var r = akun_(nip); if (!r || r.aktif === 'tidak') throw new Error('Akun tidak aktif. Hubungi admin.');
    return { akun: publik_(r) };
  },

  /* ----- admin ----- */
  aStatus: function () { return { adaAdmin: !!prop_('ADMIN_NIP') }; },
  aSiapkan: function (q) { // hanya sekali: admin pertama memasang NIP dan kata sandinya sendiri
    if (prop_('ADMIN_NIP')) throw new Error('Admin sudah dipasang.');
    var nip = nip_(q.nip), s = String(q.sandi || ''); if (s.length < 8) throw new Error('Kata sandi admin minimal 8 karakter.');
    var P = PropertiesService.getScriptProperties(); P.setProperty('ADMIN_NIP', nip); P.setProperty('ADMIN_HASH', hashSandi_(nip, s));
    log_(nip, 'admin-siapkan', 'berhasil'); return { token: buatToken_(nip, 'admin') };
  },
  aMasuk: function (q) {
    var nip = nip_(q.nip); cekKunci_('admin');
    if (nip !== prop_('ADMIN_NIP') || hashSandi_(nip, String(q.sandi || '')) !== prop_('ADMIN_HASH')) { catatGagal_('admin'); log_(nip, 'admin-masuk', 'gagal'); throw new Error('NIP atau kata sandi admin salah.'); }
    hapusGagal_('admin'); log_(nip, 'admin-masuk', 'berhasil'); return { token: buatToken_(nip, 'admin') };
  },
  aGantiSandi: function (q) {
    var nip = admin_(q); var s = String(q.sandiBaru || ''); if (s.length < 8) throw new Error('Kata sandi admin minimal 8 karakter.');
    if (hashSandi_(nip, String(q.sandiLama || '')) !== prop_('ADMIN_HASH')) throw new Error('Kata sandi lama salah.');
    PropertiesService.getScriptProperties().setProperty('ADMIN_HASH', hashSandi_(nip, s)); log_(nip, 'admin-ganti-sandi', 'berhasil'); return {};
  },
  aDaftar: function (q) { admin_(q); return { akun: rows_('Akun').map(publik_) }; },
  aLog: function (q) { admin_(q); var v = rows_('Log'); return { log: v.slice(-200).reverse().map(function (r) { return { waktu: r.waktu, nip: r.nip, aksi: r.aksi, hasil: r.hasil, ket: r.keterangan }; }) }; },
  aTambah: function (q) {
    var adm = admin_(q); var nip = nip_(q.nip);
    if (akun_(nip)) throw new Error('NIP ini sudah punya akun.');
    var nama = String(q.nama || '').trim(); if (!nama) throw new Error('Nama wajib diisi.');
    var sandi = sandiAcak_();
    sheet_('Akun').appendRow(["'" + nip, nama, String(q.peran || 'Kepala sekolah'), "'" + String(q.npsn || '').trim(), String(q.sekolah || ''), hashSandi_(nip, sandi), 'ya', now_(), '', 0]);
    log_(adm, 'tambah-akun', 'berhasil', nip + ' ' + nama); return { sandi: sandi };
  },
  aUbah: function (q) {
    var adm = admin_(q); var r = akun_(nip_(q.nip)); if (!r) throw new Error('Akun tidak ditemukan.');
    sheet_('Akun').getRange(r._row, 2, 1, 4).setValues([[String(q.nama || r.nama), String(q.peran || r.peran), "'" + String(q.npsn == null ? r.npsn : q.npsn), String(q.sekolah == null ? r.sekolah : q.sekolah)]]);
    log_(adm, 'ubah-akun', 'berhasil', r.nip); return {};
  },
  aReset: function (q) {
    var adm = admin_(q); var r = akun_(nip_(q.nip)); if (!r) throw new Error('Akun tidak ditemukan.');
    var sandi = sandiAcak_(); sheet_('Akun').getRange(r._row, 6).setValue(hashSandi_(r.nip, sandi)); hapusGagal_(r.nip);
    log_(adm, 'reset-sandi', 'berhasil', r.nip); return { sandi: sandi };
  },
  aAktif: function (q) {
    var adm = admin_(q); var r = akun_(nip_(q.nip)); if (!r) throw new Error('Akun tidak ditemukan.');
    sheet_('Akun').getRange(r._row, 7).setValue(q.aktif ? 'ya' : 'tidak');
    log_(adm, q.aktif ? 'aktifkan' : 'nonaktifkan', 'berhasil', r.nip); return {};
  },
  aHapus: function (q) {
    var adm = admin_(q); var r = akun_(nip_(q.nip)); if (!r) throw new Error('Akun tidak ditemukan.');
    sheet_('Akun').deleteRow(r._row); log_(adm, 'hapus-akun', 'berhasil', r.nip + ' ' + r.nama); return {};
  }
};
