import type { LeadContact } from '../types/erp';

const ACTIVE_LEAD_STATUSES = new Set(['new', 'contacted', 'follow_up', 'qualified']);

export interface BalancedLeadAssignmentResult {
  updates: Array<{ lead: LeadContact; assignedTo: string }>;
  countsByRep: Record<string, number>;
}

export function countUnassignedLeads(leads: LeadContact[]): number {
  return leads.filter(
    (lead) => !lead.generatedBy.trim() && ACTIVE_LEAD_STATUSES.has(lead.status),
  ).length;
}

/**
 * Assigns every unassigned active lead to the sales rep with the lowest active lead count
 * in the pool (round-robin load balancing). Never overwrites leads already assigned.
 */
export function assignUnassignedLeadsBalanced(
  leads: LeadContact[],
  rawRepPool: string[],
): BalancedLeadAssignmentResult {
  const repPool = Array.from(
    new Set(rawRepPool.map((name) => name.trim()).filter(Boolean)),
  );
  if (repPool.length === 0) {
    return { updates: [], countsByRep: {} };
  }

  const loadByRep = new Map<string, number>();
  const normalizedPool = new Map<string, string>();
  for (const rep of repPool) {
    loadByRep.set(rep, 0);
    normalizedPool.set(rep.toLowerCase(), rep);
  }

  for (const lead of leads) {
    if (!ACTIVE_LEAD_STATUSES.has(lead.status)) continue;
    const owner = lead.generatedBy.trim();
    if (!owner) continue;
    const canonical = normalizedPool.get(owner.toLowerCase());
    if (canonical) {
      loadByRep.set(canonical, (loadByRep.get(canonical) ?? 0) + 1);
    }
  }

  const updates: Array<{ lead: LeadContact; assignedTo: string }> = [];
  for (const lead of leads) {
    if (!ACTIVE_LEAD_STATUSES.has(lead.status)) continue;
    if (lead.generatedBy.trim()) continue;

    // Pick rep with minimum active count (preserve pool order on ties)
    let chosenRep = repPool[0];
    let minLoad = loadByRep.get(chosenRep) ?? 0;
    for (let i = 1; i < repPool.length; i += 1) {
      const candidate = repPool[i];
      const count = loadByRep.get(candidate) ?? 0;
      if (count < minLoad) {
        minLoad = count;
        chosenRep = candidate;
      }
    }

    updates.push({ lead, assignedTo: chosenRep });
    loadByRep.set(chosenRep, minLoad + 1);
  }

  const countsByRep: Record<string, number> = {};
  for (const u of updates) {
    countsByRep[u.assignedTo] = (countsByRep[u.assignedTo] ?? 0) + 1;
  }

  return { updates, countsByRep };
}

export function buildWhatsappMessageUrl(phone: string, message: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits || digits.length < 8) return null;

  let waNumber = digits;
  if (/^[6-9]\d{9}$/.test(digits)) {
    waNumber = `91${digits}`;
  } else if (/^0[6-9]\d{9}$/.test(digits)) {
    waNumber = `91${digits.slice(1)}`;
  }

  const cleanMsg = String(message || '').trim().slice(0, 1200);
  if (!cleanMsg) {
    return `https://wa.me/${waNumber}`;
  }
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(cleanMsg)}`;
}

export interface LeadScoreItem {
  leadId: string;
  score: number;
  tier: 'hot' | 'warm' | 'cold';
  urgencyReason: string;
  recommendedPitch: string;
}

export function mergeAiScoreIntoLeadUpdate(
  lead: LeadContact,
  scoreItem: LeadScoreItem,
): LeadContact {
  const tag = `[AI ${scoreItem.tier.toUpperCase()} ${scoreItem.score}/100] ${scoreItem.urgencyReason}`.trim();
  const strippedPrev = (lead.notes || '')
    .replace(/\[AI (?:HOT|WARM|COLD) \d{1,3}\/100\][^\n]*\n?/g, '')
    .trim();
  const combinedNotes = [tag, strippedPrev].filter(Boolean).join('\n').slice(0, 1000);
  const nextPitch = (scoreItem.recommendedPitch || lead.pitchAngle || '').trim().slice(0, 600);

  return {
    ...lead,
    pitchAngle: nextPitch,
    notes: combinedNotes,
  };
}
