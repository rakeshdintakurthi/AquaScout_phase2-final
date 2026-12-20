import type { LanguageCode } from "./i18n";

const TTS_KEY = "aquascout_tts_enabled";

export function getTtsEnabled(): boolean {
  return localStorage.getItem(TTS_KEY) !== "false";
}

export function setTtsEnabled(enabled: boolean): void {
  localStorage.setItem(TTS_KEY, enabled ? "true" : "false");
}

const LANG_LOCALE: Record<LanguageCode, string> = {
  en: "en-IN",
  te: "te-IN",
  hi: "hi-IN",
  es: "es-ES",
  fr: "fr-FR",
  ja: "ja-JP",
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/** Play a distinct Web Audio API alert tone for WARNING or CRITICAL alerts. */
export function playAlertTone(
  severity: "WARNING" | "CRITICAL" | string = "WARNING",
  enabled = getTtsEnabled()
): boolean {
  if (!enabled) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    const now = ctx.currentTime;
    const pattern =
      severity === "CRITICAL"
        ? [
            { freq: 880, start: 0.0, dur: 0.14 },
            { freq: 660, start: 0.17, dur: 0.14 },
            { freq: 880, start: 0.34, dur: 0.18 },
          ]
        : [
            { freq: 587.33, start: 0.0, dur: 0.14 },
            { freq: 783.99, start: 0.17, dur: 0.18 },
          ];

    for (const note of pattern) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = severity === "CRITICAL" ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.18, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function speakAnnouncement(
  text: string,
  lang: LanguageCode = "en",
  enabled = getTtsEnabled()
): boolean {
  if (!enabled || !text.trim()) return false;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const targetLocale = LANG_LOCALE[lang] || "en-IN";
    utter.lang = targetLocale;
    const voices = synth.getVoices ? synth.getVoices() : [];
    const matched =
      voices.find((v) => v.lang.toLowerCase() === targetLocale.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase())) ||
      (lang === "te"
        ? voices.find((v) => v.name.toLowerCase().includes("telugu"))
        : undefined);
    if (matched) utter.voice = matched;
    utter.rate = 1.0;
    utter.pitch = 1.0;
    synth.speak(utter);
    if (synth.paused) synth.resume();
    return true;
  } catch {
    return false;
  }
}

export function mapSpeechError(code: string): string {
  if (code === "not-allowed" || code === "service-not-allowed") {
    return "Microphone permission denied. Allow microphone access in your browser/app settings.";
  }
  if (code === "network") {
    return "Browser speech-to-text service unreachable (network). Please type your message below.";
  }
  if (code === "no-speech") {
    return "No speech detected. Please speak clearly into the microphone.";
  }
  if (code === "audio-capture") {
    return "No microphone device found.";
  }
  return `Voice input error: ${code || "unknown"}`;
}
