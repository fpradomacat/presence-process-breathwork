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
  let master, body, air, bodyGain, airGain, nasal;
  let sink = null; // where all sound goes
  let keepAlive = null; // <audio> element that keeps playback alive with the screen off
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

    /* With the screen off, Chrome suspends a bare AudioContext. Playing
       its output through a real <audio> element (plus a media session)
       makes it count as media playback, so it keeps going. */
    sink = ac.destination;
    try {
      const dest = ac.createMediaStreamDestination();
      keepAlive = new Audio();
      keepAlive.srcObject = dest.stream;
      keepAlive.play().catch(() => {});
      sink = dest;
    } catch {
      sink = ac.destination;
    }
    ac.addEventListener('statechange', () => {
      if (S.running && ac.state !== 'running') ac.resume().catch(() => {});
    });

    master = ac.createGain();
    master.gain.value = 0;
    const dark = ac.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 1500;
    dark.Q.value = 0.4;
    const clean = ac.createBiquadFilter();
    clean.type = 'highpass';
    clean.frequency.value = 80;
    master.connect(dark).connect(clean).connect(sink);

    // the body: warm air through the nose
    const src1 = ac.createBufferSource();
    src1.buffer = noiseBuffer(ac, 7, true);
    src1.loop = true;
    body = ac.createBiquadFilter();
    body.type = 'bandpass';
    body.Q.value = 0.7;
    body.frequency.value = 380;
    nasal = ac.createBiquadFilter();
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

  function pump() {
    if (!ac || !S.running) return;
    // far ahead: timers are throttled when the screen is off
    const horizon = ac.currentTime + 600;
    while (scheduledUntil < horizon && scheduledUntil < S.end - 0.01) {
      scheduleBreath(scheduledUntil);
      scheduledUntil += CYCLE;
    }
  }

  function bell(at) {
    if (!ac) return;
    const out = ac.createGain();
    out.gain.value = 0.22;
    out.connect(sink);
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

  async function start() {
    await initAudio();
    if (!ac) t0perf = performance.now();
    const t = now();
    S.running = true;
    S.start = t + LEAD;
    S.end = S.start + minutes * 60;
    document.body.classList.add('in-session');
    mediaSession(true);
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
    if (on && keepAlive && keepAlive.paused) keepAlive.play().catch(() => {});
    if (!on && keepAlive) setTimeout(() => !S.running && keepAlive.pause(), 1500);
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
    if (S.running && ac && ac.state !== 'running') ac.resume().catch(() => {});
    if (S.running && keepAlive && keepAlive.paused) keepAlive.play().catch(() => {});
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
