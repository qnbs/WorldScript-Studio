import { Document, HeadingLevel, Packer, Paragraph } from 'docx';
import { expect, test } from './verify';

test('import of a Word file', async ({ page, walk }) => {
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.export');
  await page
    .getByRole('button', { name: walk.t('export.importProject') })
    .first()
    .click();
  await page.getByRole('dialog').locator('[aria-haspopup]').first().click();
  await page.getByRole('option', { name: walk.t('export.format.docx') }).click();
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: 'Ebbe', heading: HeadingLevel.HEADING_1 }),
          new Paragraph('Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen.'),
          new Paragraph('Größe über alles.'),
          new Paragraph({ text: 'Flut', heading: HeadingLevel.HEADING_1 }),
          new Paragraph('Das Wasser kam.'),
        ],
      },
    ],
  });
  const choosing = page.waitForEvent('filechooser');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: walk.t('export.import'), exact: true })
    .click();
  await (await choosing).setFiles({
    name: 'Buch.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(await Packer.toBuffer(doc)),
  });
  await expect(page.getByText(walk.t('export.importSuccess')).first()).toBeVisible();
  await walk.look(page, '1-imported');
  await walk.open(page, 'sidebar.manuscript');
  await expect(page.getByTestId('manuscript-editor-textarea').first()).toHaveValue(
    'Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen.\n\nGröße über alles.',
  );
  await walk.look(page, '2-chapters');
});
