const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const cors = require('cors');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Bellek ici oturum (token -> kullanici)
const sessions = new Map();

function hashSifre(sifre) {
  return crypto.createHash('sha256').update(String(sifre) + '_kafe_saas_salt').digest('hex');
}

function tokenUret() {
  return crypto.randomBytes(24).toString('hex');
}

const VARSAYILAN_RESIMLER = {
  'Türk Kahvesi': 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80',
  'Latte': 'https://images.unsplash.com/photo-1541167760496-1628856ab772?auto=format&fit=crop&w=600&q=80',
  'Americano': 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80',
  'Iced Latte': 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=600&q=80',
  'Iced Americano': 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?auto=format&fit=crop&w=600&q=80',
  'San Sebastian Cheesecake': 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=600&q=80',
  'Tiramisu': 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=600&q=80',
  'Karışık Tost': 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=600&q=80'
};
const GENEL_RESIM = 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=600&q=80';

const db = new sqlite3.Database('./kafe.db', (err) => {
  if (err) console.error('Veritabani hatasi:', err.message);
  else {
    console.log('SQLite veritabanina baglanildi (Multi-Tenant SaaS).');
    initDb();
  }
});

function kolonEkle(tablo, kolon, tanim) {
  db.all(`PRAGMA table_info(${tablo})`, (err, cols) => {
    if (!err && cols && !cols.some(c => c.name === kolon)) {
      db.run(`ALTER TABLE ${tablo} ADD COLUMN ${kolon} ${tanim}`);
    }
  });
}

function initDb() {
  db.serialize(() => {
    db.run(`
      CREATE TABLE IF NOT EXISTS kafeler (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ad TEXT NOT NULL,
        durum TEXT DEFAULT 'aktif', -- 'aktif' veya 'askida'
        bitis_tarihi TEXT NOT NULL, -- YYYY-MM-DD
        olusturma_tarihi DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS kullanicilar (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kafe_id INTEGER, -- superadmin icin NULL
        ad TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        sifre_hash TEXT NOT NULL,
        rol TEXT NOT NULL DEFAULT 'kafe', -- 'superadmin' veya 'kafe'
        FOREIGN KEY (kafe_id) REFERENCES kafeler(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS masalar (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kafe_id INTEGER DEFAULT 1,
        masa_no TEXT NOT NULL,
        durum TEXT DEFAULT 'bos'
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS urunler (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kafe_id INTEGER DEFAULT 1,
        kategori TEXT NOT NULL,
        ad TEXT NOT NULL,
        aciklama TEXT,
        fiyat REAL NOT NULL,
        resim_url TEXT,
        aktif INTEGER DEFAULT 1
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS siparisler (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kafe_id INTEGER DEFAULT 1,
        masa_id INTEGER NOT NULL,
        durum TEXT DEFAULT 'acik',
        ara_toplam REAL DEFAULT 0,
        iskonto_tutari REAL DEFAULT 0,
        iskonto_tipi TEXT DEFAULT 'tutar',
        toplam_tutar REAL DEFAULT 0,
        odeme_yontemi TEXT,
        nakit_tutar REAL DEFAULT 0,
        kart_tutar REAL DEFAULT 0,
        olusturma_tarihi DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS siparis_detaylari (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        siparis_id INTEGER NOT NULL,
        urun_id INTEGER NOT NULL,
        adet INTEGER NOT NULL,
        birim_fiyat REAL NOT NULL,
        ikram INTEGER DEFAULT 0,
        not_metni TEXT
      )
    `);

    // Eski DB migration
    kolonEkle('masalar', 'kafe_id', 'INTEGER DEFAULT 1');
    kolonEkle('urunler', 'kafe_id', 'INTEGER DEFAULT 1');
    kolonEkle('urunler', 'resim_url', 'TEXT');
    kolonEkle('siparisler', 'kafe_id', 'INTEGER DEFAULT 1');
    kolonEkle('siparisler', 'ara_toplam', 'REAL DEFAULT 0');
    kolonEkle('siparisler', 'iskonto_tutari', 'REAL DEFAULT 0');
    kolonEkle('siparisler', 'iskonto_tipi', "TEXT DEFAULT 'tutar'");
    kolonEkle('siparisler', 'nakit_tutar', 'REAL DEFAULT 0');
    kolonEkle('siparisler', 'kart_tutar', 'REAL DEFAULT 0');
    kolonEkle('siparis_detaylari', 'ikram', 'INTEGER DEFAULT 0');

    // Varsayilan Demo Kafe (id=1) ve Super Admin
    db.get('SELECT COUNT(*) AS count FROM kafeler', (err, row) => {
      if (row && row.count === 0) {
        const gelecekYil = new Date();
        gelecekYil.setFullYear(gelecekYil.getFullYear() + 1);
        const bitisStr = gelecekYil.toISOString().slice(0, 10);

        db.run(`INSERT INTO kafeler (id, ad, durum, bitis_tarihi) VALUES (1, 'Demo Kafe', 'aktif', ?)`, [bitisStr], () => {
          db.run(`UPDATE masalar SET kafe_id = 1 WHERE kafe_id IS NULL`);
          db.run(`UPDATE urunler SET kafe_id = 1 WHERE kafe_id IS NULL`);
          db.run(`UPDATE siparisler SET kafe_id = 1 WHERE kafe_id IS NULL`);
        });
      }
    });

    db.get('SELECT id FROM kullanicilar WHERE email = ?', ['admin@sistem.com'], (err, row) => {
      if (!row) {
        db.run(
          `INSERT INTO kullanicilar (kafe_id, ad, email, sifre_hash, rol) VALUES (NULL, 'Süper Admin', 'admin@sistem.com', ?, 'superadmin')`,
          [hashSifre('admin123')]
        );
      }
    });

    db.get('SELECT id FROM kullanicilar WHERE email = ?', ['demo@kafe.com'], (err, row) => {
      if (!row) {
        db.run(
          `INSERT INTO kullanicilar (kafe_id, ad, email, sifre_hash, rol) VALUES (1, 'Demo Kafe Kasa', 'demo@kafe.com', ?, 'kafe')`,
          [hashSifre('kafe123')]
        );
      }
    });
  });
}

// --- AUTH MIDDLEWARE ---
function getAuth(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return null;
  return sessions.get(token) || null;
}

function kafeAuthGerekli(req, res, next) {
  const user = getAuth(req);
  if (!user || user.rol !== 'kafe') {
    return res.status(401).json({ error: 'Oturum gerekli. Lütfen tekrar giriş yapın.' });
  }
  db.get('SELECT * FROM kafeler WHERE id = ?', [user.kafe_id], (err, kafe) => {
    if (err || !kafe) return res.status(403).json({ error: 'Kafe kaydı bulunamadı.' });
    const bugun = new Date().toISOString().slice(0, 10);
    if (kafe.durum !== 'aktif' || kafe.bitis_tarihi < bugun) {
      return res.status(403).json({ error: 'Abonelik süreniz dolmuş veya hesabınız askıya alınmış.', abonelik_hatasi: true });
    }
    req.user = user;
    req.kafe = kafe;
    next();
  });
}

function adminAuthGerekli(req, res, next) {
  const user = getAuth(req);
  if (!user || user.rol !== 'superadmin') {
    return res.status(401).json({ error: 'Süper Admin yetkisi gerekli.' });
  }
  req.user = user;
  next();
}

// --- GIRIS / CIKIS ---
app.post('/api/auth/login', (req, res) => {
  const { email = '', sifre = '' } = req.body;
  db.get('SELECT * FROM kullanicilar WHERE email = ?', [email.trim().toLowerCase()], (err, user) => {
    if (err || !user || user.sifre_hash !== hashSifre(sifre)) {
      return res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
    }

    if (user.rol === 'kafe') {
      db.get('SELECT * FROM kafeler WHERE id = ?', [user.kafe_id], (err2, kafe) => {
        if (err2 || !kafe) return res.status(403).json({ error: 'Kafe bulunamadı.' });
        const bugun = new Date().toISOString().slice(0, 10);
        if (kafe.durum !== 'aktif' || kafe.bitis_tarihi < bugun) {
          return res.status(403).json({ error: `Aboneliğiniz aktif değil (Durum: ${kafe.durum}, Bitiş: ${kafe.bitis_tarihi}). Lütfen yöneticinizle iletişime geçin.` });
        }
        const token = tokenUret();
        sessions.set(token, { id: user.id, kafe_id: user.kafe_id, ad: user.ad, rol: user.rol, kafe_adi: kafe.ad });
        res.json({ token, rol: user.rol, ad: user.ad, kafe_id: user.kafe_id, kafe_adi: kafe.ad, bitis_tarihi: kafe.bitis_tarihi });
      });
    } else {
      const token = tokenUret();
      sessions.set(token, { id: user.id, kafe_id: null, ad: user.ad, rol: user.rol });
      res.json({ token, rol: user.rol, ad: user.ad });
    }
  });
});

app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (token) sessions.delete(token);
  res.json({ success: true });
});

// --- SUPER ADMIN API ---
app.get('/api/admin/kafeler', adminAuthGerekli, (req, res) => {
  db.all(
    `SELECT k.*, u.email FROM kafeler k LEFT JOIN kullanicilar u ON u.kafe_id = k.id AND u.rol = 'kafe' ORDER BY k.id DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

app.post('/api/admin/kafeler', adminAuthGerekli, (req, res) => {
  const { ad, email, sifre, bitis_tarihi } = req.body;
  if (!ad || !email || !sifre || !bitis_tarihi) {
    return res.status(400).json({ error: 'Tüm alanlar zorunludur.' });
  }
  db.run(`INSERT INTO kafeler (ad, durum, bitis_tarihi) VALUES (?, 'aktif', ?)`, [ad.trim(), bitis_tarihi], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    const kafeId = this.lastID;

    db.run(
      `INSERT INTO kullanicilar (kafe_id, ad, email, sifre_hash, rol) VALUES (?, ?, ?, ?, 'kafe')`,
      [kafeId, ad.trim() + ' Kasa', email.trim().toLowerCase(), hashSifre(sifre)],
      (err2) => {
        if (err2) return res.status(500).json({ error: 'E-posta zaten kullanılıyor olabilir.' });

        // Yeni kafeye otomatik 12 masa ekle
        const stmt = db.prepare(`INSERT INTO masalar (kafe_id, masa_no, durum) VALUES (?, ?, 'bos')`);
        for (let i = 1; i <= 12; i++) stmt.run(kafeId, `Masa ${i}`);
        stmt.finalize();

        res.json({ success: true, kafe_id: kafeId });
      }
    );
  });
});

app.put('/api/admin/kafeler/:id', adminAuthGerekli, (req, res) => {
  const { durum, bitis_tarihi } = req.body;
  db.run(
    `UPDATE kafeler SET durum = ?, bitis_tarihi = ? WHERE id = ?`,
    [durum, bitis_tarihi, req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    }
  );
});

// --- HERKESE ACIK SALT-OKUNUR QR MENU ---
app.get('/api/public/menu/:kafeId', (req, res) => {
  const kafeId = Number(req.params.kafeId) || 1;
  db.get('SELECT id, ad, durum, bitis_tarihi FROM kafeler WHERE id = ?', [kafeId], (err, kafe) => {
    if (err || !kafe) return res.status(404).json({ error: 'Kafe bulunamadı.' });
    const bugun = new Date().toISOString().slice(0, 10);
    if (kafe.durum !== 'aktif' || kafe.bitis_tarihi < bugun) {
      return res.status(403).json({ error: 'Bu kafenin dijital menüsü şu an aktif değil.' });
    }
    db.all('SELECT * FROM urunler WHERE kafe_id = ? AND aktif = 1 ORDER BY kategori, ad', [kafeId], (err2, urunler) => {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ kafe_adi: kafe.ad, urunler });
    });
  });
});

// --- TOPLAM HESAPLAMA YARDIMCISI ---
function toplamHesaplaVeKaydet(siparisId, masaId, kafeId, callback) {
  db.get(`SELECT * FROM siparisler WHERE id = ? AND kafe_id = ?`, [siparisId, kafeId], (err, siparis) => {
    if (err || !siparis) return callback && callback(err);
    db.get(
      `SELECT COALESCE(SUM(CASE WHEN COALESCE(ikram,0) = 1 THEN 0 ELSE adet * birim_fiyat END), 0) AS ara_toplam,
              COUNT(*) AS kalem_sayisi
       FROM siparis_detaylari WHERE siparis_id = ?`,
      [siparisId],
      (err2, row) => {
        if (err2) return callback && callback(err2);
        if (row.kalem_sayisi === 0) {
          db.run(`DELETE FROM siparisler WHERE id = ?`, [siparisId]);
          db.run(`UPDATE masalar SET durum = 'bos' WHERE id = ? AND kafe_id = ?`, [masaId, kafeId], () => {
            callback && callback(null, { ara_toplam: 0, iskonto_tutari: 0, toplam_tutar: 0, siparis_id: null });
          });
          return;
        }
        const araToplam = Number(row.ara_toplam || 0);
        const iskonto = Math.min(Number(siparis.iskonto_tutari || 0), araToplam);
        const genelToplam = Math.max(0, araToplam - iskonto);
        db.run(
          `UPDATE siparisler SET ara_toplam = ?, iskonto_tutari = ?, toplam_tutar = ? WHERE id = ?`,
          [araToplam, iskonto, genelToplam, siparisId],
          (err3) => callback && callback(err3, { ara_toplam: araToplam, iskonto_tutari: iskonto, toplam_tutar: genelToplam, siparis_id: siparisId })
        );
      }
    );
  });
}

// --- KAFE URUNLER API (KORUMALI) ---
app.get('/api/urunler', kafeAuthGerekli, (req, res) => {
  const hepsi = req.query.hepsi === '1';
  const sql = hepsi
    ? 'SELECT * FROM urunler WHERE kafe_id = ? ORDER BY kategori, ad'
    : 'SELECT * FROM urunler WHERE kafe_id = ? AND aktif = 1 ORDER BY kategori, ad';
  db.all(sql, [req.kafe.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/urunler', kafeAuthGerekli, (req, res) => {
  const { kategori, ad, aciklama = '', fiyat, resim_url = '' } = req.body;
  if (!kategori || !ad || isNaN(Number(fiyat))) return res.status(400).json({ error: 'Geçersiz veri.' });
  const finalImg = resim_url.trim() || VARSAYILAN_RESIMLER[ad.trim()] || GENEL_RESIM;
  db.run(
    'INSERT INTO urunler (kafe_id, kategori, ad, aciklama, fiyat, resim_url, aktif) VALUES (?, ?, ?, ?, ?, ?, 1)',
    [req.kafe.id, kategori.trim(), ad.trim(), aciklama.trim(), Number(fiyat), finalImg],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, id: this.lastID });
    }
  );
});

app.put('/api/urunler/:id', kafeAuthGerekli, (req, res) => {
  const { kategori, ad, aciklama = '', fiyat, resim_url = '', aktif } = req.body;
  const finalImg = resim_url.trim() || VARSAYILAN_RESIMLER[ad.trim()] || GENEL_RESIM;
  db.run(
    'UPDATE urunler SET kategori = ?, ad = ?, aciklama = ?, fiyat = ?, resim_url = ?, aktif = ? WHERE id = ? AND kafe_id = ?',
    [kategori.trim(), ad.trim(), aciklama.trim(), Number(fiyat), finalImg, aktif ? 1 : 0, req.params.id, req.kafe.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    }
  );
});

app.delete('/api/urunler/:id', kafeAuthGerekli, (req, res) => {
  db.run('UPDATE urunler SET aktif = 0 WHERE id = ? AND kafe_id = ?', [req.params.id, req.kafe.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// --- KAFE MASALAR & SIPARISLER (KORUMALI) ---
app.get('/api/masalar', kafeAuthGerekli, (req, res) => {
  db.all(
    `SELECT m.*, s.id AS aktif_siparis_id, COALESCE(s.toplam_tutar, 0) AS toplam_tutar
     FROM masalar m
     LEFT JOIN siparisler s ON m.id = s.masa_id AND s.durum = 'acik' AND s.kafe_id = ?
     WHERE m.kafe_id = ?
     ORDER BY m.id`,
    [req.kafe.id, req.kafe.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

app.get('/api/masalar/:masaId/siparis', kafeAuthGerekli, (req, res) => {
  db.get(`SELECT * FROM siparisler WHERE masa_id = ? AND kafe_id = ? AND durum = 'acik'`, [req.params.masaId, req.kafe.id], (err, siparis) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!siparis) return res.json({ siparis: null, kalemler: [] });
    db.all(
      `SELECT d.*, u.ad AS urun_adi FROM siparis_detaylari d JOIN urunler u ON d.urun_id = u.id WHERE d.siparis_id = ? ORDER BY d.id`,
      [siparis.id],
      (err2, kalemler) => {
        if (err2) return res.status(500).json({ error: err2.message });
        res.json({ siparis, kalemler });
      }
    );
  });
});

app.post('/api/siparis/ekle', kafeAuthGerekli, (req, res) => {
  const { masa_id, urun_id, adet = 1, not_metni = '' } = req.body;
  const kafeId = req.kafe.id;
  db.get('SELECT * FROM urunler WHERE id = ? AND kafe_id = ?', [urun_id, kafeId], (err, urun) => {
    if (err || !urun) return res.status(404).json({ error: 'Ürün bulunamadı.' });
    db.get(`SELECT * FROM siparisler WHERE masa_id = ? AND kafe_id = ? AND durum = 'acik'`, [masa_id, kafeId], (err2, siparis) => {
      const kalemEkle = (siparisId) => {
        db.get(
          `SELECT * FROM siparis_detaylari WHERE siparis_id = ? AND urun_id = ? AND COALESCE(ikram,0) = 0 AND COALESCE(not_metni,'') = ?`,
          [siparisId, urun_id, not_metni],
          (err3, mevcut) => {
            if (mevcut) {
              db.run(`UPDATE siparis_detaylari SET adet = adet + ? WHERE id = ?`, [adet, mevcut.id], () => {
                toplamHesaplaVeKaydet(siparisId, masa_id, kafeId, (e, data) => res.json({ success: true, ...data }));
              });
            } else {
              db.run(
                `INSERT INTO siparis_detaylari (siparis_id, urun_id, adet, birim_fiyat, ikram, not_metni) VALUES (?, ?, ?, ?, 0, ?)`,
                [siparisId, urun_id, adet, urun.fiyat, not_metni],
                () => toplamHesaplaVeKaydet(siparisId, masa_id, kafeId, (e, data) => res.json({ success: true, ...data }))
              );
            }
          }
        );
      };

      if (!siparis) {
        db.run(`INSERT INTO siparisler (kafe_id, masa_id, durum, ara_toplam, iskonto_tutari, toplam_tutar) VALUES (?, ?, 'acik', 0, 0, 0)`, [kafeId, masa_id], function () {
          db.run(`UPDATE masalar SET durum = 'dolu' WHERE id = ? AND kafe_id = ?`, [masa_id, kafeId]);
          kalemEkle(this.lastID);
        });
      } else {
        kalemEkle(siparis.id);
      }
    });
  });
});

app.put('/api/siparis/kalem/:kalemId', kafeAuthGerekli, (req, res) => {
  const { adet } = req.body;
  db.get(
    `SELECT d.siparis_id, s.masa_id FROM siparis_detaylari d JOIN siparisler s ON d.siparis_id = s.id WHERE d.id = ? AND s.kafe_id = ?`,
    [req.params.kalemId, req.kafe.id],
    (err, row) => {
      if (!row) return res.status(404).json({ error: 'Kalem bulunamadı.' });
      if (Number(adet) <= 0) {
        db.run(`DELETE FROM siparis_detaylari WHERE id = ?`, [req.params.kalemId], () => {
          toplamHesaplaVeKaydet(row.siparis_id, row.masa_id, req.kafe.id, (e, data) => res.json({ success: true, ...data }));
        });
      } else {
        db.run(`UPDATE siparis_detaylari SET adet = ? WHERE id = ?`, [Number(adet), req.params.kalemId], () => {
          toplamHesaplaVeKaydet(row.siparis_id, row.masa_id, req.kafe.id, (e, data) => res.json({ success: true, ...data }));
        });
      }
    }
  );
});

app.put('/api/siparis/kalem/:kalemId/ikram', kafeAuthGerekli, (req, res) => {
  db.get(
    `SELECT d.siparis_id, s.masa_id FROM siparis_detaylari d JOIN siparisler s ON d.siparis_id = s.id WHERE d.id = ? AND s.kafe_id = ?`,
    [req.params.kalemId, req.kafe.id],
    (err, row) => {
      if (!row) return res.status(404).json({ error: 'Kalem bulunamadı.' });
      db.run(`UPDATE siparis_detaylari SET ikram = ? WHERE id = ?`, [req.body.ikram ? 1 : 0, req.params.kalemId], () => {
        toplamHesaplaVeKaydet(row.siparis_id, row.masa_id, req.kafe.id, (e, data) => res.json({ success: true, ...data }));
      });
    }
  );
});

app.delete('/api/siparis/kalem/:kalemId', kafeAuthGerekli, (req, res) => {
  db.get(
    `SELECT d.siparis_id, s.masa_id FROM siparis_detaylari d JOIN siparisler s ON d.siparis_id = s.id WHERE d.id = ? AND s.kafe_id = ?`,
    [req.params.kalemId, req.kafe.id],
    (err, row) => {
      if (!row) return res.status(404).json({ error: 'Kalem bulunamadı.' });
      db.run(`DELETE FROM siparis_detaylari WHERE id = ?`, [req.params.kalemId], () => {
        toplamHesaplaVeKaydet(row.siparis_id, row.masa_id, req.kafe.id, (e, data) => res.json({ success: true, ...data }));
      });
    }
  );
});

app.post('/api/siparis/iskonto', kafeAuthGerekli, (req, res) => {
  const { masa_id, tip = 'tutar', deger = 0 } = req.body;
  db.get(`SELECT * FROM siparisler WHERE masa_id = ? AND kafe_id = ? AND durum = 'acik'`, [masa_id, req.kafe.id], (err, siparis) => {
    if (!siparis) return res.status(404).json({ error: 'Açık sipariş bulunamadı.' });
    db.get(
      `SELECT COALESCE(SUM(CASE WHEN COALESCE(ikram,0) = 1 THEN 0 ELSE adet * birim_fiyat END), 0) AS ara_toplam FROM siparis_detaylari WHERE siparis_id = ?`,
      [siparis.id],
      (err2, r) => {
        const araToplam = Number(r.ara_toplam || 0);
        const val = Math.max(0, Number(deger || 0));
        let isk = tip === 'yuzde' ? (araToplam * Math.min(val, 100)) / 100 : val;
        isk = Math.min(isk, araToplam);
        db.run(`UPDATE siparisler SET iskonto_tutari = ?, iskonto_tipi = ? WHERE id = ?`, [isk, tip, siparis.id], () => {
          toplamHesaplaVeKaydet(siparis.id, masa_id, req.kafe.id, (e, data) => res.json({ success: true, ...data }));
        });
      }
    );
  });
});

app.post('/api/masalar/tasi', kafeAuthGerekli, (req, res) => {
  const { kaynak_masa_id, hedef_masa_id } = req.body;
  const kafeId = req.kafe.id;
  db.get(`SELECT * FROM siparisler WHERE masa_id = ? AND kafe_id = ? AND durum = 'acik'`, [kaynak_masa_id, kafeId], (err, kaynakSip) => {
    if (!kaynakSip) return res.status(404).json({ error: 'Kaynak masada açık sipariş yok.' });
    db.get(`SELECT * FROM siparisler WHERE masa_id = ? AND kafe_id = ? AND durum = 'acik'`, [hedef_masa_id, kafeId], (err2, hedefSip) => {
      if (!hedefSip) {
        db.run(`UPDATE siparisler SET masa_id = ? WHERE id = ?`, [hedef_masa_id, kaynakSip.id], () => {
          db.run(`UPDATE masalar SET durum = 'bos' WHERE id = ? AND kafe_id = ?`, [kaynak_masa_id, kafeId]);
          db.run(`UPDATE masalar SET durum = 'dolu' WHERE id = ? AND kafe_id = ?`, [hedef_masa_id, kafeId], () => res.json({ success: true, mod: 'tasindi' }));
        });
      } else {
        db.run(`UPDATE siparis_detaylari SET siparis_id = ? WHERE siparis_id = ?`, [hedefSip.id, kaynakSip.id], () => {
          db.run(`DELETE FROM siparisler WHERE id = ?`, [kaynakSip.id]);
          db.run(`UPDATE masalar SET durum = 'bos' WHERE id = ? AND kafe_id = ?`, [kaynak_masa_id, kafeId]);
          toplamHesaplaVeKaydet(hedefSip.id, hedef_masa_id, kafeId, () => res.json({ success: true, mod: 'birlestirildi' }));
        });
      }
    });
  });
});

app.post('/api/siparis/kapat', kafeAuthGerekli, (req, res) => {
  const { masa_id, odeme_yontemi, nakit_tutar = 0, kart_tutar = 0 } = req.body;
  db.get(`SELECT * FROM siparisler WHERE masa_id = ? AND kafe_id = ? AND durum = 'acik'`, [masa_id, req.kafe.id], (err, siparis) => {
    if (!siparis) return res.status(404).json({ error: 'Açık sipariş bulunamadı.' });
    const toplam = Number(siparis.toplam_tutar || 0);
    let finalNakit = 0, finalKart = 0;
    if (odeme_yontemi === 'nakit') finalNakit = toplam;
    else if (odeme_yontemi === 'kart') finalKart = toplam;
    else if (odeme_yontemi === 'parcali') {
      finalNakit = Math.max(0, Number(nakit_tutar));
      finalKart = Math.max(0, Number(kart_tutar));
      if (Math.abs((finalNakit + finalKart) - toplam) > 0.05) {
        return res.status(400).json({ error: 'Nakit ve kart toplamı adisyon tutarına eşit olmalıdır.' });
      }
    }
    db.run(
      `UPDATE siparisler SET durum = 'kapali', odeme_yontemi = ?, nakit_tutar = ?, kart_tutar = ? WHERE id = ?`,
      [odeme_yontemi, finalNakit, finalKart, siparis.id],
      () => {
        db.run(`UPDATE masalar SET durum = 'bos' WHERE id = ? AND kafe_id = ?`, [masa_id, req.kafe.id], () => res.json({ success: true }));
      }
    );
  });
});

app.get('/api/rapor/gunluk', kafeAuthGerekli, (req, res) => {
  db.get(
    `SELECT
       COUNT(*) AS adisyon_sayisi,
       COALESCE(SUM(CASE WHEN nakit_tutar > 0 OR kart_tutar > 0 THEN nakit_tutar WHEN odeme_yontemi = 'nakit' THEN toplam_tutar ELSE 0 END), 0) AS toplam_nakit,
       COALESCE(SUM(CASE WHEN nakit_tutar > 0 OR kart_tutar > 0 THEN kart_tutar WHEN odeme_yontemi = 'kart' THEN toplam_tutar ELSE 0 END), 0) AS toplam_kart,
       COALESCE(SUM(iskonto_tutari), 0) AS toplam_iskonto,
       COALESCE(SUM(toplam_tutar), 0) AS genel_toplam
     FROM siparisler
     WHERE kafe_id = ? AND durum = 'kapali' AND date(olusturma_tarihi) = date('now')`,
    [req.kafe.id],
    (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(row || { adisyon_sayisi: 0, toplam_nakit: 0, toplam_kart: 0, toplam_iskonto: 0, genel_toplam: 0 });
    }
  );
});


// --- GELISMIS SUPER ADMIN API (UZAKTAN KONTROL) ---
app.get('/api/admin/ozet', adminAuthGerekli, async (req, res) => {
  try {
    const bugun = new Date().toISOString().slice(0, 10);
    const kr = await pool.query('SELECT id, durum, bitis_tarihi FROM kafeler');
    const mr = await pool.query('SELECT COUNT(*) AS count FROM masalar');
    const ur = await pool.query('SELECT COUNT(*) AS count FROM urunler WHERE aktif = 1');
    const kafeler = kr.rows;
    const aktifSayi = kafeler.filter(k => k.durum === 'aktif' && k.bitis_tarihi >= bugun).length;
    const pasifSayi = kafeler.length - aktifSayi;
    res.json({
      toplam_kafe: kafeler.length,
      aktif_kafe: aktifSayi,
      pasif_kafe: pasifSayi,
      toplam_masa: Number(mr.rows[0].count || 0),
      toplam_urun: Number(ur.rows[0].count || 0)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/admin/kafeler/:id/sifre', adminAuthGerekli, async (req, res) => {
  const { yeni_sifre = '' } = req.body;
  if (yeni_sifre.trim().length < 4) return res.status(400).json({ error: 'Şifre en az 4 karakter olmalı.' });
  try {
    await pool.query(
      `UPDATE kullanicilar SET sifre_hash = $1 WHERE kafe_id = $2 AND rol = 'kafe'`,
      [hashSifre(yeni_sifre.trim()), req.params.id]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/admin/kafeler/:id/masalar', adminAuthGerekli, async (req, res) => {
  const hedefSayi = Math.min(Math.max(Number(req.body.masa_sayisi) || 20, 1), 200);
  try {
    await masalariTamamla(Number(req.params.id), hedefSayi);
    res.json({ success: true, masa_sayisi: hedefSayi });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/kafeler/:id', adminAuthGerekli, async (req, res) => {
  try {
    await pool.query('DELETE FROM kafeler WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/kafeler/:id/ornek-urunler', adminAuthGerekli, async (req, res) => {
  const kafeId = Number(req.params.id);
  try {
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
      await pool.query(
        `INSERT INTO urunler (kafe_id, kategori, ad, aciklama, fiyat, resim_url, aktif)
         VALUES ($1, $2, $3, $4, $5, $6, 1)`,
        [kafeId, kat, ad, acik, fiyat, VARSAYILAN_RESIMLER[ad] || GENEL_RESIM]
      );
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`Giris Ekrani:      http://localhost:${PORT}/login.html`);
  console.log(`Super Admin Panel: http://localhost:${PORT}/admin.html`);
  console.log(`Demo QR Menu:      http://localhost:${PORT}/menu.html?kafe=1`);
});



