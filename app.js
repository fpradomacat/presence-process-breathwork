/* Presencia · respiración consciente conectada (El proceso de la presencia)
   One kind of breath: in and out through the nose, the in-breath and the
   out-breath the same length, no pause between them. Two speeds.
   15 minutes or more.
   The audio clock drives everything, so the sound and the circle never
   drift apart. */
(() => {
  'use strict';

  // half a cycle, in seconds: the in-breath and the out-breath are equal
  const SPEEDS = { slow: 2, fast: 1.5 }; // cycles of 4 s and 3 s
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
    if (b && !S.running && !starting) setSpeed(b.dataset.v);
  });
  speedEl.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setSpeed(e.key === 'ArrowLeft' ? 'slow' : 'fast');
    speedEl.querySelector(`[data-v="${speed}"]`).focus();
  });
  setSpeed(speed);

  /* ── Sound: a nasal breath made from filtered noise ─────────
     Chrome on Android silences Web Audio when the screen turns off, but
     keeps playing a real <audio> element. So the breath is rendered
     offline into a WAV (a few minutes that loop seamlessly) and played
     by an <audio> element with a media session. */
  const LOOP = 240; // seconds; a whole number of cycles at both speeds
  const SR = 16000; // nothing above ~1.5 kHz, so this is plenty
  let body, air, bodyGain, airGain, nasal;
  let ac = null; // the offline context while rendering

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
     soft nasal resonance; only a whisper of hiss on top. */
  function buildGraph(ctx) {
    const master = ctx.createGain();
    master.gain.value = 0.9;
    const dark = ctx.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 1500;
    dark.Q.value = 0.4;
    const clean = ctx.createBiquadFilter();
    clean.type = 'highpass';
    clean.frequency.value = 80;
    master.connect(dark).connect(clean).connect(ctx.destination);

    const src1 = ctx.createBufferSource();
    src1.buffer = noiseBuffer(ctx, 7, true);
    src1.loop = true;
    body = ctx.createBiquadFilter();
    body.type = 'bandpass';
    body.Q.value = 0.7;
    body.frequency.value = 380;
    nasal = ctx.createBiquadFilter();
    nasal.type = 'peaking';
    nasal.frequency.value = 780;
    nasal.Q.value = 1.6;
    nasal.gain.value = 4;
    bodyGain = ctx.createGain();
    bodyGain.gain.value = 0;
    src1.connect(body).connect(nasal).connect(bodyGain).connect(master);

    const src2 = ctx.createBufferSource();
    src2.buffer = noiseBuffer(ctx, 5, false);
    src2.loop = true;
    air = ctx.createBiquadFilter();
    air.type = 'bandpass';
    air.Q.value = 0.8;
    air.frequency.value = 1200;
    airGain = ctx.createGain();
    airGain.gain.value = 0;
    src2.connect(air).connect(airGain).connect(master);

    src1.start();
    src2.start(0, 1.7);
  }

  const N = 64;
  const FLOOR = 0.12; // never silent at the turn: the breath is connected
  const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
  function curve(fn) {
    const a = new Float32Array(N);
    for (let i = 0; i < N; i++) a[i] = fn(i / (N - 1));
    return a;
  }

  /* No two breaths sound the same. The timing stays exact (the circle
     is the guide); each breath gets its own depth, colour and shape.
     Values drift from one breath to the next, as a body's would, and
     glide between breaths so nothing jumps at the turn. */
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const drift = (v, step, lo, hi) => clamp(v + rand(-step, step), lo, hi);
  const voice = { depth: 1, tone: 1, air: 1 };

  function scheduleBreath(t0) {
    const e = 0.004; // keep curves from touching
    const was = { ...voice };
    voice.depth = drift(voice.depth, 0.08, 0.86, 1.12); // a little deeper or softer
    voice.tone = drift(voice.tone, 0.05, 0.92, 1.08); // the nose, the posture
    voice.air = drift(voice.air, 0.15, 0.7, 1.3); // how much hiss
    const outDepth = voice.depth * rand(0.92, 1.05);
    const inPeak = rand(0.85, 1.15); // where the swell peaks inside the phase
    const outPeak = rand(0.65, 0.85);
    const glide = (k0, k1) => (x) => k0 + (k1 - k0) * ease(x);
    const tIn = glide(was.tone, voice.tone);
    const tOut = glide(voice.tone, voice.tone);

    // in-breath: drawn in, swells, eases into the turn
    const inGain = curve((x) => FLOOR + (voice.depth - FLOOR) * Math.pow(Math.sin(Math.PI * Math.pow(x, inPeak)), 0.9));
    // out-breath: softer, released at first, then lets go
    const outGain = curve(
      (x) => FLOOR + (0.8 * outDepth - FLOOR) * Math.pow(Math.sin(Math.PI * Math.pow(x, outPeak)), 1.1),
    );
    const inFreq = curve((x) => (320 + 220 * ease(x)) * tIn(x));
    const outFreq = curve((x) => (500 - 230 * ease(x)) * tOut(x));
    const inAir = curve((x) => (1050 + 400 * ease(x)) * tIn(x));
    const outAir = curve((x) => (1250 - 400 * ease(x)) * tOut(x));
    const inAirGain = inGain.map((v) => v * 0.3 * voice.air);
    const outAirGain = outGain.map((v) => v * 0.12 * voice.air);

    bodyGain.gain.setValueCurveAtTime(inGain, t0, INHALE - e);
    body.frequency.setValueCurveAtTime(inFreq, t0, INHALE - e);
    airGain.gain.setValueCurveAtTime(inAirGain, t0, INHALE - e);
    air.frequency.setValueCurveAtTime(inAir, t0, INHALE - e);
    nasal.frequency.setTargetAtTime(780 * voice.tone * rand(0.97, 1.03), t0, CYCLE / 3);
    const t1 = t0 + INHALE;
    bodyGain.gain.setValueCurveAtTime(outGain, t1, EXHALE - e);
    body.frequency.setValueCurveAtTime(outFreq, t1, EXHALE - e);
    airGain.gain.setValueCurveAtTime(outAirGain, t1, EXHALE - e);
    air.frequency.setValueCurveAtTime(outAir, t1, EXHALE - e);
  }

  function toWav(f32, sr) {
    const buf = new ArrayBuffer(44 + f32.length * 2);
    const v = new DataView(buf);
    const str = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF');
    v.setUint32(4, 36 + f32.length * 2, true);
    str(8, 'WAVEfmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, sr, true);
    v.setUint32(28, sr * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    str(36, 'data');
    v.setUint32(40, f32.length * 2, true);
    for (let i = 0; i < f32.length; i++)
      v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f32[i])) * 32767, true);
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }

  const loops = {};
  async function renderLoop() {
    if (loops[speed]) return loops[speed];
    const extra = 0.2;
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    ac = new Off(1, Math.ceil(SR * (LOOP + extra)), SR);
    buildGraph(ac);
    voice.depth = voice.tone = voice.air = 1;
    for (let t = 0; t < LOOP + extra; t += CYCLE) scheduleBreath(t);
    const out = (await ac.startRendering()).getChannelData(0);
    // fold the tail into the head so the end flows into the start
    const n = SR * LOOP;
    const x = Math.floor(SR * 0.1);
    const f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = out[i];
    for (let i = 0; i < x; i++) {
      const k = i / x;
      f[i] = out[i] * k + out[n + i] * (1 - k);
    }
    ac = null;
    return (loops[speed] = toWav(f, SR));
  }

  let bellUrl = '';
  async function renderBell() {
    if (bellUrl) return bellUrl;
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = new Off(1, SR * 7, SR);
    const out = ctx.createGain();
    out.gain.value = 0.22;
    out.connect(ctx.destination);
    [
      [432, 1, 6],
      [864, 0.35, 4],
      [1296 * 1.003, 0.12, 2.5],
    ].forEach(([f, g, dur]) => {
      const o = ctx.createOscillator();
      const v = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      v.gain.setValueAtTime(0, 0);
      v.gain.linearRampToValueAtTime(g, 0.02);
      v.gain.exponentialRampToValueAtTime(0.0001, dur);
      o.connect(v).connect(out);
      o.start(0);
      o.stop(dur + 0.1);
    });
    bellUrl = toWav((await ctx.startRendering()).getChannelData(0), SR);
    return bellUrl;
  }

  const player = new Audio();
  player.loop = true;
  const bellPlayer = new Audio();
  let fadeTimer = 0;
  function fadeTo(v, sec, done) {
    clearInterval(fadeTimer);
    const from = player.volume;
    const t0 = performance.now();
    fadeTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / (sec * 1000));
      player.volume = from + (v - from) * k;
      if (k >= 1) {
        clearInterval(fadeTimer);
        done?.();
      }
    }, 40);
  }

  /* ── Session ─────────────────────────────────────────────── */
  const S = { running: false, start: 0, end: 0, word: '' };
  let wake = null;
  let ui = 0;

  const now = () => performance.now() / 1000;

  /* ── The circle: its scale and its glow are the only things that
     move, as Web Animations the GPU compositor runs on its own. ── */
  const breathEl = $('#breath');
  const glowEl = $('#glow');
  const SINE = 'cubic-bezier(0.37, 0, 0.63, 1)';
  const MIN_S = 0.72; // Neyen's range: 0.72 → 1.12
  const MAX_S = 1.12;
  const IDLE_S = 0.86;
  const GLOW = 0.85;
  let settleAnims = [];
  let breathAnims = [];

  // from wherever the circle is, ease to rest (or to the start of a breath)
  function settle(toScale, ms) {
    const fromT = getComputedStyle(breathEl).transform;
    const fromO = getComputedStyle(glowEl).opacity;
    [...settleAnims, ...breathAnims].forEach((a) => a.cancel());
    breathAnims = [];
    const opts = { duration: ms, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' };
    settleAnims = [
      breathEl.animate([{ transform: fromT }, { transform: `scale(${toScale})` }], opts),
      glowEl.animate([{ opacity: fromO }, { opacity: 0 }], opts),
    ];
  }

  function breathe(delayMs) {
    const turn = INHALE / CYCLE;
    const timing = { duration: CYCLE * 1000, iterations: Infinity, delay: delayMs };
    breathAnims = [
      breathEl.animate(
        [
          { offset: 0, transform: `scale(${MIN_S})`, easing: SINE },
          { offset: turn, transform: `scale(${MAX_S})`, easing: SINE },
          { offset: 1, transform: `scale(${MIN_S})` },
        ],
        timing,
      ),
      glowEl.animate(
        [
          { offset: 0, opacity: 0, easing: SINE },
          { offset: turn, opacity: GLOW, easing: SINE },
          { offset: 1, opacity: 0 },
        ],
        timing,
      ),
    ];
  }

  // the audio clock is the truth; nudge the animation back onto it
  function resync() {
    const e = now() - S.start;
    if (e < 0) return;
    for (const a of breathAnims) {
      if (a.currentTime == null) continue;
      const have = (a.currentTime - LEAD * 1000) % (CYCLE * 1000);
      const off = Math.abs(have - (e % CYCLE) * 1000);
      if (off > 40 && off < CYCLE * 1000 - 40) a.currentTime = LEAD * 1000 + e * 1000;
    }
  }

  let starting = false;
  async function start() {
    if (starting) return;
    starting = true;
    setWord('…');
    try {
      const [url] = await Promise.all([renderLoop(), renderBell()]);
      // begin LEAD seconds before the loop's start; fade in meanwhile
      player.src = url;
      player.currentTime = LOOP - LEAD;
      player.volume = 0;
      await player.play();
    } catch {}
    starting = false;
    const t = now();
    S.running = true;
    S.start = t + LEAD;
    S.end = S.start + minutes * 60;
    document.body.classList.add('in-session');
    mediaSession(true);
    orb.setAttribute('aria-label', 'Terminar');
    S.word = '';
    setWord('Por la nariz');

    settle(MIN_S, LEAD * 1000);
    breathe(LEAD * 1000);
    fadeTo(0.9, LEAD);
    tick();
    ui = setInterval(tick, 200);
    try {
      wake = await navigator.wakeLock?.request('screen');
    } catch {}
  }

  function stop(finished) {
    if (!S.running) return;
    S.running = false;
    clearInterval(ui);
    fadeTo(0, finished ? 0.4 : 1.2, () => player.pause());
    if (finished) {
      bellPlayer.src = bellUrl;
      setTimeout(() => bellPlayer.play().catch(() => {}), 300);
    }
    try {
      wake?.release();
    } catch {}
    wake = null;
    settle(IDLE_S, 1600);
    mediaSession(false);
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
  function mediaSession(on) {
    const ms = navigator.mediaSession;
    if (!ms) return;
    try {
      if (on) {
        ms.metadata = new MediaMetadata({ title: 'Respiración consciente', artist: 'Presencia' });
        ms.setActionHandler('pause', () => stop(false));
        ms.setActionHandler('stop', () => stop(false));
      }
      ms.playbackState = on ? 'playing' : 'none';
    } catch {}
  }

  document.addEventListener('visibilitychange', async () => {
    if (S.running && player.paused) player.play().catch(() => {});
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

})();
