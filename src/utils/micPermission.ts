export type MicPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export const MIC_PROMPT_DISMISSED_KEY = 'desimuchads_mic_prompt_dismissed_v1';
export const MIC_GRANTED_ONCE_KEY = 'desimuchads_mic_granted_once_v1';

export interface MicErrorDescriptor {
  state: MicPermissionState;
  message: string;
}

export function normalizePermissionState(raw: string | undefined | null): MicPermissionState {
  if (raw === 'granted' || raw === 'prompt' || raw === 'denied') {
    return raw;
  }
  return 'prompt';
}

export function isMobileUserAgent(userAgent: string, maxTouchPoints = 0, viewportWidth?: number): boolean {
  const ua = (userAgent || '').toLowerCase();
  if (/android|iphone|ipad|ipod|mobile|blackberry|iemobile|opera mini/.test(ua)) {
    return true;
  }
  // iPadOS reports MacIntel with touch points > 1
  if (ua.includes('macintosh') && maxTouchPoints > 1) {
    return true;
  }
  if (typeof viewportWidth === 'number' && viewportWidth > 0 && viewportWidth < 768) {
    return true;
  }
  return false;
}

export function getMicRecoveryHint(userAgent: string): string {
  const ua = (userAgent || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) {
    return 'Open iOS Settings → Safari (or browser) → Microphone → Allow, then reload this page.';
  }
  if (/android/.test(ua)) {
    return 'Tap the lock/settings icon next to the address bar → Permissions → Microphone → Allow.';
  }
  return 'Click the site settings icon in your browser address bar → Microphone → Allow, then try again.';
}

export function classifyMicError(error: unknown, userAgent = ''): MicErrorDescriptor {
  const name =
    error && typeof error === 'object' && 'name' in error && typeof error.name === 'string'
      ? error.name
      : '';
  const rawMessage =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message
      : '';
  const lowerMsg = rawMessage.toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    lowerMsg.includes('permission denied') ||
    lowerMsg.includes('not allowed')
  ) {
    return {
      state: 'denied',
      message: `Microphone access is blocked. ${getMicRecoveryHint(userAgent)}`,
    };
  }

  if (name === 'SecurityError' || lowerMsg.includes('secure context') || lowerMsg.includes('https')) {
    return {
      state: 'unsupported',
      message: 'Microphone access requires a secure HTTPS connection.',
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      state: 'unsupported',
      message: 'No microphone was detected on this device. You can type your note instead.',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      state: 'prompt',
      message: 'Your microphone is currently in use by another app. Close it and tap again.',
    };
  }

  if (name === 'NotSupportedError' || name === 'TypeError') {
    return {
      state: 'unsupported',
      message: 'Voice recording is not supported on this browser. You can type your note instead.',
    };
  }

  return {
    state: 'prompt',
    message: `Could not access the microphone. ${getMicRecoveryHint(userAgent)}`,
  };
}

export function classifySpeechRecognitionError(code: string | undefined, userAgent = ''): MicErrorDescriptor {
  switch ((code || '').toLowerCase()) {
    case 'not-allowed':
    case 'service-not-allowed':
      return {
        state: 'denied',
        message: `Microphone permission is blocked for dictation. ${getMicRecoveryHint(userAgent)}`,
      };
    case 'audio-capture':
      return {
        state: 'unsupported',
        message: 'No microphone found for voice dictation on this device.',
      };
    case 'no-speech':
      return {
        state: 'granted',
        message: 'No speech detected. Tap again and speak closer to the microphone.',
      };
    case 'network':
      return {
        state: 'prompt',
        message: 'Network error during voice dictation. Check your connection and retry.',
      };
    default:
      return {
        state: 'prompt',
        message: 'Could not capture browser dictation. Check microphone permission and try again.',
      };
  }
}

export function shouldShowMobileMicBanner(params: {
  permission: MicPermissionState;
  isMobile: boolean;
  dismissed: boolean;
  inSecureContext: boolean;
}): boolean {
  if (!params.isMobile || !params.inSecureContext || params.dismissed) {
    return false;
  }
  return params.permission === 'prompt';
}

export function loadMicBannerDismissed(): boolean {
  try {
    return window.localStorage.getItem(MIC_PROMPT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMicBannerDismissed(dismissed: boolean): void {
  try {
    if (dismissed) {
      window.localStorage.setItem(MIC_PROMPT_DISMISSED_KEY, '1');
    } else {
      window.localStorage.removeItem(MIC_PROMPT_DISMISSED_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadMicGrantedOnce(): boolean {
  try {
    return window.localStorage.getItem(MIC_GRANTED_ONCE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMicGrantedOnce(): void {
  try {
    window.localStorage.setItem(MIC_GRANTED_ONCE_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function getAudioConstraints(): MediaTrackConstraints {
  return {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
}
