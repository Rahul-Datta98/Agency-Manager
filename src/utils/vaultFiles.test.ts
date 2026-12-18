import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterVisibleVaultFiles,
  normalizeVaultExternalUrl,
  validateVaultInlineFile,
} from './vaultFiles';
import type { VaultFile } from '../types/erp';

test('validateVaultInlineFile enforces 600 KB ceiling and supported formats', () => {
  assert.equal(validateVaultInlineFile({ name: 'contract.pdf', type: 'application/pdf', size: 120_000 }).ok, true);
  assert.equal(validateVaultInlineFile({ name: 'huge.pdf', type: 'application/pdf', size: 700_000 }).ok, false);
  assert.equal(validateVaultInlineFile({ name: 'script.exe', type: 'application/x-msdownload', size: 5000 }).ok, false);
});

test('normalizeVaultExternalUrl allows http/https and rejects javascript/data schemes', () => {
  assert.equal(normalizeVaultExternalUrl('https://drive.google.com/file/d/abc/view'), 'https://drive.google.com/file/d/abc/view');
  assert.equal(normalizeVaultExternalUrl('javascript:alert(1)'), null);
  assert.equal(normalizeVaultExternalUrl(''), null);
});

test('filterVisibleVaultFiles isolates owner_admin/KYC and client_shared scopes properly', () => {
  const sampleFiles: VaultFile[] = [
    {
      id: 'vf1',
      ownerId: 'o1',
      title: 'Team Playbook',
      category: 'General',
      storageType: 'url',
      externalUrl: 'https://example.com/1',
      fileName: '',
      mimeType: '',
      sizeBytes: 0,
      fileDataUrl: '',
      accessScope: 'team',
      clientId: '',
      clientName: '',
      employeeId: '',
      employeeEmail: '',
      uploadedBy: 'Owner',
      uploadedAt: '2026-12-17',
      notes: '',
    },
    {
      id: 'vf2',
      ownerId: 'o1',
      title: 'Priya PAN KYC',
      category: 'Employee KYC',
      storageType: 'inline',
      externalUrl: '',
      fileName: 'kyc.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 25000,
      fileDataUrl: 'data:application/pdf;base64,AAA',
      accessScope: 'owner_admin',
      clientId: '',
      clientName: '',
      employeeId: 'e1',
      employeeEmail: 'priya@desimuchads.in',
      uploadedBy: 'Owner',
      uploadedAt: '2026-12-17',
      notes: '',
    },
    {
      id: 'vf3',
      ownerId: 'o1',
      title: 'Client Brand Kit',
      category: 'Brand Guideline',
      storageType: 'url',
      externalUrl: 'https://example.com/kit',
      fileName: '',
      mimeType: '',
      sizeBytes: 0,
      fileDataUrl: '',
      accessScope: 'client_shared',
      clientId: 'cli_a',
      clientName: 'Brand A',
      employeeId: '',
      employeeEmail: '',
      uploadedBy: 'Owner',
      uploadedAt: '2026-12-17',
      notes: '',
    },
  ];

  // Admin sees all 3
  assert.equal(
    filterVisibleVaultFiles({ files: sampleFiles, isAdminViewer: true, isInternalStaff: true, userEmail: 'owner@x.com' }).length,
    3,
  );
  // Employee Priya sees team + her own KYC + client_shared
  assert.equal(
    filterVisibleVaultFiles({ files: sampleFiles, isAdminViewer: false, isInternalStaff: true, userEmail: 'priya@desimuchads.in' }).length,
    3,
  );
  // Another employee cannot see Priya's KYC
  assert.deepEqual(
    filterVisibleVaultFiles({ files: sampleFiles, isAdminViewer: false, isInternalStaff: true, userEmail: 'rohan@desimuchads.in' }).map((f) => f.id),
    ['vf1', 'vf3'],
  );
  // Client A sees only vf3
  assert.deepEqual(
    filterVisibleVaultFiles({ files: sampleFiles, isAdminViewer: false, isInternalStaff: false, userEmail: 'c@branda.com', assignedClientIds: ['cli_a'] }).map((f) => f.id),
    ['vf3'],
  );
});
