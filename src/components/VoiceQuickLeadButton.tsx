import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mic, Square } from 'lucide-react';
import { useMicPermission } from '../hooks/useMicPermission';
import {
  classifySpeechRecognitionError,
  getMicRecoveryHint,
} from '../utils/micPermission';
import {
  parseVoiceLeadTranscript,
  type ParsedVoiceLead,
} from '../utils/voiceLeadParser';

type DictationLang = 'en-IN' | 'hi-IN' | 'bn-IN';

const LANG_OPTIONS: Array<{ code: DictationLang; label: string }> = [
  { code: 'en-IN', label: 'EN / Hinglish' },
  { code: 'hi-IN', label: 'HI' },
  { code: 'bn-IN', label: 'BN' },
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

interface VoiceQuickLeadButtonProps {
  todayIso: string;
  onAutoFill: (parsed: ParsedVoiceLead) => void;
  onNotify?: (msg: string) => void;
}

export function VoiceQuickLeadButton({
  todayIso,
  onAutoFill,
  onNotify,
}: VoiceQuickLeadButtonProps) {
  const { permission, requesting, requestPermission, refreshPermission } = useMicPermission();
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState<DictationLang>('en-IN');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFilledFields, setLastFilledFields] = useState<string[]>([]);

  const recRef = useRef<SpeechRecInstance | null>(null);
  const finalBufferRef = useRef('');
  const liveTextRef = useRef('');
  const didEmitRef = useRef(false);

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

  const commitTranscript = (raw: string) => {
    if (didEmitRef.current) return;
    const clean = raw.trim();
    if (!clean) return;
    didEmitRef.current = true;
    const parsed = parseVoiceLeadTranscript(clean, todayIso);
    onAutoFill(parsed);
    setLastFilledFields(parsed.filledFields);
    if (parsed.filledFields.length > 0) {
      onNotify?.(`Voice filled ${parsed.filledFields.length} lead field(s): ${parsed.filledFields.join(', ')}`);
    } else {
      onNotify?.('Captured voice note — review and add business name.');
    }
  };

  const stopListening = () => {
    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
    }
    setListening(false);
    commitTranscript(liveTextRef.current || finalBufferRef.current);
  };

  const startListening = async () => {
    setErrorMsg(null);
    setLastFilledFields([]);

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setErrorMsg('Voice-to-text dictation is not supported on this browser. Try Chrome or Safari on mobile.');
      return;
    }

    if (
      permission !== 'granted' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function'
    ) {
      const ok = await requestPermission();
      if (!ok) {
        setErrorMsg(`Microphone access is required to speak lead details. ${getMicRecoveryHint(navigator.userAgent)}`);
        return;
      }
    }

    finalBufferRef.current = '';
    liveTextRef.current = '';
    didEmitRef.current = false;
    setLiveTranscript('');

    const rec = new Ctor();
    rec.lang = lang;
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
          finalBufferRef.current = `${finalBufferRef.current} ${txt}`.trim();
        } else {
          interim = `${interim} ${txt}`.trim();
        }
      }
      const combined = `${finalBufferRef.current} ${interim}`.trim();
      liveTextRef.current = combined;
      setLiveTranscript(combined);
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
      commitTranscript(liveTextRef.current || finalBufferRef.current);
    };

    try {
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      recRef.current = null;
      setErrorMsg('Could not start voice capture. Check microphone permission and tap again.');
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {!listening ? (
          <button
            type="button"
            disabled={requesting}
            onClick={() => void startListening()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#7C3AED] px-3 py-1 text-[11px] font-extrabold text-white shadow-[2px_2px_0_#14121E] hover:brightness-105 disabled:opacity-60 transition"
            title="Speak lead details (name, phone, area, budget, source, follow-up) to auto-fill instantly"
          >
            {requesting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Mic className="w-3.5 h-3.5" />
            )}
            <span>{requesting ? 'Allowing Mic...' : 'Voice Quick Lead'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={stopListening}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#E11D48] px-3 py-1 text-[11px] font-extrabold text-white shadow-[2px_2px_0_#14121E] animate-pulse"
          >
            <Square className="w-3 h-3 fill-white" />
            <span>Stop &amp; Auto-Fill</span>
          </button>
        )}

        <div className="inline-flex items-center rounded-lg border border-[#14121E]/25 bg-white p-0.5">
          {LANG_OPTIONS.map((opt) => (
            <button
              key={opt.code}
              type="button"
              disabled={listening}
              onClick={() => setLang(opt.code)}
              className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold transition ${
                lang === opt.code
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {listening && (
        <div
          role="status"
          className="rounded-xl border-2 border-[#7C3AED] bg-[#EDE9FE] px-3 py-2 text-xs font-bold text-[#14121E] space-y-1"
        >
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
            <Mic className="w-3 h-3 animate-pulse" />
            Listening… Speak naturally
          </div>
          <p className="text-xs font-semibold text-[#14121E] min-h-[18px]">
            {liveTranscript || 'Try: "Roast Club Cafe, contact Riya, phone 98765 43210, Bandra Mumbai, budget 45k, Instagram, follow up tomorrow"'}
          </p>
        </div>
      )}

      {!listening && lastFilledFields.length > 0 && !errorMsg && (
        <div
          role="status"
          className="rounded-lg border border-[#0F766E]/40 bg-[#CCFBF1] px-2.5 py-1 text-[11px] font-bold text-[#0F766E] inline-flex flex-wrap items-center gap-1.5"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Auto-filled: {lastFilledFields.join(' · ')}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-[#E11D48] bg-[#FFE4E6] px-2.5 py-1.5 text-[11px] font-bold text-[#9F1239] flex items-start gap-1.5"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
