/**
 * Free-Floating 2D Toolbar Positioning & Smart Popover Placement Engine.
 *
 * Pure, DOM-free layout helpers so InkOrbitToolbar can be dragged with one finger
 * anywhere on the iPad screen (vertical or horizontal), clamped safely inside the
 * workspace on rotation/resize, and open popovers toward the open area of the screen.
 */

export type ToolbarOrientation = 'vertical' | 'horizontal';

export interface FreeToolbarPosition {
  x: number;
  y: number;
  orientation: ToolbarOrientation;
  isCustom: boolean;
}

export interface SmartPopoverPlacement {
  /** Which side of the toolbar the popover should open on. */
  side: 'left' | 'right' | 'top' | 'bottom';
  /** Cross-axis alignment so popovers stay inside the viewport. */
  align: 'start' | 'center' | 'end';
  /** Inward horizontal direction for collapsed Ink Orbit radial arc (+1 right, -1 left). */
  radialDirX: 1 | -1;
  /** Inward vertical bias for collapsed radial arc (+1 down, -1 up). */
  radialDirY: 1 | -1;
}

export const TOOLBAR_POS_STORAGE_KEY = 'ketavli_orbit_pos_v2';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Clamps a toolbar's (x, y) top-left position strictly within the workspace container
 * so the toolbar can never be dragged off-screen or lost after iPad rotation.
 */
export function clampToolbarPosition(params: {
  x: number;
  y: number;
  toolbarWidth: number;
  toolbarHeight: number;
  containerWidth: number;
  containerHeight: number;
  margin?: number;
}): { x: number; y: number } {
  const margin = params.margin ?? 10;
  const maxX = Math.max(margin, params.containerWidth - params.toolbarWidth - margin);
  const maxY = Math.max(margin, params.containerHeight - params.toolbarHeight - margin);
  return {
    x: Math.round(clamp(Number.isFinite(params.x) ? params.x : margin, margin, maxX)),
    y: Math.round(clamp(Number.isFinite(params.y) ? params.y : margin, margin, maxY)),
  };
}

/**
 * Computes the default edge-docked, vertically centered (x, y) position for the toolbar.
 */
export function computeDefaultToolbarPosition(params: {
  railEdge: 'left' | 'right';
  toolbarWidth: number;
  toolbarHeight: number;
  containerWidth: number;
  containerHeight: number;
  margin?: number;
}): { x: number; y: number } {
  const margin = params.margin ?? 12;
  const rawX =
    params.railEdge === 'left'
      ? margin
      : params.containerWidth - params.toolbarWidth - margin;
  const rawY = Math.round((params.containerHeight - params.toolbarHeight) / 2);
  return clampToolbarPosition({
    x: rawX,
    y: rawY,
    toolbarWidth: params.toolbarWidth,
    toolbarHeight: params.toolbarHeight,
    containerWidth: params.containerWidth,
    containerHeight: params.containerHeight,
    margin: Math.min(margin, 10),
  });
}

/**
 * Computes the ideal popover opening direction and alignment based on where the user
 * dragged the toolbar inside the workspace.
 */
export function computeSmartPopoverPlacement(params: {
  x: number;
  y: number;
  toolbarWidth: number;
  toolbarHeight: number;
  containerWidth: number;
  containerHeight: number;
  orientation: ToolbarOrientation;
}): SmartPopoverPlacement {
  const centerX = params.x + params.toolbarWidth / 2;
  const centerY = params.y + params.toolbarHeight / 2;
  const halfW = Math.max(1, params.containerWidth / 2);
  const halfH = Math.max(1, params.containerHeight / 2);

  const radialDirX: 1 | -1 = centerX <= halfW ? 1 : -1;
  const radialDirY: 1 | -1 = centerY <= halfH ? 1 : -1;

  if (params.orientation === 'horizontal') {
    const side: 'top' | 'bottom' = centerY <= halfH ? 'bottom' : 'top';
    let align: 'start' | 'center' | 'end' = 'center';
    if (centerX < params.containerWidth * 0.32) {
      align = 'start';
    } else if (centerX > params.containerWidth * 0.68) {
      align = 'end';
    }
    return { side, align, radialDirX, radialDirY };
  }

  const side: 'left' | 'right' = centerX <= halfW ? 'right' : 'left';
  const align: 'start' | 'end' = centerY <= halfH ? 'start' : 'end';
  return { side, align, radialDirX, radialDirY };
}

export function loadSavedToolbarPosition(): Partial<FreeToolbarPosition> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TOOLBAR_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FreeToolbarPosition>;
    if (!parsed || typeof parsed !== 'object') return null;
    const orientation: ToolbarOrientation =
      parsed.orientation === 'horizontal' ? 'horizontal' : 'vertical';
    const hasCoords = typeof parsed.x === 'number' && typeof parsed.y === 'number' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y);
    return {
      ...(hasCoords ? { x: parsed.x, y: parsed.y } : {}),
      orientation,
      isCustom: Boolean(parsed.isCustom && hasCoords),
    };
  } catch {
    return null;
  }
}

export function saveToolbarPosition(pos: FreeToolbarPosition): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOOLBAR_POS_STORAGE_KEY, JSON.stringify(pos));
  } catch {
    // Ignore storage errors
  }
}
