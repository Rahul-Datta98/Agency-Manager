import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyMicError,
  classifySpeechRecognitionError,
  getMicRecoveryHint,
  isMobileUserAgent,
  normalizePermissionState,
  shouldShowMobileMicBanner,
} from './micPermission.ts';

describe('micPermission helpers', () => {
  it('normalizes known permission states and defaults unknowns to prompt', () => {
    assert.equal(normalizePermissionState('granted'), 'granted');
    assert.equal(normalizePermissionState('prompt'), 'prompt');
    assert.equal(normalizePermissionState('denied'), 'denied');
    assert.equal(normalizePermissionState(undefined), 'prompt');
    assert.equal(normalizePermissionState('something-else'), 'prompt');
  });

  it('detects mobile browsers and narrow viewports accurately', () => {
    assert.equal(
      isMobileUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'),
      true,
    );
    assert.equal(
      isMobileUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8)'),
      true,
    );
    assert.equal(
      isMobileUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5),
      true,
    );
    assert.equal(
      isMobileUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 1280),
      false,
    );
    assert.equal(
      isMobileUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 390),
      true,
    );
  });

  it('classifies DOMException microphone errors with OS-specific guidance', () => {
    const iosDenied = classifyMicError(
      { name: 'NotAllowedError', message: 'Permission denied' },
      'iPhone',
    );
    assert.equal(iosDenied.state, 'denied');
    assert.match(iosDenied.message, /iOS Settings/i);

    const androidDenied = classifyMicError(
      { name: 'PermissionDeniedError' },
      'Android',
    );
    assert.equal(androidDenied.state, 'denied');
    assert.match(androidDenied.message, /address bar/i);

    const noMic = classifyMicError({ name: 'NotFoundError' });
    assert.equal(noMic.state, 'unsupported');

    const busyMic = classifyMicError({ name: 'NotReadableError' });
    assert.equal(busyMic.state, 'prompt');
    assert.match(busyMic.message, /another app/i);
  });

  it('classifies SpeechRecognition error codes cleanly', () => {
    assert.equal(classifySpeechRecognitionError('not-allowed', 'Android').state, 'denied');
    assert.equal(classifySpeechRecognitionError('audio-capture').state, 'unsupported');
    assert.equal(classifySpeechRecognitionError('no-speech').state, 'granted');
    assert.equal(classifySpeechRecognitionError('network').state, 'prompt');
  });

  it('only shows mobile mic banner when mobile, secure, not dismissed, and in prompt state', () => {
    assert.equal(
      shouldShowMobileMicBanner({
        permission: 'prompt',
        isMobile: true,
        dismissed: false,
        inSecureContext: true,
      }),
      true,
    );
    assert.equal(
      shouldShowMobileMicBanner({
        permission: 'granted',
        isMobile: true,
        dismissed: false,
        inSecureContext: true,
      }),
      false,
    );
    assert.equal(
      shouldShowMobileMicBanner({
        permission: 'prompt',
        isMobile: false,
        dismissed: false,
        inSecureContext: true,
      }),
      false,
    );
    assert.equal(
      shouldShowMobileMicBanner({
        permission: 'prompt',
        isMobile: true,
        dismissed: true,
        inSecureContext: true,
      }),
      false,
    );
    assert.equal(
      shouldShowMobileMicBanner({
        permission: 'prompt',
        isMobile: true,
        dismissed: false,
        inSecureContext: false,
      }),
      false,
    );
  });

  it('returns tailored recovery hints per platform', () => {
    assert.match(getMicRecoveryHint('iPad'), /Safari/i);
    assert.match(getMicRecoveryHint('Android'), /Permissions/i);
    assert.match(getMicRecoveryHint('Windows'), /site settings/i);
  });
});
