const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { chromium } = require('playwright');
const axe = require('axe-core');

const url = pathToFileURL(path.resolve(__dirname, '../../index.html')).href;
let browser;

before(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
});

after(async () => {
  await browser?.close();
});

async function pageAt(width, height, options = {}) {
  const page = await browser.newPage({ viewport: { width, height }, ...options });
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

test('Figma card dimensions are preserved at desktop and mobile sizes', async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 667 }]) {
    const page = await pageAt(viewport.width, viewport.height);
    try {
      const card = await page.locator('.nft-card').boundingBox();
      const artwork = await page.locator('.nft-card__image').boundingBox();
      assert.equal(card.width, 350);
      assert.equal(card.height, 596);
      assert.equal(artwork.width, 302);
      assert.equal(artwork.height, 302);
      assert.ok(Math.abs(card.x - (viewport.width - card.width) / 2) <= 1);
      assert.ok(Math.abs(card.y - (viewport.height - card.height) / 2) <= 1);
    } finally {
      await page.close();
    }
  }
});

test('card reflows without clipping or horizontal scroll at 320px and larger', async () => {
  for (const width of [320, 375, 768, 1440, 1920]) {
    const page = await pageAt(width, 900);
    try {
      const card = await page.locator('.nft-card').boundingBox();
      assert.ok(card.x >= 0 && card.x + card.width <= width);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.ok(await page.locator('.nft-card__creator a').isVisible());
    } finally {
      await page.close();
    }
  }
});

test('keyboard and pointer expose the artwork, title and creator interaction states', async () => {
  const page = await pageAt(1440, 900, { reducedMotion: 'reduce' });
  try {
    const artwork = page.locator('.nft-card__artwork');
    const overlay = page.locator('.nft-card__overlay');
    const title = page.locator('.nft-card__title a');
    const creator = page.locator('.nft-card__creator a');

    await artwork.hover();
    assert.equal(await overlay.evaluate((el) => getComputedStyle(el).opacity), '1');
    await page.mouse.move(0, 0);
    assert.equal(await overlay.evaluate((el) => getComputedStyle(el).opacity), '0');

    for (const link of [artwork, title, creator]) {
      await page.keyboard.press('Tab');
      assert.ok(await link.evaluate((el) => el === document.activeElement));
      assert.ok(await link.evaluate((el) => el.matches(':focus-visible')));
      assert.equal(await link.evaluate((el) => getComputedStyle(el).outlineStyle), 'solid');
      if (link === artwork) {
        assert.equal(await overlay.evaluate((el) => getComputedStyle(el).opacity), '1');
      } else {
        assert.equal(await link.evaluate((el) => getComputedStyle(el).color), 'rgb(0, 255, 248)');
      }
    }

    await page.keyboard.press('Tab');
    const author = page.getByRole('link', { name: 'Yehuda Hason' });
    assert.ok(await author.evaluate((el) => el === document.activeElement));
    assert.equal(await author.getAttribute('href'), 'https://github.com/yehudahason');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/images/image-avatar.png');
  } finally {
    await page.close();
  }
});

test('no automated accessibility violations at desktop and mobile sizes', async () => {
  for (const width of [320, 1440]) {
    const page = await pageAt(width, 900);
    try {
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() => axe.run({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
      }));
      assert.deepEqual(result.violations.map((v) => ({ id: v.id, impact: v.impact })), []);
    } finally {
      await page.close();
    }
  }
});

test('forced colors keeps links and keyboard focus perceivable', async () => {
  const page = await pageAt(375, 667, { forcedColors: 'active' });
  try {
    const title = page.locator('.nft-card__title a');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.ok(await title.evaluate((el) => el.matches(':focus-visible')));
    assert.equal(await title.evaluate((el) => getComputedStyle(el).outlineStyle), 'solid');
    assert.equal(await title.evaluate((el) => getComputedStyle(el).textDecorationLine), 'underline');
  } finally {
    await page.close();
  }
});
