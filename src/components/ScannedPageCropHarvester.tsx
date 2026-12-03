import React, { useEffect, useRef, useState } from 'react';
import { Check, Crop, Sparkles, Trash2, X } from 'lucide-react';
import { extractInkFromRegion } from '../engine/imageTracing';
import {
  createDefaultCaptureGeometry,
  learn2DCompositeFormulaSample,
  learnBoxedGlyphs,
  learnWordOrLineSample,
  type HandwritingDNAStore,
} from '../engine/handwritingDNA';
import { pruneLearnedFromMissingQueue } from '../engine/handwritingGapAnalyzer';
import { has2DMathStructure } from '../engine/mathAST';
import { useLanguage } from '../i18n/LanguageContext';

export interface ScannedRegionInput {
  id: string;
  text: string;
  kind: 'text' | 'number' | 'formula';
  box_2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] 0..1000
}

interface CropCardItem {
  id: string;
  text: string;
  box_2d: [number, number, number, number];
  cropDataUrl: string;
  approved: boolean;
}

function cropRegionPreviewDataUrl(
  imgEl: HTMLImageElement,
  box: [number, number, number, number],
): string {
  const [ymin, xmin, ymax, xmax] = box;
  const natW = Math.max(1, imgEl.naturalWidth || imgEl.width);
  const natH = Math.max(1, imgEl.naturalHeight || imgEl.height);
  const sx = Math.max(0, Math.round((xmin / 1000) * natW));
  const sy = Math.max(0, Math.round((ymin / 1000) * natH));
  const sw = Math.max(24, Math.min(natW - sx, Math.round(((xmax - xmin) / 1000) * natW)));
  const sh = Math.max(20, Math.min(natH - sy, Math.round(((ymax - ymin) / 1000) * natH)));

  const canvas = document.createElement('canvas');
  const maxOutW = 320;
  const scale = Math.min(1, maxOutW / sw);
  canvas.width = Math.max(24, Math.round(sw * scale));
  canvas.height = Math.max(20, Math.round(sh * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.88);
}

interface ScannedPageCropHarvesterProps {
  imageUrl: string;
  detectedRegions: ScannedRegionInput[];
  dnaStore: HandwritingDNAStore;
  onSaveUpdatedStore: (nextStore: HandwritingDNAStore, summaryText: string) => void;
}

export function ScannedPageCropHarvester({
  imageUrl,
  detectedRegions,
  dnaStore,
  onSaveUpdatedStore,
}: ScannedPageCropHarvesterProps) {
  const { t } = useLanguage();
  const [cropModeActive, setCropModeActive] = useState(true);
  const [dragBox, setDragBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const isDraggingRef = useRef(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);

  const [manualCropPreview, setManualCropPreview] = useState<{
    box_2d: [number, number, number, number];
    cropDataUrl: string;
  } | null>(null);
  const [manualLabel, setManualLabel] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [cards, setCards] = useState<CropCardItem[]>([]);

  // Load image element and build clean visual crop cards from detectedRegions
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      loadedImgRef.current = img;
      // Filter to clean, readable words/letters/formulas (skip overly long noisy paragraphs)
      const cleanRegions = detectedRegions.filter((r) => {
        const txt = r.text.trim();
        return txt.length >= 1 && txt.length <= 34;
      });
      const built: CropCardItem[] = cleanRegions.slice(0, 18).map((reg) => ({
        id: reg.id,
        text: reg.text.trim(),
        box_2d: reg.box_2d,
        cropDataUrl: cropRegionPreviewDataUrl(img, reg.box_2d),
        approved: true,
      }));
      setCards(built);
    };
    img.src = imageUrl;
    return () => {
      cancelled = true;
    };
  }, [imageUrl, detectedRegions]);

  const toNormalizedCoords = (clientX: number, clientY: number) => {
    const el = overlayRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1000, Math.round(((clientX - rect.left) / Math.max(1, rect.width)) * 1000)));
    const y = Math.max(0, Math.min(1000, Math.round(((clientY - rect.top) / Math.max(1, rect.height)) * 1000)));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropModeActive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = toNormalizedCoords(e.clientX, e.clientY);
    isDraggingRef.current = true;
    setDragBox({ x0: x, y0: y, x1: x, y1: y });
    setSavedNotice(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || !dragBox) return;
    const { x, y } = toNormalizedCoords(e.clientX, e.clientY);
    setDragBox((prev) => (prev ? { ...prev, x1: x, y1: y } : null));
  };

  const handlePointerUp = () => {
    if (!isDraggingRef.current || !dragBox) return;
    isDraggingRef.current = false;
    const xmin = Math.min(dragBox.x0, dragBox.x1);
    const xmax = Math.max(dragBox.x0, dragBox.x1);
    const ymin = Math.min(dragBox.y0, dragBox.y1);
    const ymax = Math.max(dragBox.y0, dragBox.y1);
    if (xmax - xmin < 22 || ymax - ymin < 18) {
      setDragBox(null);
      return;
    }
    const box_2d: [number, number, number, number] = [ymin, xmin, ymax, xmax];
    const preview = loadedImgRef.current
      ? cropRegionPreviewDataUrl(loadedImgRef.current, box_2d)
      : '';
    setManualCropPreview({ box_2d, cropDataUrl: preview });
    setDragBox(null);
  };

  const learnSingleRegionIntoStore = async (
    store: HandwritingDNAStore,
    box_2d: [number, number, number, number],
    rawText: string,
  ): Promise<{ next: HandwritingDNAStore; learned: boolean }> => {
    const clean = rawText.trim();
    if (!clean) return { next: store, learned: false };
    const isRtl = /[\u0590-\u05FF]/.test(clean);
    const extracted = await extractInkFromRegion(imageUrl, box_2d, isRtl);
    if (extracted.rawStrokes.length === 0) {
      return { next: store, learned: false };
    }

    const chars = Array.from(clean);
    if (chars.length === 1 && !has2DMathStructure(clean)) {
      const w = Math.max(80, extracted.clusters[0]?.boxWidth || extracted.canvasHeight);
      const next = learnBoxedGlyphs(store, [
        {
          char: chars[0],
          strokes: extracted.rawStrokes,
          boxWidth: w,
          boxHeight: extracted.canvasHeight,
        },
      ]);
      return { next, learned: true };
    }

    if (has2DMathStructure(clean)) {
      const estW = Math.max(
        120,
        Math.round(
          extracted.clusters.reduce((acc, c) => acc + c.boxWidth, 0) ||
            extracted.canvasHeight * 2.2,
        ),
      );
      const next = learn2DCompositeFormulaSample(
        store,
        clean,
        extracted.rawStrokes,
        estW,
        extracted.canvasHeight,
      );
      return { next, learned: true };
    }

    const next = learnWordOrLineSample(
      store,
      clean,
      extracted.rawStrokes,
      extracted.canvasHeight,
    );
    return { next, learned: true };
  };

  const handleSaveManualCrop = async () => {
    if (!manualCropPreview || !manualLabel.trim()) return;
    setIsSaving(true);
    try {
      const { next, learned } = await learnSingleRegionIntoStore(
        dnaStore,
        manualCropPreview.box_2d,
        manualLabel,
      );
      if (learned) {
        pruneLearnedFromMissingQueue(next);
        const msg = t(
          `נלמד ישירות מהגזירה שלך: "${manualLabel.trim()}"!`,
          `Learned directly from your crop: "${manualLabel.trim()}"!`,
        );
        onSaveUpdatedStore(next, msg);
        setSavedNotice(msg);
        setManualCropPreview(null);
        setManualLabel('');
      } else {
        setSavedNotice(
          t(
            'לא זוהה דיו ברור בתוך המלבן שסימנת — נסה להקיף את האות/המילה קצת יותר מקרוב.',
            'No clear ink strokes found inside that box — try dragging slightly tighter around the word.',
          ),
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  const approvedCards = cards.filter((c) => c.approved && c.text.trim().length > 0);

  const handleSaveAllApprovedCards = async () => {
    if (approvedCards.length === 0) return;
    setIsSaving(true);
    try {
      let working = dnaStore;
      let count = 0;
      for (const card of approvedCards) {
        const res = await learnSingleRegionIntoStore(working, card.box_2d, card.text);
        if (res.learned) {
          working = res.next;
          count += 1;
        }
      }
      if (count > 0) {
        pruneLearnedFromMissingQueue(working);
        const msg = t(
          `נשמרו ${count} כרטיסיות כתב יד אמיתיות מתוך הדף למוח האישי שלך!`,
          `Saved ${count} authentic handwriting crops from your page to your Brain!`,
        );
        onSaveUpdatedStore(working, msg);
        setSavedNotice(msg);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Mode Bar Above Uploaded Page */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#093626] text-white rounded-xl px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs font-bold">
          <Crop className="w-4 h-4 text-[#A3E635] shrink-0" />
          <span>
            {t(
              'סמנו עם ה-Apple Pencil או האצבע מלבן סביב כל אות, מילה או נוסחה בדף כדי ללמד אותה ב-100% דיוק!',
              'Drag a box with Apple Pencil or finger around any letter, word, or formula on your page to learn it!',
            )}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCropModeActive((v) => !v)}
          className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer ketav-tactile ${
            cropModeActive
              ? 'bg-[#A3E635] text-[#093626]'
              : 'bg-white/15 text-white border border-white/20'
          }`}
        >
          {cropModeActive
            ? t('מצב גזירה פעיל', 'Crop Mode ON')
            : t('הפעל גזירה מהדף', 'Enable Crop Mode')}
        </button>
      </div>

      {/* Interactive Page Surface */}
      <div
        ref={overlayRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative w-full rounded-xl overflow-hidden border-2 border-[#D8D1C2] bg-white select-none ${
          cropModeActive ? 'ketav-ink-draw cursor-crosshair' : ''
        }`}
      >
        <img
          src={imageUrl}
          alt={t('דף כתב היד שהועלה', 'Uploaded handwritten page')}
          draggable={false}
          className="w-full max-h-[460px] object-contain block mx-auto pointer-events-none"
        />

        {/* Subtle Bounding Highlights for Approved Cards */}
        {cards.map(
          (c) =>
            c.approved && (
              <div
                key={`hl-${c.id}`}
                style={{
                  top: `${c.box_2d[0] / 10}%`,
                  left: `${c.box_2d[1] / 10}%`,
                  height: `${Math.max(2, (c.box_2d[2] - c.box_2d[0]) / 10)}%`,
                  width: `${Math.max(3, (c.box_2d[3] - c.box_2d[1]) / 10)}%`,
                }}
                className="absolute border border-[#65A30D]/75 bg-[#A3E635]/12 rounded pointer-events-none"
              />
            ),
        )}

        {/* Active Finger / Apple Pencil Crop Rectangle */}
        {dragBox && (
          <div
            style={{
              top: `${Math.min(dragBox.y0, dragBox.y1) / 10}%`,
              left: `${Math.min(dragBox.x0, dragBox.x1) / 10}%`,
              height: `${Math.abs(dragBox.y1 - dragBox.y0) / 10}%`,
              width: `${Math.abs(dragBox.x1 - dragBox.x0) / 10}%`,
            }}
            className="absolute border-2 border-[#093626] bg-[#A3E635]/25 rounded-lg pointer-events-none shadow-md"
          />
        )}
      </div>

      {/* Instant Manual Crop Pop-Card (Right After User Draws a Box) */}
      {manualCropPreview && (
        <div className="rounded-2xl bg-[#ECFCCB]/60 border-2 border-[#84CC16] p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {manualCropPreview.cropDataUrl && (
              <img
                src={manualCropPreview.cropDataUrl}
                alt="Cropped ink"
                className="h-14 max-w-[140px] object-contain rounded-lg bg-white border border-[#D8D1C2] p-1 shrink-0"
              />
            )}
            <input
              type="text"
              dir="auto"
              value={manualLabel}
              onChange={(e) => setManualLabel(e.target.value)}
              placeholder={t(
                'מה כתוב בחתיכה שגזרת? (למשל: א / שלום / x^2)',
                'What is written here? (e.g., a / Vector / x^2)',
              )}
              className="flex-1 min-w-[180px] rounded-xl bg-white border border-[#B8D78A] px-3 py-2 text-sm font-bold text-[#093626]"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!manualLabel.trim() || isSaving}
              onClick={() => void handleSaveManualCrop()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#093626] hover:bg-[#0E4A34] disabled:opacity-40 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ketav-tactile"
            >
              <Check className="w-4 h-4 text-[#A3E635]" />
              <span>{t('למד מהגזירה הזו', 'Learn This Crop')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setManualCropPreview(null);
                setManualLabel('');
              }}
              className="min-h-[40px] px-2.5 py-2 rounded-xl bg-white border border-[#DFD8CA] text-[#586A61] cursor-pointer"
              aria-label={t('בטל גזירה', 'Cancel crop')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {savedNotice && (
        <div className="rounded-xl bg-[#E9F2DD] border border-[#B8D78A] px-3.5 py-2.5 text-xs font-bold text-[#093626] flex items-center gap-2">
          <Check className="w-4 h-4 text-[#4D7C0F] shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Clean Visual Gallery of Auto-Extracted Words / Formulas From the Page */}
      {cards.length > 0 && (
        <div className="rounded-2xl bg-white/95 border border-[#DDD6C7] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#093626]">
              <Sparkles className="w-4 h-4 text-[#65A30D]" />
              <span>
                {t(
                  `חלקים נקיים שזיהיתי בדף שלך (${approvedCards.length} מאושרים) — אפשר לתקן טקסט או להסיר לפני שמירה:`,
                  `Clean handwriting pieces found on your page (${approvedCards.length} selected):`,
                )}
              </span>
            </div>
            <button
              type="button"
              disabled={approvedCards.length === 0 || isSaving}
              onClick={() => void handleSaveAllApprovedCards()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#093626] hover:bg-[#0E4A34] disabled:opacity-40 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ketav-tactile"
            >
              <Check className="w-4 h-4 text-[#A3E635]" />
              <span>
                {t(
                  `שמור את כל ה-${approvedCards.length} למוח כתב היד`,
                  `Save All ${approvedCards.length} to Handwriting Brain`,
                )}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {cards.map((card) => (
              <div
                key={card.id}
                className={`rounded-xl border p-2.5 space-y-2 transition-opacity ${
                  card.approved
                    ? 'bg-[#FAF7F0] border-[#C5DCA4]'
                    : 'bg-slate-50 border-slate-200 opacity-50'
                }`}
              >
                <div className="relative h-14 rounded-lg bg-white border border-[#E5DFD2] flex items-center justify-center overflow-hidden p-1">
                  {card.cropDataUrl ? (
                    <img
                      src={card.cropDataUrl}
                      alt={card.text}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-slate-400">{card.text}</span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setCards((prev) =>
                        prev.map((c) =>
                          c.id === card.id ? { ...c, approved: !c.approved } : c,
                        ),
                      )
                    }
                    title={card.approved ? t('הסר כרטיסייה זו', 'Skip this card') : t('החזר כרטיסייה', 'Include card')}
                    className="absolute top-1 end-1 w-6 h-6 rounded-md bg-white/90 border border-[#DFD8CA] flex items-center justify-center text-[#586A61] hover:text-red-600 cursor-pointer"
                  >
                    {card.approved ? <Trash2 className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                  </button>
                </div>

                <input
                  type="text"
                  dir="auto"
                  value={card.text}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCards((prev) =>
                      prev.map((c) => (c.id === card.id ? { ...c, text: val } : c)),
                    );
                  }}
                  className="w-full rounded-lg bg-white border border-[#DFD8CA] px-2 py-1 text-xs font-bold text-[#093626] text-center"
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
