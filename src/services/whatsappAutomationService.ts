import { DeliveryFeeZone, Order, OrderStatus, Product, StoreUnit } from '../types';
import { resolveCoordinates, haversineKm } from './routeOptimizerService';
import { formatDeliveryTimeRange } from '../utils/deliveryTimeRange';
import { formatCurrencyBR } from '../components/CurrencyInput';
import {
  getEffectivePaymentStatus,
  getOrderPaidAmount,
  getOrderRemainingAmount
} from '../utils/paymentStatus';
import { extractOrderTxid, generatePixBrCode } from '../utils/pixBrCode';
import { matchDeliveryFeeZone } from '../utils/deliveryFeeZones';

export type WhatsAppOpenMode = 'APP' | 'WEB';

export interface WhatsAppAutomationSettings {
  openMode: WhatsAppOpenMode;
  autoPromptOnStatusChange: boolean;
  includeTrackingLink: boolean;
  enableDynamicPixQrCode: boolean;
  deliveryFeeMode: 'DISTANCIA' | 'BAIRRO';
  apiEnabled: boolean;
  apiProvider: 'WEBHOOK' | 'EVOLUTION' | 'ZAPI';
  apiEndpointUrl: string;
  apiToken: string;
  defaultDeliveryFee: number;
  baseFeeMaxKm: number;
  baseFeeAmount: number;
  extraFeePerKm: number;
  maxDeliveryRadiusKm: number;
  summaryTemplate: string;
  pixInstructionText: string;
  routeTemplate: string;
  templates: Record<OrderStatus, string>;
}

export interface WhatsAppTemplatesConfig {
  autoPromptOnStatusChange?: boolean;
  summaryTemplate?: string;
  pixInstructionText?: string;
  routeTemplate?: string;
  templates?: Partial<Record<OrderStatus, string>>;
}

export interface PublicCheckoutOptions {
  includeTrackingLink: boolean;
  enableDynamicPixQrCode: boolean;
  deliveryFeeMode: 'DISTANCIA' | 'BAIRRO';
  defaultDeliveryFee: number;
  baseFeeMaxKm: number;
  baseFeeAmount: number;
  extraFeePerKm: number;
  maxDeliveryRadiusKm: number;
}

export const PUBLIC_CHECKOUT_OPTIONS_CONFIG_KEY = 'public_checkout_options';
export const WHATSAPP_TEMPLATES_CONFIG_KEY = 'whatsapp_templates';
export const WA_SETTINGS_UPDATED_EVENT = 'juju:wa-settings-updated';

export const DEFAULT_PIX_INSTRUCTION_TEXT = 'Envie o comprovante por aqui para confirmação!';

export const DEFAULT_ORDER_SUMMARY_TEMPLATE =
  '🍰 *Beju Caramelos*\nOlá, *{cliente}*! Confirmamos o seu pedido:\n\n*Pedido:* {pedido}\n*Data/Horário:* {horario}\n{modalidade_linha}\n\n*Itens Solicitados:*\n{itens}\n\n{resumo_financeiro}\n{pix}\n{rastreio}\n{observacoes}\nObrigado por escolher a Beju Caramelos! ✨';

export const DEFAULT_ROUTE_WHATSAPP_TEMPLATE =
  '🚚 *ROTA DE ENTREGAS - BEJU CARAMELOS*\n📍 *Partida ({unidade}):* {partida}\n📦 *Paradas ({qtd_paradas}):*\n{paradas}\n\n🗺️ *Link da Rota Mais Rápida (Google Maps):*\n{link_rota}';

const STORAGE_KEY = 'juju_whatsapp_automation_settings';

export const DEFAULT_WHATSAPP_TEMPLATES: Record<OrderStatus, string> = {
  PENDENTE:
    '🍰 *Beju Caramelos*\nOlá, *{cliente}*! Recebemos o seu pedido *{pedido}*.\n\n*Itens:*\n{itens}\n\n*Modalidade:* {modalidade}\n*Data/Horário:* {horario}\n*Total:* R$ {total} ({pagamento})\n{pix}\nEm instantes confirmaremos o seu pedido! ✨',
  CONFIRMADO:
    '✅ *Pedido Confirmado — Beju Caramelos*\nOlá, *{cliente}*! Seu pedido *{pedido}* foi confirmado com sucesso!\n\n*Itens:*\n{itens}\n\n*Modalidade:* {modalidade}\n*Previsão:* {horario}\n*Total:* R$ {total} ({pagamento})\n{pix}\nObrigado pela preferência! 💖',
  EM_PRODUCAO:
    '👩‍🍳 *Em Produção — Beju Caramelos*\nOlá, *{cliente}*! Seu pedido *{pedido}* já está sendo preparado com todo carinho pelo nosso ateliê! 🍰✨\n\n*Previsão de entrega/retirada:* {horario}\n*Total:* R$ {total} ({pagamento})\n{pix}',
  PRONTO:
    '🎁 *Pedido Pronto — Beju Caramelos*\nOlá, *{cliente}*! Seu pedido *{pedido}* já está prontinho!\n\n*Modalidade:* {modalidade}\n*Unidade:* {unidade}\n{endereco}\n*Total:* R$ {total} ({pagamento})\n{pix}',
  EM_ROTA:
    '🛵 *Saiu para Entrega — Beju Caramelos*\nOlá, *{cliente}*! Seu pedido *{pedido}* acabou de sair para entrega a partir da unidade *{unidade}*!\n\n*Endereço de destino:* {endereco}\n*Total:* R$ {total} ({pagamento})\n{pix}\nPrepare-se para receber suas delícias! 🍰✨',
  ENTREGUE:
    '🎉 *Pedido Entregue — Beju Caramelos*\nOlá, *{cliente}*! Consta que o seu pedido *{pedido}* foi entregue.\nEsperamos que você ame cada detalhe! Muito obrigado por escolher a Beju Caramelos! 💕',
  CANCELADO:
    '⚠️ *Atualização de Pedido — Beju Caramelos*\nOlá, *{cliente}*. Informamos que o pedido *{pedido}* foi cancelado. Caso tenha qualquer dúvida, estamos à disposição por aqui.'
};

export const DEFAULT_AUTOMATION_SETTINGS: WhatsAppAutomationSettings = {
  openMode: 'APP',
  autoPromptOnStatusChange: true,
  includeTrackingLink: false,
  enableDynamicPixQrCode: false,
  deliveryFeeMode: 'DISTANCIA',
  apiEnabled: false,
  apiProvider: 'WEBHOOK',
  apiEndpointUrl: '',
  apiToken: '',
  defaultDeliveryFee: 18.0,
  baseFeeMaxKm: 15,
  baseFeeAmount: 18.0,
  extraFeePerKm: 2.0,
  maxDeliveryRadiusKm: 25,
  summaryTemplate: DEFAULT_ORDER_SUMMARY_TEMPLATE,
  pixInstructionText: DEFAULT_PIX_INSTRUCTION_TEXT,
  routeTemplate: DEFAULT_ROUTE_WHATSAPP_TEMPLATE,
  templates: { ...DEFAULT_WHATSAPP_TEMPLATES }
};

export function getWhatsAppAutomationSettings(): WhatsAppAutomationSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AUTOMATION_SETTINGS;
    const parsed = JSON.parse(raw);
    const mergedTemplates: Record<OrderStatus, string> = {
      ...DEFAULT_WHATSAPP_TEMPLATES,
      ...(parsed.templates || {})
    };
    (Object.keys(mergedTemplates) as OrderStatus[]).forEach(k => {
      mergedTemplates[k] = mergedTemplates[k]
        .replace(/JuJu Delivery/gi, 'Beju Caramelos')
        .replace(/JuJu/gi, 'Beju Caramelos');
    });
    (['PENDENTE', 'CONFIRMADO'] as const).forEach(st => {
      if (mergedTemplates[st] && !mergedTemplates[st].includes('{pix}')) {
        if (mergedTemplates[st].includes('*Total:* R$ {total}')) {
          mergedTemplates[st] = mergedTemplates[st].includes('({pagamento})')
            ? mergedTemplates[st].replace('*Total:* R$ {total} ({pagamento})', '*Total:* R$ {total} ({pagamento})\n{pix}')
            : mergedTemplates[st].replace('*Total:* R$ {total}', '*Total:* R$ {total} ({pagamento})\n{pix}');
        } else {
          mergedTemplates[st] = `${mergedTemplates[st]}\n{pix}`;
        }
      }
    });
    const rawSummary =
      typeof parsed.summaryTemplate === 'string' && parsed.summaryTemplate.trim()
        ? parsed.summaryTemplate
        : DEFAULT_ORDER_SUMMARY_TEMPLATE;
    const rawRoute =
      typeof parsed.routeTemplate === 'string' && parsed.routeTemplate.trim()
        ? parsed.routeTemplate
        : DEFAULT_ROUTE_WHATSAPP_TEMPLATE;
    return {
      ...DEFAULT_AUTOMATION_SETTINGS,
      ...parsed,
      openMode: parsed.openMode === 'WEB' ? 'WEB' : 'APP',
      includeTrackingLink: Boolean(parsed.includeTrackingLink),
      enableDynamicPixQrCode: Boolean(parsed.enableDynamicPixQrCode),
      deliveryFeeMode: parsed.deliveryFeeMode === 'BAIRRO' ? 'BAIRRO' : 'DISTANCIA',
      baseFeeMaxKm: typeof parsed.baseFeeMaxKm === 'number' ? parsed.baseFeeMaxKm : 15,
      baseFeeAmount: typeof parsed.baseFeeAmount === 'number' ? parsed.baseFeeAmount : 18.0,
      defaultDeliveryFee:
        typeof parsed.baseFeeMaxKm === 'number' && typeof parsed.defaultDeliveryFee === 'number'
          ? parsed.defaultDeliveryFee
          : 18.0,
      summaryTemplate: rawSummary
        .replace(/JuJu Delivery/gi, 'Beju Caramelos')
        .replace(/JuJu/gi, 'Beju Caramelos'),
      pixInstructionText:
        typeof parsed.pixInstructionText === 'string'
          ? parsed.pixInstructionText
          : DEFAULT_PIX_INSTRUCTION_TEXT,
      routeTemplate: rawRoute
        .replace(/JuJu Delivery/gi, 'Beju Caramelos')
        .replace(/JuJu/gi, 'Beju Caramelos'),
      templates: mergedTemplates
    };
  } catch {
    return DEFAULT_AUTOMATION_SETTINGS;
  }
}

export function saveWhatsAppAutomationSettings(settings: WhatsAppAutomationSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(WA_SETTINGS_UPDATED_EVENT, { detail: settings }));
    }
  } catch (err) {
    console.error('Erro ao salvar configurações de automação WhatsApp:', err);
  }
}

export function extractPublicCheckoutOptions(
  settings: WhatsAppAutomationSettings
): PublicCheckoutOptions {
  return {
    includeTrackingLink: Boolean(settings.includeTrackingLink),
    enableDynamicPixQrCode: Boolean(settings.enableDynamicPixQrCode),
    deliveryFeeMode: settings.deliveryFeeMode === 'BAIRRO' ? 'BAIRRO' : 'DISTANCIA',
    defaultDeliveryFee: Number(settings.defaultDeliveryFee ?? 18.0),
    baseFeeMaxKm: Number(settings.baseFeeMaxKm ?? 15),
    baseFeeAmount: Number(settings.baseFeeAmount ?? 18.0),
    extraFeePerKm: Number(settings.extraFeePerKm ?? 2.0),
    maxDeliveryRadiusKm: Number(settings.maxDeliveryRadiusKm ?? 25),
  };
}

export function applyPublicCheckoutOptionsToLocalSettings(
  opts?: Partial<PublicCheckoutOptions> | null
): WhatsAppAutomationSettings {
  const current = getWhatsAppAutomationSettings();
  if (!opts || typeof opts !== 'object') return current;
  const merged: WhatsAppAutomationSettings = {
    ...current,
    ...(typeof opts.includeTrackingLink === 'boolean'
      ? { includeTrackingLink: opts.includeTrackingLink }
      : {}),
    ...(typeof opts.enableDynamicPixQrCode === 'boolean'
      ? { enableDynamicPixQrCode: opts.enableDynamicPixQrCode }
      : {}),
    ...(opts.deliveryFeeMode === 'BAIRRO' || opts.deliveryFeeMode === 'DISTANCIA'
      ? { deliveryFeeMode: opts.deliveryFeeMode }
      : {}),
    ...(typeof opts.defaultDeliveryFee === 'number'
      ? { defaultDeliveryFee: opts.defaultDeliveryFee }
      : {}),
    ...(typeof opts.baseFeeMaxKm === 'number' ? { baseFeeMaxKm: opts.baseFeeMaxKm } : {}),
    ...(typeof opts.baseFeeAmount === 'number' ? { baseFeeAmount: opts.baseFeeAmount } : {}),
    ...(typeof opts.extraFeePerKm === 'number' ? { extraFeePerKm: opts.extraFeePerKm } : {}),
    ...(typeof opts.maxDeliveryRadiusKm === 'number'
      ? { maxDeliveryRadiusKm: opts.maxDeliveryRadiusKm }
      : {}),
  };
  saveWhatsAppAutomationSettings(merged);
  return merged;
}

export function extractWhatsAppTemplatesConfig(
  settings: WhatsAppAutomationSettings
): WhatsAppTemplatesConfig {
  return {
    autoPromptOnStatusChange: Boolean(settings.autoPromptOnStatusChange),
    summaryTemplate: settings.summaryTemplate || DEFAULT_ORDER_SUMMARY_TEMPLATE,
    pixInstructionText:
      typeof settings.pixInstructionText === 'string'
        ? settings.pixInstructionText
        : DEFAULT_PIX_INSTRUCTION_TEXT,
    routeTemplate: settings.routeTemplate || DEFAULT_ROUTE_WHATSAPP_TEMPLATE,
    templates: { ...DEFAULT_WHATSAPP_TEMPLATES, ...(settings.templates || {}) },
  };
}

export function applyWhatsAppTemplatesConfigToLocalSettings(
  cfg?: Partial<WhatsAppTemplatesConfig> | null
): WhatsAppAutomationSettings {
  const current = getWhatsAppAutomationSettings();
  if (!cfg || typeof cfg !== 'object') return current;
  const merged: WhatsAppAutomationSettings = {
    ...current,
    ...(typeof cfg.autoPromptOnStatusChange === 'boolean'
      ? { autoPromptOnStatusChange: cfg.autoPromptOnStatusChange }
      : {}),
    ...(typeof cfg.summaryTemplate === 'string' && cfg.summaryTemplate.trim()
      ? { summaryTemplate: cfg.summaryTemplate }
      : {}),
    ...(typeof cfg.pixInstructionText === 'string'
      ? { pixInstructionText: cfg.pixInstructionText }
      : {}),
    ...(typeof cfg.routeTemplate === 'string' && cfg.routeTemplate.trim()
      ? { routeTemplate: cfg.routeTemplate }
      : {}),
    ...(cfg.templates && typeof cfg.templates === 'object'
      ? { templates: { ...current.templates, ...cfg.templates } }
      : {}),
  };
  saveWhatsAppAutomationSettings(merged);
  return merged;
}

export function normalizePhoneForWhatsApp(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function resolveOrderUnit(order: Partial<Order>, units: StoreUnit[]): StoreUnit | undefined {
  const preferredId =
    order.tipoEntrega === 'RETIRADA'
      ? order.unidadeRetiradaId || order.unidadeOrigemId
      : order.unidadeOrigemId;

  return (
    (preferredId ? units.find(u => u.id === preferredId) : undefined) ||
    (order.unidadeOrigemId ? units.find(u => u.id === order.unidadeOrigemId) : undefined) ||
    units[0]
  );
}

export function formatUnitAddress(unit?: StoreUnit): string {
  if (!unit) return '';
  const addr = (unit.endereco || '').trim();
  const city = (unit.cidade || '').trim();
  if (!addr) return city;
  if (!city) return addr;
  return addr.toLowerCase().includes(city.toLowerCase()) ? addr : `${addr} - ${city}`;
}

export function isPixPaymentPending(order: Partial<Order>): boolean {
  if (order.status === 'CANCELADO' || order.status === 'ENTREGUE') return false;
  if ((Number(order.valorTotal) || 0) <= 0.009) return false;
  const method = (order.formaPagamento || '').trim().toLowerCase();
  return method === 'pix' && getEffectivePaymentStatus(order) !== 'PAGO';
}

export function resolveOrderPixKey(order: Partial<Order>, units: StoreUnit[]): string {
  const originUnit = order.unidadeOrigemId ? units.find(u => u.id === order.unidadeOrigemId) : undefined;
  const pickupUnit = resolveOrderUnit(order, units) || originUnit;
  const firstActiveWithPix = units.find(u => u.ativo && (u.chavePix || '').trim());
  const firstAnyWithPix = units.find(u => (u.chavePix || '').trim());

  return (
    (originUnit?.chavePix || '').trim() ||
    (pickupUnit?.chavePix || '').trim() ||
    (firstActiveWithPix?.chavePix || '').trim() ||
    (firstAnyWithPix?.chavePix || '').trim() ||
    'financeiro@bejucaramelos.com.br'
  );
}

export function buildOrderTrackingUrl(trackingToken?: string): string {
  const token = String(trackingToken || '').trim();
  if (!token) return '';
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://juju-delivery-app.netlify.app';
  return `${origin}/?pedido=${encodeURIComponent(token)}`;
}

export function buildOrderPixBrCode(order: Partial<Order>, units: StoreUnit[]): string {
  if (!isPixPaymentPending(order)) return '';
  const resolvedPixKey = resolveOrderPixKey(order, units);
  const pickupUnit = resolveOrderUnit(order, units);
  const remainingAmt = getOrderRemainingAmount(order);
  return generatePixBrCode({
    pixKey: resolvedPixKey,
    amount: remainingAmt > 0 ? remainingAmt : undefined,
    merchantName: 'BEJU CARAMELOS',
    merchantCity: pickupUnit?.cidade || 'SALVADOR',
    txid: extractOrderTxid(order.numeroPedido),
  });
}

export function buildOrderPixBlock(
  order: Partial<Order>,
  units: StoreUnit[],
  customSettings?: WhatsAppAutomationSettings
): string {
  if (!isPixPaymentPending(order)) return '';
  const settings = customSettings || getWhatsAppAutomationSettings();
  const resolvedPixKey = resolveOrderPixKey(order, units);
  const payStatus = getEffectivePaymentStatus(order);
  const remainingAmt = getOrderRemainingAmount(order);
  const remainingNote =
    payStatus === 'SINAL' && remainingAmt > 0
      ? ` (Restante: R$ ${formatCurrencyBR(remainingAmt)})`
      : '';
  const brCode = settings.enableDynamicPixQrCode ? buildOrderPixBrCode(order, units) : '';
  const copyPastePart = brCode ? `\n*PIX Copia e Cola:*\n${brCode}` : '';
  const instruction = (settings.pixInstructionText ?? DEFAULT_PIX_INSTRUCTION_TEXT).trim();
  return `*Chave PIX:* ${resolvedPixKey}${remainingNote}${copyPastePart}${instruction ? `\n_${instruction}_` : ''}`;
}

export function formatOrderSummaryMessage(
  order: Partial<Order> | undefined,
  products: Product[],
  units: StoreUnit[],
  customSettings?: WhatsAppAutomationSettings
): string {
  if (!order) return 'Nenhum pedido selecionado.';
  const settings = customSettings || getWhatsAppAutomationSettings();
  const template = (settings.summaryTemplate || DEFAULT_ORDER_SUMMARY_TEMPLATE).trim() || DEFAULT_ORDER_SUMMARY_TEMPLATE;

  const prodMap = new Map(products.map(p => [p.id, p]));
  const originUnit = units.find(u => u.id === order.unidadeOrigemId) || units[0];
  const pickupUnit = resolveOrderUnit(order, units) || originUnit;
  const pickupAddress = formatUnitAddress(pickupUnit);

  const effectiveSubtotal =
    (order.itens || []).reduce((acc, i) => acc + i.subtotal, 0) || order.valorSubtotal || 0;
  const effectiveTaxa = order.tipoEntrega === 'RETIRADA' ? 0 : order.taxaEntrega || 0;
  const effectiveDesconto = order.bonificado ? effectiveSubtotal : (order.desconto || 0);
  const effectiveTotal = Math.max(0, effectiveSubtotal + effectiveTaxa - effectiveDesconto);
  const normalizedOrder: Partial<Order> = {
    ...order,
    valorSubtotal: effectiveSubtotal,
    taxaEntrega: effectiveTaxa,
    desconto: effectiveDesconto,
    valorTotal: effectiveTotal,
  };
  const isBonif = Boolean(order.bonificado);
  const isPureBonif = isBonif && effectiveTotal <= 0.009;

  const itensList = (order.itens || [])
    .map(i => {
      const desc = prodMap.get(i.produtoId)?.descricao || 'Produto';
      if (isPureBonif) return `• ${i.quantidade}x ${desc}`;
      if (isBonif) return `• ${i.quantidade}x ${desc} (Cortesia)`;
      return `• ${i.quantidade}x ${desc} (R$ ${formatCurrencyBR(i.subtotal)})`;
    })
    .join('\n');

  const normalizedMethod = (order.formaPagamento || 'pix').trim().toLowerCase();
  const paymentLabel =
    {
      pix: 'PIX',
      debito: 'Cartão de Débito',
      credito: 'Cartão de Crédito',
      dinheiro: 'Dinheiro',
    }[normalizedMethod] ||
    order.formaPagamento ||
    'PIX';

  const payStatus = getEffectivePaymentStatus(normalizedOrder);
  const remainingAmt = getOrderRemainingAmount(normalizedOrder);
  const paymentStatusNote =
    payStatus === 'PAGO'
      ? ' • [PAGO]'
      : payStatus === 'SINAL'
      ? ` • [Sinal pago: R$ ${formatCurrencyBR(getOrderPaidAmount(normalizedOrder))} | Restante: R$ ${formatCurrencyBR(remainingAmt)}]`
      : '';

  const deliveryAddress = `${order.enderecoEntrega || 'Endereço informado'}${
    order.detalheEntrega ? ` • ${order.detalheEntrega}` : ''
  }`;
  const isDelivery = order.tipoEntrega === 'DELIVERY';
  const modalidadeText = isDelivery
    ? `Entrega (${deliveryAddress})`
    : `Retirada no Balcão (${pickupUnit?.nome || 'Loja'})`;
  const modalidadeLine = isDelivery
    ? `*Modalidade:* ${modalidadeText}`
    : `*Modalidade:* ${modalidadeText}${pickupAddress ? `\n*Endereço de Coleta:* ${pickupAddress}` : ''}`;

  const pixBlock = isPureBonif
    ? ''
    : buildOrderPixBlock(
        { ...normalizedOrder, formaPagamento: order.formaPagamento || 'pix' },
        units,
        settings
      );
  const trackingUrl =
    settings.includeTrackingLink && order.status !== 'CANCELADO'
      ? buildOrderTrackingUrl(order.trackingToken)
      : '';

  const totalsAndPaymentBlock = isPureBonif
    ? `🎁 *Cortesia / Bonificação*`
    : isBonif
    ? `🎁 *Produtos:* Cortesia / Bonificação
*Taxa de Entrega:* R$ ${formatCurrencyBR(effectiveTaxa)}
*TOTAL A PAGAR:* R$ ${formatCurrencyBR(effectiveTotal)}

*Forma de Pagamento (Frete):* ${paymentLabel}${paymentStatusNote}${order.trocoPara ? ` (Troco para R$ ${formatCurrencyBR(order.trocoPara)})` : ''}`
    : `*Subtotal:* R$ ${formatCurrencyBR(effectiveSubtotal)}
${isDelivery || effectiveTaxa > 0 ? `*Taxa de Entrega:* R$ ${formatCurrencyBR(effectiveTaxa)}\n` : ''}${effectiveDesconto > 0 ? `*Desconto:* -R$ ${formatCurrencyBR(effectiveDesconto)}\n` : ''}*TOTAL A PAGAR:* R$ ${formatCurrencyBR(effectiveTotal)}

*Forma de Pagamento:* ${paymentLabel}${paymentStatusNote}${order.trocoPara ? ` (Troco para R$ ${formatCurrencyBR(order.trocoPara)})` : ''}`;

  const horarioText = order.dataHoraEntrega
    ? formatDeliveryTimeRange(order.dataHoraEntrega, order.dataHoraEntregaFim, {
        tipoEntrega: order.tipoEntrega,
        turnoEntrega: isDelivery ? order.turnoEntrega : undefined,
      })
    : 'A combinar';

  const resolvedAddress = isDelivery ? deliveryAddress : pickupAddress;
  const rastreioLine = trackingUrl ? `*Acompanhe seu pedido:* ${trackingUrl}` : '';
  const obsLine = order.observacoes ? `*Obs:* ${order.observacoes}` : '';

  return template
    .replace(/\{cliente\}/g, order.clienteNome || 'Cliente')
    .replace(/\{pedido\}/g, order.numeroPedido || '')
    .replace(/\{horario\}/g, horarioText)
    .replace(/\{modalidade_linha\}/g, modalidadeLine)
    .replace(/\{modalidade\}/g, modalidadeText)
    .replace(/\{endereco\}/g, resolvedAddress)
    .replace(/\{unidade\}/g, pickupUnit?.nome || originUnit?.nome || 'Beju Caramelos')
    .replace(/\{itens\}/g, itensList || '—')
    .replace(/\{resumo_financeiro\}/g, totalsAndPaymentBlock)
    .replace(/\{subtotal\}/g, formatCurrencyBR(effectiveSubtotal))
    .replace(/\{taxa_entrega\}/g, formatCurrencyBR(effectiveTaxa))
    .replace(/\{desconto\}/g, formatCurrencyBR(effectiveDesconto))
    .replace(/\{total\}/g, formatCurrencyBR(effectiveTotal))
    .replace(/\{pagamento\}/g, isPureBonif ? 'Cortesia / Bonificação' : `${paymentLabel}${paymentStatusNote}`)
    .replace(/\{pix\}/g, pixBlock)
    .replace(/\{rastreio\}/g, rastreioLine)
    .replace(/\{observacoes\}/g, obsLine)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatRouteWhatsAppMessage(
  params: {
    unitName: string;
    originAddress: string;
    stopsCount: number;
    stopsText: string;
    routeUrl: string;
    routeTitleSuffix?: string;
  },
  customSettings?: WhatsAppAutomationSettings
): string {
  const settings = customSettings || getWhatsAppAutomationSettings();
  let template = (settings.routeTemplate || DEFAULT_ROUTE_WHATSAPP_TEMPLATE).trim() || DEFAULT_ROUTE_WHATSAPP_TEMPLATE;
  if (params.routeTitleSuffix) {
    if (/ROTA DE ENTREGAS/i.test(template)) {
      template = template.replace(/ROTA DE ENTREGAS/i, `${params.routeTitleSuffix} — ENTREGAS`);
    } else {
      template = `🚚 *${params.routeTitleSuffix}*\n${template}`;
    }
  }
  return template
    .replace(/\{unidade\}/g, params.unitName || 'Unidade')
    .replace(/\{partida\}/g, params.originAddress || '')
    .replace(/\{qtd_paradas\}/g, String(params.stopsCount))
    .replace(/\{paradas\}/g, params.stopsText || '')
    .replace(/\{link_rota\}/g, params.routeUrl || '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatStatusNotificationMessage(
  order: Order,
  status: OrderStatus,
  products: Product[],
  units: StoreUnit[],
  customSettings?: WhatsAppAutomationSettings
): string {
  const settings = customSettings || getWhatsAppAutomationSettings();
  const template = settings.templates[status] || DEFAULT_WHATSAPP_TEMPLATES[status];
  const prodMap = new Map(products.map(p => [p.id, p]));
  const originUnit = units.find(u => u.id === order.unidadeOrigemId) || units[0];
  const pickupUnit = resolveOrderUnit(order, units) || originUnit;
  const activeUnit = status === 'EM_ROTA' ? originUnit || pickupUnit : pickupUnit;

  const isBonif = Boolean(order.bonificado);
  const isPureBonif = isBonif && (Number(order.valorTotal) || 0) <= 0.009;

  const itensText = (order.itens || [])
    .map(i => {
      const desc = prodMap.get(i.produtoId)?.descricao || 'Produto';
      if (isPureBonif) return `• ${i.quantidade}x ${desc}`;
      if (isBonif) return `• ${i.quantidade}x ${desc} (Cortesia)`;
      return `• ${i.quantidade}x ${desc} (R$ ${formatCurrencyBR(i.subtotal)})`;
    })
    .join('\n');

  const normalizedMethod = (order.formaPagamento || 'pix').trim().toLowerCase();
  const paymentLabel = {
    pix: 'PIX',
    debito: 'Cartão de Débito',
    credito: 'Cartão de Crédito',
    dinheiro: 'Dinheiro'
  }[normalizedMethod] || order.formaPagamento;

  const payStatus = getEffectivePaymentStatus(order);
  const remainingAmt = getOrderRemainingAmount(order);
  const paymentStatusNote =
    payStatus === 'PAGO'
      ? ' • [PAGO]'
      : payStatus === 'SINAL'
      ? ` • [Sinal pago: R$ ${formatCurrencyBR(getOrderPaidAmount(order))} | Restante: R$ ${formatCurrencyBR(remainingAmt)}]`
      : '';
  const paymentWithStatus = `${paymentLabel}${paymentStatusNote}`;

  const pickupAddress = formatUnitAddress(pickupUnit);
  const deliveryAddress = `${order.enderecoEntrega || 'Endereço cadastrado'}${
    order.detalheEntrega ? ` • ${order.detalheEntrega}` : ''
  }`;

  const modalidadeText =
    order.tipoEntrega === 'DELIVERY'
      ? `Entrega (${deliveryAddress})`
      : `Retirada no Balcão (${pickupUnit?.nome || 'Loja'})${
          !template.includes('{endereco}') && pickupAddress
            ? `\n*Endereço de Coleta:* ${pickupAddress}`
            : ''
        }`;

  const pixInfo =
    status === 'CANCELADO' || status === 'ENTREGUE' || isPureBonif
      ? ''
      : buildOrderPixBlock(order, units, settings);

  const horarioText = formatDeliveryTimeRange(order.dataHoraEntrega, order.dataHoraEntregaFim, {
    tipoEntrega: order.tipoEntrega,
    turnoEntrega: order.tipoEntrega === 'DELIVERY' ? order.turnoEntrega : undefined
  });

  const resolvedAddress = order.tipoEntrega === 'DELIVERY' ? deliveryAddress : pickupAddress;
  const standaloneAddressLine =
    order.tipoEntrega === 'DELIVERY'
      ? resolvedAddress
        ? `*Endereço de Entrega:* ${resolvedAddress}`
        : ''
      : resolvedAddress
      ? `*Endereço de Coleta:* ${resolvedAddress}`
      : '';

  const trackingUrl = settings.includeTrackingLink ? buildOrderTrackingUrl(order.trackingToken) : '';

  let message = template
    .replace(/\{cliente\}/g, order.clienteNome || 'Cliente')
    .replace(/\{pedido\}/g, order.numeroPedido || '')
    .replace(/\{itens\}/g, itensText || '—')
    .replace(
      /\*Total:\*\s*R\$\s*\{total\}\s*\(\{pagamento\}\)/gi,
      isPureBonif
        ? '🎁 *Cortesia / Bonificação*'
        : isBonif
        ? `*Taxa de Entrega:* R$ {total} ({pagamento})`
        : '*Total:* R$ {total} ({pagamento})'
    )
    .replace(/\{total\}/g, formatCurrencyBR(order.valorTotal))
    .replace(/\{modalidade\}/g, modalidadeText)
    .replace(/(^|\n)\{endereco\}(?=\n|$)/g, `$1${standaloneAddressLine}`)
    .replace(/\{endereco\}/g, resolvedAddress)
    .replace(/\{unidade\}/g, activeUnit?.nome || 'Beju Caramelos')
    .replace(/\{horario\}/g, horarioText)
    .replace(/\{pagamento\}/g, isPureBonif ? 'Cortesia / Bonificação' : paymentWithStatus)
    .replace(/\{pix\}/g, pixInfo)
    .replace(/\{rastreio\}/g, trackingUrl ? `*Acompanhe seu pedido:* ${trackingUrl}` : '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (pixInfo && !message.includes('*Chave PIX:*')) {
    message = `${message}\n${pixInfo}`.replace(/\n{3,}/g, '\n\n').trim();
  }

  if (trackingUrl && status !== 'CANCELADO' && !message.includes(trackingUrl)) {
    message = `${message}\n\n*Acompanhe seu pedido:* ${trackingUrl}`;
  }

  return message;
}

export function buildWhatsAppUrl(
  phone?: string,
  message?: string,
  openMode?: WhatsAppOpenMode
): string {
  const mode: WhatsAppOpenMode =
    openMode || getWhatsAppAutomationSettings().openMode || 'APP';
  const cleanPhone = phone ? normalizePhoneForWhatsApp(phone) : '';
  const hasMessage = typeof message === 'string' && message.length > 0;

  if (mode === 'APP') {
    const queryParts: string[] = [];
    if (cleanPhone) queryParts.push(`phone=${cleanPhone}`);
    if (hasMessage) queryParts.push(`text=${encodeURIComponent(message as string)}`);
    return queryParts.length > 0
      ? `whatsapp://send?${queryParts.join('&')}`
      : 'whatsapp://send';
  }

  if (cleanPhone && hasMessage) {
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message as string)}`;
  }
  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}`;
  }
  if (hasMessage) {
    return `https://wa.me/?text=${encodeURIComponent(message as string)}`;
  }
  return 'https://wa.me/';
}

export function openWhatsAppUrl(
  phone?: string,
  message?: string,
  openMode?: WhatsAppOpenMode
): string {
  const mode: WhatsAppOpenMode =
    openMode || getWhatsAppAutomationSettings().openMode || 'APP';
  const url = buildWhatsAppUrl(phone, message, mode);
  if (typeof window === 'undefined') return url;

  if (mode === 'APP' && typeof document !== 'undefined' && document.body) {
    const link = document.createElement('a');
    link.href = url;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return url;
  }

  window.open(url, '_blank', 'noopener,noreferrer');
  return url;
}

export async function dispatchWhatsAppMessage(
  phone: string,
  message: string,
  settings?: WhatsAppAutomationSettings
): Promise<{ sentViaApi: boolean }> {
  const cfg = settings || getWhatsAppAutomationSettings();
  const cleanPhone = normalizePhoneForWhatsApp(phone);

  if (cfg.apiEnabled && cfg.apiEndpointUrl.trim()) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (cfg.apiToken.trim()) {
        headers['Authorization'] = `Bearer ${cfg.apiToken.trim()}`;
        headers['apikey'] = cfg.apiToken.trim();
      }
      const res = await fetch(cfg.apiEndpointUrl.trim(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          phone: cleanPhone,
          number: cleanPhone,
          text: message,
          message,
          provider: cfg.apiProvider
        })
      });
      if (res.ok) {
        return { sentViaApi: true };
      }
    } catch (err) {
      console.warn('Falha ao enviar via API WhatsApp, abrindo WhatsApp Web:', err);
    }
  }

  openWhatsAppUrl(phone, message, cfg.openMode);
  return { sentViaApi: false };
}

export async function calculateNearestUnitAndDeliveryFee(
  customerAddress: string,
  customerCep: string | undefined,
  units: StoreUnit[],
  deliveryFeeZones: DeliveryFeeZone[] = []
): Promise<{
  nearestUnit: StoreUnit;
  distanceKm: number;
  deliveryFee: number;
  baseFeeMaxKm: number;
  exceedsMaxRadius: boolean;
  matchedZone?: DeliveryFeeZone | null;
}> {
  const settings = getWhatsAppAutomationSettings();
  const baseLimitKm = settings.baseFeeMaxKm ?? 15;
  const baseFee = settings.baseFeeAmount ?? 18.0;
  const activeStores = units.filter(u => u.ativo && u.tipo === 'LOJA');
  const candidateUnits = activeStores.length > 0 ? activeStores : units.filter(u => u.ativo);
  const fallbackUnit = candidateUnits[0] || units[0];

  if (settings.deliveryFeeMode === 'BAIRRO' && deliveryFeeZones.length > 0) {
    const matchedZone = matchDeliveryFeeZone(customerAddress, customerCep, deliveryFeeZones);
    if (matchedZone) {
      const zoneUnit =
        units.find(u => u.id === matchedZone.unidadeAtendimentoId && u.ativo) || fallbackUnit;
      return {
        nearestUnit: zoneUnit,
        distanceKm: 0,
        deliveryFee: Number(matchedZone.taxaEntrega || 0),
        baseFeeMaxKm: baseLimitKm,
        exceedsMaxRadius: false,
        matchedZone,
      };
    }
  }

  if (!customerAddress.trim() && !(customerCep || '').replace(/\D/g, '')) {
    return {
      nearestUnit: fallbackUnit,
      distanceKm: 0,
      deliveryFee: settings.defaultDeliveryFee,
      baseFeeMaxKm: baseLimitKm,
      exceedsMaxRadius: false
    };
  }

  const custCoords = await resolveCoordinates(customerAddress, customerCep, 'Salvador', 'BA');
  const unitCoordsList = await Promise.all(
    candidateUnits.map(unit =>
      resolveCoordinates(unit.endereco, unit.cep, unit.cidade || 'Salvador', 'BA')
    )
  );

  let bestUnit = fallbackUnit;
  let minRoadKm = Number.POSITIVE_INFINITY;

  // Try real road distance via OSRM Table API first
  try {
    const allPts = [custCoords, ...unitCoordsList];
    const coordsParam = allPts.map(p => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const res = await fetch(
      `https://router.project-osrm.org/table/v1/driving/${coordsParam}?sources=0&annotations=distance`
    );
    if (res.ok) {
      const data = await res.json();
      const row = data?.distances?.[0];
      if (Array.isArray(row)) {
        candidateUnits.forEach((unit, idx) => {
          const meters = row[idx + 1];
          if (typeof meters === 'number' && meters > 0) {
            const km = meters / 1000;
            if (km < minRoadKm) {
              minRoadKm = km;
              bestUnit = unit;
            }
          }
        });
      }
    }
  } catch {
    // Fallback to Haversine below
  }

  if (!Number.isFinite(minRoadKm)) {
    candidateUnits.forEach((unit, idx) => {
      const roadKm = haversineKm(custCoords, unitCoordsList[idx]) * 1.35;
      if (roadKm < minRoadKm) {
        minRoadKm = roadKm;
        bestUnit = unit;
      }
    });
  }

  const roundedKm = Number(minRoadKm.toFixed(1));
  const extraKm = Math.max(0, roundedKm - baseLimitKm);
  const computedFee = baseFee + extraKm * settings.extraFeePerKm;
  const finalFee = Math.round(computedFee * 2) / 2; // round to nearest 0.50

  return {
    nearestUnit: bestUnit,
    distanceKm: roundedKm,
    deliveryFee: Number.isFinite(finalFee) ? finalFee : settings.defaultDeliveryFee,
    baseFeeMaxKm: baseLimitKm,
    exceedsMaxRadius: roundedKm > (settings.maxDeliveryRadiusKm || 25)
  };
}
