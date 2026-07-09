/**
 * Targeted diagnostic: focus on tag input detection inside Juejin's publish panel.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

async function diagnose() {
  loadEnv();
  const db = new SqliteDatabase();
  await db.connect();
  const row = (await db.get('SELECT * FROM accounts WHERE id = ?', ['juejin_developer_one'])) as any;
  let cookies: any[] = [];
  if (row?.cookies) cookies = JSON.parse(new SecurityUtils().decrypt(row.cookies));

  const dir = path.resolve(process.cwd(), 'scratch');
  fs.mkdirSync(dir, { recursive: true });
  const ss = async (page: any, name: string) => {
    await page.screenshot({ path: path.join(dir, `tag_${name}.png`), fullPage: true });
    console.log(`📸 ${name}.png`);
  };

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();

  // Navigate + fill
  await page.goto('https://juejin.cn/editor/drafts/new', { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
  await page.waitForSelector('.CodeMirror', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1000);
  await page.fill('input.title-input', 'Tag Diagnostic Test');
  await page.evaluate(() => {
    const cm = (document.querySelector('.CodeMirror') as any)?.CodeMirror;
    if (cm) cm.setValue('# Test\n\nDiagnostic content for tag selection.');
  });
  await page.waitForTimeout(600);

  // Open publish panel
  const publishBtn = page.locator('button.xitu-btn:not(.btn-drafts)').first();
  await publishBtn.click();
  await page.waitForSelector('.publish-popup.active', { state: 'visible', timeout: 6000 });
  await page.waitForTimeout(800);
  await ss(page, '1_panel_open');

  // Click category
  await page.locator('.publish-popup.active .item:has-text("前端")').first().click();
  await page.waitForTimeout(400);
  await ss(page, '2_category_selected');

  // ─── Dump ALL byte-select elements ──────────────────────────────────────────
  console.log('\n=== ALL .byte-select ELEMENTS IN PUBLISH PANEL ===');
  const byteSelects = await page.evaluate(() => {
    // Find all byte-select containers
    const panel = document.querySelector('.publish-popup.active');
    if (!panel) return [];

    const results: any[] = [];
    const selects = panel.querySelectorAll('[class*="byte-select"]:not([class*="dropdown"]):not([class*="option"])');
    selects.forEach((el: any, i) => {
      const rect = el.getBoundingClientRect();
      const input = el.querySelector('input, .byte-select__input');
      const label = el.closest('[class*="row"], [class*="item"], [class*="section"]');
      const labelText = label ? label.querySelector('label, .label, [class*="label"]')?.textContent?.trim() : null;

      results.push({
        index: i,
        cls: el.className?.substring(0, 80),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        inputCls: input?.className,
        nearestLabel: labelText,
        text: el.textContent?.trim().substring(0, 60),
      });
    });
    return results;
  });
  byteSelects.forEach((el: any) => console.log(JSON.stringify(el)));

  // ─── Dump ALL byte-select-dropdown elements ──────────────────────────────────
  console.log('\n=== ALL BYTE-SELECT-DROPDOWNS ===');
  const dropdowns = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('.byte-select-dropdown'));
    return all.map((el: any) => ({
      cls: el.className?.substring(0, 100),
      display: window.getComputedStyle(el).display,
      childCount: el.children.length,
      firstOptionText: el.querySelector('.byte-option, li, [class*="item"]')?.textContent?.trim().substring(0, 40),
    }));
  });
  dropdowns.forEach((d: any, i: number) => console.log(`  [${i}]`, JSON.stringify(d)));

  // ─── Dump ALL inputs in panel ────────────────────────────────────────────────
  console.log('\n=== ALL INPUTS IN PANEL ===');
  const inputs = await page.evaluate(() => {
    const panel = document.querySelector('.publish-popup.active');
    if (!panel) return [];
    return Array.from(panel.querySelectorAll('input')).map((inp: any) => {
      const rect = inp.getBoundingClientRect();
      return {
        cls: inp.className,
        placeholder: inp.placeholder,
        type: inp.type,
        display: window.getComputedStyle(inp).display,
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
        width: Math.round(rect.width),
      };
    });
  });
  inputs.forEach((inp: any, i: number) => console.log(`  [${i}]`, JSON.stringify(inp)));

  // ─── Try clicking each input and see if tag dropdown appears ─────────────────
  console.log('\n=== TESTING EACH INPUT FOR TAG DROPDOWN ===');
  for (let i = 0; i < inputs.length; i++) {
    const inp = inputs[i];
    if (inp.width === 0) { console.log(`  [${i}] SKIP (width=0)`); continue; }
    await page.mouse.click(inp.x, inp.y);
    await page.waitForTimeout(600);
    const tagDropdownVisible = await page.evaluate(() => {
      const el = document.querySelector('.byte-select-dropdown.tag-select-add-margin');
      return el ? window.getComputedStyle(el).display : 'NOT_FOUND';
    });
    console.log(`  [${i}] cls="${inp.cls}" placeholder="${inp.placeholder}" → tag-dropdown display: ${tagDropdownVisible}`);
    if (tagDropdownVisible !== 'none' && tagDropdownVisible !== 'NOT_FOUND') {
      console.log(`  ✅ INPUT [${i}] OPENS THE TAG DROPDOWN! coords=(${inp.x}, ${inp.y})`);
      // Get the options
      const opts = await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll('.byte-select-dropdown.tag-select-add-margin .byte-option, .byte-select-dropdown.tag-select-add-margin li'));
        return els.map((el: any) => el.textContent?.trim().substring(0, 30));
      });
      console.log('  Available tag options:', opts);
      // Click first option
      const firstOpt = page.locator('.byte-select-dropdown.tag-select-add-margin .byte-option').first();
      if (await firstOpt.isVisible().catch(() => false)) {
        await firstOpt.click();
        await page.waitForTimeout(400);
        await ss(page, `3_tag_selected_input_${i}`);
        console.log(`  ✅ Clicked first option from input [${i}]`);
      }
      break;
    }
    // Close any open dropdown by pressing Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }

  await ss(page, '4_final');
  await page.waitForTimeout(3000);
  await browser.close();
  await db.close();
  console.log('\n=== Diagnostic Done ===');
}

diagnose().catch(err => console.error('Error:', err));
