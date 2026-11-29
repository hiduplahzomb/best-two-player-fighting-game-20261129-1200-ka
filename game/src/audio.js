// Tiny WebAudio synth: every sound is an oscillator burst, no audio files.
// Created lazily on the first user gesture (browsers block audio before
// one); screenshot mode never touches it.
export function createAudio() {
  let ctx = null;
  let enabled = true;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch {
      return null;
    }
    return ctx;
  }

  function tone(freq, duration, type, gain, slideTo) {
    if (!enabled) return;
    const ac = ensure();
    if (!ac || ac.state === 'suspended') return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    amp.gain.setValueAtTime(gain || 0.12, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(amp);
    amp.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function noise(duration, gain, lowpass) {
    if (!enabled) return;
    const ac = ensure();
    if (!ac || ac.state === 'suspended') return;
    const length = Math.floor(ac.sampleRate * duration);
    const buffer = ac.createBuffer(1, length, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass || 1200;
    const amp = ac.createGain();
    amp.gain.value = gain || 0.2;
    src.connect(filter);
    filter.connect(amp);
    amp.connect(ac.destination);
    src.start();
  }

  return {
    /** Call from any user gesture so the context is allowed to start. */
    unlock() {
      const ac = ensure();
      if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    },
    setEnabled(value) { enabled = value; },
    isEnabled() { return enabled; },
    jab() { noise(0.07, 0.16, 1800); tone(180, 0.07, 'square', 0.07, 90); },
    kick() { noise(0.1, 0.22, 900); tone(120, 0.1, 'square', 0.1, 55); },
    heavy() { noise(0.18, 0.3, 600); tone(85, 0.2, 'sawtooth', 0.14, 38); },
    burst() {
      noise(0.3, 0.3, 2400);
      tone(220, 0.3, 'sawtooth', 0.12, 660);
      tone(110, 0.35, 'square', 0.1, 55);
    },
    block() { tone(520, 0.05, 'triangle', 0.09, 380); },
    jump() { tone(260, 0.12, 'sine', 0.05, 420); },
    ko() {
      tone(196, 0.5, 'sine', 0.16, 98);
      tone(294, 0.5, 'sine', 0.1, 147);
      noise(0.4, 0.25, 500);
    },
    bell() { tone(880, 0.4, 'sine', 0.14, 880); tone(1320, 0.3, 'sine', 0.07, 1320); },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => tone(f, 0.22, 'triangle', 0.12), i * 110);
      });
    },
  };
}
