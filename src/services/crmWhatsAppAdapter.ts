import { buildWhatsAppUrl, openWhatsAppUrl } from './whatsappAutomationService';
import { formatCurrencyBR } from '../components/CurrencyInput';
import { SupabaseService } from './supabaseService';
import { DEFAULT_CRM_WHATSAPP_CONFIG } from '../utils/crmEngine';
import {
  CrmPlaybookTriggerType,
  CrmWhatsAppCloudConfig,
  MetaTemplateCategory,
  MetaTemplateMapping,
  WhatsAppTransportMode,
} from '../types';

export type { WhatsAppTransportMode };

export interface CrmMessageVars {
  cliente?: string;
  ultimoProduto?: string;
  totalGasto?: number;
  qtdPedidos?: number;
  linkCardapio?: string;
  unidade?: string;
  enderecoUnidade?: string;
  dataEntrega?: string;
  dataEspecial?: string;
}

const PUBLIC_CARDAPIO_BASE_URL = 'https://juju-delivery-app.netlify.app';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function buildTrackedCardapioUrl(campaignCode: string, unitCode?: string): string {
  const isLocalHost =
    typeof window === 'undefined' ||
    !window.location?.origin ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  const origin = isLocalHost ? PUBLIC_CARDAPIO_BASE_URL : window.location.origin;

  const params = new URLSearchParams();
  params.set('cardapio', '1');
  if (campaignCode.trim()) {
    params.set('campanha', campaignCode.trim().toUpperCase());
  }
  const cleanUnit = (unitCode || '').trim();
  if (cleanUnit && cleanUnit !== 'TODAS' && !UUID_RE.test(cleanUnit)) {
    params.set('unidade', cleanUnit);
  }
  return `${origin}/?${params.toString()}`;
}

export function renderCrmTemplate(template: string, vars: CrmMessageVars): string {
  const fullName = (vars.cliente || 'Cliente').trim();
  const firstName = fullName.split(/\s+/)[0] || 'Cliente';
  const totalFormatted = `R$ ${formatCurrencyBR(vars.totalGasto || 0)}`;
  const linkCardapio = vars.linkCardapio || buildTrackedCardapioUrl('CRM');

  return String(template || '')
    .replace(/\{\s*cliente\s*\}/gi, fullName)
    .replace(/\{\s*primeiro_nome\s*\}/gi, firstName)
    .replace(/\{\s*ultimo_produto\s*\}/gi, vars.ultimoProduto || 'nossas delícias')
    .replace(/\{\s*total_gasto\s*\}/gi, totalFormatted)
    .replace(/\{\s*qtd_pedidos\s*\}/gi, String(vars.qtdPedidos ?? 1))
    .replace(/\{\s*link_cardapio\s*\}/gi, linkCardapio)
    .replace(/\{\s*unidade\s*\}/gi, vars.unidade || 'Beju Caramelos')
    .replace(/\{\s*endereco_unidade\s*\}/gi, vars.enderecoUnidade || '')
    .replace(/\{\s*data_entrega\s*\}/gi, vars.dataEntrega || 'a combinar')
    .replace(/\{\s*data_especial\s*\}/gi, vars.dataEspecial || 'Sua data especial')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function dispatchCrmMessage(params: {
  phone: string;
  message: string;
  mode?: WhatsAppTransportMode;
}): { openedUrl: string; mode: WhatsAppTransportMode } {
  const mode = params.mode || 'MANUAL_WA_ME';
  const url =
    mode === 'MANUAL_WA_ME'
      ? openWhatsAppUrl(params.phone, params.message)
      : buildWhatsAppUrl(params.phone, params.message);

  return { openedUrl: url, mode };
}

export function resolveMetaTemplateForTrigger(
  triggerType: CrmPlaybookTriggerType | 'PROSPECCAO',
  config?: CrmWhatsAppCloudConfig
): { key: string; mapping: MetaTemplateMapping } {
  const templates = config?.metaTemplates || DEFAULT_CRM_WHATSAPP_CONFIG.metaTemplates;
  let key = 'reativacao';
  if (triggerType === 'ANTES_ENTREGA') key = 'pre_entrega';
  else if (triggerType === 'POS_ENTREGA') key = 'pos_entrega';
  else if (triggerType === 'ANIVERSARIO') key = 'aniversario';
  else if (triggerType === 'PROSPECCAO') key = 'prospeccao_inicial';

  const mapping =
    templates[key] ||
    DEFAULT_CRM_WHATSAPP_CONFIG.metaTemplates[key] ||
    DEFAULT_CRM_WHATSAPP_CONFIG.metaTemplates.reativacao;
  return { key, mapping };
}

export function buildMetaTemplateBodyParams(
  mapping: MetaTemplateMapping,
  vars: CrmMessageVars
): string[] {
  const fullName = (vars.cliente || 'Cliente').trim();
  const firstName = fullName.split(/\s+/)[0] || 'Cliente';
  const linkCardapio = vars.linkCardapio || buildTrackedCardapioUrl('CRM');
  const map: Record<string, string> = {
    primeiro_nome: firstName,
    cliente: fullName,
    ultimo_produto: vars.ultimoProduto || 'nossas delícias',
    data_entrega: vars.dataEntrega || 'a combinar',
    unidade: vars.unidade || 'Beju Caramelos',
    endereco_unidade: vars.enderecoUnidade || '',
    link_cardapio: linkCardapio,
    data_especial: vars.dataEspecial || 'Sua data especial',
    qtd_pedidos: String(vars.qtdPedidos ?? 1),
    total_gasto: `R$ ${formatCurrencyBR(vars.totalGasto || 0)}`,
  };
  return (mapping.params || []).map(token => map[token] ?? '');
}

export interface AsyncCrmDispatchResult {
  ok: boolean;
  mode: WhatsAppTransportMode;
  openedUrl?: string;
  conversaId?: string;
  wamid?: string | null;
  code?: string;
  message?: string;
  used?: number;
  limit?: number;
}

export async function dispatchCrmMessageAsync(params: {
  phone: string;
  message: string;
  mode?: WhatsAppTransportMode;
  unidadeId?: string | null;
  clienteId?: string | null;
  leadId?: string | null;
  conversaId?: string | null;
  campanhaCodigo?: string | null;
  preferFreeText?: boolean;
  templateName?: string;
  templateLanguage?: string;
  templateCategory?: MetaTemplateCategory;
  templateParams?: string[];
  headerMediaUrl?: string;
  headerMediaType?: 'image' | 'document';
}): Promise<AsyncCrmDispatchResult> {
  const mode = params.mode || 'MANUAL_WA_ME';
  if (mode !== 'CLOUD_API' || !SupabaseService.isConfigured()) {
    const openedUrl = openWhatsAppUrl(params.phone, params.message);
    return { ok: true, mode: 'MANUAL_WA_ME', openedUrl };
  }

  if (params.preferFreeText && !params.templateName) {
    const res = await SupabaseService.invokeWhatsAppSend({
      action: 'send_text',
      phone: params.phone,
      message: params.message,
      unidadeId: params.unidadeId || null,
      clienteId: params.clienteId || null,
      leadId: params.leadId || null,
      conversaId: params.conversaId || null,
      campanhaCodigo: params.campanhaCodigo || null,
    });
    return {
      ok: Boolean(res.ok),
      mode: 'CLOUD_API',
      conversaId: res.conversaId,
      wamid: res.wamid,
      code: res.code,
      message: res.message,
    };
  }

  if (params.templateName) {
    const res = await SupabaseService.invokeWhatsAppSend({
      action: 'send_template',
      phone: params.phone,
      unidadeId: params.unidadeId || null,
      clienteId: params.clienteId || null,
      leadId: params.leadId || null,
      conversaId: params.conversaId || null,
      campanhaCodigo: params.campanhaCodigo || null,
      templateName: params.templateName,
      languageCode: params.templateLanguage || 'pt_BR',
      category: params.templateCategory || 'UTILITY',
      bodyParams: params.templateParams || [],
      renderedPreview: params.message,
      headerMediaUrl: params.headerMediaUrl,
      headerMediaType: params.headerMediaType,
    });
    return {
      ok: Boolean(res.ok),
      mode: 'CLOUD_API',
      conversaId: res.conversaId,
      wamid: res.wamid,
      code: res.code,
      message: res.message,
      used: res.used,
      limit: res.limit,
    };
  }

  const res = await SupabaseService.invokeWhatsAppSend({
    action: 'send_text',
    phone: params.phone,
    message: params.message,
    unidadeId: params.unidadeId || null,
    clienteId: params.clienteId || null,
    leadId: params.leadId || null,
    conversaId: params.conversaId || null,
    campanhaCodigo: params.campanhaCodigo || null,
  });
  return {
    ok: Boolean(res.ok),
    mode: 'CLOUD_API',
    conversaId: res.conversaId,
    wamid: res.wamid,
    code: res.code,
    message: res.message,
  };
}
