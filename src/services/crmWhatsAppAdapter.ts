import { buildWhatsAppUrl, openWhatsAppUrl } from './whatsappAutomationService';
import { formatCurrencyBR } from '../components/CurrencyInput';

export type WhatsAppTransportMode = 'MANUAL_WA_ME' | 'CLOUD_API';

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
