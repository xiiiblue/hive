import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const { chromium } = await import(process.env.HIVE_SITE_PLAYWRIGHT);
const b = await chromium.launch({
  executablePath: process.env.HIVE_SITE_CHROME,
});
const films = JSON.parse(await readFile("src/lib/films.json", "utf8"));
try {
  for (const width of [1440, 390]) {
    const page = await b.newPage({ viewport: { width, height: 900 } });
    const base =
      (process.env.HIVE_SITE_PREVIEW ?? "http://127.0.0.1:4328") +
      "/hive/videos/";
    const hits = [];
    page.on("request", (r) => {
      if (r.url().includes(".mp4")) hits.push(r.url());
    });
    await page.goto(base);
    await page.screenshot({ path: ".verification/grid" + width + ".jpg" });
    const links = page.locator('nav[aria-label="按主题找视频"] a[href^="#collection-"]');
    const groups = new Set(films.map(film => film.category));
    assert.equal(await links.count(), groups.size);
    for (let i = 0; i < groups.size; i++) {
      await links.nth(i).click();
      await page.waitForURL(base + "#collection-" + (i + 1));
      const expected = films.filter(f => f.category === [...groups][i]);
      const rows = page.locator(".film-list article:visible");
      assert.deepEqual(await rows.locator("[data-terms]").evaluateAll(links => links.map(a => a.href)),
        expected.map(f => base + f.slug + "/"));
      assert.equal(await rows.locator("[data-chapter-start]").count(),
        expected.reduce((sum, f) => sum + f.chapters.length, 0));
    }
    assert.equal(hits.length, 0);
    for (const f of films) {
      hits.length = 0;
      await page.goto(base + f.slug + "/");
      assert.equal(await page.locator("video").getAttribute("src"), null);
      assert.equal(
        await page.locator("[data-start]").count(),
        f.chapters.length,
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      for (const ch of f.chapters) {
        await page.locator('[data-start="' + ch.start + '"]').click();
        await page.waitForFunction(
          (t) => {
            let v = document.querySelector("video");
            return (
              v.readyState > 1 &&
              v.currentTime >= t &&
              v.currentTime < t + 4 &&
              !v.paused
            );
          },
          ch.start,
          { timeout: 6500 },
        );
      }
      const subtitle = await page.locator("video").evaluate(async video => {
        const track = video.querySelector("track");
        track.track.mode = "showing";
        if (track.readyState !== 2) await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error("字幕加载超时")), 5000);
          track.onload = () => { clearTimeout(timeout); resolve(); };
          track.onerror = () => { clearTimeout(timeout); reject(new Error("字幕加载失败")); };
        });
        const cues = [...track.track.cues];
        return {
          times: cues.map(cue => cue.startTime),
          valid: cues.every((cue, i) => cue.endTime > cue.startTime && cue.endTime <= video.duration &&
            (!i || cue.startTime >= cues[i - 1].endTime)),
        };
      });
      assert.ok(subtitle.valid && subtitle.times.length, f.slug + "字幕不可为空、重叠或超出时长");
      assert.deepEqual(subtitle.times, await page.locator("[data-cue]").evaluateAll(links => links.map(link => Number(link.dataset.cue))));
      assert.ok(hits.some((u) => u.endsWith(f.slug + ".mp4")));
      await page.evaluate(() => {
        let v = document.querySelector("video");
        v.currentTime = v.duration - 0.35;
      });
      await page.waitForFunction(
        () => document.querySelector("video").ended,
        null,
        { timeout: 4000 },
      );
      const endCard = page.locator('[data-stories]:visible');
      const cityStory = ['city-lighting', 'wecom-water'].includes(f.slug);
      assert.equal(await endCard.count(), cityStory ? 1 : 0);
      if (cityStory) {
        assert.equal(await endCard.locator('a').getAttribute('href'), '/hive/videos/city-as-usual/');
        assert.ok(!hits.some(url => url.endsWith('city-as-usual.mp4')));
      }
      console.log(width, f.slug);
    }
    await page.close();
  }
} finally {
  await b.close();
}
