// ===== Global Audio Objects =====
let AudioContextClass = window.AudioContext || window.webkitAudioContext;
let ctx = null;

let masterVolume = null;
let filterNode = null;
let droneOsc = null;
let isDronePlaying = false;

let lfoOsc = null;
let lfoGain = null;

// Sequencer
let seqIsPlaying = false;
let seqCurrentStep = 0;
let seqTimerId = null;
const SEQ_PATTERN = [0, 2, 4, 5, 7, 9, 11, 12]; // C major

// Base pitch (C4)
const BASE_FREQ = 261.63;

// Performance recording
let isRecordingPerformance = false;
let recordStartTime = 0;
let recordedEvents = []; // { timeOffset, semitone }

// Keyboard mapping (Z–M, A–L, Q–P)
const KEY_TO_SEMITONE = {
  z: 0,
  x: 1,
  c: 2,
  v: 3,
  b: 4,
  n: 5,
  m: 6,
  a: 7,
  s: 8,
  d: 9,
  f: 10,
  g: 11,
  h: 12,
  j: 13,
  k: 14,
  l: 15,
  q: 16,
  w: 17,
  e: 18,
  r: 19,
  t: 20,
  y: 21,
  u: 22,
  i: 23,
  o: 24,
  p: 25,
};

// ===== DOM Elements =====
const startBtn = document.getElementById("start-audio");
const masterSlider = document.getElementById("master-volume");
const masterVolLabel = document.getElementById("master-volume-label");

const waveButtons = document.querySelectorAll(".wave-btn");
const freqSlider = document.getElementById("frequency");
const freqLabel = document.getElementById("freq-label");
const playBtn = document.getElementById("play-osc");
const stopBtn = document.getElementById("stop-osc");

const attackSlider = document.getElementById("attack");
const attackLabel = document.getElementById("attack-label");
const releaseSlider = document.getElementById("release");
const releaseLabel = document.getElementById("release-label");

const lfoRateSlider = document.getElementById("lfo-rate");
const lfoRateLabel = document.getElementById("lfo-rate-label");
const lfoDepthSlider = document.getElementById("lfo-depth");
const lfoDepthLabel = document.getElementById("lfo-depth-label");

const filterCutoffSlider = document.getElementById("filter-cutoff");
const filterCutoffLabel = document.getElementById("filter-cutoff-label");
const filterQSlider = document.getElementById("filter-q");
const filterQLabel = document.getElementById("filter-q-label");

const seqTempoSlider = document.getElementById("seq-tempo");
const seqTempoLabel = document.getElementById("seq-tempo-label");
const seqStartBtn = document.getElementById("seq-start");
const seqStopBtn = document.getElementById("seq-stop");
const seqStepButtons = document.querySelectorAll(".seq-step");

// UI piano keys
const uiKeys = document.querySelectorAll(".ui-key");

// Recording & random patch buttons
const recStartBtn = document.getElementById("rec-start");
const recStopBtn = document.getElementById("rec-stop");
const recPlayBtn = document.getElementById("rec-play");
const randomPatchBtn = document.getElementById("random-patch");

// ===== Knob Visual Update =====
function updateKnobVisual(rangeEl) {
  if (!rangeEl) return;
  const knob = rangeEl.closest(".knob");
  if (!knob) return;

  const min = parseFloat(rangeEl.min) || 0;
  const max = parseFloat(rangeEl.max) || 1;
  const val = parseFloat(rangeEl.value) || 0;
  const ratio = (val - min) / (max - min);
  const angle = -135 + ratio * 270; // -135deg ~ 135deg

  knob.style.setProperty("--knob-angle", angle + "deg");
}

// ===== Initialization =====
startBtn.addEventListener("click", async () => {
  if (!ctx) initAudio();
  await ctx.resume();
  console.log("AudioContext:", ctx.state);
});

function initAudio() {
  ctx = new AudioContextClass();

  // Master gain
  masterVolume = ctx.createGain();
  masterVolume.gain.value = parseFloat(masterSlider.value);

  // Filter
  filterNode = ctx.createBiquadFilter();
  filterNode.type = "lowpass";

  const cutoffInit = parseFloat(filterCutoffSlider.value) || 2000;
  const qInit = parseFloat(filterQSlider.value) || 1.0;
  filterNode.frequency.value = cutoffInit;
  filterNode.Q.value = qInit;

  filterNode.connect(masterVolume);
  masterVolume.connect(ctx.destination);

  setupUI();
  setupLFO();

  // Keyboard events
  window.addEventListener("keydown", handleKeyDown);

  console.log("Audio initialized");
}

function setupUI() {
  // Master volume
  masterSlider.addEventListener("input", () => {
    const v = parseFloat(masterSlider.value);
    masterVolume.gain.setValueAtTime(v, ctx.currentTime);
    if (masterVolLabel) masterVolLabel.textContent = `${Math.round(v * 100)}%`;
    updateKnobVisual(masterSlider);
  });

  // Frequency
  freqSlider.addEventListener("input", () => {
    const v = parseFloat(freqSlider.value);
    freqLabel.textContent = `${v} Hz`;
    if (droneOsc) {
      droneOsc.frequency.setValueAtTime(v, ctx.currentTime);
    }
    updateKnobVisual(freqSlider);
  });

  // Waveform buttons
  waveButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      waveButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      if (droneOsc) {
        droneOsc.type = btn.dataset.wave;
      }
    });
  });

  // Drone
  playBtn.addEventListener("click", startDrone);
  stopBtn.addEventListener("click", stopDrone);

  // Envelope labels
  attackLabel.textContent = `${attackSlider.value}s`;
  releaseLabel.textContent = `${releaseSlider.value}s`;

  attackSlider.addEventListener("input", () => {
    attackLabel.textContent = `${attackSlider.value}s`;
    updateKnobVisual(attackSlider);
  });

  releaseSlider.addEventListener("input", () => {
    releaseLabel.textContent = `${releaseSlider.value}s`;
    updateKnobVisual(releaseSlider);
  });

  // Filter labels
  filterCutoffLabel.textContent = `${filterCutoffSlider.value} Hz`;
  filterQLabel.textContent = `Q = ${parseFloat(filterQSlider.value).toFixed(1)}`;

  filterCutoffSlider.addEventListener("input", () => {
    const v = parseFloat(filterCutoffSlider.value) || 2000;
    filterCutoffLabel.textContent = `${v} Hz`;
    if (filterNode) filterNode.frequency.setValueAtTime(v, ctx.currentTime);
    updateKnobVisual(filterCutoffSlider);
  });

  filterQSlider.addEventListener("input", () => {
    const v = parseFloat(filterQSlider.value) || 1.0;
    filterQLabel.textContent = `Q = ${v.toFixed(1)}`;
    if (filterNode) filterNode.Q.setValueAtTime(v, ctx.currentTime);
    updateKnobVisual(filterQSlider);
  });

  // LFO labels
  lfoRateLabel.textContent = `${lfoRateSlider.value} Hz`;
  lfoDepthLabel.textContent = `${lfoDepthSlider.value}%`;

  lfoRateSlider.addEventListener("input", () => {
    const rate = parseFloat(lfoRateSlider.value) || 0;
    lfoRateLabel.textContent = `${rate} Hz`;
    if (lfoOsc) lfoOsc.frequency.setValueAtTime(rate, ctx.currentTime);
    updateKnobVisual(lfoRateSlider);
  });

  lfoDepthSlider.addEventListener("input", () => {
    const depthPercent = parseFloat(lfoDepthSlider.value) || 0;
    lfoDepthLabel.textContent = `${depthPercent}%`;
    if (lfoGain) {
      const depthHz = (depthPercent / 100) * 50;
      lfoGain.gain.setValueAtTime(depthHz, ctx.currentTime);
    }
    updateKnobVisual(lfoDepthSlider);
  });

  // Sequencer
  seqTempoLabel.textContent = `${seqTempoSlider.value} BPM`;
  seqTempoSlider.addEventListener("input", () => {
    seqTempoLabel.textContent = `${seqTempoSlider.value} BPM`;
  });

  seqStartBtn.addEventListener("click", startSequencer);
  seqStopBtn.addEventListener("click", stopSequencer);

  seqStepButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.classList.toggle("active");
    });
  });

  // UI piano keys
  uiKeys.forEach((keyBtn) => {
    keyBtn.addEventListener("mousedown", () => {
      if (!ctx || ctx.state !== "running") return;
      const semi = parseFloat(keyBtn.dataset.semitone);
      if (!isNaN(semi)) playKeyNote(semi);
    });

    keyBtn.addEventListener("touchstart", (e) => {
      e.preventDefault();
      if (!ctx || ctx.state !== "running") return;
      const semi = parseFloat(keyBtn.dataset.semitone);
      if (!isNaN(semi)) playKeyNote(semi);
    });
  });

  // default waveform
  document
    .querySelector('.wave-btn[data-wave="sawtooth"]')
    ?.classList.add("active");

  // Recording buttons
  recStartBtn.addEventListener("click", () => {
    if (!ctx || ctx.state !== "running") return;
    recordedEvents = [];
    recordStartTime = 0;
    isRecordingPerformance = true;
    console.log("Recording started");
  });

  recStopBtn.addEventListener("click", () => {
    isRecordingPerformance = false;
    console.log("Recording stopped. Events:", recordedEvents.length);
  });

  recPlayBtn.addEventListener("click", () => {
    if (!ctx || ctx.state !== "running") return;
    if (!recordedEvents.length) return;

    const startTime = ctx.currentTime + 0.05;
    recordedEvents.forEach((ev) => {
      const when = startTime + ev.timeOffset;
      scheduleNotePlayback(ev.semitone, when);
    });
    console.log("Playback started");
  });

  // Random patch
  randomPatchBtn.addEventListener("click", randomizePatch);

  // 초기 노브 각도/라벨 셋업
  if (masterVolLabel) {
    const mv = parseFloat(masterSlider.value);
    masterVolLabel.textContent = `${Math.round(mv * 100)}%`;
  }
  freqLabel.textContent = `${freqSlider.value} Hz`;
  filterCutoffLabel.textContent = `${filterCutoffSlider.value} Hz`;
  filterQLabel.textContent = `Q = ${parseFloat(filterQSlider.value).toFixed(1)}`;
  lfoRateLabel.textContent = `${lfoRateSlider.value} Hz`;
  lfoDepthLabel.textContent = `${lfoDepthSlider.value}%`;

  updateKnobVisual(masterSlider);
  updateKnobVisual(freqSlider);
  updateKnobVisual(attackSlider);
  updateKnobVisual(releaseSlider);
  updateKnobVisual(lfoRateSlider);
  updateKnobVisual(lfoDepthSlider);
  updateKnobVisual(filterCutoffSlider);
  updateKnobVisual(filterQSlider);
}

// ===== LFO =====
function setupLFO() {
  lfoOsc = ctx.createOscillator();
  lfoGain = ctx.createGain();

  const rate = parseFloat(lfoRateSlider.value) || 5;
  const depthPercent = parseFloat(lfoDepthSlider.value) || 0;
  const depthHz = (depthPercent / 100) * 50;

  lfoOsc.type = "sine";
  lfoOsc.frequency.value = rate;
  lfoGain.gain.value = depthHz;

  lfoOsc.connect(lfoGain);
  lfoOsc.start();
}

// ===== Drone =====
function startDrone() {
  if (!ctx || isDronePlaying) return;

  const wave =
    document.querySelector(".wave-btn.active")?.dataset.wave || "sawtooth";
  const baseFreq = parseFloat(freqSlider.value) || 220;

  droneOsc = ctx.createOscillator();
  droneOsc.type = wave;
  droneOsc.frequency.setValueAtTime(baseFreq, ctx.currentTime);

  if (lfoGain) lfoGain.connect(droneOsc.frequency);

  droneOsc.connect(filterNode);
  droneOsc.start();
  isDronePlaying = true;
}

function stopDrone() {
  if (!ctx || !droneOsc || !isDronePlaying) return;

  droneOsc.stop();
  droneOsc.disconnect();
  droneOsc = null;
  isDronePlaying = false;
}

// ===== Recording helpers =====
function recordNoteEvent(semitone) {
  if (!isRecordingPerformance || !ctx) return;
  const now = ctx.currentTime;
  if (recordStartTime === 0) recordStartTime = now;
  const timeOffset = now - recordStartTime;
  recordedEvents.push({ timeOffset, semitone });
}

// ===== Keyboard =====
function handleKeyDown(e) {
  if (!ctx || ctx.state !== "running") return;
  if (e.repeat) return;

  const key = e.key.toLowerCase();
  const semitone = KEY_TO_SEMITONE[key];
  if (semitone === undefined) return;

  playKeyNote(semitone);
}

function playKeyNoteAtTime(semitone, when) {
  const freq = BASE_FREQ * Math.pow(2, semitone / 12);

  const oscNode = ctx.createOscillator();
  const gainNode = ctx.createGain();

  const wave =
    document.querySelector(".wave-btn.active")?.dataset.wave || "sawtooth";
  oscNode.type = wave;
  oscNode.frequency.setValueAtTime(freq, when);

  if (lfoGain) lfoGain.connect(oscNode.frequency);

  const attack = parseFloat(attackSlider.value) || 0.01;
  const release = parseFloat(releaseSlider.value) || 0.3;

  gainNode.gain.setValueAtTime(0, when);
  gainNode.gain.linearRampToValueAtTime(1.0, when + attack);
  gainNode.gain.linearRampToValueAtTime(0.0, when + attack + release);

  oscNode.connect(gainNode).connect(filterNode);

  oscNode.start(when);
  oscNode.stop(when + attack + release + 0.05);
}

function playKeyNote(semitone) {
  const now = ctx.currentTime;
  playKeyNoteAtTime(semitone, now);
  recordNoteEvent(semitone);
}

function scheduleNotePlayback(semitone, when) {
  playKeyNoteAtTime(semitone, when);
}

// ===== Sequencer =====
function startSequencer() {
  if (!ctx || ctx.state !== "running") return;
  if (seqIsPlaying) return;

  seqIsPlaying = true;
  seqCurrentStep = 0;

  const bpm = parseFloat(seqTempoSlider.value) || 120;
  const secondsPerBeat = 60 / bpm;
  const stepSeconds = secondsPerBeat / 2; // 8th notes
  const stepMs = stepSeconds * 1000;

  seqTimerId = setInterval(advanceSequencer, stepMs);
}

function stopSequencer() {
  seqIsPlaying = false;
  if (seqTimerId) {
    clearInterval(seqTimerId);
    seqTimerId = null;
  }
  seqStepButtons.forEach((btn) => btn.classList.remove("current"));
}

function advanceSequencer() {
  const steps = Array.from(seqStepButtons);
  if (!steps.length) return;

  steps.forEach((btn, idx) => {
    if (idx === seqCurrentStep) btn.classList.add("current");
    else btn.classList.remove("current");
  });

  const currentBtn = steps[seqCurrentStep];

  if (currentBtn.classList.contains("active")) {
    const patternSemitone = SEQ_PATTERN[seqCurrentStep % SEQ_PATTERN.length];
    playKeyNote(patternSemitone);
  }

  seqCurrentStep = (seqCurrentStep + 1) % steps.length;
}

// ===== Random Patch =====
function randomizePatch() {
  if (!ctx) return;

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  // master volume (0.1 ~ 0.9)
  masterSlider.value = rand(0.1, 0.9).toFixed(2);
  masterSlider.dispatchEvent(new Event("input"));

  // waveform
  const waves = ["sine", "square", "sawtooth", "triangle"];
  const choice = waves[Math.floor(Math.random() * waves.length)];
  const btn = document.querySelector(`.wave-btn[data-wave="${choice}"]`);
  if (btn) btn.click();

  // frequency
  freqSlider.value = Math.round(rand(100, 1000));
  freqSlider.dispatchEvent(new Event("input"));

  // envelope
  attackSlider.value = rand(0.01, 0.5).toFixed(2);
  attackSlider.dispatchEvent(new Event("input"));

  releaseSlider.value = rand(0.1, 1.5).toFixed(2);
  releaseSlider.dispatchEvent(new Event("input"));

  // LFO
  lfoRateSlider.value = rand(0.1, 12).toFixed(1);
  lfoRateSlider.dispatchEvent(new Event("input"));

  lfoDepthSlider.value = Math.round(rand(0, 80));
  lfoDepthSlider.dispatchEvent(new Event("input"));

  // Filter
  filterCutoffSlider.value = Math.round(rand(400, 6000));
  filterCutoffSlider.dispatchEvent(new Event("input"));

  filterQSlider.value = rand(0.3, 10).toFixed(1);
  filterQSlider.dispatchEvent(new Event("input"));
}