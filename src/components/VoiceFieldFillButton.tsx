import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mic, Square } from 'lucide-react';
import { useMicPermission } from '../hooks/useMicPermission';
import {
  classifySpeechRecognitionError,
  getMicRecoveryHint,
} from '../utils/micPermission';
import { getSpeechRecognitionLang, mergeDictationSegments } from '../utils/voiceNoteFormatter';
import type { VoiceInputLanguage } from '../types/erp';

const QUICK_LANGS: { value: VoiceInputLanguage; label: string; title: string }[] = [
  { value: 'english', label: 'EN', title: 'English / Hinglish (en-IN)' },
  { value: 'hindi', label: 'HI', title: 'Hindi (hi-IN)' },
  { value: 'bengali', label: 'BN', title: 'Bengali (bn-IN)' },
];

interface SpeechRecResultEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface SpeechRecInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecResultEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceFieldFillButtonProps {
  label?: string;
  hint?: string;
  onTranscript: (transcript: string) => string[];
  compact?: boolean;
}

export function VoiceFieldFillButton({
  label = 'Voice Fill',
  hint = 'Speak naturally to auto-fill fields...',
  onTranscript,
  compact = false,
}: VoiceFieldFillButtonProps) {
  const { permission, requesting, requestPermission, refreshPermission } = useMicPermission();
  const [speechLang, setSpeechLang] = useState<VoiceInputLanguage>('english');
  const [listening, setListening] = useState(false);
  const [liveText, setLiveText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filledSummary, setFilledSummary] = useState<string[]>([]);

  const recRef = useRef<SpeechRecInstance | null>(null);
  const finalBufRef = useRef('');
  const liveRef = useRef('');
  const emittedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          // ignore
        }
        recRef.current = null;
      }
    };
  }, []);

  const commit = (raw: string) => {
    if (emittedRef.current) return;
    const clean = raw.trim();
    if (!clean) return;
    emittedRef.current = true;
    const fields = onTranscript(clean);
    setFilledSummary(fields);
  };

  const stop = () => {
    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
    }
    setListening(false);
    commit(liveRef.current || finalBufRef.current);
  };

  const start = async () => {
    setErrorMsg(null);
    setFilledSummary([]);

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setErrorMsg('Voice dictation is unavailable on this browser. Try Chrome or Safari.');
      return;
    }

    if (
      permission !== 'granted' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function'
    ) {
      const ok = await requestPermission();
      if (!ok) {
        setErrorMsg(`Microphone access required. ${getMicRecoveryHint(navigator.userAgent)}`);
        return;
      }
    }

    finalBufRef.current = '';
    liveRef.current = '';
    emittedRef.current = false;
    setLiveText('');

    const rec = new Ctor();
    rec.lang = getSpeechRecognitionLang(speechLang);
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    recRef.current = rec;

    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) {
          finalBufRef.current = mergeDictationSegments(finalBufRef.current, txt);
        } else {
          interim = mergeDictationSegments(interim, txt);
        }
      }
      const combined = mergeDictationSegments(finalBufRef.current, interim);
      liveRef.current = combined;
      setLiveText(combined);
    };

    rec.onerror = (ev) => {
      const classified = classifySpeechRecognitionError(ev?.error, navigator.userAgent);
      setErrorMsg(classified.message);
      setListening(false);
      recRef.current = null;
      if (classified.state === 'denied') {
        void refreshPermission();
      }
    };

    rec.onend = () => {
      setListening(false);
      recRef.current = null;
      commit(liveRef.current || finalBufRef.current);
    };

    try {
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      recRef.current = null;
      setErrorMsg('Could not start microphone dictation. Try again.');
    }
  };

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex flex-wrap items-center gap-2">
        {!listening ? (
          <button
            type="button"
            disabled={requesting}
            onClick={() => void start()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#7C3AED] px-3 py-1 text-[11px] font-extrabold text-white shadow-[2px_2px_0_#14121E] hover:brightness-105 disabled:opacity-60 transition"
          >
            {requesting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Mic className="w-3.5 h-3.5" />
            )}
            <span>{requesting ? 'Allowing Mic...' : label}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={stop}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#E11D48] px-3 py-1 text-[11px] font-extrabold text-white shadow-[2px_2px_0_#14121E] animate-pulse"
          >
            <Square className="w-3 h-3 fill-white" />
            <span>Stop &amp; Fill</span>
          </button>
        )}

        <div className="inline-flex items-center rounded-lg border border-[#14121E]/30 bg-white overflow-hidden">
          {QUICK_LANGS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              disabled={listening}
              onClick={() => setSpeechLang(opt.value)}
              title={opt.title}
              className={`px-2 py-1 text-[10px] font-extrabold transition ${
                speechLang === opt.value
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#14121E] hover:bg-[#D7FF40]/40'
              } disabled:opacity-60`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {!listening && filledSummary.length > 0 && !errorMsg && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[#0F766E]/40 bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-extrabold text-[#0F766E]">
            <CheckCircle2 className="w-3 h-3" />
            Filled: {filledSummary.join(' · ')}
          </span>
        )}
      </div>

      {listening && (
        <div
          role="status"
          className="rounded-lg border-2 border-[#7C3AED] bg-[#EDE9FE] px-2.5 py-1.5 text-[11px] font-bold text-[#14121E]"
        >
          {liveText || hint}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-[#E11D48] bg-[#FFE4E6] px-2.5 py-1 text-[11px] font-bold text-[#9F1239] flex items-start gap-1.5"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
