import { CrmProspectAttachment } from '../types';

export const ACCEPTED_PROSPECT_ATTACHMENT_ATTR =
  '.pdf,image/png,image/jpeg,image/webp,video/mp4';

export const MAX_PROSPECT_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export function isImageAttachment(mime?: string, nome?: string): boolean {
  if (mime && mime.toLowerCase().startsWith('image/')) return true;
  if (nome && /\.(png|jpe?g|webp|gif)$/i.test(nome.trim())) return true;
  return false;
}

export function applyAttachmentToMessage(
  message: string,
  anexo?: CrmProspectAttachment | null
): string {
  const base = String(message || '').trim();
  if (!anexo || !anexo.url) return base;

  const url = anexo.url.trim();
  const hasPlaceholder = /\{\s*link_anexo\s*\}/i.test(base);
  if (hasPlaceholder) {
    return base.replace(/\{\s*link_anexo\s*\}/gi, url).trim();
  }

  if (anexo.incluirLinkNaMensagem === false) {
    return base;
  }

  if (!/^https?:\/\//i.test(url)) {
    return base;
  }

  if (base.includes(url)) {
    return base;
  }

  const label = anexo.nome?.trim() || 'Arquivo anexo';
  return base ? `${base}\n\n📎 *${label}:* ${url}` : `📎 *${label}:* ${url}`;
}

export async function copyAttachmentImageToClipboard(
  anexoUrl: string,
  anexoMime?: string,
  localFile?: File | null
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (!navigator.clipboard || typeof navigator.clipboard.write !== 'function') return false;
  if (typeof ClipboardItem === 'undefined') return false;
  if (!isImageAttachment(anexoMime, localFile?.name || anexoUrl)) return false;

  try {
    let sourceBlob: Blob;
    if (localFile && localFile.type.startsWith('image/')) {
      sourceBlob = localFile;
    } else {
      const res = await fetch(anexoUrl, { mode: 'cors' });
      if (!res.ok) return false;
      sourceBlob = await res.blob();
    }

    const bitmap = await createImageBitmap(sourceBlob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return false;
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();

    const pngBlob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(b => resolve(b), 'image/png')
    );
    if (!pngBlob) return false;

    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
    return true;
  } catch {
    return false;
  }
}

export function triggerAttachmentDownload(url: string, nome: string): void {
  if (typeof document === 'undefined' || !url) return;
  const a = document.createElement('a');
  a.href = url;
  a.download = nome || 'anexo';
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
