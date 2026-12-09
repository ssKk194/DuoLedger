/**
 * Peaceful Web Audio API ambient soundscape engine for DuoLedger Dream Place.
 * Generates soft, warm chord progressions & gentle ambient textures without external MP3 dependencies.
 */

export interface DreamTrack {
  id: string;
  title: string;
  subtitle: string;
  mood: string;
  durationLabel: string;
  tempoMs: number;
  chords: number[][];
  hasRainTexture?: boolean;
}

export const DREAM_PLAYLIST: DreamTrack[] = [
  {
    id: "barsaat",
    title: "Barsaat",
    subtitle: "Gentle Monsoon Rain & Warm Keys",
    mood: "Peaceful · Rain",
    durationLabel: "Ambient Loop",
    tempoMs: 3400,
    hasRainTexture: true,
    chords: [
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 392.0], // G6
      [164.81, 196.0, 246.94, 329.63], // Em7
    ],
  },
  {
    id: "banjare",
    title: "Banjare",
    subtitle: "Wandering Acoustic Pad",
    mood: "Calm · Drift",
    durationLabel: "Ambient Loop",
    tempoMs: 3800,
    chords: [
      [146.83, 220.0, 261.63, 329.63], // Dm9
      [196.0, 246.94, 293.66, 349.23], // G7
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [220.0, 261.63, 329.63, 440.0], // Am
    ],
  },
  {
    id: "safar",
    title: "Safar",
    subtitle: "Late Night Highway Horizon",
    mood: "Deep · Serene",
    durationLabel: "Ambient Loop",
    tempoMs: 4200,
    chords: [
      [164.81, 246.94, 293.66, 369.99], // Em9
      [130.81, 196.0, 246.94, 293.66], // Cmaj9
      [196.0, 246.94, 293.66, 369.99], // Gmaj7
      [146.83, 220.0, 293.66, 369.99], // D6
    ],
  },
  {
    id: "chandni",
    title: "Chandni",
    subtitle: "Soft Midnight Strings",
    mood: "Dreamy · Still",
    durationLabel: "Ambient Loop",
    tempoMs: 4000,
    chords: [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [146.83, 174.61, 220.0, 261.63], // Dm7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [196.0, 246.94, 293.66, 329.63], // G6
    ],
  },
];

export class AmbientDreamPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private noiseNode: AudioBufferSourceNode | null = null;
  private chordIndex = 0;
  private volume = 0.22;

  public start(track: DreamTrack) {
    this.stop();

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(
      Math.max(0.01, this.volume),
      ctx.currentTime + 1.2
    );
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = master;
    this.chordIndex = 0;

    if (track.hasRainTexture) {
      this.startRainTexture(ctx, master);
    }

    const playNextChord = () => {
      if (!this.ctx || !this.masterGain) return;
      const chord = track.chords[this.chordIndex % track.chords.length];
      this.chordIndex++;
      this.triggerSoftChord(this.ctx, this.masterGain, chord, track.tempoMs / 1000);
    };

    playNextChord();
    this.timer = setInterval(playNextChord, track.tempoMs);
  }

  /**
   * Plays a subtle, harmonically neutral ambient rain + warm air bed
   * designed to sit softly underneath an original song without clashing.
   */
  public startAmbientBed(includeRain = true) {
    this.stop();

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, this.volume),
      ctx.currentTime + 1.0
    );
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = master;

    if (includeRain) {
      this.startRainTexture(ctx, master);
    }

    // Ultra-gentle warm air pad (5th interval)
    const playWarmBed = () => {
      if (!this.ctx || !this.masterGain) return;
      this.triggerSoftChord(this.ctx, this.masterGain, [110.0, 164.81], 5.2);
    };
    playWarmBed();
    this.timer = setInterval(playWarmBed, 5000);
  }

  private startRainTexture(ctx: AudioContext, destination: AudioNode) {
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.15;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 650;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.18;

    noise.connect(filter);
    filter.connect(rainGain);
    rainGain.connect(destination);
    noise.start();
    this.noiseNode = noise;
  }

  private triggerSoftChord(
    ctx: AudioContext,
    destination: AudioNode,
    freqs: number[],
    durationSec: number
  ) {
    const now = ctx.currentTime;
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const noteGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = idx % 2 === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, now);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(900, now);

      const startDelay = idx * 0.12;
      noteGain.gain.setValueAtTime(0.0001, now + startDelay);
      noteGain.gain.linearRampToValueAtTime(0.11 / freqs.length, now + startDelay + 0.8);
      noteGain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + startDelay + durationSec + 0.6
      );

      osc.connect(filter);
      filter.connect(noteGain);
      noteGain.connect(destination);

      osc.start(now + startDelay);
      osc.stop(now + startDelay + durationSec + 0.7);
    });
  }

  public setVolume(v: number) {
    this.volume = Math.max(0.0001, Math.min(0.6, v));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.1);
    }
  }

  public stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.noiseNode) {
      try {
        this.noiseNode.stop();
      } catch {
        // ignore
      }
      this.noiseNode = null;
    }
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // ignore
      }
      this.ctx = null;
    }
    this.masterGain = null;
  }
}
