const MUTE_KEY = 'itdestek_sound_muted';

let ctx: AudioContext | null = null;
let pending = false;

type AudioContextCtor = typeof AudioContext;

function audioCtor(): AudioContextCtor | null {
  const w = window as Window & { webkitAudioContext?: AudioContextCtor };
  return window.AudioContext || w.webkitAudioContext || null;
}

function getCtx() {
  const Ctor = audioCtor();
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

export function isSoundMuted() {
  return localStorage.getItem(MUTE_KEY) === '1';
}

export function setSoundMuted(muted: boolean) {
  localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
}

let stopCurrent: (() => void) | null = null;

function beep(
  audio: AudioContext,
  master: GainNode,
  freq: number,
  start: number,
  duration: number,
  oscs: OscillatorNode[],
) {
  const body = audio.createOscillator();
  const edge = audio.createOscillator();
  const bodyMix = audio.createGain();
  const edgeMix = audio.createGain();
  const env = audio.createGain();

  body.type = 'square';
  edge.type = 'sine';
  body.frequency.setValueAtTime(freq, start);
  edge.frequency.setValueAtTime(freq * 2, start);
  bodyMix.gain.setValueAtTime(0.34, start);
  edgeMix.gain.setValueAtTime(0.5, start);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(0.95, start + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  body.connect(bodyMix);
  edge.connect(edgeMix);
  bodyMix.connect(env);
  edgeMix.connect(env);
  env.connect(master);

  body.start(start);
  edge.start(start);
  const stopAt = start + duration + 0.02;
  body.stop(stopAt);
  edge.stop(stopAt);
  oscs.push(body, edge);
  body.onended = () => {
    body.disconnect();
    edge.disconnect();
    bodyMix.disconnect();
    edgeMix.disconnect();
    env.disconnect();
  };
}

/** Dört çift yüksek-alçak bip. Kısa zilden daha uzun ve daha sert. */
function playChime(audio: AudioContext) {
  stopCurrent?.();

  const master = audio.createGain();
  master.gain.setValueAtTime(0.9, audio.currentTime);
  master.connect(audio.destination);

  const oscs: OscillatorNode[] = [];
  const high = 1568;
  const low = 1046;
  const beepLen = 0.15;
  const innerGap = 0.05;
  const pairGap = 0.2;
  const t0 = audio.currentTime + 0.01;

  for (let i = 0; i < 4; i++) {
    const base = t0 + i * (beepLen * 2 + innerGap + pairGap);
    beep(audio, master, high, base, beepLen, oscs);
    beep(audio, master, low, base + beepLen + innerGap, beepLen, oscs);
  }

  const total = 4 * (beepLen * 2 + innerGap + pairGap);

  function stop() {
    window.clearTimeout(timer);
    const now = audio.currentTime;
    try {
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    } catch {
      /* bağlam kapanmış olabilir */
    }
    for (const osc of oscs) {
      try {
        osc.stop(now + 0.05);
      } catch {
        /* zaten durmuş */
      }
    }
    window.setTimeout(() => {
      try {
        master.disconnect();
      } catch {
        /* zaten ayrılmış */
      }
    }, 80);
    if (stopCurrent === stop) stopCurrent = null;
  }

  const timer = window.setTimeout(() => {
    try {
      master.disconnect();
    } catch {
      /* zaten ayrılmış */
    }
    if (stopCurrent === stop) stopCurrent = null;
  }, (total + 0.25) * 1000);

  stopCurrent = stop;
}

function flushPending(audio: AudioContext) {
  if (!pending || audio.state !== 'running' || isSoundMuted()) return;
  pending = false;
  playChime(audio);
}

export function unlockTicketSound() {
  const audio = getCtx();
  if (!audio) return;
  void audio.resume().then(() => flushPending(audio));
}

export function bindTicketSoundUnlock() {
  const onGesture = () => unlockTicketSound();
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture);
  return () => {
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
  };
}

/** Tarayıcı ilk dokunuştan önce sesi keserse, sonraki dokunuşta çalar. */
export function playNewTicketSound() {
  if (isSoundMuted()) return;
  const audio = getCtx();
  if (!audio) return;
  if (audio.state !== 'running') {
    pending = true;
    void audio.resume().then(() => flushPending(audio));
    return;
  }
  playChime(audio);
}

export function vibrateForTicket() {
  if (isSoundMuted()) return;
  try {
    navigator.vibrate?.([180, 60, 180, 200, 180, 60, 180, 200, 180, 60, 180]);
  } catch {
    /* bu cihazda titreşim yok */
  }
}
