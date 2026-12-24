import { smooth } from "@/harbour/random";

const FADE_S = 0.6;
const NOISE_S = 4;
/** How often a full lamp crackles, per call of `follow`. */
const CRACKLE = 0.15;

/** Everything the room sounds like, made from noise and clicks, so there is nothing to download. */
export function createSound() {
  const audio = new AudioContext();
  const out = audio.createGain();
  out.gain.value = 0;
  out.connect(audio.destination);

  const noise = audio.createBuffer(1, audio.sampleRate * NOISE_S, audio.sampleRate);
  const samples = noise.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < samples.length; i++) {
    brown = (brown + 0.03 * (Math.random() * 2 - 1)) / 1.03;
    samples[i] = brown * 9;
  }

  function hiss(type: BiquadFilterType, frequency: number, q = 0.6) {
    const source = audio.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    source.playbackRate.value = 0.9 + Math.random() * 0.2;
    const filter = audio.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = audio.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(out);
    source.start();
    return { filter, gain };
  }
  // The sea comes in swells. Shut casements hold back its upper half.
  const sea = hiss("lowpass", 300);
  const rain = hiss("highpass", 900);
  const patter = hiss("bandpass", 420, 0.9);

  function click(at: number, frequency: number, loud: number, length: number) {
    const source = audio.createBufferSource();
    source.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = 6;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(loud, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(gain).connect(out);
    source.start(at, Math.random() * (NOISE_S - 1), length);
  }

  let nextTick = 0;
  let tock = false;
  let on = false;
  const ease = (p: AudioParam, value: number) => p.setTargetAtTime(value, audio.currentTime, 0.25);

  const hush = () => void (document.hidden || !on ? audio.suspend() : audio.resume());
  document.addEventListener("visibilitychange", hush);

  return {
    toggle(want: boolean) {
      on = want;
      if (want) {
        void audio.resume();
      }
      out.gain.setTargetAtTime(want ? 0.7 : 0, audio.currentTime, FADE_S / 3);
    },
    /** `travel` is 0 at the desk and 1 out over the harbour. */
    follow(travel: number, raining: number, lamp: number) {
      if (!on || audio.state !== "running") {
        return;
      }
      const now = audio.currentTime;
      const outside = smooth(0.02, 0.6, travel);
      const swell = 0.7 + 0.3 * Math.sin(now * 0.55) * Math.sin(now * 0.21 + 1);
      ease(sea.gain.gain, (0.10 + 0.42 * outside) * swell);
      ease(sea.filter.frequency, 260 + 1500 * outside);
      ease(rain.gain.gain, raining * (0.12 + 0.5 * outside));
      ease(patter.gain.gain, raining * 0.35 * (1 - outside));
      const near = 1 - smooth(0.1, 0.8, travel);
      if (now > nextTick) {
        nextTick = Math.max(now, nextTick) + 0.5;
        tock = !tock;
        click(now + 0.02, tock ? 2300 : 1800, 0.55 * near + 0.0002, 0.045);
      }
      if (Math.random() < CRACKLE * lamp * near) {
        click(now + 0.01, 1200 + Math.random() * 2600, 0.25 * Math.random() * near + 0.0002, 0.03);
      }
    },
    dispose() {
      document.removeEventListener("visibilitychange", hush);
      void audio.close();
    },
  };
}

export type Sound = ReturnType<typeof createSound>;
