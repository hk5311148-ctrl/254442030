const ogr = { "234442001": "Halil Arslan", "234442003": "Elif Karaca", "234442006": "Mert Yıldırım", "234442007": "Zeynep Aydın", "234442011": "Kerem Demir", "254442030": "Hacer Köse" };
let sekme = "tab-key", akis = null, track = null, fener = false, loopId = null, eslesme = 0, sonImza = "", uyariT = 0, sonIdx = null;
const $ = (id) => document.getElementById(id);

window.onload = function () {
  if (window.innerWidth > 900 && navigator.maxTouchPoints === 0) { $("mobile-view").classList.add("hidden"); $("desktop-view").classList.remove("hidden"); return; }
  $("tab-info-text").textContent = "1. Cevap anahtarini tanimla: Formun UST KENARI kameranin SOLUNA bakmalidir. 000000000 nolu formu okutun.";
  document.querySelectorAll(".tab-btn").forEach(b => b.onclick = () => {
    const h = b.dataset.tab;
    if (h === "tab-scan" && !localStorage.getItem("omr_k")) return uyari("Cevap anahtari kaydedilmeden ogrenci formu okutulamaz!");
    document.querySelectorAll(".tab-btn,.tab-content").forEach(x => x.classList.remove("active"));
    b.classList.add("active"); $(h).classList.add("active"); sekme = h; eslesme = 0; sonImza = "";
    $("camera-section").classList.toggle("hidden", h === "tab-results");
    $("tab-info-text").textContent = h === "tab-key" ? "1. Cevap anahtarini tanimla: Formun UST KENARI kameranin SOLUNA bakmalidir. 000000000 nolu formu okutun." : "2. Ogrenci formunu tara: Formun UST KENARI kameranin SOLUNA bakmalidir.";
  });
  $("btnToggleCamera").onclick = kamAcKapat; $("btnTorch").onclick = fenerAcKapat;
  $("btnCloseModal").onclick = () => $("blockingModal").classList.add("hidden");
  $("btnDeleteKey").onclick = () => { localStorage.removeItem("omr_k"); anahtarCiz(); bilgi("Cevap anahtari silindi."); };
  $("btnClearResults").onclick = () => { if (confirm("Sonuclar silinsin mi?")) { localStorage.removeItem("omr_r"); tabloCiz(); $("lastScanCard").classList.add("hidden"); } };
  $("btnExportCsv").onclick = csvIndir;
  $("btnSaveManualName").onclick = () => {
    const ad = $("manualStudentName").value.trim(), l = JSON.parse(localStorage.getItem("omr_r") || "[]");
    if (ad && sonIdx !== null && l.at(sonIdx)) { l.at(sonIdx).name = ad; localStorage.setItem("omr_r", JSON.stringify(l)); tabloCiz(); $("manualNameBox").classList.add("hidden"); bilgi("Kaydedildi."); }
  };
  anahtarCiz(); tabloCiz();
};

function uyari(m) { $("blockingModalText").textContent = m; $("blockingModal").classList.remove("hidden"); }
function bilgi(m) { const t = $("successPopup"); t.textContent = m; t.classList.remove("hidden"); setTimeout(() => t.classList.add("hidden"), 3000); }

async function kamAcKapat() {
  const btn = $("btnToggleCamera");
  if (akis) { cancelAnimationFrame(loopId); akis.getTracks().forEach(t => t.stop()); akis = null; track = null; btn.textContent = "Kamerayi ac"; $("statusLine").textContent = "Kamera kapatildi."; return; }
  try {
    akis = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    const v = $("video"); v.srcObject = akis; track = akis.getVideoTracks().at(0);
    btn.textContent = "Kamerayi kapat"; $("statusLine").textContent = "Form araniyor... Ust kenar sola bakmali.";
    v.onloadedmetadata = () => islemeBasla();
  } catch (e) { uyari("Kamera acilamadi: " + e.message); }
}

async function fenerAcKapat() {
  if (!track) return bilgi("Once kamerayi acin.");
  const cap = track.getCapabilities ? track.getCapabilities() : {};
  if (!cap.torch) return bilgi("Bu cihaz feneri desteklemiyor.");
  fener = !fener; await track.applyConstraints({ advanced: new Array({ torch: fener }) });
  $("btnTorch").textContent = fener ? "Feneri kapat" : "Feneri ac";
}

function islemeBasla() {
  const v = $("video"), ov = $("overlayCanvas"), pc = $("processCanvas"), oCtx = ov.getContext("2d"), pCtx = pc.getContext("2d", { willReadFrequently: true });
  let sonZ = 0;
  function dongu(t) {
    if (!akis) return;
    loopId = requestAnimationFrame(dongu);
    if (t - sonZ < 140 || v.readyState < 2) return;
    sonZ = t;
    const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * w);
    pc.width = w; pc.height = h; ov.width = w; ov.height = h;
    pCtx.drawImage(v, 0, 0, w, h); oCtx.clearRect(0, 0, w, h);
    const d = pCtx.getImageData(0, 0, w, h).data, gri = new Uint8Array(w * h); let top = 0;
    for (let i = 0, j = 0; i < d.length; i += 4, j++) { const g = (d.at(i) * 77 + d.at(i + 1) * 150 + d.at(i + 2) * 29) >> 8; gri.set(new Array(g), j); top += g; }
    const esik = (top / gri.length) * 0.72, bin = new Uint8Array(w * h);
    for (let i = 0; i < gri.length; i++) bin.set(new Array(gri.at(i) < esik ? 1 : 0), i);
    const kose = koseBul(bin, w, h);
    if (kose.length === 4) {
      oCtx.strokeStyle = "#22c55e"; oCtx.lineWidth = 3;
      kose.forEach(m => oCtx.strokeRect(m.minX, m.minY, m.maxX - m.minX, m.maxY - m.minY));
      const dList = kose.filter(m => m.daire), mx = kose.reduce((s, m) => s + m.cx, 0) / 4, my = kose.reduce((s, m) => s + m.cy, 0) / 4;
      if (dList.length !== 1 || !(dList.at(0).cx > mx && dList.at(0).cy < my)) {
        $("orientationBanner").classList.remove("hidden"); uyariT = Date.now() + 2200;
        setTimeout(() => { if (Date.now() >= uyariT) $("orientationBanner").classList.add("hidden"); }, 2250);
        eslesme = 0; sonImza = ""; return;
      }
      let tl, tr, bl, br;
      kose.forEach(m => { if (m.cx < mx && m.cy > my) tl = m; else if (m.cx < mx && m.cy < my) tr = m; else if (m.cx > mx && m.cy > my) bl = m; else br = m; });
      if (tl && tr && bl && br) dogrula(oku(perspektif(pCtx, w, h, new Array(tl, tr, br, bl), 700, 1000), 700, 1000));
    } else $("statusLine").textContent = "Kose isaretleri araniyor (" + kose.length + "/4)...";
  }
  loopId = requestAnimationFrame(dongu);
}

function koseBul(bin, w, h) {
  const ziy = new Uint8Array(w * h), aday = new Array(), yig = new Int32Array(w * h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const idx = y * w + x;
    if (bin.at(idx) === 1 && !ziy.at(idx)) {
      let ust = 0; yig.set(new Array(idx), ust++); ziy.set(new Array(1), idx);
      let adet = 0, minX = x, maxX = x, minY = y, maxY = y;
      while (ust > 0) {
        const c = yig.at(--ust), cx = c % w, cy = (c - cx) / w; adet++;
        if (cx < minX) minX = cx; if (cx > maxX) maxX = cx; if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
        new Array(c - 1, c + 1, c - w, c + w).forEach(n => { if (n >= 0 && n < w * h && bin.at(n) === 1 && !ziy.at(n)) { ziy.set(new Array(1), n); yig.set(new Array(n), ust++); } });
      }
      const bw = maxX - minX + 1, bh = maxY - minY + 1, oran = bw / bh, dol = adet / (bw * bh);
      if (bw >= 14 && bw <= 75 && oran > 0.75 && oran < 1.33 && dol > 0.22 && dol < 0.68 && bin.at(Math.floor((minY + maxY) / 2) * w + Math.floor((minX + maxX) / 2)) === 0) {
        const kv = bin.at((minY + 1) * w + (minX + 1)) + bin.at((minY + 1) * w + (maxX - 1)) + bin.at((maxY - 1) * w + (minX + 1)) + bin.at((maxY - 1) * w + (maxX - 1));
        aday.push({ cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, minX, maxX, minY, maxY, daire: kv <= 1 });
      }
    }
  }
  aday.sort((a, b) => (b.maxX - b.minX) - (a.maxX - a.minX)); return aday.slice(0, 4);
}

function perspektif(ctx, sw, sh, sPts, dw, dh) {
  const src = ctx.getImageData(0, 0, sw, sh).data, wc = $("warpedCanvas"); wc.width = dw; wc.height = dh;
  const wCtx = wc.getContext("2d"), dst = wCtx.createImageData(dw, dh), dPts = new Array({ x: 35, y: 35 }, { x: dw - 35, y: 35 }, { x: dw - 35, y: dh - 35 }, { x: 35, y: dh - 35 });
  const A = new Array(), B = new Array();
  for (let i = 0; i < 4; i++) { const x = dPts.at(i).x, y = dPts.at(i).y, u = sPts.at(i).x, v = sPts.at(i).y; A.push(new Array(x, y, 1, 0, 0, 0, -u * x, -u * y)); B.push(u); A.push(new Array(0, 0, 0, x, y, 1, -v * x, -v * y)); B.push(v); }
  for (let i = 0; i < 8; i++) {
    let mr = i; for (let k = i + 1; k < 8; k++) if (Math.abs(A.at(k).at(i)) > Math.abs(A.at(mr).at(i))) mr = k;
    const tA = A.at(i); A.splice(i, 1, A.at(mr)); A.splice(mr, 1, tA); const tB = B.at(i); B.splice(i, 1, B.at(mr)); B.splice(mr, 1, tB);
    for (let k = i + 1; k < 8; k++) { const c = -A.at(k).at(i) / A.at(i).at(i); for (let j = i; j < 8; j++) A.at(k).splice(j, 1, i === j ? 0 : A.at(k).at(j) + c * A.at(i).at(j)); B.splice(k, 1, B.at(k) + c * B.at(i)); }
  }
  const H = new Array(8).fill(0);
  for (let i = 7; i >= 0; i--) { H.splice(i, 1, B.at(i) / A.at(i).at(i)); for (let k = i - 1; k >= 0; k--) B.splice(k, 1, B.at(k) - A.at(k).at(i) * H.at(i)); }
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
    const p = H.at(6) * x + H.at(7) * y + 1, sx = Math.round((H.at(0) * x + H.at(1) * y + H.at(2)) / p), sy = Math.round((H.at(3) * x + H.at(4) * y + H.at(5)) / p), di = (y * dw + x) * 4;
    if (sx >= 0 && sx < sw && sy >= 0 && sy < sh) { const si = (sy * sw + sx) * 4, g = (src.at(si) * 77 + src.at(si + 1) * 150 + src.at(si + 2) * 29) >> 8; dst.data.set(new Array(g, g, g, 255), di); }
  }
  wCtx.putImageData(dst, 0, 0); return dst.data;
}

function doluluk(g, w, h, cx, cy) {
  let k = 0, t = 0;
  for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) if (dx * dx + dy * dy <= 64) { const px = Math.round(cx + dx), py = Math.round(cy + dy); if (px >= 0 && px < w && py >= 0 && py < h) { if (g.at((py * w + px) * 4) < 135) k++; t++; } }
  return t > 0 ? Math.round((k / t) * 100) : 0;
}

function oku(g, w, h) {
  let no = "";
  for (let c = 0; c < 9; c++) { let br = "?", mf = 0; for (let d = 0; d <= 9; d++) { const f = doluluk(g, w, h, 165 + c * 32, 212 + d * 23.5); if (f > mf) { mf = f; br = String(d); } } no += mf >= 42 ? br : "?"; }
  const opts = "A,B,C,D,E".split(","), ans = new Array(), cols = "105,315,525".split(",").map(Number);
  for (let q = 0; q < 25; q++) {
    const bx = cols.at(Math.floor(q / 10)), cy = 515 + (q % 10) * 40, mk = new Array(); let hi = 0;
