import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignJustify,
  ArrowLeftRight,
  BarChart2,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Eraser,
  GripHorizontal,
  GripVertical,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Lasso,
  Lock,
  Mic,
  MoreHorizontal,
  Palette,
  Paperclip,
  PenLine,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Slash,
  Square,
  Table2,
  Type as TypeIcon,
  Undo2,
  Wand2,
} from 'lucide-react';
import type { PaperSettings, PaperStyle } from '../types';
import { useLanguage } from '../i18n/LanguageContext';
import type { InkStabilizationLevel } from '../engine/smoothInk';
import {
  clampToolbarPosition,
  computeDefaultToolbarPosition,
  computeSmartPopoverPlacement,
  loadSavedToolbarPosition,
  saveToolbarPosition,
  type FreeToolbarPosition,
  type ToolbarOrientation,
} from '../engine/toolbarPosition';

export type OrbitEditorTool =
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'rect'
  | 'circle'
  | 'text';

export interface InkColorOption {
  hex: string;
  labelHe: string;
  labelEn: string;
}

export interface FavoritePenSlot {
  tool: 'pen' | 'highlighter';
  color: string;
  width: number;
}

const DEFAULT_FAVORITE_SLOTS: FavoritePenSlot[] = [
  { tool: 'pen', color: '#0D2B20', width: 2.2 },
  { tool: 'pen', color: '#DC4C38', width: 2.4 },
  { tool: 'highlighter', color: '#FACC15', width: 18 },
];

const FAVORITES_STORAGE_KEY = 'ketavli_orbit_fav_pens_v1';

type ActivePopover = 'none' | 'insert' | 'more' | 'colors' | 'thickness';

interface InkOrbitToolbarProps {
  activeTool: OrbitEditorTool;
  onSelectTool: (tool: OrbitEditorTool) => void;
  activeColor: string;
  onSelectColor: (hex: string) => void;
  activeWidth: number;
  onChangeWidth: (width: number) => void;
  stabilizationLevel?: InkStabilizationLevel;
  onChangeStabilizationLevel?: (level: InkStabilizationLevel) => void;
  quickColors: InkColorOption[];
  penColors: InkColorOption[];
  highlighterColors: InkColorOption[];
  extendedColors: InkColorOption[];
  customColors: string[];
  onAddCustomColor: (hex: string) => void;
  canUndo?: boolean;
  onUndo: () => void;
  canRedo?: boolean;
  onRedo?: () => void;
  railEdge: 'left' | 'right';
  onToggleEdge: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  palmRejection: boolean;
  onTogglePalmRejection: () => void;
  holdToSnapEnabled: boolean;
  onToggleHoldToSnap: () => void;
  isRecordingVoice: boolean;
  onToggleVoice: () => void;
  paperSettings: PaperSettings;
  onChangePaperStyle: (style: PaperStyle) => void;
  onSketchCleanup: () => void;
  onAlignInkToLines?: () => void;
  onInsertImage: () => void;
  onInsertFormula: () => void;
  onInsertTable: () => void;
  onInsertChart: () => void;
  onInsertAttachment: () => void;
  onInsertTextBox: () => void;
  isWritingInk?: boolean;
  onApplyFavoritePreset?: (preset: FavoritePenSlot) => void;
  lassoTutorialActive?: boolean;
  onStartLassoTutorial?: () => void;
  companionSlot?: React.ReactNode;
}

const POPOVER_GLASS_CLASS =
  'bg-[#FAF8F2]/95 dark:bg-[#11201B]/95 dark:text-[#EAF3EE] backdrop-blur-xl border border-white/95 dark:border-[#2A453B] shadow-[0_20px_48px_-10px_rgba(9,54,38,0.22),0_4px_16px_-2px_rgba(9,54,38,0.08),0_0_0_1px_rgba(9,54,38,0.08)] dark:shadow-[0_20px_48px_-8px_rgba(0,0,0,0.55)]';

export function InkOrbitToolbar({
  activeTool,
  onSelectTool,
  activeColor,
  onSelectColor,
  activeWidth,
  onChangeWidth,
  stabilizationLevel = 'smooth',
  onChangeStabilizationLevel,
  quickColors,
  penColors,
  highlighterColors,
  extendedColors,
  customColors,
  onAddCustomColor,
  canUndo = true,
  onUndo,
  canRedo = false,
  onRedo,
  railEdge,
  onToggleEdge,
  collapsed,
  onToggleCollapsed,
  palmRejection,
  onTogglePalmRejection,
  holdToSnapEnabled,
  onToggleHoldToSnap,
  isRecordingVoice,
  onToggleVoice,
  paperSettings,
  onChangePaperStyle,
  onSketchCleanup,
  onAlignInkToLines,
  onInsertImage,
  onInsertFormula,
  onInsertTable,
  onInsertChart,
  onInsertAttachment,
  onInsertTextBox,
  isWritingInk = false,
  onApplyFavoritePreset,
  lassoTutorialActive = false,
  onStartLassoTutorial,
  companionSlot,
}: InkOrbitToolbarProps) {
  const { lang, t } = useLanguage();
  const [activePopover, setActivePopover] = useState<ActivePopover>('none');
  const [longPressLabel, setLongPressLabel] = useState<string | null>(null);
  const [dialDragging, setDialDragging] = useState(false);
  const [compactHeight, setCompactHeight] = useState(false);
  const [ultraCompact, setUltraCompact] = useState(false);
  const [radialOpen, setRadialOpen] = useState(false);
  const [isHoldingErase, setIsHoldingErase] = useState(false);
  const [railDragging, setRailDragging] = useState(false);
  const [workspaceSize, setWorkspaceSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));
  const [freePos, setFreePos] = useState<FreeToolbarPosition>(() => {
    const saved = loadSavedToolbarPosition();
    if (saved && saved.isCustom && typeof saved.x === 'number' && typeof saved.y === 'number') {
      return {
        x: saved.x,
        y: saved.y,
        orientation: saved.orientation ?? 'vertical',
        isCustom: true,
      };
    }
    const initW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const initH = typeof window !== 'undefined' ? window.innerHeight : 768;
    const def = computeDefaultToolbarPosition({
      railEdge,
      toolbarWidth: 66,
      toolbarHeight: 500,
      containerWidth: initW,
      containerHeight: initH,
    });
    return {
      x: def.x,
      y: def.y,
      orientation: saved?.orientation ?? 'vertical',
      isCustom: false,
    };
  });
  const [favoriteSlots, setFavoriteSlots] = useState<FavoritePenSlot[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === 3) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_FAVORITE_SLOTS;
  });

  const rootRef = useRef<HTMLDivElement | null>(null);
  const railBoxRef = useRef<HTMLDivElement | null>(null);
  const latestFreePosRef = useRef<FreeToolbarPosition>(freePos);
  latestFreePosRef.current = freePos;
  const showTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const dialStartRef = useRef<{ y: number; startW: number; didDrag: boolean } | null>(null);
  const railDragRef = useRef<{
    startX: number;
    startY: number;
    startPosX: number;
    startPosY: number;
    didDrag: boolean;
  } | null>(null);
  const orbDragRef = useRef<{
    startX: number;
    startY: number;
    startPosX: number;
    startPosY: number;
    didDrag: boolean;
  } | null>(null);
  const holdEraseRef = useRef<{
    prevTool: OrbitEditorTool;
    downAt: number;
    active: boolean;
    cleanupWindow: (() => void) | null;
  } | null>(null);
  const holdEraseTimerRef = useRef<number | null>(null);
  const favHoldTimerRef = useRef<number | null>(null);
  const favSavedSlotRef = useRef<boolean>(false);

  const isHorizontal = !collapsed && freePos.orientation === 'horizontal';
  const isHighlighterActive = activeTool === 'highlighter';
  const minW = isHighlighterActive ? 8 : 1.2;
  const maxW = isHighlighterActive ? 32 : 6.0;
  const widthPresets = isHighlighterActive
    ? [
        { val: 10, label: t('צר', 'Thin') },
        { val: 16, label: t('רגיל', 'Std') },
        { val: 22, label: t('רחב', 'Wide') },
        { val: 28, label: t('עבה', 'Broad') },
      ]
    : [
        { val: 1.5, label: t('דק', 'Fine') },
        { val: 2.4, label: t('רגיל', 'Med') },
        { val: 3.6, label: t('מודגש', 'Bold') },
        { val: 5.0, label: t('טוש', 'Marker') },
      ];

  const getContainerAndToolbarSize = useCallback(() => {
    const parent = rootRef.current?.parentElement;
    const containerWidth = parent?.clientWidth || window.innerWidth || 1024;
    const containerHeight = parent?.clientHeight || window.innerHeight || 768;
    const measuredW = rootRef.current?.offsetWidth || railBoxRef.current?.offsetWidth || 0;
    const measuredH = rootRef.current?.offsetHeight || railBoxRef.current?.offsetHeight || 0;
    const fallbackW = collapsed ? 56 : isHorizontal ? Math.min(540, containerWidth - 24) : 64;
    const fallbackH = collapsed ? 110 : isHorizontal ? 62 : 480;
    return {
      containerWidth,
      containerHeight,
      toolbarWidth: measuredW > 16 ? measuredW : fallbackW,
      toolbarHeight: measuredH > 16 ? measuredH : fallbackH,
    };
  }, [collapsed, isHorizontal]);

  useEffect(() => {
    const updateSize = () => {
      const dims = getContainerAndToolbarSize();
      setWorkspaceSize({ width: dims.containerWidth, height: dims.containerHeight });
      setUltraCompact(dims.containerHeight < 540);
      setCompactHeight(dims.containerHeight < 760);
      setFreePos((prev) => {
        const nextCoords = prev.isCustom
          ? clampToolbarPosition({
              x: prev.x,
              y: prev.y,
              toolbarWidth: dims.toolbarWidth,
              toolbarHeight: dims.toolbarHeight,
              containerWidth: dims.containerWidth,
              containerHeight: dims.containerHeight,
            })
          : computeDefaultToolbarPosition({
              railEdge,
              toolbarWidth: dims.toolbarWidth,
              toolbarHeight: dims.toolbarHeight,
              containerWidth: dims.containerWidth,
              containerHeight: dims.containerHeight,
            });
        if (nextCoords.x === prev.x && nextCoords.y === prev.y) return prev;
        const next = { ...prev, x: nextCoords.x, y: nextCoords.y };
        latestFreePosRef.current = next;
        return next;
      });
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateSize);
      if (rootRef.current?.parentElement) ro.observe(rootRef.current.parentElement);
      if (railBoxRef.current) ro.observe(railBoxRef.current);
    }
    return () => {
      window.removeEventListener('resize', updateSize);
      ro?.disconnect();
    };
  }, [collapsed, freePos.orientation, getContainerAndToolbarSize, railEdge]);

  useEffect(() => {
    if (activePopover === 'none' && !radialOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setActivePopover('none');
        setRadialOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePopover('none');
        setRadialOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activePopover, radialOpen]);

  useEffect(() => {
    return () => {
      if (showTimerRef.current) window.clearTimeout(showTimerRef.current);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (holdEraseTimerRef.current) window.clearTimeout(holdEraseTimerRef.current);
      if (favHoldTimerRef.current) window.clearTimeout(favHoldTimerRef.current);
      holdEraseRef.current?.cleanupWindow?.();
    };
  }, []);

  const startLongPress = (label: string) => {
    if (showTimerRef.current) window.clearTimeout(showTimerRef.current);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    showTimerRef.current = window.setTimeout(() => {
      setLongPressLabel(label);
      hideTimerRef.current = window.setTimeout(() => {
        setLongPressLabel(null);
      }, 2200);
    }, 460);
  };

  const clearLongPress = () => {
    if (showTimerRef.current) {
      window.clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setLongPressLabel(null);
    }, 450);
  };

  const dismissLabelImmediately = () => {
    if (showTimerRef.current) {
      window.clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setLongPressLabel(null);
  };

  const togglePopover = (target: ActivePopover) => {
    dismissLabelImmediately();
    setActivePopover((curr) => (curr === target ? 'none' : target));
  };

  const closeMenusAfterAction = () => {
    setActivePopover('none');
  };

  const widthPct = Math.min(
    100,
    Math.max(8, Math.round(((activeWidth - minW) / Math.max(0.5, maxW - minW)) * 100)),
  );
  const dotSizePx = isHighlighterActive
    ? Math.round(Math.min(20, Math.max(9, activeWidth * 0.65)))
    : Math.round(Math.min(16, Math.max(5, activeWidth * 2.5)));

  const smartPlacement = useMemo(() => {
    const toolbarWidth = rootRef.current?.offsetWidth || (collapsed ? 56 : isHorizontal ? 460 : 64);
    const toolbarHeight = rootRef.current?.offsetHeight || (collapsed ? 110 : isHorizontal ? 60 : 480);
    return computeSmartPopoverPlacement({
      x: freePos.x,
      y: freePos.y,
      toolbarWidth,
      toolbarHeight,
      containerWidth: workspaceSize.width,
      containerHeight: workspaceSize.height,
      orientation: isHorizontal ? 'horizontal' : 'vertical',
    });
  }, [collapsed, freePos.x, freePos.y, isHorizontal, workspaceSize.height, workspaceSize.width]);

  const railSidePopoverPos = useMemo(() => {
    if (smartPlacement.side === 'right') return 'left-full ml-3';
    if (smartPlacement.side === 'left') return 'right-full mr-3';
    if (smartPlacement.side === 'bottom') {
      const horizAlign =
        smartPlacement.align === 'start'
          ? 'left-0'
          : smartPlacement.align === 'end'
            ? 'right-0'
            : 'left-1/2 -translate-x-1/2';
      return `top-full mt-3 ${horizAlign}`;
    }
    const horizAlign =
      smartPlacement.align === 'start'
        ? 'left-0'
        : smartPlacement.align === 'end'
          ? 'right-0'
          : 'left-1/2 -translate-x-1/2';
    return `bottom-full mb-3 ${horizAlign}`;
  }, [smartPlacement.align, smartPlacement.side]);

  const popoverVerticalEdge =
    smartPlacement.side === 'left' || smartPlacement.side === 'right'
      ? smartPlacement.align === 'start'
        ? 'top-0'
        : 'bottom-0'
      : '';

  const insertPopoverCrossAlign =
    smartPlacement.side === 'left' || smartPlacement.side === 'right'
      ? 'top-1/2 -translate-y-1/2'
      : '';

  const shouldGhost =
    isWritingInk &&
    activePopover === 'none' &&
    !dialDragging &&
    !railDragging &&
    !radialOpen &&
    !isHoldingErase;

  const flashTooltip = (label: string, ms = 1800) => {
    if (showTimerRef.current) window.clearTimeout(showTimerRef.current);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setLongPressLabel(label);
    hideTimerRef.current = window.setTimeout(() => {
      setLongPressLabel(null);
    }, ms);
  };

  const applyFavoriteSlot = (slot: FavoritePenSlot) => {
    setActivePopover('none');
    if (onApplyFavoritePreset) {
      onApplyFavoritePreset(slot);
    } else {
      onSelectTool(slot.tool);
      onSelectColor(slot.color);
      onChangeWidth(slot.width);
    }
  };

  const saveCurrentToFavoriteSlot = (idx: number) => {
    const saveTool: 'pen' | 'highlighter' = activeTool === 'highlighter' ? 'highlighter' : 'pen';
    const nextSlot: FavoritePenSlot = {
      tool: saveTool,
      color: activeColor,
      width: Number(activeWidth.toFixed(1)),
    };
    setFavoriteSlots((prev) => {
      const next = prev.map((s, i) => (i === idx ? nextSlot : s));
      try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
      return next;
    });
    flashTooltip(
      t(`נשמר בעט מועדף #${idx + 1}`, `Saved to favorite slot #${idx + 1}`),
      1900,
    );
  };

  const resetToolbarPosition = (targetEdge?: 'left' | 'right') => {
    const dims = getContainerAndToolbarSize();
    const edgeToUse = targetEdge ?? railEdge;
    const def = computeDefaultToolbarPosition({
      railEdge: edgeToUse,
      toolbarWidth: 64,
      toolbarHeight: 480,
      containerWidth: dims.containerWidth,
      containerHeight: dims.containerHeight,
    });
    const next: FreeToolbarPosition = {
      x: def.x,
      y: def.y,
      orientation: 'vertical',
      isCustom: false,
    };
    latestFreePosRef.current = next;
    setFreePos(next);
    saveToolbarPosition(next);
    setActivePopover('none');
    flashTooltip(t('מיקום הסרגל אופס', 'Toolbar position reset'), 1400);
  };

  const handleToggleOrientation = () => {
    const nextOrientation: ToolbarOrientation =
      latestFreePosRef.current.orientation === 'vertical' ? 'horizontal' : 'vertical';
    const dims = getContainerAndToolbarSize();
    const estW = nextOrientation === 'horizontal' ? Math.min(540, dims.containerWidth - 24) : 64;
    const estH = nextOrientation === 'horizontal' ? 62 : 480;
    const clamped = clampToolbarPosition({
      x: latestFreePosRef.current.x,
      y: latestFreePosRef.current.y,
      toolbarWidth: estW,
      toolbarHeight: estH,
      containerWidth: dims.containerWidth,
      containerHeight: dims.containerHeight,
    });
    const next: FreeToolbarPosition = {
      x: clamped.x,
      y: clamped.y,
      orientation: nextOrientation,
      isCustom: true,
    };
    latestFreePosRef.current = next;
    setFreePos(next);
    saveToolbarPosition(next);
    setActivePopover('none');
    flashTooltip(
      nextOrientation === 'horizontal'
        ? t('סרגל אופקי — גרור לכל מקום', 'Horizontal bar — drag anywhere')
        : t('סרגל אנכי — גרור לכל מקום', 'Vertical rail — drag anywhere'),
      1500,
    );
  };

  const handleEdgeSwitchClick = () => {
    const nextEdge = railEdge === 'left' ? 'right' : 'left';
    onToggleEdge();
    resetToolbarPosition(nextEdge);
  };

  const handleRailDragStart = (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointers
    }
    railDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startPosX: latestFreePosRef.current.x,
      startPosY: latestFreePosRef.current.y,
      didDrag: false,
    };
  };

  const handleRailDragMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = railDragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.didDrag && Math.hypot(dx, dy) < 4) return;
    if (!drag.didDrag) {
      drag.didDrag = true;
      setRailDragging(true);
      setActivePopover('none');
    }
    const dims = getContainerAndToolbarSize();
    const clamped = clampToolbarPosition({
      x: drag.startPosX + dx,
      y: drag.startPosY + dy,
      toolbarWidth: dims.toolbarWidth,
      toolbarHeight: dims.toolbarHeight,
      containerWidth: dims.containerWidth,
      containerHeight: dims.containerHeight,
    });
    const next: FreeToolbarPosition = {
      ...latestFreePosRef.current,
      x: clamped.x,
      y: clamped.y,
      isCustom: true,
    };
    latestFreePosRef.current = next;
    setFreePos(next);
  };

  const handleRailDragEnd = (e: React.PointerEvent<HTMLElement>) => {
    const drag = railDragRef.current;
    if (!drag) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (drag.didDrag) {
      saveToolbarPosition(latestFreePosRef.current);
    }
    railDragRef.current = null;
    setRailDragging(false);
  };

  if (collapsed) {
    const radialItems: Array<{
      id: string;
      label: string;
      active: boolean;
      disabled?: boolean;
      angleDeg: number;
      icon: React.ReactNode;
      onClick: () => void;
    }> = [
      {
        id: 'pen',
        label: t('עט', 'Pen'),
        active: activeTool === 'pen',
        angleDeg: -58,
        icon: <PenLine className="w-4 h-4" />,
        onClick: () => {
          onSelectTool('pen');
          setRadialOpen(false);
        },
      },
      {
        id: 'highlighter',
        label: t('מרקר', 'Highlighter'),
        active: activeTool === 'highlighter',
        angleDeg: -29,
        icon: <Highlighter className="w-4 h-4" />,
        onClick: () => {
          onSelectTool('highlighter');
          setRadialOpen(false);
        },
      },
      {
        id: 'eraser',
        label: t('מחק', 'Eraser'),
        active: activeTool === 'eraser',
        angleDeg: 0,
        icon: <Eraser className="w-4 h-4" />,
        onClick: () => {
          onSelectTool('eraser');
          setRadialOpen(false);
        },
      },
      {
        id: 'select',
        label: t('לאסו', 'Lasso'),
        active: activeTool === 'select',
        angleDeg: 29,
        icon: <Lasso className="w-4 h-4" />,
        onClick: () => {
          onSelectTool('select');
          setRadialOpen(false);
        },
      },
      {
        id: 'undo',
        label: t('בטל', 'Undo'),
        active: false,
        disabled: !canUndo,
        angleDeg: 58,
        icon: <Undo2 className="w-4 h-4" />,
        onClick: () => {
          if (canUndo) onUndo();
          setRadialOpen(false);
        },
      },
    ];
    const radiusPx = 80;
    const dirSign = smartPlacement.radialDirX;

    return (
      <div
        ref={rootRef}
        style={{
          left: 0,
          top: 0,
          transform: `translate3d(${freePos.x}px, ${freePos.y}px, 0)`,
        }}
        className={`pointer-events-none absolute z-40 flex flex-col items-center gap-2 no-print transition-opacity duration-200 ${
          shouldGhost ? 'opacity-65 hover:opacity-100' : 'opacity-100'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div ref={railBoxRef} className="relative flex items-center justify-center">
          {/* True Ink Orbit Radial Arc (fans inward away from whichever screen edge the orb is near) */}
          {radialOpen &&
            radialItems.map((item) => {
              const rad = (item.angleDeg * Math.PI) / 180;
              const tx = Math.round(Math.cos(rad) * radiusPx * dirSign);
              const ty = Math.round(Math.sin(rad) * radiusPx);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={item.onClick}
                  title={item.label}
                  aria-label={item.label}
                  style={{
                    transform: `translate(${tx}px, ${ty}px)`,
                  }}
                  className={`pointer-events-auto absolute w-9 h-9 rounded-full flex items-center justify-center shadow-lg transition-all cursor-pointer disabled:opacity-35 ${
                    item.active
                      ? 'bg-[#093626] text-[#A3E635] border border-[#84CC16] ring-2 ring-[#84CC16]/40'
                      : `${POPOVER_GLASS_CLASS} text-[#093626] hover:bg-white`
                  }`}
                >
                  {item.icon}
                </button>
              );
            })}

          {/* Primary Collapsed Ink Orbit Orb (Tap for quick arc, drag freely in 2D anywhere on screen) */}
          <button
            type="button"
            onPointerDown={(e) => {
              orbDragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                startPosX: latestFreePosRef.current.x,
                startPosY: latestFreePosRef.current.y,
                didDrag: false,
              };
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }}
            onPointerMove={(e) => {
              const drag = orbDragRef.current;
              if (!drag) return;
              const dx = e.clientX - drag.startX;
              const dy = e.clientY - drag.startY;
              if (!drag.didDrag && Math.hypot(dx, dy) < 6) return;
              if (!drag.didDrag) {
                drag.didDrag = true;
                setRadialOpen(false);
              }
              const dims = getContainerAndToolbarSize();
              const clamped = clampToolbarPosition({
                x: drag.startPosX + dx,
                y: drag.startPosY + dy,
                toolbarWidth: dims.toolbarWidth,
                toolbarHeight: dims.toolbarHeight,
                containerWidth: dims.containerWidth,
                containerHeight: dims.containerHeight,
              });
              const next: FreeToolbarPosition = {
                ...latestFreePosRef.current,
                x: clamped.x,
                y: clamped.y,
                isCustom: true,
              };
              latestFreePosRef.current = next;
              setFreePos(next);
            }}
            onPointerUp={(e) => {
              const drag = orbDragRef.current;
              orbDragRef.current = null;
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // ignore
              }
              if (drag?.didDrag) {
                saveToolbarPosition(latestFreePosRef.current);
              } else {
                setRadialOpen((v) => !v);
              }
            }}
            onPointerCancel={() => {
              orbDragRef.current = null;
            }}
            onClick={(e) => {
              if (e.detail === 0) setRadialOpen((v) => !v);
            }}
            title={t('קשת Ink Orbit — לחיצה לקיצורים, גרירה חופשית לכל מקום במסך', 'Ink Orbit Arc — tap for quick arc, drag anywhere on screen')}
            aria-label={t('קשת Ink Orbit', 'Ink Orbit quick arc')}
            aria-expanded={radialOpen}
            className={`touch-none pointer-events-auto w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-grab active:cursor-grabbing shadow-lg ${
              radialOpen
                ? 'bg-[#093626] text-[#A3E635] border border-[#84CC16] ring-2 ring-[#84CC16]/40'
                : 'ketav-glass-pill text-[#093626] hover:bg-white/90'
            }`}
          >
            <span
              className="w-5 h-5 rounded-full border-2 border-white shadow-inner flex items-center justify-center"
              style={{ backgroundColor: activeTool === 'eraser' ? '#64748B' : activeColor }}
            />
          </button>
        </div>

        {/* Quick Expand Full Rail Pill */}
        <button
          type="button"
          onClick={() => {
            setRadialOpen(false);
            onToggleCollapsed();
          }}
          title={t('פתח סרגל Ink Orbit המלא', 'Expand full Ink Orbit rail')}
          aria-label={t('פתח סרגל מלא', 'Expand full rail')}
          className="pointer-events-auto ketav-glass-pill w-8 h-8 rounded-full flex items-center justify-center text-[#093626] hover:bg-white/90 transition-all cursor-pointer"
        >
          {dirSign > 0 ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>

        {companionSlot && <div className="pointer-events-auto">{companionSlot}</div>}
      </div>
    );
  }

  const coreButtonClass = (active: boolean, limeHalo = true, disabled = false) =>
    `${
      ultraCompact
        ? 'w-7 h-7'
        : compactHeight
          ? 'w-8 h-8'
          : 'w-9 h-9 sm:w-10 sm:h-10'
    } rounded-full flex items-center justify-center transition-all duration-150 relative shrink-0 ${
      disabled
        ? 'opacity-35 cursor-not-allowed text-[#4B6156]'
        : active
          ? limeHalo
            ? 'bg-gradient-to-b from-[#ECFCCB]/95 to-[#D9F99D]/80 text-[#093626] ring-1 ring-[#84CC16]/90 shadow-[0_4px_12px_rgba(132,204,22,0.28),inset_0_1px_0_rgba(255,255,255,0.85)] cursor-pointer'
            : 'bg-gradient-to-b from-[#FEF3C7]/95 to-[#FDE68A]/80 text-[#78350F] ring-1 ring-[#F59E0B]/85 shadow-[0_4px_12px_rgba(245,158,11,0.22),inset_0_1px_0_rgba(255,255,255,0.85)] cursor-pointer'
          : 'text-[#163125]/85 hover:text-[#093626] hover:bg-white/70 hover:shadow-2xs cursor-pointer'
    }`;

  const renderSwatchButton = (col: InkColorOption, large = false) => {
    const label = lang === 'en' ? col.labelEn : col.labelHe;
    const isSelected = activeColor.toLowerCase() === col.hex.toLowerCase();
    return (
      <button
        key={col.hex}
        type="button"
        onClick={() => {
          onSelectColor(col.hex);
          if (activeTool === 'eraser' || activeTool === 'select') {
            onSelectTool('pen');
          }
        }}
        title={label}
        aria-label={label}
        aria-pressed={isSelected}
        className={`${
          large
            ? 'w-7 h-7'
            : ultraCompact
              ? 'w-4.5 h-4.5'
              : compactHeight
                ? 'w-5 h-5'
                : 'w-[22px] h-[22px] sm:w-[23px] sm:h-[23px]'
        } rounded-full border border-black/15 dark:border-white/20 cursor-pointer transition-transform flex items-center justify-center ${
          isSelected
            ? 'ring-2 ring-offset-1 ring-offset-white/90 dark:ring-offset-[#11201B] ring-[#84CC16] scale-110 shadow-xs'
            : 'opacity-92 hover:opacity-100 hover:scale-105'
        }`}
        style={{ backgroundColor: col.hex }}
      >
        {large && isSelected && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
      </button>
    );
  };

  const renderInsertActionButtons = () => (
    <>
      <button
        type="button"
        onClick={() => {
          closeMenusAfterAction();
          onInsertImage();
        }}
        title={t('הוסף תמונה', 'Insert photo')}
        aria-label={t('הוסף תמונה', 'Insert photo')}
        className="w-10 h-10 sm:w-11 sm:h-11 rounded-full hover:bg-white/80 dark:hover:bg-[#1C332B] text-[#163125] dark:text-[#EAF3EE] flex items-center justify-center transition-colors cursor-pointer shrink-0"
      >
        <ImageIcon className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
      </button>

      <button
        type="button"
        onClick={() => {
          closeMenusAfterAction();
          onInsertFormula();
        }}
        title={t('הוסף נוסחה מתמטית', 'Insert formula (√x)')}
        aria-label={t('הוסף נוסחה', 'Insert formula')}
        className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gradient-to-b from-[#ECFCCB]/95 to-[#D9F99D]/80 ring-1 ring-[#84CC16]/90 text-[#093626] flex items-center justify-center font-math text-sm sm:text-base font-bold shadow-[0_4px_12px_rgba(132,204,22,0.25),inset_0_1px_0_rgba(255,255,255,0.85)] transition-transform hover:scale-105 cursor-pointer shrink-0"
      >
        √x
      </button>

      <button
        type="button"
        onClick={() => {
          closeMenusAfterAction();
          onInsertTable();
        }}
        title={t('הוסף טבלת נתונים', 'Insert table')}
        aria-label={t('הוסף טבלה', 'Insert table')}
        className="w-10 h-10 sm:w-11 sm:h-11 rounded-full hover:bg-white/80 dark:hover:bg-[#1C332B] text-[#163125] dark:text-[#EAF3EE] flex items-center justify-center transition-colors cursor-pointer shrink-0"
      >
        <Table2 className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
      </button>

      <button
        type="button"
        onClick={() => {
          closeMenusAfterAction();
          onInsertChart();
        }}
        title={t('הוסף גרף או מערכת צירים', 'Insert chart or graph')}
        aria-label={t('הוסף גרף', 'Insert chart')}
        className="w-10 h-10 sm:w-11 sm:h-11 rounded-full hover:bg-white/80 dark:hover:bg-[#1C332B] text-[#163125] dark:text-[#EAF3EE] flex items-center justify-center transition-colors cursor-pointer shrink-0"
      >
        <BarChart2 className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
      </button>

      <button
        type="button"
        onClick={() => {
          closeMenusAfterAction();
          onInsertAttachment();
        }}
        title={t('צרף קובץ או מסמך לדף', 'Attach file or PDF to page')}
        aria-label={t('צרף קובץ', 'Attach file')}
        className="w-10 h-10 sm:w-11 sm:h-11 rounded-full hover:bg-white/80 dark:hover:bg-[#1C332B] text-[#163125] dark:text-[#EAF3EE] flex items-center justify-center transition-colors cursor-pointer shrink-0"
      >
        <Paperclip className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
      </button>

      <button
        type="button"
        onClick={() => setActivePopover((p) => (p === 'more' ? 'insert' : 'more'))}
        title={t('עוד כלים (טקסט, צורות, הקלטה ותבנית דף)', 'More tools (Text, Shapes, Recording & Template)')}
        aria-label={t('עוד אפשרויות הוספה', 'More insert options')}
        aria-expanded={activePopover === 'more'}
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
          activePopover === 'more' ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] shadow-sm' : 'hover:bg-white/80 dark:hover:bg-[#1C332B] text-[#163125] dark:text-[#EAF3EE]'
        }`}
      >
        <MoreHorizontal className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
      </button>
    </>
  );

  const iconSizeClass = ultraCompact ? 'w-4 h-4' : 'w-[18px] h-[18px] sm:w-5 sm:h-5';

  return (
    <div
      ref={rootRef}
      style={{
        left: 0,
        top: 0,
        transform: `translate3d(${freePos.x}px, ${freePos.y}px, 0)`,
      }}
      className={`pointer-events-none absolute z-40 flex flex-col items-center select-none no-print transition-opacity duration-200 ${
        shouldGhost ? 'opacity-65 hover:opacity-100' : 'opacity-100'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Primary Studio Liquid-Glass Free-Floating Rail (vertical or horizontal, draggable anywhere in 2D) */}
      <div
        ref={railBoxRef}
        className={`pointer-events-auto relative ${
          isHorizontal
            ? 'max-w-[calc(100vw-20px)] rounded-[32px] px-2 py-1.5 gap-1 flex flex-row items-center flex-wrap sm:flex-nowrap'
            : ultraCompact
              ? 'w-[52px] rounded-[26px] py-1 px-1 gap-0.5 flex flex-col items-center'
              : compactHeight
                ? 'w-[56px] rounded-[28px] py-1.5 px-1 gap-0.5 flex flex-col items-center'
                : 'w-[60px] sm:w-[66px] rounded-[34px] py-2 px-1.5 gap-1 flex flex-col items-center'
        } ${railDragging ? 'ring-2 ring-[#84CC16]/70 shadow-2xl scale-[1.01]' : ''}`}
      >
        <div
          aria-hidden="true"
          className="ketav-glass-pill absolute inset-0 rounded-[inherit] pointer-events-none"
        />

        {/* Floating Tooltip Helper (clean timer, zero stuck state) */}
        {(longPressLabel || dialDragging || isHoldingErase) && (
          <div
            className={`absolute ${
              isHorizontal ? '' : 'top-3'
            } ${railSidePopoverPos} z-50 px-3 py-1.5 rounded-xl bg-[#093626]/95 backdrop-blur-md text-white text-xs font-semibold shadow-lg whitespace-nowrap pointer-events-none`}
          >
            {isHoldingErase
              ? t('מחק רגעי פעיל — שחרר לחזרה לעט', 'Hold-to-Erase active — release for pen')
              : dialDragging
                ? t(
                    `עובי קו: ${isHighlighterActive ? Math.round(activeWidth) : activeWidth.toFixed(1)} px`,
                    `Width: ${isHighlighterActive ? Math.round(activeWidth) : activeWidth.toFixed(1)} px`,
                  )
                : longPressLabel}
          </div>
        )}

        {/* Free-Floating 2D Finger Drag Handle + Orientation Toggle + Edge Reset + Stylus-Lock + Collapse */}
        <div
          className={`relative z-10 flex ${
            isHorizontal ? 'flex-row items-center gap-1' : 'flex-col items-center gap-0.5 w-full'
          }`}
        >
          <button
            type="button"
            onPointerDown={handleRailDragStart}
            onPointerMove={handleRailDragMove}
            onPointerUp={handleRailDragEnd}
            onPointerCancel={handleRailDragEnd}
            onDoubleClick={() => resetToolbarPosition()}
            title={t(
              'גרור באצבע לכל מקום במסך (לחיצה כפולה לאיפוס מיקום)',
              'Drag with finger anywhere on screen (double-tap to reset)',
            )}
            aria-label={t('גרור סרגל לכל מקום במסך', 'Drag toolbar anywhere on screen')}
            className={`${
              isHorizontal
                ? 'w-7 h-9 [@media(pointer:coarse)]:w-9 [@media(pointer:coarse)]:h-10'
                : 'w-11 h-7 [@media(pointer:coarse)]:h-8'
            } rounded-full flex items-center justify-center touch-none transition-colors ${
              railDragging
                ? 'bg-[#093626] text-[#A3E635] cursor-grabbing shadow-sm'
                : 'bg-[#093626]/[0.06] dark:bg-white/[0.08] text-[#4B6156] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-white hover:bg-[#093626]/12 cursor-grab'
            }`}
          >
            {isHorizontal ? (
              <GripVertical className="w-4 h-4" />
            ) : (
              <GripHorizontal className="w-4 h-4" />
            )}
          </button>

          <div className="flex items-center justify-center gap-0.5 px-1 py-0.5 rounded-full bg-[#093626]/[0.05] dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={handleToggleOrientation}
              title={
                isHorizontal
                  ? t('הפוך לסרגל אנכי', 'Switch to vertical rail')
                  : t('הפוך לסרגל אופקי (לראש/תחתית המסך)', 'Switch to horizontal bar (top/bottom)')
              }
              aria-label={t('שנה כיוון סרגל (אנכי/אופקי)', 'Toggle toolbar orientation')}
              className="w-6 h-6 [@media(pointer:coarse)]:w-8 [@media(pointer:coarse)]:h-8 ketav-tactile rounded-full text-[#4B6156] dark:text-[#B4C8BE] hover:text-[#093626] dark:hover:text-white hover:bg-white/80 dark:hover:bg-[#1C332B] flex items-center justify-center cursor-pointer transition-colors"
            >
              <RotateCw className="w-3 h-3 [@media(pointer:coarse)]:w-3.5 [@media(pointer:coarse)]:h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleEdgeSwitchClick}
              title={t('הצמד לצד השני של המסך', 'Dock to opposite edge')}
              aria-label={t('העבר סרגל לצד השני', 'Move rail to opposite edge')}
              className="w-6 h-6 [@media(pointer:coarse)]:w-8 [@media(pointer:coarse)]:h-8 ketav-tactile rounded-full text-[#4B6156] dark:text-[#B4C8BE] hover:text-[#093626] dark:hover:text-white hover:bg-white/80 dark:hover:bg-[#1C332B] flex items-center justify-center cursor-pointer transition-colors"
            >
              <ArrowLeftRight className="w-3 h-3 [@media(pointer:coarse)]:w-3.5 [@media(pointer:coarse)]:h-3.5" />
            </button>
            <button
              type="button"
              onClick={onTogglePalmRejection}
              aria-pressed={palmRejection}
              title={
                palmRejection
                  ? t('דחיית כף יד פעילה (עט חכם בלבד · אצבע גוללת) — לחץ לציור גם באצבע', 'Palm rejection ON (Stylus draws · Finger scrolls) — click to allow finger drawing')
                  : t('הפעל דחיית כף יד (Apple Pencil / S Pen כותב · אצבע גוללת)', 'Enable palm rejection (Stylus draws · Finger scrolls)')
              }
              aria-label={t('דחיית כף יד ונעילת עט חכם', 'Stylus palm rejection lock')}
              className={`w-6 h-6 [@media(pointer:coarse)]:w-8 [@media(pointer:coarse)]:h-8 ketav-tactile rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                palmRejection
                  ? 'bg-[#ECFCCB] dark:bg-[#A3E635] text-[#4D7C0F] dark:text-[#093626] ring-1 ring-[#84CC16]'
                  : 'text-[#4B6156] dark:text-[#B4C8BE] hover:text-[#093626] dark:hover:text-white hover:bg-white/80 dark:hover:bg-[#1C332B]'
              }`}
            >
              {palmRejection ? (
                <Lock className="w-3 h-3 [@media(pointer:coarse)]:w-3.5 [@media(pointer:coarse)]:h-3.5" />
              ) : (
                <Hand className="w-3 h-3 [@media(pointer:coarse)]:w-3.5 [@media(pointer:coarse)]:h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleCollapsed}
              title={t('כווץ לקשת Ink Orbit', 'Collapse to Ink Orbit arc')}
              aria-label={t('כווץ סרגל למיקוד', 'Collapse rail for focus')}
              className="w-6 h-6 [@media(pointer:coarse)]:w-8 [@media(pointer:coarse)]:h-8 ketav-tactile rounded-full text-[#4B6156] dark:text-[#B4C8BE] hover:text-[#093626] dark:hover:text-white hover:bg-white/80 dark:hover:bg-[#1C332B] flex items-center justify-center cursor-pointer transition-colors"
            >
              {smartPlacement.radialDirX > 0 ? (
                <ChevronLeft className="w-3.5 h-3.5 [@media(pointer:coarse)]:w-4 [@media(pointer:coarse)]:h-4" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 [@media(pointer:coarse)]:w-4 [@media(pointer:coarse)]:h-4" />
              )}
            </button>
          </div>
        </div>

        {/* 1. Pen */}
        <button
          type="button"
          onClick={() => {
            onSelectTool('pen');
            setActivePopover('none');
          }}
          onPointerDown={() => startLongPress(t('עט כתיבה (P)', 'Pen (P)'))}
          onPointerUp={clearLongPress}
          onPointerLeave={clearLongPress}
          title={t('עט כתיבה (P)', 'Pen (P)')}
          aria-label={t('עט כתיבה', 'Pen')}
          aria-pressed={activeTool === 'pen'}
          className={`relative z-10 ${coreButtonClass(activeTool === 'pen')}`}
        >
          <PenLine className={iconSizeClass} />
        </button>

        {/* 2. Highlighter */}
        <button
          type="button"
          onClick={() => {
            onSelectTool('highlighter');
            setActivePopover('none');
          }}
          onPointerDown={() => startLongPress(t('מרקר הדגשה (H)', 'Highlighter (H)'))}
          onPointerUp={clearLongPress}
          onPointerLeave={clearLongPress}
          title={t('מרקר הדגשה (H)', 'Highlighter (H)')}
          aria-label={t('מרקר הדגשה', 'Highlighter')}
          aria-pressed={activeTool === 'highlighter'}
          className={`relative z-10 ${coreButtonClass(activeTool === 'highlighter', false)}`}
        >
          <Highlighter className={iconSizeClass} />
        </button>

        {/* 3. Smart Eraser (Tap = Lock Eraser · Hold = Momentary Hold-to-Erase with global window release) */}
        <button
          type="button"
          onPointerDown={() => {
            setActivePopover('none');
            holdEraseRef.current?.cleanupWindow?.();
            if (holdEraseTimerRef.current) {
              window.clearTimeout(holdEraseTimerRef.current);
              holdEraseTimerRef.current = null;
            }
            if (activeTool !== 'eraser') {
              const prevTool = activeTool;
              const downAt = Date.now();
              const handleRelease = (isCancel: boolean) => {
                if (holdEraseTimerRef.current) {
                  window.clearTimeout(holdEraseTimerRef.current);
                  holdEraseTimerRef.current = null;
                }
                const state = holdEraseRef.current;
                if (!state) return;
                state.cleanupWindow?.();
                holdEraseRef.current = null;
                setIsHoldingErase(false);
                if (isCancel || Date.now() - state.downAt >= 320) {
                  onSelectTool(state.prevTool);
                }
              };
              const onWinUp = () => handleRelease(false);
              const onWinCancel = () => handleRelease(true);
              window.addEventListener('pointerup', onWinUp, true);
              window.addEventListener('pointercancel', onWinCancel, true);
              holdEraseRef.current = {
                prevTool,
                downAt,
                active: true,
                cleanupWindow: () => {
                  window.removeEventListener('pointerup', onWinUp, true);
                  window.removeEventListener('pointercancel', onWinCancel, true);
                },
              };
              onSelectTool('eraser');
              holdEraseTimerRef.current = window.setTimeout(() => {
                if (holdEraseRef.current?.active) {
                  setIsHoldingErase(true);
                }
              }, 320);
            } else {
              holdEraseRef.current = null;
            }
          }}
          onClick={(e) => {
            if (e.detail === 0) {
              setActivePopover('none');
              onSelectTool('eraser');
            }
          }}
          title={t('מחק (E) · החזקה רגעית מוחקת וחוזרת אוטומטית לעט', 'Eraser (E) · hold momentarily to erase and snap back to pen')}
          aria-label={t('מחק', 'Eraser')}
          aria-pressed={activeTool === 'eraser'}
          className={`touch-none relative z-10 ${coreButtonClass(activeTool === 'eraser')} ${
            isHoldingErase ? 'ring-2 ring-amber-400 scale-105' : ''
          }`}
        >
          <Eraser className={iconSizeClass} />
        </button>

        {/* 4. Selection / Lasso */}
        <button
          type="button"
          onClick={() => {
            onSelectTool('select');
            setActivePopover('none');
          }}
          onPointerDown={() => startLongPress(t('בחירה ולאסו AI (L)', 'Selection & AI Lasso (L)'))}
          onPointerUp={clearLongPress}
          onPointerLeave={clearLongPress}
          title={t('בחירה ולאסו AI (L)', 'Selection & AI Lasso (L)')}
          aria-label={t('בחירה ולאסו', 'Lasso Selection')}
          aria-pressed={activeTool === 'select'}
          className={`relative z-10 ${coreButtonClass(activeTool === 'select')} ${
            lassoTutorialActive ? 'ring-2 ring-[#84CC16] ring-offset-2 ring-offset-[#FAF8F2]' : ''
          }`}
        >
          <Lasso className={iconSizeClass} />
        </button>

        {/* 5. Tap-to-Place Text Tool (T) */}
        <button
          type="button"
          onClick={() => {
            onSelectTool('text');
            setActivePopover('none');
          }}
          onPointerDown={() => startLongPress(t('הוסף תיבת טקסט בלחיצה (T)', 'Tap page to place text (T)'))}
          onPointerUp={clearLongPress}
          onPointerLeave={clearLongPress}
          title={t('תיבת טקסט (T) — לחץ על הדף להקלדה', 'Text Tool (T) — tap page to type')}
          aria-label={t('תיבת טקסט', 'Text tool')}
          aria-pressed={activeTool === 'text'}
          className={`relative z-10 ${coreButtonClass(activeTool === 'text')}`}
        >
          <TypeIcon className={iconSizeClass} />
        </button>

        {/* 6. Compact Side-by-Side Undo & Redo Row */}
        <div className="relative z-10 flex items-center justify-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => {
              if (canUndo) onUndo();
            }}
            onPointerDown={() => startLongPress(t('בטל פעולה (Ctrl+Z · 2 אצבעות)', 'Undo (Ctrl+Z · 2-finger tap)'))}
            onPointerUp={clearLongPress}
            onPointerLeave={clearLongPress}
            title={t('בטל פעולה (Ctrl+Z · הקשה ב-2 אצבעות)', 'Undo (Ctrl+Z · 2-finger tap)')}
            aria-label={t('בטל פעולה', 'Undo')}
            className={`w-7 h-7 sm:w-7.5 sm:h-7.5 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 ketav-tactile rounded-full flex items-center justify-center transition-colors ${
              !canUndo
                ? 'opacity-35 cursor-not-allowed text-[#4B6156] dark:text-[#7A9287]'
                : 'text-[#163125] dark:text-[#EAF3EE] hover:bg-white/75 dark:hover:bg-[#1C332B] cursor-pointer'
            }`}
          >
            <Undo2 className="w-3.5 h-3.5 [@media(pointer:coarse)]:w-4.5 [@media(pointer:coarse)]:h-4.5" />
          </button>

          {onRedo && (
            <button
              type="button"
              disabled={!canRedo}
              onClick={() => {
                if (canRedo) onRedo();
              }}
              onPointerDown={() => startLongPress(t('בצע שוב (Ctrl+Y · 3 אצבעות)', 'Redo (Ctrl+Y · 3-finger tap)'))}
              onPointerUp={clearLongPress}
              onPointerLeave={clearLongPress}
              title={t('בצע שוב (Ctrl+Y · הקשה ב-3 אצבעות)', 'Redo (Ctrl+Y · 3-finger tap)')}
              aria-label={t('בצע שוב', 'Redo')}
              className={`w-7 h-7 sm:w-7.5 sm:h-7.5 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 ketav-tactile rounded-full flex items-center justify-center transition-colors ${
                !canRedo
                  ? 'opacity-35 cursor-not-allowed text-[#4B6156] dark:text-[#7A9287]'
                  : 'text-[#163125] dark:text-[#EAF3EE] hover:bg-white/75 dark:hover:bg-[#1C332B] cursor-pointer'
              }`}
            >
              <Redo2 className="w-3.5 h-3.5 [@media(pointer:coarse)]:w-4.5 [@media(pointer:coarse)]:h-4.5" />
            </button>
          )}
        </div>

        {/* 7. Expandable Insert Menu (+) Anchor */}
        <button
          type="button"
          onClick={() =>
            togglePopover(activePopover === 'insert' || activePopover === 'more' ? 'none' : 'insert')
          }
          onPointerDown={() => startLongPress(t('הוספת תוכן ואובייקטים (+)', 'Insert objects & tools (+)'))}
          onPointerUp={clearLongPress}
          onPointerLeave={clearLongPress}
          title={t('הוסף תמונה, נוסחה, טבלה או גרף', 'Insert image, formula, table, or chart')}
          aria-label={t('תפריט הוספה', 'Expand insert menu')}
          aria-expanded={activePopover === 'insert' || activePopover === 'more'}
          className={`relative z-10 ${coreButtonClass(activePopover === 'insert' || activePopover === 'more')}`}
        >
          <Plus
            className={`${iconSizeClass} transition-transform duration-150 ${
              activePopover === 'insert' || activePopover === 'more' ? 'rotate-45 text-[#093626]' : ''
            }`}
          />
        </button>

        {/* Hairline Glass Divider */}
        <div className="relative z-10 w-7 h-px bg-[#093626]/12 my-0.5 shrink-0" aria-hidden="true" />

        {/* Interactive Stroke Thickness Dial + Tap Popover */}
        <button
          type="button"
          onPointerDown={(e) => {
            dialStartRef.current = { y: e.clientY, startW: activeWidth, didDrag: false };
            e.currentTarget.setPointerCapture(e.pointerId);
            startLongPress(t('חוגת עובי קו (הקש או גרור)', 'Stroke width (tap or drag)'));
          }}
          onPointerMove={(e) => {
            if (!dialStartRef.current) return;
            const dy = dialStartRef.current.y - e.clientY;
            if (Math.abs(dy) >= 6) {
              if (!dialStartRef.current.didDrag) {
                dialStartRef.current.didDrag = true;
                dismissLabelImmediately();
                setDialDragging(true);
                setActivePopover('none');
              }
              const stepScale = isHighlighterActive ? 0.16 : 0.04;
              const raw = dialStartRef.current.startW + dy * stepScale;
              const clamped = Math.min(maxW, Math.max(minW, raw));
              onChangeWidth(isHighlighterActive ? Math.round(clamped) : Number(clamped.toFixed(1)));
            }
          }}
          onPointerUp={(e) => {
            const wasDrag = Boolean(dialStartRef.current?.didDrag);
            dialStartRef.current = null;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            setDialDragging(false);
            clearLongPress();
            if (!wasDrag) {
              togglePopover('thickness');
            }
          }}
          onPointerCancel={() => {
            dialStartRef.current = null;
            setDialDragging(false);
            dismissLabelImmediately();
          }}
          onClick={(e) => {
            if (e.detail === 0) togglePopover('thickness');
          }}
          title={t(
            `עובי קו: ${isHighlighterActive ? Math.round(activeWidth) : activeWidth.toFixed(1)} px`,
            `Stroke width: ${isHighlighterActive ? Math.round(activeWidth) : activeWidth.toFixed(1)} px`,
          )}
          aria-label={t('חוגת עובי קו', 'Stroke thickness dial')}
          aria-expanded={activePopover === 'thickness'}
          className={`touch-none relative z-10 group/dial ${
            ultraCompact
              ? 'w-8 h-8'
              : compactHeight
                ? 'w-9 h-9'
                : 'w-11 h-11 sm:w-[44px] sm:h-[44px]'
          } rounded-full flex items-center justify-center cursor-pointer shadow-inner transition-transform hover:scale-105 shrink-0`}
          style={{
            background: `conic-gradient(${isHighlighterActive ? '#F59E0B' : '#84CC16'} ${
              widthPct * 3.6
            }deg, rgba(9, 54, 38, 0.12) 0deg)`,
          }}
        >
          <span
            className={`${
              ultraCompact
                ? 'w-6 h-6'
                : compactHeight
                  ? 'w-[28px] h-[28px]'
                  : 'w-8 h-8 sm:w-[33px] sm:h-[33px]'
            } rounded-full bg-white/92 border border-white flex items-center justify-center shadow-xs`}
          >
            <span
              className="rounded-full transition-all duration-100"
              style={{
                width: `${dotSizePx}px`,
                height: `${dotSizePx}px`,
                backgroundColor: activeColor,
                opacity: isHighlighterActive ? 0.65 : 1,
              }}
            />
          </span>
        </button>

        {/* 3 Personal Favorite Pen Slots (Short tap = Apply · Long press = Save current) */}
        <div
          className="relative z-10 flex items-center justify-center gap-1 px-1 py-1 rounded-full bg-[#093626]/[0.06] shrink-0"
          title={t('3 עטים מועדפים · לחיצה קצרה בוחרת, לחיצה ארוכה שומרת', '3 favorite pens · tap to apply, long-press to save current')}
        >
          {favoriteSlots.map((slot, idx) => {
            const isSlotActive =
              activeTool === slot.tool &&
              activeColor.toLowerCase() === slot.color.toLowerCase() &&
              Math.abs(activeWidth - slot.width) < (slot.tool === 'highlighter' ? 2 : 0.35);
            return (
              <button
                key={idx}
                type="button"
                onPointerDown={(e) => {
                  favSavedSlotRef.current = false;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  if (favHoldTimerRef.current) window.clearTimeout(favHoldTimerRef.current);
                  favHoldTimerRef.current = window.setTimeout(() => {
                    favSavedSlotRef.current = true;
                    saveCurrentToFavoriteSlot(idx);
                  }, 520);
                }}
                onPointerUp={(e) => {
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {
                    // ignore
                  }
                  if (favHoldTimerRef.current) {
                    window.clearTimeout(favHoldTimerRef.current);
                    favHoldTimerRef.current = null;
                  }
                  if (!favSavedSlotRef.current) {
                    applyFavoriteSlot(slot);
                  }
                }}
                onPointerCancel={() => {
                  if (favHoldTimerRef.current) {
                    window.clearTimeout(favHoldTimerRef.current);
                    favHoldTimerRef.current = null;
                  }
                }}
                onClick={(e) => {
                  if (e.detail === 0) applyFavoriteSlot(slot);
                }}
                title={t(
                  `עט מועדף #${idx + 1} (${slot.tool === 'highlighter' ? 'מרקר' : 'עט'} · ${slot.width}px) — לחיצה ארוכה לשמירת העט הנוכחי`,
                  `Favorite #${idx + 1} (${slot.tool} · ${slot.width}px) — long-press to save current`,
                )}
                aria-label={t(`עט מועדף ${idx + 1}`, `Favorite pen ${idx + 1}`)}
                className={`touch-none relative w-[18px] h-[18px] sm:w-5 sm:h-5 rounded-full border cursor-pointer transition-transform flex items-center justify-center ${
                  isSlotActive
                    ? 'ring-2 ring-offset-1 ring-offset-white dark:ring-offset-[#11201B] ring-[#84CC16] scale-110 border-white'
                    : 'border-black/20 dark:border-white/25 hover:scale-110 opacity-90 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: slot.color,
                  borderRadius: slot.tool === 'highlighter' ? '5px' : '9999px',
                }}
              />
            );
          })}
        </div>

        {/* 6 Quick Ink Color Swatches (2x3 vertical or single row horizontal) + Full Palette Popover Button */}
        <div
          className={`relative z-10 flex ${
            isHorizontal ? 'flex-row items-center gap-1.5 ps-0.5' : 'flex-col items-center gap-1 pt-0.5 pb-0.5'
          } shrink-0`}
        >
          <div
            className={
              isHorizontal
                ? 'flex items-center gap-1'
                : `grid grid-cols-2 ${compactHeight ? 'gap-1' : 'gap-1.5'}`
            }
          >
            {quickColors.slice(0, isHorizontal ? 4 : 6).map((col) => renderSwatchButton(col))}
          </div>
          <button
            type="button"
            onClick={() => togglePopover('colors')}
            title={t('פלטת צבעים מלאה וצבע מותאם', 'Full color palette & custom color')}
            aria-label={t('פלטת צבעים מלאה', 'Full color palette')}
            aria-expanded={activePopover === 'colors'}
            className={`${
              isHorizontal
                ? 'w-7 h-7'
                : ultraCompact
                  ? 'w-8 h-5.5 mt-0.5'
                  : compactHeight
                    ? 'w-9 h-6 mt-0.5'
                    : 'w-10 h-6.5 mt-0.5'
            } rounded-full flex items-center justify-center transition-all cursor-pointer border ${
              activePopover === 'colors'
                ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626] dark:border-[#A3E635] shadow-xs'
                : 'bg-white/80 dark:bg-[#152721] hover:bg-white dark:hover:bg-[#1C332B] text-[#163125] dark:text-[#EAF3EE] border-black/10 dark:border-[#2A453B]'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* ===== Rail-Anchored Popovers (siblings of glass backdrop, zero nested backdrop-filter clipping) ===== */}

        {/* Insert Tray (and unified More drawer when expanded, clamped within workspace height) */}
        {activePopover === 'insert' && (
          <div
            className={`${POPOVER_GLASS_CLASS} absolute ${insertPopoverCrossAlign} ${railSidePopoverPos} z-50 max-w-[calc(100vw-40px)] flex-wrap sm:flex-nowrap py-1.5 px-2 sm:py-0 sm:h-[54px] sm:px-2.5 rounded-[28px] flex items-center gap-1 sm:gap-1.5`}
          >
            {renderInsertActionButtons()}
          </div>
        )}

        {activePopover === 'more' && (
          <div
            className={`${POPOVER_GLASS_CLASS} absolute ${popoverVerticalEdge} ${railSidePopoverPos} z-50 w-72 max-w-[calc(100vw-40px)] max-h-[min(490px,calc(100dvh-84px))] overflow-y-auto rounded-2xl p-2.5 space-y-2 text-start`}
          >
            {/* Keep Quick Insert Tray actions accessible right at top of the More panel */}
            <div className="flex items-center justify-between gap-1 pb-2 border-b border-[#093626]/10">
              {renderInsertActionButtons()}
            </div>

            <button
              type="button"
              onClick={() => {
                closeMenusAfterAction();
                onInsertTextBox();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#112A20] hover:bg-white/85 cursor-pointer"
            >
              <TypeIcon className="w-4 h-4 text-[#093626]" />
              <span>{t('תיבת טקסט בכתב ידי', 'Personal Handwriting Box')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                closeMenusAfterAction();
                onToggleVoice();
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                isRecordingVoice
                  ? 'bg-red-50 text-red-700'
                  : 'text-[#112A20] hover:bg-white/85'
              }`}
            >
              <Mic className="w-4 h-4" />
              <span>
                {isRecordingVoice
                  ? t('עצור הקלטה קולית', 'Stop Voice Recording')
                  : t('הוסף הקלטה קולית לדף', 'Record Voice Note')}
              </span>
            </button>

            <div className="pt-1.5 border-t border-[#093626]/10">
              <div className="px-2 pb-1 text-[10px] font-bold text-[#4B6156]">
                {t('צורות גאומטריות מדויקות', 'Precision Shapes')}
              </div>
              <div className="flex items-center gap-1 px-1">
                <button
                  type="button"
                  onClick={() => {
                    onSelectTool('line');
                    closeMenusAfterAction();
                  }}
                  title={t('קו ישר', 'Line')}
                  className={`flex-1 py-1.5 rounded-lg flex items-center justify-center cursor-pointer ${
                    activeTool === 'line' ? 'bg-[#ECFCCB] text-[#093626]' : 'hover:bg-white/85 text-[#4B5E55]'
                  }`}
                >
                  <Slash className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTool('rect');
                    closeMenusAfterAction();
                  }}
                  title={t('מלבן', 'Rectangle')}
                  className={`flex-1 py-1.5 rounded-lg flex items-center justify-center cursor-pointer ${
                    activeTool === 'rect' ? 'bg-[#ECFCCB] text-[#093626]' : 'hover:bg-white/85 text-[#4B5E55]'
                  }`}
                >
                  <Square className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTool('circle');
                    closeMenusAfterAction();
                  }}
                  title={t('עיגול', 'Circle')}
                  className={`flex-1 py-1.5 rounded-lg flex items-center justify-center cursor-pointer ${
                    activeTool === 'circle' ? 'bg-[#ECFCCB] text-[#093626]' : 'hover:bg-white/85 text-[#4B5E55]'
                  }`}
                >
                  <Circle className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeMenusAfterAction();
                    onSketchCleanup();
                  }}
                  title={t('נקה שרטוט לצורה', 'Clean up sketches')}
                  className="flex-1 py-1.5 rounded-lg flex items-center justify-center hover:bg-[#ECFCCB] text-[#65A30D] cursor-pointer"
                >
                  <Wand2 className="w-4 h-4" />
                </button>
                {onAlignInkToLines && (
                  <button
                    type="button"
                    onClick={() => {
                      closeMenusAfterAction();
                      onAlignInkToLines();
                    }}
                    title={t('יישר כתב יד לשורות הדף', 'Align handwriting to ruled lines')}
                    className="flex-1 py-1.5 rounded-lg flex items-center justify-center hover:bg-[#ECFCCB] text-[#093626] cursor-pointer"
                  >
                    <AlignJustify className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="pt-1.5 border-t border-[#093626]/10 dark:border-white/10">
              <div className="px-2 pb-1 text-[10px] font-bold text-[#4B6156] dark:text-[#9AB1A6]">
                {t('תבנית דף', 'Page Template')}
              </div>
              <div className="grid grid-cols-3 gap-1 px-1">
                {(
                  [
                    { id: 'lined', label: t('שורות', 'Ruled') },
                    { id: 'grid', label: t('משבצות', 'Grid') },
                    { id: 'dotted', label: t('נקודות', 'Dots') },
                    { id: 'cornell', label: t('קורנל', 'Cornell') },
                    { id: 'millimeter', label: t('מילימטרי', 'Millimeter') },
                    { id: 'blank', label: t('חלק', 'Blank') },
                  ] as Array<{ id: PaperStyle; label: string }>
                ).map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      onChangePaperStyle(tpl.id);
                      closeMenusAfterAction();
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-semibold cursor-pointer transition-colors ${
                      paperSettings.style === tpl.id
                        ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                        : 'bg-white/75 dark:bg-[#152721] text-[#374B42] dark:text-[#C4D6CD] hover:bg-[#ECFCCB]/80 dark:hover:bg-[#1E3B2E]'
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-1.5 border-t border-[#093626]/10 space-y-1">
              <button
                type="button"
                onClick={onToggleHoldToSnap}
                className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[11px] font-semibold text-[#112A20] hover:bg-white/85 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Wand2 className="w-3.5 h-3.5 text-[#65A30D]" />
                  <span>{t('החלקת צורות בהשהיה', 'Hold-to-Snap Shapes')}</span>
                </span>
                <span className={`font-mono-num ${holdToSnapEnabled ? 'text-[#65A30D]' : 'text-[#6B7A72]'}`}>
                  {holdToSnapEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={onTogglePalmRejection}
                className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[11px] font-semibold text-[#112A20] hover:bg-white/85 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  {palmRejection ? (
                    <PenTool className="w-3.5 h-3.5 text-[#65A30D]" />
                  ) : (
                    <Hand className="w-3.5 h-3.5 text-[#586A61]" />
                  )}
                  <span>{t('נעילת עט חכם בלבד', 'Stylus-Only Lock')}</span>
                </span>
                <span className={`font-mono-num ${palmRejection ? 'text-[#65A30D]' : 'text-[#6B7A72]'}`}>
                  {palmRejection ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => resetToolbarPosition()}
                className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[11px] font-semibold text-[#112A20] hover:bg-white/85 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <RotateCcw className="w-3.5 h-3.5 text-[#093626]" />
                  <span>{t('איפוס מיקום סרגל הכלים', 'Reset Toolbar Position')}</span>
                </span>
                <span className="text-[10px] font-bold text-[#4D7C0F]">
                  {t('אפס', 'Reset')}
                </span>
              </button>

              {onStartLassoTutorial && (
                <button
                  type="button"
                  onClick={() => {
                    closeMenusAfterAction();
                    onStartLassoTutorial();
                  }}
                  className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[11px] font-semibold text-[#112A20] hover:bg-white/85 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Lasso className="w-3.5 h-3.5 text-[#65A30D]" />
                    <span>{t('מדריך לאסו Ink Gesture', 'Ink Gesture Lasso Guide')}</span>
                  </span>
                  <span className="text-[10px] font-bold text-[#4D7C0F]">
                    {t('הפעל', 'Start')}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Thickness Presets + Slider + Pen Smoothness Glass Popover */}
        {activePopover === 'thickness' && (
          <div
            className={`${POPOVER_GLASS_CLASS} absolute ${popoverVerticalEdge} ${railSidePopoverPos} z-50 w-60 max-w-[calc(100vw-40px)] rounded-2xl p-3 space-y-2.5 text-start`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#093626]">
                {isHighlighterActive
                  ? t('עובי מרקר', 'Highlighter Size')
                  : t('עובי עט', 'Pen Size')}
              </span>
              <span className="text-xs font-mono-num font-bold text-[#65A30D]">
                {isHighlighterActive ? Math.round(activeWidth) : activeWidth.toFixed(1)} px
              </span>
            </div>
            <input
              type="range"
              min={minW}
              max={maxW}
              step={isHighlighterActive ? 1 : 0.1}
              value={activeWidth}
              onChange={(e) => onChangeWidth(Number(e.target.value))}
              className="w-full ketav-slider cursor-pointer"
              aria-label={t('מחוון עובי קו', 'Stroke width slider')}
            />
            <div className="grid grid-cols-4 gap-1">
              {widthPresets.map((preset) => {
                const isCurrent = Math.abs(activeWidth - preset.val) < (isHighlighterActive ? 1.5 : 0.25);
                return (
                  <button
                    key={preset.val}
                    type="button"
                    onClick={() => onChangeWidth(preset.val)}
                    className={`py-1.5 rounded-xl text-[10px] font-semibold flex flex-col items-center gap-0.5 cursor-pointer transition-colors ${
                      isCurrent
                        ? 'bg-[#093626] text-white'
                        : 'bg-white/75 text-[#163125] hover:bg-[#ECFCCB]/85'
                    }`}
                  >
                    <span className="font-mono-num font-bold">{preset.val}</span>
                    <span className="opacity-80">{preset.label}</span>
                  </button>
                );
              })}
            </div>

            {!isHighlighterActive && onChangeStabilizationLevel && (
              <div className="pt-2 border-t border-[#093626]/10 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#093626]">
                    {t('חלקות וייצוב עט', 'Pen Smoothness')}
                  </span>
                  <span className="text-[10px] font-semibold text-[#586A61]">
                    {stabilizationLevel === 'natural'
                      ? t('תגובה מהירה', 'Snappy')
                      : stabilizationLevel === 'calligraphy'
                        ? t('קליגרפיה', 'Ultra-steady')
                        : t('מומלץ', 'Balanced')}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'natural', label: t('טבעי', 'Natural') },
                      { id: 'smooth', label: t('חלק', 'Smooth') },
                      { id: 'calligraphy', label: t('מיוצב', 'Steady') },
                    ] as Array<{ id: InkStabilizationLevel; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeStabilizationLevel(opt.id)}
                      className={`py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors ${
                        stabilizationLevel === opt.id
                          ? 'bg-[#093626] text-[#A3E635] shadow-xs'
                          : 'bg-white/80 text-[#163125] hover:bg-[#ECFCCB]/85'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Expanded Full Color Palette Popover */}
        {activePopover === 'colors' && (
          <div
            className={`${POPOVER_GLASS_CLASS} absolute ${popoverVerticalEdge} ${railSidePopoverPos} z-50 w-64 max-w-[calc(100vw-96px)] max-h-[min(450px,calc(100dvh-84px))] overflow-y-auto rounded-2xl p-3 space-y-2.5 text-start`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#093626]">
                {isHighlighterActive
                  ? t('צבעי מרקר הדגשה', 'Highlighter Palette')
                  : t('צבעי דיו ועט', 'Studio Ink Palette')}
              </span>
              <span className="text-[10px] font-mono-num uppercase text-[#586A61]">
                {activeColor}
              </span>
            </div>

            <div>
              <div className="text-[10px] font-semibold text-[#586A61] mb-1.5">
                {t('גווני כתיבה ראשיים', 'Primary Pen Inks')}
              </div>
              <div className="flex flex-wrap gap-2">
                {penColors.map((col) => renderSwatchButton(col, true))}
              </div>
            </div>

            <div className="pt-1.5 border-t border-[#093626]/10">
              <div className="text-[10px] font-semibold text-[#586A61] mb-1.5">
                {t('גוונים נוספים', 'Extended Studio Shades')}
              </div>
              <div className="flex flex-wrap gap-2">
                {extendedColors.map((col) => renderSwatchButton(col, true))}
              </div>
            </div>

            <div className="pt-1.5 border-t border-[#093626]/10">
              <div className="text-[10px] font-semibold text-[#586A61] mb-1.5">
                {t('גווני מרקר זוהרים', 'Highlighter Shades')}
              </div>
              <div className="flex flex-wrap gap-2">
                {highlighterColors.map((col) => renderSwatchButton(col, true))}
              </div>
            </div>

            <div className="pt-1.5 border-t border-[#093626]/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {customColors.map((hex) => {
                  const isSelected = activeColor.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => {
                        onSelectColor(hex);
                        if (activeTool === 'eraser' || activeTool === 'select') {
                          onSelectTool('pen');
                        }
                      }}
                      title={hex}
                      aria-label={hex}
                      className={`w-6 h-6 rounded-full border border-black/15 cursor-pointer flex items-center justify-center ${
                        isSelected ? 'ring-2 ring-offset-1 ring-[#84CC16]' : ''
                      }`}
                      style={{ backgroundColor: hex }}
                    >
                      {isSelected && <Check className="w-3 h-3 text-white drop-shadow" />}
                    </button>
                  );
                })}
              </div>
              <label className="relative overflow-hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/90 hover:bg-white border border-[#093626]/15 text-[11px] font-semibold text-[#093626] cursor-pointer shrink-0">
                <Plus className="w-3 h-3 text-[#65A30D]" />
                <span>{t('מותאם', 'Custom')}</span>
                <input
                  type="color"
                  value={activeColor}
                  onChange={(e) => {
                    const hex = e.target.value;
                    onAddCustomColor(hex);
                    onSelectColor(hex);
                    if (activeTool === 'eraser' || activeTool === 'select') {
                      onSelectTool('pen');
                    }
                  }}
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                  aria-label={t('בחר צבע מותאם אישית', 'Pick custom hex color')}
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {companionSlot && (
        <div className="pointer-events-auto mt-2 z-30">
          {companionSlot}
        </div>
      )}
    </div>
  );
}
