import type { AttachmentKind, PendingAttachment } from '../types/chat';

export const MAX_ATTACHMENTS_PER_MESSAGE = 6;
export const MAX_ATTACHMENT_BYTES = 12 * 1024 * 1024;
export const MAX_TOTAL_ATTACHMENTS_BYTES = 24 * 1024 * 1024;

function createAttachmentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 16);
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getAttachmentKind(file: File): AttachmentKind {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.toLowerCase().split('.').pop() ?? '';

  if (
    mime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif'].includes(ext)
  ) {
    return 'image';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    ext === 'doc' ||
    ext === 'docx' ||
    mime.includes('wordprocessingml') ||
    mime === 'application/msword'
  ) {
    return 'word';
  }
  if (
    ext === 'xlsx' ||
    ext === 'xls' ||
    ext === 'csv' ||
    mime.includes('spreadsheetml') ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'text/csv'
  ) {
    return 'excel';
  }
  if (
    mime.startsWith('text/') ||
    ['txt', 'md', 'markdown', 'json', 'log', 'csv', 'tsv', 'rtf'].includes(ext)
  ) {
    return 'text';
  }
  return 'other';
}

export function formatFileSizeArabic(bytes: number): string {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ك.ب`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} م.ب`;
}

function readFileAsBase64AndDataUrl(
  file: File
): Promise<{ base64Data: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] ?? '' : '';
      if (!base64Data) {
        reject(new Error(`تعذر قراءة الملف "${file.name}".`));
        return;
      }
      resolve({ base64Data, dataUrl });
    };
    reader.onerror = () => {
      reject(new Error(`تعذر قراءة الملف "${file.name}".`));
    };
    reader.readAsDataURL(file);
  });
}

export interface PrepareAttachmentsOptions {
  autoCompressImages?: boolean;
}

const IMAGE_TARGET_MAX_DIMENSION = 2048;
const IMAGE_COMPRESS_THRESHOLD_BYTES = 900 * 1024;
const MAX_RAW_UPLOAD_BYTES = 28 * 1024 * 1024;

async function compressImageDataUrlIfNeeded(
  file: File,
  rawBase64: string,
  rawDataUrl: string
): Promise<{ base64Data: string; dataUrl: string; mimeType: string; sizeBytes: number }> {
  const mime = (file.type || '').toLowerCase();
  if (
    typeof document === 'undefined' ||
    mime === 'image/gif' ||
    mime === 'image/svg+xml'
  ) {
    return {
      base64Data: rawBase64,
      dataUrl: rawDataUrl,
      mimeType: file.type || 'image/jpeg',
      sizeBytes: file.size,
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const { width, height } = img;
        const needsResize =
          width > IMAGE_TARGET_MAX_DIMENSION || height > IMAGE_TARGET_MAX_DIMENSION;
        const needsCompress = needsResize || file.size > IMAGE_COMPRESS_THRESHOLD_BYTES;

        if (!needsCompress || width <= 0 || height <= 0) {
          resolve({
            base64Data: rawBase64,
            dataUrl: rawDataUrl,
            mimeType: file.type || 'image/jpeg',
            sizeBytes: file.size,
          });
          return;
        }

        const scale = needsResize
          ? Math.min(IMAGE_TARGET_MAX_DIMENSION / width, IMAGE_TARGET_MAX_DIMENSION / height)
          : 1;
        const targetW = Math.max(1, Math.round(width * scale));
        const targetH = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            base64Data: rawBase64,
            dataUrl: rawDataUrl,
            mimeType: file.type || 'image/jpeg',
            sizeBytes: file.size,
          });
          return;
        }

        ctx.drawImage(img, 0, 0, targetW, targetH);
        const outputMime = mime === 'image/png' || mime === 'image/webp' ? 'image/webp' : 'image/jpeg';
        const compressedDataUrl = canvas.toDataURL(outputMime, 0.84);
        const compressedBase64 = compressedDataUrl.includes(',')
          ? compressedDataUrl.split(',')[1] ?? ''
          : '';
        const estimatedBytes = Math.floor((compressedBase64.length * 3) / 4);

        if (compressedBase64 && (needsResize || estimatedBytes < file.size)) {
          resolve({
            base64Data: compressedBase64,
            dataUrl: compressedDataUrl,
            mimeType: outputMime,
            sizeBytes: estimatedBytes,
          });
          return;
        }
      } catch {
        // Fall back to original image if canvas fails
      }

      resolve({
        base64Data: rawBase64,
        dataUrl: rawDataUrl,
        mimeType: file.type || 'image/jpeg',
        sizeBytes: file.size,
      });
    };
    img.onerror = () => {
      resolve({
        base64Data: rawBase64,
        dataUrl: rawDataUrl,
        mimeType: file.type || 'image/jpeg',
        sizeBytes: file.size,
      });
    };
    img.src = rawDataUrl;
  });
}

export async function preparePendingAttachments(
  files: File[],
  existing: PendingAttachment[],
  options?: PrepareAttachmentsOptions
): Promise<{ next: PendingAttachment[]; error: string | null }> {
  if (files.length === 0) {
    return { next: existing, error: null };
  }

  if (existing.length + files.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    return {
      next: existing,
      error: `يمكنك إرفاق ما يصل إلى ${MAX_ATTACHMENTS_PER_MESSAGE} ملفات في الرسالة الواحدة.`,
    };
  }

  let runningTotal = existing.reduce((acc, f) => acc + f.sizeBytes, 0);
  const additions: PendingAttachment[] = [];

  for (const file of files) {
    if (file.size <= 0) {
      return {
        next: existing,
        error: `الملف "${file.name}" فارغ ولا يمكن إرفاقه.`,
      };
    }

    const kind = getAttachmentKind(file);
    const upfrontMax =
      kind === 'image' && options?.autoCompressImages
        ? MAX_RAW_UPLOAD_BYTES
        : MAX_ATTACHMENT_BYTES;

    if (file.size > upfrontMax) {
      return {
        next: existing,
        error: `حجم الملف "${file.name}" يتجاوز الحد الأقصى المسموح (12 ميجابايت).`,
      };
    }

    const { base64Data: rawBase64, dataUrl: rawDataUrl } = await readFileAsBase64AndDataUrl(file);
    const fallbackMime =
      kind === 'pdf'
        ? 'application/pdf'
        : kind === 'image'
        ? 'image/jpeg'
        : 'application/octet-stream';

    let finalBase64 = rawBase64;
    let finalDataUrl = rawDataUrl;
    let finalMime = file.type || fallbackMime;
    let finalSize = file.size;

    if (kind === 'image' && options?.autoCompressImages) {
      const compressed = await compressImageDataUrlIfNeeded(file, rawBase64, rawDataUrl);
      finalBase64 = compressed.base64Data;
      finalDataUrl = compressed.dataUrl;
      finalMime = compressed.mimeType;
      finalSize = compressed.sizeBytes;
    }

    if (finalSize > MAX_ATTACHMENT_BYTES) {
      return {
        next: existing,
        error: `حجم الملف "${file.name}" يتجاوز الحد الأقصى المسموح (12 ميجابايت).`,
      };
    }

    runningTotal += finalSize;
    if (runningTotal > MAX_TOTAL_ATTACHMENTS_BYTES) {
      return {
        next: existing,
        error: 'الحجم الإجمالي للمرفقات في الرسالة الواحدة يجب ألا يتجاوز 24 ميجابايت.',
      };
    }

    additions.push({
      id: createAttachmentId(),
      name: file.name,
      mimeType: finalMime,
      sizeBytes: finalSize,
      kind,
      base64Data: finalBase64,
      previewUrl: kind === 'image' ? finalDataUrl : undefined,
    });
  }

  return {
    next: [...existing, ...additions],
    error: null,
  };
}
