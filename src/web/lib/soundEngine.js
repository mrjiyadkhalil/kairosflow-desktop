// --- KairosFlow Sound Engine ---
// High-fidelity procedural ambient audio, notification chimes,
// offline WAV export/download, and IndexedDB custom audio management.

const SOUND_PRESETS = [
  { id: 'rain', name: 'Gentle Rain', icon: '🌧️', description: 'Soothing rain with subtle droplets' },
  { id: 'ocean', name: 'Ocean Waves', icon: '🌊', description: 'Rhythmic rolling waves on the shore' },
  { id: 'forest', name: 'Deep Forest', icon: '🌲', description: 'Rustling leaves and distant birds' },
  { id: 'fireplace', name: 'Cozy Fireplace', icon: '☕', description: 'Warm hearth with crackling embers' },
  { id: 'brown_noise', name: 'Deep Brown Noise', icon: '🪐', description: 'Low-frequency focus resonance' },
  { id: 'singing_bowl', name: 'Tibetan Singing Bowl', icon: '🔔', description: 'Harmonic meditative resonance' }
];

const CHIME_PRESETS = [
  { id: 'bell', name: 'Uplifting Bell', icon: '🎐' },
  { id: 'gentle', name: 'Gentle Chime', icon: '🎵' },
  { id: 'bowl', name: 'Zen Singing Bowl', icon: '🔔' },
  { id: 'digital', name: 'Digital Alert', icon: '⏰' },
  { id: 'marimba', name: 'Forest Marimba', icon: '🌿' }
];

let audioCtx = null;
let activeNodes = null;
let currentSoundId = null;
let currentVolume = 0.5;
let isSoundActive = false;

// Custom audio HTMLAudioElement reference & playback health state
let customAudioEl = null;
let customAudioUserPaused = false;
let customAudioWatchdog = null;
let customAudioRecovering = false;
let customAudioLastTime = -1;
let customAudioStallTicks = 0;

function clearCustomAudioWatchdog() {
  if (customAudioWatchdog) {
    clearInterval(customAudioWatchdog);
    customAudioWatchdog = null;
  }
  customAudioLastTime = -1;
  customAudioStallTicks = 0;
}

function updateMediaSessionState(state, title = null) {
  try {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = state;
    if (title && typeof window !== 'undefined' && typeof window.MediaMetadata === 'function') {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title,
        artist: 'KairosFlow Focus Audio',
      });
    }
  } catch (e) {}
}

async function recoverStalledCustomAudio(audio) {
  if (!audio || customAudioEl !== audio || customAudioUserPaused || customAudioRecovering) return;
  if (audio.ended) return;

  customAudioRecovering = true;
  audio._isRecovering = true;

  try {
    const resumeTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const wasLooping = audio.loop;
    const vol = audio.volume;

    // If this track is still streaming from an IndexedDB disk-backed Blob,
    // materialize it into RAM once (for files up to 150 MB) to eliminate
    // Chromium/WebView2 disk-handle stalls mid-playback.
    if (
      !audio._isInMemory &&
      audio._sourceBlob &&
      typeof audio._sourceBlob.arrayBuffer === 'function' &&
      audio._sourceBlob.size <= 150 * 1024 * 1024
    ) {
      try {
        const buf = await audio._sourceBlob.arrayBuffer();
        if (customAudioEl !== audio || customAudioUserPaused) return;
        const memBlob = new Blob([buf], { type: audio._sourceBlob.type || 'audio/mpeg' });
        const nextUrl = URL.createObjectURL(memBlob);
        const oldUrl = audio._blobUrl;
        audio.pause();
        audio.src = nextUrl;
        audio._blobUrl = nextUrl;
        audio._isInMemory = true;
        audio.loop = wasLooping;
        audio.volume = vol;
        audio.load();
        if (oldUrl) {
          try { URL.revokeObjectURL(oldUrl); } catch (e) {}
        }
        await new Promise((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            audio.removeEventListener('loadedmetadata', finish);
            audio.removeEventListener('canplay', finish);
            resolve();
          };
          audio.addEventListener('loadedmetadata', finish, { once: true });
          audio.addEventListener('canplay', finish, { once: true });
          setTimeout(finish, 1200);
        });
        if (customAudioEl !== audio || customAudioUserPaused) return;
        if (resumeTime > 0 && (!Number.isFinite(audio.duration) || resumeTime < audio.duration - 0.25)) {
          try { audio.currentTime = resumeTime; } catch (e) {}
        }
        await audio.play().catch(() => {});
        customAudioLastTime = Number.isFinite(audio.currentTime) ? audio.currentTime : resumeTime;
        customAudioStallTicks = 0;
        return;
      } catch (e) {
        // Fall through to simple pause/seek/play recovery
      }
    }

    // Standard pipeline reset (equivalent to manual pause + play)
    audio.pause();
    if (resumeTime > 0 && (!Number.isFinite(audio.duration) || resumeTime < audio.duration - 0.25)) {
      try { audio.currentTime = resumeTime; } catch (e) {}
    }
    await audio.play().catch(() => {});
    customAudioLastTime = Number.isFinite(audio.currentTime) ? audio.currentTime : resumeTime;
    customAudioStallTicks = 0;
  } finally {
    audio._isRecovering = false;
    customAudioRecovering = false;
  }
}

function startCustomAudioWatchdog(audio) {
  clearCustomAudioWatchdog();
  if (!audio) return;
  customAudioLastTime = Number.isFinite(audio.currentTime) ? audio.currentTime : -1;
  customAudioStallTicks = 0;

  customAudioWatchdog = setInterval(() => {
    if (customAudioEl !== audio) {
      clearCustomAudioWatchdog();
      return;
    }
    if (customAudioUserPaused || customAudioRecovering || audio.paused || audio.ended) {
      customAudioStallTicks = 0;
      return;
    }
    const nowTime = Number.isFinite(audio.currentTime) ? audio.currentTime : -1;
    // If playback is supposedly running but currentTime hasn't moved across 2 ticks (~4s), recover
    if (nowTime >= 0 && Math.abs(nowTime - customAudioLastTime) < 0.05) {
      customAudioStallTicks += 1;
      if (customAudioStallTicks >= 2) {
        customAudioStallTicks = 0;
        recoverStalledCustomAudio(audio);
      }
    } else {
      customAudioStallTicks = 0;
      customAudioLastTime = nowTime;
    }
  }, 2000);
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch((e) => console.warn('Could not resume audio context:', e));
  }
  return audioCtx;
}

// --- Procedural Noise Buffers ---
function createWhiteNoiseBuffer(ctx, duration = 5) {
  const bufferSize = ctx.sampleRate * duration;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createPinkNoiseBuffer(ctx, duration = 5) {
  const bufferSize = ctx.sampleRate * duration;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  return buffer;
}

function createBrownNoiseBuffer(ctx, duration = 5) {
  const bufferSize = ctx.sampleRate * duration;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let lastOut = 0.0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    data[i] = (lastOut + 0.02 * white) / 1.02;
    lastOut = data[i];
    data[i] *= 3.5; // Gain compensation
  }
  return buffer;
}

// --- Synthesizers for Ambient Sounds ---
function buildSoundGraph(ctx, soundId, masterGain) {
  const nodes = [];

  if (soundId === 'rain') {
    // Pink noise through low-pass + randomized gentle droplets
    const noiseBuffer = createPinkNoiseBuffer(ctx, 4);
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, ctx.currentTime);

    const rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(0.8, ctx.currentTime);

    noiseSource.connect(filter);
    filter.connect(rainGain);
    rainGain.connect(masterGain);
    noiseSource.start();
    nodes.push(noiseSource, filter, rainGain);

    // Subtle droplet generator timer
    let dropletTimer = null;
    const triggerDroplet = () => {
      if (!isSoundActive) return;
      try {
        const osc = ctx.createOscillator();
        const dropGain = ctx.createGain();
        const freq = 1200 + Math.random() * 1800;
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.6, ctx.currentTime + 0.08);

        dropGain.gain.setValueAtTime(0.015, ctx.currentTime);
        dropGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.08);

        osc.connect(dropGain);
        dropGain.connect(masterGain);
        osc.start();
        osc.stop(ctx.currentTime + 0.09);
      } catch (e) {}
      dropletTimer = setTimeout(triggerDroplet, 120 + Math.random() * 250);
    };
    dropletTimer = setTimeout(triggerDroplet, 200);
    nodes.push({ stop: () => clearTimeout(dropletTimer) });

  } else if (soundId === 'ocean') {
    // Filtered pink noise modulated with an LFO for rolling wave swell
    const noiseBuffer = createPinkNoiseBuffer(ctx, 6);
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(450, ctx.currentTime);
    filter.Q.setValueAtTime(1.2, ctx.currentTime);

    // Modulate filter frequency rhythmically (12-second wave cadence)
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.12, ctx.currentTime); // ~8.3 sec per wave

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(320, ctx.currentTime);

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const waveGain = ctx.createGain();
    waveGain.gain.setValueAtTime(0.9, ctx.currentTime);

    noiseSource.connect(filter);
    filter.connect(waveGain);
    waveGain.connect(masterGain);

    noiseSource.start();
    lfo.start();
    nodes.push(noiseSource, filter, lfo, lfoGain, waveGain);

  } else if (soundId === 'forest') {
    // Warm gentle wind filter + occasional tranquil bird calls
    const noiseBuffer = createPinkNoiseBuffer(ctx, 5);
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, ctx.currentTime);

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.35, ctx.currentTime);

    noiseSource.connect(filter);
    filter.connect(windGain);
    windGain.connect(masterGain);
    noiseSource.start();
    nodes.push(noiseSource, filter, windGain);

    let birdTimer = null;
    const triggerBird = () => {
      if (!isSoundActive) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const bGain = ctx.createGain();
        osc.type = 'sine';
        const baseFreq = 2400 + Math.random() * 800;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.linearRampToValueAtTime(baseFreq + 400, now + 0.08);
        osc.frequency.linearRampToValueAtTime(baseFreq, now + 0.16);

        bGain.gain.setValueAtTime(0, now);
        bGain.gain.linearRampToValueAtTime(0.04, now + 0.04);
        bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

        osc.connect(bGain);
        bGain.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.26);
      } catch (e) {}
      birdTimer = setTimeout(triggerBird, 2000 + Math.random() * 3500);
    };
    birdTimer = setTimeout(triggerBird, 1500);
    nodes.push({ stop: () => clearTimeout(birdTimer) });

  } else if (soundId === 'fireplace') {
    // Low rumble + randomized crackle pulses
    const brownBuffer = createBrownNoiseBuffer(ctx, 4);
    const brownSource = ctx.createBufferSource();
    brownSource.buffer = brownBuffer;
    brownSource.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(250, ctx.currentTime);

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.5, ctx.currentTime);

    brownSource.connect(filter);
    filter.connect(rumbleGain);
    rumbleGain.connect(masterGain);
    brownSource.start();
    nodes.push(brownSource, filter, rumbleGain);

    let crackleTimer = null;
    const triggerCrackle = () => {
      if (!isSoundActive) return;
      try {
        const osc = ctx.createOscillator();
        const cGain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(600 + Math.random() * 2000, ctx.currentTime);

        cGain.gain.setValueAtTime(0.03 + Math.random() * 0.04, ctx.currentTime);
        cGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.02 + Math.random() * 0.03);

        osc.connect(cGain);
        cGain.connect(masterGain);
        osc.start();
        osc.stop(ctx.currentTime + 0.06);
      } catch (e) {}
      crackleTimer = setTimeout(triggerCrackle, 50 + Math.random() * 180);
    };
    crackleTimer = setTimeout(triggerCrackle, 100);
    nodes.push({ stop: () => clearTimeout(crackleTimer) });

  } else if (soundId === 'brown_noise') {
    // Pure brown noise low-pass filtered
    const brownBuffer = createBrownNoiseBuffer(ctx, 6);
    const brownSource = ctx.createBufferSource();
    brownSource.buffer = brownBuffer;
    brownSource.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, ctx.currentTime);

    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.7, ctx.currentTime);

    brownSource.connect(filter);
    filter.connect(bGain);
    bGain.connect(masterGain);
    brownSource.start();
    nodes.push(brownSource, filter, bGain);

  } else if (soundId === 'singing_bowl') {
    // Meditative Tibetan singing bowl harmonic drone (fundamental + overtone + binaural beat)
    const freqs = [216, 432, 648, 864];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq + (idx === 0 ? 0.3 : 0), ctx.currentTime);

      const amp = 0.25 / (idx + 1);
      gain.gain.setValueAtTime(amp, ctx.currentTime);

      // Tremolo LFO
      const tremolo = ctx.createOscillator();
      tremolo.frequency.setValueAtTime(0.2 + idx * 0.05, ctx.currentTime);
      const tremGain = ctx.createGain();
      tremGain.gain.setValueAtTime(amp * 0.3, ctx.currentTime);
      tremolo.connect(tremGain);
      tremGain.connect(gain.gain);
      tremolo.start();

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start();
      nodes.push(osc, gain, tremolo, tremGain);
    });

  } else if (soundId === 'exam_study') {
    // Binaural Alpha Beat (216Hz & 226Hz for 10Hz cognitive focus)
    // + Soft warm electric piano chord arpeggios + subtle vinyl warmth
    const carrierL = ctx.createOscillator();
    const carrierR = ctx.createOscillator();
    const gainL = ctx.createGain();
    const gainR = ctx.createGain();

    carrierL.type = 'sine';
    carrierL.frequency.setValueAtTime(216, ctx.currentTime);
    carrierR.type = 'sine';
    carrierR.frequency.setValueAtTime(226, ctx.currentTime);

    gainL.gain.setValueAtTime(0.12, ctx.currentTime);
    gainR.gain.setValueAtTime(0.12, ctx.currentTime);

    carrierL.connect(gainL);
    carrierR.connect(gainR);
    gainL.connect(masterGain);
    gainR.connect(masterGain);
    carrierL.start();
    carrierR.start();
    nodes.push(carrierL, carrierR, gainL, gainR);

    // Warm Lo-Fi tape hum
    const pinkBuffer = createPinkNoiseBuffer(ctx, 5);
    const pinkSource = ctx.createBufferSource();
    pinkSource.buffer = pinkBuffer;
    pinkSource.loop = true;
    const lofiFilter = ctx.createBiquadFilter();
    lofiFilter.type = 'lowpass';
    lofiFilter.frequency.setValueAtTime(380, ctx.currentTime);
    const lofiGain = ctx.createGain();
    lofiGain.gain.setValueAtTime(0.04, ctx.currentTime);
    pinkSource.connect(lofiFilter);
    lofiFilter.connect(lofiGain);
    lofiGain.connect(masterGain);
    pinkSource.start();
    nodes.push(pinkSource, lofiFilter, lofiGain);

    // Cyclic study chord sequence (Fmaj7, G6, Em7, Am7)
    const chordSequences = [
      [174.61, 220.00, 261.63, 329.63], // Fmaj7
      [196.00, 246.94, 293.66, 329.63], // G6
      [164.81, 196.00, 246.94, 293.66], // Em7
      [220.00, 261.63, 329.63, 392.00]  // Am7
    ];
    let chordIdx = 0;
    let chordTimer = null;
    const triggerChord = () => {
      if (!isSoundActive) return;
      try {
        const chord = chordSequences[chordIdx % chordSequences.length];
        chordIdx++;
        const now = ctx.currentTime;
        chord.forEach((freq, noteIdx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const filt = ctx.createBiquadFilter();

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + noteIdx * 0.04);

          filt.type = 'lowpass';
          filt.frequency.setValueAtTime(650, now);

          gain.gain.setValueAtTime(0, now + noteIdx * 0.04);
          gain.gain.linearRampToValueAtTime(0.06, now + noteIdx * 0.04 + 0.15);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

          osc.connect(filt);
          filt.connect(gain);
          gain.connect(masterGain);

          osc.start(now + noteIdx * 0.04);
          osc.stop(now + 3.5);
        });
      } catch (e) {}
      chordTimer = setTimeout(triggerChord, 3500);
    };
    chordTimer = setTimeout(triggerChord, 400);
    nodes.push({ stop: () => clearTimeout(chordTimer) });

  } else if (soundId === 'deep_meditation') {
    // Theta wave carrier (108Hz / 216Hz / 432Hz) with 5.5Hz binaural beat
    // + celestial resonant sweeping harmonic pads
    const freqs = [108, 162, 216, 324, 432];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq + (idx === 0 ? 0.2 : 0), ctx.currentTime);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq * 1.5, ctx.currentTime);
      filter.Q.setValueAtTime(2.0, ctx.currentTime);

      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(0.08 + idx * 0.02, ctx.currentTime);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0.05 / (idx + 1), ctx.currentTime);

      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      lfo.start();

      const baseAmp = 0.18 / (idx + 1);
      gain.gain.setValueAtTime(baseAmp, ctx.currentTime);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      osc.start();
      nodes.push(osc, gain, filter, lfo, lfoGain);
    });

    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(54, ctx.currentTime);
    subGain.gain.setValueAtTime(0.25, ctx.currentTime);
    subOsc.connect(subGain);
    subGain.connect(masterGain);
    subOsc.start();
    nodes.push(subOsc, subGain);
  }

  return nodes;
}

// --- Sound Playback API ---
export function playAmbientSound(soundId, volume = 50) {
  stopCustomAudio();
  stopAmbientSound();

  const ctx = getAudioContext();
  if (!ctx) return false;

  const masterGain = ctx.createGain();
  const normalizedVol = Math.max(0, Math.min(100, volume)) / 100;
  masterGain.gain.setValueAtTime(normalizedVol, ctx.currentTime);
  masterGain.connect(ctx.destination);

  isSoundActive = true;
  currentSoundId = soundId;
  currentVolume = normalizedVol;

  const nodes = buildSoundGraph(ctx, soundId, masterGain);
  activeNodes = { masterGain, nodes };

  return true;
}

export function stopAmbientSound() {
  isSoundActive = false;
  if (activeNodes) {
    try {
      if (activeNodes.nodes) {
        activeNodes.nodes.forEach((node) => {
          if (node && typeof node.stop === 'function') {
            try {
              node.stop();
            } catch (e) {}
          }
          if (node && typeof node.disconnect === 'function') {
            try {
              node.disconnect();
            } catch (e) {}
          }
        });
      }
      if (activeNodes.masterGain) {
        activeNodes.masterGain.disconnect();
      }
    } catch (e) {}
    activeNodes = null;
  }
  currentSoundId = null;
}

export function setAmbientVolume(volume) {
  const normalizedVol = Math.max(0, Math.min(100, volume)) / 100;
  currentVolume = normalizedVol;
  if (activeNodes && activeNodes.masterGain && audioCtx) {
    try {
      activeNodes.masterGain.gain.setValueAtTime(normalizedVol, audioCtx.currentTime);
    } catch (e) {}
  }
  if (customAudioEl) {
    customAudioEl.volume = normalizedVol;
  }
}

export function getActiveSoundId() {
  return currentSoundId;
}

export function isAmbientPlaying() {
  return isSoundActive || (customAudioEl && !customAudioEl.paused);
}

// --- Notification Chimes ---
export function playNotificationChime(chimeType = 'bell', enableSound = true) {
  if (!enableSound) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  try {
    if (chimeType === 'bell') {
      // Ascending C5, E5, G5, C6 uplifting chime
      const notes = [523.25, 659.25, 783.99, 1046.50];
      notes.forEach((freq, index) => {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + index * 0.12);

        gainNode.gain.setValueAtTime(0, now + index * 0.12);
        gainNode.gain.linearRampToValueAtTime(0.25, now + index * 0.12 + 0.03);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + index * 0.12 + 0.85);

        osc.start(now + index * 0.12);
        osc.stop(now + index * 0.12 + 0.9);
      });
    } else if (chimeType === 'gentle') {
      // Ding-dong G5, E5 gentle chime
      const notes = [783.99, 659.25];
      notes.forEach((freq, index) => {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + index * 0.25);

        gainNode.gain.setValueAtTime(0, now + index * 0.25);
        gainNode.gain.linearRampToValueAtTime(0.3, now + index * 0.25 + 0.04);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + index * 0.25 + 0.9);

        osc.start(now + index * 0.25);
        osc.stop(now + index * 0.25 + 0.95);
      });
    } else if (chimeType === 'bowl') {
      // Deep resonant Tibetan bowl strike
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(216, now);

      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(648, now);

      osc.connect(gain);
      overtone.connect(gain);
      gain.connect(ctx.destination);

      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.4, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);

      osc.start(now);
      overtone.start(now);
      osc.stop(now + 2.6);
      overtone.stop(now + 2.6);
    } else if (chimeType === 'digital') {
      // Crisp digital alert beep
      [0, 0.14].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1200, now + offset);

        gain.gain.setValueAtTime(0.12, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.1);
      });
    } else if (chimeType === 'marimba') {
      // Wooden marimba chord: A4, C#5, E5, A5
      const notes = [440.0, 554.37, 659.25, 880.0];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);

        gain.gain.setValueAtTime(0, now + idx * 0.08);
        gain.gain.linearRampToValueAtTime(0.22, now + idx * 0.08 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.6);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.65);
      });
    }
  } catch (e) {
    console.error('Failed to play chime:', e);
  }
}

// --- WAV Exporter: Render Sound to Downloadable File ---
function audioBufferToWav(buffer) {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;

  const length = buffer.length * numChannels * bytesPerSample;
  const arrayBuffer = new ArrayBuffer(44 + length);
  const view = new DataView(arrayBuffer);

  function writeString(offset, string) {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  }

  // RIFF identifier
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  writeString(8, 'WAVE');
  // format chunk identifier
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  // data chunk identifier
  writeString(36, 'data');
  view.setUint32(40, length, true);

  // Write audio samples
  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let channel = 0; channel < numChannels; channel++) {
      let sample = buffer.getChannelData(channel)[i];
      sample = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function exportSoundToWavBlob(soundId, duration = 15) {
  if (typeof window === 'undefined') return null;
  const OfflineCtxClass = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtxClass) throw new Error('OfflineAudioContext not supported.');

  const sampleRate = 44100;
  const offlineCtx = new OfflineCtxClass(2, sampleRate * duration, sampleRate);
  const masterGain = offlineCtx.createGain();
  masterGain.gain.setValueAtTime(0.8, 0);
  masterGain.connect(offlineCtx.destination);

  // Build the sound graph in offline context
  buildOfflineSoundGraph(offlineCtx, soundId, masterGain, duration);

  const renderedBuffer = await offlineCtx.startRendering();
  return audioBufferToWav(renderedBuffer);
}

function buildOfflineSoundGraph(ctx, soundId, masterGain, duration) {
  if (soundId === 'rain') {
    const noiseBuffer = createPinkNoiseBuffer(ctx, duration);
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, 0);
    noise.connect(filter);
    filter.connect(masterGain);
    noise.start(0);

    // Seed droplets throughout duration
    for (let t = 0.2; t < duration - 0.2; t += 0.25 + Math.random() * 0.4) {
      const osc = ctx.createOscillator();
      const dropGain = ctx.createGain();
      const freq = 1200 + Math.random() * 1800;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t + 0.08);

      dropGain.gain.setValueAtTime(0.015, t);
      dropGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);

      osc.connect(dropGain);
      dropGain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    }
  } else if (soundId === 'ocean') {
    const noiseBuffer = createPinkNoiseBuffer(ctx, duration);
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(450, 0);
    filter.Q.setValueAtTime(1.2, 0);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.12, 0);

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(320, 0);

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    noise.connect(filter);
    filter.connect(masterGain);
    noise.start(0);
    lfo.start(0);
  } else if (soundId === 'fireplace') {
    const brownBuffer = createBrownNoiseBuffer(ctx, duration);
    const noise = ctx.createBufferSource();
    noise.buffer = brownBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(250, 0);

    noise.connect(filter);
    filter.connect(masterGain);
    noise.start(0);

    // Crackles
    for (let t = 0.1; t < duration - 0.1; t += 0.06 + Math.random() * 0.18) {
      const osc = ctx.createOscillator();
      const cGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(600 + Math.random() * 2000, t);
      cGain.gain.setValueAtTime(0.03 + Math.random() * 0.04, t);
      cGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      osc.connect(cGain);
      cGain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.05);
    }
  } else if (soundId === 'forest') {
    const noiseBuffer = createPinkNoiseBuffer(ctx, duration);
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, 0);

    noise.connect(filter);
    filter.connect(masterGain);
    noise.start(0);

    // Birds
    for (let t = 1.0; t < duration - 1.0; t += 2.0 + Math.random() * 2.5) {
      const osc = ctx.createOscillator();
      const bGain = ctx.createGain();
      osc.type = 'sine';
      const baseFreq = 2400 + Math.random() * 800;
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.linearRampToValueAtTime(baseFreq + 400, t + 0.08);
      osc.frequency.linearRampToValueAtTime(baseFreq, t + 0.16);

      bGain.gain.setValueAtTime(0, t);
      bGain.gain.linearRampToValueAtTime(0.04, t + 0.04);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);

      osc.connect(bGain);
      bGain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.26);
    }
  } else if (soundId === 'singing_bowl') {
    const freqs = [216, 432, 648, 864];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, 0);
      const amp = 0.25 / (idx + 1);
      gain.gain.setValueAtTime(amp, 0);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(0);
    });
  } else if (soundId === 'exam_study') {
    // Binaural Alpha Beat (216Hz left, 226Hz right)
    const carrierL = ctx.createOscillator();
    const carrierR = ctx.createOscillator();
    const gainL = ctx.createGain();
    const gainR = ctx.createGain();

    carrierL.type = 'sine';
    carrierL.frequency.setValueAtTime(216, 0);
    carrierR.type = 'sine';
    carrierR.frequency.setValueAtTime(226, 0);

    gainL.gain.setValueAtTime(0.12, 0);
    gainR.gain.setValueAtTime(0.12, 0);

    carrierL.connect(gainL);
    carrierR.connect(gainR);
    gainL.connect(masterGain);
    gainR.connect(masterGain);
    carrierL.start(0);
    carrierR.start(0);

    // Warm Lo-Fi tape hum
    const pinkBuffer = createPinkNoiseBuffer(ctx, duration);
    const pink = ctx.createBufferSource();
    pink.buffer = pinkBuffer;
    pink.loop = true;
    const lofiFilter = ctx.createBiquadFilter();
    lofiFilter.type = 'lowpass';
    lofiFilter.frequency.setValueAtTime(380, 0);
    const lofiGain = ctx.createGain();
    lofiGain.gain.setValueAtTime(0.04, 0);
    pink.connect(lofiFilter);
    lofiFilter.connect(lofiGain);
    lofiGain.connect(masterGain);
    pink.start(0);

    // Cyclic study chord sequence
    const chordSequences = [
      [174.61, 220.00, 261.63, 329.63],
      [196.00, 246.94, 293.66, 329.63],
      [164.81, 196.00, 246.94, 293.66],
      [220.00, 261.63, 329.63, 392.00]
    ];
    let chordIdx = 0;
    for (let t = 0.3; t < duration - 1.0; t += 3.5) {
      const chord = chordSequences[chordIdx % chordSequences.length];
      chordIdx++;
      chord.forEach((freq, noteIdx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filt = ctx.createBiquadFilter();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t + noteIdx * 0.04);

        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(650, t);

        gain.gain.setValueAtTime(0, t + noteIdx * 0.04);
        gain.gain.linearRampToValueAtTime(0.06, t + noteIdx * 0.04 + 0.15);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);

        osc.connect(filt);
        filt.connect(gain);
        gain.connect(masterGain);

        osc.start(t + noteIdx * 0.04);
        osc.stop(t + 3.45);
      });
    }

  } else if (soundId === 'deep_meditation') {
    const freqs = [108, 162, 216, 324, 432];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq + (idx === 0 ? 0.2 : 0), 0);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq * 1.5, 0);
      filter.Q.setValueAtTime(2.0, 0);

      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(0.08 + idx * 0.02, 0);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0.05 / (idx + 1), 0);

      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      lfo.start(0);

      const baseAmp = 0.18 / (idx + 1);
      gain.gain.setValueAtTime(baseAmp, 0);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      osc.start(0);
    });

    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(54, 0);
    subGain.gain.setValueAtTime(0.25, 0);
    subOsc.connect(subGain);
    subGain.connect(masterGain);
    subOsc.start(0);
  } else {
    // brown_noise default
    const brownBuffer = createBrownNoiseBuffer(ctx, duration);
    const noise = ctx.createBufferSource();
    noise.buffer = brownBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, 0);

    noise.connect(filter);
    filter.connect(masterGain);
    noise.start(0);
  }
}

// Download action for browser
export async function downloadSoundFile(soundId) {
  try {
    const blob = await exportSoundToWavBlob(soundId, 15);
    if (!blob) return false;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = "kairosflow-" + soundId + ".wav";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return true;
  } catch (err) {
    console.error('Failed to download sound file:', err);
    return false;
  }
}

export async function downloadChimeFile(chimeType) {
  try {
    const OfflineCtxClass = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OfflineCtxClass) return false;

    const sampleRate = 44100;
    const duration = chimeType === 'bowl' ? 3.0 : 1.5;
    const offlineCtx = new OfflineCtxClass(2, sampleRate * duration, sampleRate);

    // Synthesize the chime
    const now = 0;
    if (chimeType === 'bell') {
      const notes = [523.25, 659.25, 783.99, 1046.50];
      notes.forEach((freq, index) => {
        const osc = offlineCtx.createOscillator();
        const gain = offlineCtx.createGain();
        osc.connect(gain);
        gain.connect(offlineCtx.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + index * 0.12);
        gain.gain.setValueAtTime(0, now + index * 0.12);
        gain.gain.linearRampToValueAtTime(0.3, now + index * 0.12 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.12 + 0.85);
        osc.start(now + index * 0.12);
        osc.stop(now + index * 0.12 + 0.9);
      });
    } else if (chimeType === 'gentle') {
      const notes = [783.99, 659.25];
      notes.forEach((freq, index) => {
        const osc = offlineCtx.createOscillator();
        const gain = offlineCtx.createGain();
        osc.connect(gain);
        gain.connect(offlineCtx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + index * 0.25);
        gain.gain.setValueAtTime(0, now + index * 0.25);
        gain.gain.linearRampToValueAtTime(0.35, now + index * 0.25 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.25 + 0.9);
        osc.start(now + index * 0.25);
        osc.stop(now + index * 0.25 + 0.95);
      });
    } else if (chimeType === 'bowl') {
      const osc = offlineCtx.createOscillator();
      const overtone = offlineCtx.createOscillator();
      const gain = offlineCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(216, now);
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(648, now);
      osc.connect(gain);
      overtone.connect(gain);
      gain.connect(offlineCtx.destination);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.5, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);
      osc.start(now);
      overtone.start(now);
      osc.stop(now + 2.6);
      overtone.stop(now + 2.6);
    } else {
      // digital alert
      [0, 0.14].forEach((offset) => {
        const osc = offlineCtx.createOscillator();
        const gain = offlineCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1200, now + offset);
        gain.gain.setValueAtTime(0.18, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
        osc.connect(gain);
        gain.connect(offlineCtx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.1);
      });
    }

    const rendered = await offlineCtx.startRendering();
    const blob = audioBufferToWav(rendered);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = "kairosflow-chime-" + chimeType + ".wav";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return true;
  } catch (err) {
    console.error('Failed to download chime file:', err);
    return false;
  }
}

// --- IndexedDB Custom Audio File Storage (Upload & Offline Storage) ---
const DB_NAME = 'KairosFlowSoundsDB';
const STORE_NAME = 'custom_audio_files';

// Ask the browser to keep our storage (IndexedDB audio blobs) across
// sessions. Without this the browser runs in "best effort" mode and may
// evict the uploaded tracks under storage pressure.
export async function ensurePersistentStorage() {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage) return false;
    if (typeof navigator.storage.persisted === 'function') {
      if (await navigator.storage.persisted()) return true;
    }
    if (typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch (e) {
    console.warn('Could not request persistent storage:', e);
  }
  return false;
}

function openSoundsDB() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB not supported'));
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveCustomAudioFile(file) {
  await ensurePersistentStorage();
  const db = await openSoundsDB();
  const id = 'audio_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const audioData = {
    id,
    name: file.name,
    size: file.size,
    type: file.type,
    blob: file,
    createdAt: new Date().toISOString()
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.put(audioData);
    request.onsuccess = () => resolve(audioData);
    request.onerror = () => reject(request.error);
  });
}

export async function getAllCustomAudioFiles() {
  try {
    const db = await openSoundsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.warn('Could not read custom audio files from IndexedDB:', err);
    return [];
  }
}

export async function deleteCustomAudioFile(id) {
  const db = await openSoundsDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.delete(id);
    request.onsuccess = () => resolve(true);
    request.onerror = () => reject(request.error);
  });
}

// Custom Audio File Playback
export function playCustomAudio(blob, volume = 50, onTimeUpdate = null, onEnded = null, loop = true, sourceId = null, trackTitle = null) {
  if (!blob) return null;

  stopAmbientSound();

  try {
    // A paused track keeps its element, object URL, and playback position.
    // Only selecting a different file should replace the player. Prefer the
    // stable sourceId (track id) when given — re-reading the same file from
    // IndexedDB yields a new Blob object, and comparing by blob identity alone
    // would wrongly restart the track from 0:00.
    const sameTrack = customAudioEl && (
      sourceId != null
        ? customAudioEl._sourceId === sourceId
        : customAudioEl._sourceBlob === blob
    );
    if (!sameTrack) {
      stopCustomAudio();
      const url = URL.createObjectURL(blob);
      const el = typeof document !== 'undefined' ? document.createElement('audio') : new Audio();
      el.src = url;
      el.preload = 'auto';
      el.playsInline = true;
      el.style.display = 'none';
      if (typeof document !== 'undefined' && document.body) {
        document.body.appendChild(el);
      }
      el._blobUrl = url;
      el._sourceBlob = blob;
      el._sourceId = sourceId != null ? sourceId : null;
      el._trackTitle = trackTitle || null;
      el._isInMemory = false;
      el._isRecovering = false;
      customAudioEl = el;
    }

    const audio = customAudioEl;
    audio.loop = loop;
    audio.volume = Math.max(0, Math.min(100, volume)) / 100;
    if (trackTitle) audio._trackTitle = trackTitle;

    if (onTimeUpdate) {
      let lastEmittedSec = -1;
      let lastEmittedDur = -1;
      const emitProgress = (force = false) => {
        if (customAudioEl !== audio) return;
        const ct = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
        const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
        const roundedSec = Math.floor(ct);
        // Throttle timeupdate callbacks to once per displayed second so we don't
        // re-render the entire app 4-15 times/sec and starve the audio pipeline.
        if (!force && roundedSec === lastEmittedSec && Math.abs(dur - lastEmittedDur) < 0.5) {
          return;
        }
        lastEmittedSec = roundedSec;
        lastEmittedDur = dur;
        onTimeUpdate({ currentTime: ct, duration: dur });
      };
      audio.ontimeupdate = () => emitProgress(false);
      audio.onloadedmetadata = () => emitProgress(true);
      audio.ondurationchange = () => emitProgress(true);
      audio.onseeked = () => emitProgress(true);
      audio._forceProgressUpdate = () => emitProgress(true);
      emitProgress(true);
    }

    if (onEnded) {
      audio.onended = () => {
        if (customAudioEl === audio) {
          clearCustomAudioWatchdog();
          updateMediaSessionState('paused');
          onEnded();
        }
      };
    }

    // Automatic stall/buffering recovery for Chromium & WebView2
    let stallTimer = null;
    const scheduleStallRecovery = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        stallTimer = null;
        if (customAudioEl === audio && !customAudioUserPaused && !audio.paused && !audio.ended) {
          recoverStalledCustomAudio(audio);
        }
      }, 1500);
    };
    const clearStallTimer = () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    };
    audio.onstalled = scheduleStallRecovery;
    audio.onwaiting = scheduleStallRecovery;
    audio.onplaying = clearStallTimer;
    audio._clearStallTimer = clearStallTimer;

    return resumeCustomAudio();
  } catch (e) {
    console.error('Failed to initialize custom audio playback:', e);
    return null;
  }
}

export function pauseCustomAudio() {
  customAudioUserPaused = true;
  clearCustomAudioWatchdog();
  if (customAudioEl) {
    try {
      customAudioEl._clearStallTimer?.();
      customAudioEl.pause();
      customAudioEl._forceProgressUpdate?.();
      updateMediaSessionState('paused');
    } catch (e) {}
  }
}

export function resumeCustomAudio() {
  customAudioUserPaused = false;
  if (customAudioEl) {
    try {
      const audio = customAudioEl;
      audio.play()
        .then(() => {
          if (customAudioEl === audio && !customAudioUserPaused) {
            updateMediaSessionState('playing', audio._trackTitle || 'Custom Focus Audio');
            startCustomAudioWatchdog(audio);
          }
        })
        .catch((err) => console.warn('Audio resume error:', err));
      return audio;
    } catch (e) {}
  }
  return null;
}

export function seekCustomAudio(timeInSeconds) {
  if (customAudioEl && !isNaN(timeInSeconds) && isFinite(timeInSeconds)) {
    try {
      customAudioEl.currentTime = timeInSeconds;
      customAudioLastTime = timeInSeconds;
      customAudioStallTicks = 0;
    } catch (e) {}
  }
}

export function setCustomAudioLoop(isLoop) {
  if (customAudioEl) {
    customAudioEl.loop = !!isLoop;
  }
}

export function stopCustomAudio() {
  customAudioUserPaused = true;
  clearCustomAudioWatchdog();
  updateMediaSessionState('none');
  if (customAudioEl) {
    const audio = customAudioEl;
    customAudioEl = null;
    try {
      audio._clearStallTimer?.();
      audio.ontimeupdate = null;
      audio.onloadedmetadata = null;
      audio.ondurationchange = null;
      audio.onseeked = null;
      audio.onended = null;
      audio.onplay = null;
      audio.onpause = null;
      audio.onerror = null;
      audio.onstalled = null;
      audio.onwaiting = null;
      audio.onplaying = null;
      audio.pause();
      if (audio._blobUrl) {
        URL.revokeObjectURL(audio._blobUrl);
      }
      audio.src = '';
      if (audio.parentNode) {
        audio.parentNode.removeChild(audio);
      }
    } catch (e) {}
  }
}

export { SOUND_PRESETS, CHIME_PRESETS };
