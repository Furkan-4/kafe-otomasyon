const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const cors = require('cors');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const VARSAYILAN_MASA_SAYISI = 20;

app.use(cors());
app.use(express.json());

const sessions = new Map();

function hashSifre(sifre) {
  return crypto.createHash('sha256').update(String(sifre) + '_kafe_saas_salt').digest('hex');
}

function tokenUret() {
  return crypto.randomBytes(24).toString('hex');
}

const VARSAYILAN_RESIMLER = {
  'Türk Kahvesi': 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=85',
  'Latte': 'https://images.unsplash.com/photo-1541167760496-1628856ab772?auto=format&fit=crop&w=800&q=85',
  'Americano': 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=85',
  'Iced Latte': 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=85',
  'Iced Americano': 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?auto=format&fit=crop&w=800&q=85',
  'San Sebastian Cheesecake': 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=800&q=85',
  'Tiramisu': 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=800&q=85',
  'Karışık Tost': 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=800&q=85'
};
const GENEL_RESIM = 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=85';

const dbPath = path.join(__dirname, 'kafe.db');
const db = new sqlite3.Database(dbPath);

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}
function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}
function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

async function masalariTamamla(kafeId, hedefSayi = VARSAYILAN_MASA_SAYISI) {
  const mr = await dbAll('SELECT masa_no FROM masalar WHERE kafe_id = ?', [kafeId]);
  const mevcutlar = new Set(mr.map(r => r.masa_no));
  for (let i = 1; i <= hedefSayi; i++) {
    const ad = `Masa ${i}`;
    if (!mevcutlar.has(ad)) {
      await dbRun(`INSERT INTO masalar (kafe_id, masa_no, durum) VALUES (?, ?, 'bos')`, [kafeId, ad]);
    }
  }
}

async function ornekUrunleriEkle(kafeId) {
  const ornekUrunler = [
    ['Sıcak İçecekler', 'Türk Kahvesi', 'Geleneksel köz tadında', 65],
    ['Sıcak İçecekler', 'Latte', 'Yumuşak içimli sütlü espresso', 110],
    ['Sıcak İçecekler', 'Americano', 'Sade ve yoğun espresso', 95],
    ['Soğuk İçecekler', 'Iced Latte', 'Buzlu sütlü espresso', 120],
    ['Soğuk İçecekler', 'Iced Americano', 'Ferahlatıcı buzlu kahve', 105],
    ['Tatlılar', 'San Sebastian Cheesecake', 'Belçika çikolatası soslu', 185],
    ['Tatlılar', 'Tiramisu', 'Taze mascarpone kremalı', 165],
    ['Yiyecekler', 'Karışık Tost', 'Kaşarlı, sucuklu, çıtır', 135]
  ];
  for (const [kat, ad, acik, fiyat] of ornekUrunler) {
    await dbRun(
      `INSERT INTO urunler (kafe_id, kategori, ad, aciklama, fiyat, resim_url, aktif) VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [kafeId, kat, ad, acik, fiyat, VARSAYILAN_RESIMLER[ad] || GENEL_RESIM]
    );
  }
}

async function initDb() {
  await dbRun(`CREATE TABLE IF NOT EXISTS oturumlar (token TEXT PRIMARY KEY, user_json TEXT NOT NULL)`);
  await dbRun(`CREATE TABLE IF NOT EXISTS kafeler (id INTEGER PRIMARY KEY AUTOINCREMENT, ad TEXT NOT NULL, durum TEXT DEFAULT 'aktif', bitis_tarihi TEXT NOT NULL, olusturma_tarihi DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await dbRun(`CREATE TABLE IF NOT EXISTS kullanicilar (id INTEGER PRIMARY KEY AUTOINCREMENT, kafe_id INTEGER, ad TEXT NOT NULL, email TEXT UNIQUE NOT NULL, sifre_hash TEXT NOT NULL, rol TEXT NOT NULL DEFAULT 'kafe')`);
  await dbRun(`CREATE TABLE IF NOT EXISTS masalar (id INTEGER PRIMARY KEY AUTOINCREMENT, kafe_id INTEGER DEFAULT 1, masa_no TEXT NOT NULL, durum TEXT DEFAULT 'bos')`);
  await dbRun(`CREATE TABLE IF NOT EXISTS urunler (id INTEGER PRIMARY KEY AUTOINCREMENT, kafe_id INTEGER DEFAULT 1, kategori TEXT NOT NULL, ad TEXT NOT NULL, aciklama TEXT DEFAULT '', fiyat REAL NOT NULL, resim_url TEXT, aktif INTEGER DEFAULT 1)`);
  await dbRun(`CREATE TABLE IF NOT EXISTS siparisler (id INTEGER PRIMARY KEY AUTOINCREMENT, kafe_id INTEGER DEFAULT 1, masa_id INTEGER NOT NULL, durum TEXT DEFAULT 'acik', ara_toplam REAL DEFAULT 0, iskonto_tutari REAL DEFAULT 0, iskonto_tipi TEXT DEFAULT 'tutar', toplam_tutar REAL DEFAULT 0, odeme_yontemi TEXT, nakit_tutar REAL DEFAULT 0, kart_tutar REAL DEFAULT 0, olusturma_tarihi DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await dbRun(`CREATE TABLE IF NOT EXISTS siparis_detaylari (id INTEGER PRIMARY KEY AUTOINCREMENT, siparis_id INTEGER NOT NULL, urun_id INTEGER NOT NULL, adet INTEGER NOT NULL, birim_fiyat REAL NOT NULL, ikram INTEGER DEFAULT 0, not_metni TEXT DEFAULT '')`);

  // Eski tekil masa_no UNIQUE kisitini kaldirip (kafe_id, masa_no) multi-tenant yapisina gecir
  const masaTbl = await dbGet(`SELECT sql FROM sqlite_master WHERE type='table' AND name='masalar'`);
  if (masaTbl && masaTbl.sql && /masa_no\s+TEXT\s+UNIQUE/i.test(masaTbl.sql)) {
    await dbRun(`CREATE TABLE masalar_yeni (id INTEGER PRIMARY KEY AUTOINCREMENT, kafe_id INTEGER DEFAULT 1, masa_no TEXT NOT NULL, durum TEXT DEFAULT 'bos')`);
    await dbRun(`INSERT INTO masalar_yeni (id, kafe_id, masa_no, durum) SELECT id, COALESCE(kafe_id, 1), masa_no, COALESCE(durum, 'bos') FROM masalar`);
    await dbRun(`DROP TABLE masalar`);
    await dbRun(`ALTER TABLE masalar_yeni RENAME TO masalar`);
    console.log('masalar tablosu multi-tenant (kafe_id, masa_no) yapisina tasindi.');
  }
  await dbRun(`CREATE UNIQUE INDEX IF NOT EXISTS idx_masalar_kafe_no ON masalar(kafe_id, masa_no)`);

  let demoKafe = await dbGet('SELECT * FROM kafeler ORDER BY id ASC LIMIT 1');
  if (!demoKafe) {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    const ins = await dbRun(`INSERT INTO kafeler (ad, durum, bitis_tarihi) VALUES ('Demo Kafe', 'aktif', ?)`, [d.toISOString().slice(0, 10)]);
    demoKafe = { id: ins.lastID };
  }

  await dbRun(`INSERT OR IGNORE INTO kullanicilar (kafe_id, ad, email, sifre_hash, rol) VALUES (NULL, 'Süper Admin', 'admin@sistem.com', ?, 'superadmin')`, [hashSifre('KafeAdmin2026!xR9')]);
  await dbRun(`INSERT OR IGNORE INTO kullanicilar (kafe_id, ad, email, sifre_hash, rol) VALUES (?, 'Demo Kafe Kasa', 'demo@kafe.com', ?, 'kafe')`, [demoKafe.id, hashSifre('DemoKafe2026!mZ4')]);

  // Guclu sifreleri senkronize tut
  await dbRun(`UPDATE kullanicilar SET sifre_hash = ? WHERE email = 'admin@sistem.com'`, [hashSifre('KafeAdmin2026!xR9')]);
  await dbRun(`UPDATE kullanicilar SET sifre_hash = ? WHERE email = 'demo@kafe.com'`, [hashSifre('DemoKafe2026!mZ4')]);

  // Ek kafeler yoksa olustur (Render'da da gorunsunler)
  const ekKafeler = [
    { ad: 'sokak_kafe', email: 'sokak123@sokak.com', sifre: 'Kafe2026!xA1', bitis: '2027-01-26' },
    { ad: 'pattisseri', email: 'kpok@hjkl.com', sifre: 'Kafe2026!xA1', bitis: '2027-01-26' }
  ];
  for (const ek of ekKafeler) {
    const varMi = await dbGet('SELECT id FROM kullanicilar WHERE email = ?', [ek.email]);
    if (!varMi) {
      const ins = await dbRun(`INSERT INTO kafeler (ad, durum, bitis_tarihi) VALUES (?, 'aktif', ?)`, [ek.ad, ek.bitis]);
      await dbRun(
        `INSERT INTO kullanicilar (kafe_id, ad, email, sifre_hash, rol) VALUES (?, ?, ?, ?, 'kafe')`,
        [ins.lastID, ek.ad + ' Kasa', ek.email, hashSifre(ek.sifre)]
      );
    }
  }

  // Tum kayitli kafelerde masa (en az 20) ve urun (bos ise 8 ornek urun) oldugunu garanti et
  const tumKafeler = await dbAll('SELECT id FROM kafeler ORDER BY id ASC');
  for (const kf of tumKafeler) {
    await masalariTamamla(kf.id, VARSAYILAN_MASA_SAYISI);
    const urunSayi = await dbGet('SELECT COUNT(*) AS count FROM urunler WHERE kafe_id = ?', [kf.id]);
    if (!urunSayi || urunSayi.count === 0) {
      await ornekUrunleriEkle(kf.id);
    }
  }
  console.log('SQLite tam surum hazir: Admin + Urun Yonetimi + Gun Sonu + 20 Masa aktif.');
}

initDb().catch(err => console.error('DB baslatma hatasi:', err));

app.get('/', (req, res) => res.redirect('/login.html'));

async function getAuth(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return null;
  if (sessions.has(token)) return sessions.get(token);
  const row = await dbGet('SELECT user_json FROM oturumlar WHERE token = ?', [token]);
  if (!row) return null;
  try {
    const user = JSON.parse(row.user_json);
    sessions.set(token, user);
    return user;
  } catch {
    return null;
  }
}

async function kafeAuth(req, res, next) {
  const user = await getAuth(req);
  if (!user || user.rol !== 'kafe') return res.status(401).json({ error: 'Oturum gerekli.' });
  const kafe = await dbGet('SELECT * FROM kafeler WHERE id = ?', [user.kafe_id]);
  if (!kafe) return res.status(403).json({ error: 'Kafe bulunamadı.' });
  const bugun = new Date().toISOString().slice(0, 10);
  if (kafe.durum !== 'aktif' || kafe.bitis_tarihi < bugun) {
    return res.status(403).json({ error: 'Abonelik süreniz dolmuş veya hesabınız askıya alınmış.' });
  }
  req.user = user;
  req.kafe = kafe;
  next();
}

async function adminAuth(req, res, next) {
  const user = await getAuth(req);
  if (!user || user.rol !== 'superadmin') return res.status(401).json({ error: 'Süper Admin yetkisi gerekli.' });
  req.user = user;
  next();
}

// --- GIRIS / CIKIS ---
app.post('/api/auth/login', async (req, res) => {
  const { email = '', sifre = '' } = req.body;
  const user = await dbGet('SELECT * FROM kullanicilar WHERE email = ?', [email.trim().toLowerCase()]);
  if (!user || user.sifre_hash !== hashSifre(sifre)) {
    return res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
  }
  if (user.rol === 'kafe') {
    const kafe = await dbGet('SELECT * FROM kafeler WHERE id = ?', [user.kafe_id]);
    if (!kafe) return res.status(403).json({ error: 'Kafe bulunamadı.' });
    const bugun = new Date().toISOString().slice(0, 10);
    if (kafe.durum !== 'aktif' || kafe.bitis_tarihi < bugun) {
      return res.status(403).json({ error: `Abonelik aktif değil (Durum: ${kafe.durum}, Bitiş: ${kafe.bitis_tarihi}).` });
    }
    const token = tokenUret();
    const sessionData = { id: user.id, kafe_id: user.kafe_id, ad: user.ad, rol: user.rol, kafe_adi: kafe.ad };
    sessions.set(token, sessionData);
    await dbRun('INSERT OR REPLACE INTO oturumlar (token, user_json) VALUES (?, ?)', [token, JSON.stringify(sessionData)]);
    res.json({ token, ...sessionData, bitis_tarihi: kafe.bitis_tarihi });
  } else {
    const token = tokenUret();
    const sessionData = { id: user.id, kafe_id: null, ad: user.ad, rol: user.rol };
    sessions.set(token, sessionData);
    await dbRun('INSERT OR REPLACE INTO oturumlar (token, user_json) VALUES (?, ?)', [token, JSON.stringify(sessionData)]);
    res.json({ token, ...sessionData });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (token) {
    sessions.delete(token);
    await dbRun('DELETE FROM oturumlar WHERE token = ?', [token]);
  }
  res.json({ success: true });
});

// --- SUPER ADMIN API ---
app.get('/api/admin/ozet', adminAuth, async (req, res) => {
  const bugun = new Date().toISOString().slice(0, 10);
  const kafeler = await dbAll('SELECT id, durum, bitis_tarihi FROM kafeler');
  const m = await dbGet('SELECT COUNT(*) AS count FROM masalar');
  const u = await dbGet('SELECT COUNT(*) AS count FROM urunler WHERE aktif = 1');
  const aktifSayi = kafeler.filter(k => k.durum === 'aktif' && k.bitis_tarihi >= bugun).length;
  res.json({
    toplam_kafe: kafeler.length,
    aktif_kafe: aktifSayi,
    pasif_kafe: kafeler.length - aktifSayi,
    toplam_masa: Number(m.count || 0),
    toplam_urun: Number(u.count || 0)
  });
});

app.get('/api/admin/kafeler', adminAuth, async (req, res) => {
  const rows = await dbAll(`SELECT k.*, u.email FROM kafeler k LEFT JOIN kullanicilar u ON u.kafe_id = k.id AND u.rol = 'kafe' ORDER BY k.id DESC`);
  res.json(rows);
});

app.post('/api/admin/kafeler', adminAuth, async (req, res) => {
  const { ad, email, sifre, bitis_tarihi } = req.body;
  if (!ad || !email || !sifre || !bitis_tarihi) return res.status(400).json({ error: 'Tüm alanlar zorunludur.' });
  try {
    const ins = await dbRun(`INSERT INTO kafeler (ad, durum, bitis_tarihi) VALUES (?, 'aktif', ?)`, [ad.trim(), bitis_tarihi]);
    const kafeId = ins.lastID;
    await dbRun(
      `INSERT INTO kullanicilar (kafe_id, ad, email, sifre_hash, rol) VALUES (?, ?, ?, ?, 'kafe')`,
      [kafeId, ad.trim() + ' Kasa', email.trim().toLowerCase(), hashSifre(sifre)]
    );
    await masalariTamamla(kafeId, VARSAYILAN_MASA_SAYISI);
    res.json({ success: true, kafe_id: kafeId });
  } catch (err) {
    res.status(500).json({ error: err.message.includes('UNIQUE') ? 'Bu e-posta zaten kayıtlı.' : err.message });
  }
});

app.put('/api/admin/kafeler/:id', adminAuth, async (req, res) => {
  const { durum, bitis_tarihi } = req.body;
  await dbRun(`UPDATE kafeler SET durum = ?, bitis_tarihi = ? WHERE id = ?`, [durum, bitis_tarihi, req.params.id]);
  res.json({ success: true });
});

app.put('/api/admin/kafeler/:id/sifre', adminAuth, async (req, res) => {
  const { yeni_sifre = '' } = req.body;
  if (yeni_sifre.trim().length < 4) return res.status(400).json({ error: 'Şifre en az 4 karakter olmalı.' });
  await dbRun(`UPDATE kullanicilar SET sifre_hash = ? WHERE kafe_id = ? AND rol = 'kafe'`, [hashSifre(yeni_sifre.trim()), req.params.id]);
  res.json({ success: true });
});

app.put('/api/admin/kafeler/:id/masalar', adminAuth, async (req, res) => {
  const hedef = Math.min(Math.max(Number(req.body.masa_sayisi) || 20, 1), 200);
  await masalariTamamla(Number(req.params.id), hedef);
  res.json({ success: true, masa_sayisi: hedef });
});

app.post('/api/admin/kafeler/:id/ornek-urunler', adminAuth, async (req, res) => {
  await ornekUrunleriEkle(Number(req.params.id));
  res.json({ success: true });
});

app.delete('/api/admin/kafeler/:id', adminAuth, async (req, res) => {
  const id = req.params.id;
  await dbRun('DELETE FROM kullanicilar WHERE kafe_id = ?', [id]);
  await dbRun('DELETE FROM masalar WHERE kafe_id = ?', [id]);
  await dbRun('DELETE FROM urunler WHERE kafe_id = ?', [id]);
  await dbRun('DELETE FROM siparisler WHERE kafe_id = ?', [id]);
  await dbRun('DELETE FROM kafeler WHERE id = ?', [id]);
  res.json({ success: true });
});

// --- PUBLIC QR MENU ---
app.get('/api/public/menu/:kafeId', async (req, res) => {
  const kafeId = Number(req.params.kafeId) || 1;
  const kafe = await dbGet('SELECT id, ad, durum, bitis_tarihi FROM kafeler WHERE id = ?', [kafeId]);
  if (!kafe) return res.status(404).json({ error: 'Kafe bulunamadı.' });
  const bugun = new Date().toISOString().slice(0, 10);
  if (kafe.durum !== 'aktif' || kafe.bitis_tarihi < bugun) {
    return res.status(403).json({ error: 'Bu kafenin dijital menüsü şu an aktif değil.' });
  }
  const urunler = await dbAll('SELECT * FROM urunler WHERE kafe_id = ? AND aktif = 1 ORDER BY kategori, ad', [kafeId]);
  res.json({
    kafe_adi: kafe.ad,
    urunler: urunler.map(u => ({
      ...u,
      fiyat: Number(u.fiyat),
      resim_url: (u.resim_url && u.resim_url.trim()) ? u.resim_url : (VARSAYILAN_RESIMLER[u.ad] || GENEL_RESIM)
    }))
  });
});

// --- TOPLAM HESAPLAMA ---
async function toplamHesapla(siparisId, masaId, kafeId) {
  const sip = await dbGet('SELECT * FROM siparisler WHERE id = ? AND kafe_id = ?', [siparisId, kafeId]);
  if (!sip) return null;
  const row = await dbGet(
    `SELECT COALESCE(SUM(CASE WHEN COALESCE(ikram,0)=1 THEN 0 ELSE adet*birim_fiyat END),0) AS ara_toplam, COUNT(*) AS adet
     FROM siparis_detaylari WHERE siparis_id = ?`,
    [siparisId]
  );
  if (!row || row.adet === 0) {
    await dbRun('DELETE FROM siparisler WHERE id = ?', [siparisId]);
    await dbRun("UPDATE masalar SET durum = 'bos' WHERE id = ? AND kafe_id = ?", [masaId, kafeId]);
    return { ara_toplam: 0, iskonto_tutari: 0, toplam_tutar: 0, siparis_id: null };
  }
  const ara = Number(row.ara_toplam || 0);
  const isk = Math.min(Number(sip.iskonto_tutari || 0), ara);
  const top = Math.max(0, ara - isk);
  await dbRun('UPDATE siparisler SET ara_toplam = ?, iskonto_tutari = ?, toplam_tutar = ? WHERE id = ?', [ara, isk, top, siparisId]);
  return { ara_toplam: ara, iskonto_tutari: isk, toplam_tutar: top, siparis_id: siparisId };
}

// --- URUN YONETIMI ---
app.get('/api/urunler', kafeAuth, async (req, res) => {
  const hepsi = req.query.hepsi === '1';
  const sql = hepsi
    ? 'SELECT * FROM urunler WHERE kafe_id = ? ORDER BY kategori, ad'
    : 'SELECT * FROM urunler WHERE kafe_id = ? AND aktif = 1 ORDER BY kategori, ad';
  const rows = await dbAll(sql, [req.kafe.id]);
  res.json(rows.map(u => ({
    ...u,
    fiyat: Number(u.fiyat),
    resim_url: (u.resim_url && u.resim_url.trim()) ? u.resim_url : (VARSAYILAN_RESIMLER[u.ad] || GENEL_RESIM)
  })));
});

app.post('/api/urunler', kafeAuth, async (req, res) => {
  const { kategori, ad, aciklama = '', fiyat, resim_url = '' } = req.body;
  if (!kategori || !ad || isNaN(Number(fiyat))) return res.status(400).json({ error: 'Geçersiz veri.' });
  const img = resim_url.trim() || VARSAYILAN_RESIMLER[ad.trim()] || GENEL_RESIM;
  const ins = await dbRun(
    'INSERT INTO urunler (kafe_id, kategori, ad, aciklama, fiyat, resim_url, aktif) VALUES (?, ?, ?, ?, ?, ?, 1)',
    [req.kafe.id, kategori.trim(), ad.trim(), aciklama.trim(), Number(fiyat), img]
  );
  res.json({ success: true, id: ins.lastID });
});

app.put('/api/urunler/:id', kafeAuth, async (req, res) => {
  const { kategori, ad, aciklama = '', fiyat, resim_url = '', aktif = 1 } = req.body;
  const img = resim_url.trim() || VARSAYILAN_RESIMLER[ad.trim()] || GENEL_RESIM;
  await dbRun(
    'UPDATE urunler SET kategori = ?, ad = ?, aciklama = ?, fiyat = ?, resim_url = ?, aktif = ? WHERE id = ? AND kafe_id = ?',
    [kategori.trim(), ad.trim(), aciklama.trim(), Number(fiyat), img, aktif ? 1 : 0, req.params.id, req.kafe.id]
  );
  res.json({ success: true });
});

app.delete('/api/urunler/:id', kafeAuth, async (req, res) => {
  await dbRun('UPDATE urunler SET aktif = 0 WHERE id = ? AND kafe_id = ?', [req.params.id, req.kafe.id]);
  res.json({ success: true });
});

// --- MASALAR & SIPARIS ---
app.get('/api/masalar', kafeAuth, async (req, res) => {
  const rows = await dbAll(
    `SELECT m.*, s.id AS aktif_siparis_id, COALESCE(s.toplam_tutar, 0) AS toplam_tutar
     FROM masalar m
     LEFT JOIN siparisler s ON m.id = s.masa_id AND s.durum = 'acik' AND s.kafe_id = ?
     WHERE m.kafe_id = ?
     ORDER BY m.id`,
    [req.kafe.id, req.kafe.id]
  );
  res.json(rows);
});

app.get('/api/masalar/:masaId/siparis', kafeAuth, async (req, res) => {
  const sip = await dbGet(`SELECT * FROM siparisler WHERE masa_id = ? AND kafe_id = ? AND durum = 'acik'`, [req.params.masaId, req.kafe.id]);
  if (!sip) return res.json({ siparis: null, kalemler: [] });
  const kalemler = await dbAll(
    `SELECT d.*, u.ad AS urun_adi FROM siparis_detaylari d JOIN urunler u ON d.urun_id = u.id WHERE d.siparis_id = ? ORDER BY d.id`,
    [sip.id]
  );
  res.json({ siparis: sip, kalemler });
});

app.post('/api/siparis/ekle', kafeAuth, async (req, res) => {
  const { masa_id, urun_id, adet = 1, not_metni = '' } = req.body;
  const urun = await dbGet('SELECT * FROM urunler WHERE id = ? AND kafe_id = ?', [urun_id, req.kafe.id]);
  if (!urun) return res.status(404).json({ error: 'Ürün bulunamadı.' });
  let sip = await dbGet(`SELECT * FROM siparisler WHERE masa_id = ? AND kafe_id = ? AND durum = 'acik'`, [masa_id, req.kafe.id]);
  let siparisId;
  if (!sip) {
    const ins = await dbRun(
      `INSERT INTO siparisler (kafe_id, masa_id, durum, ara_toplam, iskonto_tutari, toplam_tutar) VALUES (?, ?, 'acik', 0, 0, 0)`,
      [req.kafe.id, masa_id]
    );
    siparisId = ins.lastID;
    await dbRun(`UPDATE masalar SET durum = 'dolu' WHERE id = ? AND kafe_id = ?`, [masa_id, req.kafe.id]);
  } else {
    siparisId = sip.id;
  }
  const mevcut = await dbGet(
    `SELECT * FROM siparis_detaylari WHERE siparis_id = ? AND urun_id = ? AND COALESCE(ikram,0) = 0 AND COALESCE(not_metni,'') = ?`,
    [siparisId, urun_id, not_metni]
  );
  if (mevcut) {
    await dbRun('UPDATE siparis_detaylari SET adet = adet + ? WHERE id = ?', [adet, mevcut.id]);
  } else {
    await dbRun(
      `INSERT INTO siparis_detaylari (siparis_id, urun_id, adet, birim_fiyat, ikram, not_metni) VALUES (?, ?, ?, ?, 0, ?)`,
      [siparisId, urun_id, adet, urun.fiyat, not_metni]
    );
  }
  const data = await toplamHesapla(siparisId, masa_id, req.kafe.id);
  res.json({ success: true, ...data });
});

app.put('/api/siparis/kalem/:kalemId/ikram', kafeAuth, async (req, res) => {
  const row = await dbGet(
    `SELECT d.siparis_id, s.masa_id FROM siparis_detaylari d JOIN siparisler s ON d.siparis_id = s.id WHERE d.id = ? AND s.kafe_id = ?`,
    [req.params.kalemId, req.kafe.id]
  );
  if (!row) return res.status(404).json({ error: 'Bulunamadı.' });
  await dbRun('UPDATE siparis_detaylari SET ikram = ? WHERE id = ?', [req.body.ikram ? 1 : 0, req.params.kalemId]);
  const data = await toplamHesapla(row.siparis_id, row.masa_id, req.kafe.id);
  res.json({ success: true, ...data });
});

app.delete('/api/siparis/kalem/:kalemId', kafeAuth, async (req, res) => {
  const row = await dbGet(
    `SELECT d.siparis_id, s.masa_id FROM siparis_detaylari d JOIN siparisler s ON d.siparis_id = s.id WHERE d.id = ? AND s.kafe_id = ?`,
    [req.params.kalemId, req.kafe.id]
  );
  if (!row) return res.status(404).json({ error: 'Bulunamadı.' });
  await dbRun('DELETE FROM siparis_detaylari WHERE id = ?', [req.params.kalemId]);
  const data = await toplamHesapla(row.siparis_id, row.masa_id, req.kafe.id);
  res.json({ success: true, ...data });
});

app.post('/api/siparis/iskonto', kafeAuth, async (req, res) => {
  const { masa_id, tip = 'tutar', deger = 0 } = req.body;
  const sip = await dbGet(`SELECT * FROM siparisler WHERE masa_id = ? AND kafe_id = ? AND durum = 'acik'`, [masa_id, req.kafe.id]);
  if (!sip) return res.status(404).json({ error: 'Açık sipariş yok.' });
  const row = await dbGet(
    `SELECT COALESCE(SUM(CASE WHEN COALESCE(ikram,0)=1 THEN 0 ELSE adet*birim_fiyat END),0) AS ara_toplam FROM siparis_detaylari WHERE siparis_id = ?`,
    [sip.id]
  );
  const ara = Number(row.ara_toplam || 0);
  const val = Math.max(0, Number(deger || 0));
  const isk = Math.min(tip === 'yuzde' ? (ara * Math.min(val, 100)) / 100 : val, ara);
  await dbRun('UPDATE siparisler SET iskonto_tutari = ?, iskonto_tipi = ? WHERE id = ?', [isk, tip, sip.id]);
  const data = await toplamHesapla(sip.id, masa_id, req.kafe.id);
  res.json({ success: true, ...data });
});

app.post('/api/siparis/kapat', kafeAuth, async (req, res) => {
  const { masa_id, odeme_yontemi, nakit_tutar = 0, kart_tutar = 0 } = req.body;
  const sip = await dbGet(`SELECT * FROM siparisler WHERE masa_id = ? AND kafe_id = ? AND durum = 'acik'`, [masa_id, req.kafe.id]);
  if (!sip) return res.status(404).json({ error: 'Açık sipariş yok.' });
  const toplam = Number(sip.toplam_tutar || 0);
  let fn = 0, fk = 0;
  if (odeme_yontemi === 'nakit') fn = toplam;
  else if (odeme_yontemi === 'kart') fk = toplam;
  else if (odeme_yontemi === 'parcali') {
    fn = Math.max(0, Number(nakit_tutar));
    fk = Math.max(0, Number(kart_tutar));
    if (Math.abs((fn + fk) - toplam) > 0.05) {
      return res.status(400).json({ error: 'Nakit ve kart toplamı adisyon tutarına eşit olmalı.' });
    }
  }
  await dbRun(
    `UPDATE siparisler SET durum = 'kapali', odeme_yontemi = ?, nakit_tutar = ?, kart_tutar = ? WHERE id = ?`,
    [odeme_yontemi, fn, fk, sip.id]
  );
  await dbRun(`UPDATE masalar SET durum = 'bos' WHERE id = ? AND kafe_id = ?`, [masa_id, req.kafe.id]);
  res.json({ success: true });
});

// --- GUN SONU RAPORU ---
app.get('/api/rapor/gunluk', kafeAuth, async (req, res) => {
  const row = await dbGet(
    `SELECT
       COUNT(*) AS adisyon_sayisi,
       COALESCE(SUM(CASE WHEN nakit_tutar > 0 OR kart_tutar > 0 THEN nakit_tutar WHEN odeme_yontemi = 'nakit' THEN toplam_tutar ELSE 0 END), 0) AS toplam_nakit,
       COALESCE(SUM(CASE WHEN nakit_tutar > 0 OR kart_tutar > 0 THEN kart_tutar WHEN odeme_yontemi = 'kart' THEN toplam_tutar ELSE 0 END), 0) AS toplam_kart,
       COALESCE(SUM(iskonto_tutari), 0) AS toplam_iskonto,
       COALESCE(SUM(toplam_tutar), 0) AS genel_toplam
     FROM siparisler
     WHERE kafe_id = ? AND durum = 'kapali' AND DATE(olusturma_tarihi) = DATE('now')`,
    [req.kafe.id]
  );
  res.json({
    adisyon_sayisi: Number(row.adisyon_sayisi || 0),
    toplam_nakit: Number(row.toplam_nakit || 0),
    toplam_kart: Number(row.toplam_kart || 0),
    toplam_iskonto: Number(row.toplam_iskonto || 0),
    genel_toplam: Number(row.genel_toplam || 0)
  });
});


app.post('/api/admin/kafeler/:id/giris', adminAuth, async (req, res) => {
  const kafe = await dbGet('SELECT * FROM kafeler WHERE id = ?', [req.params.id]);
  if (!kafe) return res.status(404).json({ error: 'Kafe bulunamadı.' });
  const token = tokenUret();
  const sessionData = { id: req.user.id, kafe_id: kafe.id, ad: kafe.ad + ' (Admin Görünümü)', rol: 'kafe', kafe_adi: kafe.ad, admin_impersonate: true };
  sessions.set(token, sessionData);
  await dbRun('INSERT OR REPLACE INTO oturumlar (token, user_json) VALUES (?, ?)', [token, JSON.stringify(sessionData)]);
  res.json({ token, ...sessionData });
});
app.use(express.static(path.join(__dirname, 'public')));
app.listen(PORT, () => console.log(`Sunucu calisiyor -> http://localhost:${PORT}`));

