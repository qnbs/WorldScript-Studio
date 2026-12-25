import { Document, HeadingLevel, Packer, Paragraph } from 'docx';
import { expect, test } from './verify';

test('ways to begin in an empty project', async ({ page, walk }) => {
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.manuscript');
  const field = page.getByTestId('manuscript-editor-textarea').first();
  const options = page.getByTestId('start-options');
  await expect(options).toBeVisible();
  await walk.look(page, '1-empty');

  // They give way to the first letter and come back when the text is gone.
  // Anywhere beside the offers, a click still puts the caret into the text.
  const box = await field.boundingBox();
  await field.click({ position: { x: (box?.width ?? 0) - 30, y: 190 } });
  await expect(field).toBeFocused();
  await page.keyboard.type('E');
  await expect(options).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await expect(options).toBeVisible();

  // Templates.
  await options.getByRole('button', { name: walk.t('manuscript.start.template') }).click();
  await expect(options).toHaveCount(0);
  await walk.look(page, '2-templates');
  await walk.open(page, 'sidebar.manuscript');

  // A real Word file becomes chapters.
  await options.getByRole('button', { name: walk.t('manuscript.start.bringText') }).click();
  await walk.look(page, '3-bring-text');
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
  await page.getByTestId('bring-text-file').setInputFiles({
    name: 'Buch.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(await Packer.toBuffer(doc)),
  });
  await expect(field).toHaveValue(
    'Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen.\n\nGröße über alles.',
  );
  await expect(options).toHaveCount(0);
  await walk.look(page, '4-chapters');

  // One step back brings the empty project back.
  await page.getByRole('button', { name: walk.t('common.undo') }).first().click();
  await expect(field).toHaveValue('');
});
