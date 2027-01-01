(() => {
  "use strict";

  /* ---------- Config ---------- */
  const params = new URLSearchParams(location.search);
  const DEMO = params.has("demo");           // ?demo=1 -> simula a virada em 6s

  const $ = (id) => document.getElementById(id);
  const els = {
    days: $("days"), hours: $("hours"), minutes: $("minutes"), seconds: $("seconds"),
    hud: $("hud"), countdown: $("countdown"), sphere: $("sphere"),
    sphereImg: document.querySelector(".sphere-img"), sphere3d: $("sphere3d"), rings: $("rings"),
    celebration: $("celebration"), celebYear: $("celebYear"),
    targetDate: $("targetDate"), sysStatus: $("sysStatus"), coreLabel: $("coreLabel"),
    coreFoot: $("coreFoot"), curYear: $("curYear"), yearBar: $("yearBar"),
    yearProgress: $("yearProgress"), nextMidnight: $("nextMidnight"),
    localTime: $("localTime"), mood: $("mood"), log: $("log"),
    bootHint: $("bootHint"), stage: document.querySelector(".stage")
  };

  /* ---------- Alvo: próxima virada de ano (hora local) ---------- */
  function nextNewYear(now) {
    return new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0, 0);
  }
  function yearStart(now) {
    return new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
  }

  const STATE = {
    target: nextNewYear(new Date()),
    start: yearStart(new Date()),
    celebrating: false,
    fireworks: false,
    morphStart: 0
  };

  /* ---------- Relógio: usa a hora do sistema + ?clock=YYYY-MM-DDTHH:MM:SS ---------- */
  const clockParam = params.get("clock");
  let simulatedBase = clockParam ? new Date(clockParam).getTime() : null;
  const realBase = Date.now();
  function now() {
    if (simulatedBase !== null) return new Date(simulatedBase + (Date.now() - realBase));
    return new Date();
  }

  if (DEMO) {
    // Inicia 6 segundos antes da virada
    const t = new Date();
    simulatedBase = new Date(t.getFullYear() + 1, 0, 1, 0, 0, 0, 0).getTime() - 6000;
  }

  /* ---------- Utilitários ---------- */
  const pad = (n, l = 2) => String(Math.max(0, Math.floor(n))).padStart(l, "0");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function buildTicks() {
    const g = $("ticks");
    if (!g) return;
    const cx = 300, cy = 300, inner = 216, outer = 230;
    let html = "";
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2 - Math.PI / 2;
      const major = i % 6 === 0;
      const r1 = major ? inner - 8 : inner;
      const x1 = cx + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1;
      const x2 = cx + Math.cos(a) * outer, y2 = cy + Math.sin(a) * outer;
      html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="${major ? "major" : ""}" />`;
    }
    g.innerHTML = html;
  }

  /* ---------- Log do sistema ---------- */
  const logLines = [];
  function addLog(text) {
    logLines.unshift({ text, t: now() });
    if (logLines.length > 8) logLines.pop();
    els.log.innerHTML = logLines.map((l, i) =>
      `<li class="${i === 0 ? "new" : ""}">${l.text}</li>`
    ).join("");
  }

  /* ---------- Render ---------- */
  function render() {
    const t = now();
    const target = STATE.target;
    let diff = target.getTime() - t.getTime();

    if (diff <= 0) {
      diff = 0;
      if (!STATE.celebrating) celebrate(target);
    }

    const totalSec = Math.floor(diff / 1000);
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;

    els.days.textContent = pad(d, 3);
    els.hours.textContent = pad(h);
    els.minutes.textContent = pad(m);
    els.seconds.textContent = pad(s);

    // Painel
    els.curYear.textContent = t.getFullYear();
    const ys = yearStart(t), ye = nextNewYear(t);
    const prog = ((t - ys) / (ye - ys)) * 100;
    els.yearProgress.textContent = prog.toFixed(2) + "%";
    els.yearBar.style.width = prog.toFixed(2) + "%";
    els.localTime.textContent = t.toLocaleTimeString("pt-BR", { hour12: false });
    els.nextMidnight.textContent = `${pad(target.getDate())}/${pad(target.getMonth() + 1)}/${target.getFullYear()}`;
    els.mood.textContent = diff < 60000 ? "ANSIOSO" : "FESTIVO";
  }

  /* ---------- Coordenadas de tela do HUD ---------- */
  function hudCenter() {
    const r = els.hud.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 };
  }

  /* ---------- 0) Esfera 3D: pontos da imagem girando nos eixos X e Y (360°) ---------- */
  const SPH = {
    ctx: null,
    pts: [],
    ax: 0.55,
    ay: 0.85,
    lastTs: 0,
    size: 0,
    dpr: 1,
    ready: false,
    sprCyan: null,
    sprWhite: null
  };

  function makeGlowSprite(rgb) {
    const s = 32;
    const c = document.createElement("canvas");
    c.width = s;
    c.height = s;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, `rgba(${rgb}, 1)`);
    grad.addColorStop(0.25, `rgba(${rgb}, 0.4)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    return c;
  }

  function resizeSphere() {
    const cv = els.sphere3d;
    if (!cv) return;
    const w = cv.clientWidth || els.hud.clientWidth || 600;
    const h = cv.clientHeight || w;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(w * d), ph = Math.round(h * d);
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
    }
    SPH.size = Math.min(w, h);
    SPH.dpr = d;
    if (SPH.ctx) SPH.ctx.setTransform(d, 0, 0, d, 0, 0);
  }

  function buildSphere3D() {
    const img = els.sphereImg;
    if (!img || !img.naturalWidth) return;
    SPH.ctx = els.sphere3d.getContext("2d");
    SPH.sprCyan = makeGlowSprite("0, 229, 255");
    SPH.sprWhite = makeGlowSprite("190, 248, 255");

    // Lê os pixels claros da imagem (as linhas da esfera)
    const S = 260;
    const off = document.createElement("canvas");
    off.width = S;
    off.height = S;
    const octx = off.getContext("2d", { willReadFrequently: true });
    octx.drawImage(img, 0, 0, S, S);
    let data;
    try {
      data = octx.getImageData(0, 0, S, S).data;
    } catch (e) {
      return;
    }

    const raw = [];
    let rmax2 = 0.0001;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const nx = ((x + 0.5) / S - 0.5) * 2;
        const ny = ((y + 0.5) / S - 0.5) * 2;
        const r2 = nx * nx + ny * ny;
        if (r2 > 0.97) continue;
        const i = (y * S + x) * 4;
        const lum = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
        if (lum > 72) {
          raw.push([nx, ny, lum]);
          if (r2 > rmax2) rmax2 = r2;
        }
      }
    }
    if (!raw.length) return;

    // O disco da imagem passa a preencher toda a esfera
    const rmax = Math.sqrt(rmax2);
    for (let i = raw.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [raw[i], raw[j]] = [raw[j], raw[i]];
    }

    // O disco da imagem é enrolado na esfera: o raio vira latitude e o
    // ângulo vira longitude. Os anéis da imagem viram anéis da esfera.
    const MAX = 4200;
    SPH.pts.length = 0;
    for (const [px, py, lum] of raw.slice(0, MAX)) {
      const dx = px / rmax, dy = py / rmax;
      const rn = Math.hypot(dx, dy);
      if (rn > 1) continue;
      const lon = Math.atan2(dy, dx);
      const lat = (rn - 0.5) * Math.PI;          // 0 = polo sul, 1 = polo norte
      const cl = Math.cos(lat);
      // compensa a compressão perto dos polos
      if (Math.random() > 0.3 + 0.7 * cl) continue;
      const b = clamp((lum - 50) / 130, 0.4, 1);
      SPH.pts.push({
        x: cl * Math.cos(lon),
        y: Math.sin(lat),
        z: cl * Math.sin(lon),
        b,
        r: 0.55 + b * 0.65
      });
    }

    SPH.ready = true;
    resizeSphere();
  }

  function drawSphere3D(ts) {
    if (!SPH.ready || !SPH.ctx) return;
    if (els.hud.classList.contains("breaking") || els.hud.classList.contains("end")) return;

    const dt = SPH.lastTs ? Math.min(64, ts - SPH.lastTs) : 16;
    SPH.lastTs = ts;
    // Volta completa (360°) em cada eixo
    SPH.ax = (SPH.ax + (dt * Math.PI * 2) / 16000) % (Math.PI * 2);
    SPH.ay = (SPH.ay + (dt * Math.PI * 2) / 11000) % (Math.PI * 2);

    const ctx = SPH.ctx;
    const w = SPH.size;
    ctx.clearRect(0, 0, w, w);

    const cx = w / 2, cy = w / 2;
    const R = w * 0.46;
    const cam = 3.2;
    const cosX = Math.cos(SPH.ax), sinX = Math.sin(SPH.ax);
    const cosY = Math.cos(SPH.ay), sinY = Math.sin(SPH.ay);

    ctx.globalCompositeOperation = "lighter";

    for (const p of SPH.pts) {
      // Rotação no eixo X
      const y1 = p.y * cosX - p.z * sinX;
      const z1 = p.y * sinX + p.z * cosX;
      // Rotação no eixo Y
      const x2 = p.x * cosY + z1 * sinY;
      const z2 = -p.x * sinY + z1 * cosY;

      const depth = (z2 + 1) * 0.5;               // 1 = frente, 0 = fundo
      const persp = cam / (cam - z2);             // perspectiva
      const sx = cx + x2 * R * persp;
      const sy = cy + y1 * R * persp;

      const alpha = p.b * (0.16 + 0.5 * Math.pow(depth, 1.2));
      const s = p.r * (0.45 + depth * 0.95) * persp * 3.2;

      ctx.globalAlpha = alpha;
      ctx.drawImage(p.b > 0.85 ? SPH.sprWhite : SPH.sprCyan, sx - s, sy - s, s * 2, s * 2);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  /* ---------- 1) Desmonte: as linhas da esfera viram anéis ---------- */
  const morphLines = [];   // linhas em trânsito: esfera -> anéis
  const RING_FRACTIONS = [0.687, 0.787, 0.873, 0.94]; // mesmo raio dos anéis SVG (206/236/262/282 de 300)

  function pickSpherePoints() {
    const S = 220;
    const off = document.createElement("canvas");
    off.width = S;
    off.height = S;
    const octx = off.getContext("2d", { willReadFrequently: true });
    const src = SPH.ready ? els.sphere3d : els.sphereImg;
    octx.drawImage(src, 0, 0, S, S);

    let data;
    try {
      data = octx.getImageData(0, 0, S, S).data;
    } catch (e) {
      return [];
    }

    const picks = [];
    const step = 2;
    for (let y = 0; y < S; y += step) {
      for (let x = 0; x < S; x += step) {
        const i = (y * S + x) * 4;
        const lum = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
        if (lum * (data[i + 3] / 255) > 50) picks.push([x / S, y / S]);
      }
    }
    // embaralha e limita a quantidade
    for (let i = picks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [picks[i], picks[j]] = [picks[j], picks[i]];
    }
    return picks.slice(0, 460);
  }

  function dissolveSphere() {
    const c = hudCenter();
    STATE.morphStart = performance.now();
    els.hud.classList.add("breaking");

    const picks = pickSpherePoints();
    const size = els.hud.clientWidth || 500;

    for (const [px, py] of picks) {
      const dx = (px - 0.5) * size;
      const dy = (py - 0.5) * size;
      const r0 = Math.hypot(dx, dy);
      const a0 = Math.atan2(dy, dx);
      const rn = r0 / (size * 0.5); // 0..1 do raio do HUD

      // escolhe o anel de destino pela posição original da linha na esfera
      let idx = 0;
      if (rn >= 0.66) idx = 3;
      else if (rn >= 0.55) idx = 2;
      else if (rn >= 0.42) idx = 1;

      const r1 = RING_FRACTIONS[idx] * (size * 0.5);
      // espiral alternada por anel, para as linhas se enrolarem no anel
      const dir = idx % 2 === 0 ? 1 : -1;
      const swirl = dir * (0.55 + Math.random() * 0.45);

      morphLines.push({
        x: c.x, y: c.y,
        r0, r1,
        a0,
        swirl,
        delay: Math.random() * 160,
        dur: 1000 + Math.random() * 250,
        w: 0.9 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  /* ---------- Celebração em 3 atos ---------- */
  function celebrate(target) {
    STATE.celebrating = true;

    els.sysStatus.textContent = "CELEBRANDO";
    els.sysStatus.style.color = "#7df3ff";
    els.coreLabel.textContent = "ESFERA EM DESMONTE";
    els.bootHint.textContent = "PROTOCOLO DE VIRADA EM EXECUÇÃO...";
    addLog("VIRADA DETECTADA — " + target.getFullYear());
    addLog("DESMONTANDO ESFERA — LINHAS EM TRÂNSITO");

    // Ato 1 — as linhas da esfera se desprendem
    dissolveSphere();

    // Ato 2 — as linhas se reúnem no anel giratório
    setTimeout(() => {
      els.hud.classList.add("rings-on");
      els.rings.classList.add("on");
      addLog("LINHAS RECONFIGURADAS — ANEL GIRATÓRIO");
      els.coreFoot.innerHTML = '<span class="pulse"></span> RECONFIGURANDO ANÉIS';
    }, 1050);

    // Ato 3 — anel expande e a mensagem aparece
    setTimeout(() => {
      els.rings.classList.add("out");
      addLog("ANEL EXPANDINDO — CALIBRANDO MENSAGEM");
    }, 2350);

    setTimeout(() => {
      els.stage.classList.add("celebrate");
      els.hud.classList.add("end");
      els.celebration.hidden = false;
      els.celebYear.textContent = target.getFullYear();
      els.coreLabel.textContent = "CONTAGEM FINALIZADA";
      els.bootHint.textContent = "FELIZ ANO NOVO!";
      addLog("MODO FESTA ATIVADO");
      addLog("PROTOCOLO 'FILHADAPUTAMENTE NOVO' EXECUTADO");
      STATE.fireworks = true;
      document.title = "🎉 FELIZ ANO NOVO! // J.A.R.V.I.S.";
    }, 2900);
  }

  /* ---------- Canvas: grade + partículas + linhas + fogos ---------- */
  const canvas = $("bg");
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1;
  const particles = [];
  const sparks = [];
  const rockets = [];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function initParticles() {
    particles.length = 0;
    const count = Math.min(90, Math.floor((W * H) / 22000));
    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: Math.random() * 1.6 + 0.4,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        a: Math.random() * 0.6 + 0.15,
        tw: Math.random() * Math.PI * 2
      });
    }
  }

  function spawnRocket() {
    rockets.push({
      x: W * (0.15 + Math.random() * 0.7),
      y: H + 10,
      vy: -(6 + Math.random() * 4),
      vx: (Math.random() - 0.5) * 1.4,
      targetY: H * (0.12 + Math.random() * 0.35),
      hue: Math.random() < 0.6 ? 185 + Math.random() * 25 : 200 + Math.random() * 60
    });
  }

  function burst(x, y, hue) {
    const n = 60 + Math.floor(Math.random() * 40);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = Math.random() * 4.2 + 0.8;
      sparks.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 1,
        decay: 0.012 + Math.random() * 0.012,
        hue: hue + (Math.random() * 40 - 20),
        size: Math.random() * 2 + 1
      });
    }
  }

  let lastSpawn = 0;

  function frame(ts) {
    drawSphere3D(ts);
    ctx.clearRect(0, 0, W, H);

    // Grade JARVIS
    ctx.strokeStyle = "rgba(0, 229, 255, 0.05)";
    ctx.lineWidth = 1;
    const gs = 64;
    for (let x = 0; x < W; x += gs) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += gs) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke();
    }

    // Partículas
    for (const p of particles) {
      p.x += p.vx; p.y += p.vy; p.tw += 0.03;
      if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10;
      if (p.y < -10) p.y = H + 10; if (p.y > H + 10) p.y = -10;
      const alpha = p.a * (0.55 + 0.45 * Math.sin(p.tw));
      ctx.beginPath();
      ctx.fillStyle = `rgba(0, 229, 255, ${alpha.toFixed(3)})`;
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Linhas em trânsito: esfera -> anéis
    if (morphLines.length) {
      const tnow = ts;
      const elapsed = tnow - STATE.morphStart;
      const globalFade = 1 - clamp((elapsed - 1000) / 480, 0, 1);
      if (globalFade <= 0) {
        morphLines.length = 0;
      } else {
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        for (const m of morphLines) {
          const local = (elapsed - m.delay) / m.dur;
          if (local < 0) continue;
          const p = Math.min(local, 1);
          const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
          const rr = m.r0 + (m.r1 - m.r0) * ease;
          const ang = m.a0 + m.swirl * ease;
          const x = m.x + Math.cos(ang) * rr;
          const y = m.y + Math.sin(ang) * rr;

          // rastro (arco curto) para dar aparência de linha
          const pb = Math.max(0, p - 0.085);
          const eb = pb < 0.5 ? 4 * pb * pb * pb : 1 - Math.pow(-2 * pb + 2, 3) / 2;
          const rb = m.r0 + (m.r1 - m.r0) * eb;
          const ab = m.a0 + m.swirl * eb;
          const xb = m.x + Math.cos(ab) * rb;
          const yb = m.y + Math.sin(ab) * rb;

          const tw = 0.72 + 0.28 * Math.sin(tnow * 0.004 + m.phase);
          const alpha = globalFade * tw * (0.62 + 0.38 * ease);
          ctx.strokeStyle = `rgba(0, 229, 255, ${alpha.toFixed(3)})`;
          ctx.lineWidth = m.w;
          ctx.beginPath();
          ctx.moveTo(xb, yb);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        ctx.globalCompositeOperation = "source-over";
      }
    }

    // Fogos
    if (STATE.fireworks) {
      if (ts - lastSpawn > 420) {
        lastSpawn = ts;
        spawnRocket();
        if (Math.random() < 0.5) spawnRocket();
      }
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.x += r.vx; r.y += r.vy; r.vy += 0.045;
        ctx.beginPath();
        ctx.fillStyle = `hsla(${r.hue}, 100%, 75%, 0.9)`;
        ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.strokeStyle = `hsla(${r.hue}, 100%, 65%, 0.35)`;
        ctx.lineWidth = 1.4;
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x - r.vx * 3, r.y - r.vy * 3);
        ctx.stroke();
        if (r.y <= r.targetY || r.vy >= 0) {
          burst(r.x, r.y, r.hue);
          rockets.splice(i, 1);
        }
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += s.vx; s.y += s.vy;
      s.vx *= 0.985; s.vy *= 0.985;
      s.vy += 0.03;
      s.life -= s.decay;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      ctx.beginPath();
      ctx.fillStyle = `hsla(${s.hue}, 100%, 70%, ${s.life.toFixed(3)})`;
      ctx.shadowColor = `hsla(${s.hue}, 100%, 65%, ${s.life.toFixed(3)})`;
      ctx.shadowBlur = 12;
      ctx.arc(s.x, s.y, s.size * s.life, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", () => {
    resize();
    resizeSphere();
    initParticles();
  });

  /* ---------- Boot ---------- */
  function boot() {
    buildTicks();
    resize();
    initParticles();

    // Esfera 3D (precisa da imagem carregada)
    if (els.sphereImg.complete && els.sphereImg.naturalWidth) buildSphere3D();
    else els.sphereImg.addEventListener("load", buildSphere3D);

    els.targetDate.textContent = `${pad(STATE.target.getDate())}/${pad(STATE.target.getMonth() + 1)}/${STATE.target.getFullYear()}`;

    addLog("SISTEMA J.A.R.V.I.S. INICIADO");
    addLog("CALIBRANDO ESFERA DE ENERGIA");
    addLog("ALVO DEFINIDO: 01/01/" + STATE.target.getFullYear());
    addLog("AGUARDANDO A VIRADA...");

    render();
    setInterval(render, 250);
    requestAnimationFrame(frame);

    // Se já passou da meia-noite no carregamento, celebra direto
    if (now().getTime() >= STATE.target.getTime()) celebrate(STATE.target);
  }

  boot();
})();
