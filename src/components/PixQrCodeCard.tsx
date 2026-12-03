import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode, ChevronDown, ChevronUp } from 'lucide-react';
import { formatCurrencyBR } from './CurrencyInput';

interface PixQrCodeCardProps {
  pixKey: string;
  brCode: string;
  amount: number;
  unitName?: string;
  compact?: boolean;
  showQrByDefault?: boolean;
  showDynamicQr?: boolean;
}

export const PixQrCodeCard: React.FC<PixQrCodeCardProps> = ({
  pixKey,
  brCode,
  amount,
  unitName = 'Beju Caramelos',
  compact = false,
  showQrByDefault = true,
  showDynamicQr = true,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [showQr, setShowQr] = useState<boolean>(showQrByDefault);
  const [copiedMode, setCopiedMode] = useState<'brcode' | 'key' | null>(null);

  useEffect(() => {
    setShowQr(showQrByDefault);
  }, [showQrByDefault]);

  useEffect(() => {
    let active = true;
    if (!showDynamicQr || !brCode || !showQr) {
      if (!showDynamicQr || !brCode) setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(brCode, {
      width: compact ? 148 : 196,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then(url => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [brCode, showQr, compact, showDynamicQr]);

  const handleCopy = (mode: 'brcode' | 'key', text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedMode(mode);
    setTimeout(() => setCopiedMode(null), 2000);
  };

  return (
    <div
      className={`bg-slate-50 border border-slate-200 rounded-xl text-left ${
        compact ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono font-bold uppercase text-brand-700 truncate">
          PIX — {unitName}
        </span>
        {amount > 0 && (
          <span className="text-[11px] font-mono font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
            R$ {formatCurrencyBR(amount)}
          </span>
        )}
      </div>

      {showDynamicQr && compact && brCode && (
        <button
          type="button"
          onClick={() => setShowQr(prev => !prev)}
          className="w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
        >
          <span className="inline-flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5 text-brand-600" />
            <span>{showQr ? 'Ocultar QR Code PIX' : 'Ver QR Code PIX'}</span>
          </span>
          {showQr ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      )}

      {showDynamicQr && showQr && qrDataUrl && (
        <div className="flex justify-center bg-white border border-slate-200 rounded-xl p-2.5">
          <img
            src={qrDataUrl}
            alt="QR Code PIX"
            className={`${compact ? 'w-36 h-36' : 'w-44 h-44'} object-contain`}
          />
        </div>
      )}

      {showDynamicQr && brCode && (
        <button
          type="button"
          onClick={() => handleCopy('brcode', brCode)}
          className={`w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-colors shadow-2xs cursor-pointer ${
            copiedMode === 'brcode'
              ? 'bg-emerald-600 text-white'
              : 'bg-brand-600 hover:bg-brand-700 text-white'
          }`}
        >
          {copiedMode === 'brcode' ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>PIX Copia e Cola Copiado!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar PIX Copia e Cola</span>
            </>
          )}
        </button>
      )}

      <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
        <div className="min-w-0">
          <span className="block text-[9px] font-mono uppercase text-slate-400">Chave PIX</span>
          <span className="font-mono text-[11px] font-bold text-slate-800 block truncate">
            {pixKey}
          </span>
        </div>
        <button
          type="button"
          onClick={() => handleCopy('key', pixKey)}
          className="flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold shrink-0 cursor-pointer transition-colors"
        >
          {copiedMode === 'key' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
          <span>{copiedMode === 'key' ? 'Copiada!' : 'Copiar Chave'}</span>
        </button>
      </div>
    </div>
  );
};
