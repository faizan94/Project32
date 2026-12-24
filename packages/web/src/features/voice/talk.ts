// Notices that the person starts to talk while the computer is speaking.

/** Quiet rooms still make some sound. Below this nothing counts as talking. */
const FLOOR = 0.03;
/** Talking is clearly louder than what the microphone hears of the computer's own voice. */
const LOUDER = 2.5;
const LEARN_STEPS = 8;
const TALK_STEPS = 4;
const STEP_MS = 60;

/** Takes one loudness after the other. True once the person talks for a moment. */
export function createTalkDetector(): (level: number) => boolean {
  let steps = 0;
  let own = 0;
  let loud = 0;
  return (level) => {
    steps += 1;
    if (steps <= LEARN_STEPS) {
      own = Math.max(own, level);
      return false;
    }
    loud = level > Math.max(FLOOR, own * LOUDER) ? loud + 1 : 0;
    return loud >= TALK_STEPS;
  };
}

/** Watches the microphone. Without one it does nothing, and a key still stops the voice. */
export function watchTalk(onTalk: () => void): () => void {
  let stopped = false;
  let release: () => void = () => undefined;
  const start = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const isTalking = createTalkDetector();
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const power = samples.reduce((sum, value) => sum + value * value, 0) / samples.length;
      if (isTalking(Math.sqrt(power))) onTalk();
    }, STEP_MS);
    release = () => {
      clearInterval(timer);
      stream.getTracks().forEach((track) => track.stop());
      void audio.close();
    };
    if (stopped) release();
  };
  start().catch(() => undefined);
  return () => {
    stopped = true;
    release();
  };
}
