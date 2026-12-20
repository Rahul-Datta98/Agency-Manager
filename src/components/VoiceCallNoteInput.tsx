import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mic, MicOff, Sparkles, Square } from 'lucide-react';
import type { CallNoteOutcome, VoiceInputLanguage } from '../types/erp';
import { getClientAuthHeaders, reportApiDiagnosticError } from '../lib/apiClient';
import { normalizeVoiceMimeType, VOICE_LANGUAGE_OPTIONS } from '../utils/callNotesUtils';
import { useMicPermission } from '../hooks/useMicPermission';
import {
  classifyMicError,
  classifySpeechRecognitionError,
  getAudioConstraints,
  getMicRecoveryHint,
} from '../utils/micPermission';

export interface VoiceNoteConvertedResult {
  summaryText: string;
  detectedLanguage: VoiceInputLanguage;
  suggestedOutcome: CallNoteOutcome;
  clientObjection: string;
  nextAction: string;
  nextCallTalkTrack: string;
}

interface VoiceCallNoteInputProps {
  businessName: string;
  contactName?: string;
  currentText?: string;
  compact?: boolean;
  onConverted: (result: VoiceNoteConvertedResult) => void;
  onNotify?: (msg: string) => void;
}

const MAX_RECORD_SECONDS = 90;

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported query error
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      if (!base64) reject(new Error('Could not read recorded audio.'));
      else resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function VoiceCallNoteInput({
  businessName,
  contactName = '',
  currentText = '',
  compact = false,
  onConverted,
  onNotify,
}: VoiceCallNoteInputProps) {
  const [language, setLanguage] = useState<VoiceInputLanguage>('auto');
  const [recording, setRecording] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);

  const {
    permission: micPermission,
    requesting: requestingMic,
    requestPermission,
    refreshPermission,
  } = useMicPermission();

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  const cleanupStream = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      cleanupStream();
    };
  }, []);

  const submitToAi = async (payload: {
    audioBase64?: string;
    mimeType?: string;
    rawText?: string;
  }) => {
    setProcessing(true);
    setErrorMsg(null);
    setStatusLabel('Converting to simple English...');
    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch('/api/ai/voice-call-note', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          ...payload,
          spokenLanguage: language,
          businessName: businessName || 'Client',
          contactName,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        note?: VoiceNoteConvertedResult;
        error?: string;
      };
      if (!res.ok || !json.note) {
        const msg = json.error || 'Could not convert note right now. Please try again.';
        reportApiDiagnosticError('/api/ai/voice-call-note', res.status, msg);
        setErrorMsg(msg);
        setStatusLabel(null);
        return;
      }
      onConverted(json.note);
      const langTag =
        json.note.detectedLanguage.charAt(0).toUpperCase() +
        json.note.detectedLanguage.slice(1);
      setStatusLabel(`Added in plain English (heard ${langTag})`);
      onNotify?.(`Voice note converted from ${langTag} to plain English.`);
    } catch {
      setErrorMsg('Network issue while converting voice note. Please try again.');
      setStatusLabel(null);
    } finally {
      setProcessing(false);
    }
  };

  const startRecording = async () => {
    setErrorMsg(null);
    setStatusLabel(null);
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setErrorMsg('Microphone access requires a secure HTTPS connection.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Voice recording is not supported on this browser. You can type rough Hinglish/Hindi/Bengali text and tap Clean to English.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: getAudioConstraints() });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;
      void refreshPermission();

      const mimeType = pickRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        cleanupStream();
        setRecording(false);
        const rawChunks = chunksRef.current;
        chunksRef.current = [];
        if (cancelledRef.current || rawChunks.length === 0) return;
        const finalMime = normalizeVoiceMimeType(recorder.mimeType || mimeType);
        const blob = new Blob(rawChunks, { type: finalMime });
        if (blob.size < 400) {
          setErrorMsg('Recording was too short. Hold and speak for at least 1-2 seconds.');
          return;
        }
        try {
          const base64 = await blobToBase64(blob);
          await submitToAi({ audioBase64: base64, mimeType: finalMime });
        } catch {
          setErrorMsg('Failed to prepare audio recording. Please try again.');
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setElapsedSec(0);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          if (prev + 1 >= MAX_RECORD_SECONDS) {
            if (recorderRef.current && recorderRef.current.state === 'recording') {
              recorderRef.current.stop();
            }
            return MAX_RECORD_SECONDS;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      cleanupStream();
      const classified = classifyMicError(err, navigator.userAgent);
      setErrorMsg(classified.message);
      void refreshPermission();
    }
  };

  const stopRecording = () => {
    cancelledRef.current = false;
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    } else {
      cleanupStream();
      setRecording(false);
    }
  };

  const handleCleanupTypedText = async () => {
    const text = currentText.trim();
    if (!text) {
      setErrorMsg('Type a rough note in Hinglish, Hindi, Bengali, or English first.');
      return;
    }
    await submitToAi({ rawText: text });
  };

  const handleOfflineDictation = async () => {
    type SpeechRecLike = {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: ((ev: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setErrorMsg('Browser instant dictation is unavailable here. Use Speak Call Note instead.');
      return;
    }
    setErrorMsg(null);

    // Ensure mobile browsers trigger the native microphone prompt before SpeechRecognition starts.
    if (
      micPermission !== 'granted' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function'
    ) {
      const allowed = await requestPermission();
      if (!allowed) {
        setErrorMsg(`Microphone access is required for dictation. ${getMicRecoveryHint(navigator.userAgent)}`);
        return;
      }
    }

    const rec = new Ctor();
    recognitionRef.current = rec;
    rec.lang =
      language === 'hindi' ? 'hi-IN' : language === 'bengali' ? 'bn-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setDictating(true);
    setStatusLabel('Listening locally (zero-cost)...');
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
      if (transcript) {
        onConverted({
          summaryText: transcript,
          detectedLanguage: language === 'auto' ? 'english' : language,
          suggestedOutcome: 'connected',
          clientObjection: '',
          nextAction: '',
          nextCallTalkTrack: '',
        });
        setStatusLabel('Instant local dictation added.');
      }
    };
    rec.onerror = (ev) => {
      const classified = classifySpeechRecognitionError(ev?.error, navigator.userAgent);
      setErrorMsg(classified.message);
      setDictating(false);
      recognitionRef.current = null;
      if (classified.state === 'denied') {
        void refreshPermission();
      }
    };
    rec.onend = () => {
      setDictating(false);
      recognitionRef.current = null;
    };
    try {
      rec.start();
    } catch (err) {
      const classified = classifyMicError(err, navigator.userAgent);
      setErrorMsg(classified.message);
      setDictating(false);
      recognitionRef.current = null;
    }
  };

  const handleRequestMicOnly = async () => {
    setErrorMsg(null);
    const ok = await requestPermission();
    if (ok) {
      setStatusLabel('Microphone enabled — tap Speak Call Note or Free Quick Dictate.');
      onNotify?.('Microphone access granted for voice input.');
    } else {
      setErrorMsg(`Microphone permission is blocked. ${getMicRecoveryHint(navigator.userAgent)}`);
    }
  };

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div
      className={`rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
          <Mic className="w-3.5 h-3.5 text-[#7C3AED]" />
          <span>Voice Input → Simple English Text</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {micPermission === 'granted' ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-[#0F766E]/40 bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-extrabold text-[#0F766E]">
              <CheckCircle2 className="w-3 h-3" />
              Mic Ready
            </span>
          ) : micPermission === 'denied' ? (
            <button
              type="button"
              disabled={requestingMic}
              onClick={() => void handleRequestMicOnly()}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E11D48] bg-[#FFE4E6] px-2 py-0.5 text-[10px] font-extrabold text-[#9F1239] hover:brightness-95"
            >
              <MicOff className="w-3 h-3" />
              <span>Mic Blocked · Retry</span>
            </button>
          ) : micPermission === 'prompt' ? (
            <button
              type="button"
              disabled={requestingMic}
              onClick={() => void handleRequestMicOnly()}
              className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 text-[10px] font-extrabold text-[#14121E] hover:brightness-95"
            >
              {requestingMic ? <Loader2 className="w-3 h-3 animate-spin" /> : <Mic className="w-3 h-3" />}
              <span>Allow Mic</span>
            </button>
          ) : null}

          {VOICE_LANGUAGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              disabled={recording || processing}
              onClick={() => setLanguage(opt.value)}
              title={opt.hint}
              className={`rounded-lg border px-2 py-0.5 text-[10px] font-extrabold transition ${
                language === opt.value
                  ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                  : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#D7FF40]/50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!recording ? (
          <button
            type="button"
            disabled={processing}
            onClick={() => void startRecording()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#7C3AED] px-3.5 py-2 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E] hover:brightness-105 disabled:opacity-60 transition"
          >
            {processing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
            <span>{processing ? 'Converting...' : 'Speak Call Note'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#E11D48] px-3.5 py-2 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E] animate-pulse"
          >
            <Square className="w-3.5 h-3.5 fill-white" />
            <span>Stop &amp; Convert ({mins}:{secs})</span>
          </button>
        )}

        <button
          type="button"
          disabled={recording || processing || dictating || requestingMic}
          onClick={() => void handleOfflineDictation()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] px-3 py-2 text-xs font-extrabold text-[#0F766E] hover:brightness-95 disabled:opacity-50 transition"
          title="Free instant browser dictation (no AI tokens used)"
        >
          <Mic className="w-3.5 h-3.5" />
          <span>{dictating ? 'Listening...' : 'Free Quick Dictate'}</span>
        </button>

        <button
          type="button"
          disabled={recording || processing || !currentText.trim()}
          onClick={() => void handleCleanupTypedText()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-2 text-xs font-extrabold text-[#14121E] hover:bg-[#D7FF40] disabled:opacity-50 transition"
          title="Convert rough typed Hinglish, Hindi, or Bengali note to plain English"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#7C3AED]" />
          <span>Clean Text to English</span>
        </button>

        <span className="text-[11px] font-semibold text-[#5B586B]">
          Speak naturally in Hinglish, Bengali, Hindi, or English — saved as clear chat-style English.
        </span>
      </div>

      {statusLabel && !errorMsg && (
        <div className="text-[11px] font-bold text-[#0F766E] flex items-center gap-1.5">
          {processing && <Loader2 className="w-3 h-3 animate-spin" />}
          <span>{statusLabel}</span>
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
