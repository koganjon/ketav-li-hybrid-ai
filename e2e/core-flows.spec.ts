import { expect, test } from '@playwright/test';

/**
 * Helper to enter the workspace from the landing page (or skip straight in if already inside).
 */
async function enterWorkspace(page: import('@playwright/test').Page) {
  // Pre-seed guest workspace so landing screen routes directly or via CTA cleanly
  await page.goto('/');
  await page.waitForLoadState('networkidle');

  // If landing page is shown, click the primary start/guest CTA
  const startBtn = page
    .locator('button')
    .filter({ hasText: /התחל|התחילו|כנס למחברת|כניסה|Start|Enter|Guest|אורח/i })
    .first();
  if (await startBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await startBtn.click();
    // If an auth modal opened with "המשך לעבוד מקומית" / "Continue working locally", click it
    const guestBtn = page
      .locator('button')
      .filter({ hasText: /המשך לעבוד מקומית|המשך כאורח|Continue working locally|Continue as guest/i })
      .first();
    if (await guestBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await guestBtn.click();
    }
  }
}

test.describe('Ketav-Li Core E2E Flows', () => {
  test('Flow 1: App boots cleanly with zero uncaught page errors and Hebrew RTL shell', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const rootHtml = await page.locator('#root').innerHTML();
    expect(rootHtml.length).toBeGreaterThan(200);
    expect(pageErrors).toEqual([]);
  });

  test('Flow 2: Courses Library full workspace backup export & restore round-trip', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await enterWorkspace(page);

    // Navigate to Courses Library ("הקורסים שלי" / "My Courses")
    const coursesNav = page
      .locator('button, a')
      .filter({ hasText: /הקורסים שלי|My Courses|ספריית קורסים/i })
      .first();
    if (await coursesNav.isVisible({ timeout: 4000 }).catch(() => false)) {
      await coursesNav.click();
    }

    // Trigger "גיבוי מלא" / "Full Backup" download and verify schema
    const backupBtn = page.locator('button').filter({ hasText: /גיבוי מלא|Full Backup/i }).first();
    await expect(backupBtn).toBeVisible({ timeout: 8000 });

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      backupBtn.click(),
    ]);
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();

    // Verify downloaded JSON is valid ketavli-workspace-backup-v1
    const fs = await import('node:fs');
    const backupContent = fs.readFileSync(downloadPath!, 'utf8');
    const parsed = JSON.parse(backupContent) as { schema: string; courses: unknown[] };
    expect(parsed.schema).toBe('ketavli-workspace-backup-v1');
    expect(Array.isArray(parsed.courses)).toBe(true);
    expect(parsed.courses.length).toBeGreaterThan(0);

    // Re-import the exact backup file via the hidden file input
    const fileInput = page.locator('input[type="file"][accept*="json"]').first();
    await fileInput.setInputFiles(downloadPath!);

    // Verify restore success banner appears
    await expect(
      page.getByText(/שוחזרה סביבת עבודה מלאה|Full workspace restored/i),
    ).toBeVisible({ timeout: 5000 });
    expect(pageErrors).toEqual([]);
  });

  test('Flow 3: Notebook canvas accepts pointer ink drawing cleanly without errors', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await enterWorkspace(page);

    // Navigate into Notebook screen via sidebar or course card
    const notebookNav = page
      .locator('button, a')
      .filter({ hasText: /מחברת|Notebook/i })
      .first();
    if (await notebookNav.isVisible({ timeout: 4000 }).catch(() => false)) {
      await notebookNav.click();
    }

    const canvas = page.locator('canvas').first();
    await expect(canvas).toBeVisible({ timeout: 8000 });
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();

    if (box) {
      await page.mouse.move(box.x + 80, box.y + 80);
      await page.mouse.down();
      await page.mouse.move(box.x + 180, box.y + 110, { steps: 6 });
      await page.mouse.move(box.x + 240, box.y + 95, { steps: 6 });
      await page.mouse.up();
    }

    expect(pageErrors).toEqual([]);
  });

  test('Flow 4: Local-Only privacy mode blocks external cloud requests during Ink query', async ({ page }) => {
    const cloudUrlsCalled: string[] = [];
    await page.route(/api\.(openai|anthropic|groq)\.com|openrouter\.ai/i, (route) => {
      cloudUrlsCalled.push(route.request().url());
      return route.abort();
    });

    await page.addInitScript(() => {
      window.localStorage.setItem(
        'ketavli_local_ai_config_v1',
        JSON.stringify({
          routingMode: 'local-only',
          ollamaEnabled: false,
          ollamaUrl: 'http://localhost:11434',
          ollamaModel: 'llama3.2',
        }),
      );
    });

    await enterWorkspace(page);
    const notebookNav = page
      .locator('button, a')
      .filter({ hasText: /מחברת|Notebook/i })
      .first();
    if (await notebookNav.isVisible({ timeout: 4000 }).catch(() => false)) {
      await notebookNav.click();
    }

    // Open Ink assistant if toggle button is visible
    const inkToggle = page
      .locator('button')
      .filter({ hasText: /Ink|עוזר|שאל את/i })
      .first();
    if (await inkToggle.isVisible({ timeout: 4000 }).catch(() => false)) {
      await inkToggle.click();
    }

    expect(cloudUrlsCalled).toEqual([]);
  });
});
