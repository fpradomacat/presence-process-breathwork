/* Presencia · respiración consciente conectada (El proceso de la presencia)
   One kind of breath: in and out through the nose, the in-breath and the
   out-breath the same length, no pause between them. Two speeds.
   15 minutes or more.
   The audio clock drives everything, so the sound and the circle never
   drift apart. */
(() => {
  'use strict';

  // half a cycle, in seconds: the in-breath and the out-breath are equal
  const SPEEDS = { slow: 1.9, fast: 1.1 }; // cycles of 3.8 s and 2.2 s
  let INHALE, EXHALE, CYCLE;
  const LEAD = 2.5; // settle before the first breath
  const MIN_MIN = 15;
  const MAX_MIN = 90;
  const STEP_MIN = 5;
  const WORD_CYCLES = 8; // "Inhala / Exhala" only at the start

  const $ = (s) => document.querySelector(s);
  const orb = $('#orb');
  const phaseEl = $('#phase');
  const minsEl = $('#mins');
  const less = $('#less');
  const more = $('#more');
  const clock = $('#clock');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Duration ─────────────────────────────────────────────── */
  let minutes = MIN_MIN;
  try {
    const saved = parseInt(localStorage.getItem('presencia.minutes'), 10);
    if (saved >= MIN_MIN && saved <= MAX_MIN) minutes = saved;
  } catch {}
  function showMinutes() {
    minsEl.textContent = `${minutes} min`;
    less.disabled = minutes <= MIN_MIN;
    more.disabled = minutes >= MAX_MIN;
    try {
      localStorage.setItem('presencia.minutes', String(minutes));
    } catch {}
  }
  less.addEventListener('click', () => {
    minutes = Math.max(MIN_MIN, minutes - STEP_MIN);
    showMinutes();
  });
  more.addEventListener('click', () => {
    minutes = Math.min(MAX_MIN, minutes + STEP_MIN);
    showMinutes();
  });
  showMinutes();

  /* ── Speed ────────────────────────────────────────────────── */
  const speedEl = $('#speed');
  let speed = 'slow';
  try {
    if (localStorage.getItem('presencia.speed') === 'fast') speed = 'fast';
  } catch {}
  function setSpeed(v) {
    speed = v;
    INHALE = EXHALE = SPEEDS[v];
    CYCLE = INHALE + EXHALE;
    speedEl.dataset.v = v;
    speedEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === v)));
    try {
      localStorage.setItem('presencia.speed', v);
    } catch {}
  }
  speedEl.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && !S.running) setSpeed(b.dataset.v);
  });
  speedEl.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setSpeed(e.key === 'ArrowLeft' ? 'slow' : 'fast');
    speedEl.querySelector(`[data-v="${speed}"]`).focus();
  });
  setSpeed(speed);

  /* ── Sound: a nasal breath made from filtered noise ───────── */
  let ac = null;
  let master, body, air, bodyGain, airGain;
  let scheduledUntil = 0;
  let scheduler = 0;

  // soft noise: pink for the air, plus brown (integrated) for the warmth
  function noiseBuffer(ctx, seconds, brown) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, br = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
      br = (br + 0.02 * w) / 1.02;
      d[i] = brown ? pink * 0.45 + br * 3.2 : pink;
    }
    // crossfade the loop point so it never clicks
    const fade = Math.floor(ctx.sampleRate * 0.08);
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      d[len - fade + i] = d[len - fade + i] * (1 - k) + d[i] * k;
    }
    return buf;
  }

  /* A closed-mouth nose breath: mostly a low, warm rush of air with a
     soft nasal resonance; only a whisper of hiss on top. Nothing above
     ~1.5 kHz really reaches the ear. */
  function initAudio() {
    if (ac) return ac.resume();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return Promise.resolve();
    ac = new Ctx();

    master = ac.createGain();
    master.gain.value = 0;
    const dark = ac.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 1500;
    dark.Q.value = 0.4;
    const clean = ac.createBiquadFilter();
    clean.type = 'highpass';
    clean.frequency.value = 80;
    master.connect(dark).connect(clean).connect(ac.destination);

    // the body: warm air through the nose
    const src1 = ac.createBufferSource();
    src1.buffer = noiseBuffer(ac, 7, true);
    src1.loop = true;
    body = ac.createBiquadFilter();
    body.type = 'bandpass';
    body.Q.value = 0.7;
    body.frequency.value = 380;
    const nasal = ac.createBiquadFilter();
    nasal.type = 'peaking';
    nasal.frequency.value = 780;
    nasal.Q.value = 1.6;
    nasal.gain.value = 4;
    bodyGain = ac.createGain();
    bodyGain.gain.value = 0;
    src1.connect(body).connect(nasal).connect(bodyGain).connect(master);

    // a faint breath of air at the nostrils
    const src2 = ac.createBufferSource();
    src2.buffer = noiseBuffer(ac, 5, false);
    src2.loop = true;
    air = ac.createBiquadFilter();
    air.type = 'bandpass';
    air.Q.value = 0.8;
    air.frequency.value = 1200;
    airGain = ac.createGain();
    airGain.gain.value = 0;
    src2.connect(air).connect(airGain).connect(master);

    src1.start();
    src2.start(0, 1.7);
    return ac.resume();
  }

  const N = 96;
  const FLOOR = 0.12; // never silent at the turn: the breath is connected
  // in-breath: drawn in, swells, eases into the turn
  const inGain = curve((x) => FLOOR + (1 - FLOOR) * Math.pow(Math.sin(Math.PI * x), 0.9));
  // out-breath: softer, released at first, then lets go
  const outGain = curve((x) => FLOOR + (0.8 - FLOOR) * Math.pow(Math.sin(Math.PI * Math.pow(x, 0.75)), 1.1));
  const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
  const inFreq = curve((x) => 320 + 220 * ease(x));
  const outFreq = curve((x) => 500 - 230 * ease(x));
  const inAir = curve((x) => 1050 + 400 * ease(x));
  const outAir = curve((x) => 1250 - 400 * ease(x));
  function curve(fn) {
    const a = new Float32Array(N);
    for (let i = 0; i < N; i++) a[i] = fn(i / (N - 1));
    return a;
  }
  const scale = (arr, k) => arr.map((v) => v * k);
  const inAirGain = scale(inGain, 0.3);
  const outAirGain = scale(outGain, 0.12);

  function scheduleBreath(t0) {
    const e = 0.004; // keep curves from touching
    bodyGain.gain.setValueCurveAtTime(inGain, t0, INHALE - e);
    body.frequency.setValueCurveAtTime(inFreq, t0, INHALE - e);
    airGain.gain.setValueCurveAtTime(inAirGain, t0, INHALE - e);
    air.frequency.setValueCurveAtTime(inAir, t0, INHALE - e);
    const t1 = t0 + INHALE;
    bodyGain.gain.setValueCurveAtTime(outGain, t1, EXHALE - e);
    body.frequency.setValueCurveAtTime(outFreq, t1, EXHALE - e);
    airGain.gain.setValueCurveAtTime(outAirGain, t1, EXHALE - e);
    air.frequency.setValueCurveAtTime(outAir, t1, EXHALE - e);
  }

  function pump() {
    if (!ac || !S.running) return;
    const horizon = ac.currentTime + 3;
    while (scheduledUntil < horizon && scheduledUntil < S.end - 0.01) {
      scheduleBreath(scheduledUntil);
      scheduledUntil += CYCLE;
    }
  }

  function bell(at) {
    if (!ac) return;
    const out = ac.createGain();
    out.gain.value = 0.22;
    out.connect(ac.destination);
    [
      [432, 1, 6],
      [864, 0.35, 4],
      [1296 * 1.003, 0.12, 2.5],
    ].forEach(([f, g, dur]) => {
      const o = ac.createOscillator();
      const v = ac.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      v.gain.setValueAtTime(0, at);
      v.gain.linearRampToValueAtTime(g, at + 0.02);
      v.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(v).connect(out);
      o.start(at);
      o.stop(at + dur + 0.1);
    });
  }

  /* ── Session ─────────────────────────────────────────────── */
  const S = { running: false, start: 0, end: 0, word: '' };
  let wake = null;
  let t0perf = 0; // fallback clock without Web Audio
  let ui = 0;

  const now = () => (ac ? ac.currentTime : (performance.now() - t0perf) / 1000);

  /* ── The circle: the one thing that moves. A single transform
     animation, which the browser's compositor runs on its own. ── */
  const breathEl = $('#breath');
  const lensEl = $('#lens');
  const SINE = 'cubic-bezier(0.37, 0, 0.63, 1)';
  const MIN_S = 0.7;
  const MAX_S = 1.12;
  const IDLE_S = 0.86;
  let settleAnim = null;
  let breathAnim = null;

  // from wherever the circle is, ease to `toScale`
  function settle(toScale, ms) {
    const from = getComputedStyle(breathEl).transform;
    settleAnim?.cancel();
    breathAnim?.cancel();
    breathAnim = null;
    settleAnim = breathEl.animate([{ transform: from }, { transform: `scale(${toScale})` }], {
      duration: ms,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      fill: 'forwards',
    });
  }

  function breathe(delayMs) {
    breathAnim = breathEl.animate(
      [
        { offset: 0, transform: `scale(${MIN_S})`, easing: SINE },
        { offset: INHALE / CYCLE, transform: `scale(${MAX_S})`, easing: SINE },
        { offset: 1, transform: `scale(${MIN_S})` },
      ],
      { duration: CYCLE * 1000, iterations: Infinity, delay: delayMs },
    );
  }

  // the audio clock is the truth; nudge the animation back onto it
  function resync() {
    const e = now() - S.start;
    if (e < 0 || !breathAnim || breathAnim.currentTime == null) return;
    const have = (breathAnim.currentTime - LEAD * 1000) % (CYCLE * 1000);
    const off = Math.abs(have - (e % CYCLE) * 1000);
    if (off > 40 && off < CYCLE * 1000 - 40) breathAnim.currentTime = LEAD * 1000 + e * 1000;
  }

  async function start() {
    await initAudio();
    if (!ac) t0perf = performance.now();
    const t = now();
    S.running = true;
    S.start = t + LEAD;
    S.end = S.start + minutes * 60;
    document.body.classList.add('in-session');
    orb.setAttribute('aria-label', 'Terminar');
    setWord('Por la nariz');

    settle(MIN_S, LEAD * 1000);
    breathe(LEAD * 1000);

    if (ac) {
      for (const p of [bodyGain.gain, airGain.gain, body.frequency, air.frequency, master.gain])
        p.cancelScheduledValues(t);
      bodyGain.gain.setValueAtTime(0, t);
      airGain.gain.setValueAtTime(0, t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(0.9, S.start);
      scheduledUntil = S.start;
      pump();
      scheduler = setInterval(pump, 500);
    }
    tick();
    ui = setInterval(tick, 200);
    try {
      wake = await navigator.wakeLock?.request('screen');
    } catch {}
  }

  function stop(finished) {
    if (!S.running) return;
    S.running = false;
    clearInterval(scheduler);
    clearInterval(ui);
    if (ac) {
      const t = ac.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(0, t + (finished ? 0.4 : 1.2));
      setTimeout(() => {
        const u = ac.currentTime;
        for (const p of [bodyGain.gain, airGain.gain, body.frequency, air.frequency])
          p.cancelScheduledValues(u);
        bodyGain.gain.setValueAtTime(0, u);
        airGain.gain.setValueAtTime(0, u);
      }, 1400);
      if (finished) bell(t + 0.3);
    }
    try {
      wake?.release();
    } catch {}
    wake = null;
    settle(IDLE_S, 1600);
    document.body.classList.remove('in-session');
    orb.setAttribute('aria-label', 'Empezar');
    clock.textContent = '';
    setWord(finished ? 'Gracias' : 'Empezar');
    if (finished) setTimeout(() => !S.running && setWord('Empezar'), 6000);
  }

  orb.addEventListener('click', () => (S.running ? stop(false) : start()));
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') stop(false);
  });
  document.addEventListener('visibilitychange', async () => {
    if (S.running && document.visibilityState === 'visible') {
      resync();
      if (!wake) {
        try {
          wake = await navigator.wakeLock?.request('screen');
        } catch {}
      }
    }
  });

  let wordTimer = 0;
  function setWord(w) {
    if (w === S.word) return;
    S.word = w;
    clearTimeout(wordTimer);
    phaseEl.classList.add('fade');
    wordTimer = setTimeout(() => {
      phaseEl.textContent = w;
      phaseEl.classList.remove('fade');
    }, 350);
  }

  let lastSync = 0;
  function tick() {
    if (!S.running) return;
    const t = now();
    if (t >= S.end) return stop(true);
    const left = Math.ceil(S.end - Math.max(t, S.start));
    const txt = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (clock.textContent !== txt) clock.textContent = txt;
    if (t < S.start) return;
    const e = t - S.start + 0.35; // the word fades in ~0.35 s; start it early
    const n = Math.floor(e / CYCLE);
    const inhaling = e - n * CYCLE < INHALE;
    setWord(n < WORD_CYCLES ? (inhaling ? 'Inhala' : 'Exhala') : '');
    if (t - lastSync > 10) {
      lastSync = t;
      resync();
    }
  }

  /* ── The aura: Neyen's shader, painted once into two still images
     (the page and the lens), then the GPU context is let go. ── */
  const bg = document.querySelector('.bg');
  const FRAG = `
  precision mediump float;
  uniform vec2 uRes; uniform float uTime, uSat, uBright;
  const vec3 CREAM = vec3(.980,.965,.941);
  const vec3 SKY = vec3(.663,.816,.886);
  const vec3 SKY_DEEP = vec3(.45,.69,.80);
  const vec3 PEACH = vec3(.945,.835,.745);
  const vec3 MINT = vec3(.79,.90,.86);
  float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y);
  }
  float fbm(vec2 p){
    float v = 0., a = .5; mat2 m = mat2(1.6,1.2,-1.2,1.6);
    for(int i=0;i<4;i++){ v += a*noise(p); p = m*p; a *= .5; }
    return v;
  }
  void main(){
    vec2 frag = gl_FragCoord.xy;
    vec2 uv = frag/uRes;
    vec2 p = (frag - .5*uRes)/uRes.y;
    float t = uTime;
    vec2 q = vec2(fbm(p*1.2 + vec2(0., t*.030)), fbm(p*1.2 + vec2(5.2,1.3) - t*.025));
    vec2 r = vec2(fbm(p*1.4 + 1.8*q + vec2(1.7,9.2) + t*.020), fbm(p*1.4 + 1.8*q + vec2(8.3,2.8) - t*.020));
    float f = fbm(p*.9 + 1.4*r);
    float tz = clamp(.56 + (uv.x - uv.y)*.62 + (f - .5)*1.0, 0., 1.);
    vec3 col = CREAM;
    col = mix(col, SKY, (1. - smoothstep(.06, .46, tz))*(.7 + .3*q.x));
    col = mix(col, PEACH, smoothstep(.62, 1., tz)*.85);
    col = mix(col, MINT, smoothstep(.55, .85, r.y)*.22*(1. - abs(tz - .5)*2.));
    col = mix(col, SKY_DEEP, smoothstep(.62, .9, f)*(1. - smoothstep(0., .5, tz))*.45);
    col = mix(vec3(dot(col, vec3(.299,.587,.114))), col, uSat) * uBright;
    gl_FragColor = vec4(min(col, 1.), 1.);
  }`;
  const seed = Math.random() * 400;
  let lensImg = '';

  function paintAura() {
    // the aura is all soft gradients: a small bitmap, scaled up, looks the same
    const W = innerWidth, H = innerHeight;
    const k = Math.min(1, 360 / Math.max(W, H));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(W * k));
    canvas.height = Math.max(2, Math.round(H * k));
    try {
      const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
      if (!gl) throw new Error('no webgl');
      const sh = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }'));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.viewport(0, 0, canvas.width, canvas.height);
      const u = (n) => gl.getUniformLocation(prog, n);
      gl.uniform2f(u('uRes'), canvas.width, canvas.height);
      gl.uniform1f(u('uTime'), seed);
      const shot = (sat, bright) => {
        gl.uniform1f(u('uSat'), sat);
        gl.uniform1f(u('uBright'), bright);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        return canvas.toDataURL('image/jpeg', 0.92);
      };
      bg.style.backgroundImage = `url(${shot(1, 1)})`;
      lensImg = shot(1.45, 1.05); // the lens: richer, brighter
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      bg.classList.add('ready');
      placeLens();
    } catch {
      document.documentElement.classList.add('no-gl');
    }
  }

  // the lens shows the same aura, aligned with the page behind it
  function placeLens() {
    if (!lensImg) return;
    const o = orb.getBoundingClientRect();
    lensEl.style.backgroundImage = `url(${lensImg})`;
    lensEl.style.backgroundSize = `${innerWidth}px ${innerHeight}px`;
    lensEl.style.backgroundPosition = `${-o.left}px ${-o.top}px`;
  }

  let resizeTimer = 0;
  let lastW = innerWidth;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      // phones resize on scroll bars; repaint only on a real width change
      if (Math.abs(innerWidth - lastW) > 40) {
        lastW = innerWidth;
        paintAura();
      } else placeLens();
    }, 200);
  });

  paintAura();
})();
