import { waitForMainChrome } from '../helpers';
import { expect, test } from './verify';

const TEXT = [
  'Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen. Jette sah auf die Uhr am Küchenherd, dann auf ihre eigene, dann hinaus. Der Schlick lag da wie am Mittag, grau und glänzend, und kein einziger Priel füllte sich.',
  '„Das gibt es nicht“, sagte Marten hinter ihr. Er sagte es leise, wie jemand, der weiß, dass es das gibt.',
  'Sie zog die Stiefel an, ohne das Licht zu machen. Draußen roch es nach Tang und nach etwas Älterem, nach nassem Holz, das lange keine Luft bekommen hatte.',
  'Hinter der letzten Pricke blieb sie stehen. Vor ihr ragten Balken aus dem Schlick, erst zwei, dann eine ganze Reihe.',
].join('\n\n');
const SCENES = [
  TEXT,
  TEXT.repeat(2),
  'Marten wartete nicht am Haus, sondern dort, wo das Haus gestanden hatte.',
  `Zurück im Dorf brannte Licht. ${TEXT}`,
].join('\n\n***\n\n');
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
  manuscript: TITLES.map((title, i) => ({
    id: `s${i}`,
    title,
    content: i === 5 ? '' : i === 0 ? SCENES : TEXT,
  })),
  characters: [],
  worlds: [],
});

test('back to the last writing place', async ({ page, walk, isMobile }) => {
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
  // The note about the import would cover the button in the pictures.
  await expect(page.getByText(walk.t('settings.data.importSuccess'))).toHaveCount(0, {
    timeout: 20_000,
  });
  await walk.open(page, 'sidebar.manuscript');
  const field = page.getByTestId('manuscript-editor-textarea').first();
  const back = page.getByTestId('back-to-writing-place');
  const caret = () => field.evaluate((f) => (f as HTMLTextAreaElement).selectionStart);
  const open = async (title: string) => {
    if (isMobile)
      await page.locator('button[aria-haspopup=dialog][aria-expanded=false]').first().click();
    await page
      .getByRole('button', { name: walk.t('outline.selectSection').replace('{{title}}', title) })
      .click();
  };
  await expect(back).toHaveCount(0);

  // Write something, then scroll to the end of the chapter.
  const at = (await field.inputValue()).indexOf('Marten');
  await field.evaluate((f, place) => {
    (f as HTMLTextAreaElement).focus();
    (f as HTMLTextAreaElement).setSelectionRange(place, place);
  }, at);
  await page.keyboard.type('Größe ');
  await expect(back).toHaveCount(0);
  await field.evaluate((f) => {
    f.scrollTop = f.scrollHeight;
  });
  await expect(back).toBeVisible();
  await walk.look(page, '1-scrolled-away');
  await back.click();
  await expect(back).toHaveCount(0);
  expect(await caret()).toBe(at + 6);

  // From another chapter.
  await open('Der Brief aus Husum');
  await expect(back).toBeVisible();
  await walk.look(page, '2-other-chapter');
  await back.click();
  await expect(field).toHaveValue(/Größe Marten/);
  await expect.poll(caret).toBe(at + 6);
  await page.keyboard.type('und ');
  await expect(field).toHaveValue(/Größe und Marten/);
  await expect(back).toHaveCount(0);

  // And after the app was closed.
  await open('Der Brief aus Husum');
  await page.waitForTimeout(6000);
  await page.reload();
  await waitForMainChrome(page);
  await walk.open(page, 'sidebar.manuscript');
  if ((await field.inputValue()).includes('Größe und')) await open('Der Brief aus Husum');
  await back.click();
  await expect.poll(caret).toBe(at + 10);
  await walk.look(page, '3-back-after-restart');
});
