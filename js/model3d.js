/* =========================================================
   3D-модель на первом экране — без библиотек, на <canvas>.

   Как работает «печать»:
   1. Модель — набор граней (многоугольников) в 3D.
   2. Каждый кадр грань обрезается горизонтальной плоскостью на высоте
      «текущего слоя» — ровно так режет модель программа-слайсер.
   3. На срезе рисуется «крышка» с заливкой, на гранях — линии слоёв,
      над срезом ходит сопло печатающей головки.
   Модель можно вращать мышью или пальцем.
   ========================================================= */

const TAU = Math.PI * 2;

/* ---------- Математика ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// поворот вектора v вокруг оси k на угол t (формула Родрига)
function rotateAxis(v, k, t) {
  const c = Math.cos(t), s = Math.sin(t), kv = cross(k, v), kd = dot(k, v);
  return [0, 1, 2].map((i) => v[i] * c + kv[i] * s + k[i] * kd * (1 - c));
}

// выпуклая оболочка точек на плоскости (для сечения выпуклых моделей)
function hull2d(pts) {
  if (pts.length < 3) return pts;
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/* ---------- Модели ----------
   Каждая модель: faces — массив граней (каждая — массив точек [x, y, z]),
   section(y) — многоугольник сечения на высоте y (точки [x, z]).
   Все модели ставятся на «стол» (низ на y = 0) и приводятся к высоте ~1. */

// разворачивает грань так, чтобы её нормаль смотрела наружу (по подсказке want)
function orient(face, want) {
  const n = cross(sub(face[1], face[0]), sub(face[2], face[0]));
  return dot(n, want) < 0 ? [...face].reverse() : face;
}
// для выпуклых тел «наружу» = от центра тела к центру грани
function orientConvex(faces) {
  const all = faces.flat(), c = all.reduce((a, p) => [a[0] + p[0] / all.length, a[1] + p[1] / all.length, a[2] + p[2] / all.length], [0, 0, 0]);
  return faces.map((f) => {
    const m = f.reduce((a, p) => [a[0] + p[0] / f.length, a[1] + p[1] / f.length, a[2] + p[2] / f.length], [0, 0, 0]);
    return orient(f, sub(m, c));
  });
}

function finalize(faces, convex = true, sectionFn = null, widthK = 1.5) { // widthK — насколько «строго» вписывать по ширине
  // ставим на стол и вписываем в «коробку»: и по высоте, и по ширине,
  // иначе широкие модели (октаэдр на грани) вылезают за края окна
  let minY = Infinity, maxY = -Infinity, maxR = 0, r0 = 0;
  faces.flat().forEach((p) => { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); r0 = Math.max(r0, Math.hypot(p[0], p[2])); });
  const h0 = maxY - minY, k = Math.max(h0, r0 * widthK);
  faces = faces.map((f) => f.map((p) => [p[0] / k, (p[1] - minY) / k, p[2] / k]));
  faces.flat().forEach((p) => { maxR = Math.max(maxR, Math.hypot(p[0], p[2])); });
  const height = h0 / k, h = k; // h — во сколько раз уменьшили (нужно сечению пирамидки)
  const edges = [];
  faces.forEach((f) => f.forEach((p, i) => edges.push([p, f[(i + 1) % f.length]])));
  const section = sectionFn ? (y) => sectionFn(y, h) : (y) => {
    if (!convex) return [];
    const pts = [];
    edges.forEach(([a, b]) => {
      if ((a[1] - y) * (b[1] - y) < 0) { const t = (y - a[1]) / (b[1] - a[1]); pts.push([a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t]); }
    });
    return hull2d(pts);
  };
  return { faces, section, height, radius: maxR };
}

// правильный многогранник ставим на грань (так его и печатают — плоской стороной на стол)
function restOnFace(verts, faceIdx) {
  const f0 = faceIdx[0].map((i) => verts[i]);
  let n = norm(cross(sub(f0[1], f0[0]), sub(f0[2], f0[0])));
  const c = f0.reduce((a, p) => [a[0] + p[0] / 3, a[1] + p[1] / 3, a[2] + p[2] / 3], [0, 0, 0]);
  if (dot(n, c) < 0) n = n.map((x) => -x);           // нормаль наружу
  const down = [0, -1, 0];
  const axis = cross(n, down), s = Math.hypot(...axis);
  if (s < 1e-6) return verts;
  const k = axis.map((x) => x / s), t = Math.acos(Math.max(-1, Math.min(1, dot(n, down))));
  return verts.map((v) => rotateAxis(v, k, t));
}

function icosahedron() {
  const t = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  v = restOnFace(v, f);
  return finalize(orientConvex(f.map((i) => i.map((k) => v[k]))));
}

// додекаэдр (кубик D12) строим из икосаэдра: это «двойственные» тела.
// Вершины D12 — центры граней икосаэдра, а каждая вершина икосаэдра
// даёт одну пятиугольную грань из пяти соседних центров.
function dodecahedron() {
  const t = (1 + Math.sqrt(5)) / 2;
  const iv = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  const iface = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  let v = iface.map((f) => f.reduce((a, i) => [a[0] + iv[i][0] / 3, a[1] + iv[i][1] / 3, a[2] + iv[i][2] / 3], [0, 0, 0]));
  const f = iv.map((axis, i) => {
    const ring = iface.map((fc, j) => (fc.includes(i) ? j : -1)).filter((j) => j >= 0);
    // упорядочиваем пять центров по кругу вокруг оси вершины
    const a = norm(axis), ref = norm(sub(v[ring[0]], a.map((x) => x * dot(v[ring[0]], a)))), b = cross(a, ref);
    return ring.sort((p, q) => Math.atan2(dot(v[p], b), dot(v[p], ref)) - Math.atan2(dot(v[q], b), dot(v[q], ref)));
  });
  v = restOnFace(v, f);
  return finalize(orientConvex(f.map((i) => i.map((k) => v[k]))), true, null, 1.75);
}

function octahedron() {
  let v = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const f = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]];
  v = restOnFace(v, f);
  return finalize(orientConvex(f.map((i) => i.map((k) => v[k]))), true, null, 2.1); // верхняя грань смотрит в камеру — вписываем строже
}

// ступенчатая восьмигранная пирамидка-фиджет — как изделие из канала
function stepPyramid() {
  const tiers = 9, sides = 8, th = 0.14, faces = [];
  const r = (k) => 1 - k * 0.1;
  const ring = (rad, y) => Array.from({ length: sides }, (_, i) => { const a = (i / sides) * TAU + Math.PI / sides; return [Math.cos(a) * rad, y, Math.sin(a) * rad]; });
  for (let k = 0; k < tiers; k++) {
    const y0 = k * th, y1 = (k + 1) * th, lo = ring(r(k), y0), hi = ring(r(k), y1);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, mid = [(lo[i][0] + lo[j][0]) / 2, 0, (lo[i][2] + lo[j][2]) / 2];
      faces.push(orient([lo[i], lo[j], hi[j], hi[i]], mid));   // бока — наружу от оси
    }
    faces.push(orient(ring(r(k), y1), [0, 1, 0]));             // верх ступени — вверх
  }
  faces.push(orient(ring(r(0), 0), [0, -1, 0]));               // дно — вниз
  return finalize(faces, false, (y, s) => { // s — масштаб, с которым модель вписали в коробку
    const k = Math.min(tiers - 1, Math.floor((y * s) / th));
    return ring(r(k) / s, 0).map((p) => [p[0], p[2]]);
  });
}

const MODELS = { ico: icosahedron, octa: octahedron, pyramid: stepPyramid, dodeca: dodecahedron };

/* ---------- Цвет ---------- */
const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const shade = (rgb, k, a = 1) => `rgba(${rgb.map((c) => Math.round(Math.min(255, c * k))).join(",")},${a})`;

/* ---------- Обрезка грани плоскостью y ≤ cut (как в слайсере) ---------- */
function clipBelow(poly, cut) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ain = a[1] <= cut, bin = b[1] <= cut;
    if (ain) out.push(a);
    if (ain !== bin) { const t = (cut - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, cut, a[2] + (b[2] - a[2]) * t]); }
  }
  return out;
}

/* =========================================================
   Просмотрщик
   ========================================================= */
export function createModelViewer(canvas, { onLayer, reduced = false } = {}) {
  const ctx = canvas.getContext("2d");
  let model = MODELS.ico(), rgb = hexToRgb("#1F45FF");
  let w = 0, h = 0, dpr = 1;
  let angle = 0.6, vel = 0, progress = reduced ? 1 : 0, printStart = performance.now();
  const PRINT_MS = 4200, TILT = 0.5, LAYERS = 60;
  let dragging = false, lastX = 0, running = true, raf = 0, lastT = performance.now();

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = r.width; h = r.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  // мир → экран: поворот вокруг вертикали, наклон камеры, лёгкая перспектива
  const project = (p) => {
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const x = p[0] * ca - p[2] * sa, z0 = p[0] * sa + p[2] * ca, y0 = p[1] - model.height / 2;
    // камера сверху: дальний край стола выше на экране, верх модели ближе к камере
    const ct = Math.cos(TILT), st = Math.sin(TILT);
    const y = y0 * ct + z0 * st, z = -y0 * st + z0 * ct;
    const S = Math.min(w, h) * 0.56, f = 4 / (4 + z);
    return { x: w / 2 + x * S * f, y: h * 0.58 - y * S * f, z, cam: [x, y, z] };
  };

  const path = (pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); };
  const light = norm([-0.5, 0.75, -0.6]);

  function drawBed() {
    // стол принтера: сетка и мягкая тень под моделью
    const R = 1.5;
    ctx.save();
    ctx.lineWidth = 1;
    for (let i = -6; i <= 6; i++) {
      const t = (i / 6) * R, a = 0.08 - Math.abs(i) * 0.008;
      ctx.strokeStyle = `rgba(11,18,34,${a})`;
      let p1 = project([t, 0, -R]), p2 = project([t, 0, R]);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      p1 = project([-R, 0, t]); p2 = project([R, 0, t]);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    const c = project([0, 0, 0]), e = project([model.radius * 1.1, 0, 0]);
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, Math.max(20, Math.abs(e.x - c.x) * 1.2));
    g.addColorStop(0, "rgba(11,18,34,.18)"); g.addColorStop(1, "rgba(11,18,34,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, Math.abs(e.x - c.x) * 1.25, Math.abs(e.x - c.x) * 0.45, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawModel(cut) {
    const items = [];
    for (const face of model.faces) {
      const poly = clipBelow(face, cut);
      if (poly.length < 3) continue;
      const pr = poly.map(project);
      // нормаль наружу в координатах камеры; камера смотрит вдоль +z,
      // поэтому видны только грани с n.z < 0 (повёрнутые к нам)
      const n = norm(cross(sub(pr[1].cam, pr[0].cam), sub(pr[2].cam, pr[0].cam)));
      if (n[2] >= 0) continue;
      const depth = pr.reduce((s, p) => s + p.z, 0) / pr.length;
      items.push({ poly, pr, n, depth });
    }
    items.sort((a, b) => b.depth - a.depth);

    const layerH = model.height / LAYERS;
    for (const it of items) {
      const diff = Math.max(0, dot(it.n, light)); // light — направление НА источник света
      const k = 0.36 + diff * 0.92;
      path(it.pr);
      ctx.fillStyle = shade(rgb, k);
      ctx.fill();
      ctx.strokeStyle = shade(rgb, k * 0.8, 0.6);
      ctx.lineWidth = 0.6;
      ctx.stroke();
      // линии слоёв: пересечения грани с горизонтальными плоскостями
      ctx.strokeStyle = shade(rgb, k * 0.62, 0.6);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let L = 1; L * layerH < cut; L++) {
        const y = L * layerH, seg = [];
        for (let i = 0; i < it.poly.length; i++) {
          const a = it.poly[i], b = it.poly[(i + 1) % it.poly.length];
          if ((a[1] - y) * (b[1] - y) < 0) { const t = (y - a[1]) / (b[1] - a[1]); seg.push(project([a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t])); }
        }
        if (seg.length === 2) { ctx.moveTo(seg[0].x, seg[0].y); ctx.lineTo(seg[1].x, seg[1].y); }
      }
      ctx.stroke();
    }

    // «крышка» на срезе — текущий слой с диагональной заливкой
    if (cut < model.height - 1e-3) {
      const sec = model.section(cut);
      if (sec.length >= 3) {
        const pr = sec.map(([x, z]) => project([x, cut, z]));
        path(pr);
        ctx.fillStyle = shade(rgb, 1.08);
        ctx.fill();
        ctx.save(); ctx.clip();
        ctx.strokeStyle = shade(rgb, 0.85, 0.45); ctx.lineWidth = 1;
        const minX = Math.min(...pr.map((p) => p.x)) - 60, maxX = Math.max(...pr.map((p) => p.x)) + 60;
        const minY = Math.min(...pr.map((p) => p.y)) - 60, maxY = Math.max(...pr.map((p) => p.y)) + 60;
        ctx.beginPath();
        for (let x = minX; x < maxX; x += 7) { ctx.moveTo(x, minY); ctx.lineTo(x + (maxY - minY), maxY); }
        ctx.stroke(); ctx.restore();
        path(pr); ctx.strokeStyle = shade(rgb, 1.25); ctx.lineWidth = 1.4; ctx.stroke();
        return pr;
      }
    }
    return null;
  }

  function drawNozzle(sectionPr, t) {
    // сопло ходит по контуру текущего слоя
    if (!sectionPr) return;
    const n = sectionPr.length, u = (t / 900) % 1 * n, i = Math.floor(u), f = u - i;
    const a = sectionPr[i % n], b = sectionPr[(i + 1) % n];
    const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
    ctx.save();
    const g = ctx.createRadialGradient(x, y, 0, x, y, 16);
    g.addColorStop(0, "rgba(25,194,230,.9)"); g.addColorStop(1, "rgba(25,194,230,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 16, 0, TAU); ctx.fill();
    ctx.fillStyle = "#0B1222";
    ctx.beginPath(); ctx.moveTo(x - 7, y - 26); ctx.lineTo(x + 7, y - 26); ctx.lineTo(x + 2.5, y - 4); ctx.lineTo(x - 2.5, y - 4); ctx.closePath(); ctx.fill();
    ctx.fillRect(x - 14, y - 40, 28, 14);
    ctx.restore();
  }

  function frame(t) {
    const dt = Math.min(64, t - lastT); lastT = t;
    if (!reduced && progress < 1) {
      const p = Math.min(1, (t - printStart) / PRINT_MS);
      progress = 1 - Math.pow(1 - p, 1.6);           // в начале быстрее, к верху медленнее
    }
    if (!dragging && !reduced) { angle += (0.00028 + vel) * dt; vel *= 0.94; }

    ctx.clearRect(0, 0, w, h);
    drawBed();
    const cut = Math.max(0.0001, progress) * model.height;
    const sec = drawModel(cut);
    if (progress < 1) drawNozzle(sec, t);
    if (onLayer) onLayer(Math.max(1, Math.round(progress * LAYERS)), LAYERS, progress >= 1);

    raf = running ? requestAnimationFrame(frame) : 0;
  }

  // вращение мышью и пальцем
  canvas.addEventListener("pointerdown", (e) => { dragging = true; lastX = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX; lastX = e.clientX;
    angle += dx * 0.01; vel = dx * 0.00012;
    if (reduced) frame(performance.now());
  });
  const stop = () => { dragging = false; };
  canvas.addEventListener("pointerup", stop);
  canvas.addEventListener("pointercancel", stop);

  // с клавиатуры: ← → вращают модель (когда фокус на ней)
  canvas.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const dir = e.key === "ArrowLeft" ? -1 : 1;
    angle += dir * 0.18; vel = dir * 0.0015;
    if (!running) frame(performance.now());
  });

  // не тратим батарею, когда модель не видна
  new IntersectionObserver(([e]) => {
    running = e.isIntersecting && !reduced;
    if (running && !raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  }).observe(canvas);

  new ResizeObserver(() => { resize(); if (!running) frame(performance.now()); }).observe(canvas);
  resize();
  frame(performance.now());

  return {
    setShape(id) { if (!MODELS[id]) return; model = MODELS[id](); this.replay(); },
    setColor(hex) { rgb = hexToRgb(hex); if (!running) frame(performance.now()); },
    replay() { if (reduced) { progress = 1; frame(performance.now()); return; } progress = 0; printStart = performance.now(); },
  };
}
