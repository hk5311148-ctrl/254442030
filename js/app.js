document.addEventListener('DOMContentLoaded', () => {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  const STUDENTS = {
    '234442001': 'Halil Arslan',
    '234442003': 'Elif Karaca',
    '234442006': 'Mert Yıldırım',
    '234442007': 'Zeynep Aydın',
    '234442011': 'Kerem Demir',
    '254442030': 'Hacer KÖSE'
  };

  const KEY_STORAGE = 'omr_answer_key_v1';
  const RESULTS_STORAGE = 'omr_student_results_v1';

  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth <= 820;
  const desktopView = document.getElementById('desktop-view');
  const mobileView = document.getElementById('mobile-view');

  if (!isMobile) {
    desktopView.classList.remove('hidden');
    return;
  }
  mobileView.classList.remove('hidden');

  let activeTab = 'anahtar', stream = null, torchOn = false, scanInterval = null;
  let verifyBuffer = [], orientWarningTimer = null, lastScannedStudentNo = null;

  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');
  const cameraSection = document.getElementById('camera-section');
  const video = document.getElementById('video');
  const overlayCanvas = document.getElementById('overlayCanvas');
  const procCanvas = document.getElementById('procCanvas');
  const btnToggleCam = document.getElementById('btn-toggle-cam');
  const btnTorch = document.getElementById('btn-torch');
  const cameraInfo = document.getElementById('camera-info');
  const stepIndicator = document.getElementById('step-indicator');
  const orientWarning = document.getElementById('orientation-warning');
  const threeStepCheck = document.getElementById('threeStepCheck');

  const keyStatusBadge = document.getElementById('key-status-badge');
  const keyGrid = document.getElementById('key-grid');
  const btnClearKey = document.getElementById('btn-clear-key');

  const manualNameBox = document.getElementById('manual-name-box');
  const manualStudentName = document.getElementById('manualStudentName');
  const btnSaveManualName = document.getElementById('btn-save-manual-name');
  const studentResultSummary = document.getElementById('student-result-summary');
  const cardLegend = document.getElementById('card-legend');
  const studentGrid = document.getElementById('student-grid');

  const resultsTbody = document.getElementById('results-tbody');
  const btnExportCsv = document.getElementById('btn-export-csv');
  const btnClearResults = document.getElementById('btn-clear-results');

  const popupSuccess = document.getElementById('popup-success');
  const popupErrorBackdrop = document.getElementById('popup-error-backdrop');
  const btnCloseError = document.getElementById('btn-close-error');

  function showSuccessPopup(msg) {
    popupSuccess.textContent = msg;
    popupSuccess.classList.remove('hidden');
    setTimeout(() => popupSuccess.classList.add('hidden'), 3000);
  }

  function showMandatoryError() { popupErrorBackdrop.classList.remove('hidden'); }
  btnCloseError.addEventListener('click', () => popupErrorBackdrop.classList.add('hidden'));

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      if (target === 'tarama' && !getAnswerKey()) { showMandatoryError(); return; }
      activeTab = target; verifyBuffer = [];
      tabBtns.forEach(b => b.classList.toggle('active', b === btn));
      tabContents.forEach(c => c.classList.toggle('active', c.id === `tab-${target}`));
      if (target === 'sonuclar') { cameraSection.classList.add('hidden'); renderResultsTable(); }
      else cameraSection.classList.remove('hidden');
    });
  });

  function getAnswerKey() { const raw = localStorage.getItem(KEY_STORAGE); return raw ? JSON.parse(raw) : null; }
  function saveAnswerKey(ans) { localStorage.setItem(KEY_STORAGE, JSON.stringify(ans)); renderAnswerKey(); }
  function getResults() { const raw = localStorage.getItem(RESULTS_STORAGE); return raw ? JSON.parse(raw) : []; }
  function saveResults(list) { localStorage.setItem(RESULTS_STORAGE, JSON.stringify(list)); renderResultsTable(); }

  function renderAnswerKey() {
    const key = getAnswerKey();
    if (!key) {
      keyStatusBadge.textContent = 'Cevap anahtarı tanımlı değil';
      keyStatusBadge.className = 'status-pill status-empty';
      keyGrid.classList.add('hidden'); btnClearKey.classList.add('hidden');
      return;
    }
    keyStatusBadge.textContent = 'Cevap anahtarı kaydedildi. Öğrenci formları okutulabilir.';
    keyStatusBadge.className = 'status-pill status-ok';
    keyGrid.innerHTML = '';
    key.forEach(item => {
      const div = document.createElement('div');
      div.className = 'q-box';
      div.innerHTML = `<span class="q-num">${item.q}. soru</span><span class="q-ans">${item.value === 'BOŞ' ? '-' : item.value}</span><span class="q-fill">%${item.fill} dolu</span>`;
      keyGrid.appendChild(div);
    });
    keyGrid.classList.remove('hidden'); btnClearKey.classList.remove('hidden');
  }

  btnClearKey.addEventListener('click', () => {
    localStorage.removeItem(KEY_STORAGE); verifyBuffer = []; renderAnswerKey();
    showSuccessPopup('Cevap anahtarı silindi. Yeniden okutabilirsiniz.');
  });
  btnToggleCam.addEventListener('click', async () => {
    if (stream) { stopCamera(); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: 'environment' } }, audio: false })
        .catch(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }));
      video.srcObject = stream;
      btnToggleCam.textContent = 'Kamerayı kapat';
      cameraInfo.textContent = 'Kamera aktif. Formun ÜST KENARI SOLA bakacak şekilde hizalayın.';
      verifyBuffer = [];
      scanInterval = setInterval(runOMRLoop, 350);
    } catch { cameraInfo.textContent = 'Kamera izni alınamadı veya cihazda kamera bulunamadı.'; }
  });

  function stopCamera() {
    if (scanInterval) clearInterval(scanInterval);
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    torchOn = false; btnToggleCam.textContent = 'Kamerayı aç'; btnTorch.textContent = 'Feneri aç';
    cameraInfo.textContent = 'Kamera kapatıldı.';
  }

  btnTorch.addEventListener('click', async () => {
    if (!stream) { cameraInfo.textContent = 'Feneri kullanmak için önce kamerayı açın.'; return; }
    const track = stream.getVideoTracks()[0];
    const cap = track.getCapabilities ? track.getCapabilities() : {};
    if (!cap.torch) { cameraInfo.textContent = 'Bu cihaz veya kamera fener kontrolünü desteklemiyor.'; return; }
    torchOn = !torchOn;
    await track.applyConstraints({ advanced: [{ torch: torchOn }] });
    btnTorch.textContent = torchOn ? 'Feneri kapat' : 'Feneri aç';
  });

  function runOMRLoop() {
    if (!stream || video.readyState < 2) return;
    const result = OMRProcessor.processFrame(video, procCanvas, overlayCanvas);
    if (result.status === 'wrong_orientation') {
      orientWarning.classList.remove('hidden');
      clearTimeout(orientWarningTimer);
      orientWarningTimer = setTimeout(() => orientWarning.classList.add('hidden'), 2200);
      verifyBuffer = []; return;
    }
    if (result.status !== 'ok') return;

    const sig = result.studentNo + '|' + result.answers.map(a => a.value).join(',');
    if (threeStepCheck.checked) {
      if (verifyBuffer.length > 0 && verifyBuffer[0] !== sig) {
        verifyBuffer = [sig]; showStepBadge('✓ 1/3'); return;
      }
      verifyBuffer.push(sig);
      if (verifyBuffer.length === 1) { showStepBadge('✓ 1/3'); return; }
      if (verifyBuffer.length === 2) { showStepBadge('✓ 2/3'); return; }
      verifyBuffer = [];
    }
    handleValidatedRead(result);
  }

  function showStepBadge(text) {
    stepIndicator.textContent = text;
    stepIndicator.classList.remove('hidden');
    setTimeout(() => stepIndicator.classList.add('hidden'), 1000);
  }

  function handleValidatedRead(data) {
    if (activeTab === 'anahtar') {
      if (data.studentNo !== '000000000') {
        cameraInfo.textContent = `Okunan numara (${data.studentNo}) cevap anahtarı değil! 000000000 olmalıdır.`; return;
      }
      saveAnswerKey(data.answers);
      showSuccessPopup('Cevap anahtarı başarıyla okundu ve kaydedildi!');
      return;
    }
    if (activeTab === 'tarama') {
      const key = getAnswerKey();
      if (!key) { showMandatoryError(); return; }
      if (data.studentNo === '000000000') { cameraInfo.textContent = '000000000 cevap anahtarıdır. Öğrenci formu okutun.'; return; }
      evaluateStudentForm(data, key);
    }
  }

  function evaluateStudentForm(data, key) {
    let correct = 0, wrong = 0, empty = 0, totalQ = 0;
    const items = [];
    for (let i = 0; i < 25; i++) {
      const k = key[i].value, s = data.answers[i].value, fill = data.answers[i].fill;
      if (['A', 'B', 'C', 'D', 'E'].includes(k)) {
        totalQ++;
        if (s === 'BOŞ') { empty++; items.push({ q: i + 1, label: 'BOŞ', fill, cls: 'card-blue' }); }
        else if (s === 'MÜKERRER') { wrong++; items.push({ q: i + 1, label: 'MÜKERRER', fill, cls: 'card-yellow' }); }
        else if (s === k) { correct++; items.push({ q: i + 1, label: s, fill, cls: 'card-green' }); }
        else { wrong++; items.push({ q: i + 1, label: s, fill, cls: 'card-red' }); }
      } else {
        items.push({ q: i + 1, label: s === 'BOŞ' ? '-' : s, fill, cls: 'card-blue' });
      }
    }
    const score = totalQ > 0 ? Math.round((correct / totalQ) * 100) : 0;
    const knownName = STUDENTS[data.studentNo];
    const displayName = knownName || 'Sistemde bulunamadı';
    lastScannedStudentNo = data.studentNo;
    if (!knownName) { manualNameBox.classList.remove('hidden'); manualStudentName.value = ''; }
    else manualNameBox.classList.add('hidden');

    studentResultSummary.innerHTML = `<strong>Öğrenci:</strong> ${data.studentNo} (${displayName})<br/><strong>Puan:</strong> ${score} · <strong>Doğru:</strong> ${correct} · <strong>Yanlış:</strong> ${wrong} · <strong>Boş:</strong> ${empty}`;
    studentResultSummary.classList.remove('hidden'); cardLegend.classList.remove('hidden');
    studentGrid.innerHTML = '';
    items.forEach(it => {
      const d = document.createElement('div'); d.className = `q-box ${it.cls}`;
      d.innerHTML = `<span class="q-num">${it.q}. soru</span><span class="q-ans">${it.label}</span><span class="q-fill">%${it.fill} dolu</span>`;
      studentGrid.appendChild(d);
    });
    studentGrid.classList.remove('hidden');

    const results = getResults().filter(r => r.studentNo !== data.studentNo);
    results.push({ studentNo: data.studentNo, name: displayName, score, correct, wrong, empty });
    saveResults(results);
    showSuccessPopup(`Okuma tamamlandı! Öğrenci: ${data.studentNo} · Puan: ${score}`);
  }

  btnSaveManualName.addEventListener('click', () => {
    const val = manualStudentName.value.trim();
    if (!val || !lastScannedStudentNo) return;
    const results = getResults();
    const target = results.find(r => r.studentNo === lastScannedStudentNo);
    if (target) { target.name = val; saveResults(results); manualNameBox.classList.add('hidden'); showSuccessPopup('Öğrenci adı kaydedildi.'); }
  });

  function renderResultsTable() {
    const results = getResults(); resultsTbody.innerHTML = '';
    if (!results.length) { resultsTbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#94a3b8;">Henüz kayıtlı sonuç yok.</td></tr>'; return; }
    results.forEach(r => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${r.studentNo}</td><td>${r.name}</td><td><strong>${r.score}</strong></td><td>${r.correct}</td><td>${r.wrong}</td><td>${r.empty}</td>`;
      resultsTbody.appendChild(tr);
    });
  }

  btnExportCsv.addEventListener('click', () => {
    const results = getResults(); if (!results.length) return;
    const lines = ['Öğrenci No;Ad Soyad;Puan;Doğru;Yanlış;Boş', ...results.map(r => `${r.studentNo};${r.name};${r.score};${r.correct};${r.wrong};${r.empty}`)];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'omr_sinav_sonuclari.csv'; a.click();
  });

  btnClearResults.addEventListener('click', () => {
    if (confirm('Tüm sonuçlar silinecek (Cevap anahtarı korunacaktır). Onaylıyor musunuz?')) {
      localStorage.removeItem(RESULTS_STORAGE); renderResultsTable();
      showSuccessPopup('Sonuçlar silindi; cevap anahtarı korundu.');
    }
  });

  renderAnswerKey(); renderResultsTable();
});
