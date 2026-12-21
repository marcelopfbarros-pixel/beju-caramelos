import { WhatsAppConversation } from '../types';
import { normalizePhoneKey } from './crmEngine';

export const DEFAULT_CHAT_CONTACT_TAGS = [
  'VIP',
  'Reclamação',
  'Pedido feito',
  'Cardápio enviado',
  'Retorno pendente',
] as const;

export const CHAT_CUSTOM_TAGS_CONFIG_KEY = 'crm_chat_custom_tags';
export const CHAT_CUSTOM_TAGS_STORAGE_KEY = 'juju_crm_chat_custom_tags';

export function normalizeTagKey(tag: string): string {
  return tag
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export const DEFAULT_CHAT_TAG_KEYS = new Set(DEFAULT_CHAT_CONTACT_TAGS.map(normalizeTagKey));

export function isDefaultChatTag(tag: string): boolean {
  return DEFAULT_CHAT_TAG_KEYS.has(normalizeTagKey(tag));
}

const CUSTOM_TAG_COLOR_PALETTE = [
  'bg-indigo-100 text-indigo-900 border-indigo-300',
  'bg-teal-100 text-teal-900 border-teal-300',
  'bg-orange-100 text-orange-900 border-orange-300',
  'bg-pink-100 text-pink-900 border-pink-300',
  'bg-cyan-100 text-cyan-900 border-cyan-300',
  'bg-lime-100 text-lime-900 border-lime-300',
] as const;

export function getChatTagColorClass(tag: string): string {
  const key = normalizeTagKey(tag);
  if (key === 'vip') return 'bg-amber-100 text-amber-900 border-amber-300';
  if (key === 'reclamacao') return 'bg-rose-100 text-rose-900 border-rose-300';
  if (key === 'pedido feito') return 'bg-emerald-100 text-emerald-900 border-emerald-300';
  if (key === 'cardapio enviado') return 'bg-sky-100 text-sky-900 border-sky-300';
  if (key === 'retorno pendente') return 'bg-violet-100 text-violet-900 border-violet-300';
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return CUSTOM_TAG_COLOR_PALETTE[hash % CUSTOM_TAG_COLOR_PALETTE.length];
}

export function expandBrPhoneKeys(phone?: string): string[] {
  const key = normalizePhoneKey(phone);
  if (!key) return [];
  if (/^55\d{2}[6-9]\d{7}$/.test(key)) {
    return [key, `${key.slice(0, 4)}9${key.slice(4)}`];
  }
  if (/^55\d{2}9[6-9]\d{7}$/.test(key)) {
    return [key, `${key.slice(0, 4)}${key.slice(5)}`];
  }
  return [key];
}

export interface ChatTagsLookup {
  byCustomerId: Map<string, string[]>;
  byPhoneKey: Map<string, string[]>;
}

function appendUniqueTags(targetMap: Map<string, string[]>, mapKey: string, tags: string[]) {
  if (!mapKey || tags.length === 0) return;
  const existing = targetMap.get(mapKey) || [];
  const seen = new Set(existing.map(normalizeTagKey));
  let merged: string[] | null = null;
  for (const raw of tags) {
    const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
    const norm = normalizeTagKey(cleaned);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    if (!merged) merged = [...existing];
    merged.push(cleaned);
  }
  if (merged) {
    targetMap.set(mapKey, merged);
  } else if (!targetMap.has(mapKey) && existing.length > 0) {
    targetMap.set(mapKey, existing);
  }
}

export function buildChatTagsLookup(conversations: WhatsAppConversation[]): ChatTagsLookup {
  const byCustomerId = new Map<string, string[]>();
  const byPhoneKey = new Map<string, string[]>();

  for (const conv of conversations) {
    const tags = conv.tags || [];
    if (tags.length === 0) continue;

    if (conv.clienteId) {
      appendUniqueTags(byCustomerId, conv.clienteId, tags);
    }
    const phoneKeys = new Set<string>([
      ...expandBrPhoneKeys(conv.clienteTelefone),
      ...expandBrPhoneKeys(conv.telefoneNormalizado),
    ]);
    for (const pk of phoneKeys) {
      appendUniqueTags(byPhoneKey, pk, tags);
    }
  }

  return { byCustomerId, byPhoneKey };
}

export function resolveContactChatTags(
  lookup: ChatTagsLookup,
  ref: { customerId?: string; phone?: string }
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const pushTags = (list?: string[]) => {
    if (!list) return;
    for (const tag of list) {
      const norm = normalizeTagKey(tag);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      result.push(tag);
    }
  };

  if (ref.customerId) {
    pushTags(lookup.byCustomerId.get(ref.customerId));
  }
  for (const pk of expandBrPhoneKeys(ref.phone)) {
    pushTags(lookup.byPhoneKey.get(pk));
  }

  return result;
}
