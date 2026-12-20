import React, { useRef, useState } from "react";
import { Bot, Mic, MicOff, Send, Volume2, X } from "lucide-react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { speakAnnouncement } from "../voice";
import type { TelemetryPayload } from "../types";

interface VoiceChatbotProps {
  telemetry: TelemetryPayload | null;
  ttsEnabled: boolean;
  onRefreshReadings: () => void;
  onRefreshAlerts: () => void;
}

interface ChatMsg {
  id: string;
  sender: "user" | "bot";
  text: string;
}

const SPEECH_LANG: Record<string, string> = {
  en: "en-IN",
  te: "te-IN",
  hi: "hi-IN",
};

export const VoiceChatbot: React.FC<VoiceChatbotProps> = ({
  telemetry,
  ttsEnabled,
  onRefreshReadings,
  onRefreshAlerts,
}) => {
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: "welcome",
      sender: "bot",
      text: "AquaScout Voice Assistant ready. Ask about water quality, WQI, boat status, alerts, or say 'collect sample', 'forward', 'stop', or 'return home'.",
    },
  ]);

  const recRef = useRef<{ stop: () => void } | null>(null);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || busy) return;
    setInput("");
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, sender: "user", text: trimmed }]);
    setBusy(true);

    try {
      const res = await api.assistantChat(trimmed, lang);
      setMessages((prev) => [...prev, { id: `b-${Date.now()}`, sender: "bot", text: res.reply }]);
      speakAnnouncement(res.reply, lang, ttsEnabled);
      if (res.refresh_readings) onRefreshReadings();
      if (res.refresh_alerts) onRefreshAlerts();
    } catch {
      // Offline / local fallback using live telemetry
      const fallback = telemetry
        ? `Offline mode — Boat: ${telemetry.boat_status}, Battery: ${telemetry.battery_percent}%, Temp: ${telemetry.temperature ?? "--"}°C, Turbidity: ${telemetry.turbidity ?? "--"} NTU, TDS: ${telemetry.tds ?? "--"} ppm, pH: ${telemetry.ph ?? "--"}.`
        : "Unable to reach AquaScout backend right now.";
      setMessages((prev) => [...prev, { id: `b-${Date.now()}`, sender: "bot", text: fallback }]);
      speakAnnouncement(fallback, lang, ttsEnabled);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoiceInput = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }

    const Win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const Rec = Win.SpeechRecognition || Win.webkitSpeechRecognition;
    if (!Rec) {
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: "Voice recognition is not supported in this browser; please type your command below.",
        },
      ]);
      return;
    }

    const recognition = new Rec();
    recognition.lang = SPEECH_LANG[lang] || "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        sendMessage(transcript);
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const quickPrompts = [
    "Water quality & WQI",
    "Boat status & battery",
    "Active alerts",
    "Collect sample",
    "Return home",
    "Stop boat",
  ];

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          aria-label="Open Voice Assistant & Chatbot"
          className="fixed bottom-16 right-4 z-40 flex items-center gap-2 rounded-full bg-sky-600 px-4 py-3 text-xs font-bold text-white shadow-xl transition hover:bg-sky-700 md:bottom-5"
        >
          <Bot className="h-4 w-4" />
          <span>Voice Assistant</span>
        </button>
      )}

      {open && (
        <div
          className="fixed bottom-16 right-3 z-50 flex h-[440px] w-[340px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl md:bottom-5 md:right-5"
          role="dialog"
          aria-label="AquaScout Voice Assistant & Chatbot"
        >
          <div className="flex items-center justify-between bg-sky-600 px-4 py-2.5 text-white">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4" />
              <div>
                <div className="text-xs font-bold">AquaScout Voice Assistant</div>
                <div className="text-[10px] text-sky-100">Chat & Voice Commands ({lang.toUpperCase()})</div>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="rounded-lg p-1 text-sky-100 hover:bg-sky-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto bg-slate-50 p-3 text-xs">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.sender === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3 py-2 leading-relaxed ${
                    m.sender === "user"
                      ? "bg-sky-600 text-white"
                      : "border border-slate-200 bg-white text-slate-800 shadow-2xs"
                  }`}
                >
                  <div>{m.text}</div>
                  {m.sender === "bot" && (
                    <button
                      onClick={() => speakAnnouncement(m.text, lang, true)}
                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 hover:underline"
                    >
                      <Volume2 className="h-3 w-3" /> Speak
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 bg-white px-2.5 py-1.5">
            {quickPrompts.map((q) => (
              <button
                key={q}
                onClick={() => sendMessage(q)}
                className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-sky-50 hover:text-sky-700"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="flex items-center gap-1.5 border-t border-slate-200 bg-white p-2"
          >
            <button
              type="button"
              onClick={toggleVoiceInput}
              aria-label="Toggle microphone"
              className={`rounded-lg p-2 transition ${
                listening
                  ? "animate-pulse bg-red-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
              title={listening ? "Listening..." : "Speak command"}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask or command AquaScout..."
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send message"
              className="rounded-lg bg-sky-600 p-2 text-white hover:bg-sky-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
