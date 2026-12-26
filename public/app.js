const AUTH_TOKEN = localStorage.getItem('kafe_token');
const KAFE_ID = localStorage.getItem('kafe_id') || '1';
const KAFE_ADI = localStorage.getItem('kafe_adi') || 'Kafe Kasa Otomasyonu';

if (!AUTH_TOKEN || localStorage.getItem('kafe_rol') !== 'kafe') {
  window.location.href = '/login.html';
}

const origFetch = window.fetch.bind(window);
window.fetch = async (url, opts = {}) => {
  const headers = { ...(opts.headers || {}), 'Authorization': `Bearer ${AUTH_TOKEN}` };
  const res = await origFetch(url, { ...opts, headers });
  if (res.status === 401 || res.status === 403) {
    const clone = res.clone();
    try {
      const data = await clone.json();
      if (data.abonelik_hatasi || res.status === 401) {
        alert(data.error || 'Oturum sonlandı.');
        localStorage.clear();
        window.location.href = '/login.html';
      }
    } catch {}
  }
  return res;
};

document.addEventListener('DOMContentLoaded', () => {
  const brandSpan = document.querySelector('.brand span');
  if (brandSpan) brandSpan.textContent = KAFE_ADI;
  const qrLink = document.querySelector('a[href^="/menu.html"]');
  if (qrLink) qrLink.href = `/menu.html?kafe=${KAFE_ID}`;
  const actions = document.querySelector('.top-actions');
  if (actions && !document.getElementById('cikisBtn')) {
    const btn = document.createElement('button');
    btn.id = 'cikisBtn';
    btn.className = 'btn-outline';
    btn.textContent = 'Çıkış';
    btn.onclick = () => { localStorage.clear(); window.location.href = '/login.html'; };
    actions.appendChild(btn);
  }
});

let masalar = [];
let urunler = [];
let seciliMasaId = null;
let aktifSiparisToplam = 0;
let seciliKategori = 'Tümü';
const YEDEK_IMG = 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=600&q=80';

async function baslat() {
  await Promise.all([masalariYukle(), urunleriYukle()]);
}

async function masalariYukle() {
  const res = await fetch('/api/masalar');
  masalar = await res.json();
  masalariCiz();
}

async function urunleriYukle() {
  const res = await fetch('/api/urunler');
  urunler = await res.json();
  kategorileriCiz();
  urunleriCiz();
}

function masalariCiz() {
  document.getElementById('masalarGrid').innerHTML = masalar.map(m => `
    <div class="masa-kart ${m.durum === 'dolu' ? 'dolu' : ''} ${m.id === seciliMasaId ? 'secili' : ''}" onclick="masaSec(${m.id})">
      <div class="masa-ad">${m.masa_no}</div>
      <div class="masa-tutar">${m.durum === 'dolu' ? Number(m.toplam_tutar).toFixed(2) + ' ₺' : 'Boş'}</div>
    </div>
  `).join('');
}

function kategorileriCiz() {
  const cats = ['Tümü', ...new Set(urunler.map(u => u.kategori))];
  document.getElementById('kategoriBar').innerHTML = cats.map(c =>
    `<button class="kat-chip ${c === seciliKategori ? 'active' : ''}" onclick="kategoriSec('${c}')">${c}</button>`
  ).join('');
}

function kategoriSec(kat) { seciliKategori = kat; kategorileriCiz(); urunleriCiz(); }

function urunleriCiz() {
  const filtreli = seciliKategori === 'Tümü' ? urunler : urunler.filter(u => u.kategori === seciliKategori);
  document.getElementById('urunlerGrid').innerHTML = filtreli.map(u => `
    <div class="urun-kart" onclick="urunEkle(${u.id})">
      <div class="urun-img-wrap">
        <img src="${u.resim_url || YEDEK_IMG}" alt="${u.ad}" loading="lazy" onerror="this.src='${YEDEK_IMG}'" />
      </div>
      <div class="urun-body">
        <div class="urun-ad">${u.ad}</div>
        <div class="urun-fiyat">${Number(u.fiyat).toFixed(2)} ₺</div>
      </div>
    </div>
  `).join('');
}

async function masaSec(masaId) {
  seciliMasaId = masaId;
  const masa = masalar.find(m => m.id === masaId);
  document.getElementById('seciliMasaBaslik').textContent = `${masa.masa_no} Adisyonu`;
  masalariCiz();
  await adisyonYukle(masaId);
}

async function adisyonYukle(masaId) {
  const res = await fetch(`/api/masalar/${masaId}/siparis`);
  const data = await res.json();
  const listEl = document.getElementById('adisyonListesi');
  const toplamEl = document.getElementById('toplamTutar');
  const araEl = document.getElementById('araToplamTutar');
  const iskGosterEl = document.getElementById('iskontoGoster');
  const ozetAlani = document.getElementById('ozetAlani');
  const iskontoKutu = document.getElementById('iskontoKutu');
  const nakitBtn = document.getElementById('nakitBtn');
  const kartBtn = document.getElementById('kartBtn');
  const parcaliBtn = document.getElementById('parcaliBtn');
  const tasiBtn = document.getElementById('tasiBtn');

  if (!data.siparis || data.kalemler.length === 0) {
    aktifSiparisToplam = 0;
    listEl.innerHTML = '<p class="bos-metin">Bu masada henüz açık sipariş yok.</p>';
    toplamEl.textContent = '0.00 ₺';
    ozetAlani.classList.add('hidden');
    iskontoKutu.classList.add('hidden');
    nakitBtn.disabled = true;
    kartBtn.disabled = true;
    parcaliBtn.disabled = true;
    tasiBtn.classList.add('hidden');
    return;
  }

  listEl.innerHTML = data.kalemler.map(k => {
    const ikramMi = Number(k.ikram || 0) === 1;
    return `
      <div class="adisyon-satir ${ikramMi ? 'kalem-ikram' : ''}">
        <span class="kalem-ad">${k.urun_adi}</span>
        <div class="kalem-kontrol">
          <button class="ikram-btn ${ikramMi ? 'aktif' : ''}" onclick="ikramDegistir(${k.id}, ${ikramMi ? 0 : 1})">
            ${ikramMi ? 'İkram ✓' : 'İkram'}
          </button>
          <button class="qty-btn" onclick="adetDegistir(${k.id}, ${k.adet - 1})">-</button>
          <span>${k.adet}</span>
          <button class="qty-btn" onclick="adetDegistir(${k.id}, ${k.adet + 1})">+</button>
          <button class="del-btn" onclick="kalemSil(${k.id})">×</button>
        </div>
        <span class="kalem-fiyat">${ikramMi ? '0.00' : (k.adet * k.birim_fiyat).toFixed(2)} ₺</span>
      </div>
    `;
  }).join('');

  const ara = Number(data.siparis.ara_toplam || data.siparis.toplam_tutar || 0);
  const isk = Number(data.siparis.iskonto_tutari || 0);
  aktifSiparisToplam = Number(data.siparis.toplam_tutar || 0);

  araEl.textContent = `${ara.toFixed(2)} ₺`;
  iskGosterEl.textContent = `-${isk.toFixed(2)} ₺`;
  toplamEl.textContent = `${aktifSiparisToplam.toFixed(2)} ₺`;

  if (isk > 0) ozetAlani.classList.remove('hidden');
  else ozetAlani.classList.add('hidden');

  iskontoKutu.classList.remove('hidden');
  nakitBtn.disabled = false;
  kartBtn.disabled = false;
  parcaliBtn.disabled = false;
  tasiBtn.classList.remove('hidden');
}

async function urunEkle(urunId) {
  if (!seciliMasaId) { alert('Önce soldan bir masa seçin!'); return; }
  await fetch('/api/siparis/ekle', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ masa_id: seciliMasaId, urun_id: urunId, adet: 1 })
  });
  await Promise.all([masalariYukle(), adisyonYukle(seciliMasaId)]);
}

async function adetDegistir(kalemId, yeniAdet) {
  await fetch(`/api/siparis/kalem/${kalemId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ adet: yeniAdet })
  });
  await Promise.all([masalariYukle(), adisyonYukle(seciliMasaId)]);
}

async function ikramDegistir(kalemId, ikram) {
  await fetch(`/api/siparis/kalem/${kalemId}/ikram`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ikram })
  });
  await Promise.all([masalariYukle(), adisyonYukle(seciliMasaId)]);
}

async function kalemSil(kalemId) {
  await fetch(`/api/siparis/kalem/${kalemId}`, { method: 'DELETE' });
  await Promise.all([masalariYukle(), adisyonYukle(seciliMasaId)]);
}

document.getElementById('iskontoUygulaBtn').addEventListener('click', async () => {
  if (!seciliMasaId) return;
  const tip = document.getElementById('iskontoTip').value;
  const deger = Number(document.getElementById('iskontoDeger').value || 0);
  await fetch('/api/siparis/iskonto', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ masa_id: seciliMasaId, tip, deger })
  });
  await Promise.all([masalariYukle(), adisyonYukle(seciliMasaId)]);
});

async function hesapKapat(yontem) {
  if (!seciliMasaId) return;
  if (!confirm(`Hesap ${yontem === 'nakit' ? 'NAKİT' : 'KART'} olarak kapatılsın mı?`)) return;
  await fetch('/api/siparis/kapat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ masa_id: seciliMasaId, odeme_yontemi: yontem })
  });
  document.getElementById('iskontoDeger').value = '';
  await Promise.all([masalariYukle(), adisyonYukle(seciliMasaId)]);
}

document.getElementById('nakitBtn').addEventListener('click', () => hesapKapat('nakit'));
document.getElementById('kartBtn').addEventListener('click', () => hesapKapat('kart'));

// Parçalı Ödeme Modal
document.getElementById('parcaliBtn').addEventListener('click', () => {
  document.getElementById('parcaliToplamYazi').textContent = `${aktifSiparisToplam.toFixed(2)} ₺`;
  const yarisi = (aktifSiparisToplam / 2).toFixed(2);
  document.getElementById('parcaliNakitInput').value = yarisi;
  document.getElementById('parcaliKartInput').value = (aktifSiparisToplam - Number(yarisi)).toFixed(2);
  document.getElementById('parcaliModal').classList.remove('hidden');
});

document.getElementById('parcaliNakitInput').addEventListener('input', (e) => {
  const nakit = Math.min(Math.max(0, Number(e.target.value || 0)), aktifSiparisToplam);
  document.getElementById('parcaliKartInput').value = (aktifSiparisToplam - nakit).toFixed(2);
});

document.getElementById('parcaliOnayBtn').addEventListener('click', async () => {
  const nakit = Number(document.getElementById('parcaliNakitInput').value || 0);
  const kart = Number(document.getElementById('parcaliKartInput').value || 0);
  const res = await fetch('/api/siparis/kapat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ masa_id: seciliMasaId, odeme_yontemi: 'parcali', nakit_tutar: nakit, kart_tutar: kart })
  });
  const data = await res.json();
  if (!res.ok) { alert(data.error || 'Hata oluştu.'); return; }
  document.getElementById('parcaliModal').classList.add('hidden');
  document.getElementById('iskontoDeger').value = '';
  await Promise.all([masalariYukle(), adisyonYukle(seciliMasaId)]);
});

document.getElementById('parcaliKapatBtn').addEventListener('click', () => {
  document.getElementById('parcaliModal').classList.add('hidden');
});

// Masa Taşıma
document.getElementById('tasiBtn').addEventListener('click', () => {
  const kaynak = masalar.find(m => m.id === seciliMasaId);
  if (!kaynak) return;
  document.getElementById('tasiBilgi').textContent = `${kaynak.masa_no} adisyonunu hangi masaya aktarmak istiyorsunuz?`;
  document.getElementById('hedefMasaSelect').innerHTML = masalar.filter(m => m.id !== seciliMasaId).map(m =>
    `<option value="${m.id}">${m.masa_no} (${m.durum === 'dolu' ? 'Dolu - ' + Number(m.toplam_tutar).toFixed(2) + ' ₺' : 'Boş'})</option>`
  ).join('');
  document.getElementById('tasiModal').classList.remove('hidden');
});

document.getElementById('tasiOnayBtn').addEventListener('click', async () => {
  const hedefId = Number(document.getElementById('hedefMasaSelect').value);
  await fetch('/api/masalar/tasi', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kaynak_masa_id: seciliMasaId, hedef_masa_id: hedefId })
  });
  document.getElementById('tasiModal').classList.add('hidden');
  await masalariYukle();
  await masaSec(hedefId);
});

document.getElementById('tasiKapatBtn').addEventListener('click', () => document.getElementById('tasiModal').classList.add('hidden'));

// Ürün Yönetimi
async function yonetimListesiniYukle() {
  const res = await fetch('/api/urunler?hepsi=1');
  const liste = await res.json();
  document.getElementById('yonetimUrunListesi').innerHTML = liste.map(u => `
    <div class="yonetim-satir ${u.aktif ? '' : 'pasif'}">
      <div style="display:flex;align-items:center;gap:10px;">
        <img src="${u.resim_url || YEDEK_IMG}" style="width:44px;height:44px;border-radius:8px;object-fit:cover;" />
        <div>
          <strong>${u.ad}</strong> <span style="color:#6b7280;">(${u.kategori})</span><br />
          <small>${Number(u.fiyat).toFixed(2)} ₺ — ${u.aktif ? 'Aktif' : 'Pasif'}</small>
        </div>
      </div>
      <div class="yonetim-butonlar">
        <button class="btn-mini" onclick='urunDuzenle(${JSON.stringify(u).replace(/'/g, "&apos;")})'>Düzenle</button>
        <button class="del-btn" style="width:auto;padding:0 8px;" onclick="urunPasifeAl(${u.id})">Pasife Al</button>
      </div>
    </div>
  `).join('');
}

function urunDuzenle(u) {
  document.getElementById('editUrunId').value = u.id;
  document.getElementById('urunKategori').value = u.kategori;
  document.getElementById('urunAd').value = u.ad;
  document.getElementById('urunAciklama').value = u.aciklama || '';
  document.getElementById('urunFiyat').value = u.fiyat;
  document.getElementById('urunResim').value = u.resim_url || '';
  document.getElementById('urunKaydetBtn').textContent = 'Güncelle';
  document.getElementById('urunIptalEditBtn').classList.remove('hidden');
}

function formuSifirla() {
  document.getElementById('editUrunId').value = '';
  document.getElementById('urunForm').reset();
  document.getElementById('urunKaydetBtn').textContent = 'Kaydet';
  document.getElementById('urunIptalEditBtn').classList.add('hidden');
}

document.getElementById('urunIptalEditBtn').addEventListener('click', formuSifirla);

document.getElementById('urunForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('editUrunId').value;
  const payload = {
    kategori: document.getElementById('urunKategori').value,
    ad: document.getElementById('urunAd').value,
    aciklama: document.getElementById('urunAciklama').value,
    fiyat: Number(document.getElementById('urunFiyat').value),
    resim_url: document.getElementById('urunResim').value,
    aktif: 1
  };
  await fetch(id ? `/api/urunler/${id}` : '/api/urunler', {
    method: id ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  formuSifirla();
  await Promise.all([urunleriYukle(), yonetimListesiniYukle()]);
});

async function urunPasifeAl(id) {
  await fetch(`/api/urunler/${id}`, { method: 'DELETE' });
  await Promise.all([urunleriYukle(), yonetimListesiniYukle()]);
}

document.getElementById('urunYonetimBtn').addEventListener('click', async () => {
  formuSifirla();
  await yonetimListesiniYukle();
  document.getElementById('urunModal').classList.remove('hidden');
});

document.getElementById('urunKapatBtn').addEventListener('click', () => document.getElementById('urunModal').classList.add('hidden'));

// Gün Sonu Raporu
document.getElementById('raporBtn').addEventListener('click', async () => {
  const res = await fetch('/api/rapor/gunluk');
  const r = await res.json();
  document.getElementById('raporIcerik').innerHTML = `
    <div><strong>Toplam Adisyon:</strong> ${r.adisyon_sayisi}</div>
    <div><strong>Nakit Tahsilat:</strong> ${Number(r.toplam_nakit).toFixed(2)} ₺</div>
    <div><strong>Kart Tahsilat:</strong> ${Number(r.toplam_kart).toFixed(2)} ₺</div>
    <div style="color:#b91c1c;"><strong>Toplam İskonto:</strong> -${Number(r.toplam_iskonto).toFixed(2)} ₺</div>
    <hr style="margin:8px 0;">
    <div style="font-size:1.1rem;"><strong>Net Ciro: ${Number(r.genel_toplam).toFixed(2)} ₺</strong></div>
  `;
  document.getElementById('raporModal').classList.remove('hidden');
});

document.getElementById('raporKapatBtn').addEventListener('click', () => document.getElementById('raporModal').classList.add('hidden'));

baslat();

