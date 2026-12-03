import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());

describe('iPadOS & Apple Pencil App Ergonomics', () => {
  it('index.html configures iPadOS standalone PWA, viewport-fit=cover, and disables phone auto-linking', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.match(html, /viewport-fit=cover/);
    assert.match(html, /maximum-scale=1\.0/);
    assert.match(html, /apple-mobile-web-app-capable" content="yes"/);
    assert.match(html, /mobile-web-app-capable" content="yes"/);
    assert.match(html, /format-detection" content="telephone=no"/);
  });

  it('src/index.css removes tap highlight, locks overscroll, guards coarse-pointer input font-size, and defines safe-area utilities', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    assert.match(css, /-webkit-tap-highlight-color:\s*transparent/);
    assert.match(css, /overscroll-behavior:\s*none/);
    assert.match(css, /touch-action:\s*manipulation/);
    assert.match(css, /@media\s*\(pointer:\s*coarse\)/);
    assert.match(css, /font-size:\s*max\(16px,\s*1rem\)/);
    assert.match(css, /\.safe-top-offset/);
    assert.match(css, /\.ketav-tactile/);
  });

  it('DrawingCanvas attaches non-passive Safari touch & gesture guards for Apple Pencil', () => {
    const canvasTsx = fs.readFileSync(
      path.join(ROOT, 'src/components/DrawingCanvas.tsx'),
      'utf8',
    );
    assert.match(canvasTsx, /addEventListener\('touchstart',\s*onNativeTouch,\s*\{\s*passive:\s*false\s*\}\)/);
    assert.match(canvasTsx, /addEventListener\('gesturestart',\s*onNativeGesture,\s*\{\s*passive:\s*false\s*\}\)/);
    assert.match(canvasTsx, /touchType === 'stylus'/);
  });

  it('ConvertedBlocksRenderer exposes block actions on touch devices without hover', () => {
    const rendererTsx = fs.readFileSync(
      path.join(ROOT, 'src/components/ConvertedBlocksRenderer.tsx'),
      'utf8',
    );
    assert.match(rendererTsx, /\[@media\(hover:none\)\]:opacity-100/);
  });

  it('NotebookScreen, Sidebar, and InkOrbitToolbar respect iPad safe areas and coarse-pointer touch targets', () => {
    const notebookTsx = fs.readFileSync(
      path.join(ROOT, 'src/screens/NotebookScreen.tsx'),
      'utf8',
    );
    const sidebarTsx = fs.readFileSync(
      path.join(ROOT, 'src/components/Sidebar.tsx'),
      'utf8',
    );
    const orbitTsx = fs.readFileSync(
      path.join(ROOT, 'src/components/InkOrbitToolbar.tsx'),
      'utf8',
    );
    assert.match(notebookTsx, /env\(safe-area-inset-top\)/);
    assert.match(notebookTsx, /safe-top-offset/);
    assert.match(sidebarTsx, /env\(safe-area-inset-top\)/);
    assert.match(orbitTsx, /\[@media\(pointer:coarse\)\]:w-10/);
  });

  it('App.tsx and LandingScreen.tsx provide an App-First PWA launch flow with 1-screen welcome and auto-skip on return', () => {
    const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const landingTsx = fs.readFileSync(
      path.join(ROOT, 'src/screens/LandingScreen.tsx'),
      'utf8',
    );
    assert.match(appTsx, /ketavli_app_onboarded_v1/);
    assert.match(appTsx, /isStandalonePwaApp/);
    assert.match(appTsx, /appWelcomeMode=\{isStandalonePwaApp\(\)\}/);
    assert.match(landingTsx, /appWelcomeMode/);
    assert.match(landingTsx, /PWAInstallButton/);
    assert.match(landingTsx, /env\(safe-area-inset-top\)/);
  });

  it('Capacitor iOS/iPadOS project is configured with desktop iPad mode, safe insets, and required permissions', () => {
    const capCfg = fs.readFileSync(path.join(ROOT, 'capacitor.config.ts'), 'utf8');
    const infoPlist = fs.readFileSync(
      path.join(ROOT, 'ios/App/App/Info.plist'),
      'utf8',
    );
    assert.match(capCfg, /appId:\s*'com\.ketavli\.app'/);
    assert.match(capCfg, /preferredContentMode:\s*'desktop'/);
    assert.match(capCfg, /allowsLinkPreview:\s*false/);
    assert.match(capCfg, /scrollEnabled:\s*false/);
    assert.match(infoPlist, /NSCameraUsageDescription/);
    assert.match(infoPlist, /NSMicrophoneUsageDescription/);
    assert.match(infoPlist, /NSPhotoLibraryUsageDescription/);
    assert.match(infoPlist, /UISupportedInterfaceOrientations~ipad/);
  });

  it('HandwritingSetupScreen and BoardScannerModal snapshot iPadOS File bytes into RAM before state updates and use pure accept="image/*" for iOS HEIC transcoding', () => {
    const setupTsx = fs.readFileSync(
      path.join(ROOT, 'src/screens/HandwritingSetupScreen.tsx'),
      'utf8',
    );
    const boardTsx = fs.readFileSync(
      path.join(ROOT, 'src/components/BoardScannerModal.tsx'),
      'utf8',
    );
    const ingestorTs = fs.readFileSync(
      path.join(ROOT, 'src/engine/handwritingFileIngestor.ts'),
      'utf8',
    );

    assert.match(setupTsx, /snapshotUploadFileToMemory/);
    assert.match(setupTsx, /accept="image\/\*"/);
    assert.doesNotMatch(setupTsx, /accept="image\/\*,\.heic/);
    assert.match(setupTsx, /await handleSmartIngestFile\(file,\s*normalizedDataUrl\)/);
    assert.doesNotMatch(boardTsx, /cameraInputRef\.current\?\.click/);
    assert.match(ingestorTs, /sniffFileMimeFromMagicBytes/);
    assert.match(ingestorTs, /createImageBitmap/);
  });
});
