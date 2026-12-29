const OMRProcessor = (() => {
  function computeHomography(srcPts, dstPts) {
    const A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = srcPts[i], [u, v] = dstPts[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
    }
    const n = 8;
    for (let i = 0; i < n; i++) {
      let maxRow = i;
      for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
      [A[i], A[maxRow]] = [A[maxRow], A[i]]; [B[i], B[maxRow]] = [B[maxRow], B[i]];
      if (Math.abs(A[i][i]) < 1e-8) return null;
      for (let k = i + 1; k < n; k++) {
        const c = -A[k][i] / A[i][i];
        for (let j = i; j < n; j++) A[k][j] = i === j ? 0 : A[k][j] + c * A[i][j];
        B[k] += c * B[i];
      }
    }
    const h = new Array(9); h[8] = 1;
    for (let i = n - 1; i >= 0; i--) {
      h[i] = B[i] / A[i][i];
      for (let k = i - 1; k >= 0; k--) B[k] -= A[k][i] * h[i];
    }
    return h;
  }

  function applyHomography(H, u, v) {
    const d = H[6] * u + H[7] * v + H[8];
    return [(H[0] * u + H[1] * v + H[2]) / d, (H[3] * u + H[4] * v + H[5]) / d];
  }

  function findMarkers(binary, w, h) {
    const visited = new Uint8Array(w * h);
    const candidates = [];
    const stack = new Int32Array(w * h);
    for (let y = 4; y < h - 4; y++) {
      for (let x = 4; x < w - 4; x++) {
        const idx = y * w + x;
        if (binary[idx] === 1 && !visited[idx]) {
          let sp = 0; stack[sp++] = idx; visited[idx] = 1;
          let minX = x, maxX = x, minY = y, maxY = y, area = 0;
          while (sp > 0) {
            const curr = stack[--sp];
            const cx = curr % w, cy = (curr / w) | 0;
            area++;
            if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
            const nbs = [curr - 1, curr + 1, curr - w, curr + w];
            for (let k = 0; k < 4; k++) {
              const nb = nbs[k];
              if (nb >= 0 && nb < w * h && binary[nb] === 1 && !visited[nb]) {
                visited[nb] = 1; stack[sp++] = nb;
              }
            }
          }
          const bw = maxX - minX + 1, bh = maxY - minY + 1, aspect = bw / bh;
          if (bw >= 12 && bw <= w * 0.14 && aspect > 0.72 && aspect < 1.38 && area > 35) {
            const midX = ((minX + maxX) / 2) | 0, midY = ((minY + maxY) / 2) | 0;
            if (binary[midY * w + midX] === 0) {
              const cSum = binary[(minY + 1) * w + (minX + 1)] + binary[(minY + 1) * w + (maxX - 1)] +
                           binary[(maxY - 1) * w + (minX + 1)] + binary[(maxY - 1) * w + (maxX - 1)];
              candidates.push({ x: (minX + maxX) / 2, y: (minY + maxY) / 2, bw, bh, isCircle: cSum <= 1 });
            }
          }
        }
      }
    }
    if (candidates.length < 4) return null;
    const corners = [{ tx: 0, ty: 0 }, { tx: w, ty: 0 }, { tx: 0, ty: h }, { tx: w, ty: h }];
    const selected = [];
    for (const c of corners) {
      let best = null, bestDist = Infinity;
      for (const cand of candidates) {
        if (selected.includes(cand)) continue;
        const d = Math.hypot(cand.x - c.tx, cand.y - c.ty);
        if (d < bestDist) { bestDist = d; best = cand; }
      }
      if (best) selected.push(best);
    }
    if (selected.length !== 4) return null;
    const circles = selected.filter(m => m.isCircle);
    if (circles.length !== 1) return null;
    return { tl: selected[0], tr: selected[1], bl: selected[2], br: selected[3], circle: circles[0] };
  }

  function processFrame(videoEl, procCanvas, overlayCanvas) {
    const w = 480, h = 360;
    procCanvas.width = w; procCanvas.height = h;
    overlayCanvas.width = w; overlayCanvas.height = h;
    const ctx = procCanvas.getContext('2d', { willReadFrequently: true });
    const oCtx = overlayCanvas.getContext('2d');
    oCtx.clearRect(0, 0, w, h);
    ctx.drawImage(videoEl, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    const gray = new Uint8Array(w * h);
    let sum = 0;
    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      const g = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) | 0;
      gray[j] = g; sum += g;
    }
    const threshold = Math.max(60, Math.min(180, (sum / (w * h)) * 0.72));
    const binary = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i++) binary[i] = gray[i] < threshold ? 1 : 0;

    const markers = findMarkers(binary, w, h);
    if (!markers) return { status: 'no_markers' };

    [markers.tl, markers.tr, markers.bl, markers.br].forEach(m => {
      oCtx.strokeStyle = m.isCircle ? '#eab308' : '#22c55e';
      oCtx.lineWidth = 3;
      oCtx.strokeRect(m.x - m.bw / 2, m.y - m.bh / 2, m.bw, m.bh);
    });

    if (markers.circle !== markers.tr) return { status: 'wrong_orientation' };

    const formDst = [[1000, 0], [1000, 1414], [0, 0], [0, 1414]];
    const camSrc = [[markers.tl.x, markers.tl.y], [markers.tr.x, markers.tr.y], [markers.bl.x, markers.bl.y], [markers.br.x, markers.br.y]];
    const H = computeHomography(formDst, camSrc);
    if (!H) return { status: 'no_markers' };

    function getBubbleFill(uC, vC, r = 10) {
      let dark = 0, total = 0;
      for (let dv = -r; dv <= r; dv += 2) {
        for (let du = -r; du <= r; du += 2) {
          if (du * du + dv * dv <= r * r) {
            const [cx, cy] = applyHomography(H, uC + du, vC + dv);
            const px = Math.round(cx), py = Math.round(cy);
            if (px >= 0 && px < w && py >= 0 && py < h) {
              total++;
              if (binary[py * w + px] === 1) dark++;
            }
          }
        }
      }
      return total > 0 ? Math.round((dark / total) * 100) : 0;
    }

    let studentNo = '';
    for (let col = 0; col < 9; col++) {
      const u = 235 + col * 42;
      let bestDigit = '0', maxFill = -1;
      for (let digit = 0; digit <= 9; digit++) {
        const fill = getBubbleFill(u, 250 + digit * 34, 9);
        if (fill > maxFill) { maxFill = fill; bestDigit = String(digit); }
      }
      if (maxFill < 38) return { status: 'incomplete_read' };
      studentNo += bestDigit;
    }

    const options = ['A', 'B', 'C', 'D', 'E'];
    const answers = [];
    for (let q = 0; q < 25; q++) {
      const block = Math.floor(q / 10), row = q % 10;
      const baseU = 145 + block * 300, v = 695 + row * 56;
      const fills = options.map((opt, idx) => ({ opt, fill: getBubbleFill(baseU + idx * 36, v, 10) }));
      const marked = fills.filter(f => f.fill >= 42);
      const topFill = Math.max(...fills.map(f => f.fill));
      if (marked.length === 0) answers.push({ q: q + 1, value: 'BOŞ', fill: topFill, status: 'empty' });
      else if (marked.length > 1) answers.push({ q: q + 1, value: 'MÜKERRER', fill: marked[0].fill, status: 'multiple' });
      else answers.push({ q: q + 1, value: marked[0].opt, fill: marked[0].fill, status: 'single' });
    }
    return { status: 'ok', studentNo, answers };
  }
  return { processFrame };
})();
