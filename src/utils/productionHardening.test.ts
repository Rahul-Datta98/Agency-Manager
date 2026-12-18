import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
  buildRedactedDiagnosticReport,
  resolveFirebaseConfigValues,
  sanitizeDiagnosticText,
  translateFirebaseError,
} from './diagnostics';
import {
  ALL_COLLECTIONS,
  COLLECTION_LIMIT_STEP,
  DEFAULT_COLLECTION_LIMIT,
  getCollectionsForNav,
  isHighGrowthCollection,
} from './collectionRouting';
import { CLIENT_VISIT_STATUSES } from '../types/erp';
import { resolveEffectiveWorkspacePermissions } from './workspaceSync';
import { verifyFirebaseIdTokenWithCerts } from '../../api/_lib/apiAuth';
import { getHealthResult } from '../../api/_lib/aiHandlers';

const DEFAULT_CFG = {
  projectId: 'xerotic-kit-c1w5c',
  appId: '1:123:web:abc',
  apiKey: 'AIzaDefaultKeyPlaceholder000',
  authDomain: 'xerotic-kit-c1w5c.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-4f3f9a15-73e8-4d17-9338-571b0a13d0b8',
  storageBucket: 'xerotic-kit-c1w5c.appspot.com',
  messagingSenderId: '123456',
};

test('resolveFirebaseConfigValues defaults to firebase-applet-config.json when env overrides are absent', () => {
  const res = resolveFirebaseConfigValues({}, DEFAULT_CFG);
  assert.equal(res.configSource, 'firebase-applet-config.json');
  assert.equal(res.config.projectId, 'xerotic-kit-c1w5c');
  assert.equal(
    res.config.firestoreDatabaseId,
    'ai-studio-4f3f9a15-73e8-4d17-9338-571b0a13d0b8',
  );
});

test('resolveFirebaseConfigValues overrides with VITE_FIREBASE_* and defaults DB to "(default)" when new project is set', () => {
  const res = resolveFirebaseConfigValues(
    {
      VITE_FIREBASE_PROJECT_ID: 'new-agency-prod',
      VITE_FIREBASE_API_KEY: 'new-api-key',
    },
    DEFAULT_CFG,
  );
  assert.equal(res.configSource, 'Vercel Env Vars');
  assert.equal(res.config.projectId, 'new-agency-prod');
  assert.equal(res.config.firestoreDatabaseId, '(default)');

  const withNamedDb = resolveFirebaseConfigValues(
    {
      VITE_FIREBASE_PROJECT_ID: 'new-agency-prod',
      VITE_FIREBASE_DATABASE_ID: 'custom-named-db',
    },
    DEFAULT_CFG,
  );
  assert.equal(withNamedDb.config.firestoreDatabaseId, 'custom-named-db');
});

test('translateFirebaseError extracts composite index URL and plain-English fixes', () => {
  const indexErr = new Error(
    'The query requires an index. You can create it here: https://console.firebase.google.com/v1/r/project/xerotic-kit-c1w5c/firestore/indexes?create_composite=abc123',
  );
  const translated = translateFirebaseError(indexErr, {
    hostname: 'desi-muchads.vercel.app',
    collection: 'leadContacts',
  });
  assert.equal(translated.code, 'failed-precondition');
  assert.equal(
    translated.indexUrl,
    'https://console.firebase.google.com/v1/r/project/xerotic-kit-c1w5c/firestore/indexes?create_composite=abc123',
  );

  const authDomainErr = Object.assign(new Error('Unauthorized domain'), {
    code: 'auth/unauthorized-domain',
  });
  const translatedAuth = translateFirebaseError(authDomainErr, {
    hostname: 'my-preview.vercel.app',
  });
  assert.equal(translatedAuth.code, 'auth/unauthorized-domain');
  assert.ok(translatedAuth.fix.includes('my-preview.vercel.app'));
});

test('sanitizeDiagnosticText and buildRedactedDiagnosticReport scrub secrets and PII', () => {
  const dirty =
    'Authorization Bearer eyJhbGciOiJSUzI1NiIsImtpZCI6IjEifQ.eyJzdWIiOiJ1MSJ9.sig failed with AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz for owner@agency.in and +919820112233';
  const cleaned = sanitizeDiagnosticText(dirty);
  assert.equal(cleaned.includes('owner@agency.in'), false);
  assert.equal(cleaned.includes('+919820112233'), false);
  assert.equal(cleaned.includes('AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz'), false);

  const report = buildRedactedDiagnosticReport({
    configSource: 'Vercel Env Vars',
    projectId: 'xerotic-kit-c1w5c',
    databaseId: '(default)',
    hostname: 'app.desimuchads.in',
    authDomain: 'xerotic-kit-c1w5c.firebaseapp.com',
    domainAuthorizedMatch: false,
    emailVerified: true,
    resolvedRole: 'owner',
    healthStatus: {
      reachable: true,
      runtime: 'vercel',
      geminiConfigured: true,
      adminConfigured: true,
      notificationsConfigured: false,
    },
    connectionTestResult: {
      testedAt: '2026-12-17T06:00:00.000Z',
      ok: true,
      latencyMs: 42,
    },
    errors: [
      {
        id: 'e1',
        timestamp: '2026-12-17T06:00:00.000Z',
        source: 'api',
        code: 'http_401',
        target: '/api/ai/proposal',
        message: 'Bearer secret123 user@client.com',
      },
    ],
  });
  assert.equal(report.includes('secret123'), false);
  assert.equal(report.includes('user@client.com'), false);
  assert.ok(report.includes('Desi Muchads ERP'));
});

test('getCollectionsForNav routes lazily per module and respects high-growth defaults', () => {
  const homeCols = getCollectionsForNav('home', {
    dashboardTab: 'employee',
    canManageTeam: false,
    canViewOwnerNotes: true,
  });
  assert.ok(homeCols.length < ALL_COLLECTIONS.length);
  assert.ok(homeCols.includes('ownerNotes'));
  assert.ok(homeCols.includes('employeeProfiles'));
  assert.equal(homeCols.includes('ownerPhoneTargets'), false);
  assert.equal(homeCols.includes('invoices'), false);
  assert.equal(homeCols.includes('expenses'), false);

  const crmCols = getCollectionsForNav('crm', {
    dashboardTab: 'personal_owner',
    canManageTeam: true,
    canViewOwnerNotes: true,
  });
  assert.ok(crmCols.includes('leadContacts'));
  assert.ok(crmCols.includes('followUpReminders'));
  assert.equal(isHighGrowthCollection('leadContacts'), true);
  assert.equal(isHighGrowthCollection('invoices'), true);
  assert.equal(DEFAULT_COLLECTION_LIMIT, 100);
  assert.equal(COLLECTION_LIMIT_STEP, 100);
});

test('resolveEffectiveWorkspacePermissions sets isAccessPending for uninvited user on shared HQ', () => {
  const pending = resolveEffectiveWorkspacePermissions({
    isFirebaseSignedIn: true,
    userUid: 'random_uid',
    userEmail: 'stranger@gmail.com',
    activeWorkspaceOwnerId: 'desi_muchads_hq',
    activeMembership: null,
    unlockedAdminMode: false,
    hasAdminSession: false,
  });
  assert.equal(pending.isAccessPending, true);
  assert.equal(pending.canEditOperations, false);

  const invited = resolveEffectiveWorkspacePermissions({
    isFirebaseSignedIn: true,
    userUid: 'emp_uid',
    userEmail: 'editor@desimuchads.in',
    activeWorkspaceOwnerId: 'desi_muchads_hq',
    activeMembership: {
      id: 'desi_muchads_hq__editor@desimuchads.in',
      ownerId: 'desi_muchads_hq',
      agencyName: 'Desi Muchads',
      memberEmail: 'editor@desimuchads.in',
      memberName: 'Editor',
      role: 'creative_media',
      assignedClientIds: [],
      allowedSections: ['home', 'crm'],
      status: 'active',
    },
    unlockedAdminMode: false,
    hasAdminSession: false,
  });
  assert.equal(invited.isAccessPending, false);
  assert.equal(invited.canEditOperations, true);
});

test('verifyFirebaseIdTokenWithCerts validates RS256 signed token and rejects unverified or expired tokens', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const signJwt = (payload: Record<string, unknown>) => {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'k1' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(`${header}.${body}`);
    signer.end();
    const sig = signer.sign(privateKey).toString('base64url');
    return `${header}.${body}.${sig}`;
  };

  const nowSec = 1_800_000_000;
  const validToken = signJwt({
    aud: 'xerotic-kit-c1w5c',
    iss: 'https://securetoken.google.com/xerotic-kit-c1w5c',
    sub: 'uid_owner_1',
    iat: nowSec - 10,
    exp: nowSec + 3600,
    email: 'owner@desimuchads.in',
    email_verified: true,
  });

  const verified = verifyFirebaseIdTokenWithCerts(validToken, {
    projectId: 'xerotic-kit-c1w5c',
    certs: { k1: publicKey },
    nowSec,
  });
  assert.ok(verified);
  assert.equal(verified?.uid, 'uid_owner_1');
  assert.equal(verified?.subject, 'owner@desimuchads.in');

  const unverifiedToken = signJwt({
    aud: 'xerotic-kit-c1w5c',
    iss: 'https://securetoken.google.com/xerotic-kit-c1w5c',
    sub: 'uid_unverified',
    iat: nowSec - 10,
    exp: nowSec + 3600,
    email: 'unverified@example.com',
    email_verified: false,
  });
  assert.equal(
    verifyFirebaseIdTokenWithCerts(unverifiedToken, {
      projectId: 'xerotic-kit-c1w5c',
      certs: { k1: publicKey },
      nowSec,
    }),
    null,
  );
});

test('getHealthResult exposes safe booleans only and zero secret values', () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'AIzaSuperSecretValueShouldNeverAppear';
  try {
    const res = getHealthResult();
    assert.equal(res.status, 200);
    assert.equal(res.body.serverOk, true);
    assert.equal(res.body.geminiConfigured, true);
    const json = JSON.stringify(res.body);
    assert.equal(json.includes('AIzaSuperSecretValueShouldNeverAppear'), false);
  } finally {
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
  }
});

test('CLIENT_VISIT_STATUSES defines Going to Visit, On Visit, and Visited Client options', () => {
  assert.deepEqual(
    CLIENT_VISIT_STATUSES.map((s) => s.value),
    ['going_to_visit', 'on_visit', 'visited_client'],
  );
  assert.deepEqual(
    CLIENT_VISIT_STATUSES.map((s) => s.label),
    ['Going to Visit', 'On Visit', 'Visited Client'],
  );
});
