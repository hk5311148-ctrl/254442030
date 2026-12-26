const ogrenciler = {
  "234442001": "Halil Arslan",
  "234442003": "Elif Karaca",
  "234442006": "Mert Yıldırım",
  "234442007": "Zeynep Aydın",
  "234442011": "Kerem Demir",
  "254442030": "Hacer Köse"
};

let aktifSekme = "tab-key", akis = null, track = null, fener = false, donguId = null;
let eslesme = 0, sonImza = null, uyariBitis = 0, sonIdx = null;

window.onload = function () {
  if (window.innerWidth > 900 && navigator.maxTouchPoints === 0) {
    document.getElementById("mobile-view").classList.add("hidden");
    document.getElementById("desktop-view").classList.remove("hidden");
    return;
  }
  document.getElementById("tab-info-text").textContent = "1. Cevap anahtarini tanimla: Formun UST KENARI kameranin SOLUNA bakmalidir. Ogrenci numarasi 000000000 olan formu okutun.";
  document.querySelectorAll(".tab-btn").forEach(function (btn) {
    btn.onclick = function () {
      const hedef = btn.dataset.tab;
      if (hedef === "tab-scan" && !localStorage.getItem("omr_key")) {
        uyariAc("Cevap anahtari kaydedilmeden ogrenci formu okutulamaz!");
        return;
      }
      document.querySelectorAll(".tab-btn").forEach(function (b) { b.classList.remove("active"); });
      document.querySelectorAll(".tab-content").forEach(function (c) { c.classList.remove("active"); });
      btn.classList.add("active");
      document.getElementById(hedef).classList.add("active");
      aktifSekme = hedef;
      eslesme = 0;
      sonImza = null;
      document.getElementById("camera-section").classList.toggle("hidden", hedef === "tab-results");
      document.getElementById("tab-info-text").textContent = hedef === "tab-key"
        ? "1. Cevap anahtarini tanimla: Formun UST KENARI kameranin SOLUNA bakmalidir. 000000000 nolu formu okutun."
        : "2. Ogrenci formunu tara: Formun UST KENARI kameranin SOLUNA bakmalidir.";
    };
  });

  document.getElementById("btnToggleCamera").onclick = kameraAcKapat;
  document.getElementById("btnTorch").onclick = fenerAcKapat;
  document.getElementById("btnCloseModal").onclick = function () {
    document.getElementById("blockingModal").classList.add("hidden");
  };
  document.getElementById("btnDeleteKey").onclick = function () {
    localStorage.removeItem("omr_key");
    anahtarCiz();
    mesaj("Cevap anahtari silindi.");
  };
  document.getElementById("btnClearResults").onclick = function () {
    if (confirm("Sonuclar silinsin mi? Cevap anahtari korunacaktir.")) {
      localStorage.removeItem("omr_res");
      tabloCiz();
      document.getElementById("lastScanCard").classList.add("hidden");
    }
  };
  document.getElementById("btnExportCsv").onclick = csvIndir;
  document.getElementById("btnSaveManualName").onclick = function () {
    const ad = document.getElementById("manualStudentName").value.trim();
    const list = JSON.parse(localStorage.getItem("omr_res") || "[]");
    if (ad && sonIdx !== null && list[sonIdx]) {
      list[sonIdx].name = ad;
      localStorage.setItem("omr_res", JSON.stringify(list));
      tabloCiz();
      document.getElementById("manualNameBox").classList.add("hidden");
      mesaj("Ogrenci adi kaydedildi.");
    }
  };
  anahtarCiz();
  tabloCiz();
};

function uyariAc(metin) {
  document.getElementById("blockingModalText").textContent = metin;
  document.getElementById("blockingModal").classList.remove("hidden");
}

function mesaj(m) {
  const t = document.getElementById("successPopup");
  t.textContent = m;
  t.classList.remove("hidden");
  setTimeout(function () { t.classList.add("hidden"); }, 3000);
}

async function kameraAcKapat() {
  const btn = document.getElementById("btnToggleCamera");
  if (akis) {
    cancelAnimationFrame(donguId);
    akis.getTracks().forEach(function (t) { t.stop(); });
    akis = null;
    track = null;
    btn.textContent = "Kamerayi ac";
    document.getElementById("statusLine").textContent = "Kamera kapatildi.";
    return;
  }
  try {
    akis = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false
    });
    const v = document.getElementById("video");
    v.srcObject = akis;
    track = akis.getVideoTracks()[0];
    btn.textContent = "Kamerayi kapat";
    document.getElementById("statusLine").textContent = "Form araniyor... Ust kenar sola bakmali.";
    v.onloadedmetadata = function () { islemeBaslat(); };
  } catch (e) {
    uyariAc("Kamera acilamadi: " + e.message);
  }
}

async function fenerAcKapat() {
  if (!track) return mesaj("Once kamerayi acin.");
  const cap = track.getCapabilities ? track.getCapabilities() : {};
  if (!cap.torch) return mesaj("Bu cihaz feneri desteklemiyor.");
  fener = !fener;
  await track.applyConstraints({ advanced: [{ torch: fener }] });
  document.getElementById("btnTorch").textContent = fener ? "Feneri kapat" : "Feneri ac";
}

function islemeBaslat() {
  const v = document.getElementById("video");
  const ov = document.getElementById("overlayCanvas");
  const pc = document.getElementById("processCanvas");
  const oCtx = ov.getContext("2d");
  const pCtx = pc.getContext("2d", { willReadFrequently: true });
  let sonZaman = 0;

  function dongu(t) {
    if (!akis) return;
    donguId = requestAnimationFrame(dongu);
    if (t - sonZaman < 130 || v.readyState < 2) return;
    sonZaman = t;
    const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * w);
    pc.width = w; pc.height = h; ov.width = w; ov.height = h;
    pCtx.drawImage(v, 0, 0, w, h);
    oCtx.clearRect(0, 0, w, h);

    const data = pCtx.getImageData(0, 0, w, h).data;
    const bin = ikiliYap(data, w, h);
    const koseler = koseBul(bin, w, h);

    if (koseler.length === 4) {
      oCtx.strokeStyle = "#22c55e";
      oCtx.lineWidth = 3;
      koseler.forEach(function (m) { oCtx.strokeRect(m.minX, m.minY, m.maxX - m.minX, m.maxY - m.minY); });
      const yon = yonKontrol(koseler);
      if (!yon.ok) {
        document.getElementById("orientationBanner").classList.remove("hidden");
        uyariBitis = Date.now() + 2200;
        setTimeout(function () { if (Date.now() >= uyariBitis) document.getElementById("orientationBanner").classList.add("hidden"); }, 2250);
        eslesme = 0;
        sonImza = null;
        return;
      }
      const duz = perspektif(pCtx, w, h, yon.pts, 700, 1000);
      dogrula(oku(duz, 700, 1000));
    } else {
      document.getElementById("statusLine").textContent = "Kose isaretleri araniyor (" + koseler.length + "/4)...";
    }
  }
  donguId = requestAnimationFrame(dongu);
}

function ikiliYap(rgba, w, h) {
  const gri = new Uint8Array(w * h);
  let top = 0;
  for (let i = 0, j = 0; i < rgba.length; i += 4, j++) {
    const g = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    gri[j] = g;
    top += g;
  }
  const esik = (top / gri.length) * 0.72;
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < gri.length; i++) bin[i] = gri[i] < esik ? 1 : 0;
  return bin;
}

function koseBul(bin, w, h) {
  const ziy = new Uint8Array(w * h), aday = [], yig = new Int32Array(w * h);
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = y * w + x;
      if (bin[idx] === 1 && !ziy[idx]) {
        let ust = 0;
        yig[ust++] = idx;
        ziy[idx] = 1;
        let adet = 0, minX = x, maxX = x, minY = y, maxY = y;
        while (ust > 0) {
          const cur = yig[--ust], cx = cur % w, cy = (cur - cx) / w;
          adet++;
          if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
          const komsu = [cur - 1, cur + 1, cur - w, cur + w];
          for (let n of komsu) {
            if (n >= 0 && n < w * h && bin[n] === 1 && !ziy[n]) { ziy[n] = 1; yig[ust++] = n; }
          }
        }
        const bw = maxX - minX + 1, bh = maxY - minY + 1, oran = bw / bh, dol = adet / (bw * bh);
        if (bw >= 14 && bw <= 75 && oran > 0.75 && oran < 1.33 && dol > 0.22 && dol < 0.68) {
          if (bin[Math.floor((minY + maxY) / 2) * w + Math.floor((minX + maxX) / 2)] === 0) {
            const kose = bin[(minY + 1) * w + (minX + 1)] + bin[(minY + 1) * w + (maxX - 1)] + bin[(maxY - 1) * w + (minX + 1)] + bin[(maxY - 1) * w + (maxX - 1)];
            aday.push({ cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, minX, maxX, minY, maxY, daire: kose <= 1 });
          }
        }
      }
    }
  }
  aday.sort(function (a, b) { return (b.maxX - b.minX) - (a.maxX - a.minX); });
  return aday.slice(0, 4);
}

function yonKontrol(k) {
  const dList = k.filter(function (m) { return m.daire; });
  if (dList.length !== 1) return { ok: false };
  const d = dList[0], mx = k.reduce(function (s, m) { return s + m.cx; }, 0) / 4, my = k.reduce(function (s, m) { return s + m.cy; }, 0) / 4;
  if (!(d.cx > mx && d.cy < my)) return { ok: false };
  let tl, tr, bl, br;
  k.forEach(function (m) {
    if (m.cx < mx && m.cy > my) tl = m;
    else if (m.cx < mx && m.cy < my) tr = m;
    else if (m.cx > mx && m.cy > my) bl = m;
    else br = m;
  });
  return (tl && tr && bl && br) ? { ok: true, pts: [tl, tr, br, bl] } : { ok: false };
}

function perspektif(ctx, sw, sh, sPts, dw, dh) {
  const src = ctx.getImageData(0, 0, sw, sh).data, wc = document.getElementById("warpedCanvas");
  wc.width = dw; wc.height = dh;
  const wCtx = wc.getContext("2d"), dst = wCtx.createImageData(dw, dh);
  const dPts = [{ x: 35, y: 35 }, { x: dw - 35, y: 35 }, { x: dw - 35, y: dh - 35 }, { x: 35, y: dh - 35 }];
  const A = [], B = [];
  for (let i = 0; i < 4; i++) {
    const x = dPts[i].x, y = dPts[i].y, u = sPts[i].x, v = sPts[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
  }
  for (let i = 0; i < 8; i++) {
    let mr = i;
    for (let k = i + 1; k < 8; k++) if (Math.abs(A[k][i]) > Math.abs(A[mr][i])) mr = k;
    const tA = A[i]; A[i] = A[mr]; A[mr] = tA;
    const tB = B[i]; B[i] = B[mr]; B[mr] = tB;
