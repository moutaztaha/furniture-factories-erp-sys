// ============================================================
// Ringtone - Phone-like ring using Web Audio API
// ============================================================

let isRinging = false;
let stopFn: (() => void) | null = null;

/**
 * Play a phone-like ringing sound.
 * @param duration  Total duration in seconds (default 3s)
 * @param volume    Volume 0-1 (default 0.8)
 */
export function playRingtone(duration = 3, volume = 0.8) {
  if (isRinging) return;
  isRinging = true;

  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const masterGain = ctx.createGain();
    masterGain.gain.value = volume;
    masterGain.connect(ctx.destination);

    // Phone ring = two alternating tones (440Hz + 480Hz), pulsing on/off
    const ringFreqs = [440, 480];
    const oscillators: OscillatorNode[] = [];
    const gains: GainNode[] = [];

    ringFreqs.forEach(freq => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(masterGain);
      oscillators.push(osc);
      gains.push(gain);
    });

    // Create pulsing pattern: ring 0.8s, silence 0.4s, repeat
    const ringOn = 0.8;
    const ringOff = 0.4;
    const cycleLen = ringOn + ringOff;
    const cycles = Math.ceil(duration / cycleLen);

    for (let i = 0; i < cycles; i++) {
      const start = i * cycleLen;
      gains.forEach(g => {
        g.gain.setValueAtTime(1, ctx.currentTime + start);
        g.gain.setValueAtTime(0, ctx.currentTime + start + ringOn);
      });
    }

    oscillators.forEach(osc => {
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + duration);
    });

    stopFn = () => {
      oscillators.forEach(osc => {
        try { osc.stop(); } catch {}
      });
      ctx.close().catch(() => {});
      isRinging = false;
      stopFn = null;
    };

    // Auto-cleanup
    setTimeout(() => {
      if (isRinging) {
        ctx.close().catch(() => {});
        isRinging = false;
        stopFn = null;
      }
    }, (duration + 0.5) * 1000);

  } catch {
    isRinging = false;
  }
}

/** Play a shorter message notification chime (2 pleasant tones) */
export function playMessageChime(volume = 0.6) {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const masterGain = ctx.createGain();
    masterGain.gain.value = volume;
    masterGain.connect(ctx.destination);

    // Two-tone chime: C5 → E5
    const notes = [
      { freq: 523, start: 0, end: 0.15 },      // C5
      { freq: 659, start: 0.15, end: 0.45 },    // E5 (longer, fades out)
    ];

    notes.forEach(({ freq, start, end }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;

      gain.gain.setValueAtTime(0.8, ctx.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + end);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + end + 0.05);
    });

    setTimeout(() => ctx.close().catch(() => {}), 1000);
  } catch {}
}

/** Stop any currently ringing sound */
export function stopRingtone() {
  stopFn?.();
}
