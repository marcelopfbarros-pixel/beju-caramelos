import React, { useEffect, useMemo, useState } from 'react';
import { CrmInteraction } from '../types';
import { MessageSquare, Plus, ShieldCheck, Star, Trash2, X } from 'lucide-react';

interface CrmInteractionsTimelineProps {
  interactions: CrmInteraction[];
  title?: string;
  emptyText?: string;
  disabledNoteHint?: string;
  canDelete?: boolean;
  onAddManualNote?: (summary: string) => Promise<void> | void;
  onDeleteInteraction?: (interactionId: string) => Promise<void> | void;
  onVerifyPin?: (pin: string) => Promise<boolean> | boolean;
}

const INTERACTION_TYPE_BADGES: Record<string, { label: string; cls: string }> = {
  ANTES_ENTREGA: { label: 'Pré-Entrega', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
  POS_ENTREGA: { label: 'Pós-Entrega', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  CAMPANHA: { label: 'Campanha', cls: 'bg-purple-100 text-purple-800 border-purple-200' },
  FOLLOW_UP_LEAD: { label: 'Contato / Nota', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  ANIVERSARIO: { label: 'Aniversário', cls: 'bg-pink-100 text-pink-800 border-pink-200' },
  REATIVACAO: { label: 'Reativação', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  OPTIN: { label: 'Aceite Campanhas', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  OPTOUT: { label: 'Não Enviar', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
};

function formatInteractionDateTimeBR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const CrmInteractionsTimeline: React.FC<CrmInteractionsTimelineProps> = ({
  interactions,
  title = 'Histórico de Contatos (CRM)',
  emptyText = 'Nenhum contato ou disparo registrado ainda.',
  disabledNoteHint,
  canDelete = false,
  onAddManualNote,
  onDeleteInteraction,
  onVerifyPin,
}) => {
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<CrmInteraction | null>(null);
  const [adminPin, setAdminPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [verifyingDelete, setVerifyingDelete] = useState(false);

  useEffect(() => {
    if (!pendingDeleteItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingDeleteItem(null);
        setAdminPin('');
        setPinError('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingDeleteItem]);

  const sortedInteractions = useMemo(
    () =>
      [...interactions].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [interactions]
  );

  const handleAddNote = async () => {
    const trimmed = noteText.trim();
    if (!trimmed || !onAddManualNote || savingNote) return;
    setSavingNote(true);
    try {
      await onAddManualNote(trimmed);
      setNoteText('');
    } finally {
      setSavingNote(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteItem || !onDeleteInteraction || verifyingDelete) return;
    setPinError('');
    if (onVerifyPin) {
      const cleanedPin = adminPin.trim();
      if (!/^\d{8}$/.test(cleanedPin)) {
        setPinError('Informe a senha numérica de 8 dígitos do Administrador.');
        return;
      }
      setVerifyingDelete(true);
      try {
        const valid = await onVerifyPin(cleanedPin);
        if (!valid) {
          setPinError('Senha de Administrador incorreta.');
          return;
        }
      } finally {
        setVerifyingDelete(false);
      }
    }
    setVerifyingDelete(true);
    try {
      await onDeleteInteraction(pendingDeleteItem.id);
      setPendingDeleteItem(null);
      setAdminPin('');
      setPinError('');
    } finally {
      setVerifyingDelete(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700">
          <MessageSquare className="w-3.5 h-3.5 text-brand-600 shrink-0" />
          <span>{title}</span>
        </span>
        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-white text-slate-700 border border-slate-200">
          {sortedInteractions.length}
        </span>
      </div>

      {onAddManualNote ? (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={noteText}
            onChange={e => setNoteText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleAddNote();
              }
            }}
            placeholder="Registrar resumo da conversa no WhatsApp..."
            className="flex-1 min-w-0 h-8 px-2.5 bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-brand-500"
          />
          <button
            type="button"
            disabled={!noteText.trim() || savingNote}
            onClick={() => void handleAddNote()}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer shrink-0"
          >
            <Plus className="w-3 h-3" />
            <span>Registrar</span>
          </button>
        </div>
      ) : disabledNoteHint ? (
        <p className="text-[10.5px] text-slate-500 italic">{disabledNoteHint}</p>
      ) : null}

      {sortedInteractions.length === 0 ? (
        <p className="text-[11px] text-slate-400 italic py-1">{emptyText}</p>
      ) : (
        <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
          {sortedInteractions.map(item => {
            const meta = INTERACTION_TYPE_BADGES[item.tipo] || {
              label: item.tipo,
              cls: 'bg-slate-100 text-slate-700 border-slate-200',
            };
            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200/80 rounded-lg p-2 space-y-1 text-[11px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-full border ${meta.cls}`}>
                      {meta.label}
                    </span>
                    {item.campanhaCodigo && (
                      <span className="text-[9.5px] font-mono font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                        {item.campanhaCodigo}
                      </span>
                    )}
                    {typeof item.csatNota === 'number' && item.csatNota >= 1 && (
                      <span className="inline-flex items-center gap-0.5 text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                        <Star className="w-2.5 h-2.5" />
                        <span>{item.csatNota}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono text-slate-400">
                      {formatInteractionDateTimeBR(item.createdAt)}
                    </span>
                    {canDelete && onDeleteInteraction && (
                      <button
                        type="button"
                        onClick={() => {
                          setPendingDeleteItem(item);
                          setAdminPin('');
                          setPinError('');
                        }}
                        title="Excluir registro de contato (requer confirmação de Admin)"
                        aria-label="Excluir registro de contato"
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                {item.mensagemResumo && (
                  <p className="text-[11px] text-slate-700 leading-snug break-words">
                    {item.mensagemResumo}
                  </p>
                )}
                <div className="text-[10px] text-slate-400 font-medium">
                  Por {item.operadorNome}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pendingDeleteItem && (
        <div
          onClick={() => {
            if (!verifyingDelete) {
              setPendingDeleteItem(null);
              setAdminPin('');
              setPinError('');
            }
          }}
          className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-4 py-3 bg-rose-50 border-b border-rose-200/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-rose-600 shrink-0" />
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                  Confirmar Exclusão (Admin)
                </h4>
              </div>
              <button
                type="button"
                disabled={verifyingDelete}
                onClick={() => {
                  setPendingDeleteItem(null);
                  setAdminPin('');
                  setPinError('');
                }}
                aria-label="Cancelar exclusão"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Deseja excluir permanentemente este registro do histórico de contatos? Esta ação não pode ser desfeita.
              </p>

              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-slate-700">
                    {(INTERACTION_TYPE_BADGES[pendingDeleteItem.tipo] || { label: pendingDeleteItem.tipo }).label}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {formatInteractionDateTimeBR(pendingDeleteItem.createdAt)}
                  </span>
                </div>
                {pendingDeleteItem.mensagemResumo && (
                  <p className="text-[11px] text-slate-700 break-words">
                    {pendingDeleteItem.mensagemResumo}
                  </p>
                )}
              </div>

              {onVerifyPin && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Senha do Administrador (8 dígitos) *
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    autoFocus
                    value={adminPin}
                    onChange={e => {
                      setAdminPin(e.target.value.replace(/\D/g, '').slice(0, 8));
                      if (pinError) setPinError('');
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleConfirmDelete();
                      }
                    }}
                    placeholder="••••••••"
                    className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg font-mono tracking-widest focus:outline-none focus:border-rose-500"
                  />
                  {pinError && (
                    <p className="text-[11px] font-semibold text-rose-600 mt-1">{pinError}</p>
                  )}
                </div>
              )}
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={verifyingDelete}
                onClick={() => {
                  setPendingDeleteItem(null);
                  setAdminPin('');
                  setPinError('');
                }}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={verifyingDelete || (Boolean(onVerifyPin) && adminPin.length !== 8)}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{verifyingDelete ? 'Verificando...' : 'Excluir Registro'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
