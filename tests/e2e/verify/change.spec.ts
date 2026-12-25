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
const LONG = Array.from({ length: 60 }, () => SCENES).join('\n\n');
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
    content: i === 5 ? '' : i === 0 ? LONG : TEXT,
  })),
  characters: [],
  worlds: [],
});

test('no letter is lost while typing in a long chapter', async ({
  page,
  walk,
  context,
  isMobile,
}) => {
  test.setTimeout(180_000);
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
  const mirror = page.getByTestId('manuscript-editor-mirror').first();
  const put = (place: number) =>
    field.evaluate((f, at) => {
      (f as HTMLTextAreaElement).focus();
      (f as HTMLTextAreaElement).setSelectionRange(at, at);
    }, place);
  /** The field, and the visible letters behind it, which may differ only in the line break at the very end. */
  const shows = async (text: string) => {
    await expect(field).toHaveValue(text);
    await expect
      .poll(async () => ((await mirror.textContent()) ?? '').replace(/\n+$/, ''))
      .toBe(text.replace(/\n+$/, ''));
  };
  let text = await field.inputValue();
  expect(text.split(/\s+/).length).toBeGreaterThan(20_000);

  // Fast typing with umlauts in the middle, without a pause between the keys.
  const at = text.indexOf('Marten hinter', 60_000);
  await put(at);
  const typed = 'Größe über Äcker, süße Öfen – „ja“ ';
  await page.keyboard.type(typed);
  text = text.slice(0, at) + typed + text.slice(at);
  await shows(text);

  // Letters as an input method or a dead key delivers them.
  await page.keyboard.insertText('ñé漢字');
  text = text.slice(0, at + typed.length) + 'ñé漢字' + text.slice(at + typed.length);
  await shows(text);

  // Paste with several paragraphs and scenes, through the real clipboard.
  const before = text;
  const pasted = 'Neuer Absatz mit Wörtern.\n\n***\n\nZweiter Absatz.';
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate((value) => navigator.clipboard.writeText(value), pasted);
  await page.keyboard.press('ControlOrMeta+v');
  const cursor = at + typed.length + 4;
  text = text.slice(0, cursor) + pasted + text.slice(cursor);
  await shows(text);

  // Undo takes the paste back, redo brings it again.
  const undo = page.getByRole('button', { name: walk.t('common.undo') }).first();
  const redo = page.getByRole('button', { name: walk.t('common.redo') }).first();
  await undo.click();
  await shows(before);
  await redo.click();
  await shows(text);

  // Change the chapter in the middle of typing and come back.
  await put(text.length);
  await page.keyboard.type('Schluss');
  text += 'Schluss';
  const open = async (title: string) => {
    if (isMobile)
      await page.locator('button[aria-haspopup=dialog][aria-expanded=false]').first().click();
    await page
      .getByRole('button', { name: walk.t('outline.selectSection').replace('{{title}}', title) })
      .click();
  };
  await open('Der Brief aus Husum');
  await expect(field).not.toHaveValue(text);
  await field.click();
  await page.keyboard.type('ß');
  const other = await field.inputValue();
  expect(other).toContain('ß');
  await open('Ebbe');
  await shows(text);

  // The word count below the text is exact, although only the changed place is counted.
  await expect(
    page.getByText(new RegExp(`^${text.split(/\s+/).filter(Boolean).length} `)).first(),
  ).toBeVisible();

  // Everything is still there after a reload.
  await page.waitForTimeout(6000);
  await page.reload();
  await waitForMainChrome(page);
  await walk.open(page, 'sidebar.manuscript');
  await expect(field).toHaveValue(text);
  await walk.look(page, '1-after-reload');
  await open('Der Brief aus Husum');
  await expect(field).toHaveValue(other);
});
