import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Copy,
  Edit3,
  Pin,
  Plus,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import type { KnowledgeCategory, KnowledgeDoc } from '../types/erp';
import { KNOWLEDGE_CATEGORIES } from '../types/erp';

interface KnowledgeWikiViewProps {
  docs: KnowledgeDoc[];
  authorName: string;
  onAddDoc: (input: Omit<KnowledgeDoc, 'id' | 'ownerId'>) => void;
  onUpdateDoc: (id: string, patch: Partial<Omit<KnowledgeDoc, 'id' | 'ownerId'>>) => void;
  onDeleteDoc: (id: string) => void;
}

/**
 * Safe Markdown-lite renderer that parses headings, numbered lists, bullets, and **bold**
 * into pure React elements without ever using dangerouslySetInnerHTML.
 */
function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#14121E]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafePlaybookContent({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-2 text-sm leading-relaxed text-[#2C293B]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1.5" />;

        if (line.startsWith('## ')) {
          return (
            <h3
              key={idx}
              className="font-display text-base font-extrabold text-[#14121E] pt-3 border-b-2 border-[#14121E]/10 pb-1"
            >
              {renderInlineBold(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith('# ')) {
          return (
            <h2 key={idx} className="font-display text-lg font-extrabold text-[#7C3AED] pt-2">
              {renderInlineBold(line.slice(2))}
            </h2>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1">
              <span className="mt-2 h-2 w-2 rounded-full bg-[#FF5C35] shrink-0" />
              <span>{renderInlineBold(line.slice(2))}</span>
            </div>
          );
        }
        const numberedMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numberedMatch) {
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-[#14121E] bg-[#D7FF40] font-mono text-[11px] font-extrabold text-[#14121E] shrink-0 mt-0.5">
                {numberedMatch[1]}
              </span>
              <span>{renderInlineBold(numberedMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}

export function KnowledgeWikiView({
  docs,
  authorName,
  onAddDoc,
  onUpdateDoc,
  onDeleteDoc,
}: KnowledgeWikiViewProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | KnowledgeCategory>('ALL');
  const [selectedId, setSelectedId] = useState<string>(docs[0]?.id ?? '');
  const [editing, setEditing] = useState(false);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftCat, setDraftCat] = useState<KnowledgeCategory>('SOP');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftContent, setDraftContent] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...docs]
      .sort((a, b) => Number(b.pinned) - Number(a.pinned))
      .filter((d) => {
        if (catFilter !== 'ALL' && d.category !== catFilter) return false;
        if (!q) return true;
        return (
          d.title.toLowerCase().includes(q) ||
          d.summary.toLowerCase().includes(q) ||
          d.content.toLowerCase().includes(q)
        );
      });
  }, [docs, search, catFilter]);

  const activeDoc = docs.find((d) => d.id === selectedId) ?? filtered[0] ?? null;

  const startEdit = (doc: KnowledgeDoc) => {
    setDraftTitle(doc.title);
    setDraftCat(doc.category);
    setDraftSummary(doc.summary);
    setDraftContent(doc.content);
    setEditing(true);
  };

  const handleSaveEdit = () => {
    if (!activeDoc || !draftTitle.trim()) return;
    onUpdateDoc(activeDoc.id, {
      title: draftTitle.trim(),
      category: draftCat,
      summary: draftSummary.trim(),
      content: draftContent.trim(),
    });
    setEditing(false);
  };

  const handleNewPlaybook = () => {
    onAddDoc({
      title: 'New Agency Playbook',
      category: 'SOP',
      author: authorName || 'Agency Owner',
      summary: 'Standard operating procedure for client delivery.',
      content:
        '## Objective\nDocument repeatable agency execution steps.\n\n1. **Kickoff** — Align client goals and KPIs.\n2. **Production** — Deliver creative & tracking setup.\n3. **QA & Launch** — Run pre-flight checklist before go-live.',
      pinned: false,
    });
  };

  const handleDuplicate = (doc: KnowledgeDoc) => {
    onAddDoc({
      title: `${doc.title} (Copy)`,
      category: doc.category,
      author: authorName || doc.author,
      summary: doc.summary,
      content: doc.content,
      pinned: false,
    });
  };

  return (
    <div className="space-y-5">
      {/* Studio Header */}
      <div className="studio-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7C3AED]">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Studio Brain &amp; Agency SOPs</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14121E] mt-0.5">
            Knowledge Base &amp; Playbooks
          </h1>
          <p className="text-xs sm:text-sm text-[#5B586B] mt-1">
            Rich formatted SOPs, onboarding checklists, media buying frameworks, and sales scripts.
          </p>
        </div>

        <button
          type="button"
          onClick={handleNewPlaybook}
          className="studio-btn-primary px-4 py-2 text-xs self-start lg:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Playbook
        </button>
      </div>

      {/* Category Filter Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {(['ALL', ...KNOWLEDGE_CATEGORIES] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatFilter(cat)}
            className={`px-3 py-1.5 rounded-xl border-2 border-[#14121E] text-xs font-bold transition whitespace-nowrap ${
              catFilter === cat
                ? 'bg-[#14121E] text-[#D7FF40]'
                : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
            }`}
          >
            {cat === 'ALL' ? `All Playbooks (${docs.length})` : cat}
          </button>
        ))}
      </div>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Sidebar List */}
        <div className="lg:col-span-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5B586B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SOPs and playbooks..."
              className="studio-input w-full pl-9 pr-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
            {filtered.map((doc) => {
              const isSelected = activeDoc?.id === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(doc.id);
                    setEditing(false);
                  }}
                  className={`w-full text-left rounded-2xl border-2 border-[#14121E] p-3.5 transition ${
                    isSelected
                      ? 'bg-[#D7FF40] shadow-[3px_3px_0_#14121E]'
                      : 'bg-white hover:bg-[#FFFBF4]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#14121E] text-white">
                      {doc.category}
                    </span>
                    {doc.pinned && <Pin className="w-3.5 h-3.5 text-[#FF5C35] fill-[#FF5C35]" />}
                  </div>
                  <div className="font-display text-sm font-extrabold text-[#14121E] mt-2 leading-snug">
                    {doc.title}
                  </div>
                  <div className="text-xs text-[#5B586B] mt-1 line-clamp-2">{doc.summary}</div>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="studio-card-sm p-6 text-center text-xs text-[#5B586B]">
                No playbooks match your search.
              </div>
            )}
          </div>
        </div>

        {/* Right Reader / Editor */}
        <div className="lg:col-span-8">
          {activeDoc ? (
            <div className="studio-card p-6 space-y-5">
              {editing ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-[#14121E] mb-1">Title</label>
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        className="studio-input w-full px-3 py-2 text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#14121E] mb-1">
                        Category
                      </label>
                      <select
                        value={draftCat}
                        onChange={(e) => setDraftCat(e.target.value as KnowledgeCategory)}
                        className="studio-input w-full px-3 py-2 text-sm"
                      >
                        {KNOWLEDGE_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#14121E] mb-1">Summary</label>
                    <input
                      type="text"
                      value={draftSummary}
                      onChange={(e) => setDraftSummary(e.target.value)}
                      className="studio-input w-full px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#14121E] mb-1">
                      Playbook Body (supports ## Headings, 1. Steps, - Bullets, **Bold**)
                    </label>
                    <textarea
                      rows={12}
                      value={draftContent}
                      onChange={(e) => setDraftContent(e.target.value)}
                      className="studio-input w-full px-3 py-2 text-sm font-mono"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="studio-btn-outline px-4 py-2 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      className="studio-btn-primary px-5 py-2 text-xs"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Playbook
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#14121E]/15 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E]">
                          {activeDoc.category}
                        </span>
                        <span className="text-xs font-medium text-[#5B586B]">
                          By {activeDoc.author}
                        </span>
                      </div>
                      <h2 className="font-display text-2xl font-extrabold text-[#14121E] mt-2">
                        {activeDoc.title}
                      </h2>
                      <p className="text-sm text-[#5B586B] mt-1">{activeDoc.summary}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateDoc(activeDoc.id, { pinned: !activeDoc.pinned })}
                        title={activeDoc.pinned ? 'Unpin playbook' : 'Pin playbook'}
                        className={`px-2.5 py-1.5 text-xs ${
                          activeDoc.pinned ? 'studio-btn-pop' : 'studio-btn-outline'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                        {activeDoc.pinned ? 'Pinned' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(activeDoc)}
                        className="studio-btn-outline px-2.5 py-1.5 text-xs"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(activeDoc)}
                        className="studio-btn-primary px-3 py-1.5 text-xs"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDoc(activeDoc.id)}
                        aria-label={`Delete ${activeDoc.title}`}
                        className="p-2 text-[#5B586B] hover:text-[#E11D48]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <SafePlaybookContent content={activeDoc.content} />
                </>
              )}
            </div>
          ) : (
            <div className="studio-card p-10 text-center text-sm text-[#5B586B]">
              Select a playbook or create a new agency SOP.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
