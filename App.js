const ogrenciListesi = {
  "234442001": "Halil Arslan",
  "234442003": "Elif Karaca",
  "234442006": "Mert Yıldırım",
  "234442007": "Zeynep Aydın",
  "234442011": "Kerem Demir",
  "254442030": "Hacer Köse"
};

const ANAHTAR_KEY = "omr_cevap_anahtari";
const SONUC_KEY = "omr_sinav_sonuclari";

let aktifSekme = "tab-key";
let kameraAkisi = null;
let videoTrack = null;
let fenerAcik = false;
let taramaDongusu = null;

let ayniOkumaSayisi = 0;
let sonOkumaImzasi = null;
let adimZamanlayici = null;
let yonUyariBitis = 0;
let sonKayitIndex = null;

document.addEventListener("DOMContentLoaded", () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  const mobilMi = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
                  || (navigator.maxTouchPoints && navigator.maxTouchPoints > 1);

  if (!mobilMi) {
    document.getElementById("desktop-view").classList.remove("hidden");
    return;
  }

  document.getElementById("mobile-view").classList.remove("hidden");
  arayuzuBaslat();
  anahtarEkraniniGuncelle();
  sonucTablosunuGuncelle();
});

function arayuzuBaslat() {
  sekmeBilgisiniYaz();

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const hedef = btn.dataset.tab;
      if (hedef === "tab-scan" && !anahtariGetir()) {
        hataPenceresiAc("Cevap anahtarı kaydedilmeden öğrenci formu okutulamaz! Lütfen önce 000000000 numaralı cevap anahtarını okutun.");
        return;
      }

      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(hedef).classList.add("active");
      aktifSekme = hedef;
      dogrulamayiSifirla();

      const kameraAlani = document.getElementById("camera-section");
      if (hedef === "tab-results") {
        kameraAlani.classList.add("hidden");
      } else {
        kameraAlani.classList.remove("hidden");
        sekmeBilgisiniYaz();
      }
    });
  });

  document.getElementById("btnToggleCamera").addEventListener("click", kameraAcKapat);
  document.getElementById("btnTorch").addEventListener("click", fenerAcKapat);

  document.getElementById("btnDeleteKey").addEventListener("click", () => {
    localStorage.removeItem(ANAHTAR_KEY);
    anahtarEkraniniGuncelle();
    bilgiMesajiGoster("Cevap anahtarı silindi. Yeni anahtar okutabilirsiniz.");
  });

  document.getElementById("btnSaveManualName").addEventListener("click", () => {
    const girilenAd = document.getElementById("manualStudentName").value.trim();
    if (!girilenAd || sonKayitIndex === null) return;

    const sonuclar = sonuclariGetir();
    if (sonuclar[sonKayitIndex]) {
      sonuclar[sonKayitIndex].name = girilenAd;
      localStorage.setItem(SONUC_KEY, JSON.stringify(sonuclar));
      sonucTablosunuGuncelle();
      document.getElementById("manualNameBox").classList.add("hidden");
      bilgiMesajiGoster("Öğrenci adı kaydedildi: " + girilenAd);
    }
  });

  document.getElementById("btnExportCsv").addEventListener("click", csvIndir);

  document.getElementById("btnClearResults").addEventListener("click", () => {
    if (confirm("Tüm öğrenci sonuçları silinecek (cevap anahtarı korunacaktır). Onaylıyor musunuz?")) {
      localStorage.removeItem(SONUC_KEY);
      sonucTablosunuGuncelle();
      document.getElementById("lastScanCard").classList.add("hidden");
      bilgiMesajiGoster("Öğrenci sonuçları silindi.");
    }
  });

  document.getElementById("btnCloseModal").addEventListener("click", () => {
    document.getElementById("blockingModal").classList.add("hidden");
  });
}

function sekmeBilgisiniYaz() {
  const info = document.getElementById("tab-info-text");
  if (aktifSekme === "tab-key") {
    info.innerHTML = "<strong>1. Cevap anahtarını tanımla:</strong> Formun ÜST KENARI kameranın SOLUNA bakmalıdır. Öğrenci numarası <strong>000000000</strong> olan formu okutun.";
  } else if (aktifSekme === "tab-scan") {
    info.innerHTML = "<strong>2. Öğrenci formunu tara:</strong> Formun ÜST KENARI kameranın SOLUNA bakmalıdır. Dört köşe işaretini kadrajda tutun.";
  }
}

async function kameraAcKapat() {
  const btn = document.getElementById("btnToggleCamera");
  if (kameraAkisi) {
    kamerayiDurdur();
    btn.textContent = "📷 Kamerayı aç";
    document.getElementById("statusLine").textContent = "Kamera kapatıldı.";
    return;
  }

  try {
    kameraAkisi = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false
    });
    const video = document.getElementById("video");
    video.srcObject = kameraAkisi;
    videoTrack = kameraAkisi.getVideoTracks()[0];
    btn.textContent = "⏹️ Kamerayı kapat";
    document.getElementById("statusLine").textContent = "Form aranıyor... Üst kenar sola bakmalı.";
    video.onloadedmetadata = () => {
      goruntuIslemeyiBaslat();
    };
  } catch (err) {
    hataPenceresiAc("Kamera izni verilmedi veya cihaz kamerasına erişilemedi: " + err.message);
  }
}

function kamerayiDurdur() {
  if (taramaDongusu) {
    cancelAnimationFrame(taramaDongusu);
    taramaDongusu = null;
  }
  if (kameraAkisi) {
    kameraAkisi.getTracks().forEach((t) => t.stop());
    kameraAkisi = null;
    videoTrack = null;
    fenerAcik = false;
  }
}

async function fenerAcKapat() {
  if (!videoTrack) {
    bilgiMesajiGoster("Önce kamerayı açmalısınız.");
    return;
  }
  const ozellikler = videoTrack.getCapabilities ? videoTrack.getCapabilities() : {};
  if (!ozellikler.torch) {
    bilgiMesajiGoster("Bu cihaz veya tarayıcı fener kontrolünü desteklemiyor.");
    return;
  }
  try {
    fenerAcik = !fenerAcik;
    await videoTrack.applyConstraints({ advanced: [{ torch: fenerAcik }] });
    document.getElementById("btnTorch").textContent = fenerAcik ? "🔦 Feneri kapat" : "🔦 Feneri aç";
  } catch (e) {
    bilgiMesajiGoster("Fener açılamadı.");
  }
}

function goruntuIslemeyiBaslat() {
  const video = document.getElementById("video");
  const overlay = document.getElementById("overlayCanvas");
  const pCanvas = document.getElementById("processCanvas");
  const oCtx = overlay.getContext("2d");
  const pCtx = pCanvas.getContext("2d", { willReadFrequently: true });
  let sonKareZamani = 0;

  function dongu(zaman) {
    if (!kameraAkisi) return;
    taramaDongusu = requestAnimationFrame(dongu);
    if (zaman - sonKareZamani < 120) return;
    sonKareZamani = zaman;
    if (video.readyState < 2) return;

    const w = 480;
    const h = Math.round((video.videoHeight / video.videoWidth) * w);
    pCanvas.width = w;
    pCanvas.height = h;
    overlay.width = w;
    overlay.height = h;

    pCtx.drawImage(video, 0, 0, w, h);
    oCtx.clearRect(0, 0, w, h);

    const imgData = pCtx.getImageData(0, 0, w, h);
    const ikiliGoruntu = siyahBeyazYap(imgData.data, w, h);
    const koseler = koseIsaretleriniBul(ikiliGoruntu, w, h);

    if (koseler.length === 4) {
      oCtx.strokeStyle = "#22c55e";
      oCtx.lineWidth = 3;
      koseler.forEach((m) => {
        oCtx.strokeRect(m.minX, m.minY, m.maxX - m.minX, m.maxY - m.minY);
      });

      const yonDurumu = yonKontrolEt(koseler);
      if (!yonDurumu.gecerli) {
        yonUyarisiGoster();
        dogrulamayiSifirla();
        return;
      }

      const duzeltilmis = perspektifDuzelt(pCtx, w, h, yonDurumu.siraliKoseler, 700, 1000);
      const okunan = formuOku(duzeltilmis, 700, 1000);
      okumayiDegerlendir(okunan);
    } else {
      document.getElementById("statusLine").textContent = `Köşe işaretleri aranıyor (${koseler.length}/4 bulundu)...`;
    }
  }
  taramaDongusu = requestAnimationFrame(dongu);
}

function siyahBeyazYap(rgba, w, h) {
  const gri = new Uint8Array(w * h);
  let toplam = 0;
  for (let i = 0, j = 0; i < rgba.length; i += 4, j++) {
    const g = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    gri[j] = g;
    toplam += g;
  }
  const esik = (toplam / gri.length) * 0.72;
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < gri.length; i++) {
    bin[i] = gri[i] < esik ? 1 : 0;
  }
  return bin;
}

function koseIsaretleriniBul(bin, w, h) {
  const ziyaret = new Uint8Array(w * h);
  const adaylar = [];
  const yigin = new Int32Array(w * h);

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = y * w + x;
      if (bin[idx] === 1 && !ziyaret[idx]) {
        let ust = 0;
        yigin[ust++] = idx;
        ziyaret[idx] = 1;
        let adet = 0, minX = x, maxX = x, minY = y, maxY = y;

        while (ust > 0) {
          const aktif = yigin[--ust];
          const cx = aktif % w;
          const cy = (aktif - cx) / w;
          adet++;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          const komsular = [aktif - 1, aktif + 1, aktif - w, aktif + w];
          for (let n of komsular) {
            if (n >= 0 && n < w * h && bin[n] === 1 && !ziyaret[n]) {
              ziyaret[n] = 1;
              yigin[ust++] = n;
            }
          }
        }

        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        const oran = bw / bh;
        const doluluk = adet / (bw * bh);

        if (bw >= 14 && bw <= 75 && oran > 0.75 && oran < 1.33 && doluluk > 0.22 && doluluk < 0.68) {
          const ortaX = Math.floor((minX + maxX) / 2);
          const ortaY = Math.floor((minY + maxY) / 2);
          if (bin[ortaY * w + ortaX] === 0) {
            const koseVurusu =
              bin[(minY + 1) * w + (minX + 1)] +
              bin[(minY + 1) * w + (maxX - 1)] +
              bin[(maxY - 1) * w + (minX + 1)] +
              bin[(maxY - 1) * w + (maxX - 1)];
            adaylar.push({
