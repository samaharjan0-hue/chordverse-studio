/**
 * ChordCraft Studio — Music Theory, Chord Voicings (Guitar/Ukulele/Bass/Piano),
 * Transposition Engine, Web Audio Multi-Instrument Synth & Pitch Detector
 */

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_TO_SHARP = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };

export function normalizeRoot(root) {
  return FLAT_TO_SHARP[root] || root;
}

export function transposeChord(chordStr, semitones) {
  if (!semitones || !chordStr) return chordStr;
  return chordStr.replace(/([A-G][#b]?)/g, (match) => {
    const sharp = normalizeRoot(match);
    const idx = NOTE_NAMES.indexOf(sharp);
    if (idx === -1) return match;
    const nextIdx = (idx + semitones + 120) % 12;
    return NOTE_NAMES[nextIdx];
  });
}

export function simplifyChord(chordStr) {
  if (!chordStr) return chordStr;
  // 1. Remove slash bass note (e.g. D/F# -> D, G/B -> G)
  const base = String(chordStr).split('/')[0].trim();
  const match = base.match(/^([A-G][#b]?)(.*)$/);
  if (!match) return base;
  const root = match[1];
  const rest = match[2] || '';
  // 2. Preserve minor quality (m, min), strip 7, maj7, add9, sus2, sus4, dim, aug, 9, 11, 13
  const isMinor = /^m(?!aj)/i.test(rest);
  return isMinor ? `${root}m` : root;
}

// ─── Guitar 6-String Voicings (E A D G B e), -1 = muted, 0 = open ──────────
export const GUITAR_CHORDS = {
  'C':     [-1, 3, 2, 0, 1, 0],
  'Cadd9': [-1, 3, 2, 0, 3, 3],
  'Cmaj7': [-1, 3, 2, 0, 0, 0],
  'Cm':    [-1, 3, 5, 5, 4, 3],
  'D':     [-1, -1, 0, 2, 3, 2],
  'Dm':    [-1, -1, 0, 2, 3, 1],
  'Dm7':   [-1, -1, 0, 2, 1, 1],
  'D7':    [-1, -1, 0, 2, 1, 2],
  'Dsus4': [-1, -1, 0, 2, 3, 3],
  'D/F#':  [2, 0, 0, 2, 3, 2],
  'E':     [0, 2, 2, 1, 0, 0],
  'Em':    [0, 2, 2, 0, 0, 0],
  'Em7':   [0, 2, 2, 0, 3, 3],
  'E7':    [0, 2, 0, 1, 0, 0],
  'F':     [1, 3, 3, 2, 1, 1],
  'Fmaj7': [-1, -1, 3, 2, 1, 0],
  'Fm':    [1, 3, 3, 1, 1, 1],
  'F#m':   [2, 4, 4, 2, 2, 2],
  'G':     [3, 2, 0, 0, 0, 3],
  'G7':    [3, 2, 0, 0, 0, 1],
  'Gm':    [3, 5, 5, 3, 3, 3],
  'Gm7':   [3, 5, 3, 3, 3, 3],
  'A':     [-1, 0, 2, 2, 2, 0],
  'Am':    [-1, 0, 2, 2, 1, 0],
  'Am7':   [-1, 0, 2, 0, 1, 0],
  'A7':    [-1, 0, 2, 0, 2, 0],
  'B':     [-1, 2, 4, 4, 4, 2],
  'Bm':    [-1, 2, 4, 4, 3, 2],
  'Bm7':   [-1, 2, 4, 2, 3, 2],
  'B7':    [-1, 2, 1, 2, 0, 2],
  'Bb':    [-1, 1, 3, 3, 3, 1],
  'C#m':   [-1, 4, 6, 6, 5, 4],
  'Eb':    [-1, -1, 1, 3, 4, 3],
  'Ab':    [4, 6, 6, 5, 4, 4]
};

// ─── Ukulele 4-String Voicings (G C E A) ───────────────────────────────────
export const UKULELE_CHORDS = {
  'C':     [0, 0, 0, 3],
  'Cadd9': [0, 2, 0, 3],
  'Cmaj7': [0, 0, 0, 2],
  'Cm':    [0, 3, 3, 3],
  'D':     [2, 2, 2, 0],
  'Dm':    [2, 2, 1, 0],
  'Dm7':   [2, 2, 1, 3],
  'D7':    [2, 2, 2, 3],
  'D/F#':  [2, 2, 2, 0],
  'E':     [4, 4, 4, 2],
  'Em':    [0, 4, 3, 2],
  'Em7':   [0, 2, 0, 2],
  'E7':    [1, 2, 0, 2],
  'F':     [2, 0, 1, 0],
  'Fmaj7': [2, 4, 1, 3],
  'Fm':    [1, 0, 1, 3],
  'F#m':   [2, 1, 2, 0],
  'G':     [0, 2, 3, 2],
  'G7':    [0, 2, 1, 2],
  'Gm':    [0, 2, 3, 1],
  'Gm7':   [0, 2, 1, 1],
  'A':     [2, 1, 0, 0],
  'Am':    [2, 0, 0, 0],
  'Am7':   [0, 0, 0, 0],
  'A7':    [0, 1, 0, 0],
  'B':     [4, 3, 2, 2],
  'Bm':    [4, 2, 2, 2],
  'Bm7':   [2, 2, 2, 2],
  'B7':    [2, 3, 2, 2],
  'Bb':    [3, 2, 1, 1]
};

// ─── Piano Chord Notes (semitone offsets from C3 = 48) ─────────────────────
const CHORD_INTERVALS = {
  '':      [0, 4, 7],
  'm':     [0, 3, 7],
  '7':     [0, 4, 7, 10],
  'maj7':  [0, 4, 7, 11],
  'm7':    [0, 3, 7, 10],
  'add9':  [0, 4, 7, 14],
  'sus4':  [0, 5, 7],
  'sus2':  [0, 2, 7],
  'dim':   [0, 3, 6],
  'aug':   [0, 4, 8]
};

export function getChordMidiNotes(chordName, baseOctave = 48) {
  const clean = String(chordName || 'C').split('/')[0].trim();
  const match = clean.match(/^([A-G][#b]?)(.*)$/);
  if (!match) return [60, 64, 67];
  const root = normalizeRoot(match[1]);
  const quality = match[2] || '';
  const rootIdx = NOTE_NAMES.indexOf(root);
  const intervals = CHORD_INTERVALS[quality] || (quality.startsWith('m') ? CHORD_INTERVALS['m'] : CHORD_INTERVALS['']);
  return intervals.map(iv => baseOctave + rootIdx + iv);
}

export function getGuitarVoicing(chordName) {
  if (GUITAR_CHORDS[chordName]) return GUITAR_CHORDS[chordName];
  const base = chordName.split('/')[0];
  if (GUITAR_CHORDS[base]) return GUITAR_CHORDS[base];
  const simple = base.replace(/(add9|maj7|sus4|sus2|7)$/, '');
  return GUITAR_CHORDS[simple] || GUITAR_CHORDS['G'];
}

export function getUkuleleVoicing(chordName) {
  if (UKULELE_CHORDS[chordName]) return UKULELE_CHORDS[chordName];
  const base = chordName.split('/')[0];
  if (UKULELE_CHORDS[base]) return UKULELE_CHORDS[base];
  const simple = base.replace(/(add9|maj7|sus4|sus2|7)$/, '');
  return UKULELE_CHORDS[simple] || UKULELE_CHORDS['G'];
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToNoteInfo(freq) {
  if (!freq || freq < 40 || freq > 2200) return null;
  const noteNum = 12 * (Math.log2(freq / 440)) + 69;
  const rounded = Math.round(noteNum);
  const cents = Math.round((noteNum - rounded) * 100);
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  return { name, octave, full: `${name}${octave}`, cents, freq, midi: rounded };
}

// ─── Web Audio Multi-Instrument Synthesizer ────────────────────────────────
class StudioSynth {
  constructor() {
    this.ctx = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  playTone(freq, { instrument = 'piano', duration = 1.4, delay = 0, gainPeak = 0.25 } = {}) {
    const ctx = this.ensure();
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    if (instrument === 'acoustic' || instrument === '12string') {
      osc.type = 'triangle';
      osc2.type = 'sawtooth';
      osc2.detune.value = instrument === '12string' ? 1200 : 4;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3200, now);
      filter.frequency.exponentialRampToValueAtTime(600, now + duration);
    } else if (instrument === 'electric') {
      osc.type = 'sawtooth';
      osc2.type = 'square';
      osc2.detune.value = 6;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(900, now + duration);
    } else if (instrument === 'classical' || instrument === 'ukulele') {
      osc.type = 'sine';
      osc2.type = 'triangle';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(500, now + duration);
    } else if (instrument === 'bass') {
      osc.type = 'triangle';
      osc2.type = 'sine';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(650, now);
    } else {
      // Piano / Vocal reference
      osc.type = 'triangle';
      osc2.type = 'sine';
      osc2.frequency.value = freq * 2;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(4200, now);
      filter.frequency.exponentialRampToValueAtTime(800, now + duration);
    }

    osc.frequency.setValueAtTime(freq, now);
    if (instrument !== 'piano') osc2.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.25;

    osc.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
  }

  playChord(chordName, instrument = 'acoustic') {
    if (instrument === 'ukulele') {
      const openMidi = [67, 60, 64, 69]; // G4 C4 E4 A4
      const frets = getUkuleleVoicing(chordName);
      frets.forEach((f, i) => {
        if (f >= 0) this.playTone(midiToFreq(openMidi[i] + f), { instrument: 'ukulele', delay: i * 0.035, duration: 1.5, gainPeak: 0.18 });
      });
      return;
    }

    if (instrument === 'piano') {
      const notes = getChordMidiNotes(chordName, 48);
      notes.forEach((m, i) => {
        this.playTone(midiToFreq(m), { instrument: 'piano', delay: i * 0.02, duration: 1.8, gainPeak: 0.18 });
      });
      return;
    }

    if (instrument === 'bass') {
      const notes = getChordMidiNotes(chordName, 28);
      this.playTone(midiToFreq(notes[0]), { instrument: 'bass', delay: 0, duration: 1.4, gainPeak: 0.32 });
      return;
    }

    // Guitar strum (E2 A2 D3 G3 B3 E4)
    const openMidi = [40, 45, 50, 55, 59, 64];
    const frets = getGuitarVoicing(chordName);
    frets.forEach((f, i) => {
      if (f >= 0) {
        this.playTone(midiToFreq(openMidi[i] + f), {
          instrument,
          delay: i * 0.035,
          duration: 1.7,
          gainPeak: 0.14
        });
      }
    });
  }

  playClick(accent = false) {
    const ctx = this.ensure();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = accent ? 1100 : 760;
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }
}

export const synth = new StudioSynth();

// ─── SVG Fretboard Renderer (Guitar 6-string / Ukulele 4-string / Bass) ────
export function renderFretboardSVG(chordName, instrument = 'guitar') {
  const isUke = instrument === 'ukulele';
  const frets = isUke ? getUkuleleVoicing(chordName) : getGuitarVoicing(chordName);
  const strings = frets.length;
  const labels = isUke ? ['G', 'C', 'E', 'A'] : ['E', 'A', 'D', 'G', 'B', 'e'];

  const playedFrets = frets.filter(f => f > 0);
  const maxFret = playedFrets.length ? Math.max(...playedFrets) : 4;
  const minFret = playedFrets.length ? Math.min(...playedFrets) : 1;
  const baseFret = maxFret > 4 ? minFret : 1;

  const w = 170;
  const h = 185;
  const left = 30;
  const top = 34;
  const gridW = 114;
  const gridH = 120;
  const fretCount = 4;
  const sGap = gridW / (strings - 1);
  const fGap = gridH / fretCount;

  let svg = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="chord-svg" xmlns="http://www.w3.org/2000/svg">`;
  svg += `<text x="${w / 2}" y="16" text-anchor="middle" fill="#111827" font-size="14" font-weight="700" font-family="monospace">${chordName}</text>`;

  // Nut or base fret indicator
  if (baseFret === 1) {
    svg += `<rect x="${left}" y="${top - 3}" width="${gridW}" height="5" fill="#111827" rx="1"/>`;
  } else {
    svg += `<text x="${left - 12}" y="${top + fGap * 0.65}" text-anchor="end" fill="#4f46e5" font-size="11" font-weight="700">${baseFret}fr</text>`;
  }

  // Horizontal frets
  for (let f = 0; f <= fretCount; f++) {
    const y = top + f * fGap;
    svg += `<line x1="${left}" y1="${y}" x2="${left + gridW}" y2="${y}" stroke="#cbd5e1" stroke-width="1.5"/>`;
  }

  // Vertical strings + markers
  for (let s = 0; s < strings; s++) {
    const x = left + s * sGap;
    svg += `<line x1="${x}" y1="${top}" x2="${x}" y2="${top + gridH}" stroke="#64748b" stroke-width="${isUke ? 1.5 : 2.1 - s * 0.18}"/>`;
    svg += `<text x="${x}" y="${top + gridH + 18}" text-anchor="middle" fill="#64748b" font-size="10" font-family="monospace">${labels[s]}</text>`;

    const val = frets[s];
    if (val === -1) {
      svg += `<text x="${x}" y="${top - 8}" text-anchor="middle" fill="#ef4444" font-size="12" font-weight="700">×</text>`;
    } else if (val === 0) {
      svg += `<circle cx="${x}" cy="${top - 12}" r="4" fill="none" stroke="#10b981" stroke-width="1.8"/>`;
    } else {
      const rel = val - baseFret + 1;
      if (rel >= 1 && rel <= fretCount) {
        const cy = top + (rel - 0.5) * fGap;
        svg += `<circle cx="${x}" cy="${cy}" r="7.5" fill="#4f46e5"/>`;
        svg += `<text x="${x}" y="${cy + 3.5}" text-anchor="middle" fill="#ffffff" font-size="9" font-weight="700">${val}</text>`;
      }
    }
  }

  svg += `</svg>`;
  return svg;
}

// ─── Autocorrelation Pitch Detection (for Chromatic Tuner & Vocal Trainer) ─
export function autoCorrelatePitch(buf, sampleRate) {
  const SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);
  if (rms < 0.012) return -1; // too quiet

  let r1 = 0, r2 = SIZE - 1;
  const thres = 0.2;
  for (let i = 0; i < SIZE / 2; i++) {
    if (Math.abs(buf[i]) < thres) { r1 = i; break; }
  }
  for (let i = 1; i < SIZE / 2; i++) {
    if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; }
  }

  const trimmed = buf.slice(r1, r2);
  const len = trimmed.length;
  if (len < 32) return -1;

  const c = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let sum = 0;
    for (let j = 0; j < len - i; j++) sum += trimmed[j] * trimmed[j + i];
    c[i] = sum;
  }

  let d = 0;
  while (d < len - 1 && c[d] > c[d + 1]) d++;

  let maxval = -1, maxpos = -1;
  for (let i = d; i < len; i++) {
    if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  }
  if (maxpos <= 0) return -1;

  // Parabolic interpolation for sub-sample precision
  let T0 = maxpos;
  const x1 = c[T0 - 1] || 0;
  const x2 = c[T0];
  const x3 = c[T0 + 1] || 0;
  const a = (x1 + x3 - 2 * x2) / 2;
  const b = (x3 - x1) / 2;
  if (a) T0 = T0 - b / (2 * a);

  const freq = sampleRate / T0;
  return (freq >= 55 && freq <= 1800) ? freq : -1;
}

// ─── Instrument Tuning Presets ─────────────────────────────────────────────
export const TUNING_PRESETS = {
  chromatic: { label: 'Chromatic (All Notes / Vocal / Piano)', strings: [] },
  guitar_std: {
    label: 'Guitar — Standard (E A D G B e)',
    strings: [
      { name: 'E2', freq: 82.41 }, { name: 'A2', freq: 110.00 }, { name: 'D3', freq: 146.83 },
      { name: 'G3', freq: 196.00 }, { name: 'B3', freq: 246.94 }, { name: 'E4', freq: 329.63 }
    ]
  },
  guitar_dropd: {
    label: 'Guitar — Drop D (D A D G B e)',
    strings: [
      { name: 'D2', freq: 73.42 }, { name: 'A2', freq: 110.00 }, { name: 'D3', freq: 146.83 },
      { name: 'G3', freq: 196.00 }, { name: 'B3', freq: 246.94 }, { name: 'E4', freq: 329.63 }
    ]
  },
  guitar_openg: {
    label: 'Guitar — Open G (D G D G B D)',
    strings: [
      { name: 'D2', freq: 73.42 }, { name: 'G2', freq: 98.00 }, { name: 'D3', freq: 146.83 },
      { name: 'G3', freq: 196.00 }, { name: 'B3', freq: 246.94 }, { name: 'D4', freq: 293.66 }
    ]
  },
  ukulele_std: {
    label: 'Ukulele — Standard (G C E A)',
    strings: [
      { name: 'G4', freq: 392.00 }, { name: 'C4', freq: 261.63 }, { name: 'E4', freq: 329.63 }, { name: 'A4', freq: 440.00 }
    ]
  },
  ukulele_baritone: {
    label: 'Ukulele — Baritone (D G B E)',
    strings: [
      { name: 'D3', freq: 146.83 }, { name: 'G3', freq: 196.00 }, { name: 'B3', freq: 246.94 }, { name: 'E4', freq: 329.63 }
    ]
  },
  bass_4: {
    label: 'Bass — 4-String (E A D G)',
    strings: [
      { name: 'E1', freq: 41.20 }, { name: 'A1', freq: 55.00 }, { name: 'D2', freq: 73.42 }, { name: 'G2', freq: 98.00 }
    ]
  },
  bass_5: {
    label: 'Bass — 5-String (B E A D G)',
    strings: [
      { name: 'B0', freq: 30.87 }, { name: 'E1', freq: 41.20 }, { name: 'A1', freq: 55.00 }, { name: 'D2', freq: 73.42 }, { name: 'G2', freq: 98.00 }
    ]
  }
};

