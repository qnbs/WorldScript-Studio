# Design

The rules for how WorldScript Studio looks, reads and behaves. One page on purpose. Tokens, themes and component rules are in the [design system](Design-System.md); interaction and test recipes are in the [accessible UI skill](../.agents/skills/worldscript-accessible-ui/SKILL.md).

## Character

A quiet editorial workspace, not an AI dashboard. The text is the loudest thing on the screen.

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
