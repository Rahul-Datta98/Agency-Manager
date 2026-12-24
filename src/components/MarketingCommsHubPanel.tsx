import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Copy,
  Mail,
  MessageCircle,
  MessageSquare,
  PhoneCall,
  Send,
  SmilePlus,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  Client,
  CommsAudience,
  CommsBroadcast,
  CommsChannel,
  LeadContact,
  NpsSurveyResponse,
} from '../types/erp';
import {
  buildNpsWhatsAppInviteUrl,
  buildPersonalizedTemplate,
  sanitizeCommsBroadcast,
  sanitizeNpsSurvey,
} from '../utils/dailyFocusAndViews';
import { startActiveCallSession } from '../utils/callTimerUtils';

const LEGACY_COMMS_KEY = 'dm_marketing_comms_v1_';

function loadLegacyComms(ownerId: string): {
  broadcasts: Array<Partial<CommsBroadcast>>;
  surveys: Array<Partial<NpsSurveyResponse>>;
} {
  try {
    const raw = window.localStorage.getItem(`${LEGACY_COMMS_KEY}${ownerId}`);
    if (!raw) return { broadcasts: [], surveys: [] };
    const parsed = JSON.parse(raw);
    return {
      broadcasts: Array.isArray(parsed.broadcasts) ? parsed.broadcasts : [],
      surveys: Array.isArray(parsed.surveys) ? parsed.surveys : [],
    };
  } catch {
    return { broadcasts: [], surveys: [] };
  }
}

interface MarketingCommsHubPanelProps {
  ownerId: string;
  agencyName?: string;
  currentUserName: string;
  canDelete: boolean;
  clients: Client[];
  leads: LeadContact[];
  broadcasts: CommsBroadcast[];
  surveys: NpsSurveyResponse[];
  onCreateBroadcast: (item: CommsBroadcast) => Promise<void>;
  onUpdateBroadcast: (id: string, patch: Partial<CommsBroadcast>) => Promise<void>;
  onDeleteBroadcast: (id: string) => Promise<void>;
  onCreateSurvey: (item: NpsSurveyResponse) => Promise<void>;
  onDeleteSurvey: (id: string) => Promise<void>;
}

const STATUS_TINT: Record<CommsBroadcast['status'], string> = {
  draft: 'bg-[#F5F2EB] text-[#5B586B]',
  queued: 'bg-[#FEF3C7] text-[#92400E]',
  sent: 'bg-[#CCFBF1] text-[#0F766E]',
};

export function MarketingCommsHubPanel({
  ownerId,
  agencyName = 'Desi Muchads',
  currentUserName,
  canDelete,
  clients,
  leads,
  broadcasts,
  surveys,
  onCreateBroadcast,
  onUpdateBroadcast,
  onDeleteBroadcast,
  onCreateSurvey,
  onDeleteSurvey,
}: MarketingCommsHubPanelProps) {
  const [channel, setChannel] = useState<CommsChannel>('WhatsApp');
  const [audience, setAudience] = useState<CommsAudience>('Active Clients');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState(
    'Hi {{name}}, we just opened our festive Reels + Ads sprint slot at {{agency}}. Reply YES for the quick rate card!',
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savingBc, setSavingBc] = useState(false);

  const [surveyClient, setSurveyClient] = useState('');
  const [surveyScore, setSurveyScore] = useState(9);
  const [surveyNote, setSurveyNote] = useState('');
  const [voipPhone, setVoipPhone] = useState('');
  const [migrating, setMigrating] = useState(false);

  const [legacyCount, setLegacyCount] = useState(() => {
    const l = loadLegacyComms(ownerId);
    return l.broadcasts.length + l.surveys.length;
  });

  const recipients = useMemo(() => {
    if (audience === 'Active Clients') {
      return clients
        .filter((c) => c.status === 'active' || c.status === 'onboarding')
        .map((c) => ({
          name: c.contactName || c.name,
          email: c.contactEmail,
          phone: c.contactPhone || '',
        }));
    }
    if (audience === 'Follow-Up Due') {
      return leads
        .filter((l) => l.status === 'follow_up' || l.status === 'qualified')
        .map((l) => ({
          name: l.contactPerson || l.businessName,
          email: l.email,
          phone: l.phone,
        }));
    }
    return leads.map((l) => ({
      name: l.contactPerson || l.businessName,
      email: l.email,
      phone: l.phone,
    }));
  }, [audience, clients, leads]);

  const npsScore = useMemo(() => {
    if (surveys.length === 0) return null;
    const promoters = surveys.filter((s) => s.score >= 9).length;
    const detractors = surveys.filter((s) => s.score <= 6).length;
    return Math.round(((promoters - detractors) / surveys.length) * 100);
  }, [surveys]);

  const selectedSurveyClientPhone = useMemo(() => {
    const match = clients.find(
      (c) => c.name.trim().toLowerCase() === surveyClient.trim().toLowerCase(),
    );
    return match?.contactPhone || '';
  }, [clients, surveyClient]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleMigrateLegacy = async () => {
    const legacy = loadLegacyComms(ownerId);
    if (legacy.broadcasts.length === 0 && legacy.surveys.length === 0) return;
    setMigrating(true);
    try {
      for (const b of legacy.broadcasts) {
        if (!b.body) continue;
        await onCreateBroadcast(
          sanitizeCommsBroadcast(
            {
              ...b,
              body: String(b.body),
              status: 'sent',
              sentAtIso: b.sentAtIso || (b as { createdAt?: string }).createdAt || new Date().toISOString().slice(0, 10),
            },
            ownerId,
            currentUserName,
          ),
        );
      }
      for (const s of legacy.surveys) {
        if (!s.clientName) continue;
        await onCreateSurvey(
          sanitizeNpsSurvey(
            {
              ...s,
              clientName: String(s.clientName),
              score: Number(s.score) || 8,
              submittedAtIso:
                s.submittedAtIso ||
                (s as { submittedAt?: string }).submittedAt ||
                new Date().toISOString().slice(0, 10),
            },
            ownerId,
            currentUserName,
          ),
        );
      }
      window.localStorage.removeItem(`${LEGACY_COMMS_KEY}${ownerId}`);
      setLegacyCount(0);
    } finally {
      setMigrating(false);
    }
  };

  const handleSaveBroadcast = async (status: CommsBroadcast['status'] = 'draft') => {
    if (!body.trim()) return;
    setSavingBc(true);
    try {
      const record = sanitizeCommsBroadcast(
        {
          channel,
          audience,
          subject: subject.trim() || `${channel} Campaign`,
          body: body.trim(),
          recipientCount: recipients.length,
          status,
          sentBy: currentUserName,
          sentAtIso: new Date().toISOString().slice(0, 10),
        },
        ownerId,
        currentUserName,
      );
      await onCreateBroadcast(record);
      setSubject('');
    } finally {
      setSavingBc(false);
    }
  };

  const handleLogSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!surveyClient.trim()) return;
    const record = sanitizeNpsSurvey(
      {
        clientName: surveyClient.trim(),
        score: surveyScore,
        feedback: surveyNote.trim(),
        submittedBy: currentUserName,
        submittedAtIso: new Date().toISOString().slice(0, 10),
      },
      ownerId,
      currentUserName,
    );
    await onCreateSurvey(record);
    setSurveyClient('');
    setSurveyNote('');
    setSurveyScore(9);
  };

  const waRecipients = recipients.filter((r) => r.phone.replace(/\D/g, '').length >= 8).slice(0, 6);
  const firstPhoneDigits = recipients.find((r) => r.phone)?.phone.replace(/\D/g, '') || '';
  const allEmails = recipients.map((r) => r.email).filter(Boolean).join(',');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#14121E]/25 bg-[#CCFBF1] px-2.5 py-1 text-[11px] font-bold text-[#0F766E]">
          <Cloud className="w-3.5 h-3.5" />
          Live Firestore Sync · Free One-Tap WhatsApp, Email &amp; Dial Bridges
        </span>
        {legacyCount > 0 && (
          <button
            type="button"
            disabled={migrating}
            onClick={() => void handleMigrateLegacy()}
            className="studio-btn-outline px-3 py-1.5 text-xs disabled:opacity-60"
          >
            <Upload className="w-3.5 h-3.5" />
            {migrating ? 'Syncing...' : `Sync ${legacyCount} Local Record(s)`}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Email / SMS / WhatsApp Broadcast Composer & Delivery Log */}
        <section className="studio-card p-5 space-y-3">
          <div>
            <h2 className="font-display text-base font-extrabold text-[#14121E] flex items-center gap-2">
              <Send className="w-4 h-4 text-[#7C3AED]" />
              Email / SMS / WhatsApp Broadcasts
            </h2>
            <p className="text-xs text-[#5B586B] mt-0.5">
              Personalize with <code>{'{{name}}'}</code> &amp; <code>{'{{agency}}'}</code>, send via free one-tap links, and track delivery status across all 80 users.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as CommsChannel)}
              className="studio-input text-xs"
            >
              <option value="WhatsApp">WhatsApp</option>
              <option value="Email">Email</option>
              <option value="SMS">SMS</option>
            </select>
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as CommsAudience)}
              className="studio-input text-xs"
            >
              <option value="Active Clients">
                Active Clients ({clients.filter((c) => c.status === 'active' || c.status === 'onboarding').length})
              </option>
              <option value="Follow-Up Due">Follow-Up Due Leads</option>
              <option value="All Leads">All Leads ({leads.length})</option>
            </select>
          </div>

          {channel === 'Email' && (
            <input
              type="text"
              placeholder="Email Subject Line"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="studio-input text-xs"
            />
          )}

          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="studio-input text-xs"
            placeholder="Write campaign message..."
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#5B586B]">
              Matched: <strong className="text-[#14121E]">{recipients.length}</strong> contacts
            </span>
            <div className="flex flex-wrap gap-1.5">
              {channel === 'Email' && allEmails && (
                <a
                  href={`mailto:?bcc=${encodeURIComponent(allEmails)}&subject=${encodeURIComponent(subject || `Update from ${agencyName}`)}&body=${encodeURIComponent(buildPersonalizedTemplate(body, 'Team', agencyName))}`}
                  onClick={() => void handleSaveBroadcast('sent')}
                  className="studio-btn-outline px-2.5 py-1.5 text-[11px]"
                >
                  <Mail className="w-3 h-3" /> Send Mail BCC
                </a>
              )}
              {channel === 'SMS' && firstPhoneDigits && (
                <a
                  href={`sms:${firstPhoneDigits}?body=${encodeURIComponent(buildPersonalizedTemplate(body, 'there', agencyName))}`}
                  onClick={() => void handleSaveBroadcast('sent')}
                  className="studio-btn-outline px-2.5 py-1.5 text-[11px]"
                >
                  <MessageSquare className="w-3 h-3" /> Launch SMS
                </a>
              )}
              <button
                type="button"
                onClick={() => void copyText('bc', buildPersonalizedTemplate(body, 'there', agencyName))}
                className="studio-btn-outline px-2.5 py-1.5 text-[11px]"
              >
                <Copy className="w-3 h-3" /> {copiedKey === 'bc' ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                disabled={savingBc}
                onClick={() => void handleSaveBroadcast('queued')}
                className="studio-btn-primary px-3 py-1.5 text-[11px] disabled:opacity-60"
              >
                {savingBc ? 'Saving...' : 'Queue & Log'}
              </button>
            </div>
          </div>

          {/* One-Tap Personalized WhatsApp Quick Queue */}
          {channel === 'WhatsApp' && waRecipients.length > 0 && (
            <div className="rounded-xl border border-[#14121E]/15 bg-[#F5F2EB] p-3 space-y-2">
              <div className="text-[11px] font-extrabold text-[#14121E] flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-[#0F766E]" />
                One-Tap Personalized WhatsApp Launch ({waRecipients.length} ready)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {waRecipients.map((r, idx) => {
                  const digits = r.phone.replace(/\D/g, '');
                  const norm = digits.length === 10 ? `91${digits}` : digits;
                  const personalized = buildPersonalizedTemplate(body, r.name, agencyName);
                  return (
                    <a
                      key={`${r.name}-${idx}`}
                      href={`https://wa.me/${norm}?text=${encodeURIComponent(personalized)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F766E] hover:bg-[#CCFBF1]"
                    >
                      <MessageCircle className="w-3 h-3" />
                      {r.name.slice(0, 18)}
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          {/* Shared Delivery Log */}
          {broadcasts.length > 0 && (
            <div className="pt-2 border-t border-[#14121E]/15 space-y-1.5 max-h-48 overflow-y-auto">
              <div className="text-[11px] font-extrabold text-[#5B586B] uppercase tracking-wider">
                Shared Campaign &amp; Delivery Log ({broadcasts.length})
              </div>
              {broadcasts.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#F5F2EB] px-2.5 py-1.5 text-xs">
                  <div className="min-w-0">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold mr-1.5 ${STATUS_TINT[b.status]}`}>
                      {b.status}
                    </span>
                    <span className="font-bold text-[#6D28D9]">{b.channel}</span> ·{' '}
                    <span className="font-semibold text-[#14121E] truncate">{b.subject}</span>
                    <span className="text-[#5B586B]"> ({b.recipientCount} · {b.sentBy || 'Team'} · {b.sentAtIso})</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {b.status !== 'sent' && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateBroadcast(b.id, {
                            status: 'sent',
                            sentBy: currentUserName,
                            sentAtIso: new Date().toISOString().slice(0, 10),
                          })
                        }
                        className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold bg-[#CCFBF1] text-[#0F766E] hover:brightness-95"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Sent
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`Delete campaign ${b.subject}`}
                        onClick={() => void onDeleteBroadcast(b.id)}
                        className="p-1 text-[#9F1239] hover:bg-[#FFE4E6] rounded"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Client Pulse Surveys (NPS) & Quick VoIP Dialer */}
        <section className="space-y-4">
          <div className="studio-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#14121E] flex items-center gap-2">
                  <SmilePlus className="w-4 h-4 text-[#0F766E]" />
                  Client Pulse Surveys &amp; NPS
                </h2>
                <p className="text-xs text-[#5B586B]">Send 1-tap WhatsApp pulse checks &amp; track retention risk live.</p>
              </div>
              {npsScore !== null && (
                <div className="rounded-xl bg-[#D7FF40] px-3 py-1.5 text-center border border-[#14121E]">
                  <div className="text-[10px] font-bold uppercase text-[#14121E]">NPS</div>
                  <div className="font-mono text-lg font-extrabold text-[#14121E] leading-none">
                    {npsScore > 0 ? `+${npsScore}` : npsScore}
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={(e) => void handleLogSurvey(e)} className="space-y-2">
              <div className="flex gap-2">
                <input
                  required
                  list="survey-clients"
                  placeholder="Client Name"
                  value={surveyClient}
                  onChange={(e) => setSurveyClient(e.target.value)}
                  className="studio-input text-xs flex-1"
                />
                <datalist id="survey-clients">
                  {clients.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
                <select
                  aria-label="NPS score"
                  value={surveyScore}
                  onChange={(e) => setSurveyScore(Number(e.target.value))}
                  className="studio-input text-xs w-24 font-mono font-bold"
                >
                  {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>{n}/10</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  placeholder="Client feedback quote..."
                  value={surveyNote}
                  onChange={(e) => setSurveyNote(e.target.value)}
                  className="studio-input text-xs flex-1 min-w-[160px]"
                />
                <a
                  href={buildNpsWhatsAppInviteUrl(selectedSurveyClientPhone, surveyClient || 'there', agencyName)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="studio-btn-outline px-2.5 py-1.5 text-xs"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-[#0F766E]" /> Ask on WA
                </a>
                <button type="submit" className="studio-btn-pop px-3 py-1.5 text-xs">Log</button>
              </div>
            </form>

            {surveys.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
                {surveys.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#F5F2EB] px-2.5 py-1.5 text-xs">
                    <div className="min-w-0">
                      <span
                        className={`font-mono font-extrabold mr-1.5 ${
                          s.score >= 9 ? 'text-[#0F766E]' : s.score <= 6 ? 'text-[#9F1239]' : 'text-[#92400E]'
                        }`}
                      >
                        {s.score}/10
                      </span>
                      <strong className="text-[#14121E]">{s.clientName}</strong>
                      {s.feedback && <span className="text-[#5B586B]"> — {s.feedback}</span>}
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`Delete survey ${s.clientName}`}
                        onClick={() => void onDeleteSurvey(s.id)}
                        className="p-1 text-[#9F1239] hover:bg-[#FFE4E6] rounded shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick VoIP Dialer Bridge */}
          <div className="studio-card p-5 space-y-2.5">
            <h2 className="font-display text-sm font-extrabold text-[#14121E] flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-[#6D28D9]" />
              VoIP Click-to-Dial Bridge
            </h2>
            <p className="text-xs text-[#5B586B]">
              Dial any number via your desktop/mobile VoIP softphone, SIM, or WhatsApp Voice.
            </p>
            <div className="flex gap-2">
              <input
                type="tel"
                value={voipPhone}
                onChange={(e) => setVoipPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="studio-input text-xs flex-1 font-mono"
              />
              {(() => {
                const dialDigits = voipPhone.replace(/[^\d+]/g, '');
                const waRaw = voipPhone.replace(/\D/g, '');
                const waNorm = waRaw.length === 10 ? `91${waRaw}` : waRaw;
                const hasNumber = waRaw.length >= 7;
                return (
                  <>
                    <a
                      href={hasNumber ? `tel:${dialDigits}` : undefined}
                      aria-disabled={!hasNumber}
                      data-call-business={voipPhone}
                      onClick={(e) => {
                        if (!hasNumber) {
                          e.preventDefault();
                          return;
                        }
                        startActiveCallSession({
                          businessName: voipPhone.trim(),
                          contactName: '',
                          phone: voipPhone.trim(),
                          source: 'comms_hub',
                        });
                      }}
                      className={`studio-btn-primary px-3 py-2 text-xs ${!hasNumber ? 'opacity-50 pointer-events-none' : ''}`}
                    >
                      <PhoneCall className="w-3.5 h-3.5" /> Dial
                    </a>
                    <a
                      href={hasNumber ? `https://wa.me/${waNorm}` : undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-disabled={!hasNumber}
                      onClick={(e) => {
                        if (!hasNumber) e.preventDefault();
                      }}
                      className={`studio-btn-outline px-3 py-2 text-xs ${!hasNumber ? 'opacity-50 pointer-events-none' : ''}`}
                    >
                      WA
                    </a>
                  </>
                );
              })()}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
