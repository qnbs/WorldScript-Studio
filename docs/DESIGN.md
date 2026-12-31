# Design

The rules for how WorldScript Studio looks, reads and behaves. One page on purpose. Tokens, themes and component rules are in the [design system](Design-System.md); interaction and test recipes are in the [accessible UI skill](../.agents/skills/worldscript-accessible-ui/SKILL.md).

## Character

A quiet editorial workspace, not an AI dashboard. The text is the loudest thing on the screen.

## The atlas and the page

A story is written on the page and planned on the map. This section is the target for everything around the manuscript; the views move there one by one (#1589). The manuscript view itself stays as approved in #1434, with its own colors: `body.writing-page` keeps the values of `index.css`, and `styles/atlas.css` colors everything else.

- **One route.** The story is one line through its scenes: on the start page, the scene board, the outline and the atlas. Written parts are drawn through, planned parts are dotted. A filled station marks where the writer is.
- **Land comes from text.** The ground rises where text exists and stays blank where nothing is written. It is computed from the project, never drawn for effect. The same project always gets the same land.
- **A sheet, not cards.** A view is one sheet with a title and its key. Inside it, space and alignment separate things, not boxes.
- **Signs.** A character has a way sign: a white plate with one shape in one color, the same in every theme and view. A place has a line symbol in water blue, and its name is slanted. The name always stands with the sign, or the sign has an accessible name.
- **Type.** Titles use Commissioner with flared ends; Arabic, Hebrew, Persian and CJK use their Noto face at the same size. Controls use Inter, prose uses Merriweather.
- **Color.** Petrol acts: buttons, links, selection. A view has the color of what it is about, in the menu, in its title and on its card: red for writing, amber for people, petrol for places, green for planning, gray for tools (`tone` in `constants/sections.tsx`, values in `styles/atlas.css`). On a map red is the route and green is land. The three acts are one green that gets stronger. No violet, and no other color carries meaning in the shell.

Not allowed: parchment, compass roses, fantasy lettering, coastlines nobody entered, icons in tinted squares, a row of big numbers, the same rounded card for everything, gradients or glow as decoration, small capitals above headings.

## Rules

1. **The manuscript comes first.** Controls step back while someone writes. Nothing covers the text or takes the focus uninvited.
2. **One main action per screen or dialog.** Everything else is visibly secondary.
3. **Calm surfaces.** Solid backgrounds and thin borders. Shadow only for things that float. Glass, glow and decoration belong to the welcome screen.
4. **Colour carries meaning.** Only `--sc-*` tokens, and never colour alone: add a word or an icon.
5. **Light and dark are equal.** Both are designed and checked, as are high contrast and sepia.
6. **Phone and desktop are equal.** Long lists open as a sheet on the phone. Touch targets are at least 44 px there. Nothing scrolls sideways.
7. **Every language fits.** Labels may grow by half. Layouts use logical directions, so right-to-left works. No text is built from fragments.
8. **Motion explains or stays away.** Short transitions, none with reduced motion.
9. **Every state is designed:** empty, loading, failed, offline, and very long content.

## Words

- Plain and short. Say what happened, what it means for the text, and what to do next.
- Button labels name the action: "Download text", not "OK".
- No blame, no jargon, no error codes on their own.
- New German text says "du". Older text still mixes "du" and "Sie".

## Before it is done

Use the change in a browser: German and English, light and dark, phone and desktop, with a clean console. The [verify skill](../.agents/skills/verify/SKILL.md) does this on GitHub.
