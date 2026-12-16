import { chromium } from 'playwright-core';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const contexts = browser.contexts();
const pages = contexts.flatMap((c) => c.pages());
console.log('pages:', pages.length, pages.map((p) => p.url()).join(' '));
const page = pages[0];
if (!page) { console.log('NO PAGE'); process.exit(1); }
await page.waitForTimeout(1500);
await page.screenshot({ path: 'screenshots/real-app.png' });
const title = await page.title();
const hasWelcome = await page.locator('.welcome-card').count();
const hasTopbar = await page.locator('.topbar').count();
console.log(JSON.stringify({ title, hasWelcome, hasTopbar }));
await browser.close();
