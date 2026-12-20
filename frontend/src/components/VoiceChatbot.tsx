import React, { useEffect, useRef, useState } from "react";
import { Bot, Mic, MicOff, Send, Square, Volume2, X } from "lucide-react";
import { api } from "../api";
import { useI18n, type LanguageCode } from "../i18n";
import { buildLocalAssistantReply } from "../localAssistant";
import { mapSpeechError, speakAnnouncement, stopSpeaking } from "../voice";
import type { AlertItem, NavTab, Pond, Reading, TelemetryPayload } from "../types";

interface VoiceChatbotProps {
  telemetry: TelemetryPayload | null;
  activePond: Pond | null;
  readings: Reading[];
  alerts: AlertItem[];
  activeTab: NavTab;
  ttsEnabled: boolean;
  onRefreshReadings: () => void;
  onRefreshAlerts: () => void;
}

interface ChatMsg {
  id: string;
  sender: "user" | "bot";
  text: string;
  intent?: string;
  dataSource?: string;
  isError?: boolean;
}

const SPEECH_LANG: Record<string, string> = {
  en: "en-IN",
  te: "te-IN",
  hi: "hi-IN",
};

const MODULE_SUGGESTIONS: Record<NavTab, string[]> = {
  overview: ["What is the water quality index?", "Are there any active alerts?", "What is my boat's battery?"],
  map: ["Where is my boat?", "Collect a water sample", "Start autonomous monitoring"],
  controls: ["What is the boat's current speed?", "Stop the boat", "Return home"],
  "water-quality": ["What is the current temperature?", "What is the pH level?", "How much turbidity is detected?"],
  testing: ["Collect a water sample", "What is the TDS value?", "What is the water quality index?"],
  history: ["Show historical water-quality measurements", "Is temperature increasing?", "Are there any active alerts?"],
  reports: ["Show historical water-quality measurements", "What is the water quality index?", "Explain what AquaScout does"],
  settings: ["What is my boat's battery?", "Explain what AquaScout does", "Are there any active alerts?"],
};

export const VoiceChatbot: React.FC<VoiceChatbotProps> = ({
  telemetry,
  activePond,
  readings,
  alerts,
  activeTab,
  ttsEnabled,
  onRefreshReadings,
  onRefreshAlerts,
}) => {
  const { lang } = useI18n();
  const [assistantLang, setAssistantLang] = useState<LanguageCode>("te");
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const sessionIdRef = useRef<string>(`chat-${Date.now()}`);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: "welcome",
      sender: "bot",
      text: "AquaScout AI అసిస్టెంట్ సిద్ధంగా ఉంది. WQI, ఉష్ణోగ్రత, మబ్బుదనం, TDS, pH, బ్యాటరీ, GPS స్థానం, హెచ్చరికలు లేదా బోట్ ఆదేశాలు అడగండి.",
      intent: "GENERAL_HELP",
      dataSource: "SYSTEM",
    },
  ]);

  const recRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy, open]);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || busy) return;
    setVoiceError(null);
    setInput("");
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, sender: "user", text: trimmed }]);
    setBusy(true);

    const activeLang: LanguageCode = assistantLang || lang;
    try {
      const res = await api.assistantChat(trimmed, activeLang, sessionIdRef.current, activeTab);
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: res.reply,
          intent: res.intent,
          dataSource: res.data_source,
        },
      ]);
      speakAnnouncement(res.reply, activeLang, ttsEnabled);
      if (res.refresh_readings) onRefreshReadings();
      if (res.refresh_alerts) onRefreshAlerts();
    } catch {
      const localRes = buildLocalAssistantReply(
        trimmed,
        activeLang,
        telemetry,
        activePond,
        readings,
        alerts
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: localRes.reply,
          intent: localRes.intent,
          dataSource: localRes.dataSource,
        },
      ]);
      speakAnnouncement(localRes.reply, activeLang, ttsEnabled);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoiceInput = () => {
    setVoiceError(null);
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
        onresult: (e: {
          results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }>;
        }) => void;
        onerror: (e: { error?: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (e: {
          results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }>;
        }) => void;
        onerror: (e: { error?: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const Rec = Win.SpeechRecognition || Win.webkitSpeechRecognition;
    if (!Rec) {
      setVoiceError("Voice recognition is not supported in this browser; please type your question.");
      return;
    }

    try {
      const recognition = new Rec();
      const activeLang: LanguageCode = assistantLang || lang;
      recognition.lang = SPEECH_LANG[activeLang] || "te-IN";
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const lastIdx = event.results.length - 1;
        const result = event.results[lastIdx];
        const transcript = result?.[0]?.transcript || "";
        if (!transcript) return;
        setInput(transcript);
        if (result.isFinal) {
          setListening(false);
          sendMessage(transcript);
        }
      };
      recognition.onerror = (ev) => {
        setListening(false);
        setVoiceError(mapSpeechError(ev?.error || "unknown"));
      };
      recognition.onend = () => setListening(false);
      recRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setVoiceError("Could not start microphone. Check browser permissions.");
    }
  };

  const quickPrompts = MODULE_SUGGESTIONS[activeTab] || MODULE_SUGGESTIONS.overview;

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
          className="fixed bottom-16 right-3 z-50 flex h-[470px] w-[355px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl md:bottom-5 md:right-5"
          role="dialog"
          aria-label="AquaScout Voice Assistant & Chatbot"
        >
          <div className="flex items-center justify-between bg-sky-600 px-4 py-2.5 text-white">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4" />
              <div>
                <div className="text-xs font-bold">AquaScout AI Assistant</div>
                <div className="text-[10px] text-sky-100">
                  {listening ? "Listening..." : `Voice: ${assistantLang.toUpperCase()}`}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <select
                value={assistantLang}
                onChange={(e) => setAssistantLang(e.target.value as LanguageCode)}
                aria-label="Assistant voice language"
                className="rounded bg-sky-700 px-1.5 py-0.5 text-[10px] font-bold text-white focus:outline-none"
              >
                <option value="te">తెలుగు (TE)</option>
                <option value="en">EN</option>
                <option value="hi">हिन्दी (HI)</option>
              </select>
              <button
                onClick={stopSpeaking}
                title="Stop speaking"
                aria-label="Stop speaking"
                className="rounded-lg p-1 text-sky-100 hover:bg-sky-700 hover:text-white"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => {
                  stopSpeaking();
                  setOpen(false);
                }}
                aria-label="Close assistant"
                className="rounded-lg p-1 text-sky-100 hover:bg-sky-700 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {voiceError && (
            <div className="border-b border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-medium text-red-700">
              {voiceError}
            </div>
          )}

          <div className="flex-1 space-y-2.5 overflow-y-auto bg-slate-50 p-3 text-xs">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.sender === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[86%] rounded-xl px-3 py-2 leading-relaxed ${
                    m.sender === "user"
                      ? "bg-sky-600 text-white"
                      : m.isError
                      ? "border border-red-200 bg-red-50 text-red-800"
                      : "border border-slate-200 bg-white text-slate-800 shadow-2xs"
                  }`}
                >
                  {m.sender === "bot" && (m.intent || m.dataSource) && (
                    <div className="mb-1 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      {m.intent && <span className="text-sky-600">{m.intent}</span>}
                      {m.dataSource && <span>• {m.dataSource}</span>}
                    </div>
                  )}
                  <div>{m.text}</div>
                  {m.sender === "bot" && (
                    <button
                      onClick={() => speakAnnouncement(m.text, assistantLang || lang, true)}
                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 hover:underline"
                    >
                      <Volume2 className="h-3 w-3" /> Speak ({assistantLang.toUpperCase()})
                    </button>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start">
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] italic text-slate-500">
                  Analyzing AquaScout data...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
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
              title={listening ? "Stop listening" : "Speak command"}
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
