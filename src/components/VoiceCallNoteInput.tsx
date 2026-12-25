import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileAudio,
  HelpCircle,
  IndianRupee,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { CallNoteOutcome, VoiceInputLanguage } from '../types/erp';
import { getClientAuthHeaders, reportApiDiagnosticError } from '../lib/apiClient';
import { normalizeVoiceMimeType, VOICE_LANGUAGE_OPTIONS } from '../utils/callNotesUtils';
import {
  buildPackedSummaryText,
  formatAudioDuration,
  formatFullVoiceReport,
  getSpeechRecognitionLang,
  isSupportedAudioFile,
  mergeDictationSegments,
  mergeDictationWithPauseStop,
  normalizeSpeechStops,
  type VoiceNoteRichResult,
} from '../utils/voiceNoteFormatter';
import { useMicPermission } from '../hooks/useMicPermission';
import {
  classifyMicError,
  classifySpeechRecognitionError,
  getAudioConstraints,
  getMicRecoveryHint,
} from '../utils/micPermission';

// Backward-compatible export for all existing callers across the ERP.
export type VoiceNoteConvertedResult = VoiceNoteRichResult;

interface VoiceCallNoteInputProps {
  businessName: string;
  contactName?: string;
  currentText?: string;
  compact?: boolean;
  onConverted: (result: VoiceNoteConvertedResult) => void;
  onNotify?: (msg: string) => void;
}

const MAX_RECORD_SECONDS = 240; // 4 minutes at 24 kbps opus (~720 KB)
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024; // 6 MB raw audio (~8 MB base64)
const LEVEL_BAR_COUNT = 12;

interface SpeechRecResultEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface SpeechRecLike {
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
      if (!base64) reject(new Error('Could not read audio data.'));
      else resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read audio file.'));
    reader.readAsDataURL(blob);
  });
}

function createZeroLevels(): number[] {
  return Array.from({ length: LEVEL_BAR_COUNT }, () => 8);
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
  const [paused, setPaused] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [processing, setProcessing] = useState(false);
  const [processingStage, setProcessingStage] = useState<string>('Transcribing & understanding...');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>(createZeroLevels);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [capturedNote, setCapturedNote] = useState<VoiceNoteRichResult | null>(null);
  const [showTranscript, setShowTranscript] = useState(true);
  const [showTranslation, setShowTranslation] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'all' | 'transcript' | 'translation' | null>(null);

  const {
    permission: micPermission,
    requesting: requestingMic,
    requestPermission,
    refreshPermission,
  } = useMicPermission();

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecLike | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const pausedRef = useRef(false);
  const dictateFinalRef = useRef('');
  const dictateLiveRef = useRef('');
  const dictateActionRef = useRef<'add' | 'ai' | 'cancel'>('ai');
  const dictateIntentRef = useRef(false);
  const dictatePauseStopRef = useRef(false);
  const dictateRestartTimerRef = useRef<number | null>(null);

  const stopMeter = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    analyserRef.current = null;
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // ignore close errors
      }
      audioCtxRef.current = null;
    }
    setLevels(createZeroLevels());
  };

  const cleanupStream = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopMeter();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      dictateIntentRef.current = false;
      dictateActionRef.current = 'cancel';
      if (dictateRestartTimerRef.current !== null) {
        window.clearTimeout(dictateRestartTimerRef.current);
        dictateRestartTimerRef.current = null;
      }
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

  const startMeter = (stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.72;
      const src = ctx.createMediaStreamSource(stream);
      src.connect(analyser);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!analyserRef.current) return;
        if (pausedRef.current) {
          setLevels(createZeroLevels());
        } else {
          analyserRef.current.getByteFrequencyData(data);
          const next: number[] = [];
          const step = Math.max(1, Math.floor(data.length / LEVEL_BAR_COUNT));
          for (let i = 0; i < LEVEL_BAR_COUNT; i++) {
            const val = data[Math.min(data.length - 1, i * step)] || 0;
            next.push(Math.max(8, Math.min(100, Math.round((val / 255) * 100))));
          }
          setLevels(next);
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Safe fallback when Web Audio API is restricted.
    }
  };

  const copyWithFeedback = async (
    key: 'all' | 'transcript' | 'translation',
    text: string,
    toast: string,
  ) => {
    const clean = text.trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopiedKey(key);
      onNotify?.(toast);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      setErrorMsg('Clipboard access blocked by browser. Select and copy the text manually.');
    }
  };

  const submitToAi = async (payload: {
    audioBase64?: string;
    mimeType?: string;
    rawText?: string;
    sourceLabel?: string;
  }) => {
    setProcessing(true);
    setErrorMsg(null);
    const stageText = payload.audioBase64
      ? 'Stage 1: Transcribing every word · Stage 2: Building structured notes...'
      : 'Understanding & extracting all facts in plain English...';
    setProcessingStage(stageText);
    setStatusLabel(stageText);
    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch('/api/ai/voice-call-note', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          audioBase64: payload.audioBase64,
          mimeType: payload.mimeType,
          rawText: payload.rawText,
          spokenLanguage: language,
          businessName: businessName || 'Client',
          contactName,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        note?: VoiceNoteRichResult;
        error?: string;
      };
      if (!res.ok || !json.note) {
        const msg = json.error || 'Could not process voice note right now. Please try again.';
        reportApiDiagnosticError('/api/ai/voice-call-note', res.status, msg);
        setErrorMsg(msg);
        setStatusLabel(null);
        return;
      }

      const note = json.note;
      setCapturedNote(note);
      setShowTranscript(Boolean(note.originalTranscript));
      setShowTranslation(false);
      onConverted(note);

      const langTag =
        note.mixedLanguages?.trim() ||
        note.detectedLanguage.charAt(0).toUpperCase() + note.detectedLanguage.slice(1);
      const count = note.keyPoints?.length || 0;
      const modeTag =
        note.pipelineUsed === 'transcribe+extract'
          ? 'HD Transcript'
          : note.pipelineUsed === 'direct-audio'
            ? 'Direct Audio'
            : 'Text AI';
      const detailTail = count > 0 ? ` · ${count} key point${count === 1 ? '' : 's'} kept` : '';
      setStatusLabel(`Captured in plain English (${langTag} · ${modeTag}${detailTail})`);
      onNotify?.(
        `${payload.sourceLabel || 'Voice note'} captured from ${langTag}${detailTail}.`,
      );
    } catch {
      setErrorMsg('Network issue while processing voice note. Please try again.');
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
      setErrorMsg(
        'Voice recording is not supported on this browser. Upload an audio clip or type rough text and tap Clean Text to English.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: getAudioConstraints() });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;
      pausedRef.current = false;
      setPaused(false);
      void refreshPermission();

      const mimeType = pickRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        cleanupStream();
        setRecording(false);
        setPaused(false);
        pausedRef.current = false;
        const rawChunks = chunksRef.current;
        chunksRef.current = [];
        if (cancelledRef.current || rawChunks.length === 0) {
          setElapsedSec(0);
          return;
        }
        const finalMime = normalizeVoiceMimeType(recorder.mimeType || mimeType);
        const blob = new Blob(rawChunks, { type: finalMime });
        if (blob.size < 400) {
          setErrorMsg('Recording was too short. Speak for at least 1-2 seconds.');
          return;
        }
        if (blob.size > MAX_UPLOAD_BYTES) {
          setErrorMsg('Recording exceeded 6 MB limit. Try a shorter clip under 4 minutes.');
          return;
        }
        try {
          const base64 = await blobToBase64(blob);
          await submitToAi({
            audioBase64: base64,
            mimeType: finalMime,
            sourceLabel: 'Voice note',
          });
        } catch {
          setErrorMsg('Failed to prepare audio recording. Please try again.');
        }
      };

      recorderRef.current = recorder;
      // 1s timeslice ensures chunks flush reliably across mobile browsers during pause/resume.
      recorder.start(1000);
      startMeter(stream);
      setRecording(true);
      setElapsedSec(0);
      timerRef.current = window.setInterval(() => {
        if (pausedRef.current) return;
        setElapsedSec((prev) => {
          if (prev + 1 >= MAX_RECORD_SECONDS) {
            if (recorderRef.current && recorderRef.current.state !== 'inactive') {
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

  const togglePauseRecording = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    try {
      if (rec.state === 'recording') {
        rec.pause();
        pausedRef.current = true;
        setPaused(true);
      } else if (rec.state === 'paused') {
        rec.resume();
        pausedRef.current = false;
        setPaused(false);
      }
    } catch {
      // ignore unsupported pause/resume on older mobile browsers
    }
  };

  const stopRecording = () => {
    cancelledRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      cleanupStream();
      setRecording(false);
      setPaused(false);
    }
  };

  const cancelRecording = () => {
    cancelledRef.current = true;
    pausedRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      cleanupStream();
      setRecording(false);
      setPaused(false);
      setElapsedSec(0);
    }
    setStatusLabel('Recording discarded.');
  };

  const handleUploadAudioChange = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    if (!isSupportedAudioFile(file)) {
      setErrorMsg('Choose a valid audio file (.mp3, .m4a, .wav, .ogg, .webm, or .aac).');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg('Audio file must be under 6 MB (about 4-10 minutes depending on format).');
      return;
    }
    try {
      const mimeType = normalizeVoiceMimeType(file.type || (file.name.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg'));
      const base64 = await blobToBase64(file);
      await submitToAi({
        audioBase64: base64,
        mimeType,
        sourceLabel: file.name,
      });
    } catch {
      setErrorMsg('Could not read that audio file. Please try another recording.');
    }
  };

  const handleCleanupTypedText = async () => {
    const text = currentText.trim();
    if (!text) {
      setErrorMsg('Type or dictate a rough note in Hinglish, Hindi, Bengali, or English first.');
      return;
    }
    await submitToAi({ rawText: text, sourceLabel: 'Typed note' });
  };

  const finishDictation = (action: 'add' | 'ai' | 'cancel') => {
    dictateActionRef.current = action;
    dictateIntentRef.current = false;
    if (dictateRestartTimerRef.current !== null) {
      window.clearTimeout(dictateRestartTimerRef.current);
      dictateRestartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    } else {
      const finalText = normalizeSpeechStops((dictateLiveRef.current || dictateFinalRef.current).trim());
      setDictating(false);
      setLiveTranscript('');
      if (action === 'cancel' || !finalText) {
        if (action === 'cancel') setStatusLabel('Dictation discarded.');
        return;
      }
      if (action === 'ai') {
        void submitToAi({ rawText: finalText, sourceLabel: 'Live dictation' });
        return;
      }
      onConverted({
        summaryText: finalText.slice(0, 600),
        detectedLanguage: language === 'auto' ? 'english' : language,
        suggestedOutcome: 'connected' as CallNoteOutcome,
        clientObjection: '',
        nextAction: '',
        nextCallTalkTrack: '',
        originalTranscript: finalText,
        pipelineUsed: 'text-only',
      });
    }
  };

  const handleOfflineDictation = async () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setErrorMsg('Browser live dictation is unavailable here. Use Record Full Note or Upload Audio instead.');
      return;
    }
    setErrorMsg(null);
    setStatusLabel(null);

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

    dictateFinalRef.current = '';
    dictateLiveRef.current = '';
    dictateActionRef.current = 'ai';
    dictateIntentRef.current = true;
    dictatePauseStopRef.current = false;
    setLiveTranscript('');
    setDictating(true);

    const langTag = getSpeechRecognitionLang(language);
    setStatusLabel(`Listening in ${langTag} — pauses auto-add stops and stay live until you tap Stop.`);

    const launchRecognitionSession = () => {
      if (!dictateIntentRef.current) return;
      const rec = new Ctor();
      recognitionRef.current = rec;
      rec.lang = langTag;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      // Track only this session's finalized text so auto-restarts across pauses never duplicate or drop prior lines.
      let sessionFinal = '';
      let hadFatalError = false;
      const committedBeforeSession = dictateFinalRef.current;
      const addStopOnFirstChunk = dictatePauseStopRef.current && Boolean(committedBeforeSession);

      rec.onresult = (ev) => {
        let interim = '';
        let newFinalChunk = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const txt = res[0]?.transcript || '';
          if (res.isFinal) {
            newFinalChunk = mergeDictationSegments(newFinalChunk, txt);
          } else {
            interim = mergeDictationSegments(interim, txt);
          }
        }
        if (newFinalChunk) {
          sessionFinal = mergeDictationWithPauseStop(
            sessionFinal,
            newFinalChunk,
            false,
          );
          dictateFinalRef.current = mergeDictationWithPauseStop(
            committedBeforeSession,
            sessionFinal,
            addStopOnFirstChunk,
          );
        }
        const combined = interim
          ? mergeDictationWithPauseStop(
              dictateFinalRef.current,
              interim,
              addStopOnFirstChunk && !sessionFinal,
            )
          : dictateFinalRef.current;
        dictateLiveRef.current = combined;
        setLiveTranscript(combined);
      };

      rec.onerror = (ev) => {
        const code = (ev?.error || '').toLowerCase();
        // Keep listening cleanly across brief silences / natural thinking pauses
        if ((code === 'no-speech' || code === 'aborted') && dictateIntentRef.current) {
          return;
        }
        hadFatalError = true;
        dictateIntentRef.current = false;
        const classified = classifySpeechRecognitionError(ev?.error, navigator.userAgent);
        setErrorMsg(classified.message);
        setDictating(false);
        recognitionRef.current = null;
        if (classified.state === 'denied') {
          void refreshPermission();
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
        if (hadFatalError) return;

        // Commit any interim words captured right before pause restart
        if (dictateLiveRef.current.trim()) {
          dictateFinalRef.current = normalizeSpeechStops(dictateLiveRef.current);
        }

        if (dictateIntentRef.current) {
          dictatePauseStopRef.current = true;
          dictateRestartTimerRef.current = window.setTimeout(() => {
            dictateRestartTimerRef.current = null;
            if (dictateIntentRef.current) {
              launchRecognitionSession();
            }
          }, 180);
          return;
        }

        const action = dictateActionRef.current;
        const finalText = normalizeSpeechStops((dictateFinalRef.current || dictateLiveRef.current).trim());
        setDictating(false);
        setLiveTranscript('');
        if (action === 'cancel' || !finalText) {
          if (action === 'cancel') setStatusLabel('Dictation discarded.');
          return;
        }
        if (action === 'ai') {
          void submitToAi({ rawText: finalText, sourceLabel: 'Live dictation' });
          return;
        }
        onConverted({
          summaryText: finalText.slice(0, 600),
          detectedLanguage: language === 'auto' ? 'english' : language,
          suggestedOutcome: 'connected' as CallNoteOutcome,
          clientObjection: '',
          nextAction: '',
          nextCallTalkTrack: '',
          originalTranscript: finalText,
          pipelineUsed: 'text-only',
        });
        setStatusLabel('Live dictation added with sentence stops. Tap Clean Text to English for structured logic.');
      };

      try {
        rec.start();
      } catch (err) {
        hadFatalError = true;
        dictateIntentRef.current = false;
        const classified = classifyMicError(err, navigator.userAgent);
        setErrorMsg(classified.message);
        setDictating(false);
        recognitionRef.current = null;
      }
    };

    launchRecognitionSession();
  };

  const handleRequestMicOnly = async () => {
    setErrorMsg(null);
    const ok = await requestPermission();
    if (ok) {
      setStatusLabel('Microphone enabled — ready to record or dictate.');
      onNotify?.('Microphone access granted for voice input.');
    } else {
      setErrorMsg(`Microphone permission is blocked. ${getMicRecoveryHint(navigator.userAgent)}`);
    }
  };

  const handleApplyPackedNotes = () => {
    if (!capturedNote) return;
    const packed = buildPackedSummaryText(capturedNote, 600);
    onConverted({
      ...capturedNote,
      summaryText: packed,
    });
    onNotify?.('Applied full notes with amounts, dates, and key facts.');
  };

  const langDisplayLabel = capturedNote
    ? capturedNote.mixedLanguages?.trim() ||
      capturedNote.detectedLanguage.charAt(0).toUpperCase() +
        capturedNote.detectedLanguage.slice(1)
    : '';

  return (
    <div
      className={`rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      }`}
    >
      {/* Hidden audio file picker for phone recordings / WhatsApp voice notes */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm,.aac"
        onChange={(e) => void handleUploadAudioChange(e)}
        className="hidden"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
          <Mic className="w-3.5 h-3.5 text-[#7C3AED]" />
          <span>HD Voice Capture → Full Notes &amp; Transcript</span>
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
              disabled={recording || dictating || processing}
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

      {/* Primary Action Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {!recording ? (
          <button
            type="button"
            disabled={processing || dictating}
            onClick={() => void startRecording()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#7C3AED] px-3.5 py-2 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E] hover:brightness-105 disabled:opacity-60 transition"
          >
            {processing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
            <span>{processing ? 'Processing...' : 'Record Full Note'}</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#E11D48] px-3.5 py-2 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E]"
            >
              <Square className="w-3.5 h-3.5 fill-white" />
              <span>
                Stop &amp; Save ({formatAudioDuration(elapsedSec)} / {formatAudioDuration(MAX_RECORD_SECONDS)})
              </span>
            </button>
            <button
              type="button"
              onClick={togglePauseRecording}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-2 text-xs font-extrabold text-[#14121E] hover:brightness-95 transition"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{paused ? 'Resume' : 'Pause'}</span>
            </button>
            <button
              type="button"
              onClick={cancelRecording}
              aria-label="Discard recording"
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border-2 border-[#14121E]/40 bg-white px-2.5 py-2 text-xs font-extrabold text-[#9F1239] hover:bg-[#FFE4E6] transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Discard</span>
            </button>
          </>
        )}

        {!recording && !dictating && (
          <>
            <button
              type="button"
              disabled={processing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-2 text-xs font-extrabold text-[#14121E] hover:brightness-95 disabled:opacity-50 transition"
              title="Upload a call recording or WhatsApp voice note (up to 6 MB)"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Audio</span>
            </button>

            <button
              type="button"
              disabled={processing || requestingMic}
              onClick={() => void handleOfflineDictation()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] px-3 py-2 text-xs font-extrabold text-[#0F766E] hover:brightness-95 disabled:opacity-50 transition"
              title="Continuous live dictation in browser (zero cost)"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Live Dictate</span>
            </button>

            <button
              type="button"
              disabled={processing || !currentText.trim()}
              onClick={() => void handleCleanupTypedText()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-2 text-xs font-extrabold text-[#14121E] hover:bg-[#EDE9FE] disabled:opacity-50 transition"
              title="Understand & structure rough typed Hinglish, Hindi, or Bengali note"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#7C3AED]" />
              <span>Clean Text to English</span>
            </button>
          </>
        )}
      </div>

      {/* Live Audio Level Bar while recording */}
      {recording && (
        <div
          role="status"
          className="rounded-xl border-2 border-[#14121E] bg-[#14121E] px-3 py-2 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-[11px] font-extrabold text-[#D7FF40]">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                paused ? 'bg-amber-400' : 'bg-[#FB7185] animate-pulse'
              }`}
            />
            <span>{paused ? 'Paused' : 'Listening closely — speak naturally in any language'}</span>
          </div>
          <div className="flex items-end gap-0.5 h-6 shrink-0" aria-hidden="true">
            {levels.map((pct, i) => (
              <span
                key={i}
                className="w-1.5 rounded-sm bg-[#D7FF40] transition-all duration-75"
                style={{ height: `${Math.max(12, pct)}%` }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Continuous Live Dictation Preview Box */}
      {dictating && (
        <div
          role="status"
          className="rounded-xl border-2 border-[#0F766E] bg-[#CCFBF1]/60 p-2.5 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-extrabold text-[#0F766E] flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#E11D48] animate-pulse" />
              <span>Live Transcript ({getSpeechRecognitionLang(language)})</span>
            </div>
            <span className="rounded-md bg-white/80 border border-[#0F766E]/30 px-1.5 py-0.5 text-[10px] font-bold text-[#0F766E]">
              Auto-resumes across pauses
            </span>
          </div>
          <p className="text-xs font-semibold text-[#14121E] min-h-[32px] whitespace-pre-wrap">
            {liveTranscript || 'Listening… pause naturally between ideas and we will keep sentence stops clean.'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => finishDictation('ai')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#7C3AED] px-3 py-1.5 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {language === 'english'
                  ? 'Stop & AI Structure'
                  : 'Stop & Convert Hindi→English'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => finishDictation('add')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Stop &amp; Insert Raw</span>
            </button>
            <button
              type="button"
              onClick={() => finishDictation('cancel')}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#14121E]/40 bg-white px-2.5 py-1.5 text-xs font-bold text-[#9F1239]"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      )}

      {!recording && !dictating && !capturedNote && !processing && (
        <p className="text-[11px] font-semibold text-[#5B586B]">
          Up to 4 min recording or 6 MB uploaded call clip · Hinglish, Hindi, Bengali &amp; English · keeps the exact original transcript plus every bullet, price, date, and question.
        </p>
      )}

      {(statusLabel || processing) && !errorMsg && (
        <div className="text-[11px] font-bold text-[#0F766E] flex items-center gap-1.5">
          {processing && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
          <span>{processing ? processingStage : statusLabel}</span>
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

      {/* Exhaustive Captured Notes Review Card */}
      {capturedNote && !processing && (
        <div className="rounded-xl border-2 border-[#14121E] bg-white p-3 space-y-2.5 shadow-[2px_2px_0_#14121E]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 text-[10px] font-extrabold text-[#14121E]">
                <Languages className="w-3 h-3" />
                {langDisplayLabel}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#7C3AED]/40 bg-[#EDE9FE] px-2 py-0.5 text-[10px] font-extrabold text-[#5B21B6]">
                <FileAudio className="w-3 h-3" />
                {capturedNote.pipelineUsed === 'transcribe+extract'
                  ? 'HD Transcribe'
                  : capturedNote.pipelineUsed === 'direct-audio'
                    ? 'Direct Audio'
                    : 'Structured Text'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleApplyPackedNotes}
                className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#14121E] px-2 py-1 text-[10px] font-extrabold text-[#D7FF40] hover:brightness-110"
                title="Pack key amounts, dates, contacts, and points into the note field"
              >
                <Sparkles className="w-3 h-3" />
                <span>Pack All Details</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyWithFeedback(
                    'all',
                    formatFullVoiceReport(capturedNote, businessName),
                    'Copied full voice note report & transcript.',
                  )
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-white px-2 py-1 text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40]"
              >
                {copiedKey === 'all' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'all' ? 'Copied' : 'Copy All'}</span>
              </button>
              <button
                type="button"
                onClick={() => setCapturedNote(null)}
                aria-label="Hide captured note card"
                className="rounded-md border border-[#14121E]/20 p-1 text-[#5B586B] hover:bg-[#FFE4E6] hover:text-[#9F1239]"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Key Points Checklist */}
          {capturedNote.keyPoints && capturedNote.keyPoints.length > 0 && (
            <div className="rounded-lg border border-[#14121E]/15 bg-[#FAF8F2] p-2">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-1">
                Everything Captured ({capturedNote.keyPoints.length} Points)
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] font-medium text-[#14121E]">
                {capturedNote.keyPoints.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Extracted Facts Grid: Amounts, Dates, Contacts, Questions */}
          {((capturedNote.mentionedAmounts && capturedNote.mentionedAmounts.length > 0) ||
            (capturedNote.mentionedDates && capturedNote.mentionedDates.length > 0) ||
            (capturedNote.contactsMentioned && capturedNote.contactsMentioned.length > 0) ||
            (capturedNote.questionsAsked && capturedNote.questionsAsked.length > 0) ||
            capturedNote.suggestedFollowUpDate) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
              {capturedNote.mentionedAmounts && capturedNote.mentionedAmounts.length > 0 && (
                <div className="rounded-lg border border-[#16A34A]/30 bg-[#DCFCE7]/50 px-2 py-1.5 flex items-start gap-1.5">
                  <IndianRupee className="w-3.5 h-3.5 text-[#166534] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase text-[#166534]">Amounts</div>
                    <div className="font-semibold text-[#14121E]">
                      {capturedNote.mentionedAmounts.join(' · ')}
                    </div>
                  </div>
                </div>
              )}
              {((capturedNote.mentionedDates && capturedNote.mentionedDates.length > 0) ||
                capturedNote.suggestedFollowUpDate) && (
                <div className="rounded-lg border border-[#D97706]/30 bg-[#FEF3C7]/60 px-2 py-1.5 flex items-start gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-[#92400E] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase text-[#92400E]">
                      Dates &amp; Times
                    </div>
                    <div className="font-semibold text-[#14121E]">
                      {[
                        ...(capturedNote.mentionedDates || []),
                        capturedNote.suggestedFollowUpDate
                          ? `Follow-up: ${capturedNote.suggestedFollowUpDate}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </div>
              )}
              {capturedNote.contactsMentioned && capturedNote.contactsMentioned.length > 0 && (
                <div className="rounded-lg border border-[#3730A3]/30 bg-[#E0E7FF]/60 px-2 py-1.5 flex items-start gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#3730A3] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase text-[#3730A3]">Contacts</div>
                    <div className="font-semibold text-[#14121E]">
                      {capturedNote.contactsMentioned.join(' · ')}
                    </div>
                  </div>
                </div>
              )}
              {capturedNote.questionsAsked && capturedNote.questionsAsked.length > 0 && (
                <div className="rounded-lg border border-[#7C3AED]/30 bg-[#EDE9FE]/60 px-2 py-1.5 flex items-start gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-[#6D28D9] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase text-[#6D28D9]">Questions</div>
                    <div className="font-semibold text-[#14121E]">
                      {capturedNote.questionsAsked.join(' · ')}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Full English Translation Accordion */}
          {capturedNote.englishTranslation && (
            <div className="rounded-lg border border-[#14121E]/20 bg-[#F0FDFA]">
              <button
                type="button"
                onClick={() => setShowTranslation((v) => !v)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#0F766E]"
              >
                <span>Full English Translation</span>
                <span className="flex items-center gap-1.5">
                  {showTranslation ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </span>
              </button>
              {showTranslation && (
                <div className="px-2.5 pb-2 space-y-1.5">
                  <p className="text-[11px] font-medium text-[#14121E] leading-relaxed whitespace-pre-wrap">
                    {capturedNote.englishTranslation}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void copyWithFeedback(
                        'translation',
                        capturedNote.englishTranslation || '',
                        'Copied full English translation.',
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-[#0F766E]/40 bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#0F766E]"
                  >
                    {copiedKey === 'translation' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === 'translation' ? 'Copied' : 'Copy Translation'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Original Spoken-Language Verbatim Transcript Accordion */}
          {capturedNote.originalTranscript && (
            <div className="rounded-lg border border-[#14121E]/20 bg-[#FAF7FF]">
              <button
                type="button"
                onClick={() => setShowTranscript((v) => !v)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#5B21B6]"
              >
                <span>Original Transcript (Exact Spoken Words)</span>
                {showTranscript ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {showTranscript && (
                <div className="px-2.5 pb-2 space-y-1.5">
                  <p className="text-[11px] font-medium text-[#14121E] leading-relaxed whitespace-pre-wrap select-text">
                    {capturedNote.originalTranscript}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void copyWithFeedback(
                        'transcript',
                        capturedNote.originalTranscript || '',
                        'Copied verbatim transcript.',
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-[#7C3AED]/40 bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#5B21B6]"
                  >
                    {copiedKey === 'transcript' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === 'transcript' ? 'Copied' : 'Copy Transcript'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
