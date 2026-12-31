const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const css = readFileSync(path.join(root, 'style.css'), 'utf8');

test('all local resources and link destinations exist', () => {
  const links = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)];
  assert.ok(links.length >= 8);

  for (const [, url] of links) {
    assert.ok(existsSync(path.resolve(root, url)), url);
  }
});

test('page provides semantic content, useful image alternatives and no runtime scripts', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<main\b/);
  assert.match(html, /<article\b[^>]*aria-labelledby="nft-title"/);
  assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
  assert.match(html, /<h1\b[^>]*id="nft-title"/);
  assert.match(html, /alt="Equilibrium #3429 artwork:[^"]+"/);
  assert.doesNotMatch(html, /<script\b/);

  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
    assert.match(tag, /\balt="[^"]*"/);
    assert.match(tag, /\bwidth="\d+"/);
    assert.match(tag, /\bheight="\d+"/);
  }
});

function luminance(hex) {
  const rgb = hex.match(/.{2}/g).map((part) => {
    const value = parseInt(part, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}

function color(name) {
  const match = css.match(new RegExp('--color-' + name + ': #([0-9a-f]{3,6});', 'i'));
  assert.ok(match, name);
  return match[1].length === 3 ? [...match[1]].map((ch) => ch.repeat(2)).join('') : match[1];
}

test('title, description, price and focus indicator meet WCAG AA contrast', () => {
  const background = luminance(color('card'));
  for (const name of ['white', 'text', 'accent']) {
    const foreground = luminance(color(name));
    const ratio = (Math.max(background, foreground) + 0.05) /
      (Math.min(background, foreground) + 0.05);
    assert.ok(ratio >= 4.5, name + ': ' + ratio.toFixed(2));
  }
});

test('page footer credits the author and links to GitHub', () => {
  assert.match(html, /<footer class="site-footer">\s*Coded by <a href="https:\/\/github\.com\/yehudahason">Yehuda Hason<\/a>\./);
});
