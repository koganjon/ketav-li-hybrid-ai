import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, ImagePlus, PenLine, RotateCw, Sparkles, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { normalizeImageFileForIpad, snapshotUploadFileToMemory } from '../engine/handwritingFileIngestor';

export type BoardEnhanceMode = 'whiteboard' | 'document' | 'original';

interface BoardScannerModalProps {
  open: boolean;
  onClose: () => void;
  onInsertCapture: (payload: {
    imageDataUrl: string;
    caption: string;
    insertAsNewPage: boolean;
  }) => void;
  onConvertToHandwriting?: (payload: {
    imageDataUrl: string;
    caption: string;
  }) => void;
}

function processBoardImage(
  img: HTMLImageElement,
  mode: BoardEnhanceMode,
  rotationDeg: number,
): string {
  const maxDim = 1320;
  const swap = rotationDeg % 180 !== 0;
  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const drawW = Math.max(1, Math.round(srcW * scale));
  const drawH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = swap ? drawH : drawW;
  canvas.height = swap ? drawW : drawH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (mode !== 'original') {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;

    if (mode === 'whiteboard') {
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

        if (lum > 168 && sat < 0.22) {
          const lift = Math.min(255, lum * 1.18 + 26);
          d[i] = Math.min(255, r + (lift - lum));
          d[i + 1] = Math.min(255, g + (lift - lum));
          d[i + 2] = Math.min(255, b + (lift - lum));
        } else {
          d[i] = Math.max(0, Math.min(255, (r - 128) * 1.28 + 116));
          d[i + 1] = Math.max(0, Math.min(255, (g - 128) * 1.28 + 116));
          d[i + 2] = Math.max(0, Math.min(255, (b - 128) * 1.28 + 116));
        }
      }
    } else if (mode === 'document') {
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const stretched = lum > 175 ? 252 : lum < 82 ? Math.max(12, lum * 0.72) : (lum - 82) * 1.9 + 58;
        const v = Math.max(0, Math.min(255, Math.round(stretched)));
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas.toDataURL('image/jpeg', 0.86);
}

export function BoardScannerModal({
  open,
  onClose,
  onInsertCapture,
  onConvertToHandwriting,
}: BoardScannerModalProps) {
  const { dir, t } = useLanguage();
  const loadedImageRef = useRef<HTMLImageElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [enhanceMode, setEnhanceMode] = useState<BoardEnhanceMode>('whiteboard');
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [caption, setCaption] = useState<string>('');
  const [insertAsNewPage, setInsertAsNewPage] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  useEffect(() => {
    if (!open) {
      setPreviewUrl(null);
      setCaption('');
      setRotationDeg(0);
      setEnhanceMode('whiteboard');
      setInsertAsNewPage(false);
      loadedImageRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!loadedImageRef.current) return;
    setIsProcessing(true);
    const id = window.setTimeout(() => {
      if (loadedImageRef.current) {
        setPreviewUrl(processBoardImage(loadedImageRef.current, enhanceMode, rotationDeg));
      }
      setIsProcessing(false);
    }, 16);
    return () => window.clearTimeout(id);
  }, [enhanceMode, rotationDeg]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const rawFile = inputEl.files?.[0];
    if (!rawFile) return;
    let memFile: File;
    try {
      memFile = await snapshotUploadFileToMemory(rawFile);
    } catch {
      inputEl.value = '';
      return;
    }
    inputEl.value = '';

    setIsProcessing(true);
    try {
      const dataUrl = await normalizeImageFileForIpad(memFile);
      const img = new Image();
      img.onload = () => {
        loadedImageRef.current = img;
        setRotationDeg(0);
        setPreviewUrl(processBoardImage(img, enhanceMode, 0));
        setCaption((prev) =>
          prev ||
          t(
            `סריקת לוח (${new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })})`,
            `Board Scan (${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })})`,
          ),
        );
        setIsProcessing(false);
      };
      img.onerror = () => setIsProcessing(false);
      img.src = dataUrl;
    } catch {
      setIsProcessing(false);
    }
  };

  const handleConfirm = () => {
    if (!previewUrl) return;
    onInsertCapture({
      imageDataUrl: previewUrl,
      caption: caption.trim() || t('סריקת לוח', 'Board Scan'),
      insertAsNewPage,
    });
    onClose();
  };

  const handleConvert = () => {
    if (!previewUrl || !onConvertToHandwriting) return;
    onConvertToHandwriting({
      imageDataUrl: previewUrl,
      caption: caption.trim() || t('המרת לוח לכתב יד', 'Board Scan in My Handwriting'),
    });
    onClose();
  };

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={t('סריקת לוח או דף למחברת', 'Scan Board or Page to Notebook')}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1E18] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#243D33] bg-[#FAF8F2] dark:bg-[#14251F] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#093626] dark:text-[#F0F7F3]">
                {t('סריקת לוח / דף מהמצלמה', 'Camera Board & Page Scanner')}
              </h3>
              <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                {t('חידוד אוטומטי והכנסה ישירה להרצאה או המרה לכתב ידך', 'Auto-enhance, insert to lecture, or convert to your handwriting')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('סגור', 'Close')}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#EFECE4] dark:hover:bg-[#1C332B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {!previewUrl ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-4">
              <label className="relative overflow-hidden min-h-[120px] rounded-2xl border-2 border-dashed border-[#65A30D] dark:border-[#A3E635] bg-[#F5F9EE] dark:bg-[#193529] hover:bg-[#E9F2DD] dark:hover:bg-[#214535] flex flex-col items-center justify-center gap-2 p-4 cursor-pointer transition-colors ketav-tactile">
                <Camera className="w-7 h-7 text-[#093626] dark:text-[#A3E635]" />
                <span className="text-xs font-bold text-[#093626] dark:text-[#ECFDF5]">
                  {t('צלם לוח / דף עכשיו', 'Take Photo Now')}
                </span>
                <span className="text-[11px] text-[#4B5E55] dark:text-[#9AB1A6]">
                  {t('פותח מצלמה אחורית', 'Opens rear camera')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    void handleFileChange(e);
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </label>

              <label className="relative overflow-hidden min-h-[120px] rounded-2xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF8F2] dark:bg-[#14251F] hover:bg-[#F3EFE4] dark:hover:bg-[#1C332B] flex flex-col items-center justify-center gap-2 p-4 cursor-pointer transition-colors ketav-tactile">
                <ImagePlus className="w-7 h-7 text-[#4B5E55] dark:text-[#B4C8BE]" />
                <span className="text-xs font-bold text-[#112A20] dark:text-[#EAF3EE]">
                  {t('בחר תמונה מהגלריה', 'Choose from Gallery')}
                </span>
                <span className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                  {t('צילום לוח או שקף קיים', 'Existing board or slide photo')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    void handleFileChange(e);
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </label>
            </div>
          ) : (
            <>
              <div className="relative rounded-2xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#F4F1EA] dark:bg-[#0D1A15] overflow-hidden flex items-center justify-center max-h-[42vh]">
                <img
                  src={previewUrl}
                  alt={t('תצוגה מקדימה של סריקת הלוח', 'Board scan preview')}
                  className="max-h-[42vh] w-auto object-contain"
                />
                {isProcessing && (
                  <div className="absolute inset-0 bg-white/70 dark:bg-black/60 flex items-center justify-center text-xs font-bold text-[#093626] dark:text-[#A3E635]">
                    {t('מעבד ומחדד...', 'Enhancing...')}
                  </div>
                )}
              </div>

              {/* Enhance Filter Selector */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4F1EA] dark:bg-[#14251F] border border-[#E2DDD0] dark:border-[#2A453B]">
                  {(
                    [
                      { id: 'whiteboard' as BoardEnhanceMode, label: t('חידוד לוח', 'Whiteboard') },
                      { id: 'document' as BoardEnhanceMode, label: t('סריקת מסמך', 'Document') },
                      { id: 'original' as BoardEnhanceMode, label: t('מקורי', 'Original') },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setEnhanceMode(m.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        enhanceMode === m.id
                          ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                          : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRotationDeg((d) => (d + 90) % 360)}
                    className="min-h-[38px] px-3 rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-white dark:bg-[#152721] hover:bg-[#FAF8F2] text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>{t('סובב 90°', 'Rotate 90°')}</span>
                  </button>
                  <label className="relative overflow-hidden min-h-[38px] px-3 rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-white dark:bg-[#152721] hover:bg-[#FAF8F2] text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] inline-flex items-center cursor-pointer">
                    <span>{t('צלם שוב', 'Retake')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => {
                        void handleFileChange(e);
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder={t('כותרת לתמונה (למשל: הוכחה מהלוח)', 'Caption (e.g., Board Proof)')}
                  className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF8F2] dark:bg-[#0D1A15] focus:bg-white dark:focus:bg-[#152721] focus:border-[#093626] dark:focus:border-[#A3E635] focus:outline-none px-3 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE]"
                />
                <label className="flex items-center gap-2 text-xs text-[#2B4237] dark:text-[#C4D6CD] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={insertAsNewPage}
                    onChange={(e) => setInsertAsNewPage(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#093626] dark:accent-[#A3E635] cursor-pointer"
                  />
                  <span>
                    {t(
                      'הוסף כרקע עמוד חדש במחברת (כדי לכתוב עם עט ישירות על הלוח)',
                      'Add as a new page background (so you can write directly on top with pen)',
                    )}
                  </span>
                </label>
              </div>
            </>
          )}
        </div>

        <div className="px-4 py-3 border-t border-[#EFECE4] dark:border-[#243D33] bg-[#FCFBF7] dark:bg-[#14251F] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#F4F1EA] dark:bg-[#1C332B] hover:bg-[#E7E1D2] text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] cursor-pointer"
          >
            {t('ביטול', 'Cancel')}
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            {onConvertToHandwriting && previewUrl && (
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleConvert}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#ECFCCB] hover:bg-[#D9F99D] dark:bg-[#1E3B2E] dark:hover:bg-[#274D3C] border border-[#84CC16] text-[#093626] dark:text-[#ECFDF5] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <PenLine className="w-3.5 h-3.5 text-[#4D7C0F] dark:text-[#A3E635]" />
                <span>{t('המר לכתב ידי + נוסחאות ✦', 'Convert to My Handwriting ✦')}</span>
              </button>
            )}
            <button
              type="button"
              disabled={!previewUrl || isProcessing}
              onClick={handleConfirm}
              className="min-h-[42px] px-4 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] disabled:opacity-45 text-white dark:text-[#093626] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {insertAsNewPage ? <Sparkles className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" /> : <Check className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />}
              <span>
                {insertAsNewPage
                  ? t('צור עמוד לוח במחברת', 'Create Board Page')
                  : t('הכנס לעמוד הנוכחי', 'Insert Into Current Page')}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
