import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessPwaPlatform,
  buildAndroidChromeIntentUrl,
  buildCleanInstallUrl,
  parseShortcutSectionParam,
} from './pwaPlatform';

test('assessPwaPlatform triggers native Android WebAPK installer when beforeinstallprompt is ready', () => {
  const res = assessPwaPlatform({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    maxTouchPoints: 5,
    isStandalone: false,
    inIframe: false,
    hasInstallPrompt: true,
    isSecureContext: true,
  });
  assert.equal(res.platform, 'android');
  assert.equal(res.canNativeInstall, true);
  assert.equal(res.flow, 'native_install');
  assert.equal(res.buttonLabel, 'Install Android App');
});

test('assessPwaPlatform detects Android Chrome menu fallback and Android in-app WebView separately', () => {
  const chromeNoPrompt = assessPwaPlatform({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36',
    maxTouchPoints: 5,
    isStandalone: false,
    inIframe: false,
    hasInstallPrompt: false,
    isSecureContext: true,
  });
  assert.equal(chromeNoPrompt.flow, 'android_chrome_menu');

  const webView = assessPwaPlatform({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36 Instagram',
    maxTouchPoints: 5,
    isStandalone: false,
    inIframe: false,
    hasInstallPrompt: false,
    isSecureContext: true,
  });
  assert.equal(webView.isInAppBrowser, true);
  assert.equal(webView.flow, 'android_open_in_chrome');
});

test('assessPwaPlatform detects iPhone Safari, iPadOS 13+ desktop UA, and iOS Chrome separately', () => {
  const iphoneSafari = assessPwaPlatform({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    maxTouchPoints: 5,
    isStandalone: false,
    inIframe: false,
    hasInstallPrompt: false,
    isSecureContext: true,
  });
  assert.equal(iphoneSafari.isIOS, true);
  assert.equal(iphoneSafari.isIOSSafari, true);
  assert.equal(iphoneSafari.flow, 'ios_safari');

  const ipadDesktopUA = assessPwaPlatform({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    maxTouchPoints: 5,
    isStandalone: false,
    inIframe: false,
    hasInstallPrompt: false,
    isSecureContext: true,
  });
  assert.equal(ipadDesktopUA.isIOS, true);
  assert.equal(ipadDesktopUA.isIOSSafari, true);
  assert.equal(ipadDesktopUA.flow, 'ios_safari');

  const iosChrome = assessPwaPlatform({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.35 Mobile/15E148 Safari/604.1',
    maxTouchPoints: 5,
    isStandalone: false,
    inIframe: false,
    hasInstallPrompt: false,
    isSecureContext: true,
  });
  assert.equal(iosChrome.isIOS, true);
  assert.equal(iosChrome.isIOSSafari, false);
  assert.equal(iosChrome.flow, 'ios_open_in_safari');
});

test('assessPwaPlatform handles standalone installed mode and embedded iframe preview cleanly', () => {
  const installed = assessPwaPlatform({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
    maxTouchPoints: 5,
    isStandalone: true,
    inIframe: false,
    hasInstallPrompt: false,
    isSecureContext: true,
  });
  assert.equal(installed.isStandalone, true);
  assert.equal(installed.flow, 'installed');

  const iframePreview = assessPwaPlatform({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126.0.0.0 Mobile Safari/537.36',
    maxTouchPoints: 5,
    isStandalone: false,
    inIframe: true,
    hasInstallPrompt: false,
    isSecureContext: true,
  });
  assert.equal(iframePreview.flow, 'iframe_open_direct');
});

test('parseShortcutSectionParam, buildCleanInstallUrl, and buildAndroidChromeIntentUrl sanitize URLs', () => {
  assert.equal(parseShortcutSectionParam('crm'), 'crm');
  assert.equal(parseShortcutSectionParam('CALENDAR'), 'calendar');
  assert.equal(parseShortcutSectionParam('invalid_section'), null);
  assert.equal(parseShortcutSectionParam(null), null);

  assert.equal(
    buildCleanInstallUrl('https://ais-pre-example.run.app/foo?workspace=123#hash'),
    'https://ais-pre-example.run.app/',
  );

  const intentUrl = buildAndroidChromeIntentUrl('https://ais-pre-example.run.app/');
  assert.ok(intentUrl.startsWith('intent://ais-pre-example.run.app/#Intent;'));
  assert.ok(intentUrl.includes('package=com.android.chrome'));
  assert.ok(intentUrl.includes('S.browser_fallback_url=https%3A%2F%2Fais-pre-example.run.app%2F'));
});
