import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function checkPractice(page, origin) {
  const viewport = page.viewportSize();
  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const response = await page.goto(origin + '/hive/practice/');
      assert(response?.ok());
      const exercise = page.locator('[data-practice]');
      const rows = exercise.locator('[data-orders] tbody tr:visible');
      assert.equal(await rows.count(), 12);
      assert.equal(await exercise.locator('a[href="/hive/videos/work-orders/?t=51"]').count(), 1);
      for (const [key, file] of [['sample', 'work-orders.csv'], ['report', 'weekly-report.md']]) {
        const [download] = await Promise.all([
          page.waitForEvent('download'), exercise.locator('[data-download-' + key + ']').click(),
        ]);
        assert.deepEqual(await readFile(await download.path()), await readFile('public/practice/' + file));
      }

      // 临时接收复制文本，不写系统剪贴板。手机端模拟浏览器拒绝自动复制。
      const prompt = await exercise.locator('[data-practice-prompt]').textContent();
      const copied = await exercise.locator('[data-copy-prompt]').evaluate((button, mobile) => {
        let result;
        const clipboard = mobile ? undefined : { writeText: async text => { result = text; } };
        const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
        const command = Object.getOwnPropertyDescriptor(document, 'execCommand');
        try {
          Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
          Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false });
          button.click();
          return result;
        } finally {
          if (original) Object.defineProperty(navigator, 'clipboard', original);
          else delete navigator.clipboard;
          if (command) Object.defineProperty(document, 'execCommand', command);
          else delete document.execCommand;
        }
      }, width === 390);
      await exercise.locator('[data-copy-status]:not(:empty)').waitFor();
      assert.equal(width === 390 ? await page.evaluate(() => getSelection().toString()) : copied, prompt);

      await exercise.locator('[data-filter="pending"]').click();
      assert.deepEqual(await rows.locator('td:first-child').allTextContents(), ['LD-103', 'LD-107', 'LD-110']);
      await exercise.locator('[data-filter="all"]').click();
      assert.equal(await rows.count(), 12);
      await exercise.locator('a[href="#report"]').click();
      await exercise.locator('[data-report][open]').waitFor();
      assert.equal(await exercise.locator('[data-report] tbody tr:visible').count(), 15);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '练习页应无横向溢出');
    }
  } finally {
    if (viewport) await page.setViewportSize(viewport);
  }
}
