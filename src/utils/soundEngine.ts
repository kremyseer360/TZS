export type SoundEventType =
  | 'scan_ok'
  | 'scan_error'
  | 'cart_add'
  | 'invoice_issued'
  | 'repair_intake'
  | 'repair_ready'
  | 'payment_ok'
  | 'return_void'
  | 'expense_added'
  | 'lock';

const SOUND_MUTE_KEY = 'tzs_sound_muted_v1';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function isSoundMuted(): boolean {
  try {
    return localStorage.getItem(SOUND_MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  try {
    localStorage.setItem(SOUND_MUTE_KEY, muted ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  peakGain = 0.14
): void {
  const start = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peakGain, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.015);
}

/**
 * Al-Ameen accounting-style crisp synthesized audio feedback across POS, repairs, and ledger actions.
 */
export function playAccountingSound(event: SoundEventType): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (event) {
      case 'scan_ok':
        // Classic crisp laser barcode scanner two-step confirmation
        scheduleTone(ctx, 1046.5, 0, 0.055, 'triangle', 0.14);
        scheduleTone(ctx, 1396.9, 0.05, 0.07, 'sine', 0.12);
        break;

      case 'scan_error':
        // Distinct accounting warning double low tone
        scheduleTone(ctx, 240, 0, 0.11, 'sawtooth', 0.09);
        scheduleTone(ctx, 185, 0.13, 0.16, 'sawtooth', 0.09);
        break;

      case 'cart_add':
        // Subtle tactile POS item tap
        scheduleTone(ctx, 784, 0, 0.045, 'triangle', 0.1);
        break;

      case 'invoice_issued':
        // Signature Al-Ameen style cash register bell + confirmation arpeggio
        scheduleTone(ctx, 523.25, 0, 0.09, 'triangle', 0.14);
        scheduleTone(ctx, 659.25, 0.075, 0.09, 'triangle', 0.14);
        scheduleTone(ctx, 783.99, 0.15, 0.1, 'sine', 0.15);
        scheduleTone(ctx, 1046.5, 0.225, 0.24, 'sine', 0.16);
        scheduleTone(ctx, 2093, 0.23, 0.18, 'sine', 0.05);
        break;

      case 'repair_intake':
        // Warm workshop intake dual chime
        scheduleTone(ctx, 440, 0, 0.09, 'sine', 0.12);
        scheduleTone(ctx, 587.33, 0.085, 0.15, 'sine', 0.13);
        break;

      case 'repair_ready':
        // Bright ready-for-delivery bell
        scheduleTone(ctx, 659.25, 0, 0.09, 'sine', 0.13);
        scheduleTone(ctx, 880, 0.085, 0.18, 'sine', 0.14);
        break;

      case 'payment_ok':
        // Crisp cash/debt collection ping
        scheduleTone(ctx, 880, 0, 0.08, 'sine', 0.12);
        scheduleTone(ctx, 1318.5, 0.075, 0.16, 'sine', 0.13);
        break;

      case 'expense_added':
        // Neutral ledger debit confirmation
        scheduleTone(ctx, 493.88, 0, 0.07, 'triangle', 0.11);
        scheduleTone(ctx, 392, 0.07, 0.11, 'triangle', 0.1);
        break;

      case 'return_void':
        // Accounting reversal downward triad
        scheduleTone(ctx, 659.25, 0, 0.08, 'triangle', 0.12);
        scheduleTone(ctx, 523.25, 0.08, 0.08, 'triangle', 0.12);
        scheduleTone(ctx, 392, 0.16, 0.18, 'triangle', 0.12);
        break;

      case 'lock':
        // Clean lock / unlock click
        scheduleTone(ctx, 620, 0, 0.04, 'sine', 0.1);
        scheduleTone(ctx, 460, 0.045, 0.06, 'sine', 0.09);
        break;
    }
  } catch {
    // Ignore Web Audio errors prior to interaction
  }
}
