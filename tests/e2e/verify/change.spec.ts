import { expect, test } from './verify';

const TEXT =
  'Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen. Hinter der letzten Pricke lag, gerade wie mit der Schnur gezogen, eine Straße. Jette sah hinaus.';
const FIXES = [
  {
    original: 'gerade wie mit der Schnur gezogen',
    suggestion: 'schnurgerade',
    explanation: 'Kürzer, und das Bild bleibt erhalten.',
  },
  { original: 'Jette sah hinaus', suggestion: 'Jette blickte hinaus', explanation: 'Genauer.' },
];

test('chapter, AI help and project beside the text', async ({ page, walk, isMobile }) => {
  let answer: unknown = FIXES;
  await page.route('**/generativelanguage.googleapis.com/**', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {
        candidates: [
          {
            content: { role: 'model', parts: [{ text: JSON.stringify(answer) }] },
            finishReason: 'STOP',
          },
        ],
      },
    }),
  );
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.settings');
  await page
    .getByRole('button', { name: walk.t('settings.categories.ai'), exact: true })
    .first()
    .click();
  await page.locator('#gemini-api-key').fill(`AIza${'x'.repeat(35)}`);
  await page.getByRole('button', { name: walk.t('settings.apiKey.save'), exact: true }).click();
  await expect(page.getByText(walk.t('apiKey.connectionSuccess'))).toBeVisible();

  await walk.open(page, 'sidebar.manuscript');
  const field = page.getByTestId('manuscript-editor-textarea').first();
  await field.fill(TEXT);
  const details = page.getByRole('button', {
    name: walk.t('manuscript.inspector.title'),
    exact: true,
  });
  const tab = (name: string) =>
    page.getByRole('tab', { name: walk.t(`manuscript.details.${name}`), exact: true });
  await details.click();
  await expect(tab('chapter')).toHaveAttribute('aria-selected', 'true');
  await walk.look(page, '1-chapter');
  await page
    .getByRole('button', { name: walk.t('manuscript.sectionHistory.saveSnapshot') })
    .click();
  await expect(
    page.getByRole('button', { name: walk.t('manuscript.sectionHistory.restore') }),
  ).toBeVisible();
  await walk.look(page, '2-version-saved');

  await tab('chapter').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('ai')).toBeFocused();
  await walk.look(page, '3-ai');
  const check = page.getByRole('button', { name: walk.t('manuscript.grammar.checkButton') });
  await check.click();
  await expect(page.getByText('schnurgerade', { exact: true })).toBeVisible();
  await walk.look(page, '4-suggestions');
  await page
    .getByRole('button', { name: walk.t('manuscript.ai.apply') })
    .first()
    .click();
  await expect(field).toHaveValue(
    TEXT.replace('gerade wie mit der Schnur gezogen', 'schnurgerade'),
  );
  await page.getByRole('button', { name: walk.t('manuscript.ai.discard') }).click();
  await expect(field).toHaveValue(/Jette sah hinaus/);

  answer = [];
  await check.click();
  await expect(page.getByText(walk.t('manuscript.ai.noSuggestions'))).toBeVisible();

  answer = [
    'Eine Uhrmacherin geht einen Weg, den es nicht geben darf.',
    'Das Meer kommt nicht zurück.',
  ];
  await page.getByRole('button', { name: walk.t('manuscript.ai.logline') }).click();
  await page.getByText('Das Meer kommt nicht zurück.').click();
  await tab('project').click();
  await expect(page.locator('#projectLogline')).toHaveValue('Das Meer kommt nicht zurück.');
  await walk.look(page, '5-project');

  // The chosen tab is still open after closing the panel and opening it again.
  if (isMobile) await page.keyboard.press('Escape');
  else await details.click();
  await expect(tab('project')).toHaveCount(0);
  await details.click();
  await expect(tab('project')).toHaveAttribute('aria-selected', 'true');

  await tab('chapter').click();
  await page.getByRole('button', { name: walk.t('manuscript.sectionHistory.restore') }).click();
  await expect(field).toHaveValue(TEXT);
});
