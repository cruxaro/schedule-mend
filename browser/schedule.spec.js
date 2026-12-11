import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { baseline, parseSchedule, validateAssignments } from '../public/model.js';
import { sample } from '../public/sample.js';

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

test('imports a published schedule, repairs a room closure, and exports the result', async ({ page }, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const file = { name: 'schedule.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(sample)) };
  await page.locator('#import-file').setInputFiles(file);
  await expect(page.getByRole('status')).toHaveText('Schedule imported.');

  await page.getByLabel('Select room').selectOption('dock');
  await page.getByLabel('Room out of service').check();
  await page.getByRole('button', { name: 'Save disruption' }).click();
  const original = page.getByRole('table', { name: 'Original timetable' });
  await expect(original.getByRole('row', { name: /Mapping the shoreline/ })).toContainText('Conflict');
  await page.getByRole('button', { name: 'Repair schedule' }).click();
  await expect(page.getByRole('status')).toHaveText('Optimal repair');
  await expect(page.getByRole('region', { name: 'Repair summary' })).toContainText('2 changed · 0 unassigned · 0 minutes moved');
  const proposal = page.getByRole('table', { name: 'Proposed timetable' });
  await expect(proposal.getByRole('row', { name: /Opening briefing/ })).toContainText('Locked');
  await expect(proposal.getByRole('row', { name: /Mapping the shoreline/ })).toContainText('Assembly Hall');
  const screenshot = info.outputPath('repaired-desktop.png');
  await page.screenshot({ path: screenshot, animations: 'disabled', fullPage: true });
  expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: 'Changes', exact: true }).click();
  await expect(page.getByText('Dock Studio is unavailable.').first()).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export proposal' }).click();
  const path = await (await download).path();
  const output = parseSchedule(JSON.parse(await readFile(path, 'utf8')));
  expect(validateAssignments(output, baseline(output))).toEqual([]);
  expect(output.events.find(event => event.id === 'maps').placement.room).toBe('hall');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('region', { name: 'Timetable' }).getByRole('button', { name: 'Mapping the shoreline', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Event details' })).toBeVisible();
  await page.getByLabel('Start', { exact: true }).selectOption('2');
  await page.getByRole('button', { name: 'Set placement' }).press('Enter');
  await expect(page.getByRole('status')).toHaveText(/overlaps Coastal funding roundtable/);
  await page.screenshot({ path: info.outputPath('comparison-mobile.png'), animations: 'disabled', fullPage: true });
  expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations).toEqual([]);
  expect(errors).toEqual([]);
});

test('reports locked infeasibility and resource shortages as separate outcomes', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Room out of service').check();
  await page.getByRole('button', { name: 'Save disruption' }).click();
  await page.getByRole('button', { name: 'Repair schedule' }).click();
  await expect(page.getByRole('status')).toContainText('locked assignments conflict');
  await expect(page.getByText('Assembly Hall is unavailable.', { exact: true })).toBeVisible();

  await page.getByLabel('Room out of service').uncheck();
  await page.getByRole('button', { name: 'Save disruption' }).click();
  await page.getByLabel('Disruption type').selectOption('resource');
  await page.getByLabel('Available units').fill('0');
  await page.getByRole('button', { name: 'Save disruption' }).click();
  await page.getByRole('button', { name: 'Repair schedule' }).click();
  await expect(page.getByRole('status')).toContainText('full schedule infeasible');
  await expect(page.getByRole('region', { name: 'Repair summary' })).toContainText('2 unassigned');
});

test('allows correcting an imported lock with no placement', async ({ page }) => {
  await page.goto('/');
  const unplaced = { ...sample.events[0], placement: null };
  const input = { ...sample, events: [unplaced, ...sample.events.slice(1)] };
  await page.locator('#import-file').setInputFiles({ name: 'locked.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(input)) });
  await expect(page.getByRole('status')).toHaveText('Schedule imported.');
  await page.getByRole('button', { name: 'Repair schedule' }).click();
  await expect(page.getByRole('status')).toContainText('locked assignments conflict');
  await page.getByRole('button', { name: 'Event', exact: true }).click();
  await page.getByLabel('Lock original placement').uncheck();
  await page.getByRole('button', { name: 'Repair schedule' }).click();
  await expect(page.getByRole('status')).toHaveText('Optimal repair');
  await expect(page.getByRole('region', { name: 'Repair summary' })).toContainText('0 unassigned');
});

test('editing an event cannot widen an explicitly empty start window', async ({ page }) => {
  await page.goto('/');
  const input = { ...sample, events: [{ ...sample.events[1], allowedStarts: [] }] };
  await page.locator('#import-file').setInputFiles({ name: 'restricted.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(input)) });
  await expect(page.getByRole('status')).toHaveText('Schedule imported.');
  await page.getByRole('button', { name: 'Event', exact: true }).click();
  await page.getByRole('button', { name: 'Edit event' }).click();
  await expect(page.getByLabel('Limit start slots')).toBeChecked();
  await page.getByLabel('Event name').fill('Shoreline session');
  await page.getByRole('button', { name: 'Save event' }).click();
  await page.getByRole('button', { name: 'Repair schedule' }).click();
  await expect(page.getByRole('region', { name: 'Repair summary' })).toContainText('1 unassigned');
});
