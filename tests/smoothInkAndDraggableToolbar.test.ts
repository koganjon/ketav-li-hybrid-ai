import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeStrokeTaperFactor,
  createInkStrokeSmoother,
} from '../src/engine/smoothInk';
import { computeDynamicStrokeWidth } from '../src/engine/penCalibration';
import {
  clampToolbarPosition,
  computeDefaultToolbarPosition,
  computeSmartPopoverPlacement,
} from '../src/engine/toolbarPosition';

const ROOT = process.cwd();

describe('Smooth Ink Engine & 2D Free-Floating Toolbar', () => {
  it('createInkStrokeSmoother dampens slow glass micro-jitter while preserving exact start and clean finish', () => {
    const smoother = createInkStrokeSmoother('smooth');
    const rawPts = [
      { x: 100, y: 100, p: 0.4, t: 0 },
      { x: 103, y: 103.2, p: 0.9, t: 16 },
      { x: 106, y: 97.1, p: 0.2, t: 32 },
      { x: 109, y: 103.0, p: 0.85, t: 48 },
      { x: 112, y: 97.4, p: 0.25, t: 64 },
      { x: 115, y: 102.8, p: 0.8, t: 80 },
      { x: 118, y: 100.0, p: 0.5, t: 96 },
    ];

    const out = rawPts
      .map((pt) => smoother.push(pt))
      .filter((pt): pt is NonNullable<typeof pt> => pt !== null);

    assert.equal(out[0].x, 100);
    assert.equal(out[0].y, 100);

    // Compute vertical jitter deviation around y=100 for raw vs smoothed
    const rawDev = rawPts.reduce((acc, p) => acc + Math.abs(p.y - 100), 0) / rawPts.length;
    const smoothDev = out.reduce((acc, p) => acc + Math.abs(p.y - 100), 0) / out.length;
    assert.ok(
      smoothDev < rawDev * 0.65,
      `Expected smoothed jitter (${smoothDev.toFixed(2)}) to be much smaller than raw (${rawDev.toFixed(2)})`,
    );

    // Pressure spikes (0.4 -> 0.9 -> 0.2) must be smoothed so width never beads abruptly
    assert.ok((out[1].p ?? 0) < 0.72, `Expected smoothed pressure jump < 0.72, got ${out[1].p}`);
  });

  it('createInkStrokeSmoother tracks fast strokes with minimal lag and finishes cleanly', () => {
    const smoother = createInkStrokeSmoother('smooth');
    const fastPts = [
      { x: 0, y: 50, p: 0.5, t: 0 },
      { x: 25, y: 50, p: 0.5, t: 12 }, // ~2.08 px/ms fast flick
      { x: 52, y: 50, p: 0.5, t: 24 },
      { x: 80, y: 50, p: 0.5, t: 36 },
    ];
    const out = fastPts
      .map((pt) => smoother.push(pt))
      .filter((pt): pt is NonNullable<typeof pt> => pt !== null);
    const tip = smoother.finish();
    if (tip) out.push(tip);

    const lastX = out[out.length - 1].x;
    assert.ok(lastX >= 76, `Fast stroke must stay tight to stylus tip (lastX=${lastX})`);
  });

  it('computeStrokeTaperFactor tapers start/end of pen strokes but leaves highlighters and dots untouched', () => {
    assert.equal(computeStrokeTaperFactor(0, 12, false) < 0.85, true);
    assert.equal(computeStrokeTaperFactor(6, 12, false), 1.0);
    assert.equal(computeStrokeTaperFactor(11, 12, false) < 0.85, true);
    // Highlighters & short dots stay full width
    assert.equal(computeStrokeTaperFactor(0, 12, true), 1.0);
    assert.equal(computeStrokeTaperFactor(0, 3, false), 1.0);
  });

  it('computeDynamicStrokeWidth gives comfortable clear width on light Apple Pencil touch', () => {
    const lightWidth = computeDynamicStrokeWidth(2.4, 0.15, 0.3);
    assert.ok(
      lightWidth >= 1.95,
      `Light touch width (${lightWidth.toFixed(2)}) should remain clear and comfortable`,
    );
  });

  it('clampToolbarPosition keeps toolbar strictly inside workspace bounds on extreme drag or rotation', () => {
    const clampedTopLeft = clampToolbarPosition({
      x: -300,
      y: -120,
      toolbarWidth: 64,
      toolbarHeight: 480,
      containerWidth: 1024,
      containerHeight: 768,
    });
    assert.deepEqual(clampedTopLeft, { x: 10, y: 10 });

    const clampedBottomRight = clampToolbarPosition({
      x: 5000,
      y: 5000,
      toolbarWidth: 460,
      toolbarHeight: 62,
      containerWidth: 820,
      containerHeight: 600,
    });
    assert.deepEqual(clampedBottomRight, { x: 350, y: 528 });

    const defRight = computeDefaultToolbarPosition({
      railEdge: 'right',
      toolbarWidth: 64,
      toolbarHeight: 480,
      containerWidth: 1024,
      containerHeight: 768,
    });
    assert.equal(defRight.x, 1024 - 64 - 12);
    assert.equal(defRight.y, Math.round((768 - 480) / 2));
  });

  it('computeSmartPopoverPlacement flips popovers inward in vertical and horizontal modes across all corners', () => {
    // Vertical on left-top -> opens right, aligned start
    const vLeftTop = computeSmartPopoverPlacement({
      x: 16,
      y: 40,
      toolbarWidth: 64,
      toolbarHeight: 400,
      containerWidth: 1024,
      containerHeight: 768,
      orientation: 'vertical',
    });
    assert.equal(vLeftTop.side, 'right');
    assert.equal(vLeftTop.align, 'start');
    assert.equal(vLeftTop.radialDirX, 1);

    // Vertical on right-bottom -> opens left, aligned end
    const vRightBottom = computeSmartPopoverPlacement({
      x: 940,
      y: 350,
      toolbarWidth: 64,
      toolbarHeight: 400,
      containerWidth: 1024,
      containerHeight: 768,
      orientation: 'vertical',
    });
    assert.equal(vRightBottom.side, 'left');
    assert.equal(vRightBottom.align, 'end');
    assert.equal(vRightBottom.radialDirX, -1);

    // Horizontal near top-center -> opens bottom, centered
    const hTopCenter = computeSmartPopoverPlacement({
      x: 280,
      y: 16,
      toolbarWidth: 460,
      toolbarHeight: 62,
      containerWidth: 1024,
      containerHeight: 768,
      orientation: 'horizontal',
    });
    assert.equal(hTopCenter.side, 'bottom');
    assert.equal(hTopCenter.align, 'center');

    // Horizontal near bottom-right -> opens top, aligned end
    const hBottomRight = computeSmartPopoverPlacement({
      x: 540,
      y: 690,
      toolbarWidth: 460,
      toolbarHeight: 62,
      containerWidth: 1024,
      containerHeight: 768,
      orientation: 'horizontal',
    });
    assert.equal(hBottomRight.side, 'top');
    assert.equal(hBottomRight.align, 'end');
  });

  it('DrawingCanvas and InkOrbitToolbar wire zero-reflow metrics, wet-ink prediction, and 2D free drag', () => {
    const canvasTsx = fs.readFileSync(
      path.join(ROOT, 'src/components/DrawingCanvas.tsx'),
      'utf8',
    );
    const toolbarTsx = fs.readFileSync(
      path.join(ROOT, 'src/components/InkOrbitToolbar.tsx'),
      'utf8',
    );

    assert.match(canvasTsx, /strokeMetricsRef/);
    assert.match(canvasTsx, /isDrawingRef/);
    assert.match(canvasTsx, /createInkStrokeSmoother/);
    assert.match(canvasTsx, /getPredictedEvents/);

    assert.match(toolbarTsx, /translate3d\(/);
    assert.match(toolbarTsx, /clampToolbarPosition/);
    assert.match(toolbarTsx, /computeSmartPopoverPlacement/);
    assert.match(toolbarTsx, /handleToggleOrientation/);
    assert.match(toolbarTsx, /stabilizationLevel/);
  });
});
