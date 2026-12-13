"use strict";
/*
 * Emberfall Tactics — a tiny synthesized orchestra.
 *
 * Every sound is generated with WebAudio oscillators and filtered
 * noise; no audio files exist. The context is created lazily on the
 * first user gesture, as browsers require.
 */

const AudioKit = (() => {
  let actx = null;        // the AudioContext, once woken
  let bus = null;         // master gain node
  let silenced = false;   // mute flag (M key / speaker button)
  let ambientOn = false;  // background arpeggio started?

  // Wake (or resume) the context. Returns false where WebAudio is absent.
  function wake() {
    if (actx) {
      if (actx.state === "suspended") actx.resume();
      return true;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    actx = new Ctor();
    bus = actx.createGain();
    bus.gain.value = silenced ? 0 : 0.5;
    bus.connect(actx.destination);
    startAmbient();
    return true;
  }

  // One pitched blip: frequency, seconds, waveform, volume,
  // optional pitch slide target and start delay.
  function osc(freq, seconds, wave, volume, slideTo, delay) {
    if (!actx) return;
    const at = actx.currentTime + (delay || 0);
    const voice = actx.createOscillator();
    const env = actx.createGain();
    voice.type = wave || "sine";
    voice.frequency.setValueAtTime(freq, at);
    if (slideTo) {
      voice.frequency.exponentialRampToValueAtTime(
        Math.max(20, slideTo), at + seconds);
    }
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(volume || 0.2, at + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    voice.connect(env);
    env.connect(bus);
    voice.start(at);
    voice.stop(at + seconds + 0.05);
  }

  // One burst of filtered white noise (swords, footsteps, fire).
  function hiss(seconds, volume, centreHz, delay, filterKind) {
    if (!actx) return;
    const at = actx.currentTime + (delay || 0);
    const frames = Math.max(1, Math.floor(actx.sampleRate * seconds));
    const buffer = actx.createBuffer(1, frames, actx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }
    const source = actx.createBufferSource();
    source.buffer = buffer;
    const filter = actx.createBiquadFilter();
    filter.type = filterKind || "bandpass";
    filter.frequency.value = centreHz || 1200;
    filter.Q.value = 0.8;
    const env = actx.createGain();
    env.gain.value = volume || 0.2;
    source.connect(filter);
    filter.connect(env);
    env.connect(bus);
    source.start(at);
  }

  // A slow lute-like arpeggio drifting under the battle.
  function startAmbient() {
    if (ambientOn) return;
    ambientOn = true;
    const ladder = [220, 261.63, 329.63, 392, 440, 523.25];
    const pattern = [0, 2, 4, 3, 5, 4, 2, 1];
    let step = 0;
    const pluck = () => {
      if (actx && !silenced) {
        const note = ladder[pattern[step % pattern.length]];
        osc(note, 1.6, "triangle", 0.045);
        osc(note * 2, 0.9, "sine", 0.012);
      }
      step += 1;
      setTimeout(pluck, 1900 + (step % 3) * 350);
    };
    setTimeout(pluck, 600);
  }

  // The cue sheet. Each entry is a list of layers:
  //   ["tone", freq, seconds, wave, volume, slideTo, delay]
  //   ["noise", seconds, volume, centreHz, delay, filterKind]
  //   ["arp", [freq, ...], seconds, wave, volume, gap]
  const CUES = {
    select: [["tone", 660, 0.09, "triangle", 0.14],
             ["tone", 990, 0.12, "triangle", 0.10, null, 0.05]],
    cursor: [["tone", 520, 0.05, "sine", 0.05]],
    move: [["noise", 0.09, 0.10, 500],
           ["noise", 0.09, 0.08, 420, 0.11]],
    cancel: [["tone", 440, 0.10, "triangle", 0.10, 330]],
    error: [["tone", 180, 0.16, "square", 0.07, 140]],
    sword: [["noise", 0.16, 0.22, 2600, 0, "highpass"],
            ["tone", 1400, 0.14, "sawtooth", 0.05, 500]],
    bow: [["noise", 0.20, 0.16, 1800],
          ["tone", 900, 0.18, "sine", 0.06, 300]],
    magic: [["tone", 320, 0.35, "sawtooth", 0.08, 980],
            ["noise", 0.30, 0.12, 900]],
    nova: [["noise", 0.55, 0.30, 300, 0, "lowpass"],
           ["tone", 90, 0.5, "sine", 0.30, 40]],
    heal: [["arp", [523, 659, 784], 0.35, "sine", 0.10, 0.09]],
    hurt: [["tone", 220, 0.14, "square", 0.10, 150],
           ["noise", 0.10, 0.12, 700]],
    miss: [["noise", 0.14, 0.08, 3000, 0, "highpass"]],
    crit: [["tone", 1560, 0.22, "triangle", 0.16],
           ["noise", 0.25, 0.24, 2200, 0, "highpass"]],
    death: [["tone", 330, 0.5, "triangle", 0.14, 82],
            ["noise", 0.4, 0.10, 400, 0, "lowpass"]],
    levelup: [["arp", [392, 523, 659, 784], 0.30, "triangle", 0.12, 0.08]],
    horn: [["tone", 196, 0.45, "sawtooth", 0.10],
           ["tone", 294, 0.45, "sawtooth", 0.07, null, 0.02]],
    enemyHorn: [["tone", 147, 0.5, "sawtooth", 0.10, 139],
                ["tone", 220, 0.5, "sawtooth", 0.06, 208, 0.02]],
    victory: [["arp", [392, 523, 659, 784, 1046], 0.55, "triangle", 0.14, 0.13]],
    defeat: [["arp", [392, 370, 330, 262], 0.6, "triangle", 0.12, 0.18]],
    click: [["tone", 740, 0.06, "triangle", 0.10]],
  };

  function playLayer(layer) {
    const kind = layer[0];
    if (kind === "tone") {
      osc(layer[1], layer[2], layer[3], layer[4], layer[5], layer[6]);
    } else if (kind === "noise") {
      hiss(layer[1], layer[2], layer[3], layer[4], layer[5]);
    } else if (kind === "arp") {
      layer[1].forEach((freq, i) =>
        osc(freq, layer[2], layer[3], layer[4], null, i * layer[5]));
    }
  }

  return {
    wake,
    cue(name) {
      if (!wake()) return;
      const layers = CUES[name];
      if (layers) layers.forEach(playLayer);
    },
    flipMute() {
      silenced = !silenced;
      if (bus) bus.gain.value = silenced ? 0 : 0.5;
      return silenced;
    },
    get silenced() { return silenced; },
  };
})();
