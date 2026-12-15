import type { NavSection } from '../types/erp';

export type PwaPlatformKind = 'android' | 'ios' | 'desktop';

export type PwaInstallFlow =
  | 'installed'
  | 'native_install'
  | 'ios_safari'
  | 'ios_open_in_safari'
  | 'android_chrome_menu'
  | 'android_open_in_chrome'
  | 'iframe_open_direct'
  | 'desktop_guide';

export interface PwaEnvSnapshot {
  userAgent: string;
  maxTouchPoints: number;
  isStandalone: boolean;
  inIframe: boolean;
  hasInstallPrompt: boolean;
  isSecureContext: boolean;
}

export interface PwaPlatformAssessment {
  platform: PwaPlatformKind;
  isIOS: boolean;
  isAndroid: boolean;
  isIOSSafari: boolean;
  isInAppBrowser: boolean;
  inIframe: boolean;
  isStandalone: boolean;
  canNativeInstall: boolean;
  flow: PwaInstallFlow;
  buttonLabel: string;
  compactLabel: string;
  headline: string;
}

const IN_APP_BROWSER_REGEX = /FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|MicroMessenger|;\s*wv\)/i;
const IOS_NON_SAFARI_REGEX = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i;
const ANDROID_BROWSER_REGEX = /Chrome|Chromium|EdgA|SamsungBrowser|Brave/i;

/**
 * Pure detector for Android WebAPK / iOS Safari Home Screen shortcut capabilities.
 * Handles modern iPadOS (Macintosh + touch points), iOS Chrome/in-app browsers,
 * Android WebViews, and embedded iframes.
 */
export function assessPwaPlatform(env: PwaEnvSnapshot): PwaPlatformAssessment {
  const ua = env.userAgent || '';
  const isIPhoneOrPod = /iPhone|iPod/i.test(ua);
  const isIPadUA = /iPad/i.test(ua);
  const isIPadOSDesktopUA = /Macintosh/i.test(ua) && env.maxTouchPoints > 1;
  const isIOS = isIPhoneOrPod || isIPadUA || isIPadOSDesktopUA;
  const isAndroid = !isIOS && /Android/i.test(ua);
  const platform: PwaPlatformKind = isIOS ? 'ios' : isAndroid ? 'android' : 'desktop';

  const isInAppBrowser = IN_APP_BROWSER_REGEX.test(ua);
  const isIOSSafari =
    isIOS &&
    /Safari/i.test(ua) &&
    !IOS_NON_SAFARI_REGEX.test(ua) &&
    !isInAppBrowser;

  const isAndroidInstallableBrowser =
    isAndroid && ANDROID_BROWSER_REGEX.test(ua) && !isInAppBrowser;

  if (env.isStandalone) {
    return {
      platform,
      isIOS,
      isAndroid,
      isIOSSafari,
      isInAppBrowser,
      inIframe: env.inIframe,
      isStandalone: true,
      canNativeInstall: false,
      flow: 'installed',
      buttonLabel: 'App Installed',
      compactLabel: 'Installed',
      headline: 'Desi Muchads App is Installed',
    };
  }

  if (env.hasInstallPrompt && !env.inIframe) {
    return {
      platform,
      isIOS,
      isAndroid,
      isIOSSafari,
      isInAppBrowser,
      inIframe: false,
      isStandalone: false,
      canNativeInstall: true,
      flow: 'native_install',
      buttonLabel: isAndroid ? 'Install Android App' : 'Install App',
      compactLabel: 'Install',
      headline: isAndroid
        ? 'Install Desi Muchads Android App'
        : 'Install Desi Muchads App',
    };
  }

  if (env.inIframe) {
    return {
      platform,
      isIOS,
      isAndroid,
      isIOSSafari,
      isInAppBrowser,
      inIframe: true,
      isStandalone: false,
      canNativeInstall: false,
      flow: 'iframe_open_direct',
      buttonLabel: isIOS ? 'iOS Shortcut' : isAndroid ? 'Install Android App' : 'Install App',
      compactLabel: 'App',
      headline: 'Open Direct Link to Install App',
    };
  }

  if (isIOS) {
    if (isIOSSafari) {
      return {
        platform,
        isIOS: true,
        isAndroid: false,
        isIOSSafari: true,
        isInAppBrowser: false,
        inIframe: false,
        isStandalone: false,
        canNativeInstall: false,
        flow: 'ios_safari',
        buttonLabel: 'Add to Home Screen',
        compactLabel: 'Add App',
        headline: 'Add Desi Muchads to iPhone / iPad Home Screen',
      };
    }
    return {
      platform,
      isIOS: true,
      isAndroid: false,
      isIOSSafari: false,
      isInAppBrowser,
      inIframe: false,
      isStandalone: false,
      canNativeInstall: false,
      flow: 'ios_open_in_safari',
      buttonLabel: 'Add to Home Screen',
      compactLabel: 'iOS App',
      headline: 'Open in Safari to Add Home Screen Shortcut',
    };
  }

  if (isAndroid) {
    if (isAndroidInstallableBrowser) {
      return {
        platform,
        isIOS: false,
        isAndroid: true,
        isIOSSafari: false,
        isInAppBrowser: false,
        inIframe: false,
        isStandalone: false,
        canNativeInstall: false,
        flow: 'android_chrome_menu',
        buttonLabel: 'Install Android App',
        compactLabel: 'Install',
        headline: 'Install Desi Muchads on Android (WebAPK)',
      };
    }
    return {
      platform,
      isIOS: false,
      isAndroid: true,
      isIOSSafari: false,
      isInAppBrowser: true,
      inIframe: false,
      isStandalone: false,
      canNativeInstall: false,
      flow: 'android_open_in_chrome',
      buttonLabel: 'Install Android App',
      compactLabel: 'Install',
      headline: 'Open in Chrome to Install Android App',
    };
  }

  return {
    platform: 'desktop',
    isIOS: false,
    isAndroid: false,
    isIOSSafari: false,
    isInAppBrowser,
    inIframe: false,
    isStandalone: false,
    canNativeInstall: false,
    flow: 'desktop_guide',
    buttonLabel: 'Install App',
    compactLabel: 'App',
    headline: 'Install Desi Muchads on Mobile or Desktop',
  };
}

const VALID_SHORTCUT_SECTIONS = new Set<NavSection>([
  'home',
  'copilot',
  'overview',
  'calendar',
  'discuss',
  'crm',
  'sales',
  'campaigns',
  'deliverables',
  'time',
  'finance',
  'hr',
  'helpdesk',
  'knowledge',
  'portal',
  'settings',
  'admin',
]);

/**
 * Safely parses the ?section=... query parameter used by PWA app shortcuts
 * on Android & iOS home screens.
 */
export function parseShortcutSectionParam(rawSection: string | null): NavSection | null {
  if (!rawSection) return null;
  const normalized = rawSection.trim().toLowerCase() as NavSection;
  return VALID_SHORTCUT_SECTIONS.has(normalized) ? normalized : null;
}

/**
 * Builds the cleanest installable root URL (strips transient query/hash fragments
 * so Android WebAPK and iOS Home Screen shortcuts always bookmark the root app).
 */
export function buildCleanInstallUrl(href: string): string {
  try {
    const parsed = new URL(href);
    return `${parsed.origin}/`;
  } catch {
    return href;
  }
}

/**
 * Builds an Android Chrome intent:// URL so users inside WhatsApp, Instagram,
 * WebViews, or preview iframes on Android can launch Google Chrome directly in 1 tap
 * where the native Android WebAPK install prompt fires automatically.
 */
export function buildAndroidChromeIntentUrl(href: string): string {
  try {
    const parsed = new URL(href);
    const scheme = parsed.protocol === 'http:' ? 'http' : 'https';
    const hostAndPath = `${parsed.host}${parsed.pathname || '/'}`;
    const fallback = encodeURIComponent(`${parsed.origin}/`);
    return `intent://${hostAndPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
  } catch {
    return href;
  }
}

