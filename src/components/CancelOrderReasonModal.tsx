import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface CancelOrderReasonModalProps {
  isOpen: boolean;
  orderNumber?: string;
  customerName?: string;
  initialReason?: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

const QUICK_CANCEL_REASONS = [
  'Desistência do cliente',
  'Pedido duplicado',
  'Erro no cadastro',
  'Fora da área de entrega',
  'Indisponibilidade de produto',
] as const;

const MIN_REASON_LENGTH = 5;

export const CancelOrderReasonModal: React.FC<CancelOrderReasonModalProps> = ({
  isOpen,
  orderNumber,
  customerName,
  initialReason = '',
  onCancel,
  onConfirm,
}) => {
  const [reason, setReason] = useState<string>(initialReason);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setReason(initialReason || '');
    setError('');
  }, [isOpen, initialReason]);

  if (!isOpen) return null;

  const trimmed = reason.trim();
  const isValid = trimmed.length >= MIN_REASON_LENGTH;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) {
      setError(`Informe uma justificativa com pelo menos ${MIN_REASON_LENGTH} caracteres.`);
      return;
    }
    onConfirm(trimmed);
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-[70] p-3 sm:p-4"
      onClick={onCancel}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-red-200 overflow-hidden"
      >
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 bg-red-50 border-b border-red-200 flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-red-100 border border-red-200 text-red-600 shrink-0 mt-0.5">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-red-950">Justificativa de Cancelamento</h3>
              <p className="text-[11px] text-red-800 truncate">
                {orderNumber ? <span className="font-mono font-bold">{orderNumber}</span> : 'Pedido'}
                {customerName ? ` • ${customerName}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar janela de justificativa"
            className="p-1 text-red-400 hover:text-red-700 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3 text-xs">
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold text-slate-600 block">
              Motivos rápidos (opcional):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CANCEL_REASONS.map((preset) => {
                const selected = trimmed.toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setReason(preset);
                      setError('');
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-800'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="cancel-order-reason-input"
              className="block font-semibold text-slate-800 mb-1"
            >
              Justificativa obrigatória *
            </label>
            <textarea
              id="cancel-order-reason-input"
              rows={3}
              required
              autoFocus
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
              placeholder="Informe obrigatoriamente o motivo do cancelamento..."
              className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
            {error ? (
              <p className="text-[11px] text-red-600 font-semibold mt-1">{error}</p>
            ) : (
              <p className="text-[10px] text-slate-400 mt-1">
                Obrigatório preencher (mínimo de {MIN_REASON_LENGTH} caracteres) para concluir o cancelamento.
              </p>
            )}
          </div>
        </div>

        <div className="px-4 py-3 sm:px-5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer"
          >
            Voltar
          </button>
          <button
            type="submit"
            disabled={!isValid}
            className="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            Confirmar Cancelamento
          </button>
        </div>
      </form>
    </div>
  );
};
