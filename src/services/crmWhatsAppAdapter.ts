import { normalizePhoneForWhatsApp } from './whatsappAutomationService';
import { formatCurrencyBR } from '../components/CurrencyInput';

export type WhatsAppTransportMode = 'MANUAL_WA_ME' | 'CLOUD_API';

export interface CrmMessageVars {
  cliente?: string;
  ultimoProduto?: string;
  totalGasto?: number;
  qtdPedidos?: number;
  linkCardapio?: string;
  unidade?: string;
  dataEspecial?: string;
}

export function buildTrackedCardapioUrl(campaignCode: string, unitId?: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://juju-delivery-app.netlify.app';
  const params = new URLSearchParams();
  params.set('cardapio', '1');
  if (campaignCode.trim()) {
    params.set('campanha', campaignCode.trim().toUpperCase());
  }
  if (unitId && unitId !== 'TODAS') {
    params.set('unidade', unitId);
  }
  return `${origin}/?${params.toString()}`;
}

export function renderCrmTemplate(template: string, vars: CrmMessageVars): string {
  const fullName = (vars.cliente || 'Cliente').trim();
  const firstName = fullName.split(/\s+/)[0] || 'Cliente';
  const totalFormatted = `R$ ${formatCurrencyBR(vars.totalGasto || 0)}`;
  const linkCardapio = vars.linkCardapio || buildTrackedCardapioUrl('CRM');

  return String(template || '')
    .replace(/\{cliente\}/g, fullName)
    .replace(/\{primeiro_nome\}/g, firstName)
    .replace(/\{ultimo_produto\}/g, vars.ultimoProduto || 'nossas delícias')
    .replace(/\{total_gasto\}/g, totalFormatted)
    .replace(/\{qtd_pedidos\}/g, String(vars.qtdPedidos ?? 1))
    .replace(/\{link_cardapio\}/g, linkCardapio)
    .replace(/\{unidade\}/g, vars.unidade || 'Beju Caramelos')
    .replace(/\{data_especial\}/g, vars.dataEspecial || 'Sua data especial')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function dispatchCrmMessage(params: {
  phone: string;
  message: string;
  mode?: WhatsAppTransportMode;
}): { openedUrl: string; mode: WhatsAppTransportMode } {
  const mode = params.mode || 'MANUAL_WA_ME';
  const cleanPhone = normalizePhoneForWhatsApp(params.phone);
  const url = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(params.message)}`
    : `https://wa.me/?text=${encodeURIComponent(params.message)}`;

  if (mode === 'MANUAL_WA_ME' && typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  return { openedUrl: url, mode };
}
