import { expect, test } from './verify';

const TEXT = [
  'Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen. Jette sah auf die Uhr am Küchenherd, dann auf ihre eigene, dann hinaus. Der Schlick lag da wie am Mittag, grau und glänzend, und kein einziger Priel füllte sich.',
  '„Das gibt es nicht“, sagte Marten hinter ihr. Er sagte es leise, wie jemand, der weiß, dass es das gibt.',
  'Sie zog die Stiefel an, ohne das Licht zu machen. Draußen roch es nach Tang und nach etwas Älterem, nach nassem Holz, das lange keine Luft bekommen hatte.',
  'Hinter der letzten Pricke blieb sie stehen. Vor ihr ragten Balken aus dem Schlick, erst zwei, dann eine ganze Reihe.',
].join('\n\n');
const SCENES = [TEXT, TEXT.repeat(2), 'Marten wartete nicht am Haus, sondern dort, wo das Haus gestanden hatte.', `Zurück im Dorf brannte Licht. ${TEXT}`].join('\n\n***\n\n');
const TITLES = [
  'Ebbe',
  'Der Brief aus Husum',
  'Die Nacht, in der das Wasser nicht zurückkam',
  'Donaudampfschifffahrtsgesellschaftskapitänswitwenrente',
  'Rindfleischetikettierungsüberwachungsaufgabenübertragungsgesetz',
  'Drei Schlüssel',
];
const NOVEL = JSON.stringify({
  title: 'Das Watt',
  logline: 'Ein Dorf wartet auf die Flut.',
  manuscript: TITLES.map((title, i) => ({ id: `s${i}`, title, content: i === 5 ? '' : i === 0 ? SCENES : TEXT })),
  characters: [],
  worlds: [],
});

test('saving state in the manuscript view', async ({ page, walk }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
      if ((window as unknown as { diskFull?: boolean }).diskFull) throw new DOMException('disk full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.settings');
  await page
    .getByRole('button', { name: walk.t('settings.categories.data') })
    .first()
    .click();
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: 'novel.json',
    mimeType: 'application/json',
    buffer: Buffer.from(NOVEL),
  });
  await page.waitForTimeout(2500);
  await walk.open(page, 'sidebar.manuscript');
  const field = page.getByTestId('manuscript-editor-textarea').first();
  const word = page.getByTestId('save-word');
  await expect(word).toHaveAttribute('data-state', 'saved');
  await field.click();
  await page.keyboard.type('Größe ');
  await expect(word).toHaveAttribute('data-state', 'saving');
  await expect(word).toHaveAttribute('data-state', 'saved', { timeout: 15_000 });
  await walk.look(page, '1-saved');

  walk.expectError(/disk full|sav(e|ing)|QuotaExceeded/i);
  await page.evaluate(() => Object.assign(window, { diskFull: true }));
  await page.keyboard.type('und mehr ');
  await expect(page.getByTestId('save-failed')).toBeVisible({ timeout: 20_000 });
  await expect(word).toHaveAttribute('data-state', 'failed');
  await page.waitForTimeout(500);
  await walk.look(page, '2-failed');
  await page.getByRole('button', { name: walk.t('manuscript.save.again') }).click();
  await expect(page.getByText(walk.t('pwa.unstored.stillFailing'))).toBeVisible();

  await page.evaluate(() => Object.assign(window, { diskFull: false }));
  await page.getByRole('button', { name: walk.t('manuscript.save.again') }).click();
  await expect(word).toHaveAttribute('data-state', 'saved');
  await expect(page.getByTestId('save-failed')).toHaveCount(0);
  await walk.look(page, '3-saved-again');
});
