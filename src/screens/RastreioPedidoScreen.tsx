import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Gift,
  MapPin,
  MessageCircle,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import { OrderStatus, PublicOrderTracking, StoreUnit } from '../types';
import { SupabaseService } from '../services/supabaseService';
import { formatCurrencyBR } from '../components/CurrencyInput';
import { PixQrCodeCard } from '../components/PixQrCodeCard';
import { formatDeliveryTimeRange } from '../utils/deliveryTimeRange';
import { getOrderRemainingAmount } from '../utils/paymentStatus';
import { extractOrderTxid, generatePixBrCode } from '../utils/pixBrCode';
import {
  formatUnitAddress,
  getWhatsAppAutomationSettings,
  normalizePhoneForWhatsApp,
  PUBLIC_CHECKOUT_OPTIONS_CONFIG_KEY,
  PublicCheckoutOptions
} from '../services/whatsappAutomationService';

interface RastreioPedidoScreenProps {
  token: string;
}

const TIMELINE_STEPS: Array<{
  status: OrderStatus;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    status: 'CONFIRMADO',
    label: 'Confirmado',
    description: 'Pedido confirmado pela loja',
    icon: ShoppingBag,
  },
  {
    status: 'EM_PRODUCAO',
    label: 'Em Produção',
    description: 'Preparando suas delícias no ateliê',
    icon: ChefHat,
  },
  {
    status: 'PRONTO',
    label: 'Pronto',
    description: 'Finalizado e embalado',
    icon: Gift,
  },
  {
    status: 'EM_ROTA',
    label: 'Em Rota',
    description: 'Saiu para entrega',
    icon: Truck,
  },
  {
    status: 'ENTREGUE',
    label: 'Entregue',
    description: 'Pedido entregue com carinho',
    icon: PackageCheck,
  },
];

const STATUS_INDEX: Record<OrderStatus, number> = {
  PENDENTE: -1,
  CONFIRMADO: 0,
  EM_PRODUCAO: 1,
  PRONTO: 2,
  EM_ROTA: 3,
  ENTREGUE: 4,
  CANCELADO: -1,
};

export const RastreioPedidoScreen: React.FC<RastreioPedidoScreenProps> = ({ token }) => {
  const [tracking, setTracking] = useState<PublicOrderTracking | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [enableDynamicPixQrCode, setEnableDynamicPixQrCode] = useState<boolean>(
    () => getWhatsAppAutomationSettings().enableDynamicPixQrCode
  );

  useEffect(() => {
    let active = true;
    void SupabaseService.getAppConfig<PublicCheckoutOptions>(PUBLIC_CHECKOUT_OPTIONS_CONFIG_KEY)
      .then(cfg => {
        if (active && cfg && typeof cfg.enableDynamicPixQrCode === 'boolean') {
          setEnableDynamicPixQrCode(cfg.enableDynamicPixQrCode);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const fetchTracking = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setErrorMsg(null);
      try {
        const res = await SupabaseService.getPublicOrderTracking(token);
        setTracking(res);
        setLastUpdatedAt(new Date());
      } catch (err) {
        console.error('Erro ao carregar rastreio do pedido:', err);
        setErrorMsg('Não foi possível consultar este pedido agora. Tente novamente em instantes.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token]
  );

  useEffect(() => {
    void fetchTracking(false);
  }, [fetchTracking]);

  useEffect(() => {
    if (!tracking || tracking.status === 'ENTREGUE' || tracking.status === 'CANCELADO') return;
    const interval = setInterval(() => {
      void fetchTracking(true);
    }, 30000);
    return () => clearInterval(interval);
  }, [tracking, fetchTracking]);

  const pixData = useMemo(() => {
    if (!tracking) return null;
    if ((Number(tracking.valorTotal) || 0) <= 0.009) return null;
    const isUnpaidPix =
      (tracking.formaPagamento || '').trim().toLowerCase() === 'pix' &&
      tracking.statusPagamento !== 'PAGO' &&
      tracking.status !== 'CANCELADO' &&
      tracking.status !== 'ENTREGUE';
    if (!isUnpaidPix) return null;

    const pixKey = (tracking.unidadeChavePix || '').trim() || 'financeiro@bejucaramelos.com.br';
    const remaining = getOrderRemainingAmount({
      valorTotal: tracking.valorTotal,
      statusPagamento: tracking.statusPagamento,
      valorPago: tracking.valorPago,
    });
    const brCode = generatePixBrCode({
      pixKey,
      amount: remaining > 0 ? remaining : undefined,
      merchantName: 'BEJU CARAMELOS',
      merchantCity: tracking.unidadeCidade || 'SALVADOR',
      txid: extractOrderTxid(tracking.numeroPedido),
    });
    return { pixKey, remaining, brCode };
  }, [tracking]);

  const pickupUnitLike: StoreUnit | undefined = useMemo(() => {
    if (!tracking) return undefined;
    const hasRetirada = Boolean(tracking.unidadeRetiradaNome || tracking.unidadeRetiradaEndereco);
    return {
      id: tracking.unidadeOrigemId,
      codigo: 'LOJA',
      nome: (hasRetirada ? tracking.unidadeRetiradaNome : tracking.unidadeNome) || 'Beju Caramelos',
      tipo: 'LOJA',
      endereco: (hasRetirada ? tracking.unidadeRetiradaEndereco : tracking.unidadeEndereco) || '',
      cidade: (hasRetirada ? tracking.unidadeRetiradaCidade : tracking.unidadeCidade) || '',
      telefone: tracking.unidadeTelefone || '',
      chavePix: tracking.unidadeChavePix || '',
      ativo: true,
    };
  }, [tracking]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f9ff] flex flex-col items-center justify-center p-6 text-slate-500">
        <RefreshCw className="w-6 h-6 animate-spin text-brand-600 mb-2" />
        <p className="text-xs font-semibold">Consultando acompanhamento do pedido...</p>
      </div>
    );
  }

  if (errorMsg || !tracking) {
    return (
      <div className="min-h-screen bg-[#f8f9ff] flex items-center justify-center p-4 font-sans">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-lg p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
            <XCircle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            {errorMsg ? 'Erro ao consultar pedido' : 'Pedido não encontrado'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {errorMsg ||
              'Verifique se o link de acompanhamento está completo ou entre em contato com a loja pelo WhatsApp.'}
          </p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
            <button
              type="button"
              onClick={() => void fetchTracking(false)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Tentar novamente</span>
            </button>
            <a
              href="/?cardapio=1"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              <span>Abrir Cardápio Digital</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  const activeStepIdx = STATUS_INDEX[tracking.status] ?? -1;
  const visibleSteps =
    tracking.tipoEntrega === 'RETIRADA'
      ? TIMELINE_STEPS.filter(s => s.status !== 'EM_ROTA')
      : TIMELINE_STEPS;
  const pickupAddressText = formatUnitAddress(pickupUnitLike);
  const waPhone = normalizePhoneForWhatsApp(tracking.unidadeTelefone || '');
  const waHref = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(
        `Olá! Gostaria de falar sobre o pedido ${tracking.numeroPedido}.`
      )}`
    : null;

  return (
    <div className="min-h-screen bg-[#f8f9ff] py-6 px-3 sm:px-6 font-sans text-slate-900">
      <div className="max-w-xl mx-auto space-y-4">
        {/* Header Card */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/logo.jpg"
                alt="Beju Caramelos"
                className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
              />
              <div className="min-w-0">
                <span className="text-[10px] font-mono uppercase tracking-wider text-brand-700 font-bold block">
                  Beju Caramelos • {tracking.unidadeNome}
                </span>
                <h1 className="text-lg font-extrabold text-slate-900 truncate">
                  Pedido {tracking.numeroPedido}
                </h1>
                <p className="text-xs text-slate-500">
                  Olá, <strong>{tracking.clientePrimeiroNome}</strong>! Acompanhe o andamento abaixo.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void fetchTracking(true)}
              disabled={refreshing}
              title="Atualizar status do pedido"
              aria-label="Atualizar status do pedido"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          </div>

          {tracking.status === 'PENDENTE' && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Aguardando confirmação da loja.</strong> Em instantes nossa equipe confirmará seu pedido.
              </span>
            </div>
          )}

          {tracking.status === 'CANCELADO' && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2.5">
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>
                <strong>Pedido cancelado.</strong> Em caso de dúvidas, fale com a unidade pelo WhatsApp abaixo.
              </span>
            </div>
          )}

          {tracking.status !== 'CANCELADO' && (
            <div className="space-y-2.5 pt-1">
              {visibleSteps.map(step => {
                const stepOrder = STATUS_INDEX[step.status];
                const isDone = activeStepIdx > stepOrder || (tracking.status === 'ENTREGUE' && step.status === 'ENTREGUE');
                const isCurrent = tracking.status === step.status;
                const Icon = step.icon;
                return (
                  <div
                    key={step.status}
                    className={`flex items-center gap-3 p-2.5 rounded-xl border transition-colors ${
                      isCurrent
                        ? 'bg-emerald-50 border-emerald-300 shadow-2xs'
                        : isDone
                        ? 'bg-emerald-50/40 border-emerald-200/70'
                        : 'bg-slate-50/70 border-slate-200/70 opacity-65'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        isCurrent || isDone
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white border border-slate-300 text-slate-400'
                      }`}
                    >
                      {isDone ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900">{step.label}</p>
                      <p className="text-[11px] text-slate-600">{step.description}</p>
                    </div>
                    {isCurrent && (
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white shrink-0">
                        Atual
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {lastUpdatedAt && (
            <p className="text-[10px] font-mono text-slate-400 text-right">
              Atualizado às {lastUpdatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
        </div>

        {/* PIX QR Code + Copia e Cola when pending */}
        {pixData && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-5 space-y-2">
            <h2 className="text-xs font-bold text-slate-900">Pagamento via PIX</h2>
            <PixQrCodeCard
              pixKey={pixData.pixKey}
              brCode={pixData.brCode}
              amount={pixData.remaining}
              unitName={tracking.unidadeNome}
              showDynamicQr={enableDynamicPixQrCode}
            />
          </div>
        )}

        {/* Schedule & Fulfillment Details */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-5 space-y-3 text-xs">
          <div className="flex items-start gap-2.5">
            {tracking.tipoEntrega === 'DELIVERY' ? (
              <Truck className="w-4 h-4 text-brand-600 shrink-0 mt-0.5" />
            ) : (
              <Store className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0 flex-1">
              <p className="font-bold text-slate-900">
                {tracking.tipoEntrega === 'DELIVERY'
                  ? 'Entrega (Delivery)'
                  : `Retirada na Loja (${pickupUnitLike?.nome || tracking.unidadeNome})`}
              </p>
              <p className="text-slate-600">
                <strong>Data/Horário combinado:</strong>{' '}
                {formatDeliveryTimeRange(tracking.dataHoraEntrega, tracking.dataHoraEntregaFim, {
                  tipoEntrega: tracking.tipoEntrega,
                  turnoEntrega: tracking.tipoEntrega === 'DELIVERY' ? tracking.turnoEntrega : undefined,
                })}
              </p>
              {tracking.tipoEntrega === 'RETIRADA' && pickupAddressText && (
                <p className="text-slate-600 flex items-start gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{pickupAddressText}</span>
                </p>
              )}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-900">Itens do Pedido</p>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                {tracking.bonificado && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-bold">
                    <Gift className="w-3 h-3" />
                    {tracking.valorTotal <= 0.009 ? 'Cortesia / Bonificação' : 'Produtos em Cortesia'}
                  </span>
                )}
                {!tracking.bonificado && tracking.statusPagamento === 'PAGO' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3" />
                    Pago
                  </span>
                )}
                {!tracking.bonificado && tracking.statusPagamento === 'SINAL' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold">
                    Sinal pago
                  </span>
                )}
              </div>
            </div>
            {tracking.itens.map((item, idx) => (
              <div key={idx} className="flex justify-between gap-2 text-slate-700">
                <span>
                  {item.quantidade}x {item.descricao}
                </span>
                {!tracking.bonificado && (
                  <span className="font-mono font-semibold shrink-0">
                    R$ {formatCurrencyBR(item.subtotal)}
                  </span>
                )}
              </div>
            ))}
            {tracking.bonificado ? (
              tracking.valorTotal > 0.009 ? (
                <div className="border-t border-slate-100 pt-2 space-y-1">
                  <div className="flex justify-between text-slate-500">
                    <span>Taxa de Entrega</span>
                    <span className="font-mono">R$ {formatCurrencyBR(tracking.taxaEntrega)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-slate-900 pt-1">
                    <span>Total (Frete)</span>
                    <span className="font-mono">R$ {formatCurrencyBR(tracking.valorTotal)}</span>
                  </div>
                </div>
              ) : null
            ) : (
              <div className="border-t border-slate-100 pt-2 space-y-1">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal</span>
                  <span className="font-mono">R$ {formatCurrencyBR(tracking.valorSubtotal)}</span>
                </div>
                {tracking.taxaEntrega > 0 && (
                  <div className="flex justify-between text-slate-500">
                    <span>Taxa de Entrega</span>
                    <span className="font-mono">R$ {formatCurrencyBR(tracking.taxaEntrega)}</span>
                  </div>
                )}
                {tracking.desconto > 0 && (
                  <div className="flex justify-between text-rose-600">
                    <span>Desconto</span>
                    <span className="font-mono">-R$ {formatCurrencyBR(tracking.desconto)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm text-slate-900 pt-1">
                  <span>Total</span>
                  <span className="font-mono">R$ {formatCurrencyBR(tracking.valorTotal)}</span>
                </div>
                {tracking.statusPagamento === 'SINAL' && (() => {
                  const remaining = getOrderRemainingAmount({
                    valorTotal: tracking.valorTotal,
                    statusPagamento: tracking.statusPagamento,
                    valorPago: tracking.valorPago,
                  });
                  const paidAmt = Math.max(0, (Number(tracking.valorTotal) || 0) - remaining);
                  return (
                    <div className="pt-1 border-t border-dashed border-slate-200 space-y-0.5 text-[11px]">
                      <div className="flex justify-between text-emerald-700 font-semibold">
                        <span>Sinal pago</span>
                        <span className="font-mono">R$ {formatCurrencyBR(paidAmt)}</span>
                      </div>
                      <div className="flex justify-between text-amber-700 font-bold">
                        <span>Restante a pagar</span>
                        <span className="font-mono">R$ {formatCurrencyBR(remaining)}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>

        {/* Actions Footer */}
        <div className="flex flex-col sm:flex-row gap-2">
          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Falar com a Loja no WhatsApp</span>
            </a>
          )}
          <a
            href="/?cardapio=1"
            className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold shadow-2xs"
          >
            <span>Fazer Novo Pedido</span>
          </a>
        </div>
      </div>
    </div>
  );
};
