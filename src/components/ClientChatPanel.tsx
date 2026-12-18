import React, { useMemo, useState } from 'react';
import { MessageSquare, Send, ShieldCheck, Trash2, User } from 'lucide-react';
import type { ClientMessage, ClientMessageSenderRole } from '../types/erp';

interface ClientChatPanelProps {
  clientId: string;
  clientName: string;
  agencyName: string;
  messages: ClientMessage[];
  viewerRole: ClientMessageSenderRole;
  viewerName: string;
  canDelete?: boolean;
  onSendMessage: (clientId: string, clientName: string, message: string) => Promise<void>;
  onDeleteMessage?: (msgId: string) => Promise<void>;
}

function formatMessageTime(iso: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 16);
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function ClientChatPanel({
  clientId,
  clientName,
  agencyName,
  messages,
  viewerRole,
  viewerName,
  canDelete = false,
  onSendMessage,
  onDeleteMessage,
}: ClientChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const threadMessages = useMemo(
    () =>
      messages
        .filter((m) => m.clientId === clientId)
        .sort((a, b) => (a.sentAtIso || '').localeCompare(b.sentAtIso || '')),
    [messages, clientId],
  );

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || sending) return;
    setSending(true);
    try {
      await onSendMessage(clientId, clientName, cleaned);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label={`Direct client chat with ${clientName}`}
      className="studio-card overflow-hidden"
    >
      <div className="p-4 border-b-2 border-[#14121E] bg-[#14121E] text-white flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#D7FF40] shrink-0" />
            <h2 className="font-display text-base font-extrabold text-white truncate">
              Direct Client Chat · {clientName}
            </h2>
          </div>
          <p className="text-[11px] text-white/75 mt-0.5">
            Dedicated thread between {clientName} and {agencyName}. Strictly separate from internal team Discussions.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md border border-[#D7FF40]/60 bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#D7FF40] shrink-0">
          {threadMessages.length} msg{threadMessages.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="bg-[#FAF7F0] p-3.5 sm:p-4 max-h-80 overflow-y-auto space-y-2.5">
        {threadMessages.length === 0 ? (
          <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-white p-6 text-center text-xs text-[#5B586B]">
            No messages yet in this client thread. Start the conversation below to share approvals, feedback, or questions.
          </div>
        ) : (
          threadMessages.map((msg) => {
            const isAgency = msg.senderRole === 'agency';
            const isSelf = msg.senderRole === viewerRole;
            return (
              <div
                key={msg.id}
                className={`flex ${isSelf ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[75%] rounded-2xl border-2 border-[#14121E] px-3.5 py-2.5 shadow-[2px_2px_0_#14121E] ${
                    isAgency
                      ? isSelf
                        ? 'bg-[#14121E] text-white'
                        : 'bg-white text-[#14121E]'
                      : isSelf
                        ? 'bg-[#D7FF40] text-[#14121E]'
                        : 'bg-[#EDE9FE] text-[#14121E]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isAgency ? (
                        <ShieldCheck
                          className={`w-3 h-3 shrink-0 ${isSelf ? 'text-[#D7FF40]' : 'text-[#6D28D9]'}`}
                        />
                      ) : (
                        <User className="w-3 h-3 shrink-0 text-[#14121E]" />
                      )}
                      <span className="text-[11px] font-extrabold truncate">
                        {msg.senderName}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider shrink-0 ${
                          isAgency
                            ? isSelf
                              ? 'bg-[#D7FF40] text-[#14121E]'
                              : 'bg-[#14121E] text-[#D7FF40]'
                            : 'bg-white text-[#14121E] border border-[#14121E]/30'
                        }`}
                      >
                        {isAgency ? 'Agency Team' : 'Client'}
                      </span>
                    </div>
                    {canDelete && onDeleteMessage && (
                      <button
                        type="button"
                        onClick={() => void onDeleteMessage(msg.id)}
                        aria-label="Delete message"
                        className={`opacity-70 hover:opacity-100 p-0.5 rounded shrink-0 ${
                          isSelf && isAgency ? 'text-white hover:text-[#FF7A59]' : 'text-[#5B586B] hover:text-[#DC2626]'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">
                    {msg.message}
                  </p>
                  <div
                    className={`mt-1 text-[10px] font-mono ${
                      isSelf && isAgency ? 'text-white/60' : 'text-[#5B586B]'
                    }`}
                  >
                    {formatMessageTime(msg.sentAtIso)}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 sm:p-3.5 border-t-2 border-[#14121E] bg-white flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
      >
        <input
          type="text"
          value={draft}
          maxLength={1200}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Write a message as ${viewerName || (viewerRole === 'client' ? clientName : agencyName)}...`}
          aria-label="Client chat message"
          className="studio-input flex-1 min-h-[42px] text-xs"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          className="studio-btn-primary px-4 py-2 text-xs min-h-[42px] justify-center disabled:opacity-50 shrink-0"
        >
          <Send className="w-3.5 h-3.5 text-[#D7FF40]" />
          {sending ? 'Sending...' : 'Send Message'}
        </button>
      </form>
    </section>
  );
}
