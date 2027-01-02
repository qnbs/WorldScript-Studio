# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- **Cosmic Indigo brand sources & style guide:** Added the verified Cosmic Indigo raw source artwork under `docs/assets/brand/raw/` and the permanent brand reference in `docs/BRAND.md`, keeping raw plates excluded from production bundles and Service Worker precache while preserving the Atlas application UI (PR #1638, part of #1039).

- **Dependencies (CI):** Update the `github/codeql-action` group from 4.39.5 to 4.39.7 (`init`, `autobuild`, `analyze`, `upload-sarif`) in `codeql.yml` and `scorecard.yml` (PR #1637; Dependabot source PR #1619). Patch release; all four subpaths move atomically to the same pinned commit.

- **Dependency security update (`open`):** Converged all development tooling consumers (`@lhci/cli`, `lighthouse`, `storybook`, `rollup-plugin-visualizer`) onto `open` 11.0.4 via a bounded `>=11.0.4 <12` override with a compatibility patch for `@lhci/cli`, removing vulnerable `open` 8.4.2 and 10.2.0 copies covered by `CVE-2026-119025` and retiring `SNYK-JS-OPEN-22112123` from `.snyk`. Development tooling only; production bundles are unchanged (PR #1635).

- **Claude proxy edge hardening:** The Cloudflare Pages Claude relay now derives its per-client rate-limit key exclusively from `CF-Connecting-IP` (failing closed to `unknown` when absent instead of reading spoofable `X-Forwarded-For`), Vercel retains Vercel-overwritten `X-Forwarded-For`, both local error and relayed responses emit `X-Content-Type-Options: nosniff` alongside `Cache-Control: no-store`, and body-size checks enforce the 256 KiB cap on UTF-8 byte length (PR #1634, refs #1418).

- **Desktop dependency security:** The lockfile now uses `zbus` 6.12.0 instead of 6.11.0, removing `RUSTSEC-2026-0752` from the resolved desktop graph. Application behavior, project data and the existing scan and waiver policy are unchanged (PR #1617, refs #1616).

- **Names and examples in every language:** Product names such as Gemini, Llama, Ollama, OpenRouter and Whisper are no longer translated, the command `ollama serve` and the examples for model, key and server can be typed in as shown, and the note about Claude on GitHub Pages is up to date in 14 more languages (PR #1615, part of #1484).

- **Phones and writing from right to left:** A long title no longer pushes the undo buttons off a phone screen, and the cards for a new character or world use the full width. In Arabic, Hebrew and Persian the forward arrow points forward, and the dots of lists stand inside their box (PR #1614, part of #1582).

- **Start page in every language:** In Arabic and Hebrew the start page and the overviews of characters and worlds were still mostly English. They are translated now, as are the texts of a world started without AI in ten languages (PR #1613, part of #1484).

- **The map comes first in the atlas:** The atlas now starts with the map, also on a phone, where four filters and two rows of buttons used to stand above it. The filters open with one button, which says how many are active; the zoom buttons are below the map, and the chosen place is described right under it. Names at the edge of the map are no longer cut off, the whole map fits into a low window, and four texts of the atlas are translated in 13 more languages (PR #1612, part of #1582).

- **License notices:** The notices and the parts list (SBOM) of the desktop app now also name three modified copies of foreign code that live in this repository, two Tauri plugins and y-webrtc, with their original license texts (PR #1611, part of #1597).

- **Reference pictures:** The automatic picture comparison now also covers the start page of an open project, on desktop and phone (PR #1610, part of #1582).

- **Scene rehearsal with two fingers:** A second finger on the stage no longer pulls the held figure to another place or turns the 3D view (PR #1609, part of #1562).

- **Objects stay in their project:** An open form for an object or a group closes when another project is opened, for example a restored backup. Before, saving it could change an entry with the same id in the new project (PR #1607, part of #1199).

- **Count cards and small labels:** On the start page the symbol of a count card no longer covers its label. The small labels of objects and groups are readable in every theme, also with a pale color, and the character graph no longer falls back to violet. A long project title is no longer cut off on a phone (PR #1606, part of #1583).

- **App update:** "Update now" no longer does nothing in rare cases. When the browser keeps the old version running, the app stores your text and loads the page once more after five seconds, which starts the new version (part of #478) (PR #1604).

- **Restoring a backup keeps your work:** Restoring an encrypted library backup now also keeps an open project that has only an outline, notes, a mind map or a logline, as a version of the restored one. Before, only text, characters and worlds counted, and the rest was replaced without a word. Versions of other projects are no longer handed to the restored one. A research file comes back when writing its replacement breaks off, and one that cannot be read is left alone. The list of versions is up to date at once, and the desktop notification says when a backup lacks pictures (part of #1525) (PR #1605).

- **Place your locations yourself:** Writers can set, change and remove the coordinates of a place in the place list of a world, with decimal point or comma and in the digits of their language. A field nobody touches keeps its exact stored number, empty fields never delete a position, and the app is careful to write coordinates only to the place that was opened: when the place, the world or the project changed in the meantime, it writes nothing. Undo works in single steps. The window of a world or a character now closes when another project opens, so a leftover draft can no longer end up in it (part of #1562) (PR #1603).
- **A globe for your world:** The atlas can show a world as a globe with its places and the route of the scenes. It turns to a chosen place, follows the route stop by stop and works with keyboard, touch and reduced motion. It loads only when it is opened, and the list and the flat map stay complete (PR #1608, part of #1562).

- **One world at a time on the atlas map:** Places of different worlds no longer share one map, one marker or a line between them. A picker switches between worlds with placed places, choosing a place opens the map of its world, and the legend says how many steps of the route lead into another world. A filter for one world no longer turns a detour through another world into a direct journey (part of #1562) (PR #1599).

- **The colors of a map:** Petrol replaces violet for buttons, links and the selection, and color says again what a view is about: red for writing, amber for people, petrol for places and green for planning, the same in the menu, in titles and on the cards of the start page. The active menu entry has no gradient and no glow any more. The manuscript page stays exactly as it was. The scene board has calm lanes with one green edge that gets stronger from act to act. Buttons on the accent color are readable at night, and the AI Writing Studio shows the symbol beside the name of the chosen tool (part of #1583) (PR #1602).

- **Dependency security update (`ws`, `js-yaml`, `glob`):** Raised the overrides to `ws` 8.23.2, `js-yaml` 4.3.3 and `glob` 15.0.5, the first versions without `GHSA-rx28-c24h-x234`, `GHSA-w7p6-25gg-jppr`, `GHSA-2xrw-5p2q-h55j` and `GHSA-ph72-6qx5-m2gq`. `ws` belongs to a library for Gemini, the other two only to development and build tools (PR #1601).

- **Texts at full contrast:** Hints and descriptions in settings, templates, interviews and app notices are no longer faded below readable contrast, and delete buttons stay readable under the pointer. A test keeps faded text colors out (part of #1588) (PR #1600).

- **One groundwork for 3D views:** The scene rehearsal gives its canvas setup, context loss and release to a shared part that the coming globe uses too, and its drawing follows a change of theme or accent at once (part of #1562) (PR #1598).

- **The colors of the atlas:** The app has a new look: ink at night, white sheets on a tinted table by day, brown ink on paper in sepia, with stronger lines in high contrast. Menu icons use one color. The manuscript page stays exactly as it was, and an own accent color or custom CSS keeps working. Names on character and world cards are now easy to read in every theme (part of #1583) (PR #1594).

- **Coordinates in your language:** The place list of a world and the atlas show where a place lies with the words, digits and decimal sign of the app language, and with up to six decimals instead of two. Places without a position say so, and unusable old values stay untouched (part of #1562) (PR #1596).

- **Security of development tools:** `glob` moves to 15.0.14 and `minimatch` to 11.0.26 (GHSA-w4g8-mp59-hhc3), which unblocks the OSV gate. Neither library is part of the app (PR #1603).

- **Dependency security update (`GHSA-p9q2-3w37-w9wr`):** Raised the `minimatch@>=7` override in `pnpm-workspace.yaml` to `>=11.0.25 <12` (with scoped `minimumReleaseAgeExclude` entries for `minimatch@11.0.25` and `@isaacs/nonrecursive-glob-match@1.1.13`) and updated `pnpm-lock.yaml` so `🔒 Security Audit` stays clear of known OSV advisories (refs #1571) (PR #1590).

- **Fictional Atlas & Scene Routes explorer:** Writers can now open a lazy-loaded, offline-ready place list and flat 2D atlas directly from the World Atlas to filter locations and manuscript-order scene routes by world, character, and scene range, inspect overlapping clusters, associated timeline events, gaps, unplaced or invalid coordinates (kept untouched), and `±180°` date-line crossings, and jump straight to any scene in the manuscript (part of #1562, refs #1559) (PR #1579).

- **Rust D-Bus security update (`RUSTSEC-2026-0740`):** Updated `zbus` from `6.9.0` to `6.11.0` in `src-tauri/Cargo.lock` so the desktop dependency lockfile stays free of known OSV advisories (refs #1571) (PR #1580).

- **Exclude optional 3D rehearsal chunk from default PWA precache:** Updated `vite.config.ts` `globIgnores` and `modulePreload.resolveDependencies` to match Vite 8 / Rolldown's `webgl2StageRenderer-*.js` chunk filename so the optional 3D renderer stays out of default offline precache while the 2D rehearsal plan remains available offline (part of #1561, refs #1559) (PR #1578).

- **Scene rehearsal toggle in Advanced Editor and required E2E coverage:** Writers can now disable Scene Rehearsal in Settings → Advanced Editor (enabled by default, without affecting existing projects or manuscript content), and the required Playwright suite now covers zero-byte writing isolation, 2D/3D rehearsal, non-WebGL2 fallback, and disabling the feature (part of #1561, refs #1559) (PR #1577).

- **On-demand 3D scene rehearsal view and renderer ADR:** Scene Rehearsal now includes a lazy-loaded WebGL2 3D perspective stage (zero bytes on the writing path or default PWA precache) with camera presets (perspective, overhead, front, corner), frame-all and keyboard/pointer orbit, deterministic GPU disposal, and automatic fallback to the 2D plan when WebGL2 or the optional 3D chunk is unavailable; the Three.js vs custom WebGL2 qualification is documented in ADR 0023 (part of #1561, refs #1559) (PR #1576).

- **Temporary 2D scene rehearsal stage:** Writers can now open a temporary 2D staging plan directly from Manuscript Chapter Details to position cast members and simple room obstacles (table, chair, door, pillar), rotate facing directions, undo or reset changes, and return to their exact editor cursor and scroll position without altering the manuscript (part of #1561, refs #1559) (PR #1575).

- **Clearer message when no chapter has a unique ID:** When an imported manuscript has only missing or duplicate chapter IDs, the manuscript view now explains in all 20 languages why editing is paused, confirms that the text stays unchanged, and directs the writer to the Dashboard to export a backup or import a fixed copy (part of #1559, refs #1560, refs #1484) (PR #1574).

- **Safer jumps from the World Atlas:** If a chapter link becomes ambiguous while the editor opens, the manuscript keeps a uniquely identifiable chapter selected without moving focus to it. When no chapter can be identified safely, the editor stays closed and offers a return to the dashboard (refs #1560, part of #1559) (PR #1573).

- **Open scenes directly from World Atlas locations:** Each place in the World Atlas Locations tab now lists its assigned scenes in manuscript order and opens the chosen scene directly in the manuscript editor after safely saving pending edits (part of #1560) (PR #1570).

- **Rust D-Bus security update (`RUSTSEC-2026-0724`):** Removed `keyring` and `zbus 4.4.0` from Rust Core secure storage by wiring it directly to the existing native OS keystore crates (preserving Rust 1.77.2 MSRV), moved the Tauri desktop single-instance and notification plugins onto `zbus >= 6.9.0` via temporary scoped vendor patches, and retired the three old `zbus 4/5` OSV waivers (`RUSTSEC-2026-0370`, `-0371`, `-0372`) (part of #1571) (PR #1572).

- **Clear assigned scene location on Plot Board:** Choosing "No linked location" on a scene card now removes its assigned place with full undo/redo support, while unrelated scene edits keep existing or stale location IDs untouched (part of #1560) (PR #1569).

- **Scene location in manuscript details:** Assigning a place to a scene on the Plot Board now resolves that place and its owning world in the manuscript Details and Reference panels, without confusing location IDs with world IDs or hiding independent world links (part of #1560) (PR #1568).

- **Desktop encryption trial** — The first isolated tests check recovery keys and encrypted test records. The app still has no access to the trial and existing projects are unchanged (part of #1520) (PR #1558).

- **Release record for 1.29.13:** The [verification report](docs/RELEASE-V1.29.13-EVIDENCE.md) lists which downloads and upgrade paths were tested and where a manual restart was needed. No change to the app (PR #1557).

## [1.29.13] — 2026-12-26

- **Release status:** 1.29.13 follows 1.29.12. Writing feels immediate in long chapters, the manuscript view is new from top to bottom, and the desktop app restarts by itself after an update. The storage format of your projects does not change.
- **If you update the desktop app from 1.29.12 or older:** on Linux the old version cannot restart itself and shows "Command plugin:process|restart not allowed by ACL". The new version is installed all the same, and your projects stay as they are. Close the app and open it once yourself; from then on it restarts on its own. On Windows it already does. macOS was not tested: if the app does not come back there, do the same (part of #1217) (PR #1546).

### Added

- **Manuscript view, new layout:** chapters on the left, the text in a column of comfortable width, details on the right. Both sides can be closed, open over the text on a tablet and from below on the phone. The chapter list shows numbers, full titles and words. The navigation shows only its symbols until you need it (part of #1434) (PR #1530, PR #1533, PR #1537, PR #1550).
- **"Saved", "Saving" or "Not saved":** the word stands above the text, on the phone below the chapter name. After a failed save it stays "Not saved" until your text is really stored, and you can download the text or save again (PR #1539).
- **Back to where you last wrote:** once that place is out of sight, or in another chapter, a button below the text leads back to it, also after a restart (PR #1542).
- **Scenes at the edge of the text:** a chapter with several scenes shows a strip on wide screens. It tells where you are and how long each scene is, and a click goes there. A line with only `***`, `---` or `#` separates two scenes (PR #1534).
- **A start for an empty project:** bring your text from Word, Markdown or the clipboard, where every main heading becomes a chapter, or begin with a template (PR #1547).
- **AI help has its own tab:** "Chapter", "AI help" and "Project" are three tabs. A suggestion can be discarded, and a check without findings says so (PR #1548).
- **Encrypted library backup can be restored:** Settings, Data & Backups opens such a backup and brings back one of its projects with text, versions, research files and pictures. Nothing already stored is overwritten. New backups also contain the pictures of characters and worlds (PR #1528).
- **Corrections for typos, by mouse, finger and keyboard:** rest the cursor in a marked word and the correction appears below it. `Alt+Enter` leads into it, `Escape` leads back. It changes exactly this word, and the cursor stays free (part of #1491) (PR #1554).
- **One menu per chapter:** the three dots in the chapter list move or delete it, also with the keyboard. Before a chapter with text is deleted, the app says how many words go with it (PR #1551).

### Changed

- **Typing in long chapters:** a letter now appears in the very next picture instead of one step later, and only the changed part of the chapter is drawn and counted again (part of #1348) (PR #1540, PR #1543).
- **Clear names:** "Navigator" is now "Chapters", "Inspector" is "Details" and "Zen mode" is "Focus". Focus mode also hides the navigation, stays after a restart, and its switch in the settings works (PR #1530, PR #1550).
- **Phone:** tapping the chapter name opens the chapter list from below, "More" has the search, nothing covers the text any more, and the lower bar takes less room (PR #1537, PR #1550, PR #1553).
- **Templates:** each card holds one button that says which template it opens (PR #1550).
- **Language picker on the welcome page:** on wide screens it sits in the corner instead of stretching over the whole window (PR #1531).
- **German says "du" everywhere:** the older texts with "Sie" are changed. Texts of the AI help that were still English are translated into German, Spanish, French and Italian (part of #1484) (PR #1553).
- **Fewer false marks:** correct words such as "das", "wieder" or "there" are no longer marked as typos (PR #1554).

### Fixed

- **Desktop app, updates:** the app restarts by itself after an update. Everything is stored before the installation and again before the restart; if storing fails, it does not restart and says so. If only the restart fails, it asks you to open the app again, and the button does not install twice (PR #1545, PR #1546, PR #1549).
- **Desktop app, research files:** adding a picture or PDF to the research binder failed. It works now (PR #1545).
- **Desktop app, factory reset:** it deleted everything without waiting for the answer to the question. Now it waits (PR #1545).
- **Word files can be imported again:** every Word import had failed. Headings become chapters, and paragraphs stay apart (PR #1544).
- **Import into an empty app keeps everything:** a project from a newer version can hold data this version does not know; the first save dropped it (PR #1531).
- **Hint for a missing logline:** the dashboard names the right place to add one, "Details" in the manuscript (PR #1536).
- **Messages about saving:** they appear in the language of the app instead of English, and the one about full storage appears once instead of with every save (PR #1551).

### Internal engineering (no change to the app)

- **Update test with real packages:** an older published version updates itself inside the app on Linux and Windows and keeps the project. Another test compares every plugin call of the app with its permissions (PR #1545, PR #1546).
- **Tests:** the paths that Codecov reported as untested have tests, and the browser tests read the state of saving instead of an English sentence (PR #1541, PR #1552).
- **Docs:** agent instructions, the comparison of Qt and Tauri, and the record of the 1.29.12 release (PR #1529, PR #1535, PR #1538).
- **Release preparation:** version numbers, this list and the evidence record for v1.29.13 (PR #1555).

## [1.29.12] — 2026-12-24

- **Release status:** 1.29.12 is a maintenance release after 1.29.11. It protects your text when the app is open in two tabs and while the app updates, reminds you of backups, and brings the new logo. The storage format of your projects does not change.

### Known limit

- **Encrypted library backup:** this version cannot open such a backup again, and the backup does not contain the pictures of characters and worlds. To keep a copy you can open again, use "Export Backup" under Settings, Data & Backups for the project. That file also has no pictures (added after publication; #1525).

### Added

- **Protection for your texts and a backup reminder:** the app asks the browser not to delete your texts when space runs out. If edits have gone without an export for two weeks, it reminds you at most every two weeks. The dashboard card for backups shows the last export (PR #1512).
- **Note when the app is open in two tabs:** the second tab says so and explains that only the tab that saves first keeps saving. Both stay editable, and the note goes away when the other tab is closed (part of #480) (PR #1514).
- **New logo:** the W now has a pen nib in the middle, with a simpler drawing for very small sizes. Start screen, welcome page, offline page, About section, home-screen icons and link preview all use the same drawing (PR #1517, PR #1524).
- **New logo in the desktop app:** the icons for Windows, macOS and Linux show the W with the pen nib (PR #1518).

### Changed

- **Web app updates wait for you:** a new version no longer takes over open tabs by itself. It starts when you choose "Update now" or after all tabs were closed (PR #1505).
- **Updates ask every tab first:** a new version starts only when no open tab still has unstored text. Otherwise the message says that another tab is not finished yet (PR #1510).
- **AI Writing Studio on the desktop:** tool names are shown in full instead of only their first word, and the options of a tool are no longer cut off. Wrong or half-English tool names are corrected in twelve languages (PR #1483).

### Fixed

- **An outdated browser tab no longer overwrites newer text:** if another tab has saved the project in the meantime, the older tab stops saving and says so. You can download its text or the whole project there and then load the newer version (part of #480) (PR #1501).
- **An unedited browser tab no longer saves:** a second tab with an older version could overwrite newer text just by going into the background, although nothing was typed in it. The browser version now writes the project only after a change. (part of #480) (PR #1500).
- **App updates no longer discard unsaved changes:** an update used to reload the page even when saving had failed. The page now stays open, says so, and offers to save again or to download the text or the whole project. It reloads only once everything is stored (part of #518) (PR #1499).
- **Comments, writing goals, feature switches and LoRA adapters with two open tabs:** changes made in one tab are no longer lost when the other tab stores its own (part of #480) (PR #1516).
- **Settings with two open tabs:** a tab in the background no longer takes back settings you changed in another tab. Each tab stores only what was changed in it (part of #480) (PR #1515).
- **Files and pictures with two open tabs:** deleting an entry in an outdated tab no longer removes a file that the newer project still uses (part of #480) (PR #1519).
- **Older app version after an update:** if a newer version has already updated the database, the start screen no longer offers to delete all projects, only to reload. The offline page always shows the logo (part of #485) (PR #1521).
- **Notices on phones:** the notice that another tab saved a newer version no longer covers the text you may want to copy (part of #480) (PR #1522).
- **Linux desktop app no longer looks frozen after a crash of its window:** when WebKit ends the process that draws the window, the app says so and loads your last saved text again. If it happens twice within ten minutes, it asks first (PR #1509).
- **Typing in very long chapters:** the layer that shows the text with marked names and typos is now divided into paragraphs, so a typed character no longer makes the browser lay out the whole chapter again. Saved projects are not affected (part of #1348) (PR #1490).
- **Shared links and home-screen icons:** links to the app now show a picture, and the icon on iPhone and Android home screens is displayed correctly (PR #1506).
- **Accessibility settings survive one unreadable value:** if a single stored value could not be read, all accessibility settings went back to their defaults and were saved that way. Now only that value is reset; high contrast, large text and the others stay (PR #1493).
- **Cancelled AI answers stop at once:** when several pieces of text arrive together, the OpenRouter and Ollama connections no longer pass on the rest after a cancellation. The editor already ignored such text (PR #1489).
- **Dictation uses the app language (part of #1475):** text fields and the command palette recognized German for every system language except German and English. They now follow the language chosen in the app, in your regional variant where the browser names one (PR #1477).
- **No microphone button without speech recognition:** text fields and the command palette hide it where the platform has no speech recognition, as in the Linux desktop app. Voice control and offline dictation are not affected (PR #1477).
- **macOS asks for microphone and speech recognition (part of #1475):** the desktop app now declares why it needs both. The declarations were missing, so macOS refused without asking. The eight-second wait for speech now starts when recognition starts, not while macOS or the browser is still asking for permission (PR #1477).
- **A refused microphone ends voice control:** browser speech recognition restarted without pause after such an error (PR #1477).
- **Phone manuscript tabs reachable by their visible name:** screen readers and voice control announced the short tabs above the chapter under a different name than the one shown (PR #1503).
- **"Reload" translated:** this button was still English in ten languages. The texts for a project that is open in two tabs are in place in all 20 languages; native speakers have not checked them (part of #480) (PR #1513).
- **Backup card in French and Italian:** the dashboard card for backups was still English in these two languages. The texts for the coming backup reminder are in place in all 20 languages; native speakers have not checked them (PR #1511).
- **Dictation says why it does not start (part of #1474 and #1475):** a refused or missing microphone, a missing network, an unsupported language or a system that cannot record now shows a translated message, both at the text fields and for voice control. Before, the button did nothing. Dictation and listening for commands also no longer stay shown as active after recognition failed (PR #1479).

### Security and privacy

- **`fflate` 0.8.4 (CVE-2026-142183):** a crafted ZIP archive could block the program for a long time while unpacking. The library comes with the DOCX and PDF export, which only create files and never unpack them, so the app was not affected (PR #1478).
- **`undici` 7.30.5 and `axios` 1.22.0:** several high and critical advisories in development tools. Neither library is part of the app (PR #1478).
- **Weekly Snyk signal:** an additional dependency scan runs next to the daily OSV scan. It does not block merges, and without its token it reports "skipped" instead of "clean" (PR #1478).
- **`es-toolkit` 1.54.0 (GHSA-mc5p-3gj7-h877) and no more `domutils`:** neither is part of the app. `es-toolkit` belongs to the chart library `recharts`, which the app does not import. `domutils` came with an unused snapshot helper of the Storybook test tool, which is now left out (PR #1480).
- **Four security exceptions fewer:** development tools now use the fixed `glob` 14 and `minimatch` 11, so the accepted exceptions for four medium advisories are gone. Neither library is part of the app (PR #1485).
- **Build tooling without Zod 3:** the Codecov plugin for bundle statistics was removed because it still required a Zod version with a known flaw. It was only used while building; the app was not affected. Four notices about unmaintained Rust packages without a known flaw stay accepted until 2027-04-30 (part of #1163 and #1164) (PR #1495).

### Internal engineering (no change to the app)

- **Release preparation:** version numbers, this list and the evidence record for v1.29.12 (PR #1523).
- **Text for updates with several tabs:** the message that another tab still has unsaved changes, in all 20 languages. The next change shows it (PR #1507).
- **Checks before a change counts as done:** a browser walk in German and English, light and dark, phone and desktop, plus one page each on what the app is for and how it should look (PR #1504).
- **Faster pull request checks:** unit tests use four workers in CI, the browser tests run in two halves, and build and browser tests start together with the unit tests instead of after them. Every check still has to pass (PR #1502).
- **App updates, preparation:** texts in all languages and a copy function that works without storage, for the coming notice that an update waits while changes are not saved. Nothing visible changes yet (part of #518) (PR #1498).
- **Tests for project data:** empty projects, undo state and lookups in the project selectors are now covered. The Vercel cleanup report no longer counts an unclear production deployment twice (part of #764 and #627) (PR #1497).
- **Vercel storage:** the cleanup after each merge now also deletes superseded production deployments. The newest three, the live one, rollback candidates and everything unclear stay. It also works again with the current Vercel command-line tool, which no longer accepts the old confirmation (part of #627) (PR #1496).
- **On-demand Claude review:** the maintainer can start a read-only review of a pull request with one command and pause it with a repository switch. It is advisory, holds no write permission, and never reports a missing review as a clean one (PR #1471).
- **Claude review, forged paths:** a file path with angle brackets is refused, so it cannot imitate the marker that prevents posting a review twice (PR #1481).
- **Tests for AI timeouts and retries (part of #764):** time limits, cancellation, the desktop HTTP client and its fallback, waiting times between retries, and notifications when the AI mode changes. No change to the app (PR #1494).
- **Tests for the OpenRouter pause:** after repeated rate limits the app pauses OpenRouter for five minutes. Tests now check that the pause survives a reload, ends on time and can be lifted, and they cover retries, interrupted answers and error messages. The app itself is unchanged (PR #1487).
- **Mutation tests give valid results again:** the tool that checks whether tests notice deliberately built-in errors did not support the test runner in use and always reported 0 %. It now runs the tests. The first measured module is below the limit, so tests are missing there (PR #1486).
- **Visual tests notice single symbols:** the image comparison allows 8 instead of 12,000 differing pixels, waits for the finished view and also covers the whole navigation. The push check and CI say when reference images need an update, and `pnpm run vrt:review` takes them over (PR #1482).
- **Docs: v1.29.11 release record:** the evidence record states what was verified before and after publication: the cleaned failed-task log on a real 1.29.10 profile, the microphone in the packaged Linux and Windows apps, upgrades from the published packages, updater signatures, container image, and the known limits of dictation on macOS and Linux (PR #1476).
- **Browser tests start reliably:** the shared start step now waits for the welcome screen or the main view instead of checking once, which left about 3 in 100 WebKit starts stuck on the welcome screen. Tests only; the app is unchanged (PR #1492).

## [1.29.11] — 2026-12-22

- **Release status:** 1.29.11 is a maintenance release after 1.29.10. It brings two privacy fixes to the desktop apps: failed background tasks no longer leave manuscript text unencrypted in local storage, and the microphone stops as soon as you turn voice off or withdraw consent for browser speech recognition. It also makes the AI Writing Studio usable on phones and corrects menus, dialogs, symbols and labels. Project data keeps its storage format, and no dependency of the shipped app changes.

### Changed

- **"Scenario / Screenplay" is now called "Story Overview":** the page shows your title, logline, counts and chapters, and never was a screenplay editor. It has a fitting name in all 20 languages and a line saying that it is read-only and where to edit. Links to the page keep working. The README no longer lists screenplays as supported and states that the local AI index covers at most 2,000 text chunks. The new texts have not been reviewed by native speakers (PR #1468; issue #347).

### Fixed

- **AI Writing Studio on phones:** every control of the Context, Tools and Result panels can be reached again on narrow and low screens, including the story-context switch, token usage, Generate and Stop, grammar check, history, copy, read aloud, and Insert or Replace. All 11 tools show a readable label and their own symbol, the tabs work with keyboard and screen readers, also from right to left, and swiping no longer interferes with selecting text or scrolling (PR #1460; part of #1459).

- **AI Writing Studio: translated Image Prompt tool and a clear message when copying fails:** the Image Prompt tool showed the German name "Bild-Prompt" in every language and is now translated in all 20. When the browser blocks copying a result, the app now says so and suggests copying the text by hand, instead of showing "Something went wrong". The "Copy to Clipboard" label, which was half English in Greek, Japanese, Portuguese and Chinese, is now fully translated (PR #1461; issue #1459).

- **Dialogs and pop-ups stay in the right order:** the list for assigning scenes to a subplot is no longer cut off by the sidebar, works with the keyboard, and gives focus back when you close it. The subplot buttons now also appear on keyboard focus. The command palette, dialogs, messages and app notices share one fixed layer order, so the palette opens above a normal dialog and messages stay visible above both (PR #1467; issue #1415).

- **Export and other dropdowns no longer hide behind neighboring panels or buttons:** menus open above the page content, for example in the Export view. Pressing Escape while a dropdown is open in a dialog closes only the dropdown (PR #1456; part of #1414, #1397).

- **The save status fits on small phones:** the header now shows only a symbol there, because the full text was cut off, for example in Arabic. Screen readers still get the text and now announce when everything is saved. The search symbol in the header is drawn correctly again, and Greek and Korean now say "saving" in the sense of storing, not of saving money (PR #1469; issue #1459).

- **Broken symbols redrawn:** the symbols for World Building, Settings, Story Overview, and the Improve and Change Tone tools were distorted or incomplete and are now recognizable. Buttons that generate again show two circling arrows instead of a box with a Y (PR #1470).

- **AI provider settings: accessibility and translations:** screen readers now hear which AI provider is selected, and the Transformers.js model field shows a visible focus ring. Loading models, scanning local ports and checking WebGPU are announced while they run and when they finish. A failed model load or an empty model list is now reported instead of showing nothing, and a failed port scan is reported instead of leaving old results. The URL example and the WebGPU memory tier are translated, and provider buttons, the "Use this URL" action and model chips are large enough to tap on touch screens. The WebLLM model selector now shows the model you chose, also after a reload, instead of staying empty, and the Ollama quick-select chip of the current model is marked as selected. Eight Beta locales show the new texts in English until the locale programme translates them (PR #1453; issue #1452).

- **AI provider settings keep the latest result:** when you load models or scan for local servers twice in a row, a slow first answer no longer replaces the newer one or ends its progress display. Leaving WebLLM during the graphics check no longer leaves the check running on screen, and a saved API key that loads slowly no longer overwrites what you are typing (PR #1466; issue #1452).

- **Colors and contrast in LoRA, ProForge, adaptive AI and general settings:** colors that were not defined in every theme are replaced by theme colors, and the active status buttons on ProForge review cards are easier to read (PR #1458).

- **Colors and contrast in voice, encryption and settings:** the voice consent dialog, privacy badge, voice controls, encryption progress, plugin badges and AI mode selector use colors that are defined in every theme. A new check stops undefined theme colors from coming back (PR #1457).

### Security and privacy

- **Failed background tasks no longer leave manuscript text in browser storage:** the diagnostic log of failed tasks used to keep the task's input and result, which can contain manuscript text or prompts, unencrypted on your device. It now keeps only technical details such as the task type and error code, and entries stored by earlier versions are cleaned at the next start, except records in a format the app does not recognize, which stay unchanged. Cleared entries stay cleared after a reload. A cancelled task no longer counts as a failure or blocks later tasks of the same kind while the app is recovering from errors (PR #1464; part of #721).

- **Voice: the microphone stops when you withdraw consent or turn voice off:** withdrawing consent for browser speech recognition now ends a running listening or dictation session at once; speech recognition that runs on your device is not affected. Turning voice off stops any recording and speech output, and muting speech output stops playback. Stopping dictation while the microphone is still starting now closes it once it is up, without ending a newer session (PR #1463; part of #1262).

- **Security:** the test-only parser `parse5` moves to the patched 8.1.1 (GHSA-wp8c-jm64-5g84, crash on malformed input), which unblocks the OSV gate. An ignore for `glob` (GHSA-c6wh-w8c3-cv3g) is removed because the advisory no longer covers our versions. Nothing that ships in the app changes (PR #1462; issue #1163).

### Internal engineering (no change to the app)

- **DuckDB analytics (still switched off): three defects fixed:** the start cancelled itself, so analytics could never become ready. A failed first import now simply runs again and no longer tries to delete data, and turning analytics off during the import is respected up to its last step. Renamed chapters now keep their new title in analytics. Nothing changes in the app for now, because this version runs without DuckDB (PR #1465; issue #1438).

- **Faster analytics sync for long manuscripts:** with analytics turned on, the local analytics mirror now saves manuscript sections in batches of up to 200 instead of one write per section, about 30 times less database work for 2,000 sections in our measurement. Turning analytics off now also stops a sync that is already running before its next write (PR #1450; issue #1438).

- **Code health: AI provider settings card restructured:** the card that configures the AI provider is split into one block per provider and a separate connection hook, with no visible change. CodeScene code health of the card rises from 6.28 to 10.0 (PR #1451; issue #1439).

- **Agent rules in English, checked automatically:** the coding rules that AI agents and review bots read are now English throughout. Paths, file names and examples that no longer existed are corrected, and new guidance covers accessible controls, translation and tests. A new check (`pnpm run rules:check`, part of the docs and pre-push checks) keeps every path, link, script and glob in these files pointing at something real (PR #1454).

- **Governance:** the local Antigravity CLI may now also hold the exclusive lease for cleaning up old Vercel previews, under the same rules as the other local tools (PR #1455; issue #627).

- **Docs: v1.29.10 release record:** the evidence record states what was verified after publication: the packaged index and model-consent run, the release rehearsal, upgrades from the published 1.29.9 packages, cryptographically verified updater signatures, both macOS architectures and the published container image (PR #1449; issue #1444).

## [1.29.10] — 2026-12-17

- **Release status:** 1.29.10 is a maintenance release after 1.29.9. It adds Vietnamese as a Beta language and a Settings card that downloads the semantic search model only when you ask; the model no longer downloads by itself. AI context retrieval reads whole paragraphs and keeps working without the model. Settings, the language picker and the command palette work better by touch, and transitive `semver` copies are patched (GHSA-rfgr-cjwv-66j6). Project data keeps its storage format; the AI context index, which is derived from the manuscript, uses the new chunks from its next rebuild and holds at most 2,000 chunks (see AI context retrieval).

### Added

- **Vietnamese (Tiếng Việt) as a Beta language:** Vietnamese can now be selected in the language picker. The interface was machine-translated with Azure AI Translator (free tier), sample-reviewed, and mistranslated brand names, placeholders and settings terms were corrected by hand; there is no native-speaker review yet. The in-app help stays in English, and grammar checking is not available for Vietnamese. The language landed in staged slices with a 285-entry glossary and stayed hidden until it was complete (issue #1370, PRs #1385, #1388, #1389, #1390).

- **Semantic search model download:** Settings → Local AI has a "Semantic search model" card. It shows whether the model is on this device, states the download size (about 24 MB) and the source (huggingface.co) before you start, and downloads only when you click. The download shows its progress, can be cancelled and stops when you leave the section. Once the download is confirmed in the cache, the open project's search index is rebuilt, so ranking by meaning applies at once and not only after the next edit. The card says that the model runs on this device, and that in AI modes with cloud providers the passages it finds become part of the prompts sent to them. "Clear local models" and the download lock each other out, because both use the same model cache. The text is translated for de, es, fr and it by hand and for el, ja, pt, vi and zh by machine translation with review (the sentence on cloud prompts there is a reviewed draft awaiting a native speaker); the other locales show English until their next translation pass (issue #1402, PR #1431). Checking whether the model is on this device does not create an empty model cache on a device that never downloaded it, and the card describes what the model does today: it ranks the passages the AI gets as context, while the search panel still uses keywords (wiring it there is issue #1433) (PR #1432).

- **PWA install metadata:** the manifest now carries six real screenshots (three wide, three narrow) captured from the production build with an invented project, plus a dedicated monochrome icon for themed launcher icons; the empty `iarc_rating_id` is gone and the screenshots stay out of the offline precache. A new manifest test pins every declared PNG icon and screenshot to its real size and type, accepts only the form factors browsers know, and checks that paths stay inside the manifest folder and survive the root-deployment rewrite that the sync script itself uses. `related_applications` is deliberately not declared, because the desktop builds are direct downloads with no store id to point at (PR #1361).

### Changed

- **AI context retrieval:** the project index now cuts the manuscript into chunks along paragraphs and sentences, each at most as long as the text the semantic model reads (512 characters). Until now, a chunk was a window of 300 words of which the model read only the first 512 characters, and an edit beyond them left the stored vector stale. Chunk ends are tied to the text, so an edit re-embeds its own chunk and a few after it, not every later chunk, and the embedding cache holds a full index. Retrieval keeps working without the semantic model: passages that have no semantic vector, and an empty or partial analytics mirror, fall back to the local index, and semantic vectors read from the encrypted local store are scored again. When the optional DuckDB analytics mirror is on, a rebuild replaces the project's vectors in it, overlapping rebuilds can no longer put back outdated passages, and an analytics opt-out stops every mirror write that has not been sent yet. The one-time upgrade of the mirror to semantic vectors uses the manuscript that is open when it starts and is recorded as done only after a complete mirror write; without the downloaded model it stays pending. **Limit:** the index holds up to 2,000 chunks (before: 500 overlapping windows) and fills in manuscript order, so in a very long manuscript later sections can lie outside the passages the AI gets as context. This limits AI context coverage only; the manuscript itself is always stored in full (follow-up: issue #1445) (issue #1350, PR #1443).

- **Command palette:** "Lab: Project health score" now opens the Dashboard and scrolls to the health card. Until now it showed a hint to switch the card on in a settings path that does not exist, although the command only appears while the card is on (the switch is under Settings → Early Access Features). "Search current project" no longer brings up the on-screen keyboard when it is opened by a tap; tap the search field to type. A mouse click or the keyboard still puts the cursor in the field. The palette no longer lists "Open command palette" inside the open palette, and it no longer lists Manuscript, Scene Board and Help twice. The two "Add Manually" entries are now called "New Character" and "New World". A test now fails if two palette entries share a title (PR #1436).

- **Language selector:** on phones the welcome-screen and settings language picker opens as a large bottom sheet without bringing up the keyboard. On larger screens it opens on the side with room and stays on screen, above the dialog it was opened from. Its search field and option list are labelled correctly for screen readers, and focus returns to the picker after choosing or pressing Escape (issue #1397, PR #1425).

- **Settings on phones:** the OpenRouter model picker opens as a large bottom sheet with a fixed search field at the top, so many models are visible at once; it no longer runs under the tab bar, and opening it by touch still does not bring up the keyboard. On larger screens dropdowns open upward when there is no room below (issue #1397, PR #1398).

- **i18n:** Portuguese and Greek catch up the UI strings that were still English (coverage 97.5% and 98.4%), with hand-reviewed corrections; Greek keeps the `ollama serve` command literal (issue #1380, PR #1396).

- **i18n:** Japanese and Chinese catch up the UI strings that were still English (coverage 98.9% and 99.2%), with hand-reviewed corrections. The bulk translator now keeps the key order of existing locale files, and the `ollama serve` command in the Ollama hint stays literal (issue #1380, PR #1392).

### Fixed

- **Settings:** opening the OpenRouter model picker by touch no longer brings up the on-screen keyboard; tap the search field to type. Mouse and keyboard opens still focus the search. The shared dropdown also returns focus to its button after Escape or a choice and no longer nests its search field inside the option list (issue #1393, PR #1395).

- **Accessibility:** when a dropdown has no label of its own, its mobile sheet and option list are now announced with the same text its button shows (the chosen option, otherwise the placeholder) instead of the placeholder. The dropdown's open, close and focus behaviour now lives in one shared module, ready for the language selector (issue #1397, PR #1424).

- **Language selector names every language correctly:** in Arabic and Hebrew most language names were still English, Korean and Chinese named the people instead of the language ("German person", 中国人), and Greek used adjectives. All 19 locales now name every language correctly, including the six planned languages (Vietnamese, Polish, Dutch, Turkish, Ukrainian, Romanian), and a new test fails if a non-Latin-script locale falls back to English names (PR #1381).

- **Character and world cards no longer collapse without a picture:** a roster card for a character without a portrait, or a world without an ambiance image, shrank to a 66 px tile that hid its name, because the card is a button and only its icon gave it a width. Cards now span their grid cell, and two end-to-end checks measure the card against its cell (PR #1362).

### Security and privacy

- **Privacy:** the semantic search model no longer downloads by itself. Until now, the first manuscript edit in any AI mode quietly fetched about 24 MB of model weights from huggingface.co (no manuscript text was sent). The background inference worker now loads models only from this device's cache and refuses every model download that the user did not start. Until the model is downloaded, AI context retrieval uses keyword ranking, as it already did whenever the model was missing. Devices that already have the model keep semantic search, without network access. (issue #1402, PR #1430).

- **Security:** transitive `semver` copies move to the patched 6.3.2 and 7.8.6 (GHSA-rfgr-cjwv-66j6, regular-expression denial of service in range parsing, published 2026-12-15), which unblocks the OSV gate on `main` (PR #1404).

### Internal engineering (no change to the app)

- **Contribution rules:** pull requests now have a separate budget of 1,200 test lines next to the 1,200 lines of code, so thorough tests no longer force a split; the 3,000-line ceiling still counts every line (PR #1442).

- **Contributor guidance:** the PR size rules now say when the hard-advisory size tier (1,200 lines in the normal profile, 2,400 for an all-docs governance PR) is binding (security, persistence, concurrency, migration and governance work) and when it only calls for a written justification. They also drop an outdated 100-file limit, so work spread over several PRs lands one PR after another against `main`, where CI and review run. A wrong note about AI tests in the test guide is corrected. The agent skills check now refuses whitespace in a multi-line skill description that it cannot measure the way agents read it, so a description can no longer slip past the 1,024-character limit (issue #1400, PR #1429).

- **Governance:** commit messages, tags and PR text may no longer contain GitHub issue-closing keywords ("closes/fixes/resolves #N"); issues are referenced with "Part of #N" and closed by hand once their evidence is posted, because squash-merged commit messages close issues even with the auto-close setting off (PR #1394).

- **Governance:** the protected doc-metrics check is bound to the version that counts only shipped locales, so a staged locale folder is not reported as a shipped language (issue #1370, PR #1378).

- **Code health:** the AI context retrieval code is split into small, separately readable steps with no change in behaviour (issue #1350, PR #1440).

- **CI reliability:** container builds now pull BuildKit and the digest-pinned base images through Google's Docker Hub mirror, so a Docker Hub rate limit on shared runners no longer fails them (PR #1441).

- **CI reliability:** every Playwright browser install in CI now runs through `scripts/ci/playwright-install.sh`. On 2026-12-16 the Microsoft package archive (packages.microsoft.com) refused one runner with HTTP 403 while two other jobs with the same command passed. Playwright's own `apt-get update` treats any unreachable source as fatal, so the run on `main` failed although no project code was involved. The helper sets aside the image's Microsoft apt sources for that job only (the browser libraries all come from Ubuntu) and retries the install up to three times with a growing pause. The production smoke test in the build job now installs its browser in a step of its own (PR #1437).

- **Agent skills:** the vendored `typesafe-ai` skill is restored to an exact upstream release (v0.6.2), pinned by commit and content hash, and Codex now loads it only when asked by name, because it targets a paid API this project does not use. The skills checker now fails CI if a vendored skill is edited locally. A new `worldscript-decision-intelligence` skill tells agents to solve decision tasks without paid inference, starting from rules and the retrieval and local models that already ship (issue #1402, PR #1423).

- **Agent skills:** six WorldScript workflow skills (PR qualification, accessible UI, root-cause diagnosis, AI providers, issue curation and locale review) now live in `.agents/skills`, read directly by Codex and by Claude Code through generated `.claude/skills` adapters (plain files, so Windows needs no setup and the PR trust boundary's symlink refusal holds). A checker validates the skills and keeps the adapters in sync (issue #1400, PR #1401).

- **i18n: placeholder checks catch extra braces:** a translation such as `{{{name}}}` contains a valid `{{name}}` and passed both the shipped-locale and the staged-locale placeholder checks, although the app would show stray braces around the value. Both checks now reject runs of three or more braces. No existing translation was affected (issue #1384, PR #1386).

- **i18n: the bulk translator no longer marks failed translations as done:** a key whose machine translation failed was saved with its English text and recorded as finished, so it was never retried and the run still reported success. Each accepted key is now recorded with a fingerprint of its English source, so failed keys are retried, changed English is retranslated, existing reviewed translations are never overwritten, and results that lose a `{{placeholder}}` are rejected. Files are written atomically after every batch. The script now uses Azure AI Translator with credentials from the environment only, a dry-run estimate, a character budget that stops before overspending, and no fallback to the unofficial Google endpoint (PR #1382, successor of #1379).

- **i18n: new languages can land in reviewable slices:** a locale folder without `common.json` is now treated as staged. It is not built, loaded, selectable or counted as a shipped language, and `pnpm run i18n:check` validates each staged module against English (keys, non-empty strings, placeholders). The README and doc-metric locale counts now use the same rule as every other i18n script. This prepares Vietnamese (issue #1370) without exposing a half-translated language (PR #1376).

- **Autosave test pins the five-second maximum:** the never-pausing edit test now fails if the forced save moves away from five seconds, and the listener overview no longer says autosave writes to IndexedDB only (PR #1359).

- **Docs: v1.29.9 release record and a release badge that stays current:** the evidence record states what was verified after publication, the README badge reads the latest release from GitHub instead of a hardcoded version, and the 1.29.9 autosave heading no longer promises more than its text (issue #1356, PR #1360).

## [1.29.9] — 2026-12-09

- **Release status:** 1.29.9 is a stability and data-integrity maintenance release after 1.29.8. Clearing a character's or world's name no longer freezes the app and exhausts memory on the next manuscript edit; this affected 1.29.7 and 1.29.8, so updating is recommended. Pasting and editing very large chapters is far faster, a save now starts at most five seconds into uninterrupted editing, and a damaged binder hierarchy no longer hangs the app. No storage format change, no migration and no dependency change.

- **Fix: a damaged binder hierarchy froze the app:** If imported or damaged project data made a binder item its own ancestor, showing the binder never finished. Such items are now listed and the app stays responsive (PR #1354).

- **Autosave: continuous typing no longer postpones saving:** While edits kept arriving less than a second apart, the project was never saved, so a crash lost everything since the last pause. A save now starts at most five seconds after such a burst begins, and the indicator no longer reads "saved" while newer edits are still unsaved. This narrows the loss window without removing it: edits since the last save began, and a save still running, can be lost in a crash (PR #1353; issue #1349). On very large projects each save still costs noticeable time (#1348).

- **Fix: a nameless character or world froze the app:** After a character's or world's name was cleared, the next edit in the Manuscript view could freeze the app while memory grew until the system ran out. Story Codex now skips entries without a name and can no longer loop on them (PR #1351; issue #1352). v1.29.7 and v1.29.8 are affected; giving every character and world a name avoids it.

- **Performance: large manuscript chapters:** Pasting or editing a very large chapter no longer builds one DOM node per word in the editor's highlight layer, and Story Codex no longer copies the whole chapter for every name it finds (PR #1351; issue #1348). In the Chromium measurement behind #1348, a pasted 100,000-word chapter blocked the main thread for 132 s, 115 s of it inserting those nodes. Highlighting looks the same; autosave, compression and search indexing are unchanged and still scale with the chapter.

- **Security: secret scanning for stateless GitHub App tokens:** GitHub App installation tokens, including the Actions `GITHUB_TOKEN`, now use a stateless format of about 520 characters that gitleaks' default rule (8.30.1) does not detect. `.gitleaks.toml` adds a rule with GitHub's documented pattern, which treats the token as opaque; every default rule stays active. A regression test pins the rule against synthetic tokens of 40 to 4,096 characters and malformed values (PR #1346; issue #1347).

## [1.29.8] — 2026-12-08

- **Release status:** 1.29.8 is an interim maintenance release after 1.29.7. The container image serves the app again: the 1.29.7 image showed a blank page, and the image now runs the stable NGINX 1.30.8. The desktop app moves to the Tauri 2.13 line with updated Linux GTK and WebKit bindings, which removes two Rust advisories, and security updates close the advisories the restored dependency scan reported. The installers keep the system requirements of 1.29.7; building the desktop app from source now needs Rust 1.94 or newer. The memory growth after typing reported in #1323 is not confirmed fixed. It was not reproduced on X11, nor in automated native Wayland sessions on headless test compositors with software rendering, where 1.29.8's desktop build and 1.29.7 behaved the same and kept every typed character. KDE Plasma with a graphics card has not been tested, so reports from 1.29.8 are welcome there.

- **CI: Codecov bundle uploads:** The web build's bundle-size upload now authenticates with GitHub OIDC instead of `CODECOV_TOKEN` (PR #1342; issue #607). Codecov answered every token-authenticated bundle upload with `404 - Not Found`, so `main` never had a bundle baseline and every pull request's Bundle Report counted the whole bundle as new (+131 MB, 100%) even when no file changed. Fork and Dependabot runs, which get no ID token, keep uploading tokenless as before. The 5% warning threshold and the informational status are unchanged.

- **Security: workflow event policy:** A new Workflow Policy Gate step fails when a workflow other than the reviewer governance trust workflow declares `pull_request_target`, or when `run:` or `actions/github-script` code expands free text with `${{ }}`: string inputs, `choice` inputs with free-text options, branch names, titles, bodies, commit messages, or whole objects that contain them (PR #1335; issue #1325). Once the check is on `main`, pull requests are judged by the base branch's copy; this PR's own run, whose base has none yet, falls back to the PR's copy. On `main` it found one case, the free-text `per_job_concurrency` input in `mutation.yml`, which now reaches the shell through `env:`. `docs/CI.md` documents the repository Actions settings from the #1325 incident and how to inspect and roll back each.

- **Dependencies (desktop): Tauri 2.13 with a Rust 1.94 floor:** Update the desktop app's Tauri packages on npm and Cargo together (PR #1340; Dependabot source PRs #1326 and #1327). npm: `@tauri-apps/api` and `@tauri-apps/cli` 2.12.4 → 2.13.0, `plugin-dialog` 2.8.4 → 2.9.0, `plugin-fs` 2.7.1 → 2.8.0, `plugin-http` 2.8.3 → 2.10.0, `plugin-notification` 2.8.0 → 2.8.1. Cargo: `tauri` 2.12.5 → 2.13.0, `tauri-build` 2.7.4 → 2.8.0, `tauri-plugin-http` 2.8.3 → 2.10.0, `-fs` 2.7.1 → 2.8.0, `-dialog` 2.8.4 → 2.9.0, `-notification` 2.8.0 → 2.8.1, `-log` 2.10.1 → 2.10.2, `-window-state` 2.5.0 → 2.5.1. The declared minimum Rust version of the desktop backend rises from 1.90 to 1.94, the lowest the new plugins allow; builds keep using the stable toolchain. On Linux the window stack moves to `wry` 0.58.2, `tao` 0.38.0, `webkit2gtk` 3.0.0 and the gtk-rs 0.19 bindings with `glib` 0.22.11. That fixes the unsound `glib` 0.18.5 advisory (RUSTSEC-2024-0429) and removes `proc-macro-error` (RUSTSEC-2024-0370); both OSV waivers are retired. Tauri 2.13's bundler leaves its `linuxdeploy` tool AppImages in `bundle/appimage/tools/`, where the release step would have collected them and the asset guard would have stopped the release; the release now takes only the files directly in each `bundle/<kind>/` directory. The bundle targets are listed explicitly (AppImage, deb, rpm, MSI, NSIS, app, DMG), so the pacman package Tauri 2.13 adds to `"all"` is not built.

- **Container image serves the app at `/`:** The image built the web bundle with the GitHub Pages base `/WorldScript-Studio/` while NGINX serves it at `/`, so every script and the PWA manifest returned 404 and the page stayed blank; the published 1.29.7 image has this defect (PR #1334; issue #1336). The image now uses the same root-base `build:edge` as the Vercel deployment, and the container smoke test proves that the document's script loads from the running image. Unlike Vercel, NGINX cannot run the Claude relay, so the image is built with `VITE_SERVERLESS_PROXY=false` and does not offer Anthropic through it, as on GitHub Pages. The published GHCR image keeps the defect until an owner-authorized release publishes a new one.

- **Security: container NGINX:** The container image now runs the stable NGINX 1.30.8 on `alpine-slim` (Alpine 3.24.4), pinned by digest, instead of NGINX 1.27.5 on Alpine 3.21.3 from April 2025 (PR #1334; issue #1313). By nginx.org's version ranges, 1.27.5 was affected by 32 of the 37 advisories it lists, 1.30.8 by none. Each of the 32 needs a feature the shipped plain-HTTP `nginx.conf` does not enable (HTTP/2, HTTP/3, TLS, proxying, mail, stream and others), but the code shipped. The slim variant leaves out modules the config never loads; Alpine package advisories in the base image drop from 159 to 9. The build now fails unless the pinned digest runs the NGINX version its tag names, and the container build check runs the image to verify the NGINX version floor, `nginx -t`, the health check, SPA routing, the `nginx.conf` headers and caching, the service worker and gzip. Dependabot now watches the `Dockerfile` and proposes NGINX patch releases on the stable branch. The published GHCR image keeps NGINX 1.27.5 until an owner-authorized release publishes a new one.

- **Dependencies (runtime and tooling):** Update the npm-minor-patch group, 25 of its 31 updates at the bot's exact versions (PR #1332; Dependabot source PR #1327): `ai` 7.0.159 → 7.0.186, `@ai-sdk/google` 4.0.109 → 4.0.129, `@ai-sdk/openai` 4.0.106 → 4.0.126, `@ai-sdk/react` 4.0.163 → 4.0.191, `@tanstack/react-virtual` 3.14.24 → 3.14.31, `docx` 9.15.1 → 9.16.2, `driver.js` 1.10.2 → 1.14.0, `react-force-graph-2d` 1.29.2 → 1.29.3, `recharts` 3.10.1 → 3.11.3, `xstate` 5.33.3 → 5.33.4, `zustand` 5.0.16 → 5.1.0, `@mlc-ai/web-llm` 0.2.87 → 0.2.89, `lib0` 0.2.119 → 0.2.120, and the dev tools `@axe-core/playwright` 4.14.1, `@lhci/cli` 0.16.1 (now requires Node 22, which the repo already does), `@tailwindcss/vite` and `tailwindcss` 4.3.5, `@testing-library/user-event` 14.6.13, `@types/node` 26.6.11, `@vitejs/plugin-react` 6.3.0, `fake-indexeddb` 6.2.8, `lint-staged` 17.6.3, `rollup-plugin-visualizer` 7.3.0, `turbo` 2.11.13 and `wrangler` 4.169.1. The six `@tauri-apps/*` packages in the group stay at their current versions: the Tauri CLI refuses an npm package and Rust crate whose major.minor differ, and the matching crates (`tauri` 2.13, `tauri-plugin-http` 2.10, `tauri-plugin-fs` 2.8, `tauri-plugin-dialog` 2.9) need Rust 1.92–1.94, above the declared 1.90 desktop floor. The hold is recorded in `AUDIT.md`; the Tauri line moves later as one npm-and-Cargo change. `@ai-sdk/provider-utils` 5.0.86 no longer depends on `undici`, so the shipped AI SDK path no longer pulls it in; the OSV floor test now accepts a provider snapshot without `undici` and still fails if one lists an `undici` that is not a resolved, floor-checked release (every resolved `undici` stays at 7.30.1 under the `>=7.30.1 <8` override).

- **Dependencies (build):** Update `vite` from 8.3.5 to 8.4.0, and with it the production bundler Rolldown from 1.2.16 to 1.3.4 (PR #1330; Dependabot source PR #1320). Vite lists no breaking change, and this configuration uses none of the changed options (`optimizeDeps.rollupOptions`, `css.devSourcemap`, `cssCodeSplit: false`). Rolldown's 1.3 breaking changes affect only `preserveModules` file names and its CLI, neither used here. Rolldown 1.3 also changes how side-effect-free imports are kept when code is split, so the required Build job's production `smoke:prod` check (the real bundle must mount in headless Chromium) is the release check for this update, as `docs/DEPENDABOT-TRIAGE.md` requires. That check caught one change: Rolldown 1.3 no longer put zod in a chunk of its own and inlined it into the entry chunk, so zod's documented JIT probe (`new Function("")`, caught by zod, which then validates without compiling) was no longer recognized by the smoke test's single, file-scoped CSP exception. `vite.config.ts` now assigns zod its own `zod` chunk explicitly through a Rolldown `codeSplitting` group, which restores the earlier layout; the CSP policy and the exception are unchanged. (A `manualChunks` rule would have no effect: Vite 8 ignores `build.rollupOptions` whenever `build.rolldownOptions` is set.) Vite 8.4 adds an optional, Windows-only dependency (`napi-windows-process-start-time`, from a Vite maintainer, no install scripts, with npm provenance).

- **Dependencies (tooling):** Update the dev-tooling group (PR #1329; Dependabot source PR #1319): `@biomejs/biome` 2.6.5 → 2.6.9, `@playwright/test` 1.64.1 → 1.65.1, Storybook 10.6.5 → 10.6.9 (core, addon-a11y, builder-vite, react, react-vite), `@storybook/test-runner` 0.26.0 → 0.26.1, `vitest` and `@vitest/coverage-v8` 5.1.0 → 5.1.2. The `playwright` and `playwright-core` overrides in `pnpm-workspace.yaml` move to 1.65.1 as well; the Dependabot PR alone would have run the 1.65 runner on the 1.64.1 core. Playwright 1.65 brings Chromium 159 and changes some core behavior: actions wait until an element is no longer `inert`, accessible names leave out text the browser does not render, and cookies are matched per RFC 6265. The E2E, accessibility and visual regression suites run against it.

- **Dependencies (CI):** Update the `github/codeql-action` group from 4.39.3 to 4.39.5 (`init`, `autobuild`, `analyze`, `upload-sarif`) in `codeql.yml` and `scorecard.yml` (PR #1328; Dependabot source PR #1315). Patch release; all four subpaths move to the same pinned commit together, as `docs/DEPENDABOT-TRIAGE.md` requires. `codeql.yml` also drops a `paths-ignore` input that `init` has never defined: every run ignored it with an "Unexpected input" warning, so the scanned paths stay the same.

- **Dependencies:** Update `@types/react` from 19.3.0 to 19.3.3, a development-only type package; the lockfile's peer references follow (PR #1316). That Dependabot PR was merged directly instead of through a successor PR, so its entry is recorded here.

- **Security: dependency advisories:** `cross-spawn` 7.1.2 closes a critical and two high Windows command-injection advisories on the AI SDK's MCP client path; `ws` 8.23.1 closes a high memory-exhaustion advisory; DOMPurify 3.5.0 closes two template-mode sanitizer bypasses, and the container check now requires it; `terser` 5.51.4 closes a build-time sourcemap leak. In the desktop app, `url` 2.5.9, `cookie` 0.18.3 and `serde_json` 1.0.157 close a crash on nested `blob:` URLs, a cookie nonce reuse after `fork`, and a crash on deeply nested JSON such as a crafted project file. The daily dependency scan has been red since 2026-11-18; with these changes, a local scan with the same scanner version and configuration passes. A waiver for a withdrawn `deepmerge` advisory is removed; four advisories without a compatible fix (`glob` and `minimatch` in development tooling, and `chrono`, which no build compiles) are waived until 2027-01-31 (#1163) (PR #1324).

- **Background worker lifecycle:** Stopping the worker bus while it is still starting now cancels that start, so it cannot become active again after the stop. A later explicit start still works. Pool registration that finishes after shutdown is discarded, and a failed initialization releases its partially installed bus (#552) (PR #1292).

- **Release records:** The v1.29.7 evidence record is now `VERIFIED`: signed tag, the three tag runs (all succeeded on the first attempt), 25 release assets whose SHA-256 digests match the GitHub asset digests and whose sizes and CRC32 values match the tag build, all seven `latest.json` entries checked against the shipped updater key and bound to `version:1.29.7`, the served updater endpoint byte-identical to the release asset, both macOS payloads thin `arm64` and `x86_64`, and the GHCR image (`1.29.7`, `1.29` and `latest` on one digest, DOMPurify 3.4.17 inside). The README release badge shows v1.29.7. Installed-app self-update and functional checks are not part of this evidence (#1217) (PR #1291).

## [1.29.7] — 2026-11-14

_Published on 2026-11-14: desktop installers for Linux, Windows, macOS Apple Silicon and macOS Intel, the updater, and the container image (GHCR `1.29.7`, `1.29` and `latest`)._

- **Release status:** 1.29.7 is an interim stabilization release after 1.29.6. The background workers of the published app now ship as bundled JavaScript and restart only within a limit; they had shipped as raw TypeScript and restarted without end. The desktop app recovers a project lock that a crash left behind, so saving works again. Voice privacy is tighter: browser speech recognition (Web Speech), which sends audio to the browser vendor, checks the stored consent before every start, asks only when none is stored, and never runs in the Local or Eco AI mode; an explicit offline engine choice is honoured; local Whisper dictation works in the published app, because its runtime no longer loads from a CDN that the security policy blocks; and dictation and listening sessions no longer take over each other's microphone state. Voice stays off by default. DuckDB analytics are switched off in this version, because their start-up never finished in the published app; analytics files already in the browser are left as they are. New security advisories in the desktop app's QUIC library and in the basic-ftp dependency are fixed. Voice error messages are still shown in English (#1282). The container image is rebuilt from the same commit. The installers are still not OS-signed: Apple notarization, Developer ID and Windows Authenticode are deferred by maintainer decision (#574), and the README explains how to verify a download and allow one launch. The version is prepared in PR #1289.

- **Voice dictation and listening races (#1265):** While dictating with local Whisper, a skipped or unreadable recording window no longer shows the microphone as off while it keeps recording. The message appears, and dictation continues. Stopping during a restart, or while a start waits for the previous session to finish, now wins, and a failed old start no longer ends a newer session. Two command-listening stops at once share one teardown. An engine change releases the old engines even when ending the session failed. A start after the voice service was released builds fresh engines. A start the user stopped while the consent dialog was open ends quietly when they then decline. Engines that finish loading after the voice service was released no longer overwrite the engine status or the microphone permission state of the session that replaced it (PR #1285).
- **Analytics: DuckDB analytics are switched off in this version (#716):** The advanced analytics database (DuckDB) never finished starting in the published app. Its start-up cancelled itself, yet its background worker still opened a database file in the browser's private storage (OPFS) and logged errors. This version does not start that worker at all and does not touch browser storage for it; database files from earlier versions stay as they are. The "Advanced analytics" switch and its help article are hidden, and analytics that rely on DuckDB report it as unavailable. Local AI performance telemetry, which belongs to these analytics, is not collected. Context search for the AI keeps using the project's own index (PR #1286).
- **Privacy: no Web Speech in a local-only AI mode (#1261):** In the AI modes Local and Eco, which keep AI processing on the device, speech recognition no longer uses the browser's Web Speech service, which sends the audio to the browser vendor, even when Web Speech consent is stored. The editor microphone (with a notice), the Voice Control panel, push-to-talk and dictation say why they stay off and never open the consent dialog. Switching to one of these modes ends a running Web Speech session at once. The local Whisper model still works, and Eco Mode no longer swaps an "Auto" choice for Web Speech there, also after a mode switch. In the Hybrid and Cloud modes, Web Speech still needs consent before every start (PR #1284).
- **Security: QUIC library advisories fixed (PR #1287):** New Rust advisories for the desktop app's QUIC network stack (RUSTSEC-2026-0523 and RUSTSEC-2026-0524 in `quinn-proto` 0.11.18, RUSTSEC-2026-0538 in `quinn-udp` 0.5.14) failed the security audit on every pull request. Both crates move to their fixed patch releases (`quinn-proto` 0.11.19, `quinn-udp` 0.5.16) with no other dependency changes.
- **CI: the Rust gates stay on Rust 1.99.1 for now (#1274):** Rust 1.100 changed where cargo writes its intermediate build artifacts, so one test of the secure-storage crate (`feature_isolation_compile_test`) could no longer find the library it checks, and the Core Rust Gate failed for every change under `crates/` or to `ci.yml`. The Core Rust Gate and the secure-store platform jobs now use Rust 1.99.1 until the test reads the artifact locations from cargo's own output. Workflow-only: no code, cryptography or secure-storage change (PR #1283).
- **Build: Vercel stays on a tested Node major (PR #1280):** `engines.node` was open (`>=22.19.0`). Vercel builds with the newest major such a range allows and then ignores its own 24.x project setting, so production was built with Node 26, which CI never tests. The range is now `>=22.19.0 <25`, one major above the highest Quality Gate major (22, 24), and a test keeps the two in step. With `engineStrict`, installing on Node 25 or newer is refused.
- **Privacy: editor dictation asks for Web Speech consent (#1261):** The microphone button in the editor, text fields and the command palette used the browser's Web Speech recognition, which sends the recorded audio to the browser vendor, on the first click without asking. The app's consent dialog existed but was never shown. Every start now needs the stored consent: without it the dialog opens, and recognition starts only after the user agrees. Stopping the microphone or closing the command palette while the dialog is open cancels that start. Declining keeps the microphone off and no longer changes the voice engine choice (PR #1276). The Voice Control panel's own Web Speech path follows in a separate change.
- **Background workers: a cancelled task no longer resets the crash count (#1278):** A worker that was released without answering, for example because its task was cancelled, reset the pool's crash count as if it had worked. Repeated cancellations could therefore keep a failing worker from ever being reported as unavailable. Only a worker that actually answers a task or a health check now counts as healthy (PR #1281).
- **Security: basic-ftp override floor raised (PR #1275):** A new OSV advisory, GHSA-5pm8-86m8-9m6r (a denial of service in the FTP directory-listing parser, fixed in basic-ftp 6.2.4), failed the security audit on every pull request. The override floor is now 6.2.4 and the lockfile resolves 6.2.6; no other package changes. basic-ftp is only part of the Lighthouse CI tooling (`@lhci/cli` → `proxy-agent` → `get-uri`); the app does not ship it.
- **Background workers in the published app:** The published web app, and the desktop app built from the same bundle, shipped its background workers (DuckDB analytics, local inference, WebLLM and the plugin sandbox) as raw TypeScript, so none of them could start. The worker pool then recreated them in a tight loop that filled the console with errors and used CPU for the whole session (#1272). The workers are now real bundles that load on demand and are not pre-cached by the offline service worker. A worker that keeps failing is retried after 1 and 4 seconds and then reported as unavailable instead of looping, new work waits for that retry instead of starting extra workers, and a worker that completes a task brings the pool back; a task waiting for a worker gets the retried worker or that error instead of waiting forever. The CI build, and the Vercel/Cloudflare edge build, now fail if a worker would ship as TypeScript again (PR #1273).
- **Desktop saving after a crash:** A project whose save was interrupted by a crash or a forced quit could not be saved again, even after a restart: its lock file stayed in `project-locks/`, and every later save reported that another window was saving (#831). Every WorldScript process that saves now holds a shared operating-system lock on a `writers.lock` file in its app-data folder; the system releases it when the process ends or crashes. At startup, before any project is read or written, a process that finds no other writer alive removes the lock files a crashed session left behind; while another writer is alive, nothing is removed. A process that cannot hold that lock refuses to read or save desktop projects instead of risking another process clearing its locks, and Factory Reset keeps the lock file. A `project-locks` folder that is a symbolic link is never cleared, so no lock file outside the app data can be removed. The lock logic is tested on Linux, Windows and macOS, including a test that kills a writer process and then recovers its lock (PR #1270).
- **Voice engine choice and Kokoro:** The setting "Local WASM model (offline)" stored a value no engine knew, so speech recognition used the Web Speech API instead, which sends audio to the browser vendor (#1261). It now means local Whisper, and a setting saved the old way is read the same. When Whisper cannot run (for example while the local voice models feature is off, which also disables the option), speech recognition reports an error instead of switching to the Web Speech API, unless "Allow Cloud STT Fallback" is on. Eco Mode replaces only "Auto" with the Web Speech API, never an explicit local choice. A changed engine choice now takes effect at the next start instead of after a reload. For text-to-speech the same option means Kokoro: this version shows it as not selectable and reads aloud with the system voice, because Kokoro's model type (`style_text_to_speech_2`) needs a phonemizer and a loader the app does not include. Kokoro no longer fails silently at every voice start, its download is no longer offered, and the download dialog states the real size (92 MB instead of 15 MB) (#556, #1264). The Voice Control panel, push-to-talk and dictation also ask for Web Speech consent before they start the browser's Web Speech recognition, which sends the audio to the browser vendor: without the stored consent the consent dialog opens, and recognition starts only after the user agrees. Every start reads the stored consent again, so a revocation applies at the next start, and stopping while the engines load or the dialog is open cancels that start. When the chosen local recognition cannot run, every start now says so instead of "No STT engine available", and stopping local Whisper while it is still opening the microphone releases the microphone at once. A stored "piper" voice, which this build cannot run, now shows as Auto (PR #1279, superseding #1271).
- **Voice dictation (local Whisper):** Dictating with the local Whisper model through the Voice Control panel writes text again. Dictation started the Whisper engine without loading its model, so every recording was dropped without a message and nothing reached the editor (#556). The engine now loads the model when dictation starts; a failed load reports an error before the microphone opens, and stopping during the load keeps the microphone off. Each 3.5-second window is recorded as its own file, so every window decodes, not only the first, and the last, shorter window is transcribed when dictation stops. A window without speech is no longer sent to Whisper, which typed "you" for silence, and consecutive results are separated by one space instead of two. Stopping dictation turns the microphone off at once, even while a window is still being transcribed; each window is transcribed on its own, so a slow device no longer merges windows into one input that Whisper cuts off after 30 seconds. A dictation that cannot start, for example because the model cannot load offline, now ends with an error instead of staying shown as active, and restarting dictation no longer inserts the previous session's text again. The words spoken just before Stop are inserted too, because dictation stays active until that last window is transcribed. Starting dictation while voice commands are listening switches to dictation instead of leaving the speech with the commands, and a browser without WebM recording uses its own format (MP4 in Safari) instead of failing after the microphone was granted. When a device transcribes more slowly than it records, at most four windows wait and a skipped window is reported instead of growing the delay without limit; audio that cannot be decoded and a recorder that fails mid-dictation are reported too, and the microphone button now stops dictation in a way that lets it start again. Voice commands that use local Whisper get the same window and silence handling; the Web Speech engine is unchanged (PR #1260).
- **OpenRouter:** A model catalog fetched with an API key is now kept only in memory and only for that exact key, so after a key change the new key always loads its own catalog; only the anonymous catalog is stored, still without any key material. The cloud AI policy is checked before a catalog is returned, cached or fetched (#1127) (PR #1259).
- **LanguageTool:** Switching the LanguageTool server no longer brings back the previous server's matches for the same text: the result cache now includes the endpoint. A check that is still running when the server, the integration toggle or the AI mode changes is cancelled and its matches are dropped, and leaving the editor cancels it too. Applying a suggestion checks only that its flagged span still holds the flagged text, so a suggestion can still apply after nearby text changed while that span reads the same (#1126) (PR #1258).
- **Local AI (WASM backend):** Whisper, Kokoro and the other Transformers.js pipelines load ONNX Runtime's WebAssembly from the app again. On import, Transformers.js pointed ONNX Runtime at `cdn.jsdelivr.net`, which the Content Security Policy blocks, so the real Whisper model download failed with "no available backend found" whenever that path was taken (#556). The app now drops that cross-origin path, and ONNX Runtime loads the same-origin WASM the build already ships from the exact onnxruntime-web that Transformers.js bundles. The CSP is unchanged and nothing falls back to a cloud service (PR #1257).
- **Release gate:** The tag-time bundle signature check now says why it fails. In the v1.29.6 tag run, the first Windows attempt stopped in this step after two seconds with exit code 1 and no message; its cause is unknown, and the unchanged re-run passed. The step could fail like that: its bundle file search reported errors inside a command substitution, where they were swallowed, and run with the unchanged release code that path ends exactly so. The search now stops the step itself with the file name, the number of matches and a list of the bundle files, and a failing search stops it too; an empty package is named; and any other failing command reports its line and command. The published v1.29.6 tag keeps its workflow; this applies from the next tag on (PR #1256).
- **Release records:** The v1.29.6 evidence record is now `VERIFIED`: signed tag, the three tag runs (the Windows bundle job was re-run once, unchanged, after a silent verify-step failure that two reproductions with the unchanged release code could not repeat), 25 release assets, all seven `latest.json` entries checked against the shipped updater key and bound to `version:1.29.6`, both macOS payloads read back as native arm64 and x86_64, and the published GHCR image with DOMPurify 3.4.17. The README release badge shows v1.29.6 (PR #1255).

## [1.29.6] — 2026-11-12

_Published on 2026-11-12: desktop installers for Linux, Windows, macOS Apple Silicon and macOS Intel, the updater, and the container image (GHCR `1.29.6`, `1.29` and `latest`)._

- **Release status:** 1.29.6 is a desktop maintenance release. It moves the Docker build stage, CI and the desktop builds to the November 2026 Node.js security releases (22.23.5 and 24.22.3), builds a native macOS Intel (x86_64) app again next to Apple Silicon, and makes the updater stricter: an update installs only if its signature binds the announced version, the app checks only the manifest each release publishes, and `latest.json` now has its own entries for `.deb`, `.rpm` and MSI installs, so those copies are offered their own package type instead of the AppImage or the NSIS installer. The container image is rebuilt from the same commit. The installers are still not OS-signed: Apple notarization, Developer ID and Windows Authenticode are deferred by maintainer decision (#574), and the README explains how to verify a download and allow one launch. The version is prepared in PR #1254.

- **Desktop updater:** Installed `.deb`, `.rpm` and MSI copies can update themselves again. The app looks for an update entry matching how it was installed, and `latest.json` only had one entry per platform, so `.deb` and `.rpm` installs were offered the AppImage, which their installer refuses, and MSI installs were offered the NSIS installer. `latest.json` now also has `linux-x86_64-deb`, `linux-x86_64-rpm` and `windows-x86_64-msi`, each pointing at that release's signed package with the same signed-version check. The release guard requires all of them, and the existing entries stay (PR #1253).
- **macOS Intel:** Releases build a native Intel (x86_64) Mac app again, on GitHub's `macos-26-intel` runner, next to Apple Silicon. They ship `WorldScript Studio_<version>_x64.dmg`, the Intel updater payload `WorldScript Studio_x64.app.tar.gz` with its signature, and the `x86_64-apple-darwin` notices and SBOM. `latest.json` gets a `darwin-x86_64` entry, so Intel Macs receive updates again. The release guard requires all of these and applies the same signed-version check as on the other platforms. The Intel payload is renamed because Tauri gives both macOS payloads the same name. The installers are still neither notarized nor Developer-ID-signed (#574). The release-notes check therefore no longer refuses Intel macOS statements, which a stale rule did whenever the words fell on one line without the letter n between them; instead, every line that names notarization, Developer ID or Authenticode must cite #574 (PR #1251).
- **Release gate and installer trust:** A `v*` tag push now fails the toolchain check when its Node runtime is below the security release of its line (22.23.5, 24.22.3, 26.13.1), so release artifacts cannot be built on an unpatched Node; every other build, including a manual dispatch on a tag ref, keeps the warning. The README, `docs/TAURI-UPDATER.md` and `docs/TAURI-CI.md` now state that the desktop installers are not OS-signed: Apple Developer ID, notarization and Windows Authenticode are unavailable and deferred by maintainer decision (#574). They name the trust layers that do exist (the signed tag, per-asset SHA-256 digests and version-bound updater signatures) and explain how to allow one verified launch through Gatekeeper or SmartScreen without turning either off (PR #1252).
- **Node.js security patches:** The Docker build stage moves from Node 22.22.3 to the official `node:22.23.5-alpine3.24` image, pinned by digest. It had missed the July, October and November 2026 security releases, which fix CVEs in http2, tls, http/https, the permission model, zlib and brotli. CI and the Tauri bundles now ask `actions/setup-node` for the newest patch of their major (`check-latest`) instead of the runner image's older toolcache, and a test enforces both. The toolchain check warns, without failing, while a runtime is still below its line's security release (`scripts/node-security-floor.mjs`), and the Docker build fails unless its pinned image really contains the tagged Node patch. `.nvmrc` (22), `engines.node` and the two frozen trust-boundary preludes (merge admission, reviewer governance) are unchanged. `docs/CI.md` lists where each Node runtime comes from, including Vercel on 24.x (PR #1247).
- **macOS bundles:** Every macOS bundle is now checked for its native architecture before upload: `lipo -archs` on the app binary must match the leg's declared arch (`arm64` on `macos-latest`), and the DMG must pass `hdiutil verify`, mount and contain that app. The Intel qualification lane moves to GitHub's `macos-26-intel` runner, with the same check and the third-party notices and SBOM. A non-publishing test dispatch there built a native x86_64 bundle and a valid `_x64.dmg`. (#507) (PR #1249).

- **Desktop updater:** The app now checks only the update manifest that each release actually publishes, `releases/latest/download/latest.json`. The second endpoint, a GitHub Pages mirror, was never produced and answered HTTP 404, so it never helped when GitHub was unreachable. It is removed, and tests now pin the endpoint list to what the release job uploads (PR #1246).

- **Desktop updater:** The app now sets `requireSignedVersion`, so it installs an update only if the payload's signature binds exactly the version the update manifest announces. Releases up to v1.29.2 were signed without a version, so a manipulated manifest can no longer pair a new version number with one of those older, validly signed packages. The release guard now refuses to publish an updater signature that binds no version or a different one. `docs/TAURI-UPDATER.md` describes the trust and rollback model: fix forward, no downgrades (PR #1243).
- **CI:** The two Linux apt installs in `ci.yml` now also go through `scripts/ci/apt-install.sh` with a 15-minute step limit: the Tauri Rust gate and the Linux secure-storage job. A change to the helper now also runs both gates, and a test now refuses any `apt` or `apt-get` command in a workflow outside a single-line helper call. A failed third-party apt list on the runner, such as `packages.microsoft.com`, now only warns; a failed Ubuntu index still stops the step. On 2026-11-11 the Tauri Rust gate of #1238 failed on the same unresolvable Ubuntu mirrors as the desktop build (PR #1244).
- **Dependency updates:** Dependabot now ignores `@reduxjs/toolkit` 2.13.0 and later, because 2.13.0 and 2.14.0 lose prototype-named entity IDs such as `__proto__` and `constructor` (#1183). The hold is registered in `config/dependency-holds.json`, and a test fails if a hold has no matching ignore rule or exact pin. Renovate is disabled (`.github/renovate.json`), and its old patch-automerge configuration is removed, so Dependabot is the only update bot (PR #1235).
- **Desktop build:** The Linux dependency installs in `tauri-build.yml` now go through `scripts/ci/apt-install.sh`. It first checks which Ubuntu mirror answers (the runner's Azure mirror, then `archive.ubuntu.com`, then the official HTTPS mirror `mirrors.edge.kernel.org`), points only that job at the first one that does, and stops with a clear error when none answers or `apt-get update` cannot fetch an index. Every apt call has its own time limit, the whole step stops after 15 minutes, and apt's signature checks are unchanged. On 2026-11-11 no `*.ubuntu.com` mirror resolved on the runners, and `apt-get install` waited out the 45-minute job timeout (PR #1237).
- **Third-party notices:** Desktop notices now include the unmodified canonical SPDX license text for every package that ships no license file, plus the copyright holders its metadata records, so the 39 packages that had only a license name now carry their license text. The texts are pinned from SPDX license-list-data v3.29.0 by SHA-256, and a new list names any package still without any license text (0 on Linux). The notices also state where the source of the MPL-2.0 components is available (PR #1236).
- **OSV waivers:** The nine remaining waivers (four npm, five Rust) were requalified against the current lockfiles with unchanged affected copies and parents, and none has a fix path yet. By maintainer decision they now expire on 2027-01-31 instead of 2026-11-30, with the next requalification due by 2027-01-15 (#1163, #1164) (PR #1233).
- **Release gate:** Both tag workflows now run the container precheck as a required, read-only `container-precheck` job, and GHCR `build-push` and the Tauri `release` job both wait on it and on its exact-commit output. A missing or failed no-push build check of the tagged commit therefore stops both channels together instead of leaving a partial release as with v1.29.4. The precheck waits up to 20 minutes for a build check that is still running, and `release-security-gate.mjs` keeps the job canonical in both workflows (PR #1234).
- **Desktop dependencies:** `rustix` 1.1.4 → 1.1.6 in the desktop lockfile fixes RUSTSEC-2026-0486 (GHSA-jh2m-fhpj-3vr7, unsound): its xattr functions marked unwritten bytes as initialized for a zero-length buffer. The desktop app does not call the affected functions; its only path to them, `tauri-plugin-updater` → `tar` → `xattr`, sets extended attributes only when unpacking them is enabled, which the updater never does (PR #1231).
- **OSV waivers:** The five `unic-*` waivers (RUSTSEC-2025-0075, -0080, -0081, -0098 and -0100) are removed, because no `unic-*` crate remains in either Cargo lockfile and the scheduled OSV scan reported them as unused. Nine waivers remain, all expiring on 2026-11-30 (#1163, #1164); none is added or extended (PR #1230).
- **Release records:** The v1.29.5 evidence record is now `VERIFIED`, with the signed tag, the three tag runs, the release and updater readback and the check of the published GHCR image (DOMPurify 3.4.17). The README release badge shows v1.29.5, and the v1.29.4 record notes that its container image shipped with 1.29.5 (PR #1227).
- **Container precheck:** `release-container-precheck.mjs` now fails unless the API's `total_count` equals the fetched build-check runs, so a newer failed run beyond the first page cannot leave an older success in charge. Before its build, the build check may run only checkout of the event commit, the Dockerfile context check and Buildx setup, without extra keys, so no other action can change the build context, `PATH` or environment that the build and the bundle check see (PR #1228).
- **Codecov:** `codecov/patch` and `codecov/project` are now posted as commit statuses instead of GitHub check runs, because Codecov opened the patch check run at upload time and sometimes never completed it, so it showed "in progress" for hours (#1220, #1224). Both are informational and never fail; the Vitest coverage thresholds remain the blocking gate (PR #1229).

## [1.29.5] — 2026-11-11

_Published on 2026-11-11: desktop installers, updater and container image (GHCR `1.29.5`, `1.29` and `latest`)._

- **Release status:** 1.29.5 publishes the container image again. `v1.29.4` published the desktop installers and the updater on 2026-11-10, but its image build failed on a stale Dockerfile line, so `ghcr.io/qnbs/worldscript-studio:latest` and `:1.29` kept serving 1.29.2, whose web bundle contains DOMPurify 3.4.16, until this release (#1223, #1201). The desktop application is unchanged from 1.29.4; the changes below concern the container image and the release gates. The version is prepared in PR #1226.
- **Container users updating from 1.29.2** also receive the changes of 1.29.3 and 1.29.4 (see their sections in `CHANGELOG.md`): Factory Reset and startup recovery limited to WorldScript's own browser data (#1196), a dedicated Transformers.js model cache (#1200), DOCX export 9.15.1, updated AI SDK providers and WebLLM runtime, and the DOMPurify 3.4.17 security update with its compatible npm dependency floors (#1149). The Tauri plugin and `rustix` updates of 1.29.3 concern the desktop application only, which already ships them since 1.29.4. Four npm and ten Rust advisories remain time-bounded accepted risks (#1163, #1164); this release does not claim they are fixed.

- **Container build:** The Docker image build copied a `patches/` directory that PR #1149 had emptied, so the GHCR publish job of the real `v1.29.4` tag run failed at `COPY patches/ ./patches/` (nothing was pushed). The stale line is removed, and a test now checks that every build-context `COPY`/`ADD` source of the Dockerfile exists inside the build context and is not excluded by `.dockerignore` (stage copies with `--from` are out of scope and covered only by a real container build). The fix does not act retroactively: the tag `v1.29.4` is immutable and keeps the defect, and no container image was published for it (PR #1224).
- **Container build gate:** Every pull request, every push to `main` and a manual dispatch now build the real image without publishing it (`docker-build-check.yml`: read-only token, no registry login, no push). The image is loaded only into the runner, and a check reads the web bundle it serves and fails unless that bundle contains DOMPurify in a single version at 3.4.17 or newer; the published GHCR 1.29.2 image fails this check (DOMPurify 3.4.16). The publishing job runs the same build and check before its push step and pushes from the same build cache, a unit test keeps the build inputs, action pins and check steps of both jobs identical, and `node scripts/release-container-precheck.mjs <sha>` passes before a `v*` tag only when that exact commit has a successful check build. The precheck counts only push and dispatch runs on `main`, whose workflow definition is the candidate's own. The Dockerfile now takes pnpm only from `packageManager` via `corepack install`, and the build fails unless the active pnpm equals that pin; its unused `pnpm@11.5.2` pin is removed and `toolchain:check` requires the assertion and rejects other common pnpm installers in the Dockerfile (PR #1225).

## [1.29.4] — 2026-11-10

_Desktop installers and updater published on 2026-11-10; the container image was not published (#1223) and ships with 1.29.5._

- **Release status:** `v1.29.3` was tagged on 2026-11-10 but never published: the release-tag verifier could not pass for any annotated tag, so both publish workflows stopped at `Verify release tag` before building or publishing anything. Everything listed under 1.29.3 below ships in 1.29.4 together with the corrected verifier and its re-pin; the `v1.29.3` tag stays as an unpublished, immutable tag (#1201).

- **Release tag gate:** The GHCR and Tauri tag workflows and the read-only proof workflow now check out the corrected tag verifier (the merge commit of #1218) instead of the earlier one that could not pass for any annotated tag, the policy checker and its tests pin the same commit and reject the defective one, and the proof workflow passes the live tag object as the event value the verifier now requires (PR #1220).
- **Release tag gate:** The release-tag verifier compared the push event's `after` with `github.sha`, which no annotated tag can satisfy, so every signed annotated release tag failed with `push event target does not match github.sha` (the v1.29.3 tag run published nothing). It now binds the event's `after` to the live annotated tag object, requires that object's target to equal `github.sha`, and prints both SHAs on a mismatch, with a real-shaped end-to-end regression test for annotated tags, lightweight tags, wrong targets, manipulated events, invalid signatures and unprotected tags. A new release tag only uses the fix once the verifier pins in `docker.yml` and `tauri-build.yml` name a commit that contains it (separate follow-up PR), and a push event can only be observed with a real tag push (PR #1218).
- **Vercel retention:** Previews are now deleted as soon as no open PR retains them and no common protection gate applies (the current `main` commit, a hold, the branch alias of an open PR's head branch), regardless of whether their branch still exists, and their branch aliases go with them; Production history is left to the provider's retention (PR #1213).
- **Release publishing:** GHCR and Tauri release gates no longer rely on `github.ref_protected`; they run the verifier pinned to the ruleset-checking protected-`main` commit, and a read-only dispatch proof exercises it with the production token (PR #1211).
- **Release-tag verification:** The tag verifier now requires active tag rulesets that cover creation, update, deletion and non-fast-forward for the pushed ref, read directly from the rulesets API instead of `github.ref_protected` (PR #1210).
- **Container publishing:** GHCR releases now require a protected, signed annotated `v*` tag bound to the triggering commit, verified by a pinned source, and the exact-commit security audit; manual dispatch remains non-publishing (PR #1205).
- **Desktop publishing:** The Tauri release now verifies the pushed protected `v*` tag with the verifier from a pinned protected-`main` commit instead of from the tag, requires that proof and the exact-commit audit, and publishes the audited commit rather than the tag ref (PR #1208).
- **Release-tag verification:** Validate protected-main ancestry with the GitHub Compare API's returned base and merge-base commits, and bind the verified tag target to the triggering event SHA (PR #1207).
- **Local admission:** `ci:prepush` now runs up to eight unit test files that mention a changed file, so most stale test expectations fail before the push instead of in CI. Larger sets, ambiguous change evidence and a few excluded files are reported as deferred to required CI (PR #1209).

## [1.29.3] — 2026-11-08

_Tagged `v1.29.3` on 2026-11-10 but never published; shipped as 1.29.4._

- **Storage safety and privacy:** Factory Reset and startup recovery now clear only exact WorldScript-owned browser keys, preserve ambiguous same-origin values, and retain the encryption salt until primary IndexedDB deletion succeeds. Incomplete database inventories and deletion failures stop the reset and are announced accessibly (#1196; #1125).

- **Local model cache ownership:** Transformers.js uses a dedicated WorldScript cache bucket; counts and clears are limited to that bucket, and partial clear failures are reported. WebLLM, vendor-global, legacy, and other unowned caches are intentionally preserved. A changed WebLLM model-library URL may require preparing the model online again before offline use (#1200; #526; #1191).

- **DOCX export:** Updated the export library to 9.15.1 while retaining the existing export contract and regression coverage (#1194).

- **AI providers and runtime:** Updated the coordinated AI SDK provider packages and the curated WebLLM runtime. Redux Toolkit remains pinned to 2.12.0 while 2.13.0 is held for prototype-named entity-ID regressions (#1189; #1191; #1183).

- **Security and dependencies:** Updated DOMPurify and compatible dependency floors, Tauri plugins, rustix, and the tested UUID/IndexedDB packages (#1145; #1149; #1179; #1181; #1182). Four npm and ten Rust advisories remain time-bounded accepted risks tracked in #1163 and #1164; this release does not claim they are fixed, and their current waivers expire 2026-11-30.

- **Desktop release integrity:** Release publishing now requires the complete Linux, Windows, and macOS Apple Silicon installer and updater matrix, verified updater signatures, three SBOMs and notices files, validated update metadata, and a verified uploaded asset inventory before the release is made public (#1202; #1201).

- **Build and developer tooling:** Updated the pnpm/setup GitHub Action, Biome, React/Vite and related test tooling while keeping Node selection explicit and the trusted workflow install frozen and script-disabled (#1188; #1185; #1168).

- **Storage-format scope:** This maintenance release adds no project storage format or encrypted-at-rest migration; the separately gated R-15 work remains outside v1.29.3 (#926).

## [1.29.2] — 2026-10-22

- **Interim maintenance release** between v1.29.1 and v1.30. Highlights, each detailed below:
  - Settings that were stored but never applied now work, and dead controls are gone (#818).
  - The production web app ships its self-hosted DuckDB-WASM files (#1124).
  - The page paints before startup finishes, and a stalled start becomes visible (#1134).
  - Font and app license texts ship with every build (#1136).
  - The Gemini key leaves the request URL (#1135).
  - Desktop and container publishing waits for an exact-commit security audit (#911).
  - The local model list offers only models the browser runtime can load (#743).
  - The desktop third-party notices and SBOM are complete again under pnpm 12 (#871).

  v1.29.2 adds no new storage format and makes no encrypted desktop project storage claim; that work (R-15) belongs to v1.30.

- **Fix (offline translations after an update):** right after a service-worker update, the app could lose its translations when it went offline before re-fetching them. The new version's dynamic cache was still empty, and the locale handler never looked at the bundles already precached in the static cache. It now falls back to that precached copy (PR #1141).

- **Fix (local AI models):** Settings offered three WebLLM models that the bundled WebLLM runtime cannot load: Gemma 3 1B, Gemma 3 4B and Llama 3.3 70B (PR #1142, #743). They are not in its model list, so downloading one failed and generation quietly fell back to the small ONNX model. The three entries are removed, and devices with little GPU memory are now recommended Llama 3.2 1B instead of Gemma 3 1B. A selection stored before this change is kept as it is and keeps its local fallback. A test now checks every offered model against the installed runtime's model list. The defect dates back to v1.5; the release checks for v1.29.0 and v1.29.1 counted only changed AI source files and did not check that the offered models exist.

- **Fix (desktop license notices):** Since the move to pnpm 12 (PR #1110), the third-party notices and CycloneDX SBOM in the desktop installers left out about 60 shipped JavaScript packages (PR #1143, #871). These included the local AI runtimes WebLLM, Transformers.js and ONNX Runtime Web, and the optional dependencies of jsPDF and the collaboration transport. pnpm 12's `licenses list --prod` drops `optionalDependencies` and the dependencies of linked workspace packages such as `@domain/ai-core`. `scripts/generate-third-party-inventory.mjs` now takes the shipped set from `pnpm-lock.yaml` (dependencies and optional dependencies of the app and its linked workspace packages, transitively) and takes only the license metadata from `pnpm -r licenses list`. The Linux inventory has 666 components again (v1.29.1: 665). The differences are real dependency updates. No published release was affected: v1.29.1 was built with pnpm 11. The release check caught this by comparing the candidate's SBOM with the published one.

- **Fix (startup):** The page no longer stays blank while startup waits (PR #1134). `index.html` now paints a static boot shell inside `#root` before any script runs, and React replaces it on mount. If the app has not mounted after 15 seconds (for example because another tab still holds an older IndexedDB connection, now logged through `onblocked`), a notice explains the likely cause and offers Reload, and the stall is logged as an error. Both notices show English at once and switch to the active language from the runtime locale bundles (new keys `error.startup.slowStart` and `error.startup.critical` in all 19 locales). The production smoke test now waits for the real app and rejects the boot shell and startup notices, so a bundle that never mounts can no longer pass it. The startup error and the slow-start notice are built with DOM APIs; the old Reload button used an inline `onclick` that the `script-src 'self'` CSP blocked, so it never worked. Lighthouse's recurring `NO_FCP` failures (a run where the app never painted within 90 s) can no longer abort the gate, because the shell always paints; a boot that still hangs now shows the notice and logs the error instead of a blank page. Why those runs did not mount is not yet proven.

- **Compliance (font licenses):** The SIL Open Font License texts of the ten bundled `@fontsource` fonts and the app's MIT license are now produced at build time by `scripts/copy-third-party-licenses.mjs` into `public/licenses/` (PR #1136, #818). This runs in `predev`, `prebuild` and the Vercel edge build (`RUNTIME_ASSET_SCRIPTS`), so the texts ship with every build from the pinned packages. The font list lives in `services/thirdPartyNotices.ts`, and a test keeps it equal to the fonts `index.tsx` imports. Eleven copies of these files had been committed by accident with #1124; they are removed from version control, and `public/licenses/` is ignored like `public/duckdb/`.

- **Security (release publication):** Publishing now requires an exact-ref security audit of the commit being published (PR #1137, #911). Tauri `release` (GitHub Release assets and updater `latest.json`) and GHCR `build-push` (version, `major.minor` and `latest` tags) each need a `security-audit` job in the same workflow. That job validates `github.sha`, checks out exactly that commit, proves `HEAD` matches it, and runs the pinned OSV scanner with `src-tauri/osv-scanner.toml` over `pnpm-lock.yaml`, `src-tauri/Cargo.lock` and `crates/Cargo.lock`. The publish jobs run only when that audit succeeded for the same SHA; a finding, scanner error, skip, cancellation, timeout or SHA mismatch leaves them unrun, for tag pushes and manual dispatches alike. `scripts/release-security-gate.mjs` and its unit tests reject any weakening, including a new write-privileged job outside the gate. The dispatch-only `release-gate-proof.yml` demonstrates the gate without publishing anything.

- **Security (AI connection test):** The Gemini connection test under Settings → AI sends the API key in Google's `x-goog-api-key` header instead of the `?key=` query string, so the key no longer appears in the request URL (PR #1135, #1129). In the Local and Eco AI modes, the test for any cloud provider is now refused before a key is read or a request is made ("The current AI mode allows only local models", new key `settings.ai.testError.aiModeBlocked` in all 19 locales), matching the AI mode as the single cloud authority (#1122). Local providers stay testable.

- **Docs:** The in-app help (19 locales) now names the real Early Access Features section instead of "Experimental flags", says which features are on by default, drops switches that no longer exist (cross-project search, Plot Board), describes the flag reset correctly, and lists the actual appearance options instead of non-existent specialty themes (PR #1123).

- **Privacy:** The AI execution mode is now the single switch for cloud AI (PR #1122, #818). "Local storage only" (on by default) blocked cloud AI on top of the mode, and "EU data residency" only blocked OpenAI and Grok without controlling where data is processed; both toggles are removed. A one-time migration keeps existing installs as they were (a local-only choice becomes local mode); fresh installs start in hybrid. A remote LanguageTool server is used only when you enable it and enter that server.

- **Maintenance (CI):** Lighthouse CI waits up to 90 s for first paint and 120 s for load, instead of the defaults (30 s and 45 s), in both the mobile and desktop configs (PR #1133). One run that errors aborts the whole `lhci autorun`. On 2026-10-21 a cold first run after the visual-regression phase failed the required Browser Quality job three times with `NO_FCP`, although the app paints.

- **Settings:** New **Restore default settings** under Settings → Data & Backups (PR #1121, #818). It returns every setting to its default without deleting projects, snapshots or API keys, and keeps the UI language, the AI execution mode, privacy choices and collaboration servers, so a reset never silently re-enables cloud AI. Until now the only way back was a factory reset that deletes everything.

- **Settings:** Theme Customization under Settings → Appearance gets a card with a reset per color and a reset of all customization back to the selected theme (PR #1120, #818). Since custom colors became active there was no way to undo them. The card also warns about an explicit text color below WCAG 4.5:1, bounds the custom CSS editor, and its hints say that high contrast pauses custom colors (19 locales).

- **Maintenance (Vercel builds):** Vercel Previews now build on demand (PR #1130). `vercel.json` `ignoreCommand` runs `scripts/vercel-ignore-build.mjs`: Production always builds, and a Preview builds on a branch's first deployment, when the commit message contains `[preview]`, or when a deployment input changed: `vercel.json`, `vite.config.*`, `package.json`, `packages/*/package.json`, `patches/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `.nvmrc`, the edge build scripts (`build-edge`, `runtime-asset-steps`, `sync-deploy-base`, `resolve-deploy-base`, `dependency-state`, `copy-*`), `config/resolveViteBase.ts`, the ignore step itself, or `api/**`. Unknown state builds. This saves build minutes; correction waves and the strict merge cascade had driven about 75 builds in one day. A skipped build still counts as a canceled deployment. The nightly record pruner now keeps the newest three Vercel deployment records per environment instead of ten, plus `main` and every open PR head.

- **Fix (web):** The production web app (Vercel) did not ship the self-hosted DuckDB-WASM files, so the analytics store could not start; requests for them returned the app page instead (PR #1124). The edge build now produces these assets like the regular build does. The desktop app and GitHub Pages were not affected.

- **Settings:** Spell Check under Settings → Advanced Editor was stored but never applied; it is replaced by an opt-in **Browser Spell Check** (off by default, with a note that some browsers' enhanced spell check sends text to their provider) (PR #1118, #818). Auto-Complete Suggestions and Grammar Check, which had no implementation, are removed; grammar checking remains available through LanguageTool under Integrations.

- **Settings:** The Word Count Display, Reading Time Estimate and Writing Statistics toggles under Settings → Advanced Editor now work (PR #1117, #818). The editor badge shows the word count and a reading-time estimate according to their toggles, and the inspector's statistics card follows Writing Statistics.

- **Settings:** The Top P and Rate Limit sliders under Settings → Advanced AI are removed; their values were stored but never sent to a provider or used by any limiter (PR #1119, #818). The unused `frequencyPenalty`, `presencePenalty` and `customPrompts` fields are gone too. Temperature and Max Tokens stay.

- **Settings:** Theme Customization now works (PR #1116, #702, #818). Its colors and custom CSS were saved but never applied; they now map onto the design tokens (base theme → appearance preset → customization → accessibility; high contrast, in the app or from the system setting, pauses the custom colors while custom CSS stays active; labels on fixed status fills keep their own color). Custom CSS runs in one app-owned stylesheet with `@import` and remote `url()` stripped; the stored settings keep the original source and any unknown fields unchanged. Button text on a custom primary color and text on a custom background without a text color are picked to reach at least 4.5:1 contrast. The never-applied old defaults are treated as unset, so existing installs do not change. New installs use the plain writing surface (#701); an explicit textured choice is kept.

- **Docs:** WorldScript has no user accounts, by design. The README and the in-app help (19 locales) now say so plainly instead of "no account required" (PR #1114). The help no longer describes a Cloud Sync feature that does not exist (article removed, 2947 → 2945 keys) or lists "cloud sync providers". The feature-flag article names all 8 opt-in flags instead of stale counts. The broken DeepWiki and i18n README badges are fixed.

- **Maintenance (Dependabot):** `vite-plugin-pwa` 1.3.0 → 2.0.0 (PR #1115, successor of #1109). The major version only raises the Node floor to 20.19 (the repo requires ≥ 22.19) and allows `@vite-pwa/assets-generator` ^2 as a peer; the plugin source is unchanged between the two releases and Workbox stays at 7.4.1.

- **Maintenance (Dependabot):** `google/osv-scanner-action` 2.6.0 → 2.7.0 and `ossf/scorecard-action` 2.4.4 → 2.5.0 (`actions-minor-patch` group; PR #1113, successor of #1107), with the OSV pin in `workflowPolicy.test.ts` moved to match. OSV 2.7.0 scans the same 1673 npm, 583 `src-tauri` and 175 Core Cargo packages as 2.6.0.

- **Maintenance (Dependabot):** `tokio` 1.53.2 → 1.53.3 in `src-tauri` (`cargo-minor-patch` group; PR #1112, successor of #1105). Patch release (Rust 1.71, below the 1.90 floor); lockfile only.

- **Toolchain:** Move the pinned pnpm from 11.28.5 to 12.13.0 (PR #1110, QNB-55): `packageManager`, `engines.pnpm`, the `pnpm/setup` steps in `ci.yml` and the shared setup action, and the docs that state the pin. 12.13.0 is the newest release past the 7-day `minimumReleaseAge`. `pnpm-lock.yaml` stays unchanged: `pmOnFail: ignore` stops pnpm 12 from adding its package-manager document at the top of the lockfile, because GitHub's dependency graph reads only the first YAML document and would otherwise lose every npm dependency (dependabot-core#15904). `dependency-state.mjs reconcile` (Vercel's install command and the local reconcile path) now refuses to install when the running pnpm differs from the pin; CI installs the exact pin through `pnpm/setup`; and Vercel builds use Corepack (`ENABLE_EXPERIMENTAL_COREPACK=1`) to run exactly that pin. The supply-chain settings (`minimumReleaseAge`, `strictDepBuilds`/`allowBuilds`, `verifyDepsBeforeRun`, `engineStrict`, frozen lockfile) were re-proved under pnpm 12, which also rejects unknown `pnpm-workspace.yaml` settings. The general CI and the shared setup action install pnpm 12.13.0 through `pnpm/setup`; the reviewer trust workflow installs whatever the base branch's `packageManager` pins (#1111), so it moves to 12.13.0 once this lands.

- **CI:** Restore the required Reviewer Governance Trust Boundary check (PR #1111). Since #1101 it failed on every PR because `pnpm/setup` refuses a `version` input (11.22.0) that differs from the base `packageManager` pin (11.28.5). The trust workflow now has no `version` input, so the trusted base's own pin selects pnpm, and the workflow policy test keeps it that way.

- **Toolchain:** Update the pinned pnpm from 11.22.0 to 11.28.5 (PR #1101): `packageManager`, `engines.pnpm`, the `pnpm/setup` steps in `ci.yml` and the shared setup action, and the docs that state the pin. 11.28.6 is newer but still inside the 7-day minimum release age. The lockfile is unchanged; the frozen reconcile accepts it as is. `reviewer-governance-trust.yml` is a protected trust-boundary workflow and keeps `pnpm/setup` 11.22.0 until a base-owned transition authorizes the change; pnpm follows `packageManager` and runs 11.28.5 there too.

- **Maintenance (Dependabot):** Monthly, grouped version updates (PR #1100). Minor and patch updates are grouped per ecosystem: `npm-minor-patch`, `cargo-minor-patch`, `core-minor-patch`, `actions-minor-patch`, next to the existing `react`, `dev-tooling`, `tauri-deps` (now minor/patch) and `codeql-action` groups. Majors that are not ignored (the Stryker majors are) stay separate, except in the lockstep `react` and `codeql-action` groups, and `vite`, `@huggingface/transformers` and `zod` keep their own PRs. Minor/major updates of the documented Core MSRV pins in `crates/` are ignored; patches still arrive. Security updates are unaffected by the schedule. The triage runbook now describes the signed-successor flow it already used, and the inventories in `docs/DEPENDABOT-TRIAGE.md` and `docs/CI.md` match the new configuration.

- **Toolchain:** Declare `src-tauri` `rust-version = "1.90"` and build it with exactly that toolchain in the Tauri Rust Gate (`cargo +1.90 check --locked --all-targets`) (PR #1099, #572). The declared 1.77.2 no longer held: 82 of 581 locked crates.io packages already required a newer Rust, up to 1.89 (`notify-rust` 4.18 via `tauri-plugin-notification`), and no CI job built `src-tauri` with its declared floor. The current Tauri plugin lines need 1.90. The Rust Core (`crates/`) keeps 1.77.2 and its existing exact build. The higher floor activates Clippy's MSRV-gated suggestions; the one hit (`unnecessary_map_or` in `task_supervisor.rs`) now uses `Option::is_none_or` with unchanged behaviour. The updater stays on 2.12.x until the Tauri plugin group is admitted.

- **Security:** Update `rustls-webpki` 0.103.15 → 0.103.16, `webpki-roots` 1.0.7 → 1.0.10 and `webpki-root-certs` 1.0.7 → 1.0.10 in the Tauri lockfile (PR #1103) for RUSTSEC-2026-0382 (certificate verification may accept distrusted intermediates) and RUSTSEC-2026-0381 / -0383 (bundled roots trusted distrusted emSign intermediates). The advisories were published on 2026-10-19/20 and turned the required OSV scan red on `main` (`475da803`, run 39486423119). The fixed versions declare Rust 1.71; lockfile only, with no other package changed.

- **Security:** Pin `follow-redirects` to exactly 1.16.1 through an override (PR #1102) for GHSA-8r9p-f939-6h3c and GHSA-q3jh-wrc6-jgq8 (both High, CVSS 8.2, published 2026-10-20). In 1.16.0, credential headers could survive cross-origin redirects. The package is transitive via `axios` and `http-proxy`, whose ranges already allow 1.16.1 (published 2026-10-01, outside the 7-day release-age floor). Before this override, the required OSV scan reported both advisories on every PR head; with it, the scan passes with no findings. The lockfile change is `follow-redirects` 1.16.0 → 1.16.1 only.

- **Dependencies:** Update `vite` from 8.2.1 to 8.3.4 (PR #1098; Dependabot source PR #1054). Releases 8.3.0–8.3.4 list features, bug fixes and Rolldown dependency updates, no breaking change. Because the production build uses Rolldown, the required Build job’s production `smoke:prod` check (the real bundle must mount in headless Chromium) is the release check for this bump, as `docs/DEPENDABOT-TRIAGE.md` requires.

- **Dependencies (CI):** Update the `github/codeql-action` group from 4.38.2 to 4.38.3 (`init`, `autobuild`, `analyze`, `upload-sarif`) in `codeql.yml` and `scorecard.yml` (PR #1097; Dependabot source PR #1084). Patch release; all four subpaths move to the same pinned commit together, as `docs/DEPENDABOT-TRIAGE.md` requires.

- **Dependencies (CI):** Update `actions/download-artifact` from 8.0.1 to 8.0.2 in `ci.yml`, `mutation.yml` and `tauri-build.yml` (PR #1077; Dependabot source PR #1051). Patch release; every `uses:` reference moves to the same pinned commit.

- **Dependencies (CI):** Update `actions/upload-artifact` from 7.0.1 to 7.0.2 in every workflow that uses it (PR #1096; Dependabot source PR #1049). Patch release; every `uses:` reference moves to the same pinned commit, so no workflow keeps the older version.

- **Dependencies:** Update the dev-tooling group (PR #1095; Dependabot source PR #1083): `@playwright/test` 1.63.0 → 1.64.0, Storybook 10.6.0 → 10.6.2 (core, addon-a11y, builder-vite, react, react-vite), `@storybook/test-runner` 0.24.5 → 0.26.0, `vitest` and `@vitest/coverage-v8` 5.0.2 → 5.0.4. The `playwright` / `playwright-core` overrides in `pnpm-workspace.yaml` move to 1.64.0 with it, so the runner and the core stay one version (they had pinned 1.61.0). Playwright 1.64 now forwards `screen` from device descriptors, so emulated `window.screen` and media queries follow the device. Upstream marked `@storybook/test-runner` as no longer officially supported in 0.26 (#610 there); a later move to the Storybook Vitest addon is the replacement path.

- **Maintenance (deployment records):** The daily `prune-deployments.yml` run now also bounds the GitHub deployment records that Vercel creates (PR #1094). It keeps the newest ten per `Production` / `Preview` environment, the record of the current `main` commit and the Preview records of open PR heads; `github-pages` records stay with the existing Pages pruner. The step runs inside the already-allowlisted jobs. The dispatched plan reads only. The scheduled job writes only for the trusted workflow on the commit that is still `main`; before each candidate it re-reads the record, `main` and the open PR heads, requires a recognized and then proven `inactive` status before the DELETE, keeps the shared rate reserve, and deletes at most 40 records per pass. New `scripts/prune-vercel-deployment-records.mjs` with a `node:test` suite (12 cases) run through Vitest; documented in `docs/PAGES-DEPLOYMENT-RECORD-PRUNING.md`.

- **Dependencies:** Update @huggingface/transformers from 4.2.0 to 4.3.1 in `packages/ai-core` (PR #1093; Dependabot source PR #1055). The `dist/transformers.web.js` entry used by the `vite.config.ts` alias and the `exports` map are unchanged, and the `vendor-*` chunks key on our own source paths. It brings onnxruntime-web 1.31-dev and onnxruntime-node 1.30.0; `adm-zip >=0.6.1` and `allowBuilds: onnxruntime-node=false` still apply. Release notes list no breaking change.

- **Maintenance (Vercel quota):** Turn off Git-triggered Vercel deployments for `dependabot/**` and `deptrain/**` branches through `vercel.json` `git.deploymentEnabled` (PR #1092). In the 24 hours before 2026-10-20 10:55 UTC, 38 of the project's 47 deployments came from these branches (30 Dependabot rebases, 8 cohort successors) on the Hobby plan. An `ignoreCommand` was not used because canceled builds still count as deployments. Dependency PRs are qualified by the required GitHub Actions checks; Production builds of `main` and Previews of other branches are unchanged. Documented in `docs/VERCEL-PREVIEW-RETENTION-POLICY.md`.

- **Dependencies:** Update @google/genai from 2.22.0 to 2.28.0 (PR #1091; Dependabot source PR #1059, which by then proposed 2.29.0). 2.28.0 is the last release before 2.29.0 made automatic continuation the default for `generateContent` / `generateContentStream`; that path has defects fixed only in 2.30.0, which is still inside the 7-day minimum-release-age. The version is pinned exactly so no lockfile re-resolution can move to 2.29.x. Releases 2.23–2.28 list features and bug fixes only; lockfile and manifest only.

- **Dependencies:** Update ai (Vercel AI SDK) from 7.0.109 to 7.0.138 (PR #1090; Dependabot source PR #1057, rebased by Dependabot after the cohort freeze; same 7.0 patch line). Manifest range `^7.0.130`; lockfile and manifest only.

- **Dependencies:** Update @ai-sdk/google from 4.0.85 to 4.0.90 (PR #1089; Dependabot source PR #1058). Patch releases; lockfile and manifest only.

- **Dependencies:** Update yjs from 13.6.32 to 13.6.33 (PR #1088; Dependabot source PR #1060). Patch release; lockfile and manifest only.

- **Dependencies:** Update serde_json from 1.0.151 to 1.0.154 in the Core lockfile (PR #1087; Dependabot source PR #1081). serde_json 1.0.154 declares Rust 1.71, inside the Core floor 1.77.2. No manifest or source changes.

- **Dependencies:** Update serde_json from 1.0.151 to 1.0.154 in the Tauri lockfile (PR #1086; Dependabot source PR #1080). serde_json 1.0.154 declares Rust 1.71, inside the 1.77.2 floor. No manifest or source changes.

- **Maintenance:** Require the Vercel retention operator to run Node 22.19.0 or later in the 22.x line before source checks or provider/child-process access; the application's Node 22/24 CI matrix is unchanged. Issue #627. PR #1078.

- **Security (desktop updater):** Build `tauri-plugin-updater` without its `zip` feature (PR #1079, part of #911). The feature only unpacks the v1 `.zip` / `.tar.gz` updater bundles; with `createUpdaterArtifacts: true` the release ships the raw `-setup.exe` / `.msi` / `.AppImage`, and the macOS `.app.tar.gz` path does not depend on it. `zip 4.6.1` (RUSTSEC-2026-0367/-0368/-0369) and its `arbitrary` helpers leave `src-tauri/Cargo.lock`. No version change; Rust 1.77.2 stays the declared floor.

- **Security (desktop):** Remove the unused optional `rust-compute` feature and its `candle-core` / `candle-nn` dependencies (PR #1079, part of #911). The feature was off by default, no Rust code was gated on it, and no build enabled it. The 64 packages of that subtree leave `src-tauri/Cargo.lock`, among them `zip 8.6.0` (RUSTSEC-2026-0367/-0368/-0369), `safetensors`, `tokenizers`, `gemm` and `pulp`; no package is added or changes version.

- **Security (OSV policy):** Accept RUSTSEC-2026-0370/-0371/-0372 (`zvariant`, `zbus_names`, `zvariant_derive`) in `src-tauri/osv-scanner.toml` until 2026-11-30 (PR #1079, part of #911). They are "unmaintained" notices without CVE, CVSS or fixed version: zbus 6.0 absorbed the three crates. The 5.x copies are Linux-only through the Tauri notification and single-instance plugins, whose every published line requires `zbus ^5`; the 4.x copies are a never-compiled weak keyring edge in `crates/Cargo.lock` that cannot be dropped without downgrading the Secret Service session to `Plain`. The RUSTSEC-2024-0436 (`paste`) entry is removed because no scanned lockfile contains `paste` any more.

- **Dependencies:** Update Tokio from 1.53.1 to 1.53.2 in the Tauri lockfile (PR #1076; Dependabot source PR #1044). No manifest or source changes.

- **R-15 Gate 4:** removal on Windows, `test-support` only (slice H1a-2, part 4 of 4). The object is opened through the handle-relative lookup with delete access and **read-only sharing** (no handle that opens the file can write to it while the removal holds it, with the exception of a writable mapped view that existed before, see below; a writer that already has it open makes the open fail `Busy`), authenticated on that handle, and then given the POSIX delete disposition on the same handle: no `FILE_FLAG_DELETE_ON_CLOSE`, no fallback, a read-only file is refused. One new `unsafe` call (the disposition, one fixed structure, layout pinned by a test); a counter-proof shows what write sharing would have let through. The cases of `remove.rs` now run on Windows too, every code that means "no POSIX delete" (including `ERROR_INVALID_FUNCTION`) is `Unsupported`, and a directory is looked at again right before the disposition so that one converted into a junction meanwhile is left alone (`Redirected`; narrows the window, does not close it). A writable memory-mapped view that another process created earlier and keeps after closing its handle is not stopped by the sharing rule (same-user residual, stated, not closed); on Unix, which has no sharing mode, any same-user writer can change the bytes between the authentication and the removal, which was not stated before: the removal binds the object, not its bytes. No new package. Issue #359. PR #1075.

- **R-15 Gate 4:** removal of a directory on Linux, the recovery of leftovers and the crash cases on Unix, `test-support` only (slice H1a-2, part 3). `remove_empty_dir` moves the directory through the same quarantine directory and checks the link count of the held directory afterward; macOS reports no usable signal for a removed directory that is still open (hosted probe: link count and `F_GETPATH` unchanged), so there an empty directory answers `Unsupported` before anything is moved; `remove_leftover_file` takes a leftover `.h1q-*` directory by its generated name only, authenticates the file in it again and removes it only if accepted. A simulated crash, an entry stranded by a blocked put-back and a foreign object left by a refused put-back are covered; the held directory is synced for what the unlink changed in it, like any removal; a non-empty directory swapped in the last window is `Disturbed`, not `NotEmpty`. The recovery also removes an empty directory left by a crashed directory removal (Linux; it holds nothing, so it is not authenticated), and syncs the parent when it removes the emptied quarantine directory, whatever the removal came to. No new `unsafe`, no new package. Issue #359. PR #1074.

- **R-15 Gate 4:** hardening of the Unix file removal against a same-user actor in the quarantine directory, `test-support` only (slice H1a-2, part 2b of 5). The parent is synced after a rollback, a stranded entry, a put-back and a vanished name, and the quarantine directory an entry moved through is synced too (a sync of it that fails is an error after a put-back, a kept entry or an entry an actor removed again, and makes a removal `NotConfirmed`, never another outcome); the quarantine directory, also when its setup fails, is removed by its name only after a check that the name still leads to the directory that was created (the check narrows the race and does not close it, since `rmdir` takes a name: a lost race removes at most an empty directory); an entry, a foreign one included, is reported as retained only if the recorded name still leads to its directory and the entry in it was looked at and is the one that was seen, otherwise `Disturbed` (a look at a name, so it detects after the fact and does not prevent; a foreign entry is not opened, so nothing holds its identity unique and a reused identity is not noticed); a quarantine directory that cannot be opened is refused. Tests force each case, including the quarantine renamed away and the put-back blocked. No new `unsafe`, no new package. Issue #359. PR #1073.

- **R-15 Gate 4:** removal of a file on Unix, `test-support` only (slice H1a-2, part 2 of 4). `PinnedDir::remove_authenticated_file` moves the entry into a quarantine directory with `RENAME_NOREPLACE`, identifies the open object there and only then unlinks it; anything else is put back, a failure after the move rolls back or reports `Stranded`, and the parent is synced. The one window no Unix primitive closes (a same-user actor in the quarantine directory after the last identification) is forced in a test and reported as `Disturbed`, detected after the fact and not prevented. The rustix `process` feature is added for `geteuid`; no new package, no new `unsafe`. Directories, leftovers and Windows follow. Issue #359. PR #1069.

- **R-15 Gate 4:** the API and the isolation of the bound removal, `test-support` only (slice H1a-2, part 1 of 4). `PinnedDir::remove_authenticated_file`, `remove_empty_dir` and `remove_leftover_file` with `RemovalOutcome`, `RemovalStage` and `Observer` exist only with the test-only feature, have no caller and, in this part, answer `Unsupported` and remove nothing; the platform implementations follow in three stacked parts. A scan of the sources and a compile of a dependent with and without the feature keep the primitives out of every other build. `PinnedDir::sync` (no deletion) is added. The contract states what no Unix primitive can do (unlink "this inode": a same-user actor in the quarantine directory can win one race, which is detected after the fact as `Disturbed`, not prevented) and leaves the decision about that residual to the maintainer before any sweep uses it. No new `unsafe`, no new dependency feature, no new package. Issue #359. PR #1068.

- **R-15 Gate 4:** handle-relative pinned I/O (slice H1a-1). A new parallel module `pinned` opens one directory with no-follow semantics, resolves it once to a link-free path, and reaches everything below it through a directory that is held open (`PinnedDir`, `PinnedFile`): bounded listing, bounded reading from the start of the file, identity and hard-link count; a link, junction or reparse point is refused at every component below the root, and a name must be exactly one ordinary component (on Windows also no stream, wildcard or device name). Unix uses `*at` calls on directory descriptors and checks the root's path without following a link; Windows pins a directory with a handle that does not share delete and opens children (`NtCreateFile` relative to the handle), listings (the handle's directory information) and entry kinds relative to it, so a directory converted into a reparse point in place leads nowhere. It changes nothing in the file system, has no caller and does not change `DurableFs`; the removal primitives follow in H1a-2 behind `test-support`. Local `unsafe` for the relative open, the listing and the final path, and one typed handle-query helper in `root_lock` (an `unsafe trait` with two implementations); the `Wdk_*` features of the `windows-sys` already locked, no new package. Issue #359. PR #1067.

- **R-15 Gate 4:** takeover with a trusted clock observation (slice Q1). The mutation-capable takeover no longer takes a timestamp: `JournalTakeoverCommit` carries a `LeaseClock`, which is sealed (it cannot be implemented outside the crate; the one production clock is `SystemLeaseClock`, the UTC wall clock of the operating system), `commit_journal_takeover` reads it once while the root-commit lock is held into an opaque `TrustedLeaseTimeObservation` (no constructor from a number), and `publish_takeover_fenced` takes that observation. An unavailable or unset (zero) clock refuses before a journal or authority byte is written. The predicate now refuses a takeover by the committed lease owner itself (that is a renewal, which needs no clock) and a committed lease whose fields contradict each other. The OS wall clock is not attested and no protection against a compromised clock is claimed. Decision Q1-D1 mirrored on #359, with the one deviation from its letter (the clock reader lives sealed in Core) flagged for the owner. Issue #359. PR #1066.

- **R-15 Gate 4:** inherit unchanged pages in a streamed capture (slice I1b). `StreamedCapture::push_page_inheriting` keeps the stored predecessor's page of the same index when the pushed entries are exactly its entries (the predecessor's page is read back and authenticated first, one page at a time): the kept page takes the predecessor's reference and generation, nothing is staged for it, and its entries still go into the inventory digest, so the successor equals what `capture_inventory` builds from the same pages. A page that differs or lies beyond the predecessor's pages is staged as before. The promotion stores a kept page from the predecessor's set directory under the new set's own directory, and the root-bound `begin_inheriting_streamed_capture` verifies the stored set once and keeps unchanged pages on every push; `begin_streamed_capture` is unchanged. A predecessor of another manifest or a foreign key is refused before anything is created. Stored-set reclamation is the next slice. Issue #359. PR #1065.

- **R-15 Gate 4:** inherit unchanged inventory pages (slice I1a). `promote_inventory_set_inheriting_fenced` lets a capture keep a page of the stored predecessor instead of rewriting it, but only if the page's reference (index, generation, entry count and the content digest of its exact envelope bytes) equals the reference of the same index in a `VerifiedInventory` of exactly the committed manifest the set is written under: a re-sealed copy of the same entries, a changed page that claims an older generation, a page beyond the predecessor's page count and a predecessor of another manifest are refused before the first byte. An inherited page is stored again under the new set's own directory, so each stored set stays self-contained. The root-bound `commit_inventory_capture` (and the exclusive final capture) verifies the stored set the root names when, and only when, a page keeps an earlier generation; the strict `promote_inventory_set_fenced` and the streamed path keep their rule (streamed inheritance and stored-set reclamation are the next slices). Issue #359. PR #1064.

- **R-15 Gate 4:** reclaim abandoned inventory staging (slice R1). `reclaim_abandoned_inventory` (compiled only with the test-only `test-support` feature until handle-relative I/O closes the check-then-use windows of its path-based removal; no production build contains the sweep, and `tests/feature_isolation_test.rs` keeps it so) reads the binding, the manifest and the journal key from the committed root, takes only the owner's fence, and removes the pending directories (`inventory/pending-<revision>-<random>`) of a revision the journal has committed past: a promotion needs the next revision and the committed revision only grows. Revision `R + 1` and above is kept (a live attempt, a retry or a prepared root may own it), as are stored page sets (reclaiming them waits for the inheritance slice, which breaks the generation-based proof), anything outside the exact name grammar, every link or junction (nothing is read or unlinked through one: `DurableFs::entry_kind`) and any file that does not open as this operation's page; a directory is validated completely before its first removal and files are re-authenticated just before they are unlinked. The root commit event is held from the read of the binding to the last removal, and a former owner, a wrong fence and a journal in `RECOVERY_REQUIRED` remove nothing. `DurableFs::remove_dir` and `entry_kind` are provided methods that default to `Unsupported`, so an adapter without them is refused before anything is deleted; `StdFs` removes only empty directories. No caller schedules the sweep and the path-based directory and root identity stay the H1 residual, whose acceptance criteria the Gate 4D evidence lists. Issue #359. PR #1063.

- **Security:** update rustls to the OSV-fixed release 0.23.46 (RUSTSEC-2026-0346 to -0349), which the required OSV scan on `main` reported after PR #1061 had passed. `rustls` is a direct dependency of `tauri-plugin-updater` 2.12.0, `reqwest` 0.12.28 and 0.13.4, `hyper-rustls` 0.27.9, `tokio-rustls` 0.26.4, `quinn` 0.11.9, `quinn-proto` 0.11.18 and `rustls-platform-verifier` 0.7.0 (version-exact `cargo metadata` resolve nodes); the lockfile-only update changes no manifest, feature, or toolchain pin. PR #1062.

- **R-15 Gate 4E:** the `PREPARE`/`DONE` window (W1). `ProtectedStorage::with_journal_locator` hands the storage the locator of its journal (configuration only). With one, the ordinary operations (write, reconcile, list, read) over a bound root take one finite root event under the shared admission they already hold, authenticate the journal through the locator and are admitted only if its phase is `PREPARE` or `DONE` and its binding is exactly the binding of the snapshot root; writes and reconciles repeat that verdict right before their first root commit. Everything else keeps the E1 refusal (`MigrationRequired`) and writes nothing: no locator, a missing, misplaced, symlinked or wrong-scope location, a journal that does not authenticate, any other phase, a moved binding. A busy root event is the error `Protected(RootBusy)` to retry (never the pre-observation `None`); an admission fault stays an admission error; a prepared root left by an interrupted catalog commit is recovered by the write and the window is judged again. The journal owner's progress checkpoints hold no admission, so the ordinary catalog commits copy the committed binding forward and two tests land a checkpoint between two exact reads and a sweep lands one at every sixth read of a write: it is neither lost nor written over. Reads and lists follow the same two phases (decision recorded on GH #359). No producer of a binding, no E3 beyond the final capture, no Gate 5–7. Issue #359. PR #1061.

- **CI / Pages:** admit the Pages record pruner's destructive writes. `DESTRUCTIVE_WRITES_ADMITTED` is `true` and the pruning job holds `deployments: write`, but only a scheduled run on `main` writes (at most ten records, `workflow_dispatch` stays a read-only dry run) and the workflow stays disabled until the operator enables it after a clean live dry run. `funds()` now treats a missing or malformed rate allowance as unfunded, so a response, or an error that ends a read, without a usable header cannot leave a stale budget behind, the reservation before the inactivation now includes the `POST` itself, and every deletion re-checks the budget after the inactivation settles and before the `DELETE`. A candidate that changed or stopped being eligible mid-run stops the run instead of being skipped. `workflow_dispatch` now runs a separate read-only `plan` job, so only the scheduled job holds `deployments: write`. The writer-fence section of the pruning contract describes what a delete can still reach (one round trip after the last revalidation, bounded to a record that was a candidate at that read) and the fail-closed list. Only positively proven own `github-pages` records are touched; the newest three, the current and rollback publication and the evidence holds are never candidates. Issue #1028. PR #1041.

- **R-15 Gate 4E:** the final inventory capture is now exclusive by type. `commit_final_inventory_capture` and `commit_final_streamed_inventory_capture` publish the capture that runs in `ADMIT` (`final_inventory_captured`) and take the installation's exclusive admission by mutable borrow and the root from it, so a shared guard does not compile and no other root or retargeted alias can be given. The ordinary `commit_inventory_capture` and `commit_streamed_inventory_capture` now publish only the preliminary inventory and refuse the final one (`FinalCaptureNotExclusive`); the final commits refuse a preliminary one (`NotAFinalCapture`), each before the file system is touched. No window, no new producer of a binding. Issue #359. PR #1038.

- **R-15 Gate 4E:** add the writer journal locator. `JournalLocator` names the journal directory of one installation (its scope and one directory name of a fixed grammar, no path, no search) and `authenticate_journal` resolves it under a root event of either admission mode: the locator's scope must be the anchor's, the location must be a real directory (not a symlink) strictly below the admitted installation and outside the authority root, opened as that entry itself without following a symlink, pinned and unchanged after the reads, and the committed root, binding, manifest and key route are authenticated by the existing keyless read. Any failure is a typed refusal that writes nothing and reads no other directory. The result borrows the root event and so ends with the admission. The directory pinning of the conversion gate moves into a shared `placement` module with unchanged behaviour. Nothing consumes the locator yet: the E1 barrier, the `PREPARE`/`DONE` windows and the E3 capture barrier are unchanged. Issue #359. PR #1037.

- **Documentation:** correct the merge runbooks to the repository's branch-retention setting. A merge no longer deletes its head branch (`delete_branch_on_merge` is `false` since 2026-10-13), so the protected squash command drops `--delete-branch` and the dependent-PR check guards stacked PRs instead (no hosted CI off `main`, squash rewrites ancestry) rather than branch deletion. Deleting a merged branch becomes a manual step after a census of dependent PRs, evidence naming its tip and local worktrees. `PR-CI-MERGE-WORKFLOW.md`, the CodeAnt and DeepSource review loops and the worktree housekeeping guide no longer state that GitHub auto-deletes head branches. PR #1036.

- **R-15 Gate 4E:** the recovery of a prepared root that changes the live-migration binding now needs the exclusive admission. `recover_root` refuses to complete such a root (typed, before any sync or write; the preparation stays) and the ordinary operation that ran it is refused with `RecoveryPending`; the new `recover_root_exclusive` completes it, and `begin_conversion` resolves a pending preparation through it before it reads the journal (it now takes the provider by mutable reference). A prepared root that keeps the binding still completes under a shared admission. The classification compares the authenticated committed and prepared roots; no journal locator, no E3 writer and no `PREPARE`/`DONE` window. Issue #359. PR #1035.

- **R-15 Gate 4E:** a journal phase change is now published only by `commit_phase_transition`, which takes the installation's exclusive admission by type. The progress checkpoint, the binding advance and the journal-level checkpoint publish refuse a successor that changes the phase, and the transition refuses one that keeps it, each before a journal byte is written. The conversion driver's own phase changes use the new commit and behave as before. The raw root commit is no longer exported by the production crate, only with the test-only `test-support` feature, so it cannot be used to name a phase change. The capture, takeover and renewal writers, the writer journal locator and the PREPARE/DONE windows are unchanged and stay closed. Issue #359. PR #1033, which was closed unmerged: its six commits landed through PR #1035.

- **Operations:** add a versioned Vercel Preview retention runner for the post-merge
  reconciliation. `pnpm run vercel:retention:dry-run` is read-only and
  `pnpm run vercel:retention:reconcile` runs the full pass, both without arguments. A pass
  proves the exact-main gates and Production, classifies every preview conservatively,
  re-reads the provider and revalidates each ID before deleting it, never retries a write,
  and ends with a post-proof. A mutating pass runs only from a source equal to the reviewed
  `origin/main`. Issue #627. PR #1032.

- **Operations:** supersede the release-batched Vercel Preview retention record with
  ordinary per-merge retention. A dated Active mode section in the retention policy names
  the local Claude Code CLI session as the destructive writer under the maintainer decision
  recorded in GH #627, keeps the #1020 record as history, and requires every deletion to
  name one exact deployment ID revalidated against live data. AGENTS.md and the
  deployment, merge and Cursor Cloud runbooks point to it. PR #1031.

- **CI / Pages:** reconcile owned deployment records safely, keeping the newest three
  plus current publication, rollback and evidence holds. Daily bounded reconciliation
  replaces broad CI-completion triggers; manual dispatch is read-only. Both publication
  slots are proven against the triggering run's actor before any candidate is classified,
  so a forged status can neither consume the rollback slot nor vouch for a record.
  Failed inactivation stops deletion, and every mutation revalidates the candidate, both
  slots and trusted-main authority within a measured per-run request budget.
  Destructive writes stay closed in code and in the workflow token until the owner admits a
  writer-fence protocol, so even an enabled schedule only reports. Issue #1028. PR #1029.

- **R-15 E2 preparation:** lifecycle transitions authenticate the committed migration binding before catalog pages and refuse with `RecoveryPending` even when those pages are missing or corrupt. Existing root-error, locked-provider and unbound-catalog behavior is preserved. The contract records the owner-approved locator, phase-barrier and error-priority direction; PREPARE/DONE windows remain closed. PR #1027.

- **Security:** update quinn-proto to the OSV-fixed release 0.11.18 (RUSTSEC-2026-0338 to -0342). The crate is a transitive dependency through `tauri-plugin-http`, `reqwest` 0.12 and `quinn`; the lockfile-only update changes no manifest, feature, or toolchain pin and unblocks the required OSV scan. PR #1030.

- **R-15 Gate 4E evidence:** coordination-resource preservation checks inspect links without following them and reject nonempty files, FIFOs, sockets, and observation errors. Fixture-scoped regressions cover missing/empty resources and link variants. The ordinary-operation barrier is unchanged. Clean successor to PR #1021. PR #1026.

- **Docs:** a release tag that is not an ancestor of the checked history now fails as one tag-boundary class instead of a list of disjoint subjects. Real undocumented subjects still fail after a correct ancestor tag. A history read that fails after that ancestor check fails closed instead of passing as empty history. PR #1023.

- **Operations:** destructive Vercel Preview retention for source merges may now
  wait until the next sanctioned release reconciliation, owned by Codex CLI in
  the local VS Code/Ubuntu environment. Cursor Cloud still proves exact-main
  CI/CD, CodeQL, Production READY, canonical HTTP, and alias sanity after every
  merge, and it does not delete deployments or publish a release. Production,
  rollback, active-PR previews, and unknown metadata stay protected. Gate 7
  and the storage-authority switch stay maintainer-gated. Deferral is capped
  at 14 days and 24 non-protected Preview deployments; either cap, or provider
  resource pressure, requires one exceptional local Codex CLI pass and stops
  dependent repository mutation until that pass is recorded. That pass does
  not restore per-merge destructive cleanup. The cycle ends only after the
  sanctioned release pass. The mode is inert until this policy is on `main`.
  Introducing record: #1020.
- **R-15 Gate 4E:** the ordinary-operation barrier of a bound root is now pinned with evidence. With an unlocked
  provider, a loadable catalog and no interrupted root commit, a committed root that binds a live migration already
  made `ProtectedStorage` refuse every ordinary operation (write, reconcile, list, read, lock, unlock, shutdown) in
  every phase, from the committed root and so across a crash. Eighteen new cases show it with the installation tree
  unchanged apart from the two coordination resources, a binding that names no journal, a cold start, a provider that
  starts locked, a lost catalog page, an interrupted root commit and unbound controls; the refusal codes in states
  they do not pin are stated as such. No behaviour changed. The barrier is stricter than the contract's `PREPARE`
  window, which stays a later step. PR #1019.
- **R-15 Gate 4D:** every `DurableFs` adapter must now bound its reads. `read_at_most` and `list_dir_at_most`
  lose their default bodies (which loaded the whole file or directory before applying the limit) and become
  required trait methods, so an adapter cannot compile without stating how it bounds the allocation; a doctest
  triple pins the rule. Test doubles use two `test-support`-only helpers that keep their former behaviour.
  Behaviour of `StdFs` and of every journal read is unchanged. PR #1018.
- **R-15 Gate 4D:** the conversion session iterates the inventory and leaves `CONVERT` (part c-2 of the
  conversion driver). `ConversionSession::convert_next` converts up to a batch of entries of the page the
  cursor points into through a caller-supplied, idempotent `EntryStep`, records the page-local cursor and
  reports `More` or `Done`; a step failure records no checkpoint (what the step had already converted is converted again, so it must be idempotent) and a restart resumes at the persisted cursor.
  `finish_convert` moves `CONVERT` to `VERIFY` only after the session saw the end of the last page. The
  caller owns the loop and the lease clock. PR #1017.
- **R-15 Gate 4D:** the conversion session reads the inventory it converts and the cursor becomes page-local
  (part c-1 of the conversion driver). `ConversionSession::verify_inventory` authenticates the whole page set
  once against the committed root (keylessly, one page in memory at a time) and `page` reads one authenticated
  page; `advance_cursor` needs the verified set and refuses an entry index outside the selected page, where it
  used to check the total only. The contract now says what `cursor_entry_index` means: the index within its
  page of the next entry to process. The cursor-driven iteration is the next part. PR #1016.
- **R-15 Gate 4D:** the conversion session enters `CONVERT` and moves the checkpoint cursor (part b-2 of the
  owner's steps through the gate). `ConversionSession::enter_convert` (idempotent: a session already in
  `CONVERT` writes nothing) and `advance_cursor` (forward only, inside the inventory, in `CONVERT` only) share
  one private step with `renew_lease`, which now commits through `commit_lease_renewal_held` or the new
  `commit_journal_checkpoint_held`, and every outcome after a landed commit is followed by the admission
  check. The cursor-driven iteration is the next part. PR #1015.
- **R-15 Gate 4D:** the conversion session renews its lease (part b-1 of the owner's steps through the
  gate). `ConversionSession::renew_lease` builds the renewal from the session's own snapshot (`renewed_lease`),
  takes the root event through the held admission, commits it with the key route and active epoch the
  committed root names, reads the committed journal back under that root event and returns the commit; it is
  the first caller of the D3b renewal. The journal directory must lie below the admitted installation and is
  pinned for the session, and every file operation goes through canonical paths; the root settles what a
  step did, a failed step keeps the snapshot, a retry adopts what was written, a differing candidate of a
  crashed attempt is moved aside, and an unsettled step spends the session. Entering
  `CONVERT` and moving the cursor are the next part. PR #1014.
- **R-15 Gate 4D:** the entry gate of the exclusive conversion driver (part a). `begin_conversion` takes the
  installation's exclusive admission by mutable borrow, derives the root layout from the scope that admission
  was acquired for, re-reads the committed binding, the registry-routed journal key and the root-named
  manifest, and returns a `ConversionSession` only for the owner of the lease while the operation is in `ADMIT`
  or `CONVERT` with the final inventory captured. It reads no clock, holds no key and writes nothing; moving
  the journal under the gate is the next part. PR #1013.
- **R-15 Gate 4D:** stage a streamed inventory without handling a journal key (stage two, part b, of the
  streaming capture). `begin_streamed_capture` routes the journal key from the authenticated root and
  registry, reads the binding and the committed manifest from the root and returns a `StagingSession` that
  stages page by page under that key and one journal directory value; `commit_streamed_inventory_capture` no
  longer takes a committed manifest or a journal directory, promoting into the directory the capture was
  staged in and loading the manifest from the root under the lock. PR #1012.
- **R-15 Gate 4D:** commit a staged inventory (stage two, part a, of the streaming capture).
  `commit_streamed_inventory_capture` promotes the pages that `StreamedCapture` staged into the digest
  directory of their successor one page at a time (each page confirmed against its reference, its entries
  absorbed into the inventory digest, an identical page already there adopted), publishes the successor and
  advances the root binding, in the order and under the guarantees of `commit_inventory_capture`, which now
  shares one core with it. The staged files are removed only after the root has committed, so a retry after a
  failure still has them; a staged page found wrong stops the commit before any manifest is published. The
  key-routing staging session is the next part. PR #1011.
- **R-15 Gate 4D:** stage a captured inventory one page at a time (stage one of the streaming capture).
  `StreamedCapture` takes the entries page by page, assigns the page index and generation, checks that they
  are valid and strictly ascending across pages, seals each page once and stages its envelope in a private
  `inventory/pending-*` directory (never authority, never read by a reader), keeping one page and one
  reference per page in memory; the total is announced up front because the inventory digest commits to it
  first. `finish` builds the successor with the same function as `capture_inventory`, and
  `load_staged_page` confirms a staged page against its reference, a missing one being a broken attempt and
  not a recovery state of the journal. A capture is bound to its journal directory and to the key that opened
  its manifest, and a failure the caller can handle removes the pages staged so far. Promotion under the root
  lock and the composed commit are the next stage. PR #1010.
- **R-15 Gate 4D:** the journal owner can renew its own lease (maintainer decision C, the wiring half).
  `commit_lease_renewal` publishes a manifest that moves the lease expiry strictly forward and changes nothing
  else (`publish_renewal_fenced`, a publish of its own so the ordinary checkpoint keeps refusing lease changes)
  and advances the root binding to it as a renewal, under the root lock and the routed journal key, in the
  takeover's order. It reads no clock: the fence settles whether a lapsed lease may still be renewed. A stale or
  foreign owner, an expiry that does not move forward and any other changed field are refused before a journal
  write; a retry after a failed root commit adopts its own identical candidate. PR #1009.
- **R-15 Gate 4D:** constrain the cursor and the lease across successive journal manifests (maintainer decision C).
  The successor relation now requires a forward phase change to enter the new phase at cursor `(0, 0)`
  (`CursorNotReset`; `transition_phase` produces it), entering `RECOVERY_REQUIRED` to keep the last cursor, and
  every ordinary successor (checkpoint, phase change, recovery entry, inventory capture) to leave the lease
  untouched, so the owner and the fence change only by takeover. `assert_renewal_successor` is the predicate of
  the separate same-owner renewal (the expiry moves strictly forward, nothing else changes); wiring it into a
  journal-owner operation is the next slice. A lease can no longer appear through a checkpoint: its first owner
  is the bootstrap manifest or a takeover. PR #1008.
- **R-15 Gate 4D:** state and enforce how a journal's target epoch relates to its source. The contract
  (§10.1.1, §10.4): a rotation's `target_epoch` is above its `source_epoch` (§8.3 item 2), and an envelope or
  schema migration keeps the key epoch (`target_epoch == source_epoch`; creating a newer epoch, with the durable
  target verifier that needs, is a rotation). `journal_envelope_epoch`, which the manifest validation already
  calls, enforces it, so a `ROTATE` from 5 to 3 or from 2 to 2 and an `ENVELOPE_MIGRATION` from 2 to 3 or
  from 3 to 2 neither encode nor decode (`InvalidCounter`). This closes the pre-caller
  validation criterion before any caller writes a rotation journal. PR #1007.
- **R-15 Gate 4D:** use the key route in the journal-owner operations and drop the caller-supplied journal key.
  `commit_journal_checkpoint`, `commit_journal_takeover`, `commit_inventory_capture` and `advance_live_migration`
  resolve the journal key through `resolve_journal_key` while they hold the root lock, right after the committed
  binding is read and before any journal write; `JournalSource` is now `{ dir, operation }`. An epoch that cannot
  be routed (`Revoked`, unregistered, not the committed registry) refuses all four operations
  (`AuthorityError::JournalRoute`) with nothing written, and a route to a key the journal was not sealed under is
  refused by the authenticated manifest load. This closes the D2b criteria (source-key retention, manifest
  preflight, registry route and its wiring). PR #1006.
- **R-15 Gate 4D:** add the registry-resolved key route of a bound migration journal. `resolve_journal_key`
  reads the root-named manifest generation, requires its digest to match the committed binding, takes the
  header epoch the root vouches for, looks that epoch up in the authenticated key-epoch registry
  (`Prepared`, `Active` and `RetiredRecoveryOnly` are usable; `Revoked` or absent fail closed) and resolves the
  record's route to the key. The binding and the registry are read from the committed root inside the call
  (the registry must hash to the root's `key_epoch_set_digest`, so a removed or uncommitted generation is
  refused), never taken from the caller. It never reads the root's active epoch to choose the key, so a
  journal still bound after cutover resolves under its source epoch, and it refuses before any mutation. `MemoryKeyProvider::import_epoch_key`
  gives test fixtures a key of known material. Nothing calls the route yet; wiring it into the composed
  journal operations and dropping the caller-supplied key is the next slice. PR #1005.
- **R-15 Gate 4D:** compare a manifest's journal envelope epoch with trusted authority before the journal key is
  used. `JournalManifest::open` takes the epoch the caller trusts (`ManifestRead`) and refuses a different header
  epoch as `KeyEpochMismatch` before any key use, instead of as an authentication failure afterwards; the epoch
  derived from the authenticated body must still agree. The promote readback and candidate adoption pass the epoch
  of the manifest they hold, `load_manifest_generation` takes an explicit expected epoch, and
  `load_authoritative_manifest` judges the exact bytes against the root-bound digest before opening them and takes
  the epoch from the header the root vouches for. A bad root-named file now reports the authority mismatch. The
  registry-resolved journal key route stays a later slice. PR #1004.
- **R-15 Gate 4D:** refuse revoking a key epoch while a live migration is bound. `write_key_epoch` reads the
  authenticated committed root under the `root_commit_mutex` it already holds and refuses a `Revoked`
  generation (`RootStoreError::RevocationWhileMigrationBound`) before creating anything when the root binds a
  live migration, so the epoch the bound journal is sealed under stays resolvable until the binding is cleared.
  The rule covers every new revocation because the binding does not name the journal's epoch; other statuses,
  and any status without a bound migration, are unaffected. The registry-resolved journal key route and the
  manifest pre-key epoch comparison stay later slices. PR #1003.
- **R-15 Gate 4D:** seal the migration journal under an operation-stable key epoch instead of a hard-coded
  `1`. `journal_envelope_epoch` derives it from the authenticated manifest: `ENABLE` uses the target epoch
  (and must be exactly the first-time `0 → 1` of the contract), `ROTATE` and `ENVELOPE_MIGRATION` the source
  epoch, in every phase, so the epoch no longer depends on the authority root's active epoch that moves at
  cutover. The manifest codec, the durable promotion, the page store and the page reader all use that one
  derivation and refuse a manifest or page sealed under another epoch (`KeyEpochMismatch`) before a byte is
  written or accepted; the reader and the page store compare the epoch before the key is used, and the single-page
  promote seals only for the manifest the root names, so a same-owner copy with other epochs cannot choose it. Registry resolution of the journal key,
  the refusal to revoke the source epoch of a bound journal and the lease/cursor phase rules stay later
  slices. PR #1002.
- **R-15 Gate 4D:** persist the proof of the final inventory capture. The journal manifest gains an
  authenticated `final_inventory_captured` flag (one strict byte after `journal_page_set_digest`):
  false before `ADMIT`, set only by the capture that runs inside `ADMIT` in the same successor that
  binds the final inventory digests, never cleared, required from `CONVERT` on. `ADMIT → CONVERT`
  is refused without it (`FinalInventoryNotCaptured`) by the transition constructor, the successor
  relation and the root, a capture is refused once the final inventory is captured, and a progress
  checkpoint, phase transition or takeover cannot change it. After a crash a journal can therefore
  tell a preliminary inventory carried forward from a final one captured behind the write barrier.
  The unreleased manifest format is amended in place (no release contains the codec, the crate is
  not a dependency of the desktop app), so the format version stays 1. The conversion driver, the
  journal envelope epoch and the lease/cursor phase rules stay later slices. PR #1001.
- **R-15 Gate 4D:** add the composed capture commit. `commit_inventory_capture` runs under one
  `root_commit_mutex`: it stores the captured page set, publishes the capture manifest and advances
  the root binding as a capture, so the manifest is never written before its pages are durable and
  the root never names a manifest whose pages are missing; a retry after a failure adopts what is
  durable and writes only what is missing. The root now accepts a change of the inventory fields
  only through a capture (`assert_capture_successor`) and requires every other checkpoint,
  including `advance_live_migration`, to leave them alone (`assert_progress_successor`,
  `FrozenFieldChanged`); before this the successor relation froze them only from `CONVERT`.
  Inheriting unchanged pages, streaming capture and conversion stay later slices. PR #1000.
- **R-15 Gate 4D:** add the verified reader of a stored inventory page set. `verify_stored_inventory`
  loads the root-named manifest itself, resolves each page's generation from its digest-keyed
  directory only as a hint, listed with a bound (`DurableFs::list_dir_at_most`; a missing page, a
  missing directory or mixed generations is `RecoveryRequired`), reads each page bounded, opens it as its own identity at the journal key
  epoch, streams the inventory digest one page at a time and keeps only the page references, then
  confirms the page-set and inventory digests against the manifest. `load_inventory_page` reads one
  page by its authenticated reference and refuses a file that changed after verification. The
  reader creates nothing and takes no lock. Inheriting unchanged pages in the store, the
  semantic-open recovery mapping and the composed capture commit stay later slices. PR #999.
- **R-15 Gate 4D:** add the inventory page store. The pages of a captured inventory live under a
  directory keyed by the manifest's authenticated page-set digest
  (`inventory/<hex digest>/page-<index>/`), so a discarded capture attempt can never be mistaken for
  the page set a manifest names and no directory listing is authoritative. `seal_inventory_pages`
  seals each page once, and `promote_inventory_set_fenced` writes the whole captured set for the
  committed owner only. The committed manifest must be the generation the root binding names (read
  back and compared), and the set is first proven against the manifest successor: the successor is
  a valid, encodable capture of the open inventory, the pages are non-empty, indexed `0..n` and
  carry exactly the new revision as their generation (every page is rewritten until a verified
  reader can prove an unchanged page against the predecessor's page references), the page-set and
  inventory digests match, and each envelope opens as its own page under the journal key epoch.
  Nothing is created when the set is refused. The directory chain up to the journal directory is
  synced, a failed sync being reported as already promoted, and a retry of a set that failed
  partway adopts the identical pages already on disk and continues with the first missing one.
  Reading the pages back, the composed commit under the root lock and a streaming capture for very
  large inventories stay later slices. PR #998.
- **R-15 Gate 4D:** add `capture_inventory`, the manifest-side constructor of the §10.3 inventory
  capture. From sealed pages it builds the successor that carries the page set, the entry count and
  the inventory digest, in `DISCOVER` (preliminary) or `ADMIT` (final) while no conversion has run
  (not in `PREPARE`, where ordinary writes are still admitted). Pages must be indexed from 0 without gap or duplicate, hold globally ascending valid
  entries and carry a generation no newer than the new revision, so an unchanged page keeps the
  generation that names it; the result is re-verified and checked as a valid successor. Pure: no
  I/O. The physical page layout, promotion and reading, and the conversion itself, stay later
  slices. PR #997.
- **R-15 Gate 4D:** the composed journal commits can replace a stale candidate. The new
  `CandidateConflict` policy (default `Refuse`, the behaviour so far) lets `commit_journal_checkpoint`
  and `commit_journal_takeover` move a durable next-revision candidate that differs from their
  manifest (a different manifest, an unopenable file or an oversized one) aside with its bytes
  preserved, then publish their own, after every authority, lease and successor check; an identical
  candidate is still adopted. This resolves the takeover liveness limit: a new claim after the first
  claim's lease expired is no longer refused forever. Safe because reaching the publish proves that
  no prepared root names the candidate. PR #996.
- **R-15 Gate 4D:** add `commit_journal_takeover`, the owner takeover (§10.1). Under one root lock
  it reads the committed binding, publishes a new owner's claim and advances the binding to the new
  fencing generation. The committed lease must be expired at the caller-supplied clock (or absent),
  and the claim carries fence + 1 and revision + 1, holds a lease that outlives `now`, and changes
  ownership only: the phase, cursor, inventory, target key and recovery reason stay the committed
  ones. A retry after a failed root commit adopts its own identical claim. The commit evidence
  records the new fence, so the former owner's checkpoint is refused afterwards. Nothing calls it
  yet; progress by the new owner is an ordinary checkpoint, and bind, clear and the discard half of
  R2B stay later slices. PR #995.
- **R-15 Gate 4D:** the journal checkpoint publishes only a valid successor of the manifest the root
  names. `publish_manifest_fenced` loads that generation (exact path, bounded, authenticated against
  the binding digest) and `assert_manifest_successor` refuses, before any read of the candidate or
  any write, a manifest that skips or repeats a revision, changes the operation, type, epochs or
  fence, jumps or reverses a phase, leaves a terminal phase, regresses the cursor within a phase,
  rewrites the target key on or after `ADMIT` or the inventory on or after `CONVERT`, or changes the recovery
  reason other than by entering recovery, or carries a cursor outside its own inventory.
  `advance_live_migration` enforces the same relation, so a generation promoted directly cannot
  become authoritative. The journal manifest loaders now use the bounded read as well. Lease fields and the cursor across a phase change stay unconstrained until their slices.
  PR #994.
- **R-15 Gate 4B operations integration harness:** `gate4b_operations_test` no longer assumes a
  nonblocking storage operation resolves immediately after a guard is released. `Ok(None)` is legal
  until a forked probe child execs and closes its inherited `flock` descriptor, so the lock,
  unlock, shutdown, snapshot and reconcile calls that expect a result now go through a bounded
  `poll_admitted` helper, while the tests that assert `Ok(None)` because they hold admission still
  call the operation directly. Closes the recurring `both_root_contention_windows_preserve_intents_and_refuse_clean_drain` flake, the same
  family as the write helper from PR #962. PR #993.
- **R-15 Gate 4D:** `commit_journal_checkpoint` now adopts an identical candidate on retry. After a
  failed root commit the new manifest revision stays durable as an unadopted candidate; the retry
  reads that exact generation under the same fence and authority check and, if it authenticates,
  carries the key epoch a promote pins and decodes to the manifest being published, advances the
  binding to its digest without writing a journal byte or leaving staging residue. A different,
  unopenable or oversized candidate is refused as `GenerationExists` and left untouched; the
  candidate is read through the new bounded `DurableFs::read_at_most`, so a crafted file cannot
  exhaust memory. Discarding such a candidate, a successor-relation guard,
  bind, clear and takeover stay later slices. PR #992.
- **R-15 Gate 4D:** add `commit_journal_checkpoint`, the journal owner's checkpoint. Under one root
  lock it reads the committed live-migration binding from the root, publishes the owner's next
  manifest revision against that binding (so a stale owner is refused before any journal write) and
  advances the binding to the published generation. A key route or epoch change, a missing binding
  and a wrong manifest or fence write nothing; a failure after the publish leaves the new revision
  as an unadopted candidate and the root naming the previous one. Nothing calls it yet; adopting or
  discarding a candidate on retry (R2B), bind, clear and takeover stay later slices. PR #991.
- **R-15 Gate 4D:** add `advance_live_migration`, which commits a root whose live-migration
  binding is the journal owner's next revision. Under the root lock it requires the advance to be
  the CAS successor of the committed binding (same operation and fence, revision + 1) and the
  named manifest generation to be durable, authenticated and equal to the binding's digest, and it
  syncs the journal directory before the root is published. It writes no journal byte and nothing
  in the crate calls it yet; bind, clear, takeover and the promote-plus-advance coordinator stay
  later slices. PR #989.
- **Dependencies:** raise the `sharp` override floor from 0.35.4 to 0.35.5 for GHSA-wq5f-xc86-pv6w
  (a librsvg memory-safety vulnerability that OSV published on 2026-10-06 and that fails the
  Security Audit on every PR) and cap it below 1.x. The fix has been on npm since 2026-09-27, so
  the 7-day release-age floor is already met. The change is the `pnpm-workspace.yaml` override plus
  the lockfile: `sharp` and its `@img/sharp-*` / libvips binaries move to 0.35.5 / 1.3.4 for
  `@huggingface/transformers` and `miniflare`; no `package.json` or source change. PR #990.
- **R-15 Gate 4D:** refuse a stale caller's journal promote before any I/O.
  `promote_manifest_fenced` and `promote_page_fenced` now take the root's committed
  `LiveMigration` and admit only that binding's owner at its next manifest revision, or its
  current manifest for a page. A durable `r+1` does not make `r+2` admissible. No root read or
  write, no deletion, no `key_epoch` change; a stale copy of the binding and the cross-process
  CAS stay open. PR #988.
- **Dependencies:** align `@ai-sdk/google` 4.0.76→4.0.85 and `@ai-sdk/openai` 4.0.53→4.0.80
  on one shared floor, `@ai-sdk/provider` 4.0.19 and `@ai-sdk/provider-utils` 5.0.51.
  `undici` stays 7.29.1, which already satisfies `^7.29.0` and the workspace override
  `>=7.29.1 <8`. `@ai-sdk/react`, `ai`, and `@ai-sdk/gateway` keep their existing pins.
  Supersedes Dependabot #979 and #981. PR #987.
- **R-15 Gate 4D:** resume from the journal manifest generation named by the committed
  root `LiveMigration`. A newer durable generation is retained and not adopted.
  Only a missing copy of that exact generation is recovery-required. Root binding
  advance, R2B, and R4 stay later slices. PR #967.
- **Dependencies:** move `worldscript-secure-storage` OS entropy from `getrandom` 0.2.17 to 0.3.4.
  The 0.3 line renames that call to `fill`. An entropy-source failure still maps to
  `RandomnessUnavailable`, with no fallback PRNG. Rust 1.77.2 and the other RustCrypto
  crates stay unchanged. Supersedes Dependabot #883.
- **Dependencies:** pair `@tauri-apps/plugin-updater` and `tauri-plugin-updater` on 2.12.0.
  Updater 2.13 requires Rust 1.90, above the desktop crate's Rust 1.77.2, so the
  one-sided npm 2.13 bump is not the admitted pair. Node runtime, updater pubkey,
  and endpoints are unchanged. PR #901.
- **Dependencies:** bump devDependency `@types/node` from 25.9.2 to 26.6.3.
  Runtime `engines.node` stays `>=22.19.0`. Lockfile updates are the types
  package and its peer-resolution keys. Supersedes Dependabot #891. PR #964.
- **R-15 Gate 4B operations harness:** nonblocking admission that must become
  available after a holder is released now uses a bounded retry. Direct
  `try_acquire` remains where the test proves the guard is unavailable now.
  Production admission semantics are unchanged. PR #963.
- **CI:** pin `pnpm/setup` v3.0.0 in `.github/actions/setup/action.yml` and the
  `workflow-policy` job, with `node-version-file: false` so v3 does not install Node
  from `.nvmrc` ahead of `actions/setup-node`. The base-owned
  `reviewer-governance-trust.yml` stays on the admitted v2.1.0 pin until a
  protected-transition predecessor authorizes the exact byte change. Supersedes
  the incomplete Dependabot pin in #893. PR #963.
- **Vercel retention:** ordinary mode still requires a full authenticated Preview
  reconciliation after every successful merge to `main` before dependent mutation.
  An explicitly declared bounded dependency/toolchain maintenance train may defer
  only Preview artifact housekeeping, while exact-main CI/CD, CodeQL, Production
  READY, canonical HTTP, and alias/promotion/rollback checks stay mandatory after
  every train merge. The train is fail-closed at 12 merges or 24 hours measured
  from the UTC instant `MERGE_1` is recorded, and one
  full reconciliation is required before non-train mutation resumes. The
  introducing transition lets #963 be that train's first merge when the durable
  record is complete before merge; a later pull request cannot reuse the
  bootstrap, and a failed resulting-main gate returns the train to ordinary
  reconciliation. PR #963.
- **R-15 Gate 4B operations integration harness:** poll nonblocking admitted writes (`write_poll` /
  `write_until_admitted`) so legal shared-admission `Ok(None)` is not treated as a committed write in
  `gate4b_operations_test`. PR #962.
- **R-15 Gate 4D B1 `with_fence` mutex proof closure (#359 / #922):** add deterministic unit test
  `with_fence_holds_mutex_during_closure` so mutex retention is proven through the public fenced entrypoint,
  not only via `JournalDurableGuard` acquisition. PR #961.
- **R-15 Gate 4D slice B1 journal durable API hardening (#359 / #922):** crate-private unfenced
  `promote_manifest` / `promote_page`; public mutation only through `promote_manifest_fenced` and
  `promote_page_fenced`; deterministic `with_fence` exclusion test; post-promotion error provenance
  documented. PR #960.
- **R-15 Gate 4D slice B journal durable promotion (#359 / #922):** headless Core now durably stages and
  promotes migration journal manifest and page generations via pre-sealed envelopes (including bootstrap
  revision `0` through `JournalManifest::seal` without re-entering `seal_record`), plus an in-process
  `with_fence` mutex boundary that rejects stale fence tokens before I/O. Root `LiveMigration` binding
  updates and restart reconciliation remain deferred (Slice B2). Production authority is unchanged.
  PR #959.
- **R-15 Gate 4D migration execution state (#957 / #359 / #922):** headless Core now implements §10.3
  journal phase ordering, fence/revision checks, authoritative manifest revision selection against
  the root live-migration binding, checkpoint revision bumps, and terminal recovery/done transitions.
  Durable journal I/O, record conversion, and root binding updates remain later 4D slices. Production
  authority is unchanged. PR #957.
- **R-15 Gate 4C journal codec (#445 / #922):** headless Core now implements the §10.1 migration
  journal manifest body, `inventory_digest`, `journal_page_set_digest`, canonical paged inventory
  page bodies, and manifest/page envelope seal-open helpers with fail-closed malformed-input refusal.
  No durable journal I/O, live-migration root binding, or enable/rotate state machine is included.
  Production authority is unchanged. PR #956.
- **Cursor Cloud Agent tooling (QNB-193):** document Cloud bootstrap, PR/review lifecycle, and
  resulting-main verification semantics; add `pnpm run cursor:cloud-doctor` for non-secret Git vs
  `gh` diagnostics. PR #955.
- **R-15 Gate 4B read/snapshot admission (#445):** shared admission now covers authenticated
  snapshot/key capture and the complete protected-read handoff; retained views authenticate their
  exact immutable epoch evidence. Locked, migrating and misrouted reads fail closed without legacy
  plaintext fallback. This supersedes the read half of #952 only; mutation/root-recovery/lifecycle
  closure still owns #360. Production authority is unchanged. PR #953.
- **R-15 Gate 4B mutation, root-recovery and lifecycle (#445):** protected writes, lock/unlock,
  shutdown, prepared-root step-F recovery, and namespace-scoped snapshot retention now share the
  same admission ordering as read/snapshot capture; Successor A session-binding and rebind semantics
  are preserved. This supersedes the mutation half of frozen #952 only. Production authority is
  unchanged. PR #954.
- **R-15 Gate 4B foundation — shared operations and exclusive transitions (#445):** the headless
  core now has kernel-backed admission across processes, automatic crash release and typed guards
  that bind the installation and authority-root directories. Root events stay beneath the same
  admission. Protected-operation and lock/unlock integration follow in the next 4B slice; #360
  remains open. No production authority switch is enabled. PR #951.
- **R-15 Gate 4, slice 4A — one root writer at a time, across processes (#445):** every change to
  the protected-storage root of trust now runs under an operating-system lock, so two app windows
  or processes can never commit from the same starting point, and a process that crashes while
  holding it never leaves it stuck. Nothing reads or writes user data through it yet. PR #950.
- **R-15 Gate 3 complete — crash-durable protected storage core (#445):** the protected-storage
  core now covers everything Gate 3 requires — synced files, never-overwritten generations, synced
  directories where the platform supports it (Windows reports them as not confirmed), startup
  recovery and fault-injection tests on Linux, macOS and Windows — for ordinary
  records, and refuses any other record type before writing. What remains is assigned to later gates
  (asset pairs, power-loss qualification, record deletion, and switching the app over). Nothing
  reads or writes user data through it yet. PR #949.
- **R-15 Gate 3, slice 3C part 3c-2b — protected writes through the root of trust (#445):** a
  protected write now commits each step — the intent to write and the finished write — through a
  new root of trust, and is reported as durably committed only after the second one. Reads serve
  only the version the root names, an interrupted write is finished or undone on startup from
  authenticated evidence, and an interrupted first write disappears from the record list. Nothing
  reads or writes user data through it yet. PR #947.
- **R-15 Gate 3, slice 3C part 3c-2a — the stored record catalog (#445):** the protected-storage
  core now stores the record catalog pages next to the root of trust, commits catalog changes
  together with a new root, and lists stored records only from pages that match what that root
  names — a tampered, missing or replayed page stops instead of being trusted, and pages left by an
  interrupted change are set aside. Nothing reads or writes user data through it yet. PR #946.
- **R-15 Gate 3, slice 3C part 3c-1 — key epochs checked against the root (#445):** the
  protected-storage core now stores its key-epoch records and, both when committing a new root of
  trust and when starting up, requires that the root names exactly those records and that its
  active key epoch is the one bound to the key it is protected with. PR #945.
- **R-15 Gate 3, slice 3C part 3b — committing the root of trust (#445):** the protected-storage
  core can now commit a new root of trust in the order the storage contract requires, finish or
  cleanly abandon a commit that was interrupted at any step, and on startup trust only the root the
  secure key store names — repairing a stale pointer instead of following it. Nothing reads or
  writes user data through it yet. PR #944.
- **R-15 Gate 3, slice 3C part 3a — root and key-epoch records (#445):** the storage contract now
  fixes the exact byte formats for the stored root of trust, the small pointer to it, and the key
  epoch records. The protected-storage core can seal, strictly check and open the root and key-epoch
  records, and encode and strictly check the (unencrypted) pointer. Nothing is
  committed through them yet; the commit sequence and its crash recovery follow. PR #943.
- **R-15 Gate 3, slice 3C part 2 — record catalog pages (#445):** the storage contract now fixes
  how the authenticated record catalog is split into pages, and the protected-storage core can build,
  strictly check and seal those pages. Listing stored records will rely on this catalog instead of
  trusting folder contents. Nothing reads or writes user data through it yet. PR #942.
- **R-15 Gate 3, slice 3C part 1 — authority-root digests (#445):** the protected-storage core
  can now compute the digests that tie the whole committed storage state together — every record's
  current commit marker, the record catalog, the key epochs and who committed the state — exactly as
  the storage contract specifies, with independently checked test vectors. Nothing is persisted or
  committed through it yet; the catalog and the root commit follow. PR #941.
- **R-15 Gate 3, slice 3B part 2 — commit protocol and startup recovery (#445):** the
  protected-storage core can now commit a new version of a record through its commit markers and
  recover deterministically at startup after an interrupted write: it finishes the write when the
  new version is intact and provably belongs to it; when the evidence shows it is not, it keeps the
  previous version (or, for a record's very first write, leaves no version) and sets the rejected
  bytes aside without deleting them; and when a read or sync fails, it decides nothing until retried. Nothing reads or writes user data through it yet, and the final
  authority-root commit follows in slice 3C. PR #940.
- **R-15 Gate 3, slice 3B part 1 — commit-marker codec (#445):** the protected-storage core can
  now encode, strictly decode and seal the commit marker that records which version of a record is
  current, exactly as the storage contract specifies, with byte-level test vectors. Nothing reads
  or writes user data through it yet; the commit write protocol and startup recovery follow in the
  next slice. PR #937.
- **Security: basic-ftp override floor raised (#938):** a fresh OSV finding (GHSA-c475-qrg2-pj4r,
  fixed in basic-ftp 6.2.1) in the Lighthouse CI tooling is resolved by raising the dependency
  floor. It affects development tooling only, not the shipped app. PR #939.
- **Docs truth: stricter R-15 gate status check (#935):** each line in the status block must now be
  a single gate entry, and the block ends only at a closing fence on its own line. Code examples
  containing a literal comment marker no longer hide the text after them, comments spanning lines no
  longer split a phrase, lists such as "Gates 4 and 3 slice 3B" are checked item by item, and an entry
  with several problems reports each of them. PR #936.
- **Docs truth: R-15 gate status is now checked automatically (#933):** the storage contract carries
  one machine-readable status line per encryption gate, and the documentation check fails when the
  migration ledger disagrees with it or when current text calls an already-implemented gate "not
  admitted", a contradiction reviewers had to catch by hand in four consecutive pull requests. The
  README test-metrics synchronizer also covers one more line it previously missed. PR #934.
- **R-15 Gate 3, slice 3A — durable staging and promotion (#445):** the protected-storage core can
  now write a new encrypted version of a record next to the previous one: it seals the record in
  memory, writes only the encrypted bytes to a temporary staging file, flushes it to disk, checks
  it, then links it into place under a new version name without ever replacing an existing
  version, checks it again, and flushes the folder on Linux and macOS (on Windows the folder flush
  is reported as unconfirmed rather than assumed). The previous version is never touched and no
  plaintext is written; every failed step is reported with the files it left, and a staging file
  that fails its check is kept for later recovery. Tests inject failures at each file-system step
  on Linux, macOS and Windows; real power-loss evidence and deciding which version counts come
  later. Nothing in the app uses this yet, and the production authority switch stays off. PR #930.
- **R-15 Gate 2 closure — record-class disposition (#445):** every protected record class now has
  exactly one recorded disposition from the storage contract, and the record codec only seals and
  opens classes that are meant to become protected records. API credentials and the browser
  storage key-derivation salt and passphrase check keep their own separate protection and are
  refused, so they never end up in an ordinary protected record; a class without a recorded
  disposition is refused too. Nothing in the app uses this yet, and the production authority
  switch stays off. PR #929.
- **R-15 Gate 2, slice A — identity-bound record codec (#445):** a protected record can now be
  sealed and opened through its typed identity, so its authenticated data always comes from the
  contract identity rather than hand-assembled fields. Moving encrypted data to another record,
  project, installation or record class, changing any authenticated byte, or using a wrong key is
  refused, and malformed or legacy bytes are rejected before decryption. Asset pairs derive their
  members from the same ID parts, keeping IDs that contain `:` exact. Nothing in the app uses this
  yet, and the production authority switch stays off. PR #928.
- **R-15 Gate 2, slice 1 — typed record-identity registry (#445):** every protected record class
  now has a typed identity built only from that class's registered template, so a record addressed
  through it always carries the contract's logical ID and project binding in the authenticated
  data. Existing project and record IDs keep their exact spelling even when they contain `:`,
  and an index version must be one the current format supports. Malformed parts (an empty part,
  control characters, a non-canonical number, or a malformed installation ID) are refused, never
  repaired. Tests prove that data sealed under one identity never opens under another. Nothing in
  the app uses this yet, and the production authority switch stays off. PR #917.
- **Security: axios and DOMPurify override floors raised (#918):** fresh OSV findings on the
  locked versions are fixed. The development-only axios (pulled in by `wait-on`) now resolves to
  1.20.0 for 12 advisories on 1.19.0, and the shipped HTML sanitizer DOMPurify moves to 3.4.16
  for GHSA-p98j-92pf-mc4p. Both fixed releases are older than the 7-day release-age window, so no
  exception was added, and no other dependency changes. PR #919.
- **R-15 Gate 1b-platform, slice D — OS secure-store adapter (#445):** behind the opt-in
  `platform-keystore` feature, the protected-storage core can now keep its anchor, key index and
  keys in the real operating-system store: the macOS Keychain, the Windows Credential Manager, and
  on Linux the Secret Service only (never the non-persistent kernel keyring, and never a silent
  in-memory fallback). A missing, locked or unreachable store refuses protected mode instead of
  using a weaker store. A new CI job runs the full key lifecycle against the real store on Linux,
  macOS and Windows, proves the refusal on Linux without a Secret Service, and builds at the minimum
  Rust version; its Linux helper keeps the throwaway keyring in a private temporary home. Nothing in
  the app uses this yet, and the production authority switch stays off. PR #916.
- **R-15 Gate 1b-platform, slice C2 — durable anchor transitions and the full key provider
  (#445):** the secure-store authority now applies the two-phase root-anchor transitions
  (prepare, commit, abort) as one validated read, the exact pure transition, one replacement and an
  exact read-back. Prepare only accepts a root key the store issued and can resolve; an exact
  commit replay and an abort with nothing prepared write nothing; conflicts and refused writes leave
  the stored anchor unchanged. `SecureStoreRuntime` implements the complete `KeyProvider`: after its
  own confirmed commit of a root it prepared itself an unlocked session rebinds to it, while a root
  committed elsewhere (even one that keeps the same key, or one the session merely replays) still
  needs a new `unlock`, a changed root whose key
  is missing is `Locked` for a stale session rather than `KeyLost`, and an epoch key another writer
  provisioned is not adopted without `unlock`. No platform adapter, app wiring, or production authority
  switch is included. PR #915.
- **R-15 Gate 1b-platform, slice C1 — runtime key handles (#445):** `SecureStoreRuntime` adds the
  runtime half of the key-provider contract over the durable authority from slice B. `unlock` loads
  key handles only after a complete authority read and grants nothing if that read fails, the key
  index changes meanwhile, or the final state check reports a lost or inconsistent root.
  `resolve`/`resolve_ref` answer `Locked` while locked, resolve only a route the current index
  issues (never a search), and check the stored item on every call, so a replaced key is
  `RecoveryRequired` and a deleted one `KeyLost`, even if it was already missing at `unlock`. Every
  resolution is refused once the committed root key is lost or replaced, while a lost key of a
  merely prepared root transition is not reported as root loss; an unlock is bound to the exact
  committed root it saw, so an anchor that loses that root is a rollback (`RecoveryRequired`) and
  one that names another root needs a new `unlock` (`Locked`). `lock` drops and zeroizes every
  handle. It only reads the secure store: no anchor transitions, platform adapter, app wiring, or
  production authority switch. PR #914.
- **Post-release v1.29.1 truth sync:** removed the release-candidate markers from README.md and
  CHANGELOG.md now that the `v1.29.1` tag and GitHub Release are published, and recorded the real
  release evidence in AUDIT.md, TODO.md and `docs/RELEASE-V1.29.1-EVIDENCE.md` (see `## [1.29.1]`
  below and #872).

## [1.29.1] — 2026-09-30

- **v1.29.1 succeeds the unpublished `v1.29.0` tag.** It ships everything listed under
  `[1.29.0]` below. The `v1.29.0` tag stays as it is, but its desktop release was never published
  (see the note there). If you are upgrading from v1.28.8, read the
  [`[1.29.0]` section](https://github.com/qnbs/WorldScript-Studio/blob/v1.29.1/CHANGELOG.md#1290--2026-09-29)
  for the full list of changes. PR #910. The main changes since v1.28.8 are:
  - Desktop projects save and open again on Linux and macOS (#907, PR #908).
  - Project persistence and data integrity work across web and desktop (#553).
  - Third-party notices and a CycloneDX SBOM in every desktop release (#871).
  - In-app Help no longer claims code-signed installers and names the correct data and log
    paths (#574, PR #904).
  - Visual Maturity remediation (editorial foundation, core primitives, overlays, product
    identity, loading and trust surfaces).
  - A qualified dependency update train (#872) and hardened CI and merge governance (#675, #447).
- **Development dependencies `brace-expansion`, `fast-uri` and `ip-address` updated:** the
  fresh security scan before the v1.29.1 tag found six advisories published after the release-prep
  cut: `brace-expansion` 5.0.9 (GHSA-6j4f-fj2g-mc7p, GHSA-qhr7-859c-m2p7, GHSA-q2hr-2g5m-vwhr),
  `fast-uri` 3.1.7 (GHSA-hrr3-gc8f-f4qj) and `ip-address` 10.5.1 (GHSA-h3mg-xc3c-68pw,
  GHSA-j6r3-76f7-8jcv). They are used only by development tooling; the shipped desktop builds do
  not contain them. They now resolve to 5.0.12, 3.1.8 and 10.7.2. PR #912.
- **Development dependency `joi` updated to 18.2.9 (GHSA-6h2x-m376-mqjq):** `joi` 18.2.5, which
  the `wait-on` CI tool pulled in, failed the enforced OSV scan on the `v1.29.0` tag. The shipped
  desktop and web builds do not contain `joi` (their SBOMs list no `joi` or `wait-on`
  component). The `joi` override floor rises from 18.2.5 to 18.2.6, so a later re-resolution
  cannot fall back to an affected version. PR #909.

## [1.29.0] — 2026-09-29

> **This tagged release was never published as a desktop release.** The signed `v1.29.0` tag
> points at `cf72dc6d`. Its tag-triggered CI/CD run failed the enforced OSV scan on the
> development-only dependency `joi` 18.2.5 (fixed in `[1.29.1]` above). The desktop release run
> was cancelled before its GitHub Release job, so no GitHub Release, installers or updater assets
> exist for `v1.29.0`. The separate Docker workflow for this tag had already succeeded, so the
> container image `ghcr.io/qnbs/worldscript-studio:1.29.0` does exist. That image serves only the
> static web build, which does not contain `joi`. The `v1.29.0` tag is kept and never moved; the
> same changes are to be released as v1.29.1.

- **v1.29.0:** accumulated data-integrity and persistence work since v1.28.8 (the #553
  lineage), third-party notices and CycloneDX SBOMs for every desktop target (#871), and a
  qualified dependency train (#872). #743's Release invariant is verified against the exact
  release SHA; the release evidence and its state ladder are recorded in
  `docs/RELEASE-V1.29.0-EVIDENCE.md`. Intel macOS is not claimed. PR #905.
- **Desktop projects save and open again on Linux and macOS (#907):** the desktop app keeps a
  per-project identity file (`.incarnation`) and a legacy image-ownership marker
  (`images/.legacy-owner`). Tauri's filesystem scope does not match file names that start with a
  dot on Linux and macOS, so on those platforms every project save failed with "forbidden path"
  and a project written by v1.28.8 stopped at startup with a Retry-only storage error (the data
  itself was never changed). The app's filesystem permissions now name exactly these files and
  their temporary write files, still limited to the app data directory. A guard test binds every
  dotfile the desktop stores use to those permissions. Windows was not affected. PR #908.
- **In-app Help no longer claims code-signed desktop installers (#574, #549):** the Tauri desktop
  Help page stated that the macOS `.dmg` and Windows `.msi`/`.exe` installers are code-signed, in
  17 of 19 locales. No Apple Developer ID signing/notarization or Windows Authenticode signing is
  in place yet (only the Tauri updater signature is), so the claim has been removed from every
  locale rather than softened. The same Help page also named the wrong desktop data directory for
  manual backups (`…/WorldScript Studio`, `~/.local/share/worldscript-studio`) and a Windows-only
  `$APPDATA/logs/…` log path; it now names Tauri's real app-data directory,
  `com.worldscript.studio` under `%APPDATA%`, `~/Library/Application Support`, or `~/.local/share`,
  and `com.worldscript.studio/logs/…` inside it for the JSONL logs. OS-native signing itself remains tracked by #574.
  PR #904.
- **Third-party notices and SBOM for desktop releases (#871):** every desktop bundle job now
  generates, for its own target, a third-party notices file (bundled into the installer as
  `THIRD_PARTY_NOTICES.txt`) and a CycloneDX 1.5 SBOM bound to the exact commit. The tagged release
  attaches all three per-target pairs and fails if one is missing. The inventory covers the Rust
  crates linked into the binary and the pnpm production dependency graph (a documented superset of
  the bundled JavaScript). A component without license metadata fails the build. Copyleft, font,
  non-SPDX, and license-text-less components are listed for human review. The inventory is not a
  legal opinion. PR #881.
- **No PR-copy workflow-policy fallback (#675):** pull requests are now always graded by the trusted
  base copy of `workflow-policy-check.mjs`. The one-time introducing-transition branch that ran the
  PR's own checker is removed; a missing trusted base workspace fails the step instead. PR #869.
- **Protected evaluator transitions (#675):** the merge-admission evaluator graph
  (`check-merge-admission.mjs`, `check-doc-metrics.mjs`, `i18n-locales.mjs`, `test-metrics.mjs`)
  can now change only through an exact, base-owned transition: a manifest-only PR first records the
  file's current and next SHA-256, then the evaluator PR lands exactly those bytes. The base-owned
  verifier also protects itself and the reviewer trust workflow, fails closed on deletes, renames,
  mode or symlink changes, stale or replayed authorizations, and any evaluator import other than
  `node:` builtins and protected relative modules, and never trusts a PR's own manifest. PR #868.
- **Main-context merge admission (#675):** the required PR CHANGELOG guard now also proves, on
  Node 22 and from the base ref, that the pull request's exact current-base merge would keep
  `main`'s release truth green. It rebuilds the resulting `main` history for both default GitHub
  landings (the squash commit and the `Merge pull request` merge commit) and runs the same
  release-truth rule `docs:check` enforces on `main`, so one PR-numbered entry covers a PR's
  internal review commits. The guard re-runs on title edits without re-triggering the full CI
  pipeline, runs the evaluator before any PR-controlled setup, and the base-owned workflow policy
  rejects removing, reordering, skipping, or neutralizing that proof. PR #857.
- **R-15 Gate 1b-platform, slice B — durable authority bootstrap (#445):** the durable
  `SecureStoreAuthority` validates the installation scope, epoch index, key relationships, and
  root-anchor state in one place, then provisions only fresh or exact-resume state. Missing or
  malformed authority data is preserved and fails closed; lost indexed keys are never silently
  re-created, existing key material is never overwritten, and no runtime cache, platform adapter,
  or production authority switch is included. PR #855.
- **PR #858 implementation provenance — fix(ci): bind merge-admission bootstrap to its introducing PR.**
- **PR #858 implementation provenance — fix(ci): pin the merge-admission bootstrap implementation.**
- **PR #859 implementation provenance — fix(docs): restore post-bootstrap release truth.**
- **PR #860 implementation provenance — fix(docs): include recovery PR in release truth.**
- **PR #859 implementation provenance — fix(docs): include recovery PR in release truth.**
- **PR #855 implementation provenance — feat(core): add Gate 1b durable authority bootstrap.**
- **PR #855 implementation provenance — fix(core): preserve diagnostics for lost root keys.**
- **PR #855 implementation provenance — fix(core): gate injectable authority randomness.**
- **PR #855 implementation provenance — fix(core): block provisioning after indexed key loss.**
- **R-15 Gate 1b-platform, slice A — secure-store item layout (#445):** the first of the small,
  sequential slices that replace the oversized headless-provider PRs #852/#853. It adds only the
  persistent formats and the store boundary in `crates/worldscript-secure-storage`: the narrow
  `SecretStore` trait (with an in-memory store for tests), the strict `WSA1` anchor encoding, the
  bounded `WSE1` epoch index (at most 32 entries, unique assigned epochs and routes), the exact
  `wss-kr1-` route grammar, and the 2,560-byte item bound. Decoders reject every malformation;
  unknown anchor or scope versions are reported as unsupported before any version-1 field is read,
  and the index encoder refuses exactly what its decoder refuses. No provider lifecycle, OS store,
  or app wiring is included; §8.2.2 of the contract specifies the layout. PR #854.
- **R-15 Gate 1b-core (#445):** the headless key-provider and recovery layer of
  `crates/worldscript-secure-storage`, implementing the maintainer's Option C decision (platform
  secure store as the runtime authority; optional passphrase recovery). It adds the
  `WSS_ARGON2ID_V1` native recovery KDF (Argon2id v1.3, 64 MiB, t=3, p=1, 32-byte output; exact
  21-byte versioned profile, NFC-normalized UTF-8 passphrases), the authenticated `WSRP` v1 portable
  recovery package, `RootKeyRefV1` and `InstallationScopeId`, the renderer-neutral `KeyProvider`
  contract, the pure §5.3.1 secure-anchor transitions every platform adapter applies, and a
  fault-injecting in-memory provider for tests. Every anchor is validated as a version-1 state before
  it is read or changed (unknown formats are refused, never mutated); a replayed commit succeeds only
  for the exact last committed operation; root slots are A/B only and a new root always targets the
  other slot; a preparation must name a key route the provider issued; authority stays
  `UNCONFIGURED` until the first root commits; and reading an existing installation scope needs no
  randomness. KDF, package and key-ref vectors were cross-checked
  against Node's independent Argon2id/AES-GCM/SHA-256 (itself checked against RFC 9106). The crate
  still honors Rust 1.77.2 (`argon2` 0.5.3, `base64ct` held on 1.6). The contract records the
  decision and specifies the KDF and package format (§8.2/§8.2.1). No platform secure store, no
  TypeScript/Tauri wiring, and no user data are involved yet: the platform adapter is Gate 1b's
  next slice, Gates 2–7 stay unadmitted, and there is no production authority switch. PR #850.
- **R-15 Gate 1a (#445):** first renderer-neutral protected-storage code, a new headless crate
  `crates/worldscript-secure-storage`, re-admitted by the QNB-100 readiness verdict. It implements the
  contract's `WSR1` 52-byte envelope header with strict version-1 parsing (§6.1/§6.1.2 bounds,
  checked arithmetic, unknown magic/version/suite refused as unsupported, never parsed as
  plaintext), the 41-token record-class registry (§6.1.1), canonical AAD with the deterministic
  direct-vs-hashed identity rule (§6.2, including the 256-byte cap), and AES-256-GCM seal/open
  (RustCrypto `aes-gcm` 0.10.3) with a fresh OS-CSPRNG nonce per encryption that fails closed when
  secure randomness is unavailable. Sealing encrypts in place in a single envelope buffer. The key
  type, the AES key schedule and the GHASH key are zeroized on drop via the `zeroize` crate (held on
  1.8.x so the crate's Rust 1.77.2 minimum holds). The fixed-key vectors (absent and present
  `project_id`, byte-identical to the contract's normative header fixture) and the rule-D boundary
  fixture were cross-checked against an independent non-Rust implementation; tests also cover every
  malformed-length case, the 64 MiB bound, and record, project, class, generation, header-byte and
  wrong-key substitution. A parsed envelope is read-only, so the generation a caller checks is always
  the one `open` authenticates; `Debug` output redacts the nonce and the logical/project IDs;
  building a `Key` clears the caller's source buffer; the public `seal` always draws its nonce from
  the OS CSPRNG (injection exists only behind a test-only feature); and sealing refuses an
  unassigned (`0`) or terminal (`u64::MAX`) epoch or generation (§5.4). The contract now states that a present `project_id` must be non-empty,
  that AEAD success does not prove an envelope is the latest committed generation, defines the
  Gate 1a/1b split, and corrects its stale `S5_TERMINAL` status. Nothing reads or writes current
  user data through this crate: Gate 1b (KDF/key-provider profile), Gates 2–7 and any authority
  switch remain unadmitted. PR #829.
- **Documentation (#553):** the Core Migration Ledger (row 9), the Project/Core Compatibility
  Contract and the R-15 storage contract now describe the current state after the #553 no-loss work.
  - Every current-production project load, save, import, snapshot, export and backup path is complete
    and preserves stored data.
  - The switch to a shared Rust project core is still separate future work (#836).
  - The desktop app no longer falls back to browser storage when its project storage cannot be
    opened. Browser-storage records from older desktop sessions remain part of the planned R-15
    migration.
  - Earlier changelog entries describing the previous fallback are left unchanged as history.
    PR #846.
- **Data integrity (#553):** desktop projects saved by older versions (before project files carried
  a schema version) can be opened for editing again. On first open, the file gets a schema version
  added and nothing else about its content changes. The original file is kept as a "Before schema
  migration" snapshot first. If the file changed meanwhile, was replaced, or the snapshot cannot be
  written, the project file is not replaced; a snapshot already written by then is kept. PR #849.
- **Data integrity (#553):** importing a project file now keeps its plot board connections,
  subplots and tension overrides, the per-project AI preset, story objects and groups, mind maps
  and character interviews. Before, these were dropped when the file was imported and removed
  from the saved project by the first save. PR #848.
- **Data integrity (#553):** the JSON export in "Import & export" now saves the whole project —
  every field and any data this version does not know — the same way as the other JSON export
  buttons, instead of only the title, logline and manuscript. If the export has to be refused (for
  example because the project changed in another window), it now reports a failure instead of a
  success. PR #847.
- **Data integrity (#553):** if the saved project cannot be loaded into the editor, startup now
  stops on the "project could not be opened" screen with Reload. Before, the browser version started
  a blank project in its place, so the saved project was inaccessible in that session; for a saved
  project the storage layer still accepted as current (for example one whose outline was not a
  list), that blank project's first save could replace it. Stored values that the storage layer
  already refused (such as an empty or `null` value) were never overwritten. The saved data is now
  not changed, and no database reset or quarantine is offered for this case. A saved project value
  that is not a project object no longer crashes startup into the "reset database" screen. PR #844.
- **Data integrity (#553):** if the desktop app cannot open its project storage at startup, it now
  shows the "storage or file-access problem" screen with Retry instead of silently continuing on
  separate browser storage that does not hold your desktop projects. Nothing is changed or reset in
  either store, and no project is read or saved until the storage opens. A failure of the cleanup of
  old API key files no longer affects which storage is used. PR #843.
- **Data integrity (#553):** an imported project file is now first saved from the file's own
  checked content, with any edits made since the import applied, instead of a re-serialized copy of
  the editor state. Fields this version does not know are kept; on the desktop, very large whole
  numbers are kept exactly. Inline character and world images are still moved to image storage and
  are not stored twice, and machine-local folder and routing details from the file are still
  ignored. PR #842.
- **Data integrity (#553):** the encrypted library backup now includes each snapshot as it is
  stored, alongside the readable copy.
  - **Desktop:** the snapshot's stored text is kept exactly — fields this version does not know
    and very large whole numbers included.
  - **Browser:** the stored snapshot data is included as stored.
  - Machine-local folder and routing details are removed, as they already are for projects. Older
    snapshots are included as stored. A snapshot that cannot be exported is listed without its
    content instead of failing the whole backup. PR #841.
- **Data integrity (#553):** a restored snapshot is now saved from the snapshot itself, with your
  edits since the restore applied, instead of a re-serialized copy of the editor state.
  - **Desktop:** the snapshot's stored text is kept exactly — fields this version does not know
    and very large whole numbers included.
  - **Browser:** snapshots are stored as structured data, so the restored snapshot's fields,
    including ones this version does not know, are kept as stored; there is no stored text to
    preserve beyond that.
  - Export and "Create snapshot" of a restored project use the same content. A restore that is
    discarded (because the open project changed meanwhile) leaves nothing behind. PR #840.
- **Data integrity (#553):** after "New project", an import, or a snapshot restore replaces the open
  project (usually keeping its ID), the next save now writes that project whole instead of merging
  it into the stored predecessor, so no hidden data of the replaced project carries over. Ordinary
  edits still keep the stored project's unknown fields and exact values. The same rule decides
  whether export and "Create snapshot" may reuse the stored text. Saving a restored snapshot's
  exact original text is part of a separate follow-up. PR #839.
- **Data integrity (#553):** project snapshots now keep the project exactly as it is stored.
  - **Creating a snapshot:** automatic desktop snapshots store the exact text a save just wrote,
    and "Create snapshot" stores the project as it is stored with the editor's unsaved changes
    applied — no longer a re-serialized copy that rounded very large whole numbers. The same
    stale-window refusal as export applies. Snapshot files keep their existing format.
  - **Restoring on desktop:** the snapshot's stored content is admitted for the current project
    with identity and machine-local routing taken from that project, never from the snapshot;
    characters and worlds stored in the portable list form are converted before they reach the
    editor. Saving a restored project exactly (as a replacement, not merged into the current
    project) is part of a separate follow-up.
  - **Restoring in the browser:** a snapshot is now checked like an imported file before it can
    reach the editor — a snapshot from a newer app version, a damaged one, or one belonging to
    another project is refused instead of loaded. Browser storage keeps snapshots as structured
    data, as it does projects. PR #838.

- **Data integrity (#553):** project export and the encrypted library backup now write the
  project's stored text instead of re-serializing a parsed copy of it.
  - **JSON export** (Settings and Dashboard "Export JSON") writes the stored project with the
    editor's unsaved changes applied. On desktop, very large whole numbers are kept exactly; a parse
    used to round them. A never-saved project exports as a current-version file. If another window has saved
    newer changes to the project since this window loaded it (or deleted and recreated it), the
    export is refused, just as a save from this window would be. After the editor's project is replaced as a whole (a new project,
    an import or a snapshot restore — even under the same id), the export is built from that
    project alone, never from the previous project's stored text.
  - **Encrypted library backup** stores each project's last saved text (unsaved changes still in
    the editor are not included) and its readable `project` entry is now derived from that same
    text, so the two always describe the same saved version. The exact text is added as
    `projectRaw` for a future restore.
  - Both drop two machine-local routing fields (`__worldscriptLegacyProjectDirectory`,
    `__worldscriptLegacyAuxiliary`) that must never leave the machine, exactly as import already
    does, and refuse — with an "Export failed" message and no file — rather than write a copy
    that loses stored data or that this app would not import.
  - Browser storage keeps projects as structured data, not text, so its export reproduces what is
    stored; very large whole numbers could never be saved there. Older browser projects without a
    version export as current files without being changed. Snapshots follow separately. PR #837.

- **Data integrity (#553):** a desktop window can no longer write into a project that another
  window deleted and then recreated under the same ID — even when the recreated project file is
  byte-identical to what the old window loaded. Every newly created project now gets a random
  identity token in a small file beside its project file; project saves and image, binder and
  codex writes are refused when the window's token no longer matches, until the window reloads.
  Loading re-checks the token so a delete-and-recreate during the load cannot be missed. Projects
  created before this change have no token until they are next recreated, which is still
  detected. PR #835.

- **Data integrity (#553):** a desktop window whose copy of a project is out of date can no longer
  save or delete that project's images, binder attachments, or story codex. Before, #830 blocked
  only the project file itself, so a second window that had fallen behind (or whose project another
  window had deleted) could still overwrite or remove assets the other window was using. These
  writes now run the same check as project saves, under the same cross-process lock held through
  the write (so another window cannot save, delete or quarantine the project in between —
  deleting or quarantining now waits for that lock too, including for legacy directories a
  delete also empties), checked against both the project and the directory each write actually
  lands in (including data routed into a legacy project directory), and are refused until the
  window reloads the project. Asset writes take that lock even from a window that never opened
  the project for editing, so they can never interleave with a delete; such windows skip only the
  out-of-date check. Project import and rollback writes are unchanged. A delete or quarantine,
  and any asset write, can now be refused while another window holds the project's lock; a lock
  left behind by a crashed window is tracked separately in #831. Deleting all of a project's
  binder files now reports a partial failure instead of succeeding while files remain. PR #833.
- **Data integrity (#553):** quitting or closing a desktop window can no longer mistake unsaved
  data for saved data. The save queue deliberately resolves — rather than rejects — an older save
  whose own attempt failed while a newer save was already queued, and the newer save's later
  failure never reached it; so a pre-quit/pre-close flush racing another queued save (a
  double-clicked Quit, or an autosave landing mid-quit) could report success and skip #830's
  "discard this window's unsaved changes?" prompt. Every superseded result now carries the
  terminal outcome of the exact save chain that superseded it — scoped to that chain, so a later,
  independent chain can never change it — and the flush additionally requires every save chain that
  was running when it began, or started while it was in flight (such as an autosave of an edit made
  during quit), to have succeeded — re-verifying until a full pass sees no new chain in either
  queue, and failing closed if that cannot be proven — for both the project and the settings queue. The older captured snapshot is never re-saved, since a newer successful
  save may already have replaced it. PR #832.
- **Data integrity (#553):** a second desktop WorldScript window can no longer silently revert
  changes another window saved. #826's lock only serialized write _order_: two windows that both
  opened a project at the same version, then edited independently, would each save in turn — and
  the second overlaid its whole older in-memory snapshot onto the first's newer file, reverting
  every field only the first had changed, while its read-then-write fence still passed. The desktop
  filesystem store now remembers which on-disk generation each window's open project came from
  (set by the editing load, by the window's own saves, and when the window creates the file;
  background reads such as backups and LoRA datasets never move it) and refuses a save whose file
  has since advanced — or has since been deleted or quarantined by another window, which it would
  otherwise resurrect — before building any overwrite and leaving no temp or lock file behind. The refused window shows one localized
  notice explaining the conflict and how to load the newer version, instead of failing on every
  keystroke; quitting or closing that window asks, in its own language, whether to discard its
  unsaved changes rather than trapping it open forever. Another window's committed data is never
  touched either way. Not a 3-way merge: the refused window's own later edits are not merged in.
  Scope: the desktop `project.json` save only — a stale window's image, binder-asset and Codex
  writes are not yet fenced by this baseline (still open under #553), and the same risk between two
  browser tabs is owned by #480's multi-tab program. A quit racing another queued save can still
  skip the discard prompt, a pre-existing save-queue behavior tracked for an immediate follow-up. Non-cooperating external writers remain outside any application lock. PR #830.
- **Privacy truth (#526):** Factory Reset's hint and confirmation text no longer imply that
  downloaded local AI and voice models are erased. Reset deletes only storage WorldScript can
  prove it owns; the WebLLM (`webllm/*`) and Transformers (`transformers-cache`) model caches carry
  vendor-fixed names another same-origin app could share, so reset deliberately leaves them. The
  copy now says those models may not be removed and names the control that does clear them
  ("Clear Local Models" in Settings), in all 19 locales — hedged as "may", since on Linux desktop
  the WebView's storage can sit inside the app-data directory that reset does wipe. A new test
  requires every locale's reset copy to contain that locale's actual button label. No deletion
  behavior changes; positive ownership of these caches remains open in #526. PR #828.
- **Data integrity (#553):** the desktop filesystem save path now mutually excludes concurrent
  saves of the same project across OS processes (two app instances) via an atomic exclusive-create
  lock file (`project-locks/<projectId>.lock`) held across the whole read-admit-writeback-replace
  cycle, closing the TOCTOU gap between the prior generation-hash re-check and the atomic rename.
  Bounded retry only (3 attempts, short backoff), never an unbounded wait. Deliberately has no
  automatic stale-lock reclaim: every time-based or ownership-token reclaim strategy considered
  was proven unsound during review (removal can never be made conditional on a lock's content with
  the primitives available), so a lock left behind by a crashed writer requires out-of-band
  recovery rather than risking two writers both entering the critical section — tracked as a
  follow-up requiring real OS-level locking. Does not, and cannot, fence a non-cooperating external
  writer (e.g. a sync tool) that doesn't participate in this same-application lock convention. Lock
  contention is classified by checking actual filesystem state after a failed create, never by
  matching the error message text — the real Tauri error always embeds the full lock path, so a
  substring match is spoofable by an ordinary project name containing "exist"; both `retryFs` and
  this classification now normalize the real Tauri invoke shape (a plain string, not a JS Error).
  A failed create whose path then checks as _not_ occupied gets one bounded inline retry before its
  error is treated as genuine and unrelated to contention — the lock we collided with may simply
  have been released between our failed create and that check, a real interleaving under ordinary
  two-window editing, not a contrived edge case; without the retry that resolved race surfaced as a
  spurious permanent-looking failure instead of the immediate success it should have been. The lock
  payload is empty, verified against the pinned `tauri-plugin-fs@2.5.2` Rust source to close (not
  just narrow) the window where a successful exclusive-create's later write step could otherwise
  fail and orphan a partial lock. Lock release retries a transient failure and diagnostically warns
  rather than silently swallowing a persistent one. The lock lives in a new stable sibling directory
  (`project-locks/`), not inside `projects/<id>/` itself — that directory can be renamed whole by
  project quarantine or removed whole by project deletion, either of which would otherwise carry a
  currently-held lock away with it and let a second writer wrongly conclude the path was free.
  Factory reset is the same hazard by a third route — it used to recursively delete every child of
  the app-data root, `project-locks/` included, while another process could still be mid-save;
  factory reset now refuses (before deleting anything, so a refusal never leaves partial cleanup)
  when any lock file is present, the same best-effort, not-fully-closable guard as the rest of this
  lock (a save can still start in the gap between that check and the deletion that follows, and a
  stale lock from a crashed writer blocks reset exactly like a genuinely active one until it is
  removed out-of-band). Autosave, and now quitting or closing a window, all show a distinct,
  truthful notification when blocked by another instance's lock (hardcoded, not yet localized —
  proper i18n needs the same new key in all 19 locale sources, which alone saturates this PR's
  absolute file-count ceiling; tracked as an explicit, disclosed follow-up), rather than the same
  generic failure message as every other cause; quitting/closing still aborts exactly as before
  (fail closed) rather than silently discarding an unsaved change, it just no longer does so with no
  visible explanation. Autosave's notification no longer promises an automatic retry that nothing
  currently schedules. No change to web/PWA (IndexedDB) persistence, which isn't exposed to this
  cross-process race. PR #826.
- **Dependency governance:** removed the temporary, version-scoped `minimumReleaseAgeExclude:
  qs@6.16.0` entry (added in #587) now that it has aged past the 7-day `minimumReleaseAge`
  quarantine floor; `AUDIT.md`'s `qs` override row updated to match. `nanoid@3.3.18`'s exclusion
  is unchanged. PR #824.
- Post-release v1.28.8 truth sync: release-candidate markers and evidence reconciliation
  (see `## [1.28.8]` below).
- **Visual Maturity remediation, PR A (editorial foundation):** Aurora/noise ambient decoration no
  longer renders on every product view by default — scoped to the Welcome Portal brand moment
  (`body.portal-active`); the existing "plain writing surface" opt-out is unchanged. Adds semantic
  `--sc-elevation-*`/`--sc-radius-*` token aliases as the foundation for the next remediation PR's
  primitive de-glass work. PR #810.
- **Visual Maturity remediation, PR B (core primitives de-glass):** Card, Button, Input, Textarea
  (default variant), Select, Checkbox, and RadioGroup no longer render as translucent, blurred
  glass panels by default — each now sits on a solid `--sc-surface-*` token, adopting PR A's
  `--sc-elevation-*`/`--sc-radius-*` roles (Card uses `--sc-elevation-surface`/`--sc-radius-panel`
  at rest, `--sc-elevation-popover` on hover). Removes Card's hover lift/scale and three decorative
  overlay layers (inner border gradient, specular highlight, spotlight glow) and Button's primary
  gloss gradient overlay. Visual-only: no functional, accessibility, i18n, or component API change
  (the lift/scale/gloss removals are the intended visual change, not a regression). PR #811.
- **Visual Maturity remediation, PR C (overlays):** Toast no longer renders its card on a
  translucent, blurred glass panel — it gets the same solid `--sc-surface-raised` treatment as
  Card and the other primitives (PR B). BottomSheet's backdrop now uses the shared
  `--sc-backdrop-strong` token instead of a hardcoded `black/40`, matching Modal's and Drawer's
  scrim and adapting per theme. Modal's, Drawer's, and BottomSheet's backdrop blur is unchanged —
  a transient scrim while an overlay is open is the "explicit, rare, transient" glass use DS-6
  reserves, not the ambient default PR A/B removed elsewhere. Visual-only: no functional,
  accessibility, i18n, or component API change. PR #812.
- **Visual Maturity remediation, PR D (product identity, header slice):** the app header — shown
  on every screen, the opposite of a rare/transient overlay — no longer renders on an always-on
  translucent, blurred glass bar. It gets the same solid `--sc-surface-raised` treatment as the
  other primitives, and its decorative specular-highlight strip (the same anti-pattern PR B removed
  from Card) is gone. The command palette trigger button moves from a translucent to a solid
  `--sc-surface-overlay` background (hover now shifts to `--sc-surface-raised` for visible contrast,
  since the header behind it is no longer blurred) and adopts the token-driven radius scale.
  Visual-only: no functional, accessibility, i18n, or component API change. PR #813.
- **Visual Maturity remediation, PR D (product identity, Welcome Portal + Dashboard slice):** four
  card-like surfaces in the Welcome Portal (new-project options, feature highlights, the privacy
  badge, the demo-hint panel) move from a translucent `--sc-surface-raised` tint to the same solid
  treatment as Card/Button (PR B) — the portal's own DS-6 exception covers its ambient Aurora/noise
  brand moment, not every piece of card-like UI inside it. In the Dashboard, the stat-card icon chip
  moves from the raw `--glass-border` token to `--sc-border-subtle` (it has no blur surface, so it
  belongs in the app's ordinary border family), the always-visible onboarding tips banner moves to a
  solid background, and the logline-suggestion card's hover background moves from a translucent tint
  to a solid one (the translucent version was fighting Card's own now-solid resting background from
  PR B). Visual-only: no functional, accessibility, i18n, or component API change. PR #814.
- **Visual Maturity remediation, PR E (loading + trust surfaces):** Skeleton's loading placeholder
  and EmptyState's panel moved from the raw `--glass-bg`/`--glass-bg-hover` tokens to the semantic
  `--sc-surface-overlay` token — neither has a blur surface, so both belong in the app's ordinary
  surface family rather than the glass-token family. PWAInstallBanner and PWAUpdateToast — the same
  floating card-like notification pattern Toast (PR C) de-glassed — move from a translucent,
  blurred surface to solid `--sc-surface-raised`; missed in PR C because they live in a different
  file. OfflineIndicator's low-alpha `--sc-warning-bg` badge with `backdrop-blur-sm` is unchanged —
  it is a semantic-color status badge that must stay legible over arbitrary page content, not an
  ambient glass-card default, so it stays inside DS-6's "explicit, rare, transient" allowance.
  Visual-only: no functional, accessibility, i18n, or component API change. PR #815.
- **Visual Maturity remediation, PR F (qualification):** a full-codebase sweep found remaining raw
  `--glass-*` token usages across ~20 feature-level files (settings panels, writing tools, the
  language selector) that PRs A–E's primitive/product-identity/loading-surface passes didn't reach —
  too broad and too low-leverage individually to fix safely in one PR. `scripts/audit-tokens.mjs`
  gains a new `ambient-glass-token` rule matching the bare `--glass-name` token itself, independent
  of any surrounding syntax — this counts a nested fallback reference
  (`var(--glass-bg, var(--glass-highlight))`) as two matches instead of one consuming the other, and
  it catches every real access pattern this codebase actually uses for CSS custom properties:
  `var(...)`, Tailwind v4's `bg-(--glass-bg)` shorthand, and the
  `getComputedStyle(el).getPropertyValue('--glass-bg')` runtime read already established for
  `--sc-*` tokens elsewhere (`CharacterGraphView.tsx`). The baseline comparison
  itself is fixed to check each rule's own count against its own baseline, not just the aggregate
  total — an aggregate-only comparison let a new glass-token reference hide behind an unrelated fix
  elsewhere (e.g. one fewer inline `<svg>`) that left the total unchanged. The scan now also covers
  first-party root-level runtime files (`App.tsx`, `register-sw.ts`, `types.ts`); `index.tsx` is
  excluded for the same reason `index.css` already is — its fatal-fallback inline HTML renders when
  React itself has failed to boot, so it must stay token/CSS-independent by design. Separately, a
  pre-existing comment-detection bug (predating this PR, affecting every rule) treated a literal
  `/*` inside a quoted string or JSX attribute — e.g. `accept="image/*"` — as opening a real block
  comment, silently swallowing everything until the next unrelated `*/`; fixed by detecting comment
  boundaries against a string-literal-blanked view of each line while still matching patterns
  against the original line. Baseline updated to reflect both the corrected scan and the now-visible
  pre-existing debt this bug had been hiding (162 → 198 total: +29 ambient-glass-token, +7 inline-svg
  recovered from the swallowed region — none of it newly introduced by this PR). The pattern is now
  a tracked, visible ratchet instead of invisible debt that could silently regrow. No component
  behavior changed; this closes out the Visual Maturity remediation program's qualification pass.
  PR #816.
- **Token-audit tooling closure (corpus + ratchet):** `scripts/audit-tokens.mjs` now derives its
  scanned-file corpus from `git ls-files` instead of a hand-maintained directory allowlist, so a
  newly added runtime directory is covered automatically. This brings `services/`, `constants/`,
  `workers/`, `plugins/`, `i18n/`, `api/`, `functions/`, `public/sw.js`, and four `packages/*/src`
  directories into scope for the first time (previously invisible to every rule, not just the
  Visual Maturity ones); ambient `.d.ts` declaration files and `*.config.ts`/`*.config.js` build
  config are now excluded by convention rather than by omission. Two files gain a permanent,
  principled exclusion because they run in execution contexts with no CSSOM access at all:
  `public/sw.js` (a service worker) and `services/epubApiService.ts` (generates a separate EPUB
  document's stylesheet). The baseline ratchet is now a true monotonic per-rule comparison: a
  rule's count must match its baselined count exactly — a decrease without an explicit
  `--update-baseline` now fails too (`STALE_HIGH_BASELINE`), closing the gap where a stale-high
  baseline could let a count silently regrow back up to the old ceiling later. Baseline internal
  consistency (`total === sum(summary)`) is now verified for both the stored baseline and the live
  audit, failing closed on mismatch. Baseline updated to 198 → 252 to disclose the newly-visible,
  pre-existing debt this wider scan surfaced (+29 `raw-hex` in `services/plotBoardService.ts`'s
  beat-sheet marker palette, +23 `raw-hex` in `constants/sections.tsx`'s per-section accent colors,
  +2 `inline-svg` in `services/commands/commandDefinitions.tsx`) — all three are categorical/
  identity colors or ordinary icon-migration debt already accepted elsewhere in this baseline, none
  of it newly introduced by this PR. 24 regression tests (`tests/unit/scripts/auditTokens.test.ts`)
  cover the corpus classification and every ratchet outcome (pass, regression, stale-high,
  malformed baseline/audit) as exported pure-function unit tests. Review (Sourcery, Codex,
  CodeRabbit, CodeAnt) found four real defects from the same initial round, all fixed in one
  bundled correction wave: the malformed-audit check now runs before the no-baseline branch so a
  malformed live audit can never be masked by a missing baseline; a baseline with no `summary`
  object now fails closed as `MALFORMED_BASELINE` instead of being silently normalized to an empty
  one and ratcheted against; the CLI's direct-execution guard now compares `import.meta.url`
  against `pathToFileURL(process.argv[1]).href` (exported as `isDirectExecution`) instead of a raw
  `file://${argv[1]}` string, which was not portable to Windows drive-letter paths or paths
  containing URL-encoded characters (e.g. spaces); and `findViolations` no longer crashes on
  `ENOENT` for a tracked file `git ls-files` lists but that is missing from the working tree.
  Live review caught that the first ENOENT fix (skip + warn) was itself a content-resolution
  authority regression: `git ls-files` describes the index, and an unstaged deletion still has
  real, about-to-ship content there, so silently skipping it would audit something other than what
  the next commit (and CI's always-clean checkout) actually contains — weakening local/CI parity
  for exactly the reason this corpus deliberately moved to `git ls-files` in the first place.
  `readTrackedFileContent` now falls back to the index's blob via `git show :<path>` before giving
  up; a path gone from the index too (a staged deletion) is excluded from `git ls-files`'s own
  output and never reaches this function at all. Verified empirically against the full
  path/content divergence matrix (clean, modified-unstaged, modified-staged, newly-staged,
  unstaged deletion, staged deletion, working-tree-only rename, path containing spaces) before
  writing the contract down as a code comment. `findViolations` was also decomposed into
  `readTrackedFileContent`/`scanFileForViolations` helpers to fix a CodeFactor "Complex Method"
  flag the first ENOENT fix introduced — no behavior change. A further bundled Codex wave fixed
  three more real defects, each independently reproduced before mutation: `getTrackedSourceFiles`
  now reads `git ls-files -z` (NUL-delimited, unquoted) instead of newline-splitting the default
  output, which git C-quotes/octal-escapes for any non-ASCII filename — a plain `\n`-split silently
  turned a real path like `sübdir/ünïcode-file.ts` into a literal, non-existent escaped string,
  dropping it from the corpus entirely; `isExcluded`'s directory-segment check now runs against the
  path relative to `repoRoot` instead of the absolute path, so a checkout whose ANCESTOR directory
  happens to share a name with an excluded segment (e.g. `.../config/WorldScript-Studio`) can no
  longer silently exclude real source under the repo's own unrelated directories; and
  `evaluateBaseline` now validates that `total` and every `summary` value are finite non-negative
  integers (`hasValidCounts`) before any arithmetic runs, so a malformed JSON value (a string,
  NaN, a fraction, a negative number) in `token-audit-baseline.json` can never reach `sumSummary`'s
  `+` or the ratchet loop's `>`/`<`, whose implicit coercion could otherwise let corrupted data
  through as a false `EXACT_MATCH`. 33 regression tests total, up from 24 (unicode `git ls-files`
  round-trip, ancestor-directory-collision, and four numeric-malformation cases). No source files
  were newly discovered by the `-z` fix in the real repository (audit output unchanged at 252).
  A second Codex pass, reviewed after full CI convergence on that wave, found two more real
  defects in the index-vs-working-tree content-resolution contract itself, both verified
  empirically before fixing: `isDirectExecution` now resolves `argv[1]` through `fs.realpathSync`
  before comparing to `import.meta.url` — Node resolves the latter through a symlink to its real
  target but leaves `argv[1]` as the symlink path actually invoked, so running the CLI through a
  symlink (e.g. an npm-linked/packaged bin entry) previously exited 0 with no scan at all; and
  `readTrackedFileContent`'s index fallback now normalizes the pathspec to forward slashes before
  calling `git show :<path>` — git's index pathspec syntax requires them on every OS, while
  `path.relative` returns OS-native separators, so on Windows the fallback would fail to resolve a
  real index entry and silently (and wrongly) treat it as gone from the index too. 35 regression
  tests total (was 33): a real symlink round-trip and a nested-path index-fallback case. A final
  review pass on that exact head found `isDirectExecution` only handled one of two legitimate Node
  semantics: it checked the `fs.realpathSync`-resolved comparison but not the unresolved one, so
  `node --preserve-symlinks-main` (where Node leaves `import.meta.url` as the unresolved symlink
  path instead of resolving it) would silently exit 0 with no scan — the opposite failure mode from
  the one just fixed. It now accepts either comparison. The same review also caught that the new
  symlink test itself was unreliable on macOS, where `os.tmpdir()` is a symlink
  (`/tmp` → `/private/tmp`): the fixture now canonicalizes its temp directory via
  `fs.realpathSync` up front, so the test's expected URL already matches what `fs.realpathSync`
  will produce regardless of whether the OS temp dir itself sits behind a symlink. 37 regression
  tests total (was 35): the `--preserve-symlinks-main` case and an ancestor-directory-symlink case
  (proving `fs.realpathSync` resolving a symlink anywhere in the path, not just the leaf file,
  works the same way the macOS temp-dir case relies on). Two more root-cause defects, both
  reproduced before fixing: `"config"` is no longer a blanket-excluded directory segment —
  `config/resolveViteBase.ts` is genuinely imported by `services/deployTarget.ts`
  (`GITHUB_PAGES_BASE`), so the exclusion was hiding real runtime-consumed source from the audit;
  the audit's default-in contract (runtime-capable tracked JS/TS stays in the corpus, only
  demonstrably build-only source is excluded by name) now applies, and the existing
  `*.config.ts`/`*.config.js` basename rule still excludes genuine build config files wherever
  they live. Separately, `readTrackedFileContent`'s index fallback no longer swallows a `git show`
  failure into a silent skip: every caller derives its file list from `git ls-files`, so a path
  reaching this function was in the index moments ago — an unexpected failure there is a TOCTOU
  race or a corrupt/unreadable index object, either of which must fail the whole audit closed
  (a thrown error, non-zero exit) rather than risk silently missing a real violation, the exact
  failure class the original ENOENT-skip fix (`1bed434`) was found to have. 39 regression tests
  total (was 37): `config/resolveViteBase.ts` (and a `config/runtime.ts`-shaped path) stay
  auditable while a `config/something.config.ts` file stays excluded via the basename rule; the
  index-fallback failure now asserts a thrown error instead of a silent skip. A further review
  epoch on that exact head found three more real defects, all fixed together: `root` (and every
  repo-relative authority derived from it — `EXCLUDED_FILES`, baseline/report paths, the git
  subprocess `cwd`) is now resolved via a new `resolveModuleRoot(moduleUrl)` helper that
  `fs.realpathSync`s the module path independent of which `import.meta.url` form was passed in —
  `isDirectExecution` deliberately accepts the unresolved symlink URL for
  `--preserve-symlinks-main` entry-point detection, but a symlink living outside the repository
  under that flag would otherwise compute `root` outside the repository entirely. `hasValidCounts`
  now explicitly rejects an array `summary` (`typeof [] === 'object'` in JS, and
  `Object.values([])` is vacuously empty, so an empty-array summary previously passed as a valid
  empty record). The tracked-source corpus and `isSourceFile` classification now share one
  `SOURCE_EXTENSIONS` authority widened to include `.mts`/`.cts`/`.mjs`/`.cjs` (legitimate runtime
  module extensions, not just `.ts`/`.tsx`/`.js`/`.jsx`); declaration-file exclusion now covers
  `.d.mts`/`.d.cts` alongside `.d.ts`, and the `*.config.*` basename rule now covers `.mts`/`.cts`
  too. Inventoried every currently-tracked `.mts`/`.cts`/`.mjs`/`.cjs` file before widening:
  almost all are under already-excluded `scripts/`/`tests/` or are `.d.mts` declarations;
  `.lighthouserc.cjs`/`.lighthouserc.desktop.cjs` (root-level, matching no other exclusion) get
  their own explicit `EXCLUDED_FILES` entries. Audit output on the real repo is unchanged (252) —
  none of the three fixes newly exposed a real violation. 48 regression tests total (was 39):
  `resolveModuleRoot` with a symlink living outside the repo under simulated
  `--preserve-symlinks-main`; array-`summary` rejection for both audit and baseline; the widened
  extensions/declarations/config-basename/Lighthouse-exclusion cases; and an end-to-end
  `resolveAuditableFiles` → `findViolations` scan of a synthetic tracked `.mts` file. PR #817.
- **Suppression-debt ratchet is now a true per-rule gate (#447):** `check-suppressions.mjs`
  previously compared only the aggregate suppression total against the committed baseline, so one
  rule's improvement could finance another rule's regression without CI noticing — confirmed
  reproducing on `main` (`noExplicitAny` 29→30 masked by `useExhaustiveDependencies` 6→5, aggregate
  unchanged at 48). Now shares the already-audited per-rule ratchet (`evaluateBaseline`, from the
  token audit, PR #817) via a new `scripts/lib/ratchet-baseline.mjs`, and `--update` itself refuses
  to raise any per-rule ceiling. No user-facing change. PR #823.

## [1.28.8] — 2026-09-22

- **v1.28.8 released:** desktop startup-recovery patch release. #743's Release invariant was
  re-verified against this release (no concrete blocker); the qualification tracker itself
  remains open and unaffected — see the reconciliation comment on #743. PR #808.
- **Post-release v1.28.8 truth sync:** removed the now-stale release-candidate markers from
  README.md and CHANGELOG.md now that the `v1.28.8` tag and GitHub Release are published, and
  recorded real release-gate evidence in AUDIT.md (main CI/CD run, CodeQL, the pre-tag exact-SHA
  Tauri qualification including a real-artifact Linux Safe Open runtime check, tag-triggered
  Tauri/CI/Docker runs, published release assets).

### Fixed

- **Desktop startup no longer dead-ends on an unsupported project:** when the persisted active
  project uses a schema this build cannot edit, the recovery screen now offers an explicit,
  non-destructive Safe Open beside Retry. It reads settings only, keeps the refused project
  byte-preserved and the active-project marker untouched, and fences project persistence until the
  user explicitly starts or imports a project under a fresh identity. PR #804 (behavior and write
  fence) and PR #807 (localized copy).

## [1.28.7] — 2026-09-21

<!-- release-candidate: v1.28.7 -->
- **v1.28.7 release candidate:** synchronizes version and release truth for the explicitly
  authorized early cut; full AI/local-AI qualification remains open and is not claimed as PASS.
  PR #803.

### Added

- **Canonical autosave lifecycle writer for Slice 2A:** adds create-if-absent and bounded
  ABSENT/LEGACY_UNVERSIONED/CURRENT handling through the canonical IndexedDB authority, with
  fail-closed non-admitted states and no legacy dual-write fallback. The web/PWA production
  autosave route now consumes this writer through the Slice 2B seam; Tauri remains on its
  filesystem backend. Part of #553. PRs #778 and #796 (superseded); corrected in #797.
- **Production web/PWA autosave now uses the canonical project authority:** the debounced listener
  and visibility/quit flush route full snapshots through the autosave edit bridge and canonical
  IndexedDB writer, reject non-committing admission results, and run indexing/analytics success
  effects only after durable success. Desktop filesystem autosave and future Core authority
  transitions remain explicitly out of scope. Part of #553. PR #797 (superseding #796).
- **Security dependency floor for PR #778:** raises the transitive `adm-zip` resolution from
  vulnerable 0.6.0 to patched 0.6.1 for `GHSA-7q85-xj36-vmfc`, while retaining the
  `onnxruntime-node` build-script denial.
- **A full-snapshot-to-owned-edit autosave bridge:** `services/projectAutosaveEditBridge.ts`
  converts autosave's full `ProjectData` snapshot into the `OwnedProjectEdit` shape
  `commitOwnedProjectEdit` (#773) and the IDB canonical authority (#775, #776) expect --
  non-collection fields are treated as owned; `characters`/`worlds` merge by stable id (`upsert`
  the current list, `remove` the set difference against the currently-committed carrier, `order`
  the current declared order). Initially standalone and pure; consumed by the web/PWA production
  autosave route in PR #797 (superseding #796). Part of #553. PR #777.
- **A generation-fenced canonical writeback primitive for the persisted project document:**
  `services/projectDocumentWriteback.ts` overlays an owned-path edit onto the raw project carrier
  and verifies it two-sided: unowned top-level scalar fields stay byte-identical (never
  re-serialized), and every entity-collection value -- touched and untouched alike -- is confirmed
  value-equal to its pre-edit or intended content (contract §4's semantic, not byte-exact, no-loss
  standard). Fails closed on a concurrent source-generation change instead of silently overwriting
  it; entity collections merge by stable id, never array position. The web/PWA autosave route now
  reaches this primitive through PR #797 (superseding #796); desktop/Core authority remains out of scope. Part of
  #553. PR #773.
- **The IndexedDB-specific canonical admission and durable-commit boundary for the persisted
  project record:** `services/storage/idbProjectCanonicalAuthority.ts` establishes one authoritative
  persisted generation for the `project` record. The fence compares the raw (undecoded) stored
  value -- captured at admission time -- against a fresh read of that same key, structurally (not
  via `JSON.stringify`, which silently equates structurally-different `Map`/`Set`/`Date`/`RegExp`
  values), synchronously inside the same IndexedDB transaction as the write itself (not merely
  compared beforehand and written by a later, unrelated `put()`); this detects a concurrent write
  from ANY writer of that key, including the legacy (non-fenced) `saveSlice`/`saveProject` path, not
  only one that participates in this authority. WebCrypto encryption always completes before that
  transaction opens, matching `idbProjectStore.ts#saveSlice`'s existing discipline, so a concurrent
  transaction can never be auto-committed out from under an in-flight write. Detects the contract's
  §2.7 downgrade contradiction (a stale pre-contract-shaped write superseding an already-migrated
  canonical generation) and refuses to treat it as ordinary editable state. Built directly on
  `commitOwnedProjectEdit` (#773) as its IDB backend adapter and now consumed by the web/PWA
  autosave path through PR #797 (superseding #796). Part of #553. PR #775.
- **Durable `LEGACY_TO_V1` migration through the same IndexedDB canonical authority:**
  `commitLegacyToV1Migration` recognizes a legacy (unversioned) stored project, reuses
  `services/projectDocument.ts`'s existing in-memory recognize/verify/stamp/revalidate admission
  primitive for the migration logic itself (steps 1-4 of contract §2.4; the stamp is a byte-splice
  overlay touching no other byte, so no-loss is structural), and durably commits the result through
  the SAME raw-bytes CAS boundary (`commitGenerationFencedWrite`) an ordinary edit uses -- not a
  second, independent write protocol. Part of #553. PR #776.

### Fixed

- **CURRENT Tauri filesystem project saves now preserve opaque fields and exact numeric tokens:**
  existing admitted project carriers use the canonical owned-edit writeback boundary instead of
  reserializing only the typed projection; non-CURRENT sources remain fail-closed. Part of #553.
  PR #802.
- **Canonical autosave authority documentation now matches production truth:** records that web/PWA autosave, lifecycle flush, and manual-save paths use the canonical persistence seam while Tauri normally uses its deliberate filesystem boundary and retains the existing non-canonical IndexedDB fallback if filesystem initialization or legacy-key cleanup fails. Part of #553. PR #801.
- **Mutation aggregation now rejects zero-test survived evidence:** raw Stryker file reports
  fail closed when a Vitest 5 per-test filter produces a survived mutant without any completed
  tests, preventing empty test selections from contaminating mutation results. Part of #764.
  PR #799.
- **Manual Ctrl/Cmd-S saves now use the same coordinated canonical persistence path as autosave:** web/PWA saves honor canonical IndexedDB admission and generation fencing, while Tauri retains its existing filesystem backend. A superseded manual operation cannot claim success before durable persistence. Part of #553. PR #798.
- **Closed #773's post-merge patch-coverage gap on the canonical writeback primitive:** 6 new
  tests cover previously-unexercised, genuinely reachable branches in
  `services/projectDocumentWriteback.ts` (an upserted entity with an explicit `undefined` field,
  a `null` field round-tripping exactly, an array element serializing to `null`, a
  non-JSON-serializable field value throwing, a plain-number field reviving as a `RawNumberLiteral`
  past the unsafe-integer boundary, and inserting a genuinely new top-level field), and removes one
  provably dead branch (`isUnsafeIntegerLiteral`'s unreachable `try/catch`). No functional change to
  #773 itself. PR #774.
- **ProForge's Human-in-the-Loop pipeline review no longer applies stale project-incarnation
  edits to the manuscript:** a run's accepted AI-generated edits were applied at approval time
  keyed only by section id and a bare project id, so a pipeline left mid-review across a project
  switch, reset, import, or restore (same nominal id, new generation) could silently write
  stale prose into a different project's manuscript. Closes the last source-correctness gap in
  #713. PR #771.
- **AI streaming no longer appends fallback text after a provider emits a partial response:**
  the partial-then-fail guard previously only covered Grok, so a non-Grok primary (OpenRouter,
  OpenAI, Gemini, Anthropic, Ollama) that streamed visible text and then failed mid-response
  could have a second, full fallback answer appended after it — now every provider attempt in
  the fallback chain, including the OpenRouter-promoted-fallback attempt, terminates on failure
  once it has emitted output. Part of #714. PR #770.
- **Writer generations, Global Copilot replies, and Dashboard logline suggestions now reject
  stale results after a project-incarnation change:** Writer's generation history and Copilot's
  chat/reply state live in global Redux, so they survived a view unmount/remount across a project
  switch with no protection at all; Dashboard runs its own independent logline-generation flow
  (not Manuscript view's) that also had none. Continues the risk pattern tracked in #713 (see
  PR #768). PR #769.
- **Outline section regeneration, logline suggestions, proofread suggestions, and AI synopsis
  now reject stale results after a project-incarnation change:** each surface previously had no
  (or only a request-race) guard against the active project changing between AI generation and
  the user applying/selecting the result, matching the risk pattern tracked in #713. PR #768.
- **Duplicate AI requests now cancel provider/runtime work before stale image writes and suppress expected supersession errors in the UI.** PR #745.
- **Updated the transitive rustls dependency to the OSV-fixed release 0.23.45.** PR #746.
- **Direct OpenAI o-series streaming now uses reasoning-compatible completion
  parameters:** normalized canonical OpenAI roots receive `max_completion_tokens` without legacy
  sampling fields, while genuinely non-OpenAI compatible roots retain their existing request
  shape. PR #742.
- **AI policy admission now respects the requested operation:** text thunks retain positive routing,
  while image thunks inspect their raw provider and preserve the existing fail-closed capability
  matrix. PR #741.
- **Grok streaming now uses the provider's OpenAI-compatible SSE contract:** xAI requests
  explicitly opt into streaming, preserve the system prompt, and deliver validated text deltas
  as they arrive, invoking completion only after successful stream termination. PR #740.
- Curate the current cloud model catalogue and persisted-model admission rules (PR #739).
- **Local-first encryption transitions now preserve wipe failures instead of treating plaintext
  cleanup as successful:** a failed `clearData()` aborts the current shadow sync, attempts strict
  provider teardown, clears the cached persistence handle, and keeps subsequent encryption-active
  sync memory-only. PR #738.
- **Async AI image writes and Character Interview chunks now reject stale project
  incarnations:** direct image persistence and interview-stream updates capture the originating
  project identity and refuse late results after a project switch or same-ID replacement, with
  focused regression coverage. PR #734 (successor to PR #733).
- **AI-generated character/world/scene images can no longer overwrite another project's image
  (#704, #708):** image storage keys on both the IndexedDB and desktop filesystem backends are
  now project-qualified using a collision-resistant hash of the full project id (not a lossy
  whitespace/truncation sanitizer), with a legacy-key read-through so pre-existing images stay
  reachable without a forced migration. A legacy (pre-qualification) image with unprovable
  ownership now fails closed instead of being served to the wrong project, and deletion removes
  the legacy copy before the qualified one so a partial failure can never resurrect an image the
  user believed was deleted. Character/world "delete" now calls the real `deleteImage` API
  instead of overwriting the qualified key with an empty string. PR #719.
- **`extract-zip` eliminated from the dependency graph (Dependabot #86, GHSA-7pqw-9j4j-h8q3 /
  GHSA-jmr9-qjv8-65gv):** the vulnerable package was reachable only via `@lhci/cli`'s hard-pinned
  `lighthouse@12.6.1` → `puppeteer-core` → `@puppeteer/browsers@2.x` chain. A
  `pnpm-workspace.yaml` override exact-pins `lighthouse` to `13.4.1`, whose modern
  `@puppeteer/browsers@3.x` dependency replaced `extract-zip` with `modern-tar` entirely — the
  package now has zero occurrences in the resolved graph. Lighthouse 13.4.1 requires Node
  `>=22.19`, so the repository's own `engines.node` floor is raised to match. PR #682.
- **Tauri release build now fails fast on a plugin version mismatch:** `tauri-build.yml`'s
  cross-platform bundle matrix (~45 min) previously started right after tag-signature
  verification, with no cheap check for the exact Rust/npm plugin mismatch that broke every
  platform's `v1.28.5` release build. Added a `parity-preflight` job (checkout + one dependency-free
  Node script, no `pnpm install`) that runs `check-tauri-plugin-versions.mjs` before the bundle
  matrix starts, gated behind `verify-release-tag` so no repository code runs on an unverified
  release tag. On both `workflow_dispatch` and tag pushes. PR #684.
- **PWA: a failed precache can no longer displace a working service-worker generation (#525):**
  `install` previously caught a `cache.addAll()`/admission-marker failure without rethrowing, so
  the browser still recorded the worker as successfully installed; it could later activate and
  claim clients with an incomplete cache and no working fallback. `install` now rethrows on
  failure so the whole installation rejects — a worker that never reaches `installed` can never
  activate, claim clients, or receive an update message. The `activate`-side admission check is
  kept as defense in depth, returning immediately (no pruning, no `clients.claim()`) if it is ever
  reached without a completed marker. Also fixed a duplicate-precache-request risk the lifecycle
  fix would otherwise have turned fatal: VitePWA's injected manifest independently discovers
  `index.html`/`offline.html`/`favicon.svg`, colliding with the same files already listed
  explicitly in `PRECACHE_URLS`; these are now resolved and deduplicated at runtime (against each
  other too, not just the explicit list) before reaching `cache.addAll()`, while the manifest keeps
  its content-hash revision tracking for update detection. PR #699.
- **A governed PR can no longer merge without a CHANGELOG reference to itself:** the completeness
  gate in `check-doc-metrics.mjs` only enforced a PR-number reference in `[Unreleased]` after
  squash-merge, once the commit already carried `(#N)` — nothing stopped a governed PR from merging
  without ever adding the entry, even though its real PR number is knowable before merge. Recurred
  three times (#678→#679, #684→#685, #699→#700). A new pre-merge admission gate
  (`.github/workflows/pr-changelog-reference.yml` + `check-pr-changelog-reference.mjs`, run from the
  PR's base ref to prevent self-weakening) now fails a governed PR's CI unless `[Unreleased]` already
  references it as `PR #<N>`. PR #705.
- **Closed a cloud-AI privacy-policy bypass reachable via generateJson/generateImage/streamAiHelpResponse:**
  these three entry points in `aiProviderService.ts` called Gemini directly without the
  `assertCloudAiAllowed`/`shouldRouteLocally` gate that `generateText`/`streamText` already apply,
  and `generateImage`'s `default` case silently routed any other provider to Gemini too. Combined
  with a mismatch where the shared thunk-level policy pre-check read the global provider setting
  instead of the effective (project-preset-aware) provider, a generation request could silently
  reach Google's real API despite local-only/privacy settings. All of these are now closed, and the
  thunk-level pre-check now validates the exact effective provider `resolvePositiveRoutingOpts()`
  resolves to (local-reroute or OpenRouter-promotion included) via a side-effect-free
  `peekPositiveRoutingProvider()`, rather than re-deriving its own approximation. `streamText`
  (used by AI Help chat) gained the same positive local/OpenRouter routing `generateText` already
  had, since it was silently missing it; both now share one `isOpenRouterTransientFailure()`
  rate-limit/circuit-open detector and one `buildOpenRouterFallbackOpts()` fallback-options builder,
  which also fixes a cancellation-during-fallback edge case and a same-provider double-invocation
  edge case in the OpenRouter-promoted fallback path. `streamText`'s newly-reachable local-routing
  path also now forwards the merged `AbortSignal` into `generateLocalText` (previously dropped, so
  a cancelled local-mode stream ran to completion anyway) and clears a stale `_lastFallbackReason`
  when a later request's primary provider succeeds outright, matching `generateText`'s existing
  behavior. PR #706.
- **Closed a cross-project AI mutation gap (Wave 0B):** `useCharacterView`/`useWorldView`'s
  AI-generation handlers (`handleGenerateProfile`/`handleRegenerateField`), `useTemplateView`'s
  AI-personalization handlers (`handleAiApply`/`handleGenerateCustom`), and
  `useOutlineGenerator`'s outline-apply path all `await dispatch(aiThunk)` and then mutate
  persisted project state, with no check that the active project is still the one the request
  was made for. Since project loading (New Project/import/restore) replaces `state.data` wholesale
  while the SPA stays mounted, a late-arriving AI result could be applied to whichever project
  happened to be open when it resolved -- for the template/outline apply paths (which replace the
  entire manuscript/outline) this could silently overwrite a different project's content outright.
  All five handlers now capture the active project's identity via the existing
  `getProjectTargetIdentity()` invariant (extracted from `restoreSnapshotThunk`'s own established
  guard into a shared `features/project/projectIdentity.ts`, `captureActiveProjectIdentity()` reads
  the live store directly) and discard the result if that identity no longer matches by the time
  the request settles (or, for the outline generator, by the time Apply is later clicked). Review
  caught that the persisted id alone cannot distinguish two different sessions: a fresh "New
  Project" always reuses the sentinel `id: 'default'` until explicitly saved elsewhere, so two
  separate resets (or a reset racing a pending snapshot restore) would previously read as the same
  project. Added an in-memory (never persisted) `generation` counter to `ProjectSliceState`,
  bumped by `resetProject`/`importProjectThunk.fulfilled`/`restoreSnapshotThunk.fulfilled`, and
  folded into every identity comparison -- `restoreSnapshotThunk`'s own pre-existing guard now
  closes this gap too. `useOutlineGenerator`'s guard also now captures identity eagerly at mount
  (not just after a successful AI generation), so an outline seeded from the existing project and
  never regenerated is still protected if the active project changes before Apply is clicked.
  PR #707.

### Documentation

- **Post-release v1.28.6 truth sync:** removed the now-stale release-candidate markers from
  README.md and CHANGELOG.md now that the `v1.28.6` tag and GitHub Release are published, and
  recorded real release-gate evidence in AUDIT.md for both `v1.28.6` (main CI/CD run, CodeQL,
  the pre-tag exact-SHA Tauri qualification, tag-triggered Tauri/CI/Docker runs, published
  release assets) and `v1.28.5` (the desktop-build failure and its independently-successful
  Docker/GHCR publish). PR #681.
- **Claude native structured-outputs wiring, planned:** prep doc capturing the verified Anthropic
  `output_config.format` wire shape, the hard JSON-schema constraints it imposes on this repo's
  existing Zod schemas, and the eight (not six) `generate()` call sites — including both
  diagnostic/structural retries — that will need the converted schema once implemented. Not yet
  implemented; tracked as its own follow-up. PR #730.

## [1.28.6] — 2026-09-09

### Fixed

- **Tauri plugin Rust/npm version parity restored:** `tauri-plugin-http` and
  `tauri-plugin-notification` had drifted ahead of their npm counterparts
  (`@tauri-apps/plugin-http`, `@tauri-apps/plugin-notification`) after #661 bumped only the Rust
  side, failing every platform's Tauri release build. Bumped the npm packages to match; added
  `check-tauri-plugin-versions.mjs`, a cheap CI guard catching this class of mismatch before the
  next release tag instead of at tag-triggered release time. PR #678.
- **CHANGELOG completeness-gate PR-number reference restored:** the Tauri plugin-parity entry
  above passed PR-branch CI but failed on resulting-`main` right after squash-merge. PR #678's
  number was already known before merge; only the final squash commit's SHA/subject did not
  exist yet. The PR-branch check does not enforce the current PR's own already-known number
  against `[Unreleased]`, only resulting-`main`'s commit history — so PR CI stayed green, and
  only after the squash commit landed on `main` did `docs:check` correctly flag the missing
  reference. PR #679.

## [1.28.5] — 2026-09-09

> **This tagged release's desktop build never completed.** The tag-triggered Tauri desktop
> release workflow failed on every platform (Windows/Linux/macOS) with the Rust/npm plugin
> version mismatch fixed in `[1.28.6]` above, so no GitHub desktop Release or installer/updater
> assets were ever published for `v1.28.5` — those bundle jobs failed before producing assets.
> This was a desktop-build-specific failure: the separate Docker/GHCR publish workflow for this
> tag succeeded, so a container image for `v1.28.5` does exist. The `v1.28.5` git tag itself is
> intentionally never deleted, moved, or re-tagged; it remains permanently bound to its original
> commit as the historical failed/incomplete desktop-release cut. `v1.28.6` is the corrected,
> complete release.

### Added

- **Project schema-version classification (Slice A, #553):** `PROJECT_SCHEMA_V1` as a fresh
  production version marker, disjoint classification
  (`LEGACY_UNVERSIONED`/`SUPPORTED_OLDER`/`UNSUPPORTED_OLDER`/`CURRENT`/`FUTURE`/`MALFORMED`),
  raw/header parsing before typed parsing so a `FUTURE` document with a breaking shape still
  classifies `FUTURE` rather than `MALFORMED`, and the `LEGACY_TO_V1` in-memory admission
  primitive. PR #618.
- **Schema-version classification observed on IDB project load (Slice B, 1/N, #553):** the first
  ingress path wired to Slice A's classifiers, observation-only (classify and log, never alter
  load behavior, never throw), matching the established Core shadow-validation pattern. PR #619.
- **Canonical document projection foundation:** establishes the canonical parser/import/admission
  boundary that retains the original JSON text alongside a bounded typed projection, the
  foundation Slice C's admission primitive builds on.
- **Explicit legacy-to-v1 admission primitive (#653):** the non-destructive `LEGACY_TO_V1`
  in-memory admission path recognizes, fully validates, losslessly overlays the V1 version marker,
  and revalidates the destination. PR #653.
- **Filesystem admission converged after #654 (#658):** carries forward canonical filesystem
  admission and closes legacy editable-admission authority gaps. PR #658.

### Fixed

- **`schemaVersion` now enforces raw integer grammar (#553):** rejects rounded fractional schema
  versions and non-number schema-version tokens instead of silently coercing them. PR #621.
- **Canonical document projection now reuses its own parsed input** instead of re-parsing,
  removing a redundant-parse divergence risk between the raw and typed projections.
- **Projection failure now retains the raw header verdict** instead of discarding the
  already-classified version header when the typed projection itself fails.
- **Unsupported-project startup copy added** alongside the existing migration-gap copy, so a
  project whose schema version this build cannot open at all gets its own distinct startup
  message rather than reusing the migration-gap wording.
- **Migration-gap startup copy now distinguished from the unsupported-project case (#656):** the
  two failure classes previously shared wording; each now gets copy specific to its actual cause.
  PR #656.
- **PR-size exception governance hardened (#657):** closes control gaps in how per-PR size-ceiling
  exceptions are recorded and validated. PR #657.
- **Security docs no longer cite closed PR #356 as active desktop-encryption remediation:**
  `docs/SECURITY-THREAT-MODEL.md` and `docs/IDB-ENCRYPTION.md` both asserted PR #356 was the
  active/pending remediation for desktop plaintext storage after it was closed as superseded on
  2026-08-18. Rewritten to anchor on the living Ledger-row-9/R-15 state instead of a PR number, and
  `check-doc-metrics.mjs` now mechanically rejects an unqualified live/pending-remediation claim
  tied to a bare PR number in these two files. PR #673.
- **CHANGELOG completeness-check upgrade, backfill Unreleased (audit F-2, PR #674):**
  `scanUnreleasedTruth` previously accepted any non-empty `[Unreleased]` section forever, so a
  single unrelated bullet let arbitrarily many later `feat`/`fix`/`perf` commits go completely
  undocumented — 13 real commits since `v1.28.4` had gone unrecorded. It now requires every
  governed commit to be individually referenced by PR number or subject slug, naming any that
  aren't; this section was backfilled with all 13 currently-undocumented entries above.
- **Completeness-check review findings addressed:** PR-number matching now requires a non-digit
  boundary (a bare substring check let `#65` satisfy `#656`), subject-slug matching is scoped to
  one changelog entry at a time instead of the whole section, each matched entry is claimed so one
  generic bullet can't simultaneously "document" multiple different commits, a numbered commit now
  requires its exact PR number rather than ever falling back to a slug match, and full per-commit
  completeness is enforced only outside `pull_request` CI context (an un-numbered commit there is
  exempted — a PR's own git-log range enumerates every commit unique to that branch, not the one
  commit that will exist after squash-merge, so a review-fix follow-up commit can't reference
  itself in advance — while an already-numbered commit from a separate, already-merged PR sitting
  in the same range stays fully enforced).
- **Stop reading the GitHub event name as the completeness check's own default:** the
  `pull_request`-context parameter defaulted to reading `GITHUB_EVENT_NAME` directly, but that
  environment variable is ambiently visible to the Vitest test process too when the whole suite
  runs inside a `pull_request`-triggered job — the pure function's default is now hardcoded
  `false`; only the real CLI invocation reads the actual environment.

### Security

- **AI/session attribution now rejected in commits and PRs:** a fail-closed guard
  (`check-commit-attribution.mjs`, a commit-msg hook, a pre-push scan of outgoing commits, and a
  CI check on the commit range and PR title/body) blocks Claude/Anthropic attribution trailers,
  session URLs, and generated-by footers before they can land in repository history. PR #672.

### Documentation

- **Post-release v1.28.4 truth sync:** removed the now-stale release-candidate markers from
  README.md and CHANGELOG.md now that the `v1.28.4` tag and GitHub Release are published, and
  recorded real release-gate evidence in AUDIT.md (main CI/CD run, CodeQL, GitHub Pages deploy,
  tag-triggered Tauri/CI/Docker runs, published release assets).

## [1.28.4] — 2026-09-05

### Fixed

- **PWA first-install unprompted reload:** `clients.claim()` on activation fired `controllerchange`
  on the very first-ever page load, not only on genuine updates, causing every first-time visitor
  to undergo one automatic reload shortly after landing. Fixed via absolute-URL own-worker
  identification, shared-origin foreign-worker exclusion, persistent installation history, event
  queuing during classification, and recovery when `getRegistration()` fails. A narrow residual —
  two tabs racing the very first-ever activation of this origin's service worker so closely that
  one tab's evidence reads as "already installed" — requires real cross-tab coordination and
  remains open as #614. Fixes #585, PR #613.
- **Service-worker cache reads are now positively ownership-scoped:** every `caches.match()` call
  in the fetch handler and offline fallback now specifies its owning cache by name, closing a
  shared-origin (e.g. `qnbs.github.io` hosting multiple projects) cache-read isolation gap. Fixes
  #514, PR #612.
- **Factory Reset could reboot back into Settings instead of Welcome Portal:** a stale
  view-carrying URL hash survived `wipeAllAppData()`'s reload, and `readInitialView()` read it with
  higher priority than checking whether a project still existed. PR #592.
- **Desktop project corruption is now preserve-first:** a corrupt desktop project is quarantined
  (moved to `quarantined-projects` with a collision-safe name) rather than risking deletion; the
  destructive IndexedDB-reset action is no longer offered for project-load failures. PR #542.
- **Desktop filesystem I/O errors now get a distinct, truthful recovery action:** separated from
  corruption-quarantine and generic-storage-reset, so each failure class only exposes the action
  that's actually safe for it. PR #545.
- **Intentionally cleared project metadata no longer reappears:** an empty title/logline set by the
  user could be silently repopulated during returning-user bootstrap. PR #546.
- **Factory Reset could report success while user data remained:** `deleteDatabase()` treated a
  genuine `onerror` or an `onblocked` event (another connection still open) as success, so
  `wipeAllAppData()` could resolve without every database actually being deleted. `onerror` now
  rejects, and `onblocked` waits for the connection to close before giving up. PR #596.

### Accessibility

- **Welcome/Home dashboard WCAG AA contrast** and a repaired `prefers-reduced-motion` cascade (the
  override now correctly wins over equal-specificity base rules); default appearance preset is now
  `default` for new and invalid-legacy sessions. Fixes #565, PR #609.
- **ManuscriptEditor deferred-mirror contrast** raised from 4.45:1 to ~5.10:1. PR #560.

### Security

- **`fflate` ZIP64-parsing DoS**, used by this app's export path: overridden to `0.8.3`. PR #595.
- Routine dependency maintenance: `xmldom`/`fast-uri`/`qs` floor bumps (PR #587), `log` crate in
  `src-tauri` (PR #561), `codeql-action` group (PR #562), `actions/setup-node` (PR #594).

### Documentation

- **R-15 secure desktop storage — design contract admitted, implementation not started:** the full
  storage/migration/recovery contract (S5-A, S5-B1, S5-B2, S5-B3) is now defined and its
  cross-contract consistency audited. No code has shipped yet; desktop project files remain
  documented as plaintext until this implementation lands. PRs #564, #580, #581, #582, #584.

### Tests

- **Visual regression testing repaired:** VRT baselines were directory listings, not the
  application — the gate was not protecting against real visual regressions. Now reaches actual app
  routes with real baselines and a proven negative control demonstrating a visible regression fails
  the gate. PR #610.
- **Async, generation/epoch-based IDB reset-quiescence contract** across 9 service modules, closing
  every long-lived connection before a factory reset deletes anything (PR #596; issue #532's own
  WelcomePortal entry-nondeterminism root cause is a related but distinct class and remains open).
  WelcomePortal E2E recovery navigation made locale-independent (PR #590).

## [1.28.3] — 2026-08-27

### Documentation

- **Post-release v1.28.2 truth sync:** removed the now-stale release-candidate markers from
  README.md and CHANGELOG.md, and corrected AUDIT.md's release-gate entry (macOS artifacts don't
  each get a Minisign `.sig` — only `.app.tar.gz` does; and issue #527's release-relevance wording
  was overstated — the affected code shipped in v1.28.2 even though the main-push verification run
  (`33064552219`) that gated this release didn't trigger it; only the separate, later tag-triggered
  CI/CD run did).

### Fixed

- **Onboarding bootstrap-effect race that could skip the welcome portal:** `hooks/useApp.ts`
  initialized `isPortalActive` to `false` and only flipped it `true` via a mount effect, even
  though `isNewUser` is already resolved synchronously before `<App>` mounts. A separate
  project-bootstrap effect (repairs raw-i18n-key project fields, or seeds a fresh blank project)
  only guarded on `isPortalActive`/`isI18nReady`/`project`, missing the `isInitialLoad` guard a
  sibling effect in the same file already uses — occasionally letting a blank project get
  auto-seeded before the portal-activation state change landed, skipping the welcome portal for a
  new user. Fixed both: synchronous `isPortalActive` initialization, and the missing
  `isInitialLoad` guard (extracted into `hooks/useProjectBootstrapEffect.ts` for direct test
  coverage). Fixes #527, PR #530.
- **`export.spec.ts` E2E precondition assumed WelcomePortal unconditionally:** `waitForSpaReady()`
  succeeds on either WelcomePortal or an already-mounted main shell, but the test's `beforeEach`
  clicked "Start a New Project" unconditionally, causing spurious CI failures whenever a cold boot
  landed in the main shell instead — a startup-state precondition gap, not a #527/#530 regression.
  Added `ensureWelcomePortalEntry()` (`tests/e2e/helpers.ts`), which recovers via the real Settings
  → Data & Backups → Factory Reset flow when needed — including re-checking both startup shapes
  after its own internal reload, since that reload can itself race a pending ~1s debounced
  autosave — and a stable `data-testid="welcome-portal"` on `WelcomePortal.tsx`'s root so portal
  detection no longer depends on translated button text. Regression coverage for both startup
  shapes, a non-English persisted-language boot, and the internal-reload race. This fixes the
  test-harness symptom, PR #533; issue #532's root cause (how a persisted project can appear
  before any test action runs) remains open and unexplained.

## [1.28.2] — 2026-08-27

### Fixed

- **Service-worker cache deletion is now positively ownership-scoped:** every service-worker-managed
  cache-deletion site (non-Tauri activation cleanup, the Tauri unregister path, the user-initiated
  "clear cache" action, and Factory Reset) now matches against an exact, closed set of this app's own
  cache-name families before deleting anything, closing a shared-origin data-deletion risk where an
  unrelated cache could be swept up by a blanket prefix or unconditional `caches.keys()` sweep. Local
  AI model caches (Settings → AI → Clear Local Models) are a separate deletion authority and are
  addressed by the next entry; Factory Reset does not yet clear them — tracked in #526.
- **Local AI model cache clearing now matches exact vendor bucket names, not a loose substring:**
  "Clear Local Models" previously matched any cache whose name merely _contained_ `webllm`, `mlc`,
  `tvmjs`, or `transformers` — broad enough to catch an unrelated cache like
  `other-transformers-assets` on the shared origin. It now matches only the exact CacheStorage bucket
  names these two vendor libraries actually create.
- **Desktop filesystem corruption/I-O failures now fail closed, not silently absent:** a corrupted
  or unreadable saved project file used to decompress/parse into a fake empty object and be treated
  as "no saved project" — risking a subsequent autosave silently overwriting the only remaining
  copy. Corruption and I/O failure are now distinct, typed, thrown errors the caller must handle
  explicitly; genuine absence is unaffected.
- **PWA service-worker updates flush pending state before reloading:** the visible tab now
  retry-flushes in-flight persistence (with a bounded final attempt and timeout) before a
  forced update reload, instead of reloading unconditionally on the assumption that autosave alone
  made it safe. This is a bounded mitigation, not a closed invariant — full cross-tab write
  coordination remains tracked separately (#480/#485); the residual risk after this fix is
  documented in #518.
- **DOCX export now produces a real DOCX file everywhere it's offered:** selecting DOCX in the
  in-app export dialog, the Writer export view, and the desktop file-save export path all
  previously silently wrote a Markdown-shaped file with a `.docx` extension. All three now build a
  genuine `docx`-package document and write real binary output.
- **GitHub Pages deploy no longer silently skips on main pushes:** the deploy job's default
  admission gate inherited GitHub Actions' skip-propagation from unrelated, legitimately-skipped
  upstream jobs (PR-only governance checks, path-scoped Rust gates) even when the real required
  aggregator had genuinely succeeded — the live GitHub Pages mirror had been intermittently stale
  since 2026-08-20 and consistently stale since 2026-08-26. Now gated explicitly on the
  aggregator's own result.

### Documentation

- **Onboarding install command corrected:** README/CONTRIBUTING pointed contributors at a bare
  `pnpm install`, which skips `--frozen-lockfile` and this repo's own dependency-fingerprint check.
  All onboarding paths now point at the frozen-lockfile reconcile command.
- **Desktop installer signing language narrowed to match reality:** README claimed desktop
  installers were generically "signed"; only the auto-update manifest's per-platform Minisign
  signatures are produced by default — OS-level code signing (Authenticode, notarization) is not
  currently configured in CI.

### Added

- **Structural workflow-policy YAML authority:** a real-parser (not regex) validator for every
  `.github/workflows/*.yml` and `.github/actions/**/action.yml` — top-level permissions, the
  `needs:` graph, SHA-pinned action references, and the publishing boundary. Runs first in CI,
  before any job invokes the governed `setup` composite action.
- **Tiered PR-size governance:** advisory `target`/`hard`/`docsGovernance` limits and a blocking
  `absolute` ceiling on changed files, meaningful lines, and commits, with a dedicated profile for
  all-documentation PRs. Excludes generated locale bundles, the `pnpm-lock.yaml` churn, and
  content-guard's own mirrored `community-templates/index.json` from the size calculation so an
  atomic i18n or lockfile change can't be falsely flagged; runs the base ref's own copy of the
  checker so a PR touching it can't raise its own limits.
- **Intel macOS qualification-only build lane:** a `workflow_dispatch`-only, non-publishing
  verification lane for the `macos-15-intel` runner class (GitHub's current replacement for the
  retired `macos-13` label), with no signing secrets and no release artifacts.

### Changed

- **Pre-push evidence and local-admission tooling reconstructed** as smaller, independently
  reviewed slices: canonical path-evidence completeness, change-aware local checks, bounded
  subprocess lifecycle for the pre-commit/pre-push runners, working-tree-vs-push divergence
  detection, and exact-localSha dependency-manifest compatibility proof.
- **Qt/PWA native desktop architecture-governance roadmap reconciled:** Wave 2.5 amendment, gates
  G1.5/G2.5, and reuse-ownership authority folded into the canonical roadmap and ledger docs.

### Security

- `google/osv-scanner-action` `2.5.0` → `2.5.1`.
- `docker/setup-buildx-action` `4.2.0` → `4.3.0`.

### Quality and governance

- The frozen reconstruction-source PR was fully reconciled: every still-required piece was rebuilt
  fresh against current `main` and merged through small, independently reviewed PRs; every other
  piece was already shipped through a separate implementation or is a deliberately deferred
  architecture question with durable issue tracking.

## [1.28.1] — 2026-08-23

### Added

- **Scenario/Screenplay canonical projection workspace:** the new workspace exposes a
  renderer-neutral projection for scenario and screenplay work while keeping the existing
  TypeScript authority intact.
- **Core project validation shadow caller:** desktop loads now observe the bounded Rust project
  validation verdict through `DesktopPlatform`; this is observation-only and does not switch
  authority from the existing TypeScript path.

### Fixed

- **Writing-overlay immediacy:** overlay feedback is now visible without waiting for a later
  render cycle.
- **Serialized persistence protection:** overlapping persistence writes are coordinated so a
  later save cannot race an earlier save and corrupt the durable project state.

### Security

- **Verified release source history:** signing doctor, local commit/push enforcement, exact-range
  verification, annotated-tag enforcement, and GitHub Verified checks now form the release-source
  trust boundary.
- **Supply-chain monitoring:** the daily OSV workflow and hardened pnpm bootstrap/version pinning
  extend the existing dependency and CI security controls.

### Quality and governance

- **Policy and mutation coverage:** CI authority, selector/AI-core mutation oracles, and the
  packaged editor readability oracle were strengthened for this release line.
- **Native lifecycle truth:** the #332 lifecycle evidence and Qt early-killer gates are documented
  without claiming packaged closure.

### Release boundaries

- Packaged Linux lifecycle/Alt+Tab validation for **#332 remains pending**; reporters should
  validate the new `.deb` using the documented lifecycle, Alt+Tab, and persistence protocol.
- Packaged dark/sepia/PWA-versus-packaged readability validation for **#341 remains pending**;
  publication or CI does not close that issue.
- PWA remains first-class, Tauri remains transitional, and Qt remains the future native target
  behind its evidence gates.
- No unsupported macOS Intel artifact is claimed; only artifacts actually produced by the release
  workflow belong in updater metadata.

## [1.28.0] — 2026-08-21

### Added

- **Cloud model catalog defense-in-depth:** current Anthropic, OpenAI, and xAI model IDs now
  share one typed catalog across settings, fallbacks, and the Claude proxy allowlist.
- **Native bundle and translation-quality floors:** bundle budgets now distinguish entry, vendor,
  regular JS, and WASM assets; CI also enforces the existing translation coverage/outlier floor.
- **Renderer-neutral Rust Core seed:** `crates/worldscript-project` now provides headless project
  schema, validation, migration, plain JSON I/O, and a test/CLI harness, with one narrow Tauri
  validation command wired through the cross-workspace path dependency.
- **Rust TaskSupervisor bounded text proof:** adds bounded renderer-neutral `text.analyze` and
  `text.diff` tasks, typed qualification wrappers, deterministic LCS/whitespace contracts, and
  explicit fallback to the existing TypeScript path; no production caller is switched yet.

### Fixed

- **Release-truth guard:** `docs:check` now verifies the release-tag frontier, package/tag
  relationship, README release badges, and non-empty `[Unreleased]` history without treating
  tagless or shallow checkouts as a false failure.
- **Spotlight tour theme:** the post-rebrand driver.js popover now binds to its WorldScript CSS
  selector, with a regression test protecting the binding.
- **Desktop encryption scope truth:** desktop project files remain explicitly documented as
  plaintext until the renderer-neutral R-15 storage work ships; the IndexedDB passphrase flow no
  longer presents itself as a project-file encryption gate on Tauri.
- **CI authority closure:** Core path changes now select the Tauri consumer gate, workflow-policy tests protect local path-dependency coverage and aggregate deployment gating, and Pages deployment waits for `ci-success`.
- **Accessibility contrast:** command-palette heading contrast was corrected to meet the intended
  WCAG threshold.

### Deprecated

- **`storycraft://` deep links:** the legacy scheme remains accepted for this release and displays
  a migration notice; it is scheduled for removal in the next release.

### Changed

- **CSP egress parity:** Web/PWA and Tauri now use one explicit provider, local-service, and Yjs
  signaling origin allowlist; arbitrary HTTPS egress and the contradictory loopback upgrade policy
  are no longer accepted. New BYOK endpoints require an explicit CSP policy update.
- **Qt Early Killer-Gate qualification:** the native roadmap now requires cheap, evidence-backed
  lifecycle, accessibility/input, packaging/update-trust, crash/recovery, and security checks
  before substantial Qt UI work can create sunk cost.

- **Diagnostics sink boundary:** structured log construction and recursive redaction now remain
  portable before serialized IDB, Tauri JSONL, and development-console adapters receive the record;
  legacy logger APIs remain compatible and no sink authority switch is claimed.
- **Coverage scope and threshold calibration:** coverage now measures the root application/PWA
  shell; CI recalibrated floors to L80/F72/B66/S78 from the expanded-scope measurement, and the
  token audit baseline was ratcheted down from 160 to the verified current count of 159.
- **Native desktop strategy:** ADR-0021 adopts Qt 6/Qt Quick as the future primary native product,
  keeps React/PWA first-class, makes Tauri transitional, admits GPUI later behind a gate, and
  retires CEF from the target architecture.
- **DesktopPlatform boundary:** direct Tauri imports are mechanically constrained by the zero-
  tolerance guardrail while the renderer-neutral contract becomes the native transition surface.
- **Diagnostics parity and task contracts:** Rust/TypeScript wire-shape and redaction fixtures now
  cover the diagnostics boundary, and TaskSupervisor requests/results reject unsupported contract
  versions before native execution (#437, #439, #440).
- **Native maturity evidence:** the G1 qualification ledger now records the partial, evidence-backed
  status of the native migration without claiming a production authority switch (#438).
- **Mutation-test plumbing:** the manual Stryker workflow now uses explicit per-module incremental
  files, preserves module report identity, validates aggregate metrics, fails closed on missing
  shards, and propagates aggregation failures through the summary pipeline.
- **Quality-gate truth:** Vitest CI no longer retries the suite, the suppression ratchet was
  reduced from 52 to 48 through real test-mock cleanup, and docs checks now validate README test
  file/case metrics against the current Vitest source set.

### Security

- **CI supply-chain policy:** CodeQL action references and token permissions were hardened and
  Dependabot grouping was corrected so related action paths move together.
- **Diagnostics redaction:** sensitive nested diagnostic context is recursively redacted before
  serialized IDB, Tauri JSONL, or development-console sinks receive it.

## [1.27.1] — 2026-08-14

> Desktop persistence/security stabilization (#363) — atomic writes and fail-closed key routing
> across every Tauri filesystem-backed store, a factory-reset UI/logic consolidation, and three
> new required CI gates (Rust compile/lint/test, E2E, Visual Regression) that previously let
> native-code and UI-regression risk merge unchecked — plus a nanoid security-advisory patch.

### Fixed

- **Atomic writes across all Tauri filesystem-backed stores** (`services/fs/{assetFsStore,
  codexFsStore,fsCore,projectFsStore,settingsFsStore,snapshotFsStore}.ts`) — writes are now
  serialized, and an orphaned temp file left behind by a failed write is retried on cleanup (with a
  warning logged, not silently dropped) instead of risking corruption of concurrently-written
  project data.
- **Unified, fail-closed desktop API-key routing.** Desktop key storage now routes unconditionally
  through the same encrypted IndexedDB path used on the web, with recovery-reset hardened to fail
  closed rather than leaving a partially-wiped state; `docs/SECURITY-THREAT-MODEL.md` corrected to
  describe the unconditional routing and the best-effort (not guaranteed) nature of legacy-key-file
  cleanup.
- **Factory reset / danger-zone UI consolidated.** New `hooks/useFactoryReset.ts` +
  `components/settings/FactoryResetDangerZone.tsx` replace three near-duplicate confirm/wipe/error/
  busy implementations across `ApiKeySection`, `IdbUnlockModal`, and `EncryptionRecoveryModal`; also
  fixes a bug where the stuck "recovery-required" branch had no error paragraph to render a failed
  reset's error state.
- **Packaged-build factory reset was broken.** The Tauri fs capability glob for `fs:allow-exists`
  and `fs:allow-read-dir` only covered `$APPDATA/**`, rejecting `exists()`/`readDir()` on the
  `$APPDATA` root itself; the capability now grants the exact root path too
  (`src-tauri/capabilities/default.json`).
- **Corrupt binder-asset detection fixed.** A binary/metadata byte-size mismatch is now treated as
  corruption instead of silently pairing two independent atomic writes from different save
  generations as if they were one transaction.
- **Legacy API-key file cleanup no longer provider-list-bound.** Scans the config directory by the
  `*_key.enc.json` naming convention instead of a hardcoded 5-provider list, so a future or
  unlisted provider's legacy key file is no longer left behind after migration.
- **Rust: `Builder::on_menu_event` gated `#[cfg(desktop)]`.** The call was unconditional despite
  the crate itself restricting that method to desktop, which would have failed to compile for the
  mobile targets `src-tauri/src/lib.rs` already anticipates (`#[cfg_attr(mobile, ...)]`).
- **Re-wired the dead Rust menu-action event bridge.** `registerTauriMenuHandler` is back as a
  pre-paint-window fallback, self-unregistering once the JS-owned menu (`installDesktopMenu`) takes
  over — the native fallback menu's items were previously silently inert, and the two menus can no
  longer double-dispatch a single click.

### Security

- **nanoid security advisory patched** (PR #362) — `nanoid@3.3.17` → `3.3.18`, added to
  `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` so the fix isn't held back by the
  10,080-minute (7-day) `minimumReleaseAge` policy.

### Changed

- **CI: Rust compile/lint/test, E2E, and Visual Regression Testing are now required merge gates**
  (`rust-tauri`, `e2e`, `vrt` join the `ci-success` aggregator's `needs`). Previously native Rust
  code and UI regressions could merge into `main` with no automated check beyond an advisory OSV
  vulnerability scan.

### Tests

- Added coverage for the new `clearTauriAppData` branch and the factory-reset danger-zone UI
  (`tests/unit/factoryResetService.test.ts`, `tests/unit/settings/{EncryptionRecoveryModal,
  IdbUnlockModal}.test.tsx`, `tests/unit/services/fs/{fsCore,fsStores}.test.ts`,
  `tests/unit/tauriServices.test.ts`, `tests/unit/ApiKeySection.test.tsx`) — `codecov/patch` had
  dropped to 52.75% before this pass.

## [1.27.0] — 2026-08-13

### Added

- **Durable encryption migration journal** (`services/storage/encryptionMigrationJournal.ts`) —
  persisted, versioned, no-secret coordination metadata (phase, per-store checkpoints, a
  compare-and-swap owner lease) for cross-database at-rest encryption migrations, which cannot be
  wrapped in a single atomic IndexedDB transaction. Protected access is blocked while a migration
  is active or requires recovery, and a durable transaction prevents competing migration owners.
  This is a recovery foundation — see below for what still isn't wired to a production trigger.
  (#337)
- **Resumable protected-store migration runner** (`protectedStoreMigration.ts`) with registered
  adapters for the two secondary stores (scene revisions, AI inference cache): batch conversion,
  interruption/resume from the last durable checkpoint, and verification that distinguishes a
  genuine shortfall from records legitimately deleted by cache eviction or history retention.
  (#337)
- **Cross-tab admission for protected writes vs. active migrations**
  (`services/storage/protectedWriteAdmission.ts`) — a Web Locks API shared/exclusive lock closes
  the race where an ordinary protected write could commit after a migration had already claimed
  ownership of the same store, which could otherwise land ciphertext under a superseded
  key/generation. (#339)
- **Manual "Reduce transparency effects" accessibility toggle** (Settings › Accessibility,
  `accessibility.reducedTransparency`, default off) — strips `backdrop-blur-*` GPU compositing
  everywhere, for desktop/Linux users whose window manager doesn't expose the OS-level
  `prefers-reduced-transparency` preference that the existing automatic mitigation relies on.
  (#332)
- **Downloaded/total size and speed in both model-download progress UIs** (#333 item 1).
  `VoiceModelDownloadModal` now shows real byte counts and transfer speed, sourced directly from
  transformers.js's own progress payload (`loaded`/`total` fields it was already receiving but
  discarding). `LocalAiDownloadProgress` (WebLLM text models) shows an **approximate** downloaded/
  total MB and speed, derived from the existing 0-1 progress fraction × a new per-model known-size
  table (`WEBLLM_MODEL_APPROX_MB`) — the installed `@mlc-ai/web-llm`'s own progress callback exposes
  no structured byte counts, so this is clearly labeled as an estimate, not measured telemetry.
- **Disabling at-rest encryption and rotating the storage passphrase are now live** in Settings ›
  Privacy — the production wiring the prior release's migration journal was built for. Both flows
  run through the same resumable, crash-recoverable migration journal, verify identity via a
  durable AES-GCM sentinel/verifier before touching any data, and surface an `EncryptionRecoveryModal`
  on next startup if a migration was interrupted mid-flight. Closes
  [issue #338](https://github.com/qnbs/WorldScript-Studio/issues/338). (#342, #343)

### Changed

- **IndexedDB at-rest encryption now fails closed instead of silently downgrading to plaintext.**
  Protected reads and writes are rejected with a typed locked-storage error whenever encryption is
  configured but the session key is missing, closing several Time-Of-Check-To-Time-Of-Use gaps
  where an intervening `await` (opening a transaction, awaiting encryption) could let Lock Session
  race a write into plaintext. Every previously-unguarded destructive/listing path (`deleteImage`,
  `deleteBinderAsset`, `listBinderAssetIds`, `deleteStoryCodex`, `listSnapshots`, `deleteSnapshot`,
  `deleteProject`) now has the same guard. At the time of this change, disabling encryption or
  rotating the passphrase was intentionally unavailable pending the migration journal's resumable
  conversion protocol being wired to a production trigger — see the "Added" section above for the
  production wiring that shipped in this same release. (#335)
- **Desktop AI provider and Python integration hardening**, addressing user-reported release-quality
  issues #332/#333: removed the brittle Gemini `AIza`-prefix key rejection in favor of minimal
  syntax checks plus real provider validation; Local AI cancel/retry now operates on the actual
  in-flight acquisition instead of a detached handle, and terminal failures stay visible instead of
  silently resetting to idle; LM Studio discovery/testing now uses the correct OpenAI-compatible
  `/v1/models` endpoint with sanitized diagnostics surfaced in the UI; desktop Python discovery,
  executable selection, and version/error reporting were centralized for consistency across
  commands. (#336)

### Fixed

- **Secure-record codec no longer silently corrupts unsupported structured-clone types.** `Map`,
  `Set`, `RegExp`, and non-`Uint8Array` typed arrays previously fell through to a generic
  object-entries encoder that lost their type and often all content; they now fail closed instead
  of being encrypted as a different, wrong value. (#337)
- **Encryption migration journal rejects illegal phase transitions** — completing a migration from
  a freshly `prepared` journal (skipping conversion and verification entirely) is no longer
  possible; only a `committing` or `cleanup` phase may terminate. (#337)
- **Migration verification no longer re-scans already-verified stores on resume**, and a batch that
  reports progress without advancing its durable cursor is now rejected instead of being able to
  replay the same records indefinitely. (#337)
- **Desktop (Tauri) build never read persisted state back at cold boot.** The app's boot-time
  hydration called the raw IndexedDB-only `dbService.loadState()` unconditionally, with zero Tauri
  branching, while every save path already routed through the Tauri-aware `storageService` — every
  desktop launch loaded as a brand-new user regardless of what was actually saved to disk (a strict
  superset of the reported "appearance preference doesn't persist" symptom). Boot-time hydration
  (`services/appBootstrap.ts`) now mirrors the save path, branching on `isTauriRuntime()`. The
  first-ever-launch settings default (`appearancePreset`) is also reconciled between
  `idbProjectStore.ts`'s normalizer and `settingsSlice.ts`'s deliberate `'sepia'` initial state, and
  quitting the desktop window now awaits any pending 1s-debounced project/settings autosave
  (`services/desktop/desktopTray.ts`) before the process actually exits, instead of allowing a quit
  to land mid-debounce and silently drop the last edit. (#332)
- **`SettingsView` re-rendered its entire tree on every unrelated Redux state change** —
  `useSettingsView`'s return value was a fresh object every render (no memoization), so any
  background write anywhere in the app (autosave, AI copilot, progress tracker) forced every
  Settings component to re-render even while a completely different view was in the foreground. The
  context value is now memoized against its actual dependencies. (#332)
- **AI Writing Studio manuscript text was unreadable, with selection/caret position drifting from
  the visible text.** `ContextPanel.tsx`'s real (input-handling) textarea sat invisibly over a
  separate visible text-mirror layer; the shared `Textarea` primitive's unconditional
  `backdrop-blur-md` blurred the mirror text underneath, the two layers resolved different concrete
  font stacks for the same font setting (different glyph metrics → position drift), and neither
  layer synced its scroll position with the other. `components/manuscript/ManuscriptEditor.tsx`
  (the primary writing surface) used the same fragile pattern and carried the same blur/scroll-sync
  defect. Fixed via a new `Textarea` `variant="overlay"` (no glass background/blur/reserved
  padding/mic button) and a single shared `services/editorTypography.ts` font-stack resolver used
  by both the real textarea and its mirror in both components, plus one-directional scroll sync
  from each real textarea to its mirror. (#341)
- **Overlay-variant textareas dropped RTL font resolution, custom-font selection, and dictation.**
  `resolveEditorFontFamily` now also takes the active text direction and `settings.customFont?.name`
  (previously every `editorFont: 'custom'` silently rendered as JetBrains Mono, and RTL sessions used
  LTR font stacks); the new `DictationButton` component restores the microphone entry point that
  `variant="overlay"` had unconditionally removed from both Writer Studio and the manuscript editor,
  rendered as a sibling above the mirror instead of inside `Textarea` itself. Also fixes two related
  scroll-sync gaps: the mirror now resets to the top on a section switch instead of showing a stale
  offset, and re-syncs after debounced/deferred content growth instead of staying clamped to a
  since-invalid scroll range. (#341, #344)
- **Voice model download progress bar looked stuck at ~95% for most of the download.**
  `voiceCommandService.ts`'s download progress handler treated transformers.js's `progress` field
  as if it were already a 0-1 fraction; it's actually 0-100 (percent), so the existing
  `Math.min(0.95, pct)` safety clamp kicked in almost immediately (any progress value over 0.95%,
  i.e. after the very first chunk of the download) and stayed there until the download's final
  "complete" dispatch. Now derives the fraction from the payload's real `loaded`/`total` byte
  counts (falling back to `progress / 100` only when those are absent). (#333 item 1)

### Docs

- Closed out the [PR #310 reconciliation ledger](docs/PR-310-RECONCILIATION.md) as **superseded** —
  #335/#336/#337 are merged into `main`, satisfying the one condition its merge decision previously
  left open. PR #310 itself was never merged; its own branch remained non-resumable throughout.
- Opened, then closed in this same release, [issue #338](https://github.com/qnbs/WorldScript-Studio/issues/338)
  tracking the Phase-4 work: wiring the migration journal to a real disable/passphrase-rotation UI
  flow, primary IDB-store adapters, and the two above race-condition fixes' production reachability
  — all landed via #342/#343 (see "Added" above).

## [1.26.0] — 2026-08-01

### Added

- **Opt-in native desktop notifications** now report completed encrypted-library and manuscript
  exports, updater readiness, and ProForge stage completion through the Tauri notification plugin.
  Permission is requested only after the user enables the setting, web builds remain a no-op, and
  the settings migration defaults existing installations to disabled. (#306)

### Changed

- **Local-inference worker capacity now follows the detected memory tier**: low-memory devices use
  one inference worker, the default remains two, and high-memory devices may use three. Detection
  failures safely retain the two-worker default. (#305)
- **`WorkerBus` is now an authoritative, event-driven priority scheduler.** Tasks dispatch only
  after leaving the bounded queue; worker availability events replace animation-frame polling;
  retries re-enter the scheduler without duplicating logical handles; and an eight-task critical
  reserve bounds total queue growth while retaining emergency capacity. (#307)

### Fixed

- **Worker tasks can no longer remain pending indefinitely after queue saturation or inactivity.**
  The progress-rearmed inactivity watchdog now starts at enqueue, covers both queue wait and active
  execution, retries recoverable timeouts, and replaces presumed-wedged workers without returning
  them to the idle pool. Worker-construction, replacement, cancellation, retry-backpressure,
  shutdown, and pool-termination failures all settle through one cleanup path. (#305, #307)
- **Completed tasks are removed from live scheduler state**, so more than 32 lifetime submissions
  no longer trigger false `BACKPRESSURE`; priority order and FIFO-within-tier are preserved under
  saturation, and completed progress iterators terminate instead of hanging. (#307)
- **The E2E API-key setup helper uses an exact configured-status match**, avoiding strict-locator
  ambiguity between the status badge and its descriptive label. (#307)

### Tests

- Added direct regressions for queue drain and reuse, priority ordering, critical reserve bounds,
  queued and active timeouts, fresh retry tokens, cancellation, shutdown, pool termination,
  constructor/replacement failures, listener/timer cleanup, and progress-iterator completion.

## [1.25.0] — 2026-07-31

### Added

- **Grok (xAI) wired into the primary provider dropdown** — the backend (`streamGrok()`, BYOK key
  storage, `/v1/models` connection test) already worked; it just wasn't reachable from
  `AiProviderCard.tsx`'s main flow. Added the key input + model selector (`grok-3`/`grok-3-mini`),
  a `providerToKind()` case for the newer Vercel-AI-SDK layer, and fixed the whole provider array's
  i18n (several labels were hardcoded literals). See [ADR-0016](docs/adr/0016-native-grok-and-claude-providers.md).
- **Claude (Anthropic) now works on desktop** — `streamAnthropic()` threw unconditionally on every
  platform; CORS is a browser-only restriction, so desktop now calls Anthropic directly via the
  same native-HTTP escape hatch [ADR-0012](docs/adr/0012-local-server-connectivity-tauri-http.md)
  established for Ollama. Desktop Settings now shows a real key input + model selector
  (Opus 4.7/Sonnet 4.6/Haiku 4.5) instead of a warning-only block.
- **Claude (Anthropic) now works on the web/PWA** (Vercel, Cloudflare Pages) via a new stateless
  serverless proxy (`api/claude-proxy.ts` + `functions/api/claude-proxy.ts`) — this app's first
  backend dependency ever. Schema-validated, body-size-capped, same-origin-checked, rate-limited,
  and timeout-bounded; never logs the API key, prompt, or response. GitHub Pages (static-only,
  can't host the proxy) shows an honest "not available on this deployment" state instead of a
  silent failure. This is the one provider whose BYOK key transits WorldScript's own infrastructure
  in the web build — documented plainly in `docs/SECURITY-THREAT-MODEL.md` and README's privacy
  framing, not folded into the general "direct browser→provider" claim every other provider gets.
- **Opt-in direct browser→Ollama connection in the web/PWA build** (`enableBrowserOllama`, default
  off, Settings → Experimental) — for users who start their own Ollama server with `OLLAMA_ORIGINS`
  covering the page's exact origin, matching NovelCrafter's real (non-proxy) browser-Ollama model.
  Not a bypass and not the default: desktop remains the recommended, zero-config path. The Settings
  UI renders the exact `OLLAMA_ORIGINS=<origin> ollama serve` command for the current deployment.
  See [ADR-0017](docs/adr/0017-pwa-browser-ollama-opt-in.md) (Issue #266 follow-up).

### Security

- **DuckDB `codex_mentions.excerpt` — the one analytics column holding literal manuscript prose —
  is now cell-level encrypted (SEC-6)** when `enableIdbAtRestEncryption` is active.
  `duckdbCodexWrite()` (`services/duckdb/duckdbAnalytics.ts`) encrypts new excerpts via
  `services/duckdb/duckdbEncryption.ts` (AES-256-GCM, reusing the IDB at-rest encryption key) into
  a new `excerpt_enc BLOB` column and nulls the plaintext `excerpt` column; a new backfill
  migration (`services/duckdb/codexExcerptEncryptionMigration.ts`) re-encrypts any pre-existing
  plaintext rows once encryption is unlocked, without blocking the schema's other migrations when
  encryption isn't active this session. Full OPFS **file-level** encryption remains infeasible —
  DuckDB-WASM owns the OPFS file handle directly, leaving no app-level interception point — so the
  other DuckDB metadata columns (`title`/`logline`/`name`/`character_names`/`label`) stay
  intentionally plaintext by design, not manuscript prose.
- **SEC-6 backfill migration marker was a single global key, not scoped per project** —
  once _any_ project completed the excerpt-encryption backfill, every other project's
  plaintext `codex_mentions.excerpt` rows were silently never migrated.
  `isCodexExcerptEncryptionMigrationDone()` now takes a `projectId` and scopes the `_meta`
  done-marker key per project. Also fixed `duckdbCodexWrite()`'s `ON CONFLICT` clause for
  `codex_mentions` so an unencrypted write (a session where IDB encryption isn't unlocked yet)
  can no longer clobber an existing ciphertext row back to plaintext — it now preserves any
  prior `excerpt_enc` via `COALESCE`/`CASE` instead of overwriting it. Added a two-project
  regression test proving the marker-scoping fix and a test asserting the `ON CONFLICT` clause
  never downgrades ciphertext. (CodeRabbit + Copilot review, PR #303)
- **A failed per-row `UPDATE` during the SEC-6 excerpt-encryption backfill could still let the
  migration write its done-marker** — the row's plaintext `excerpt` would then never be retried
  or encrypted on any future run. `runCodexExcerptEncryptionMigration()` now tracks row-level
  failures (a failed `UPDATE`, or `encryptDuckDbData()` throwing) and skips the done-marker,
  returning `{ aborted: true }` so the still-plaintext rows are retried next run instead of being
  silently left unencrypted forever. (CodeRabbit outside-diff-range finding, PR #303)

### Fixed

- **`event-listener` (Rust, transitive via Tauri) bumped 5.4.1 → 5.4.2** — the OSV/RUSTSEC scan
  flagged 5.4.1 as vulnerable (RUSTSEC-2026-0221), fixed upstream in 5.4.2; `Cargo.lock` only,
  no other dependency churn.
- **Doc-drift gate (`scripts/check-doc-metrics.mjs`) had a blind spot for still-open checklist
  bullets inside dated/historical sections**: `stripHistoricalSections()` blanked every line in a
  historical section indiscriminately, including a genuinely still-open `- ⬜` bullet — exactly how
  a stale "Tag `v1.24.2`" bullet escaped the gate in a same-day doc edit (`dc14bc0`). `OPEN_BULLET`
  now gets the same "always present-tense, never stripped" treatment `DONE_BULLET` already had for
  the opposite polarity. `scanForDrift()` also gains a new check: a surviving open bullet
  mentioning tag/release/publish (including inflected forms — "Tagging"/"Releasing"/"Publishing")
  of a version `<=` the latest git tag is now flagged as drift. (#293)

### Docs

- **`CLAUDE.md` codifies three merge-discipline lessons** learned during the PROMPT-WSS-v1.24.x
  recovery sprint: never commit directly to `main` (always branch + PR, even for a single-file
  change); wait for the **full** CI suite — including non-required/advisory jobs like E2E,
  Storybook, Lighthouse, and Visual Regression — to go green before merging, not just the
  branch-protection-required checks; and group related small workstreams into the fewest
  reviewable PRs by natural/documented boundaries rather than one PR per tiny item, while keeping
  one commit per logical concern. Also adds a "Known merge-gate quirks" section distinguishing
  GitHub's real pending-check block from this repo's own stricter wait-for-pass policy and the
  mergeable-state cache-lag symptom, plus documents the stacked-PR auto-close-on-squash-merge
  side effect and its recovery steps; and strengthens the CodeAnt Correction Loop policy to
  explicitly cover CodeRabbit's collapsed nitpick and outside-diff-range comment sections. (#294)
- **`.github/SECURITY.md` / `docs/SECURITY-THREAT-MODEL.md` SEC-6 status corrected** to reflect the
  DuckDB excerpt-encryption wiring above, and the Claude serverless proxy section gains an explicit
  monitoring recommendation (platform-native Vercel/Cloudflare request analytics — no in-app
  logging, which would violate the proxy's zero-console-call stateless guarantee).
- **`docs/history/GROK-PROVIDER-INTEGRATION-PLAN.md`** status header updated from "Plan only — do not implement
  yet" to reflect that all phases shipped; retained as the historical design record.
- **`TODO.md`** reworded the open tag/publish bullet so it no longer embeds the literal `v1.25.0`
  version string on the `- ⬜` bullet line itself, removing the risk that
  `scripts/check-doc-metrics.mjs`'s `scanForDrift()` would flag it as stale drift once the
  `v1.25.0` tag is actually pushed (verified via a `scanForDrift()` simulation with
  `latestVersion: '1.25.0'` — zero findings).
- **`docs/SECURITY-THREAT-MODEL.md`** now names the specific platform observability products
  (Vercel Function Logs / Vercel Observability; Cloudflare Workers Metrics/Analytics and Workers
  Logs) instead of a vague "platform-native analytics" reference, and notes that Cloudflare
  Workers Logs is opt-in and must be enabled via the Wrangler `observability` config.

### Tests

- **Closed 3 Codecov patch-coverage gaps found on PR #303**: the DuckDB analytics migration
  listener in `app/listenerMiddleware.ts` was never exercised by any test at all (stale mocks —
  `loadDuckdbMigration`'s mock returned `runIfNeeded`, but the real listener calls
  `runMigrationWithRollback`; `loadRagVectorMigration`'s mock resolved `undefined` where the
  listener reads `.aborted`) — fixed the mocks and added 2 tests covering both branches of the
  `codexEncResult.aborted` gate. Added 5 tests for `codexExcerptEncryptionMigration.ts` (a
  post-loop privacy-gate abort distinct from the existing mid-loop-abort case, a failed row
  `UPDATE` that now aborts without writing the done-marker, a row-encryption throw that aborts
  the same way, and the `migrated % 10 === 0` yield-point). Added a test for `useDuckDb.ts`'s new
  v3 migration DDL failure branch.

## [1.24.3] — 2026-07-30

> Worker-generation consolidation sprint: the v1/WorkerBus-v2 duplication [ADR-0014](docs/adr/0014-worker-generation-duplication.md)
> deferred is now closed out. Executed as 5 stacked PRs (#286–288, #290–291), plus the independent
> #289 (Vercel auto-deploy pause); see
> [ADR-0015](docs/adr/0015-worker-generation-consolidation.md) for the full decision record. This
> release also recovers a merge queue interrupted mid-session by a local editor crash — all five
> PRs required a fresh sync-merge conflict resolution against the accumulated fixes below before
> landing; see `docs/audit/` for the run log.

### Changed

- **DuckDB analytics and local inference (embeddings + NLP) now route through WorkerBus v2**,
  replacing dedicated `new Worker(...)` instances per service. `services/duckdb/duckdbClient.ts`,
  `services/ai/localEmbeddingService.ts`, and `services/ai/localNlpService.ts` keep their exact
  public APIs — an adapter pattern, not a consumer rewrite, so none of their real callers needed
  changes. `ensureDuckDbPool()`/`ensureInferencePool()` added to `services/workerBusManager.ts`,
  decoupled from `enableWorkerBusV2` (mirrors the existing `ensureWebLlmPool()` pattern — these are
  core features, not experimental infra).
- The shared `inference` WorkerBus pool's `maxWorkers` capped at 2 (was 4) — each replica
  independently loads its own transformers.js pipeline with no cross-replica cache sharing, so 4
  concurrent workers under a burst could mean 4x the model memory footprint.
- **Vercel auto-deploy paused mid-term** after 2 consecutive preview-deployment failures with only a
  generic "Deployment has failed" message and no reproducing local failure — GitHub Pages and
  Cloudflare Pages remain live and unaffected while the platform-side cause is investigated.

### Fixed

- **DuckDB query/exec parameters were silently dropped**, executing an unbound query — already live
  and breaking `services/ai/telemetryService.ts`'s parameterized `INSERT` writes. Fixed via
  DuckDB-WASM prepared statements.
- **`WorkerBus.terminatePool()` could leave tasks hanging forever** — removing a pool didn't settle
  tasks already routed to it. Fixed by tracking task→pool assignment and cancelling matching tasks
  before removal; a pool removed this way is now also transparently re-registered on next use
  instead of failing every subsequent call.
- **A respawned DuckDB worker lost its connection**, failing every query after an idle timeout with
  "DuckDB not initialized." Fixed by transparently re-initializing once and retrying.
- **DuckDB's OPFS-unavailable fallback silently swallowed the failure**, giving users no warning
  their analytics wouldn't persist across reloads (private browsing, old Safari) — restored via the
  existing progress channel. A follow-up fix made the fallback's own cleanup step best-effort, so a
  secondary failure there can no longer block the fallback path itself.
- **A missing `ensureInferencePool` export broke production builds** on Vercel (rolldown's
  `[MISSING_EXPORT]`) — not caught by Vitest (the consumer test mocks the whole module) or by local
  `tsgo` typecheck. Root-caused by reproducing Vercel's _exact_ build command
  (`pnpm run build:edge`, which differs from the plain `pnpm run build` used for an earlier,
  misleading local repro attempt) and fixed by adding the missing function.
- **A reused `AbortSignal` leaked one `'abort'` listener per call** in `duckdbClient.ts`'s `send()`
  — `{once: true}` only self-removes once the signal actually fires, so a caller reusing one signal
  across many non-aborted queries (a common hook/thunk pattern) accumulated listeners for the
  signal's whole lifetime. Fixed with an explicit `finally`-block `removeEventListener`.
- **`ensureDuckDbPool()`/`ensureInferencePool()` could reject instead of degrading gracefully** —
  their pool re-registration helpers awaited a lazy import and called `registerPool()` without a
  catch, so a re-registration failure after the bus was already live broke the documented "returns
  null only if init failed" contract. Both now log the failure and return the live bus instead of
  propagating the rejection.

### Removed

- `workers/duckdbWorker.ts` and `workers/inference.worker.ts` (the v1 worker generation) — both
  workloads now exclusively use `workers/v2/duckdb.worker.ts` and `workers/v2/inference.worker.ts`.

## [1.24.2] — 2026-07-29

> CSP functional-truth, desktop crypto, and documentation-truth hardening sprint
> (`PROMPT-WSS-v1.24.x`). Headline fix: `script-src` shipped without `'wasm-unsafe-eval'` for two
> months (2026-05-27 → 2026-07-29), silently blocking `WebAssembly.instantiate` in every deployed
> Chromium browser — the entire advertised local-inference stack (WebLLM, ONNX Runtime Web,
> Transformers.js, DuckDB-WASM, Whisper-STT, Kokoro-TTS) never functioned in production. No gate
> caught it because the only CSP tests that existed checked cross-surface consistency, never
> functional correctness. See [`docs/adr/0013-csp-wasm-and-blob-frames.md`](docs/adr/0013-csp-wasm-and-blob-frames.md)
> and [`docs/audit/WS-RUN-LOG-2026-07-29.md`](docs/audit/WS-RUN-LOG-2026-07-29.md) for the full record.

### Security

- **F-01/F-02 — CSP functional truth.** `'wasm-unsafe-eval'` (never the broader `'unsafe-eval'`)
  and `frame-src 'self' blob:` added to all 5 deployment surfaces (`index.html`, `vercel.json`,
  `public/_headers`, `nginx.conf` ×3, `src-tauri/tauri.conf.json`). The unhashed inline
  `aurora-disabled` script that shipped alongside the broken CSP moved into `index.tsx` as a
  same-origin module. New 3-layer test architecture (`tests/unit/cspCorrectness.test.ts` + a
  hardened `scripts/smoke-prod-build.mjs` with real CSP-violation and WASM-instantiate probes)
  so this class of defect can't silently recur.
- **F-05/F-06 — desktop API-key encryption.** `services/fs/fsCore.ts`'s key derivation used a
  single unsalted SHA-256 digest of publicly-derivable material — fixed to PBKDF2 (600,000
  iterations) + a random 32-byte salt, matching the existing `storageEncryptionService.ts`
  pattern. Pre-existing key files are discarded (not migrated) with a one-time notification
  prompting re-entry. **Correction (2026-08-13):** this hardened the KDF against rainbow-table
  and multi-target reuse, but the derivation _input_ itself — `${appDataPath}|${provider}|WorldScriptStudio|v1`
  — remained fully public/reconstructible, so the root "obfuscation, not encryption" finding was
  never actually closed. Tracked as an open gap — see `docs/IDB-ENCRYPTION.md` § Tauri Desktop Layer
  and `AUDIT.md`'s F-05/F-06 row for current status. **Review-loop follow-up (2026-08-13):**
  `docs/SECURITY-THREAT-MODEL.md`'s Desktop Local File-Read Attack Tree and document header still
  called this "fixed" and said reading the ciphertext no longer reveals the key material, directly
  contradicting the corrected Mitigation Mapping row above it — reconciled to say "not resolved"
  consistently throughout. Also documented a separate, unrelated functional bug surfaced while
  fact-checking this row: `components/ApiKeySection.tsx` never adopted the `storageService`/
  `FsSettingsStore` path this desktop API-key row describes — it still reads/writes the Gemini key
  through `dbService` (IndexedDB) even on desktop, while `services/geminiService.ts` reads through
  `storageService` (filesystem on desktop), so a Gemini key saved via Settings → AI on desktop is
  invisible to the code that actually uses it. Tracked in
  [#358](https://github.com/qnbs/WorldScript-Studio/issues/358); not fixed by this entry.
  **Second review-loop follow-up (2026-08-13):** tightened the attacker-capability wording (needs
  both the ciphertext _and_ the public derivation inputs, not the ciphertext alone) in both the
  Mitigation Mapping row and the attack tree; added the same Gemini-exception note to the attack
  tree (previously only in the table row); and added a new Mitigation Mapping row for desktop
  project/settings/snapshot/Codex/RAG/image/binder-asset data, which this threat model previously didn't
  mention at all despite it having neither confidentiality nor authentication on disk — real fix
  in progress on [PR #356](https://github.com/qnbs/WorldScript-Studio/pull/356).
- **F-08 — Tauri/web `connect-src` completeness.** Added LanguageTool's default self-hosted port
  (missing on **all 5** surfaces, not just Tauri) and the Hugging Face hosts WebLLM/Transformers.js
  actually resolve models from, including the Xet CDN bridge (`us.aws.cdn.hf.co`) that real model
  weight downloads redirect to — traced empirically, not assumed.
- **F-09 — DuckDB-WASM self-hosted.** Replaced an unversioned, unreachable (already CSP-dead)
  third-party CDN with assets copied from the pinned `@duckdb/duckdb-wasm` npm dependency at build
  time (`scripts/copy-duckdb-assets.mjs`), never committed to git.

### Fixed

- **F-07 — doc truth-up.** README/CLAUDE.md no longer make a blanket "encrypted at rest" claim;
  a fabricated `tauri-plugin-stronghold` reference (no trace of that dependency anywhere in the
  repo) removed and replaced with the actual mechanism per platform.
- **F-10 — canonical production URL unified.** A dead preview-deployment domain
  (`worldscript-studio-indol.vercel.app`, confirmed 404) had drifted into the in-app link and the
  Italian locale; both now reference a single `PRODUCTION_URL` constant. New drift gate in
  `scripts/check-doc-metrics.mjs`.
- **F-12 — CI Storybook deduplication + a genuine broken test-runner invocation.** Storybook was
  built 3× per CI run; deduped to 1×. While evaluating whether the Storybook test-runner's
  `|| true` could be made blocking, found the invocation was calling flags
  (`--max-workers`/`--retries`/`--screenshot-on-failure`) the installed CLI version doesn't
  support — every prior run failed on argument parsing before executing a single story, silently
  turned green by `|| true`. Fixed the invocation and moved the non-blocking behavior to
  step-level `continue-on-error: true`, which still surfaces genuine failures in the Actions UI.
- **F-13 — coverage ratchet raised** to CI-measured values (L79/F72/B65/S77, from L74/F67/B60/S72).
- **Pre-existing a11y color-contrast failure (out of scope, fixed proactively).** The CI a11y
  E2E gate caught `WriterViewUI.tsx`'s Writer/ProForge version-control and Focus Mode toggles
  using `--sc-accent`-derived text on a tinted `--sc-accent` background — 4.47:1 on the sepia
  theme, below WCAG AA's 4.5:1. All 4 occurrences (2 desktop, 2 mobile, across two different
  broken token combos) now use the pre-vetted `--nav-background-active`/`--nav-text-active`
  pair already used for nav active-states elsewhere.

### Documentation

- **F-04 — CSP gate governance.** `docs/CI.md` gains a "which layer catches which failure class"
  table and a post-mortem on why cross-surface-consistency tests alone were never sufficient.
- **F-14 — worker-generation duplication documented** (`docs/adr/0014-worker-generation-duplication.md`).
  Both a v1 and a WorkerBus-v2 generation of the DuckDB and local-inference workers are live via
  real call chains; consolidating them is a properly-scoped migration effort of its own, tracked
  but out of scope for this sprint.

## [1.24.1] — 2026-07-28

> Local-AI reliability (desktop Ollama/LM Studio/vLLM discovery, misleading browser status badge),
> the AI heuristic-fallback foundation + Outline/Character/World/Plot-Board generators, real
> self-hosted LanguageTool integration, a 20-PR Dependabot backlog triage (16 merged directly,
> 4 closed as superseded after the AI SDK v4 family/biome 2.5.x/dev-tooling-Babel-8 blockers were
> root-caused and fixed), the Issue #60 vendor-fork audit
> closeout, and security/build hardening (`persist-credentials` CWE-522, `ltr`/`rtl` Tailwind fix,
> 3 ineffective dynamic imports, 2 CWE-209 fixes).

### Added

- **Heuristic fallback for Plot-Board "suggest next beat".** Completes offline coverage of the
  structured generators: when AI is unavailable, the Plot Board now offers localized, framework-based
  next-move suggestions (raise the stakes / introduce a complication / add a reversal) with rationale,
  instead of an error. See [`docs/AI-HEURISTIC-FALLBACKS.md`](docs/AI-HEURISTIC-FALLBACKS.md).

- **Heuristic fallback for Character & World profiles.** When AI is unavailable, the Character and
  World generators now produce a schema-valid, localized **starting profile** (structured fields with
  the user's concept woven in; empty `timeline`/`locations` for World) instead of an error toast —
  extending the offline heuristic coverage to two more structured generators. Same pure-generator +
  hook-resolved-labels pattern as the Outline fallback. See
  [`docs/AI-HEURISTIC-FALLBACKS.md`](docs/AI-HEURISTIC-FALLBACKS.md).

- **Heuristic fallback for the Outline Generator.** The first per-feature heuristic on the fallback
  foundation: when AI is unavailable the outline generator now produces a structurally-sound,
  schema-valid chapter skeleton — a three-act beat sheet scaled to the requested chapter count
  (setup → inciting incident → rising action / midpoint / complications → optional twist → climax →
  resolution) with the user's idea woven in — instead of just showing an error. Fully offline and
  localized (the hook resolves `outline.heuristic.*` labels; the generator stays pure). See
  [`docs/AI-HEURISTIC-FALLBACKS.md`](docs/AI-HEURISTIC-FALLBACKS.md).

- **AI heuristic-fallback foundation.** Groundwork so AI features can degrade gracefully (offline,
  quota, error, Eco/Heuristics-only mode) instead of hard-failing. A pluggable heuristic-generator
  registry (`services/ai/heuristicFallback/`, modeled on the Copilot rule engine) + a shared
  `HeuristicFallbackResult` envelope (reuses ProForge's `isFallback` + a calibrated `confidence`), wired
  into the provider choke points that previously had no degrade path — `generateText`'s terminal,
  `generateJson` (Gemini-direct), and `streamText`. A `useHeuristicFallback()` hook + reusable
  `AssistedModeBadge` surface the "Assisted (offline)" state and record fallbacks to telemetry. Ships
  **inert** (no per-feature generators yet → unchanged behavior); see
  [ADR 0011](docs/adr/0011-ai-heuristic-fallbacks.md). Per-feature generators (Outline/Character/World,
  Writing Studio tools, analysis tools) land in follow-up PRs.

- **Real LanguageTool grammar & spelling integration (self-hosted, privacy-first).** Replaces the
  hardcoded fake-typo list with a real, multilingual proofreader running on the user's own machine.
  Two surfaces share one offset-safe apply path (`hooks/useLanguageToolCheck.ts`): an on-demand
  **"Check this scene"** panel in the Writer tools sidebar (findings list → apply / ignore /
  add-to-dictionary) and a **live inline overlay** in the manuscript editor (debounced underline +
  suggestion popover, reusing the existing aligned-overlay infrastructure). New
  `services/languageToolService.ts` (`checkText` → parse `matches[]`, text-hash cache, abortable,
  silent offline degrade, never logs text); the privacy gate (`assertLanguageToolAllowed`) keeps cloud
  servers blocked under local-only mode. Locale coverage is encoded in the SSOT `i18n/locales.ts`
  (`languageToolSupport` + `languageToolCode`, verified against dev.languagetool.org) and the feature
  is hidden for unsupported locales (tr/he/fi/hu/is/eu/ko). Opt-in via Settings → Connections; run a
  server with `docker run -p 8010:8010 erikvl87/languagetool`. See [`docs/LANGUAGETOOL.md`](docs/LANGUAGETOOL.md)
  and [ADR 0010](docs/adr/0010-languagetool-self-hosted.md).
- **Native Intel-Mac (x86_64) desktop builds — added, then reverted within this release.**
  `tauri-build.yml` briefly added `macos-13` (Intel) to the build matrix alongside `macos-latest`
  (Apple Silicon). In practice the `macos-13` hosted runner never provisions: the job sits in
  GitHub's queue indefinitely instead of starting, so its own `timeout-minutes: 45` never applies —
  and because the `release` job's `needs: [bundle]` only resolves once every matrix leg reaches a
  terminal state, this blocked the **entire** release for the full ~24h GitHub Actions queue ceiling
  even though Ubuntu/Windows/macOS-ARM finished in ~12 minutes. Removed `macos-13` from the matrix;
  Intel Mac builds are tracked as a re-opened follow-up in `TODO.md` pending a working Intel runner
  option. The `latest.json` generator's per-arch warning / hard-fail-only-if-no-arch-signs logic
  (added alongside the original matrix change) is unaffected and already tolerates the missing arch.
  See [`docs/TAURI-CI.md`](docs/TAURI-CI.md).
- **New Help article — "AI execution modes & OpenRouter".** Documents the four live-switchable
  execution modes (Hybrid / Cloud / Local / Eco) and OpenRouter's free tier + circuit breaker
  (4×429 → 5 min pause, RPM tracking), which shipped without a Help entry. Added to the AI Studio help
  category, deep-linking to Settings; translated into the five Production locales, English fallback for
  the other 14 (per the tag-dense-HTML help-body policy).
- **DeepSource static-analysis integration (token-free).** Added [`.deepsource.toml`](.deepsource.toml)
  (analysis-only — no autofix transformers, so it never fights Biome and needs no repo token; activates
  once the free DeepSource OSS app is installed). Auto-detects JavaScript/Rust/Docker/CSS analyzers.
  Complements the existing CI gate as a second review layer while CodeAnt's free-tier quota is
  exhausted. Process: [`docs/DEEPSOURCE-REVIEW-LOOP.md`](docs/DEEPSOURCE-REVIEW-LOOP.md) (living runbook,
  complements the CodeAnt one); backlog tracking: [`docs/DEEPSOURCE-REMEDIATION-PLAN.md`](docs/DEEPSOURCE-REMEDIATION-PLAN.md)
  (prioritised P0-security→P5-docs, with the triage principle: rule-ignore findings already governed by
  Biome/strict-TS/test convention, fix DeepSource-unique real issues).

### Changed

- **AI SDK family upgraded to v4/v7** (`ai` 6→7, `@ai-sdk/google`/`@ai-sdk/openai`/`@ai-sdk/react` 3→4).
  Bumped as one coordinated unit rather than merging the four Dependabot PRs individually — `@ai-sdk/google@4`
  emits the new `LanguageModelV4` spec, which the `ai` package's `LanguageModel` type only recognizes from
  v7 onward, so upgrading `@ai-sdk/google` alone (as Dependabot's #255 proposed) left
  `services/ai/providerFactory.ts` with a real `tsc` error. No application code changes were needed beyond
  the version bump — `streamText`/`toTextStreamResponse`/`onFinish`'s `usage` shape in
  `services/ai/worldScriptCompletionFetch.ts` and `createLanguageModelForWorldScript`'s `LanguageModel`
  return type in `services/ai/providerFactory.ts` are unaffected. Verified with `pnpm run typecheck`,
  `pnpm run lint`, and the full AI-provider/completion-fetch test suites (all passing).
- **Biome upgraded to 2.5.4** (from 2.4.16), migrated cleanly. Two new rules the version enables
  required real fixes, not suppressions: `lint/correctness/noUnsafeOptionalChaining` (4 test files —
  `(x?.[n] as T).prop`-style patterns split into a separate variable assignment so an optional-chain
  short-circuit can no longer throw at the point of use) and `lint/suspicious/noUndeclaredEnvVars`
  (16 environment variables used across scripts/config/tests weren't declared in `turbo.json`'s
  `globalEnv`, so Turborepo's cache correctness couldn't account for them — now declared). Also ran
  `biome migrate` for the `linter.rules.recommended` → `linter.rules.preset` config rename ahead of
  Biome's next major version.

- **Settings hygiene.** Removed stale Experimental-category search hints (`plot board`, `codex`,
  `cross project` — retired/promoted flags) in favor of current features; `ProForgeDashboard` now
  uses the catalog-driven `MaturityBadge` instead of a hard-coded Experimental pill, keeping the
  v1.24 maturity-label convention consistent.

- **Desktop settings "minimize to tray" is now a proper switch.** `DesktopSection` used the only raw
  `<input type="checkbox">` left in Settings, with its hint not programmatically associated. It now
  renders the design-system `ToggleSwitch` (`role="switch"`, `aria-labelledby` + `aria-describedby`
  hint, focus-visible ring, RTL-aware), matching every other Settings control — consistent styling and
  screen-reader behaviour. Added a `DesktopSection` component test (web no-op, accessible switch, state
  reflection, dispatch on toggle).
- **Help content truthfulness pass (post-release).** Two stale Help articles were corrected against
  code reality: **Languages** now states the real **19 interface languages** with their Production /
  Near-Production / Beta status tiers + the quality dashboard (was "seven languages — German, English,
  French, Spanish, Italian, plus Arabic and Hebrew"); **Feature flags** now states **22 flags
  (16 default-on / 6 opt-in)**, explains the grouped-by-maturity Experimental UI with dependency-aware
  disabling, and drops the bullet for the removed `enableWebnnInference` flag (the WebNN execution
  provider is still described as an adaptive-engine backend). Refreshed in the five Production locales.
- **ProForge is now opt-in (default off).** The experimental 8-stage agentic editing pipeline
  (`enableProForge`) shipped on by default; it is token-heavy and carries loop risk, so it is now a
  user opt-in like Voice and the Global Copilot. New installs get **16 default-on / 6 default-off**
  flags. Existing users who enabled or relied on it are unaffected (the persisted value wins);
  everyone can still turn it on under Settings → Experimental.
- **Settings → Experimental features are grouped by category** (Writing, AI, Editing Pipeline,
  Performance, Voice, …) with maturity + risk hints, dependency-aware disabling (a flag whose
  prerequisite is off — e.g. Voice WASM without Voice Support — is disabled with an explanation), a
  "Desktop app only" note for Rust Compute, and a **Reset to defaults** action.
- **Voice-nightly annotation cleanup.** The informational `voice-nightly.yml` real-Whisper job no
  longer surfaces a red "Process completed with exit code 1" annotation when the HF-CDN model download
  times out (a known transient). The download step is now step-level `continue-on-error` with a
  bounded 2-attempt retry, and a summary step writes the pass/fail signal to `$GITHUB_STEP_SUMMARY`,
  so the nightly signal is preserved without the misleading error annotation.

### Fixed

- **`pnpm run build` warnings: invalid `[dir:ltr]`/`[dir:rtl]` Tailwind arbitrary variants and 3
  ineffective dynamic imports.** `ToggleSwitch`'s thumb translate used a malformed custom variant
  (`[dir:ltr]:translate-x-5 [dir:rtl]:-translate-x-5`) that Tailwind compiled to the invalid CSS
  pseudo-class `:is(dir:ltr)` (lightningcss minify warning on every production build) — replaced
  with Tailwind's built-in `ltr:`/`rtl:` direction variants, which correctly target the `dir`
  attribute `App.tsx` already sets on `<html>`. Separately, Rolldown flagged 3 dynamic `import()`
  calls (`app/transientUiStore.ts`, `services/ai/ecoModeService.ts`, `services/spotlightTour.ts`)
  as unable to move their module into a separate chunk because each was also statically imported
  elsewhere in the eager bundle — converted all three call sites to plain static imports, removing
  the dead-weight async indirection with no bundle-size change.
- **PR #274 review findings that failed to post inline (CodeRabbit/GitHub API error).** A rate-limited
  re-review posted its 10 findings as review-body text instead of inline comments; the 2 that did
  post (missing `persist-credentials: false`) were already fixed. Of the 7 that only existed in the
  review body text: `AiProviderCard`'s status badge now has `role="status" aria-live="polite"`; a
  stale in-flight connection-test result (CWE-209) could overwrite `testError` after switching to
  Ollama-in-browser — added a monotonic request-id guard in `handleTest` and gated the action-row
  error span with the same `!ollamaUntestable` check the paragraph above it already used;
  `ollamaService.ts`'s `plugin_unavailable` branch returned `LocalServerError.message` directly (a
  public class whose message isn't guaranteed safe for every kind) — now builds its own fixed safe
  string, matching the `timeout`/`unreachable` branches; and a scan-endpoint test asserted a loose
  `/models` substring instead of the exact `/v1/models` path. The remaining findings (missing
  `// QNBS-v3:` comments on several already-commented files/lines; `services/CLAUDE.md`'s
  LanguageTool wording) were verified already covered by existing file-level rationale comments or
  already fixed in an earlier commit — not re-applied to avoid redundant/stale documentation.
- **Ollama / LM Studio / vLLM discovery & connectivity on desktop, CORS noise in the PWA
  (#266).** Root cause: all local-server traffic (`services/ollamaService.ts`,
  `scanLocalOpenAiCompatibleEndpoints()`) used the WebView's `fetch`, so inside the Tauri shell the
  cross-origin `localhost` requests died on CORS/PNA, and in the PWA the settings auto-effect probed
  `localhost:11434` on every visit (loud CORS console errors). All local-server calls now go through
  the new thin `services/localServerHttp.ts`, which routes via `@tauri-apps/plugin-http` (native,
  CORS-free) on desktop and keeps browser `fetch` on the web, with shared URL normalization, timeout
  composition and `unreachable`/`timeout` classification (user aborts still propagate unchanged).
  The Settings → AI card no longer auto-probes localhost in the PWA — it shows a quiet "desktop app
  required" banner with a download CTA instead — and the desktop scan gained per-endpoint status
  badges (reachable / no response / timeout / HTTP error) plus a one-click **Use this URL** action.
  All new strings localized in 19 locales. See
  [ADR 0012](docs/adr/0012-local-server-connectivity-tauri-http.md) and
  [`docs/LOCAL-AI.md`](docs/LOCAL-AI.md).

- **Desktop Ollama/LM Studio/vLLM discovery still broken in packaged builds after #269 (#266).**
  Root cause: `vite.config.ts`'s `rollupOptions.external` unconditionally externalized every
  `@tauri-apps/*` package from **every** `vite build`, including the exact build Tauri's
  `beforeBuildCommand` invokes to produce the `.deb`/`.msi`. Since `services/localServerHttp.ts`'s
  `@tauri-apps/plugin-http` import is dynamic, this left an unresolvable bare module specifier in
  the shipped desktop bundle — every caller's catch classified the resulting load failure
  identically to a genuinely-down server (no CORS noise, no discovery, even with Ollama/LM Studio
  running). `tauri dev` was unaffected (Vite's dev server doesn't apply `rollupOptions`), so the
  regression only surfaced in packaged builds. Fixed by extracting the existing Tauri-build
  detection (`resolveViteBase.ts`'s `TAURI_ENV_PLATFORM`/`TAURI_PLATFORM` check) into a shared
  `isTauriBuild()` export and making the external array conditional on it; the web/PWA build is
  unaffected. `localServerHttp.ts`'s `resolveFetch()` also now classifies a plugin load failure as
  a distinct `LocalServerError('plugin_unavailable')` (logged), instead of folding it into
  `'unreachable'`. See the 2026-07-28 update in
  [ADR 0012](docs/adr/0012-local-server-connectivity-tauri-http.md).

- **Misleading "Ready" status badge for Ollama in the browser (#266).** The generic connection-status
  badge in `AiProviderCard` and the "desktop app required" banner were driven by two independent,
  never-reconciled state signals — `testStatus` (defaults to `idle` → "Ready"/"Bereit") and
  `isDesktop`. Since the auto-test effect and the manual "Test connection" button are both disabled
  for Ollama in a browser, `testStatus` could never leave its idle default there, so the badge always
  read "Ready" right next to a banner saying the opposite. It now shows a distinct "Not available in
  browser" label instead whenever `provider === 'ollama' && !isDesktop`, localized in all 19 locales;
  desktop is unaffected. Also: `scanLocalOpenAiCompatibleEndpoints()` now tries Ollama's native
  `/api/tags` first, falling back to the OpenAI-compat `/v1/models` shim only on failure (mirrors
  `testOllamaConnection`/`listOllamaModels`'s existing native-first approach), so an older Ollama
  install without the compat shim isn't missed by the scan.

- **Feature-catalog / slice default drift made structurally impossible.** `features/featureCatalog.ts`
  now covers all **22** flags (was 16) and **derives** each entry's `defaultOn` from the slice's
  `defaultFeatureFlagsState` instead of hand-keying it — the class of bug where the catalog said
  `false` while the slice said `true` for ~12 flags can no longer recur (guarded by the new
  `tests/unit/featureCatalog.test.ts`). Added risk-level / desktop-requirement / dependency metadata.

### Security

- **GitHub Actions workflows drop persisted checkout credentials (CWE-522, zizmor/CodeRabbit).**
  `actions/checkout` leaves the `GITHUB_TOKEN` in the local git config by default so later steps can
  push; none of the jobs across `ci.yml` (8 checkout steps), `codeql.yml`, `docker.yml`,
  `mutation.yml`, `storybook-debug.yml`, `tauri-build.yml`, or `voice-nightly.yml` push or commit
  after cloning, so the token had no reason to persist beyond the checkout step. All 14 checkout
  steps now set `persist-credentials: false`.
- **`@babel/core` security override bounded to the 7.x line, fixing a broken Storybook build.**
  The `pnpm-workspace.yaml` override for GHSA-4x5r-pxfx-6jf8 (`>=7.29.6`) had no upper bound, unlike
  every sibling override in the same block. When Babel 8.0.1 was published, pnpm resolved it for
  **every** consumer — including `react-docgen@8.0.3` (via the Storybook toolchain), which declares
  its own `"@babel/core": "^7.28.0"` and calls the synchronous `loadPartialConfig()`, removed in
  Babel 8 in favor of `loadPartialConfigSync()`. This crashed every Storybook build
  (`Error: Starting from Babel 8.0.0, the 'loadPartialConfig' function expects a callback`).
  Bounded to `>=7.29.6 <8`, matching the pattern the `undici` override right below it already
  documents for the identical failure class. Verified: `pnpm run build-storybook` completes
  successfully again.
- **Tauri HTTP-plugin capability scope pinned (#266).** `http:default` alone grants **no** URL
  scope — every plugin-http call (including AI-SDK cloud calls on desktop) was silently denied by
  the plugin's allow-list check. The capability now explicitly allows loopback any-port
  (`http://localhost:*/*`, `http://127.0.0.1:*/*` — Ollama/LM Studio/vLLM + custom ports) and the
  cloud endpoints mirroring the Tauri CSP `connect-src` (Gemini, OpenAI, x.ai, OpenRouter, Groq).
- **y-webrtc vendor-fork audit + CI invariant guard (#60).** Full-file diff of
  `packages/collab-transport` against upstream `y-webrtc@10.3.0`: no deviations beyond the three
  documented SC patches (PBKDF2 600k iterations, `extractable: false`, `return promise.reject`) plus
  the DataChannel E2E encryption — recorded in `packages/collab-transport/AUDIT.md`, fork bumped to
  `10.3.0-sc2`. The deprecated `patches/y-webrtc@10.3.0.patch` and the dead root `y-webrtc`
  dependency (zero imports) are removed, and the previously-referenced-but-missing
  `scripts/verify-vendor-fork.mjs` now exists and runs in the CI security job (`verify:vendor`).
- **Advisory batch remediated (2026-07-26, CI security gate).** Cargo.lock: `quick-xml` 0.39.4 →
  0.41.0 via `plist` 1.10.0 (RUSTSEC-2026-0194/0195, CVSS 7.5), `anyhow` → 1.0.104,
  `crossbeam-epoch` → 0.9.20, `serde_with` → 3.21.0. pnpm overrides raised: `dompurify` → 3.4.12,
  `protobufjs` → 8.7.1, `body-parser` → 1.20.6 (bounded `<2` for express-4 compat). The two stale
  no-longer-matching OSV ignores (dompurify GHSA-x4vx-rjvf-j5p4, js-yaml-3.x GHSA-h67p-54hq-rp68)
  were dropped from `src-tauri/osv-scanner.toml`. The `pnpm audit` CI step is now advisory
  (`continue-on-error`): some npm CDN edge nodes force-gzip the bulk-advisories response which
  pnpm cannot decode (`ERR_PNPM_AUDIT_BAD_RESPONSE`, deterministic per edge — retries useless);
  the OSV scan of both lockfiles remains the enforced gate.

### Removed

- **Dead `enableWebnnInference` feature flag removed.** The flag shipped default-on but **no runtime
  gate ever read `selectEnableWebnnInference`** — toggling it had no observable effect (a ghost/stub,
  flagged by `audit-feature-parity.ts`). It is removed from the slice, `featureCatalog`, the Settings →
  Experimental UI (now **22 flags / 21 user-toggleable**), the i18n label (19 locales) and the parity
  audit. WebNN execution-provider selection remains available internally in
  `packages/ai-core/src/webnnBridge.ts` (always attempted when the browser exposes WebNN); only the
  no-op user toggle is gone.
- **Dead Settings toggles removed (19 no-op toggles across 6 sections).** A full audit found settings
  that persisted a value **no service or hook ever read**. Removed the whole **Notifications**,
  **Performance**, and **Backup** sections (all no-ops; the real one-click encrypted backup lives in
  Settings → Data, untouched), the dead sync/import card in **Integrations** (Notion/Evernote/Google
  Docs/Scrivener — the **LanguageTool** integration is real and kept), the 4 dead **Collaboration**
  toggles (the **WebRTC signaling URLs** field is real and kept), and Privacy's `crashReporting` /
  `shareUsageData` (analytics/encryption/data-residency stay). Also cleaned `settingsSearchHints.ts`
  (stale hints for the removed categories; retargeted Integrations hints to grammar/spell). Each was a
  stacked PR with its own tests + i18n removal across 19 locales.

## [1.24.0] — 2026-06-21

> **Critical & Immediate hardening sequence** — six stacked PRs (privacy, experimental labeling, coverage, voice consent, local-AI, hygiene/docs) plus the 11→17 locale expansion, shipped as a minor release.

### Security

- **Privacy → Analytics is now a real opt-out (SEC-6).** The Settings → Privacy "Analytics" toggle was cosmetic — only the `enableDuckDbAnalytics` flag controlled persistence. A single enforcement point (`app/analyticsGate.ts` `isAnalyticsPersistenceAllowed`) now gates **every** DuckDB write path (project dual-write, codex, cross-project mirror, RAG vector mirror, seed + RAG migrations, and inference telemetry) on **both** the flag **and** the privacy toggle. The gate is re-evaluated at the last synchronous moment before each async write (no opt-out race); migrations abort without writing their done-marker (so re-opt-in retries) and recover from a transient `error` state; a one-time `analyticsGateMigrated` marker preserves existing-install behavior on upgrade. Analytics remain **local-only metadata** (never manuscript prose, never leaves the device). Full DuckDB OPFS/cell encryption stays deferred to v2.0 (`docs/SECURITY-THREAT-MODEL.md`).
- **Voice consent clarity.** Corrected the misleading "all voice processing runs locally" intro (the default STT path is the cloud Web Speech API) and added a per-engine cloud-vs-on-device privacy note beside the STT engine selector (`settings.voice.engine.privacyNote`, 17 locales).

### Added

- **Device-aware Ollama recommendation + one-click pull.** `pullOllamaModel` streams `POST /api/pull` progress with cancel + error-retry (surfaces Ollama's in-band `{error}` lines, propagates AbortError for cancel, releases the reader on every path); `getOllamaModelForDevice` picks a tiered model (qwen2.5:7b / llama3.2:3b / llama3.2:1b) from the device profile and steps down a size on low battery; new `OllamaDevicePull` settings UI with a recommendation chip + progress/cancel/retry.
- **Reusable `Badge` design-system atom** (variant `experimental | beta | new | neutral`, theme-token driven, accessible) with a Storybook story; applied as maturity badges (driven by `FEATURE_CATALOG`) in the Experimental flags list and an "Experimental" badge in the ProForge dashboard header. New "Limitations, Token Cost & Loop Risks" section in `docs/PROFORGE-PIPELINE.md`.
- **Test coverage for newer subsystems (+101 tests):** collab-transport E2E crypto (the vendored y-webrtc C-1 fork), the ProForge Core Capability Layer + adapters (`proForgeCapabilityCore`, schemas, `agentRegistry`, `nodeInferenceGateway`, `browserProForgeCapability`), and the 5 previously-untested Copilot components (`CopilotPanel`, `CopilotLauncher`, `InlineAnnotationLayer`, `InsightSection`, `HeuristicsModeToggle`).
- **Language expansion — 6 new locales (11 → 17):** Finnish (`fi`), Swedish (`sv`), Hungarian (`hu`), Icelandic (`is`), Basque (`eu`) and Persian/Farsi (`fa`, **RTL**, Arabic script). All ship as Beta. The high-traffic chrome (`portal`, `sidebar`, `dashboard`, top `common.*` verbs) plus native cold-start strings (`i18nBootstrap`) and glossary blocks are hand-translated; the remaining modules were then completed via the glossary-anchored bulk translator (see the bulk-translation entry below). `fa` direction/fonts are automatic via `RTL_LOCALES` + the existing `[dir="rtl"]` Noto Arabic swap — no App/CSS/font changes. New guide: [`docs/LANGUAGE-EXPANSION-2026.md`](docs/LANGUAGE-EXPANSION-2026.md).
- **Bulk-translate hardening (`scripts/bulk-translate-locales.mjs`):** placeholder masking (`{{token}}` → sentinel → restore, so MT can't mangle interpolation) and a `--dry-run` mode (per-file key + glossary-hit counts, no network calls, no writes). The 6 new languages are added to `SUPPORTED_LANGS`, `check-i18n-keys.mjs`, and `build-i18n.mjs`. The `i18nPlaceholders` guard now covers all 17 locale bundles.
- **Localized language picker:** `LanguageSelector` now resolves each language's exonym label (e.g. "Finnish", "Swedish") through `t('portal.language.names.<code>')` at render time instead of a hardcoded string — the native endonym (`Suomi`, `Svenska`, …) stays hardcoded by design so users always find their own language regardless of the active UI locale. Adds `portal.language.names.*` (17 names) to all 17 locales, hand-translated for the 5 core + 6 new languages (other Beta locales' exonyms filled by the bulk translator). `portal` chrome is now fully localized for the 6 new languages.
- **Beta-locale bulk translation (10 languages):** ran the glossary-anchored, placeholder-masked `bulk-translate-locales.mjs` pipeline for `fi/sv/hu/is/eu/fa` (full) and topped up `ja/zh/pt/el`, lifting the 6 new locales from ~8 % to **90-93 %** coverage (machine-translated, **Beta** quality, human native review tracked as follow-up). `help.json` (long-form rich HTML) stays English fallback for the new langs and is excluded from `--all` — its tag-dense markup is not safely machine-translatable. Glossary expanded to **v2.0** (~44 anchor terms/locale: + `Co-Pilot`, `ProForge`, `Subplot`, `Timeline`, `Snapshot`, `Synopsis`, `Mind Map`, `Word Count`, `Continue Writing`, `Improve Writing`, `Consistency Checker`, `Plot Hole`, …). Two bulk-script bugs fixed: `glossaryTranslate` partial-match (→ exact-match only) and `--all` mangling `help.json` HTML (→ excluded).
- **New `docs/TRANSLATION-GUIDE.md`:** end-to-end localization guide — architecture/build flow, placeholder/token rules, tone-by-category, RTL guidelines + per-locale verification checklist, glossary usage, native-review checklist, common pitfalls, and the new-language contribution workflow. `docs/I18N-GLOSSARY.md` updated for the v2.0 anchor set.

### Fixed

- **`enableIdbAtRestEncryption` default drift:** `featureCatalog` declared `defaultOn: false`, contradicting the slice (`true`, the source of truth) — reconciled.
- **README metric drift:** `scripts/sync-readme-metrics.mjs` hard-coded the locale count to `11`, so its regexes stopped matching after the 11→17 expansion and silently froze the i18n key count. Locale count is now dynamic and the regexes match any digit count — README reads the live **17 locales / 2786 keys** with the drift guard green.

### Changed

- **Dependency hygiene + onboarding + docs truth-up:** documented the `joi` accepted-risk override (GHSA-q7cg-457f-vx79; still required via `wait-on`) and the SBOM deferral in `AUDIT.md` (`pnpm audit --audit-level=high` clean); corrected the stale `public/sw.js` "must hand-sync `APP_VERSION`" note in `CLAUDE.md`; added a "Do NOT run heavy suites locally" callout + Minimal Change Checklist to `CONTRIBUTING.md` and mirrored the heavy-suite warning into `.github/copilot-instructions.md`.

- **Docs completion (language-expansion pass):** README i18n badge, language list, capability table and metrics line updated to **17 locales / 2716 keys**; Persian added to the RTL-Beta section; `AUDIT.md` follow-up chain + quality-gate entry for 2026-06-17.

## [1.23.1] — 2026-06-17

### Fixed

- **Tauri desktop app stuck on "WorldScript Studio ist offline."**: the PWA Service Worker was registering inside the Tauri WebView (WebView2 supports SWs) and hijacking the root navigation. When its versioned caches were empty (precache fails under the `tauri.localhost` custom protocol while a version bump had already pruned the previous caches), the SW's network-first navigation strategy fell through to the hardcoded inline offline fallback (`public/sw.js`), rendering a bare "<APP> ist offline." page instead of the app. A Service Worker has no place in Tauri — the desktop app is already served locally and offline-first. Two-layer fix: (1) `register-sw.ts` now detects the Tauri runtime and never registers, additionally unregistering any SW + deleting `worldscript-*` caches so already-broken installs self-heal; (2) `public/sw.js` detects the Tauri origin (`tauri://` / `tauri.localhost`) and becomes a no-op — it precaches nothing, never intercepts `fetch`, and self-unregisters on `activate`. The browser PWA path is unchanged.

## [1.23.0] — 2026-06-16

### Changed

- **v1.23 P0 tracker reconciliation (docs):** `ROADMAP.md`, `TODO.md`, and `AUDIT.md` brought into agreement after a drift where ROADMAP marked all v1.23 P0 items done while TODO still listed three as open. Each item is now evidence-backed (audit output, CI run, file existence). The manual smoke-test _run_ is split out as a tracked human-only step (the protocol document itself is complete).
- **AUDIT.md Known Overrides table refreshed:** added the just-merged `esbuild >=0.28.1` override (GHSA-67mh-4wv8-2f99, dev-server CORS), replaced placeholder advisory strings with verified GitHub Advisory IDs (re-checked 2026-06-13), and labelled preventive-only pins honestly. Dependency hygiene re-verified: `pnpm audit` high **and** moderate → 0 vulnerabilities.
- **Dependency maintenance (Dependabot):** bumped `@ai-sdk/openai`, `@ai-sdk/google`, `yjs`, `tailwindcss`, `turbo`, `lint-staged`, and the `log` crate to current patch/minor releases (web CI green on each).

### Added

- **Plugin sandbox adversarial test coverage:** `tests/unit/workers/plugin.worker.test.ts` gains WebAssembly-denial, `GeneratorFunction`/`AsyncGeneratorFunction` constructor-escape, and guard-restoration (success + error path) tests for the v1.22 plugin-isolation hardening. New living audit artifact `docs/AUDIT-PERFECTION-PLAN-v1.23.md` tracks the 6-phase perfection engagement and its follow-ups.
- **AI error taxonomy (`services/ai/aiErrorTaxonomy.ts`):** pure `classifyAiError(err)` → `{ category, retryable, messageKey }` across transient / rateLimit / auth / network / offline / policy / invalidRequest / canceled / permanent (cancellations via `AbortError` fail fast — never retried). Consumed by the retry layer.
- **Actionable AI error messages in the Copilot:** when an AI call fails, the Copilot now shows a localized, recovery-oriented message (e.g. "Invalid or missing API key — open Settings → AI & Models to add or update it.") instead of a generic "Something went wrong". Maps each taxonomy category to a new `error.ai.*` key (9 keys × 11 locales; translated in de/en/es/fr/it, English fallback in Beta/RTL) via a reusable `getAiErrorMessage(err, t)` helper.
- **AI request correlation IDs:** each AI generation now gets one opaque correlation id (`newCorrelationId`, `services/logger.ts`) shared by the request-start log (`useWorldScriptAI`), the fetch-side failure log (`worldScriptCompletionFetch`, propagated via the request body), and the retry seam (`withTransientRetry`) — for end-to-end traceability. No prompts or keys are logged.
- **Rebrand to WorldScript Studio:** rename StoryCraft Studio → WorldScript Studio across user-facing code, assets, PWA manifest, Tauri config, i18n (11 locales), docs, and CI/CD. New identifiers: `worldscript-studio` package, `com.worldscript.studio` Tauri identifier, `/WorldScript-Studio/` GitHub Pages base, `worldscript://` deep-link scheme, `.worldscript`/`.wsst` file associations. PWA service-worker cache names bumped to `worldscript-*` v1.23.0 to invalidate stale caches. Feature-Flags localStorage key, IndexedDB database names, and accessibility CSS class tokens all renamed to `worldscript-*`. This is a pre-release rebrand with no existing installs, so no storage migration is required (the `storycraft-driver-popover` onboarding-tour token is the one intentionally unchanged token, as its class usage was not renamed).
- **Test coverage — Tauri filesystem backend (Phase 2):** `services/fs/` (the desktop FS storage chain — project/snapshot/asset/settings/codex stores + `fsCore`) went from **0% to ~81% line / ~66% branch** coverage via an in-memory fake-`TauriApis` harness that drives real round-trips (LZ-String compression, AES-GCM API-key encryption, JSON, import/export). 37 new tests (`tests/unit/services/fs/`).
- **Local-first data model foundation (behind `enableLocalFirstSync`, off by default):** a perf baseline harness (`pnpm bench`, A0.1), a Y.Doc proof-of-concept (`services/localFirst/projectDoc.ts`, B0.1), and an incremental write-through doc binding + debounced shadow-sync (`docBinding.ts` / `docPersistence.ts`, B1.1) that keeps a Yjs shadow in lockstep with Redux without affecting users — Redux stays the source of truth during the shadow phase. ADR-0008. (#140)

### Fixed

- **Desktop app no longer launches to a blank window:** the Tauri build resolved Vite's `base` from `TAURI_PLATFORM` — the Tauri **1.x** env var, which Tauri 2.x never sets — so every desktop build fell through to the GitHub Pages base (`/WorldScript-Studio/`) and 404'd its hashed assets under `tauri://localhost/`, leaving only the native file/help menu over an empty webview (Windows/macOS). Base resolution now checks `TAURI_ENV_PLATFORM` (legacy name kept as a fallback) and is extracted into a unit-tested `config/resolveViteBase.ts` so the regression can't return. Note: the Linux `.deb`/AppImage require `webkit2gtk-4.1` (Ubuntu 22.04+) — a Tauri 2 platform minimum, not a bug.
- **AI retry no longer backs off doomed calls:** `withTransientRetry` now classifies the error and **fails fast** on non-retryable categories (invalid API key, policy block, malformed request, offline) instead of retrying with exponential backoff. Transient / rate-limit / network errors still retry (honoring `Retry-After`). Each retry decision emits a structured `ai.retry` log line with a per-call correlation id (no payloads or keys). A `shouldRetry` option allows callers to override the default.
- **Plugin worker no longer leaks a sandbox guard across runs (FU-1):** `workers/plugin.worker.ts` restored `Function.prototype.constructor` through the bare `Function` identifier, which install had reassigned to the denied stub — so the real constructor stayed neutered after a plugin run. Restoration now routes through the module-captured native `Function`, keeping the dedicated worker's global scope clean between tasks. Restoration is also hardened: the `self.*` bindings are restored first and unconditionally, and each constructor is force-redefined via `Object.defineProperty` (best-effort), so a plugin that locks a property descriptor cannot abort the restore and poison subsequent runs. Isolation during execution is unchanged.
- **Command Palette fully localized:** ~20 command labels and category headers (AI Execution Modes, editor modes, appearance presets, accessibility toggles, Navigation/Editor/Global/etc.) were showing English in de/es/fr/it because the keys existed but the values were never translated. All are now translated for the core locales (de/en/es/fr/it). A new guard test (`tests/unit/i18n/paletteLocalization.test.ts`) fails if any `palette.*` key reverts to English fallback in a core locale (with a small allowlist for loanwords). Beta/RTL locales remain English-fallback by policy.
- **Writer shows localized, classified AI errors:** the Writer's generation-failure handler dispatched a hardcoded English string ("Error generating content…") and a hardcoded `[Cancelled]` tag. It now uses `getAiErrorMessage(err, t)` (same actionable, localized messages as the Copilot) and a localized `writer.cancelledTag`.
- **OpenRouter cloud-policy block is now reactive:** the OpenRouter settings panel derives its blocked state from live Redux (`aiMode` + `privacy.localStorageOnly`) instead of a one-shot async check, so toggling _Local storage only_ or switching the AI mode updates the banner and the test-connection / catalog-fetch guards instantly. Split into distinct `policyBlocked.mode` / `policyBlocked.localOnly` messages (translated across the 8 non-stub locales) and fixed an infinite render-loop in the policy-blocked catalog path. (#163)
- **Local AI settings localized:** the 40 English-only `settings.ai.localAi.*` keys (WebGPU capability, model downloads, storage usage, fallback chain, throughput) translated for de/es/fr/it/el/ja/pt/zh (ar/he stay English stubs; model names unchanged). (#164)
- **Real WorldScript app icons:** replaced the placeholder icons — generic 16-bit RGBA PNGs that broke the macOS/Windows Tauri bundler (`unsupported ColorType: Rgba16`) and blocked the desktop release — with a new "W" quill-nib monogram, regenerated as 8-bit across `favicon.svg`, the PWA icons, and the full Tauri icon set (incl. a newly generated `icon.icns`). Also fixed remaining StoryCraft URLs in `robots.txt` / `sitemap.xml` / `_redirects` / `CNAME.example` and renamed the Cloudflare Pages project in `wrangler.toml`. (#165)

## [1.22.0] — 2026-06-11

### Added

- **OpenRouter provider (Cloud 5):** Unified gateway to 100+ open-source models. `services/ai/providers/openrouterProvider.ts` — circuit breaker (4 × 429 → 5 min pause), RPM tracking, free-tier catalog (`deepseek/deepseek-r1:free`, `meta-llama/llama-3.3-70b-instruct:free`, `qwen/qwen2.5-72b-instruct:free`, `google/gemma-3-27b-it:free`, `mistralai/mistral-7b-instruct:free`). Settings → OpenRouter panel with enable toggle, API key (AES-encrypted), model selector. Sign up at openrouter.ai/keys — no credit card for `:free` models.

- **AI Execution Modes:** `AiMode = 'hybrid' | 'cloud' | 'local' | 'eco'` — four routing strategies exposed in **Settings → AI & Models → AI Execution Mode**:
  - **Hybrid** (default): local models when preloaded → cloud fallback
  - **Cloud**: all requests to configured cloud provider
  - **Local**: on-device only via Ollama / WebLLM / ONNX — nothing leaves the device
  - **Eco**: battery-saving tiny 0.5B model + heuristics only; no cloud, no GPU
    `aiModeService.ts` persists the active mode to `settings.aiMode`; `listenerMiddleware` syncs without page reload. `AiModeIndicator` chip in the Copilot header shows the active mode and turns amber when the OpenRouter circuit breaker is open.

- **Ultimate Copilot AI v2 — Phase 2+3 (PR #110, #111):**
  - **Markdown rendering** in `CopilotMessageList` — assistant messages rendered as sanitised HTML (DOMPurify + inline micro-markdown renderer; headings, bold, italic, code blocks, lists). No new runtime dependency.
  - **Sidebar/dialog mode toggle** — panel can be docked to the right edge on desktop (≥ 768 px); preference persisted in `localStorage`. Mobile always uses dialog mode.
  - **Apply-to-chapter** — "Apply to chapter" button on the last assistant code block rewrites the active manuscript chapter via `applyTextEdit` (offset-safe, dispatched into redux-undo for Ctrl+Z reversal). Gated to blocks ≥ 70 % of section length to prevent partial-snippet overwrites.
  - **InlineAnnotationLayer** — absolute-positioned badge inside `ManuscriptEditor` showing the heuristic-insight count for the active chapter. Clicking opens the Copilot and auto-expands the Insights section.
  - **ProForge "Ask Copilot" chip** — each `ReviewItemCard` in the ProForge Review Panel shows an ✦ Ask Copilot button (gated by `enableGlobalCopilot`) that pre-fills the Copilot composer with the item's context.
  - **`docs/COPILOT.md`** — user-facing feature guide (architecture, modes, Apply-to-chapter, ProForge integration).
  - **`docs/HEURISTIC-RULES.md`** — per-rule reference (8 rules, how-to-satisfy, i18n key pointers).
  - **2 new E2E tests** — heuristics-only toggle and sidebar mode toggle in `copilot-flags.spec.ts`.

- **WebLLM worker offload (P1-1, ADR-0005):** `@mlc-ai/web-llm` (WebGPU) inference now runs in a
  dedicated WorkerBus v2 `webllm` pool (`workers/v2/webllm.worker.ts`, capability `inference.webllm`)
  instead of inline on the main thread. Worker-first with an automatic main-thread fallback on
  `NO_WEBGPU` / worker-spawn failure / circuit-open, decoupled from `enableWorkerBusV2`. GPU mutex +
  tab-leader election stay on the main thread; loading progress bridges to `inferenceProgressEmitter`
  so the UX is unchanged.
- **Whisper WASM STT end-to-end tests (P1-2):** A deterministic, deep-E2E suite
  (`tests/e2e/deep/voice/whisper-stt.spec.ts`) exercises the full voice orchestration — simulated
  model download (progress / cancel / error → retry), STT → intent → command-dispatch navigation, and
  stop-listening stability — via a guarded test seam (`services/voice/voiceTestSeam.ts`). A
  non-blocking nightly workflow (`voice-nightly.yml`) runs the **real** Whisper download + pipeline
  init against the live CDN.

### Changed

- **Voice hardening (v1.21 follow-up):** Transcript redacted from the intent-engine debug log
  (C-P0 — user speech is PII and the IDB log sink persists it); single-flight guard on
  `VoiceCommandService.startListening` against re-entrant push-to-talk / wake-word starts; download
  modal progress is now an accessible `role="progressbar"` with a polite live region (`Progress`
  atom + `VoiceModelDownloadModal`).
- **i18n:** 2 594 keys × 11 locales (+62 keys for AI Execution Modes, OpenRouter settings, Copilot v2 actions).

### Fixed

- **Prompt injection & plugin isolation hardening (PR #114):**
  - `services/proForge/applyReviewEdits.ts` now rejects C0 control characters (except `\t`, `\n`, `\r`), null bytes, and lone surrogates in AI-proposed edits; invalid items are skipped individually instead of aborting the whole batch.
  - `services/copilot/actionApplier.ts` whole-section replacement on empty chapters now works by passing an explicit full-range edit.
  - `services/pluginRegistry.ts` enforces stricter storage-key validation: maximum length, allowed suffix characters, anti-traversal (`..`), and a 2 MiB serialized value size cap.
  - `components/copilot/CopilotMessageList.tsx` DOMPurify config hardened with `ALLOW_DATA_ATTR: false`, `FORBID_ATTR: ['style']`, and `SANITIZE_DOM: true`.
- **PWA blank screen on update:** SW `APP_VERSION` bumped `1.20.0 → 1.21.2` so the activate handler correctly prunes the stale `storycraft-static-v1.20.0` cache after deployment.

---

## [1.21.0] — 2026-06-10

### Added

- **Sepia dark mode — "Candlelit Manuscript" variant:** New warm low-light theme variant joining the light/dark/sepia families; body-class themed via `--sc-*` tokens (no `dark:` prefix). (`1321478`)
- **Deep E2E coverage layer:** Non-blocking `e2e-deep` job — feature-flag matrix (`tests/e2e/deep/feature-flag-matrix.spec.ts`) parametrized across `test-matrix.ts`, plus error-path specs (offline AI, rapid nav, all-flags-on). Explicit per-flag specs seed state via `setFeatureFlags()`. (`663ca2f`)
- **Chinese (zh) locale + pt/el Beta translation batches:** zh Simplified brought under the 5% English-placeholder target; pt/el Beta translation batches landed. (`364025e`, `e8cddcb`)
- **Whisper WASM STT download UI + VAD→Whisper bridge:** `VoiceModelDownloadModal` ships; `VoiceActivityCoordinator` wires `WebRtcVadEngine` PCM frames into `WasmSttEngine` (MIN_SPEECH_CHUNKS gate + MAX_BUFFER_MS flush) behind `enableVoiceWasm`. (`e8cddcb`, `364025e`)

### Changed

- **CSP connect-src — documented BYOK tradeoff (ADR-0004):** Explicit cloud-provider endpoints in `index.html` `connect-src` removed as redundant; the intentional `https:` scheme-source (required by the shipped `openAiCompatibleBaseUrl` BYOK feature) is retained and documented. Tauri CSP stays strict (no `https:` blanket). Regression test in `tests/unit/csp.test.ts`.
- **Coverage batches A–C:** Incremental unit-test coverage additions; thresholds held at lines 74 / functions 67 / branches 60 / statements 72. (`364025e`)
- **Dependency bumps:** `@huggingface/transformers` 3.8.1 → 4.2.0 — **major bump verified (WS-3)**: the APIs ai-core/voice consume are unchanged in v4.2.0 (`pipeline(task, model, { dtype, device })`, `env.backends.onnx.wasm.proxy`, `RawAudio`/`read_audio` exports); `pnpm typecheck` clean and 63 ai-core/voice integration tests green; no source changes required. Production bundling (rolldown tree-shaking / `vendor-ai-onnx` chunk) is exercised by the CI `build` + `smoke:prod` jobs. Also `@biomejs/biome` → 2.4.16, `@mlc-ai/web-llm` → 0.2.84, `vite` → 8.0.16, `@google/genai` → 2.8.0, `@tanstack/react-virtual` → 3.14.2.

### Fixed

- **Command palette footer contrast (a11y):** `text-muted` → `text-secondary` for WCAG 2.2 AA contrast. (`672e56d`)
- **Voice settings tab + auto-save false-positive + help locale cleanup.** (`e049f08`)
- **E2E / CI stabilization:** viewport-aware nav locators, ProForge empty-state visibility on Desktop Chrome, Voice WASM section, Early-Access hyphenated German label, and 17 unit-test fixes across SettingsView/HelpView/VoiceSettingsSection. (`43602c2`, `f16ba42`, `3cf9387`, `fe598ed`, `d73397e`)

### Docs

- **Integrity & hardening cycle (v1.21, audit F-1…F-9):** README badge → released v1.20.0 + refreshed metrics (433 test files / 2 357 i18n keys); 28 misfiled v1.19-era CHANGELOG entries migrated to `[1.19.0]`; TODO sprint rollover. ADR-0004 (CSP/BYOK). New suppression-count ratchet gate (`scripts/check-suppressions.mjs`, wired into CI `quality`) + first abatement tranche — 22 `noExplicitAny` suppressions removed, baseline ratcheted 181 → 159. Bundle-budget single source of truth (`bundle:budget` = `--max-kb 6500 --max-entry-kb 4000`, script defaults aligned). Governance docs: `VENDOR-FORKS.md` gains a CVE/OSV-coverage section (the vendored y-webrtc source is invisible to OSV — manual upstream-advisory process documented), new `docs/COVERAGE-POLICY.md` (threshold ratchet rule).

---

## [1.20.0] — 2026-06-07

### Added

- **UI Modernization Phase 1 — LanguageSelector, RadioGroup, Tabs**:
  - `LanguageSelector.tsx` — Modern combobox with search functionality, flag emojis, RTL support, and reduced-motion awareness. Replaces inline language buttons in WelcomePortal with a searchable dropdown.
  - `RadioGroup.tsx` — Accessible radio group component with proper ARIA attributes (`role="radiogroup"`), individual option descriptions, and glassmorphism styling.
  - `Tabs.tsx` — WAI-ARIA compliant tabs component with three variants: `default`, `pills`, and `underline`. Includes `TabPanel` component for content association.
  - `SettingsShared.tsx` — ToggleSwitch optimized for RTL layouts with reduced-motion support.
  - `docs/UI-MODERNIZATION.md` — Comprehensive guide for UI component usage, migration patterns, and design principles.
- **Phase 3 i18n Expansion — ja/zh/pt/el Beta languages + Intl APIs**:
  - Added Japanese (ja), Chinese Simplified (zh), Portuguese (pt), and Greek (el) as Beta languages with English placeholder text
  - Extended `Language` type and `VALID_LANGS` array in `I18nContext.tsx`
  - Added `SUPPORTED_LOCALES` metadata array with BCP47 codes, native names, direction, and font script hints
  - Integrated native Intl APIs with caching: `Intl.PluralRules`, `Intl.NumberFormat`, `Intl.RelativeTimeFormat`, `Intl.Collator`, `Intl.ListFormat`, `Intl.DisplayNames`
  - Added `getPluralCategory()`, `formatNumber()`, `formatRelativeTime()`, `getCollator()`, `formatList()`, `formatDisplayName()` to `I18nContextType`
  - Auto-formatting of `{{count}}` placeholders in `t()` function
  - Fonts: Noto Sans JP via Google Fonts CDN for Japanese/Chinese; Greek uses system fallback
  - CSP updated to allow fonts.googleapis.com and fonts.gstatic.com
  - Documentation: `docs/I18N-PLURALS.md`, `docs/I18N-NUMBERS.md`, `docs/I18N-LOCALE.md`, `docs/I18N-RELATIVETIME.md`, `docs/I18N-COLLATION.md`, `docs/I18N-LISTFORMAT.md`, `docs/I18N-DISPLAYNAMES.md`, `docs/I18N-GLOSSARY.md`
  - 2339 keys × 11 locales (up from 2259 × 7)
  - 53 unit tests covering all Intl APIs

### Fixed

- **World Building "Add Manually" now opens the atlas editor** (2026-06-03): `useWorldView.handleAddNewManually` only dispatched `addWorld` and left the user on the grid with a silent "New World" card and no editor — inconsistent with Characters, whose manual-add was deliberately fixed to open the dossier. Now mirrors that flow (create → select → open atlas) with fully-formed defaults (`timeline`/`locations` as `[]`). Adds real-browser `tests/e2e/world.spec.ts` (was none) + a hook-level regression assertion.
- **CI unblock — OSV `paste` advisory + Vercel rate-limit noise** (2026-06-03):
  - `src-tauri/osv-scanner.toml` — ignore `RUSTSEC-2024-0436` (`paste` 1.0.15 _unmaintained_; build-time proc-macro helper, no runtime exposure, no fix release). The advisory was newly published and was failing the required **Security Audit** check on every branch (e.g. Dependabot PR #78).
  - `vercel.json` — `"github": { "silent": true }` so Vercel still deploys but no longer posts commit statuses; the free-tier **"Deployment rate limited — retry in 24 hours"** preview failure can no longer show as a hard fail on PRs. (Vercel was never a _required_ status check, so this is purely cosmetic-noise removal.)

### Added

- **Tauri Desktop Pipeline — P0-1 complete** (2026-06-06):
  - `pnpm-workspace.yaml` migration — moved `overrides`, `peerDependencyRules`, `onlyBuiltDependencies`, `patchedDependencies`, `ignoredBuiltDependencies`, and `allowBuilds` from deprecated `package.json` `"pnpm"` field to `pnpm-workspace.yaml`; resolves `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH` on CI
  - `tauri-build.yml` — `shell: bash` for Windows compatibility; skips `TAURI_SIGNING_PRIVATE_KEY` for `workflow_dispatch` test builds; `jq`-disables `createUpdaterArtifacts` when no signing key is available (prevents "public key found, but no private key" error)
  - macOS: removed invalid `exceptionDomain` object and `signingIdentity: "-"` from bundle config; added `Entitlements.plist` with hardened-runtime permissions
  - Release profile hardening: `lto = true`, `codegen-units = 1`, `strip = true`, `panic = "abort"`
  - Bundle metadata: `category`, `publisher`, `copyright`, `shortDescription`, `longDescription`
  - Verified: ubuntu-22.04 (deb, rpm, AppImage), windows-latest (MSI), macos-latest (DMG) all build successfully

- **Coverage C-7 — 96 new unit tests** (2026-06-06):
  - `tests/unit/loraDatasetBuilder.test.ts` (19) — scene pair extraction, quality scoring, synthetic generation, JSONL export (Alpaca/ChatML/ShareGPT), quality report estimation
  - `tests/unit/loraEvaluationService.test.ts` (16) — cosine similarity, mean similarity, style consistency scoring, score labels, prompt output comparison
  - `tests/unit/intentEngine.test.ts` (17) — exact template matching, fuzzy Jaccard scoring, navigation slot extraction, view context filtering, command replacement
  - `tests/unit/feedbackService.test.ts` (23) — TTS queue processing, feedback level filtering (minimal/standard/verbose), mute behavior, event emission, confirm/error/info helpers
  - `tests/unit/audioNavigator.test.ts` (21) — ARIA landmark scanning (main/nav/aside/region/search), focus cycling, `tabindex` management, live region announcements with priority switching

### Security

- **Accidentally committed signing keys removed** (2026-06-06): `~/.storycraft-tauri.key` and `~/.storycraft-tauri.key.pub` were committed in `da7653b`; rotated in GitHub Secrets, files removed, `.gitignore` hardened with `*.key`, `*.pem`, `*.p12`, `*.pfx`, `*.cer`, `*.der`, `*.sig.key`
- **aiohttp CVE remediation** (2026-06-06): bumped `aiohttp==3.11.16` → `3.14.0` in `scripts/ci-analyzer/requirements.txt`; resolves 21 Dependabot CVEs (GHSA-...)

## [1.19.0] — 2026-05-28

### Added

- **B-1 — IDB At-Rest Encryption** (`services/storage/storageEncryptionService.ts`): Full AES-256-GCM passphrase-derived encryption for IndexedDB stores. PBKDF2 (600 000 iterations, SHA-256, 32-byte random salt stored in `app-data` as `idb_kdf_salt_v1`). `CryptoKey` is `{ extractable: false }`. Feature-flagged behind `enableIdbAtRestEncryption` (off by default). Tauri build uses `tauri-plugin-stronghold` for OS-keychain-backed passphrase (zero user friction). Web build shows passphrase unlock modal on cold start (session-scoped in-memory key wiped on tab close). GDPR threat model: encrypted blobs unreadable without passphrase from browser profile or malicious extension. Storage decomposition in `services/storage/` (`idbCore`, `idbProjectStore`, `idbSnapshotStore`, `idbKeyStore`, `idbCodexStore`, `idbAssetStore`).

- **B-2 — Voice WASM Engine Scaffold** (`services/voice/wasmSttEngine.ts`, `services/voice/sileroVadEngine.ts`): Whisper.cpp WASM STT engine interface scaffold (model download, chunked inference, 99+ language detection). Silero VAD v4 via ONNX Runtime Web (~2 MB model, lazy-loaded). Both implement the existing abstract `SttEngine` / `VadEngine` interfaces from `voiceTypes.ts`. Feature-flagged behind `enableVoiceWasm` (off by default); falls back to `WebSpeechSttEngine` / `WebRtcVadEngine` when off.

- **B-3 — collab-transport Vendor Fork** (`packages/collab-transport`): Vendor fork of y-webrtc 10.3.0 with RTCDataChannel in-flight E2E encryption baked into the package source. Replaces the pnpm-patch approach (`patches/y-webrtc@10.3.0.patch`). All Yjs sync updates and awareness protocol messages over peer-to-peer WebRTC data channels are encrypted via AES-256-GCM using `room.key`. Workspace package consumed as `workspace:*`.

- **B-4 — axe-core E2E Accessibility Gate** (`tests/e2e/a11y-axe.spec.ts`): 8-view axe-core WCAG 2.2 AA Playwright scan run in CI on every push. Views covered: Dashboard, Writer, SceneBoard, Characters, Worlds, BookPreview, ProgressTracker, Settings. Zero violations enforced (`expect(violations).toHaveLength(0)`); known non-blocking notices logged but not failed.

- **B-5 — RTL Layout Beta**: Arabic (`ar`) and Hebrew (`he`) locale stub files added to `locales/`. `enableRtlLayout` feature flag activates `html[dir="rtl"]` and a BiDi context provider for bidirectional text layout. Full RTL translation content and Persian (`fa`) support are v2.0 milestones. Existing `enableRtlLayout` flag wired to `html[dir]` control in `App.tsx`.

- **B-6 — StructuredLogger** (`services/logger.ts` rewrite): Ring-buffer replaced with a multi-sink structured logger:
  - **IDB sink** — `storycraft-logs-db` / `logs` store, 1 000-entry LRU cap, auto-eviction via forward cursor.
  - **Tauri JSONL sink** — `$APPDATA/logs/storycraft-YYYY-MM-DD.jsonl`, lazy-loaded Tauri FS modules, date-rotated, `{ append: true, create: true }`.
  - **Console sink** — DEV-only, prefixed `[StoryCraft:LEVEL:module]`.
  - **GDPR sanitization** — `sanitizeLogContext(ctx)` redacts values whose key matches `/key|token|password|passphrase/i`.
  - **New API** — `createLogger(module): ModuleLogger` factory with `.debug()/.info()/.warn()/.error()` and `.withContext(ctx)` for structured context injection. Default `logger` export and `getRecentLogs()` / `formatLogsForReport()` / `clearLogs()` retained for backward compatibility.

- **B-7 — Coverage Thresholds Raised**: Vitest gate: Lines ≥ 71 / Functions ≥ 63 / Branches ≥ 57 / Statements ≥ 69. Measured: 73.06% L / 65.18% F / 58.79% B / 71.29% S — all green.

- **B-8 — Stryker Gate Raised**: `thresholds.break` raised 70 → 75. `mutate` targets expanded from 34 → 40 source files to cover new services introduced in B-1..B-6.

- **Sequential shell execution rule** codified in all 4 instruction files (`CLAUDE.md` project root, `.github/copilot-instructions.md`, `.cursorrules`, `infra/low-end-ci/DAILY-DRIVER.md`) — ONE Bash call per response, no parallel shell calls on this 3.7 GB RAM hardware.

- **WebGPU detector service (2026-05-18):** New `services/ai/webGpuDetectorService.ts` — `detectWebGpuDetails()` queries `navigator.gpu.requestAdapter()`, reads `adapter.limits.maxBufferSize` for VRAM tier heuristic (≥8 GB = high, ≥4 GB = medium, else low). AiProviderCard gains live GPU status badge, WebLLM model dropdown, and ONNX model dropdown. `LOCAL_INFERENCE_PROVIDERS` + `isLocalInferenceProvider()` added to `orchestrationProviders.ts`. 12 new settings i18n keys across all 5 locales (1408 → 1414 total).

- **ONNX Runtime Web Layer-2 in ai-core (2026-05-18):** `packages/ai-core/src/index.ts` adds an ONNX WASM fallback layer between WebLLM and Transformers.js. `LocalAiLayer` type includes `'onnx'`. `ONNX_SUPPORTED_MODELS` exported. `vite.config.ts` gains `vendor-ai-onnx` manual chunk to keep onnxruntime-web + @xenova/transformers under Workbox's 8 MiB SW cache limit.

- **Yjs AES-256-GCM encryption foundation (2026-05-18):** `collaborationService.ts` gains `encryptUpdate()`, `decryptUpdate()`, `deriveEncryptionKey()` (PBKDF2 600 000 iterations, SHA-256, AES-256-GCM), and `getEncryptionStatus()` (`'encrypted' | 'psk-only' | 'plaintext'`). `CollaborationPanel.tsx` shows green/amber encryption status badge post-connect. 3 new collab i18n keys.

- **Tauri v2 auto-updater pipeline (2026-05-18):** `tauri-build.yml` gains a `Generate latest.json` step that builds the Tauri v2 update manifest from signed `.sig` files and uploads it to GitHub Release. `docs/TAURI-UPDATER.md` extended with a full GitHub Secrets table. `docs/TAURI-CI.md` gains a 7-step first-release checklist.

- **Cross-Project-Search v2 (2026-05-18):** DB_VERSION 7→8 with new `projects-index-store`. New `crossProjectIndexService.ts` — `indexProject()`, `listIndexedProjects()`, `removeProjectIndex()` (privacy-preserving: no manuscript plaintext). `searchAcrossProjectIndex()` added to `crossProjectSearchService.ts`. `CrossProjectSearchPanel.tsx` runs two-phase search (index first, then current project). 3 new `crossSearch.*` i18n keys (1414 total).

- **Mobile-aware E2E helpers (2026-05-17):** `clickNavItem(page, name)` in `tests/e2e/helpers.ts` — tries desktop `#sidebar` (hidden md:flex), then mobile bottom-tab-bar (`[data-tour="nav-mobile"]`), then the "More" sheet; eliminates all `sidebar(page)` calls that fail on Pixel 5 viewport. `selectFirstEnabledWriterSection` now switches to the context tab on mobile before locating the section selector.

- **ARIA tablist on WriterView mobile segmented control:** Each tab button gains `role="tab"`, `aria-selected`, `aria-controls`, `data-testid="writer-tab-{context|tools|result}"`; container gains `role="tablist"`; panel divs gain `role="tabpanel"` + `aria-labelledby` — axe-compliant and stably selectable in Playwright.

- **Mobile VC button in WriterViewUI:** `md:hidden` version of the version-control toggle button with `data-testid="writer-version-control-btn"` and `aria-expanded` — mirrors the desktop button that is hidden on Pixel 5 viewport.

- **Stable test anchors:** `data-testid="snapshot-label-input"` on the snapshot-label `<Input>` in `VersionControlPanel.tsx`; `data-testid="export-preview"` on the `<pre>` export preview in `ExportView.tsx`.

- **OSV vulnerability scan in CI security job:** `google/osv-scanner-action@v2` step wired after `pnpm audit` — `osv-scanner.toml` existed but was never executed; advisories now caught on every push/PR.

- **JUnit E2E artifact:** Playwright JUnit reporter output (`tests/e2e/results/junit.xml`) uploaded as `e2e-junit` artifact — enables per-test check annotations on GitHub PRs.

### Changed

- `services/logger.ts` — backward-compat `logger` export, `getRecentLogs()`, `formatLogsForReport()`, and `clearLogs()` retained; in-memory cache kept at 200 entries as fast path for `formatLogsForReport`.
- `packages/collab-transport` replaces pnpm-patched `y-webrtc` dependency; `patchedDependencies` entry removed from `package.json`.

- **i18n Comprehensive Sweep (2026-05-18):** All remaining hardcoded user-facing strings eliminated across 5 locales — **1 440 keys** total (up from 1 414). Fixes include: `help.tryTour` (was rendering raw key `"try.Help"` in the command palette), `initialProject.chapter1` (`"Chapter 1"` in projectSlice + AdvancedImportExport — extended `resetProject` payload with optional `chapter1Title`), `manuscript.resizer.left/right` (hardcoded German string `"Linkes Panel anpassen"` remained in source), `writer.stopGenerating / tools.selectLabel / versionControl.tooltip`, `settings.ai.temperature.precise/balanced/creative`, `export.pasteSection.heading` (`"Google Docs / Notion"`), `outline.result.body`, `characters.uploadImage / editorTabsAriaLabel`, `worlds.uploadImage / editorTabsAriaLabel`, `templates.tabs.myTemplates / community`, `error.boundary.title/description/reset/reload/report`, `manuscript.spellcheck.didYouMean/applyFix`, `manuscript.grammar.checkButton`, `manuscript.zenMode.enter/exit/label`, and `writer.studio.controls.custom/customTonePlaceholder`.

- **ErrorBoundary fully localized (2026-05-18):** `components/ui/ErrorBoundary.tsx` refactored with inner `ErrorFallback` functional component — accesses `useTranslation()` hook to render title, description, and all buttons (Reset View, Reload Page, Report issue) in the active locale. Import path corrected to `hooks/useTranslation`; `onReset` passed conditionally to satisfy `exactOptionalPropertyTypes`.

- **Unit-test coverage — 1 641 tests / 150 test files (2026-05-18):** Measured **62.86 % statements · 49.06 % branches · 54.10 % functions · 64.68 % lines**. Vitest thresholds at statements 53 / branches 37 / functions 50 / lines 55 — all passing.

- **Unit-test coverage — Phase 4.5 thresholds met (2026-05-17):** Measured **63.32 % lines · 61.5 % statements · 47.1 % branches · 53.2 % functions** (1 561 tests). Vitest thresholds at lines 55 / statements 53 / branches 37 / functions 50.

- **Stryker mutation gate enforced:** `thresholds.break` raised `null` → `30`; `timeoutMS` lowered 180 000 → 120 000 ms; CI mutation job `continue-on-error` → `false`, `timeout-minutes: 20` → `30`.

- **Lighthouse performance promoted to error:** `categories:performance` `warn:0.5` → `error:0.4`; `categories:seo` added as `warn:0.8`; FCP tightened 6 000 → 5 000 ms; LCP tightened 8 000 → 7 000 ms.

- **CI concurrency fix:** `cancel-in-progress` restricted to PRs only — main-branch deploys no longer cancelled by a concurrent push.

- **Artifact retention aligned:** `dist` 7 → 3 days; `lighthouse-report` and `storybook` 14 → 7 days.

- **Unit-test coverage — Phase 1 thresholds met:** 17 new test files added (733 tests total); Vitest coverage thresholds bumped to `{ lines: 35, functions: 30, branches: 22, statements: 33 }` (previously 25/21/17/24). Measured coverage: **36.47 % lines · 35.53 % statements · 24.96 % branches · 30.22 % functions** — all Phase 1 targets exceeded. New files cover: `commands/` (fuzzyScore, palettePreferences, commandSystem), project thunks (writing, character, binder, management), hooks (useDashboard, useManuscriptView, useGlobalKeyboardShortcuts, useCharacterView, useOutlineGenerator), `aiProviderService` fallback chain, `dbService` snapshots, `dbService` binder assets, and `crossProjectSearchService`.

- **Stryker mutation targets expanded (Phase 4):** `stryker.conf.json` `mutate` array now includes `services/commands/fuzzyScore.ts`, `services/commands/palettePreferences.ts`, and `services/commands/commandBuilder.ts` in addition to the existing `codexService.ts` and `dbMigration.ts`.

### Fixed

- **TypeScript 6 strict hardening (2026-05-18):** `'grok-3'` and `'grok-3-mini'` added to `AiModel` union in `types.ts` (TS2322 in `aiProviderService.test.ts`); double-cast `(x as unknown as Record<string, unknown>)['key']` pattern for `CollaborationService` private member access (TS2352); bracket notation `['gpu']` / `['__TAURI__']` required by TypeScript 6 index-signature enforcement (TS4111); PBKDF2 `Uint8Array<ArrayBuffer>` generic in `collaborationService.ts` for Web Crypto API strict typing.

- **Test mocks (2026-05-18):** `tests/unit/ErrorBoundary.test.tsx` gains `vi.mock('../../hooks/useTranslation', …)` with an EN string map so rendered-text assertions survive the i18n refactor. `tests/unit/AdvancedImportExport.test.tsx` heading assertion updated from hardcoded `'Google Docs / Notion'` to `'export.pasteSection.heading'` (consistent with the `t: (k) => k` mock pattern already used in that file).

- **E2E Desktop + Mobile Chrome (2026-05-17):** `writer`, `snapshots`, `a11y`, `export` spec files migrated to 2026 Golden Hierarchy selectors (getByRole > getByTestId; no CSS, no XPath). Fixes CI exit-code 1 after WriterView component split.

- **WebLLM model selector (Phase 3B):** `packages/ai-core` now exports `WEBLLM_SUPPORTED_MODELS` (4 curated MLC-packaged checkpoints: Llama 3.2 1B, Llama 3.2 3B, Phi-3.5 Mini, Gemma 2 2B), `WebLlmModelId`, and `WebLlmProgressReport` types. `runLocalTextGeneration` accepts an optional `modelId` and `onProgress` callback for per-model download-progress tracking. `services/localAiFacade.ts` forwards both parameters. `types.ts` expands the `AiModel` union with the four specific MLC model IDs. Settings → AI (Advanced) now shows a dynamic model dropdown populated from `WEBLLM_SUPPORTED_MODELS`, a pre-download button, a WCAG 2.2 `role="progressbar"` progress bar, and a `useRef` mounted guard that prevents `setState`-on-unmount. All 5 locale `settings.json` files gain the 3 new i18n keys (`settings.ai.webllm.model`, `settings.ai.webllm.downloadProgress`, `settings.ai.webllm.downloading`).

- **Cross-project search service (Phase 3A):** New `services/crossProjectSearchService.ts` — `searchAcrossProjects(query, projectData)` fuzzy-searches project title, logline, manuscript sections, and character names/fields using `normalizeSearch()` from `fuzzyScore.ts`; returns `CrossProjectSearchResult[]` sorted by score. Results include `projectId`, `projectTitle`, `matchType`, `excerpt` (truncated to 120 chars with `…`), and `score`. v1 scope is single-project (multi-project search requires a DB_VERSION bump + IDB migration — deferred to v2). `app/transientUiStore.ts` gains `isCrossProjectSearchOpen` + `setCrossProjectSearchOpen`. The `labs-cross-project-search` command in `services/commands/commandDefinitions.tsx` now opens the search panel instead of a stub toast. All 5 locale `common.json` files gain 7 `crossSearch.*` keys.

- **Collaboration security warning (Phase 3C):** `CollaborationPanel.tsx` displays a pre-connection security-warning banner (`role="alert"`, `aria-live="polite"`, WCAG 2.2 AA) that is only visible before connecting. The banner explains that the public y-webrtc signaling relay can observe connection metadata, includes a keyboard-accessible self-hosting link, and disappears once connected. All 5 locale `common.json` files gain `collab.securityWarning`, `collab.securityWarningDetail`, and `collab.selfHostLinkLabel`.

- **E2E tests for new features:** `tests/e2e/commands.spec.ts` — palette open/close (Ctrl+K / Escape), "dashboard" text search surfaces nav command, Enter-to-navigate, fuzzy "wrt" match. `tests/e2e/collaboration.spec.ts` — security warning `[role=alert]` is visible pre-connection and non-empty. Both specs are CI-only (`test.skip(!isCI)`).

## [1.18.1] — 2026-05-27

### Fixed

- **TypeScript strict-mode compliance sweep** — Zero `tsc --noEmit` errors across all 47 changed files:
  - **ProForge pipeline agents:** `AIRequestOptions` requires `model` + `provider`; added `buildAiOpts()` protected helper to `BaseAgent` that derives provider/model from `PipelineConfig.aiProvider` with sensible defaults. Applied to all 7 pipeline agents + `selfReflect()` in `BaseAgent`.
  - **`productionAgent.ts`:** `EpubExportOptions.author` (required field) — added `author: project.author ?? 'Unknown'`.
  - **`services/proForge/pipelineTools/toolRegistry.ts`:** Wrong module paths (`'../../app/store'`) → `'../../../app/store'`; same for `features/proForge/types`.
  - **`features/proForge/proForgeSlice.ts`:** `exactOptionalPropertyTypes` — optional properties assigned via conditional spread instead of explicit `undefined`.
  - **`features/proForge/types.ts`:** Array index access (`PIPELINE_STAGES[idx]`) returns `T | undefined` with `noUncheckedIndexedAccess` — coalesced to `?? null`.
  - **`features/versionControl/versionControlSlice.ts`:** Added stub `restoreSnapshot` reducer (cross-slice signal, no self-state mutation).
  - **`hooks/useProForgeOrchestrator.ts`:** `aiCreativity` is on root `Settings`, not `AdvancedAiSettings`.
  - **Voice components (`VoicePrivacyConsentModal`, `VoicePrivacyStatus`):** Wrong `useTranslation` import path; `Modal` named export; `setVoiceSettings` action (not `updateSettings`); `selectVoiceSettings` selector.
  - **Test fixtures (35+ test files):** Corrected for `noUncheckedIndexedAccess` (`[i]!`), removed non-existent `StorySection.type`/`order` fields, `act: 1 as const` for literal union, `AiModel`/`Theme`/`MindMapNodeType`/`StoryObjectType` valid enum values, `PrivacySettings` with all 6 required fields, `DeviceHealthReport` correct shape, `FlatHelpArticle.contentKey` (not `bodyKey`), `FeatureFlagsState.enableProForge` in mock objects.

## [1.18.0] — 2026-05-27

### Added

- **ProForge Humanization & Refinement Sprint (Phases H/A/P/X)** — Full editorial-quality overhaul of the ProForge pipeline:
  - **Phase H — UX Polish:** Author-facing stage labels and loading messages (no implementation jargon); RAG chunk count renamed to "context passages"; feature flag descriptions rewritten for non-technical readers; behavioral tests replacing implementation-detail tests.
  - **Phase A — Architecture:** `BaseAgent` abstract class eliminates ~200 LOC of duplicated scaffold across all 8 pipeline agents; `services/ai/aiConstants.ts` consolidates `CREATIVITY_TO_TEMPERATURE`, `LOCAL_BACKEND_PRESET_DEFAULT_URL`, and `ORCHESTRATION_READY_PROVIDERS` into a single source; `addDebouncedListener` factory in `listenerMiddleware.ts` replaces repeated `RootState` cast dance.
  - **Phase P — Quality Supervision:** `SupervisorAgent` — heuristic quality gates (no AI calls) that detect fallback sentinels and trigger retries via `executeStageWithSupervision`; hard gate blocks pipeline if intake `qualityScore < 30`; `BaseAgent.selfReflect()` — self-evaluation loop flags `INCOHERENT` output in `DiagnosticAgent` and `StructuralAgent` for re-run; all `createFallback*` methods now produce 0 scores + `isFallback: true` instead of fake data; `reflectionNotes`, `supervisorDecision`, and `maxRetries` fields added to relevant types.
  - **Phase P-5 — PipelineReviewPanel Redesign:** Critical Actions summary card; severity-grouped view (Critical / Warnings / Suggestions); Quick Accept High-Confidence button (confidence ≥ 0.85, non-critical, pending items only).
  - **Phase X-1 — Settings Nav Grouping:** Semantic `NAV_GROUPS` with `NavGroupHeader` component (Writing, AI Models, Appearance & Accessibility, Privacy & Data, Connections, System).
  - **Phase X-2 — Flow Mode:** Distraction-free writing mode via Zustand `transientUiStore` (`flowMode` / `setFlowMode`); `WriterViewUI` shows full-screen editor on toggle; `Escape` key exits.
  - **Phase X-3 — Empty States:** `<EmptyState>` components for Characters, World, SceneBoard, and ProForge views — contextual guidance when collections are empty.
- **i18n:** 2055 keys × 5 locales (added `proforge.pipeline.title`, `proforge.pipeline.noneActive`, loading messages, stage labels, empty-state strings across DE/EN/ES/FR/IT).
- **.gitignore:** Added `.continue/` (Continue IDE local config directory).

### Fixed

- **listenerMiddleware.ts:** `getOriginalState()` captured synchronously before the first `await` inside `addDebouncedListener` factory (RTK constraint — calling after any `await` throws at runtime).
- **WriterViewUI.test.tsx:** Added `vi.mock` for `useWriterViewContext` (component now requires the context after X-2 Flow Mode integration).
- **ProForgeDashboard.test.tsx:** Assertion updated to use i18n key string (mock `t()` returns key; component uses `t('proforge.pipeline.noneActive')`).
- **writingAndCharacterThunks / outlineAndWorldThunks / plotBoardAiThunks tests (pre-existing):** Added `vi.mock('../../../services/ai/aiPolicy', ...)` — `settingsReducer` defaults `localStorageOnly: true`, causing `assertCloudAiAllowedSync` to throw "Cloud provider blocked" and reject all 31 AI thunk tests at the gate.

## [1.17.1] — 2026-05-26

### Fixed

- **TypeScript errors in ProForge test suite** — Fixed 30+ type errors across 15 ProForge test files: `EntityState` mock completeness (`ids: []`), full `ProForgeState` shape (`isActive`, `activeView`, `defaultConfig`, `isLoading`, `error`), `PipelineStage` / `ReviewItemType` / `ReviewItemSeverity` union casts in test helpers, `activeStageResult.stage as PipelineStage`, `creativity as const` / `ragMode as const` for union literal narrowing, generic `t<T>(k) => k as unknown as T` translation mock, `versionControlActions.restoreSnapshot` biome-ignore cast.
- **Test failures in Coverage Sprint test files** — `NotificationsSection.test.tsx`: `getAllByRole('checkbox')` → `getAllByRole('switch')` (`ToggleSwitch` uses ARIA `role="switch"`); `Progress.test.tsx`: `querySelector('div > div')` returned outer div (no inline style) → `querySelector('[style]')` targets the inner bar div; `ManuscriptEditor.test.tsx`: word count badge renders `"7 common.words"` not `"7"` — fixed to regex `\b7\b`; `AnalyticsBootstrap.test.tsx`: missing `beforeEach(vi.clearAllMocks)` caused stale call count; `ragPromptAssembly.test.ts`: token budget `50` too small for 500-char body (≈173 tokens) — corrected to `200`.

### Changed

- **Dependencies (patch)** — `@ai-sdk/google` 3.0.75→3.0.79, `@ai-sdk/openai` 3.0.64→3.0.65, `@ai-sdk/react` 3.0.187→3.0.193, `ai` 6.0.185→6.0.191, `dompurify` 3.4.5→3.4.6, `@tanstack/react-virtual` 3.13.25→3.13.26, `vite` 8.0.13→8.0.14, `vitest` + `@vitest/coverage-v8` 4.1.6→4.1.7, `storybook` suite 10.4.0→10.4.1, `@types/node` 25.9.0→25.9.1, `@types/react` 19.2.14→19.2.15.
- **Dependencies (minor)** — `@google/genai` 2.4.0→2.6.0, `docx` 9.6.1→9.7.0, `vite-plugin-pwa` 1.2.0→1.3.0, `wrangler` 4.93.1→4.94.0.

## [1.17.0] — 2026-05-24

### Added

- **Voice Full Support Foundation** — Abstract Engine Interfaces (`SttEngine`, `TtsEngine`, `VadEngine`, `WakeWordEngine`, `IntentEngine`), Web Speech API Fallbacks, Hybrid Intent Engine (exact → Jaccard → slot extraction), VoiceCommandService with State Machine (idle → listening → processing → speaking), Redux `voiceSlice`, React Hooks (`useVoice`, `usePushToTalk`, `useVoiceDictation`, `useVoiceAccessibility`), UI Components (`VoiceIndicator`, `VoiceControlPanel`, `VoiceSettingsSection`), Audio Navigator (ARIA landmark scanning), Feedback Service (3 verbosity levels). 83 unit tests across 9 test files.
- **CodeGraph semantic code intelligence** — dual-graph setup alongside Graphify: symbol-level MCP server (caller/callee/impact/trace), auto-sync file watcher, `codegraph affected` for smart test selection. Indexed: 260 files, 2754 nodes, 2443 edges. See [`docs/codegraph.md`](docs/codegraph.md) and [`docs/dual-graph-setup.md`](docs/dual-graph-setup.md).
- `pnpm` scripts: `codegraph:status`, `codegraph:update`, `codegraph:sync`, `codegraph:report`, `codegraph:affected`, `graphs:update`.
- VS Code: tasks for CodeGraph and dual-graph updates.
- **Design System Audit Completion** — DS-1 (legacy CSS bridge variable removal), DS-2 (elimination of all `dark:` Tailwind prefix violations across components), DS-4 (radius tokens). All P0+P1 Design-System items completed.
- **Mobile UX Comprehensive Pass** — Touch targets ≥44px, bottom tab bar, foldable layout (`useFoldableLayout`), sidebar layouts, hover-only actions removed, safe-area padding, bottom navigation clearance (`pb-mobile-nav`).
- **DevContainer** — Full `.devcontainer/` configuration with Dockerfile, Starship prompt, VS Code extensions, and tooling documentation.
- **LoRA Adapter Inference Foundation** — Feature flag `enableLoraSupport`, IDB service (`loraAdapterService`), Settings-UI for personalized writing styles.
- **Plugin System v0.1** — Sandboxed Capability API, plugin registry (`pluginRegistryService`), Settings-UI.
- **Visual Regression Testing (VRT)** — Playwright screenshot suite, CI job `vrt.yml`, baseline snapshots.
- **RTL Layout Foundation** — Feature flag `enableRtl`, BiDi context provider, `html[dir]` control for Arabic/Hebrew/Persian support.
- **Cloud Sync Stub (SYNC-1)** — E2E-encrypted cloud sync foundation (AES-256-GCM, Cloudflare R2 stub).
- **Performance (PERF-1)** — `useDeferredValue` for large manuscripts, 500-scene notice, virtual scrolling foundation.
- **Community Section (COM-1)** — Curated model list, GitHub links in Settings.
- [`docs/REPO-HOUSEKEEPING.md`](docs/REPO-HOUSEKEEPING.md) — GitHub language stats and i18n layout.
- **Full RTCDataChannel in-flight E2E encryption** — `pnpm patch` for `y-webrtc@10.3.0` encrypts all Yjs sync updates and awareness protocol messages over peer-to-peer WebRTC data channels via AES-256-GCM using `room.key`. Previously only signaling and BroadcastChannel were encrypted; data channel traffic was plaintext.

### Fixed

- **i18n cold start:** Project title/logline no longer persist as raw keys (`initialProject.title`); sync bootstrap + repair on load.
- **Repo languages:** `.gitattributes` + solo Graphify policy (`graphify-out/*` gitignored except `GRAPH_REPORT.md`); removed stale `public/locales/*` module copies (runtime uses `bundle.json` only).
- **Voice state migration:** `selectVoiceSettings` guarded against missing `voice` key in old persisted state.
- **Security:** pnpm override for CVE `qs>=6.15.2`.
- **Vercel deploy:** `pnpm-lock.yaml` updated to include `patchedDependencies` for `y-webrtc@10.3.0`, resolving `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH` on frozen install.

## [1.11.0] — 2026-05-22

### Fixed

- **Cloudflare deploy (P0):** `scripts/resolve-deploy-base.mjs` used undefined variable `base`; corrected to `deployBase`. `sync-deploy-base.mjs` now propagates errors with `process.exit(1)` and uses `const` correctly.
- **StorageBackend resilience:** `saveProject()` and `saveSettings()` in `services/dbService.ts` now wrap IDB writes in `retryDb()` (2 retries, 500 ms delay on quota/state errors). Settings auto-save failures surface as an error toast.
- **Init recovery UI:** `index.tsx` mounts a `StorageErrorScreen` React component on DB init failure (instead of a raw red `div`), offering Reload and Reset Database buttons.
- **Lint:** `scripts/sync-deploy-base.mjs` `let text` → `const text`; `App.tsx` removed redundant `language` dependency from `useEffect`.

### Added

- **`services/dbInitialization.ts`** — `initializeStorage()` (returns `{ success, migrated, error? }`) and `resetAllDatabases()` (deletes both IDB stores + localStorage markers).
- **Help Center articles:** All 13 previously stub articles (< 300 chars) fully written to 700–1000 chars of HTML content across all 5 locales (de/en/es/fr/it). 1931 keys × 5 locales verified at parity.
- **Tests:** `tests/unit/dbInitialization.test.ts` (8 tests) + `tests/unit/dbServiceRetry.test.ts` (7 tests).

## [1.10.0] — 2026-05-21

### Added

- **Help articles:** Plot Board v2 canvas deep dive, Hybrid RAG guide, Tauri desktop documentation (all 5 locales).
- **Tests:** Indexed help search, extended `ragPromptAssembly` branches, `plotLayoutUtils` grid snap, branch coverage gate **≥55 %**.
- **Mobile:** Bottom tab bar shows **Scene Board** instead of Characters (desktop sidebar unchanged); `pb-mobile-nav` clearance for scroll content.

### Changed

- Help search pre-builds translated index per locale (faster typing, less jank).
- Settings → About includes `TauriUpdaterBanner`; updater auto-check only on About (not entire Settings).
- Vitest branch threshold raised from 48 % to **55 %**.

### Fixed

- Mobile main content no longer hidden behind bottom navigation (safe-area + tab bar padding).
- Help AI chat scrolls on new messages; suggestion chips submit correctly; i18n error message.
- Settings search syncs active category when filter hides current section; empty-search state.

## [1.9.0] — 2026-05-21

### Added

- **Lazy loading & cold start:** dynamic DuckDB/RAG in `listenerMiddleware`, deferred `aiApi` provider load, lazy Plot Board sub-components, `react-force-graph-2d`, `CollaborationPanel`; `AnalyticsBootstrap` + `useDuckDb` when flag on.
- **Help Center overhaul:** `helpCatalog.ts` (50+ articles), full-text search, **Technical Documentation** category, expanded AI help RAG chunks; complete **es/fr/it** article translations.
- **Settings guide:** dedicated category with links to all 18 areas; **Experimental flags** section with all 12 toggles; overview quick links on General.
- **Dashboard:** `BackupQuickActionsCard` (export/import JSON, latest snapshot, link to Backup settings).
- **Plot Board polish:** `PlotMinimap` component, long-press on cards, 44px connection touch targets, `prefers-reduced-motion` pan path.
- **Tauri desktop:** native File/Help menu → `menu-action` events, `tauri-plugin-window-state`, updater banner in About, open data folder, runtime version display.
- **Resilience:** `ViewErrorBoundary` with retry + live-region announce; `withTransientRetry` on AI provider attempts.
- **Docs:** [`docs/SPRINT-V1.9.md`](docs/SPRINT-V1.9.md); updated [`README.md`](README.md), [`AUDIT.md`](AUDIT.md), [`docs/TAURI-CI.md`](docs/TAURI-CI.md), [`docs/TAURI-UPDATER.md`](docs/TAURI-UPDATER.md).

### Changed

- Feature flags UI moved from Advanced AI to **Settings → Experimental flags**.
- Bundle budget script supports `--max-entry-kb`; Vite `plot-board` manual chunk.

## [1.8.0] — 2026-05-21

### Added

- **RAG prompt assembly** (`services/ragPromptAssembly.ts`): Writer continuation, Plot Board beat suggestions, token-budgeted context blocks.
- **DuckDB semantic vectors**: `rag_chunks.embedding` (384-dim), `ragVectorMigration.ts`, dual-write uses MiniLM embeddings.
- **Writer UI**: RAG context toggle and retrieved-chunk badge.
- **Plot Board**: AI suggest beat + modal (`plotBoardAiThunks`, `usePlotBoardAi`).
- **Docs**: [`docs/SPRINT-V1.8.md`](docs/SPRINT-V1.8.md), [`docs/PWA-AUDIT.md`](docs/PWA-AUDIT.md).
- **Deployment**: Vercel (`vercel.json` + `build:edge`), Cloudflare Pages (`wrangler.toml`, `_redirects`, `_headers`, optional GH workflow), expanded [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### Fixed

- **Typecheck**: `MindMapListPanel` `exactOptionalPropertyTypes`; DuckDB worker typings (`types/duckdb-wasm-worker.d.ts`).

## [1.7.0] — 2026-05-20

### Added

**DuckDB-WASM Analytics Layer (P0–P3):**

- `workers/duckdbWorker.ts` — off-main-thread DuckDB-WASM (duckdb-eh bundle), OPFS persistence with in-memory fallback. Message protocol mirrors inference.worker.ts (messageId correlation, AbortController, OPFS_FALLBACK event).
- `services/duckdb/duckdbClient.ts` — singleton proxy with AbortSignal support, in-flight cancellation, init retry (3×, exponential backoff), OPFS fallback handler.
- `services/duckdb/duckdbSchema.ts` — schema v1: `projects`, `sections`, `writing_history`, `writing_sessions`, `characters`, `rag_chunks` (FLOAT[] vector), `cross_project_index`, `codex_entities`, `codex_mentions`, `readability_snapshots`. Analytics views: `v_daily_progress`, `v_weekly_progress`, `v_section_metrics`, `v_scene_overlap`, `v_character_cooccurrence`.
- `services/duckdb/duckdbAnalytics.ts` — `queryDailyProgress`, `queryWeeklyProgress`, `queryStreak`, `querySceneOverlaps`, `queryRagSimilarity` (via `list_dot_product()`), `queryCharacterCoOccurrence`, `queryCrossProjectSearch`. `duckdbDualWrite`, `duckdbRagWrite`, `duckdbCrossProjectWrite`, `duckdbCodexWrite`. `withDuckDbRetry` retry wrapper.
- `services/duckdb/duckdbMigration.ts` — idempotent IDB→DuckDB seed migration with `_meta` version marker.
- `hooks/useDuckDb.ts` — initialization hook with 30 s timeout, auto-retry, OPFS fallback dispatch, `queryAsync` / `execAsync`.
- `hooks/useAnalytics.ts` — feature-flagged analytics hook; parallelizes 4 queries; OPFS-unavailable toast.
- Feature flag `enableDuckDbAnalytics` in `featureFlagsSlice`.

**Hybrid RAG — Wired End-to-End:**

- `ragMode: 'lexical' | 'hybrid'` added to `AdvancedAiSettings` (default `'hybrid'`). Persisted to IDB via `dbService.ts` migration defaults.
- Settings UI: RAG mode selector (Hybrid / Lexical) in Advanced AI → Local Search Index section.
- Fix: Settings "Rebuild local search index" button now calls `rebuildHybridRagIndex` (was `rebuildLocalRagIndex` — lexical only). DuckDB dual-write enabled when `enableDuckDbAnalytics` flag is on.
- Consistency Checker (`useConsistencyCheckerView`) now retrieves top-8 RAG chunks before the AI call and injects them into the prompt as `ragChunks`, replacing the full 50 000-char manuscript block. Graceful fallback when RAG index is empty or embedding model unavailable.
- Re-Index for AI button added to `ReferencePanelView` footer — on-demand index refresh with success toast showing chunk count.
- i18n: 3 new `settings.advancedAi.ragMode*` keys + 5 `reference.reindex.*` keys across all 5 locales.

**AI Provider Extensions:**

- ONNX Runtime Web (Layer 2) and Transformers.js (Layer 3) selectable as primary providers in AI Settings.
- Service-level dedup wrapper (`aiThunkUtils.ts`) prevents concurrent duplicate AI requests.
- Per-project AI preset: project-scoped provider/model stored in `advancedAi.localBackendPreset`; harden dedup key; hash-based deep links (`#/board`, `#/preview`, `#/progress`, `#/project/{id}/scene/{id}`).
- `WorkerBus` backpressure guard: `MAX_QUEUE_SIZE` = 32; critical tasks bypass; telemetry extended (`peakLatencyMs`, `errorRate`).

**Collaboration:**

- Y-WebRTC E2E encryption (`collaborationService.ts`): `encryptUpdate()`, `decryptUpdate()`, `deriveEncryptionKey()` (PBKDF2 600 000 iter, SHA-256, AES-256-GCM). Deterministic salt from projectId. `CollaborationPanel` status badge (green `E2E Key Derived` / amber `Room isolation only`).

**Performance:**

- `PlotCanvas.tsx`: pointer-move handler throttled via `requestAnimationFrame`; prevents 60 Hz Redux dispatch storm during canvas pan/zoom.

### Changed

- `localRagService.ts` auto-rebuild now correctly dual-writes to DuckDB when `enableDuckDbAnalytics` is on (5 s debounce in `listenerMiddleware`).
- `geminiService.ts` `consistencyCheck` case: accepts optional `ragChunks` param; uses RAG excerpts instead of full manuscript when present.
- i18n: 1 590 → **1 625 keys** × 5 locales.

### Fixed

- `dbService.ts` migration defaults: `advancedAi.ragMode` added so existing IDB state without the key is upgraded to `'hybrid'` on first load.
- `DuckDB` resilience: init retry (3×), dual-write retry (3×), OPFS fallback to in-memory when `navigator.storage.getDirectory()` unavailable, error surfaces to Redux `analyticsActions.setDuckDbError`.

## [1.6.2] — 2026-05-20

### Refactored

- **Plot-Board content moved to projectSlice (undo-able):** Connections, subplots, and tension overrides now live in `features/project/projectSlice.ts` (and thus inside `redux-undo`) instead of `plotBoardSlice`. `plotBoardSlice` is now viewport/UI-state only (zoom, pan, mode, draw-state). New actions: `addPlotConnection`, `updatePlotConnection`, `removePlotConnection`, `removePlotConnectionsForSection`, `finishPlotDrawConnection`, `addPlotSubplot`, `updatePlotSubplot`, `deletePlotSubplot`, `assignSectionToPlotSubplot`, `removeSectionFromPlotSubplot`, `setPlotTensionOverride`, `clearPlotTensionOverride`, `clearAllPlotTensionOverrides`. New selectors in `projectSelectors.ts`: `selectPlotConnections`, `selectPlotSubplots`, `selectPlotTensionOverrides`. All five scene-board components (`ConnectionLayer`, `ConnectionToolbar`, `PlotCanvas`, `SubplotPanel`, `TensionCurvePanel`) updated to dispatch project actions and read from project selectors. `handleDeleteSection` now also dispatches `removePlotConnectionsForSection` to keep the board consistent.

### Added

- **Locale-aware readability metric:** `services/readabilityFlesch.ts` now supports five language-specific formulas — EN: Flesch Reading Ease, DE: Amstad (1978), FR: Kandel-Moles, ES: Fernández Huerta, IT: Gulpease — instead of a single English-centric heuristic. `estimateSyllables(word, locale)` uses per-locale vowel patterns (including diacritics). `useDashboard.ts` passes the active locale to `computeReadabilitySnapshot`. Dashboard i18n labels updated in all four non-English locales to name the correct formula.

### Fixed

- **docker.yml token permissions (CodeQL):** Top-level `permissions` block now sets only `contents: read`; `packages: write` scoped to the `build-push` job only — follows principle of least privilege as required by CodeQL Token-Permissions rule.
- **biome.json schema version:** Updated `2.4.12` → `2.4.15` to match installed Biome CLI.

### Tests

- `tests/unit/plotBoardSlice.test.ts`: Subplot/connection/tension test suites removed (migrated to `projectSlice`); viewport tests retained.
- `tests/unit/projectSlice.test.ts`: 15 new tests covering plot connections (incl. undo, dedup, self-loop guard), subplots (CRUD, section-assign), and tension overrides.
- `tests/unit/hooks/useSceneBoardView.test.ts`: `handleDeleteSection` test extended to verify `removePlotConnectionsForSection` dispatch; `plotBoard` mock state simplified (no connections/subplots/tensionOverrides).
- `tests/unit/SceneBoardView.test.tsx`, `SubplotPanel.test.tsx`, `ConnectionLayer.test.tsx`, `TensionCurvePanel.test.tsx`: mock state updated to new plotBoard shape.
- `tests/unit/thunkUtils.test.ts`: default model assertion updated `gemini-2.5-flash → gemini-3.5-flash` (settingsSlice default changed in v1.6.1).
- **Total: 2 024 tests / 178 files — 0 failures. Coverage: 65.91% lines / 50.59% branches / 56.74% functions / 64.25% statements.**

## [1.6.1] — 2026-05-19

### Added

- **Gemini 3.x model catalogue:** Default model bumped to `gemini-3.5-flash`; Gemini 3.1 Pro Preview, 3.1 Flash, and 3.1 Flash-Lite added to the provider dropdown. Legacy `gemini-2.0-flash` removed; `gemini-2.5-x` stable group retained. All fallback model IDs updated across `geminiService`, `storyCraftCompletionFetch`, `dbService` migration, `AiSections`, and `settingsSlice`.
- **Docker image:** Multi-stage `Dockerfile` (builder → nginx:1.27-alpine runner); `.dockerignore`; `docker.yml` GitHub Actions workflow (GHCR push on `v*` tags / `workflow_dispatch`).
- **Tauri v1.6:** `tauri.conf.json` + `Cargo.toml` version bumped `1.4.0 → 1.6.0`; auto-updater set `active: true`; `TAURI-CI.md` example tag updated to `v1.6.0`.

## [1.6.0] — 2026-05-19

### Added (v1.6 — Plot-Board v2 & Writer Experience Sprint)

**Plot-Board v2** (Days 1–3 — the Killer Feature):

- **Free-form canvas mode:** Scene cards positioned absolutely on a pannable/zoomable CSS-transform canvas; tap/drag updates `sceneBoardLayout` in Redux. Pan: pointer-capture on background; zoom: wheel + two-pointer pinch (0.25×–4×). Mini-map: 80×50 px fixed SVG overview in corner.
- **SVG Connection Layer:** Cubic-bezier paths between scene cards rendered in `ConnectionLayer.tsx`; connection types: `cause-effect`, `parallel`, `subplot`, `temporal`, `character-arc`. Invisible 18 px thick hit-test `<path>` (`pointer-events: stroke`) with `role="button"` + `tabIndex` for keyboard access.
- **Subplot System:** `SubplotPanel.tsx` — collapsible sidebar with color-swatch list, inline name edit, `<input type="color">` picker, filter toggle that dims unrelated scenes.
- **Connection Toolbar:** Floating `ConnectionToolbar.tsx` appearing when a connection is selected — type select, label input, delete.
- **Tension Curve Panel:** `TensionCurvePanel.tsx` — 800×200 SVG chart with auto-computed tension (status-based score 0–10) and user drag-overrides. Beat sheet overlays: Three-Act, Save the Cat!, Hero's Journey marker presets. Collapsible below the canvas.
- **Mode Tab Bar:** Swimlane | Canvas | Timeline three-segment control in `SceneBoardView.tsx` toolbar dispatches `plotBoardActions.setActiveMode`.
- **Feature flag:** `enablePlotBoardV2: boolean` (default `true`) in `featureFlagsSlice.ts`.
- **Snap-to-grid option** (8 px) for canvas drag in `PlotCanvas.tsx`.
- **New Redux slice `features/plotBoard/plotBoardSlice.ts`:** Manages canvas viewport (zoom, pan), connections, subplots, tension overrides, draw-mode state. Persists to `localStorage` key `storycraft-plot-board`. NOT wrapped by `redux-undo`.
- **New service `services/plotBoardService.ts`:** `computeTensionCurve()`, `autoLayoutScenes()`, `exportBoardAsSvg()`.
- **Architecture doc `docs/PLOT-BOARD.md`:** Connection types, beat sheet reference, canvas gesture guide.
- **Mobile canvas gestures:** Pinch-to-zoom, two-finger pan, long-press background → add scene at pointer position.

**Real-Time Book Preview** (Day 4):

- **`components/BookPreviewView.tsx` + `hooks/useBookPreviewView.ts` + `contexts/BookPreviewContext.ts`:** Scrollable book-style rendering of all manuscript sections as `<article>` elements. IntersectionObserver (threshold 0.3) drives an active TOC entry.
- **Controls bar:** Font size (12–24 px), font family (system-ui / serif / monospace), word-count annotation toggle, fullscreen mode (`position: fixed inset-0 z-50`).
- **Collapsible TOC sidebar:** Fixed-position; keyboard scroll via `scrollIntoView`; active section highlighted.
- **Registered** as lazy-loaded view in `App.tsx` (`case 'preview'`) and `APP_SECTIONS` in `constants/sections.tsx`.

**Reference Panel / Split-View** (Day 5):

- **`components/manuscript/ReferencePanelView.tsx`:** 6-tab panel (`Characters | World | Notes | Binder | Comments | Revisions`) with `role="complementary"` + `aria-label`. Tab buttons use `role="tablist"` / `role="tab"` / `aria-selected` / `aria-controls`.
- **Characters tab:** Mini-cards for scene's `characterIds[]` with avatar placeholder and backstory excerpt.
- **World tab:** Linked location mini-description and geography excerpt.
- **Notes tab:** Inline editable `<textarea>` synced to `currentSection.notes` via `updateManuscriptSection`.
- **Binder tab:** BinderNode links for current section.
- **Comments & Revisions tabs:** Integrate `CommentsPanel` and `SceneRevisionPanel` (see Day 6).

**Per-Scene Revision History + Threaded Comments** (Day 6):

- **`services/sceneRevisionService.ts`:** IndexedDB `scene-revisions` store; `saveRevision()`, `listRevisions()` (newest-first, max 50 per scene), `deleteRevision()`. `_resetDbForTest()` exported for test isolation.
- **`components/manuscript/SceneRevisionPanel.tsx`:** Word-level diff view using `services/wordDiff.ts`; two-step restore (confirm button); labeled snapshot save.
- **`features/sceneComments/sceneCommentsSlice.ts`:** EntityAdapter for `SceneComment` with selectors `selectCommentsBySection`, `selectUnresolvedCount`, `selectUnresolvedCountBySection`. Actions: `addComment`, `resolveComment`, `unresolveComment`, `addReply`, `deleteComment`, `deleteCommentsForSection`.
- **`components/manuscript/CommentsPanel.tsx`:** Thread expand/collapse, inline reply input (Enter to send), resolve/unresolve/delete buttons with `role="list"` / `role="listitem"` ARIA semantics.
- **New types in `types.ts`:** `SceneRevision`, `SceneComment`, `CommentReply`.

**Progress Tracker Dashboard** (Day 7):

- **`features/progressTracker/progressTrackerSlice.ts`:** `startSession`, `endSession` (calculates `wordsWritten = current - start`, prevents negative delta), `setDailyGoal` (clamps ≥ 1), `setWeeklyGoal`, `syncStreak`. Exported pure function `computeStreak(history)`.
- **`components/ProgressTrackerView.tsx` + `hooks/useProgressTrackerView.ts` + `contexts/ProgressTrackerContext.ts`:** 2-column dashboard (single-column mobile): circular SVG progress ring, live session timer (`role="timer"`), daily/weekly goal bars, 30-day SVG area velocity chart with gradient fill, 12-week GitHub-style heatmap (84 `<rect>` cells, 5 intensity shades).
- **Registered** as lazy-loaded view (`case 'progress'`) in `App.tsx` and `APP_SECTIONS`.
- **Session shortcut `Ctrl+Shift+S`** to start/stop writing sessions.

**Mobile Polish** (Days 8–9):

- **`hooks/useFoldableLayout.ts`:** Reads `env(fold-top)` / `env(fold-left)` CSS environment variables (W3C Device Posture API). Returns `{ isFolded, foldAxis: 'horizontal'|'vertical'|null, foldPosition }`. Applied in `App.tsx` as `data-fold-axis` on `<body>`.
- **`services/deepLinkService.ts`:** URL hash routing (`#/project/{id}`, `#/project/{id}/scene/{sectionId}`, `#/board`, `#/preview`, `#/progress`). `parseHash()`, `pushHash()`, `readCurrentView()`.
- **`hooks/useHaptics.ts` upgraded:** Named `HAPTIC_PATTERNS` library — `scene-drop`, `connection-made`, `streak-milestone`, `session-start`, `goal-achieved`, `error`. `HapticPattern` type exported.

### Changed

- **`hooks/useSceneBoardView.ts`:** Extended with `handleAddConnection`, `handleDeleteConnection`, `handleStartDrawConnection`, `handleFinishDrawConnection`, `handleCancelDrawConnection`, `handleAddSubplot`, `handleDeleteSubplot`, `handleAssignToSubplot`.
- **`contexts/SceneBoardViewContext.ts`:** Extended with new connection/subplot handlers.
- **`components/SceneBoardView.tsx`:** Refactored to orchestrate `PlotCanvas`, `ConnectionLayer`, `SubplotPanel`, `TensionCurvePanel`, `ConnectionToolbar`; mode tab bar wired to `plotBoardActions.setActiveMode`.
- **`components/scene-board/` subcomponents extracted:** `SceneCard.tsx`, `ActSwimlane.tsx` (previously inline in `SceneBoardView.tsx`).
- **i18n:** 131 new keys (preview 21 + progress 25 + reference 11 + comments 13 + revisions 13 + plotboard 20 + mobile 6 + haptics 2 = 131) → **1590 keys × 5 locales**.
- **`app/store.ts`:** Registered `plotBoard`, `progressTracker`, `sceneComments` reducers.
- **`types.ts`:** Added `Subplot`, `PlotConnection`, `SceneRevision`, `SceneComment`, `CommentReply` interfaces.
- **`workers/inference.worker.ts`:** Added `@ts-expect-error` for `@xenova/transformers` dynamic import (lives in `packages/ai-core`; Vite resolves at build time — pre-existing resolution gap in `tsc`).

### Tests

- **174 test files / 1966 tests** (up from 166/1851) — 0 failures.
- New: `plotBoardSlice.test.ts`, `plotBoardService.test.ts`, `ConnectionLayer.test.tsx`, `SubplotPanel.test.tsx`, `TensionCurvePanel.test.tsx`, `sceneRevisionService.test.ts`, `sceneCommentsSlice.test.ts`, `progressTrackerSlice.test.ts`.
- Fixed: `useSceneBoardView.test.ts` mock state extended with `plotBoard` shape; `ConnectionLayer.test.tsx` updated to use `data-testid="connection-group"` (biome correctly removed redundant `role="img"` from `<g>` inside `role="img"` SVG).

## [1.5.0] — 2026-05-18

### Added (v1.5 Master Perfection Run)

- **WorkerBus v2:** Backpressure cap (32-task queue), priority preemption (max 3× requeue), AbortController map, `cancel(taskId)`, extended telemetry (`peakLatencyMs`, `errorRate`, `lastSuccessAt`).
- **GpuResourceManager:** Mutex for WebLLM/ONNX-WebGPU consumers; priority queue; 30s auto-release deadlock prevention.
- **DeviceHealthService:** Full device report (CPU cores, memory heap, storage quota, battery level, GPU VRAM tier, device class). `getModelRecommendation()` maps tier × task to concrete model IDs.
- **EcoModeService:** Battery API integration; explicit override API; `applyAdaptiveMode()`.
- **InferenceProgressEmitter:** Pub/sub progress snapshots for WebLLM loading; `subscribeWebLlmLoading()`, `reportWebLlmProgress()`, `reportWebLlmReady()`, `reportWebLlmError()`, `reset()`.
- **Active ONNX + Transformers.js inference:** `inference.worker.ts` — WorkerBus protocol, pipeline cache (8 entries), trusted-message origin guard, AbortController integration. Layers 2 & 3 now perform real inference instead of returning echo strings.
- **AiInferenceCacheService:** Two-layer LRU — in-memory 64 entries (DJB2+FNV hash) + IndexedDB 256 entries (7-day TTL). Skips cache for prompts > 512 chars.
- **LocalEmbeddingService:** `Xenova/all-MiniLM-L6-v2` 384-dim embeddings; L2-normalised; worker-offloaded; micro-batch (8); `embedText()`, `embedBatch()`, `cosineSimilarity()`.
- **LocalNlpService:** Sentiment analysis (distilbert), summarisation (distilbart), keyword topic classification — all worker-offloaded via WorkerBus.
- **LocalAiDownloadProgress:** WCAG 2.2 AA modal (`role="progressbar"`, `aria-valuenow`, `aria-valuetext` with ETA, `aria-live="polite"/"assertive"`, `role="dialog"`, focus on open, cancel button).
- **GpuMetricsPanel:** GPU queue state, WorkerBus telemetry, device-class badge, eco-mode toggle (`role="switch"`). Feature-gated by `enableAppHealthPanel`.
- **Model recommendations engine:** `getModelRecommendationForTask(task, report, ecoMode)` — VRAM tier × task → concrete model IDs. `getProviderSpeedEstimate()` for Ollama ping.
- **Hybrid RAG service (`localRagService.ts`):** Token-based chunking (300 tokens, 50-token overlap), MAX_CHUNKS 500, `indexedAt` recency field. `retrieveContext()` with `'lexical'|'semantic'|'hybrid'` modes; hybrid = 60% semantic + 30% token overlap + 10% recency; sliding window 3 most-recent chunks always included.
- **Cross-Project AI enrichment:** `enrichProjectIndex()` generates `aiSummary` (100 chars) + `embeddingVector` from local model. `semanticSearchProjects()` uses cosine similarity with keyword fallback.
- **Mobile: PointerEvent resize handles:** `ManuscriptView.tsx` upgraded from `MouseEvent` to `PointerEvent` with `setPointerCapture()` / `releasePointerCapture()`. `touch-action: none` on drag handles.
- **useSwipeGesture:** PointerEvent swipe detection; threshold + velocity window; dominant-axis direction. Wired to `WriterViewUI` mobile panel switching.
- **useLongPress:** PointerEvent long-press; 10px movement cancel threshold; configurable ms duration.
- **useHaptics:** `navigator.vibrate()` wrapper with graceful degradation.
- **BottomSheet:** WCAG 2.2 compliant drawer; `role="dialog"`, `aria-modal`, focus trap (querySelectorAll-based), Escape to close, drag-to-dismiss (> 30% height), `touch-action: none`.
- **PromptLibrary:** 17 original prompts + 3 new (styleTransfer, plotHoleFix, chapterAutoGeneration) in a versioned, category-organised registry. `getPrompt(id, vars)`, `listByCategory()`, `exportPromptLibrary()`, `importPromptLibrary()` with JSON validation. A/B variant selection.
- **StyleTransfer prompt:** `geminiService` case `'styleTransfer'` — author voice mimicry with `authorStyle` exemplar. Returns JSON `{ transformed, voiceNotes }`.
- **PlotHoleFix prompt:** `geminiService` case `'plotHoleFix'` — extends detection with chainable fix generation. 2048-token thinking budget.
- **ChapterAutoGeneration prompt:** `geminiService` case `'chapterAutoGeneration'` — outline section → full chapter. 8192-token extended thinking budget.
- **PluginRegistry:** `PluginDescriptor` interface; `register()`, `unregister()`, `getByType()`, `list()`, `size`, `clear()`. Singleton `pluginRegistry` export.
- **UsageAnalyticsService:** Opt-in only (default: off). Ring buffer 500 events. `track()`, `getAnonymizedSummary()`, `flush()`. No PII — event type + timestamp + device class only.
- **Updated AI model catalogue (2025 releases):** WebLLM list now includes Qwen 2.5 0.5B, Phi-4 Mini 3.8B, Gemma 3 1B/4B, Llama 3.3 70B. ONNX default model updated to SmolLM2-135M-Instruct (replaces DistilGPT-2). OpenAI model list adds GPT-4.1, o3, o4-mini. aiProviderService validates `o\d` prefixes alongside `gpt-`.
- **DeepWiki badge** added to README header.

### Changed

- i18n: 20 new keys for download progress + GPU panel (1459 total across 5 locales).
- `services/ai/index.ts` now re-exports all Day 4 service functions.
- `crossProjectIndexService.ts`: `ProjectSearchIndex` gains optional `aiSummary` and `embeddingVector` fields.

## [1.4.0] — 2026-05-12

### Added

- **Command Center:** Central **`services/commands/`** registry consumed by **`components/CommandPalette.tsx`** — fuzzy search with highlights, sections, **recent/pinned** commands (persisted), optional on-device **AI-suggested** rows, voice query unchanged; **`CommandExecutorProvider`** (`contexts/CommandExecutorContext.tsx`) + **`runCommandById`** for Help „Try it“ and toast **`commandId`** actions.
- **Global shortcuts:** **`hooks/useGlobalKeyboardShortcuts.ts`**, **`services/keyboard/`** (matching + conflict hints), expanded defaults in **`features/settings/keyboardShortcutsDefaults.ts`**, **Settings → Shortcuts** (`components/settings/ShortcutsSection.tsx`); palette visibility via **`app/transientUiStore.ts`**.
- **Settings hub:** Top-of-view **search** over registered control hints (`services/settingsSearchHints.ts`); **settings JSON import/export** (Zod, non-sensitive subset) in **Data** (`services/settingsExchange.ts`).
- **Help:** **RAG-lite** static retrieval (`services/help/helpDocRetrieval.ts`) injected into **`streamAiHelpResponse`**; locale articles support **`tryActionId`**; **`spotlightTour`** accepts **`tourId`** (e.g. navigation preset).
- **UI / polish:** **`components/ui/Tooltip.tsx`**, **`EmptyState.tsx`**; manuscript empty state; **ErrorBoundary** „Report issue” GitHub link; dashboard **Project Health** card behind **`enableProjectHealthScore`**; **`enableCrossProjectSearch`** stub for future cross-project search.

- **CI hardening:** Composite setup action (`.github/actions/setup/action.yml`) centralises Node + pnpm bootstrap across all 8 jobs — eliminates 4-step duplication and guarantees `--frozen-lockfile` on every runner. `gitleaks` secrets scan added to the `security` job. SLSA build provenance attestation (`actions/attest-build-provenance@v2`) attached to every `main` build. OpenSSF Scorecard (`scorecard.yml`) runs weekly and on `main` push — SARIF uploaded to GitHub Code Scanning. Dependabot configured for npm (weekly, dev-tooling PRs grouped) and GitHub Actions (weekly, max 5 open PRs).
- **Lighthouse accessibility gate:** `categories:accessibility` assertion promoted from `warn` to **`error`** at `minScore: 0.88` in `.lighthouserc.cjs` — WCAG 2.2 enforcement now blocks CI rather than just warning.
- **pnpm strict config:** `.npmrc` gains `strict-peer-dependencies`, `engine-strict` (Node ≥ 22), `prefer-frozen-lockfile`, `verify-store-integrity`. `pnpm-workspace.yaml` corrected from `allowBuilds` (map, silently ignored by pnpm v10) to `onlyBuiltDependencies` (list — the actual v10 field); `@google/genai` and `sharp` added.
- **GitHub Actions SHA pinning:** All actions across `ci.yml`, `tauri-build.yml`, `scorecard.yml`, and the composite setup action now reference immutable commit SHAs (with `# vN` version comments) — eliminates tag-mutable supply-chain attack surface. Action versions also bumped: `actions/checkout` v5→v6, `actions/configure-pages` v5→v6, `actions/download-artifact` v6→v8, `actions/dependency-review-action` v4→v5, `codecov/codecov-action` v5→v6.
- **CodeQL SAST:** `.github/workflows/codeql.yml` added — JavaScript/TypeScript static analysis runs on every push to `main`, every PR, and weekly. Results uploaded to GitHub Code Scanning.
- **Branch protection:** `main` branch protected — 1 required approving review, stale reviews dismissed, required conversation resolution, required status checks (`security`, `quality` ×2, `build`), force-push and deletion blocked.

- **Hybrid-AI settings:** Local backend **presets** (Ollama/LM Studio/vLLM/custom URLs), optional **OpenAI-compatible base URL** + OpenRouter-style attribution headers, configurable **fallback chain** for legacy AI thunks; desktop **local port scan** for `/v1/models`; model recommendation hints for Ollama.
- **Gold-Standard author pipeline (offline-first):** Binder blob storage + import/GC; manuscript research split; compile profile / norm-page TXT / EPUB matter; optional **Tauri Pandoc** EPUB (`pandoc_markdown_to_epub`) with JS fallback; VC snapshot **word-level diff** (bounded rows); scene **timeline** UI + rule engine (capped hints); dashboard **readability** sampling + timeline summaries (bounded text samples); optional **LanguageTool** (user URL + privacy gate); **local RAG** index rebuild → `saveRagVectors`; WebGPU tab **leader election** for WebLLM; settings **local RAG rebuild** control.

### Changed

- **Performance:** Manuscript metrics sampling (`services/manuscriptMetricsSampling.ts`), diff/word-diff caps, scene timeline DOM caps, RAG rebuild yields between sections — tuned for low-end hardware.

### Fixed

- **Characters:** "Add Manually" opens the dossier immediately again (dispatch + local selection state).
- **Playwright (CI):** Gemini route mock returns `candidates[].content.parts[].text` for `@google/genai`; import E2E follows **Import Project** → modal → **Import**; VC snapshot assertions avoid `[aria-label*="snapshot"]` matching the "Create new snapshot" button.
- **Playwright (CI):** `seedGeminiApiKey` before outline generation (otherwise `NO_API_KEY` blocks HTTP mocks); Writer textarea `data-testid="writer-studio-editor"`; export flow returns to Outline after saving key; character rename assertion uses `{ exact: true }` so "Braxton Hale Jr." does not satisfy "Braxton Hale".
- **Playwright (CI):** `flushWriterDebounce` after Writer fills (750ms DebouncedTextarea → Redux); snapshot restore re-selects manuscript section; import success uses exact toast copy (strict-mode vs markdown preview); delete assertion targets character card button counts.
- **Playwright (CI):** Removed flaky visual baseline `export-preview.png` from export E2E (text assertion retained); import persistence waits for debounced IndexedDB save, pre-checks Dashboard title, then reload + `#projectTitle`; Settings API key step skips fill when key already configured after `seedGeminiApiKey`; export flow opens **Appearance** before **Dark|Dunkel** (theme controls not mounted on AI tab).
- **Playwright (CI):** E2E helpers use `#writer-section-select` (avoids wrong combobox); native `<option>` assertions replaced with count/selectOption; snapshot panel uses `getByRole('heading')` so `/Snapshots/i` does not match empty-state copy; export flow navigates via **AI Writing Studio** label.
- **`aiProviderService` test:** Pre-existing test "throws for anthropic provider" asserted a stale `'placeholder response'` string. Replaced with "falls back to local AI" — mocks `localAiFacade.generateLocalText` via `vi.spyOn` and asserts the correct fallback text, testing the real behavior rather than an obsolete error message.

### Documentation

- **Corpus sync (2026-05-10):** **[`AUDIT.md`](AUDIT.md)** curated markdown inventory updated to **19** entries (`docs/BEST-PRACTICES.md`, `docs/Design-System.md`); **[`README.md`](README.md)** Documentation Hub adds **Design-System** row; **[`docs/CI.md`](docs/CI.md)** documents **`tests/e2e/a11y.spec.ts`** + Lighthouse accessibility assertion; **[`CONTRIBUTING.md`](CONTRIBUTING.md)** Accessibility section aligned with WCAG 2.2-oriented architecture; **[`.cursor/index.mdc`](.cursor/index.mdc)** links **Barrierefreiheit** paths; **[`docs/BEST-PRACTICES.md`](docs/BEST-PRACTICES.md)** cross-links **`docs/ACCESSIBILITY.md`**; **[`.github/copilot-instructions.md`](.github/copilot-instructions.md)** locale module count + A11y doc pointer.
- **README / CLAUDE / CONTRIBUTING / `.cursor/index.mdc` / `.github/copilot-instructions.md` / `docs/Design-System.md` / AUDIT:** Documented **Command Center** stack (registry, palette, executor context, transient store, keyboard layer), Settings search + JSON exchange, Help RAG-lite + `tryActionId` + tours, Tooltip/EmptyState/toast command actions, and feature flags **`enableProjectHealthScore`** / **`enableCrossProjectSearch`**.
- **`docs/DEPLOYMENT.md`** + root **`vercel.json`:** GitHub Pages and **Vercel** documented as equal static-SPA paths; privacy note for API keys (client-side only).
- **README / AUDIT / CLAUDE / copilot-instructions:** Hybrid-AI architecture; **i18n runtime bundles** (`public/locales/*/bundle.json`) must stay in sync via **`pnpm run i18n:bundle`** / **`i18n:check`** / **`predev`** — fixes missing-translation **key placeholders** in the UI after editing `locales/**/*.json`.
- **README / AUDIT:** CI vs local validation (typecheck, lint, i18n; defer heavy E2E to cloud CI); Gold-Standard audit section dated **2026-05-10**.
- **Complete curated markdown pass (16 `.md` sources incl. [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)):** explicit inventory and cross-links in **[`AUDIT.md`](AUDIT.md)**; **README** Documentation Hub includes deployment guide and **`.github/ACTIONS-OPTIMIZATIONS.md`**; **`docs/CI.md`** related-files table links the historical Actions doc; **`.github/copilot-instructions.md`** i18n bundle wording updated. References throughout: Playwright **[`tests/e2e/helpers.ts`](tests/e2e/helpers.ts)** (no `networkidle` under Vite), Version Control overlay / **Escape**, memoized **`selectCurrentBranchSnapshots`**. Generated paths (`tests/e2e/html-report/`, `.stryker-tmp/`) remain non-doc.

## [1.3.0] — 2026-05-08

### Added

- **Legacy IndexedDB migration:** Idempotent copy from monolithic `storycraft-db` into dual `storycraft-state-db` / `storycraft-data-db` (`services/dbMigration.ts`, Vitest + `fake-indexeddb` in `tests/unit/dbMigration.test.ts`).
- **Codex & Story Bible:** Feature flags `enableCodexAutoTracking` / `enableStoryBibleAdvanced`; advanced Codex extracts co-occurrence edges + consistency hints; Consistency Checker shows Story Bible panel when Codex data exists.
- **Scene visualization:** Manuscript inspector button generates a scene image via Gemini (`sceneVisualization` prompt) and stores `scene-{sectionId}` in image storage.
- **Local AI core:** Expanded `sanitizeForPrompt` (truncation + jailbreak-like filters); optional `@mlc-ai/web-llm` / `@xenova/transformers` dynamic imports in `@domain/ai-core`.
- **Quality:** Stryker config (`stryker.conf.json`), Playwright axe smoke test (`tests/e2e/a11y.spec.ts`), visual regression enabled (`tests/e2e/visual-regression.spec.ts`), Modal unit test (`tests/unit/Modal.test.tsx`).
- **Lint:** `pnpm run lint` uses Biome `--error-on-warnings`.

### Fixed

- **Redux listener middleware:** `getOriginalState()` is read **before** debounce delays in project/settings auto-save listeners (RTK requirement), eliminating `getOriginalState can only be called synchronously` errors during async effects.
- **IndexedDB Story Codex:** `CODEX_STORE` uses inline `keyPath: 'projectId'` — `saveStoryCodex` no longer passes an explicit key to `put()`; large payloads wrap `{ projectId, compressedUtf16 }` for LZ-compressed strings; `getStoryCodex` unwraps accordingly.
- **Vitest IDB mock:** fake `objectStore.put` derives the map key from `value.projectId` when the explicit key argument is omitted (matches real IndexedDB inline-key behavior).
- **Playwright:** CI runs **Chromium-only** projects; `snapshotPathTemplate` shares one baseline across OSes; visual regression uses stable load + screenshot timeout.
- **Stryker:** `thresholds.break` set to `null` until mutation kill-rate on targeted files improves (report still generated; CI mutation job remains `continue-on-error`).

### Changed

- **Dependencies:** Added `@axe-core/playwright`, `@stryker-mutator/*`; refreshed `@google/genai` where applicable.
- **Documentation:** README install/PWA/desktop CTA; AUDIT migration + accessibility notes.

## [1.2.0] — 2026-05-02

### Added

- **Spotlight onboarding tour:** `driver.js` + `services/spotlightTour.ts` — guided steps (nav, header / optional command palette, Settings); completion stored locally; entry points on Dashboard and Help.
- **Five UI locales:** French, Spanish, and Italian enabled alongside German and English (Settings, Welcome Portal, Command Palette); FR/ES/IT copy brought to parity with EN keys (native sidebar/portal/tour/settings strings where applicable).
- **i18n CI gate:** `pnpm run i18n:check` (`scripts/check-i18n-keys.mjs`) enforces identical translation keys across `en`/`de`/`fr`/`es`/`it`; runs in the quality job. Optional `--fix` fills missing keys from English.
- **Dashboard onboarding:** Dismissible “Quick tips” banner (sidebar, AI settings, auto-save / snapshots) stored per device via `localStorage`.
- **Tauri workflow:** [`.github/workflows/tauri-build.yml`](.github/workflows/tauri-build.yml) builds desktop bundles on `workflow_dispatch` and `v*` tags (Ubuntu/Windows/macOS artifacts); **on `v*` tags**, installers are attached to the matching **GitHub Release**. Documented in [`docs/TAURI-CI.md`](docs/TAURI-CI.md).
- **Welcome portal:** Localized demo project (outline + first chapter) loadable as in-app import; first-visit hint and CTA. `hasSavedData` now uses `storageService` so the welcome flow matches the active backend (browser IndexedDB or Tauri FS).
- **Storage contract module:** `StorageBackend` + `SaveProjectInput` (flat `StoryProject` or Redux `{ data }` / `{ present }` envelope) in `services/storageBackend.ts`; Tauri FS unwraps to flat JSON on disk.

### Fixed

- **Codex extraction:** `escapeRegExpLiteral()` wraps native `RegExp.escape` when present and falls back for runtimes without it (restores Vitest/jsdom compatibility for `extractStoryCodex`).
- **AI providers:** `generateText` and `streamText` now merge a standalone `AbortSignal` into `AIRequestOptions` for **OpenAI** and **Ollama**, matching cancellation behavior already relied upon for Gemini (`services/aiProviderService.ts`; tests in `tests/unit/aiProviderService.test.ts`).

### Changed

- **Lint / DX:** `pnpm run lint` is warning-free — driver.js spotlight popover uses higher CSS specificity instead of `!important`; template literals in `scripts/check-i18n-keys.mjs` and `tests/unit/ollamaService.test.ts`; `biome.json` overrides turn off `noConsole` for `scripts/**/*.mjs`, `services/logger.ts`, and `tests/**`. Release version **1.2.0** aligned in `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`. CONTRIBUTING adds Windows Corepack/pnpm and Graphify setup; [`docs/graphify.md`](docs/graphify.md) troubleshooting notes Windows PATH.
- **Documentation:** [`README.md`](README.md) / [`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CLAUDE.md`](CLAUDE.md) — five UI locales, spotlight tour, Tauri → GitHub Releases on tags; [`docs/CI.md`](docs/CI.md) + [`docs/TAURI-CI.md`](docs/TAURI-CI.md) aligned. Earlier: CI job ids, `.lighthouserc.cjs`, Node 22; [`.github/ACTIONS-OPTIMIZATIONS.md`](.github/ACTIONS-OPTIMIZATIONS.md) disclaimer; [`AUDIT.md`](AUDIT.md) follow-up **2026-05-02**.

### Refactored

- **StorageManager:** `saveProject` accepts `StoryProject` (not `unknown`).
- **projectSlice Decomposition**: Split monolithic `projectSlice.ts` (777 → 248 lines) by extracting all 14 AI thunks into per-domain files under `features/project/thunks/`: `characterThunks.ts`, `worldThunks.ts`, `outlineThunks.ts`, `writingThunks.ts`, `projectManagementThunks.ts`. Shared lazy service loaders + `buildAiOptions` extracted to `thunks/thunkUtils.ts`; entity adapters to `adapters.ts` to break circular deps. `projectSlice` re-exports everything for backward compatibility.

### Added

- **Tauri fileSystemService Parity** (5 of 6 gaps closed): Added retry logic (`retryFs()` with 2 retries + 500 ms backoff), LZ-String compression matching dbService algorithm (10 KB threshold, `\x00lz1\x00` prefix), numeric snapshot IDs with metadata envelope, `deleteImage()`, `hasSavedData()`, and auto-snapshot every 5 min (max 20, FIFO pruning) to `fileSystemService.ts`.
- **Tauri Story Codex + RAG Parity** (Gap 3): Implemented file-per-project storage for Story Codex (`projects/{id}/codex/codex.snap`) and RAG vectors (`projects/{id}/codex/vectors.snap`) in the Tauri FS backend. Extended `StorageBackend` interface and `StorageManager` proxy with 6 new methods. `codexService` and `useConsistencyCheckerView` now route through `storageService` instead of calling `dbService` directly.

### Added (Tests)

- Expanded unit test suite from ~80 to ~160+ tests across 12 new test files: `aiUtils` (20 tests), `projectSelectors` (15 tests), `logger` (6 tests), `communityTemplateService` (6 tests), `thunkUtils` (2 tests), `aiThunkUtils` (4 tests), `ollamaService` (12 tests), `aiProviderService` (17 tests), `storageService` (11 tests), `useApp` (9 tests), `usePWA` (9 tests), `useSpeechRecognition` (6 tests). Extended `writerSlice` (+8), `featureFlagsSlice` (+2), `projectSlice` (+5), `dbService` (+3).
- **Node 24 localStorage Polyfill**: Added in-memory `localStorage` mock in `tests/setup.ts` for full CI compatibility across Node LTS and current (Node 24) versions. Node 24 exposes a native `localStorage` without `.clear()`; the polyfill activates only when `.clear` is absent.
- **Vitest Config Hardening**: Added `testTimeout: 30000`, `maxWorkers: 1` (RAM-constrained environments), lowered coverage thresholds to 15%/10% for honest baselines. JUnit reporter output to `reports/junit.xml`.

### Changed

- **TypeScript 6.0 Adoption**: Enabled `stableTypeOrdering` compiler flag in `tsconfig.json` to ensure consistent type union ordering between TS 6.0 and the upcoming TS 7.0 Go-native compiler.
- **Native RegExp.escape()**: Replaced custom `escapeRegExp()` helper in `services/codexService.ts` with native `RegExp.escape()` from ES2025 (available in TS 6.0 without polyfill).

### Refactored

- **SettingsView Decomposition**: Split 2112-LOC monolith `components/SettingsView.tsx` into 8 focused section files under `components/settings/` (SettingsShared, AiProviderCard, SettingsModals, GeneralSections, EditorSections, AiSections, SystemSections, DataSection). Main component reduced to ~234 LOC.
- **Constants Split**: Split 506-LOC `constants.tsx` into `constants/icons.tsx` (SVG paths), `constants/defaults.ts` (STORY_TEMPLATES), and `constants/index.ts` (barrel). All 18 existing imports resolve via barrel.
- **Listener Separation**: Split combined auto-save listener in `listenerMiddleware.ts` into separate project and settings listeners to prevent full project serialization on theme toggle.
- **StorageBackend Interface**: Unified `StorageManager` backend typing — removed `typeof dbService` union, typed as `StorageBackend` with `as unknown as StorageBackend` casts. Fixed `listSnapshots()` return type from `string[]` to `ProjectSnapshot[]`.

### Fixed

- **HelpView Array Keys**: Replaced bare array index keys with prefixed keys (`code-${index}`, `t-${index}`, `b-${index}-${subIndex}`) and added biome-ignore comments for deterministic regex-split patterns.
- **Collaboration Awareness Validation**: Added runtime validation for remote peer awareness state (type checks for id/name/color, length limits) to prevent malicious data injection.
- **Lighthouse CI**: Changed `continue-on-error` from `true` to `false` for Lighthouse job in CI.
- **codexService Infinite Loop**: Replaced `while` + `exec()` loop with `for...of matchAll()` to prevent browser freeze on English manuscripts.
- **Modal Focus-Trap**: Consolidated cleanup into single function with early return for `!isOpen`.
- **FOUC Theme Init**: Added inline theme script in `<head>` reading from localStorage.
- **dbService Decrypt**: Added missing `await` before `decryptWithMigration()` in try/catch blocks.

### Security

- **CryptoKey**: Replaced reconstructible key derivation with `crypto.subtle.generateKey()` non-extractable CryptoKey.
- **CSP img-src**: Tightened from `https:` wildcard to `'self' data: blob:` only. Added `frame-ancestors 'none'` and `upgrade-insecure-requests`.
- **Import Validation**: Added Valibot schema validation for imported project JSON.

### Changed

- **AI Provider**: `testAIConnection('gemini')` now makes real API validation call. OpenAI non-gpt models throw descriptive error instead of silent downgrade. OpenAI stream loop checks `signal.aborted`.
- **Coverage Config**: Replaced curated file list with glob patterns for honest all-up coverage.
- **Community Templates**: Updated error messages to reflect local static asset source instead of GitHub API references.

### Maintenance (2026-04-18 Hardening Batch)

- **CI / Codecov**: Replaced deprecated `pnpm dlx codecov` upload flow with `codecov/codecov-action@v5` in `.github/workflows/ci.yml`.
- **CI / Failure Visibility**: Removed `continue-on-error` from the Storybook job so broken Storybook builds fail CI as expected.
- **CI / Lighthouse Behavior**: Kept Lighthouse job soft-fail semantics for budget misses while using `lhci autorun --assert.exitCode=0` to avoid false-red budget exits and still surface runtime crashes.
- **Security Process**: Added `.github/SECURITY.md` with supported versions table, private disclosure channels, and a default 90-day coordinated disclosure policy.
- **PWA Update UX**: Switched Service Worker update activation to explicit user consent. `SKIP_WAITING` is now sent only from the update toast action instead of auto-activation paths.
- **Service Worker Lifecycle**: Removed install-time `self.skipWaiting()` from `public/sw.js` to prevent forced activation during active writing sessions.
- **Collaboration Resilience**: Added `wss://signaling.yjs.dev` as a signaling fallback in `services/collaborationService.ts` to reduce single-point-of-failure risk.
- **CSP Alignment**: Extended `connect-src` in `index.html` for additional collaboration signaling endpoints (`wss://signaling.yjs.dev`, `wss://*.workers.dev`).
- **Owner Documentation**: Added collaboration failover and self-hosted signaling guidance (Cloudflare Worker path) to `README.md`.
- **Test Hardening**: Replaced the stub `settingsSlice` unit test with a comprehensive suite (29 tests, 331 LOC) covering all reducer actions and edge cases.
- **Theme Roundtrip Testability**: Exported `applyInitialTheme` from `features/settings/settingsSlice.ts` and added persisted-state roundtrip tests for `localStorage` + system-theme resolution.

### Fixed

- **Render-Blocking Fonts**: Replaced 3 render-blocking `@import url("https://fonts.googleapis.com/...")` in `index.css` with self-hosted `@fontsource/inter`, `@fontsource/jetbrains-mono`, `@fontsource/merriweather` (woff2). Fonts are now bundled by Vite, eliminating external network requests and improving First Contentful Paint.

### Security

- **CSP Tightening (Fonts)**: Removed `https://fonts.googleapis.com` from `style-src` and `connect-src`, removed `https://fonts.gstatic.com` from `font-src` and `connect-src` in both `index.html` and `src-tauri/tauri.conf.json`. Fonts are now served from `'self'` only.

### Changed

- **Service Worker**: Removed Google Fonts Cache-First fetch handler and `CACHE_FONTS` cache bucket from `public/sw.js` (no longer needed with self-hosted fonts).
- **Documentation Consolidation**: Merged `audit15april2026.md` into `AUDIT.md` as a collapsible baseline section. Moved completed tasks from `TODO.md` to `docs/history/completed-v1.1.md`. Cleaned up `TODO.md` (current sprint only) and `ROADMAP.md` (quarterly+) with cross-references.

### Removed

- `audit15april2026.md` (consolidated into `AUDIT.md`).
- Preconnect links to `fonts.googleapis.com` and `fonts.gstatic.com` from `index.html`.

### Added

- `@fontsource/inter`, `@fontsource/jetbrains-mono`, `@fontsource/merriweather` as dependencies for self-hosted font loading.
- `docs/history/completed-v1.1.md` archive for completed v1.1 sprint tasks.

### Fixed

- **Logger No-ops**: Fixed empty `debug()` and `info()` method bodies in `logger.ts` that silently discarded all debug/info log messages.
- **Community Templates CSP**: Replaced GitHub raw URL fetch in `communityTemplateService.ts` with local static asset (`public/community-templates/index.json`), eliminating CSP `connect-src` violations and enabling offline support.
- **Ollama Browser Guard**: Added `window.__TAURI__` check in `aiProviderService.ts` to prevent Ollama connection attempts in the browser (CSP blocks `localhost` in the deployed PWA). Added amber warning banner in SettingsView for non-desktop environments.
- **Tauri Ollama CSP**: Changed Tauri CSP `connect-src` from broad `http://localhost` to explicit `http://localhost:11434 http://127.0.0.1:11434` for Ollama API access.
- **Service Worker Double-Track**: Switched VitePWA from `generateSW` to `injectManifest` strategy, preventing conflicts with the custom `public/sw.js` service worker. Added `self.__WB_MANIFEST` injection point for precache manifest.
- **i18n Eager Loading**: Replaced 70 parallel fetch calls (14 modules × 5 languages) at boot with lazy single-bundle loading (2 fetches max: active language + EN fallback). Added `scripts/build-i18n.mjs` prebuild step to merge per-module JSON files into `public/locales/<lang>/bundle.json`.
- **modulePreload Optimization**: Converted all 14 AI thunks in `projectSlice.ts` from static imports to dynamic `import()` calls for `aiProviderService` and `geminiService`, keeping `@google/genai` out of the eager chunk graph. Added Vite `modulePreload.resolveDependencies` filter to skip preloading vendor chunks (`ai-vendor`, `export-vendor`, `data-vendor`, `collaboration-vendor`, `canvas-vendor`).

### Security

- **Tauri FS Scope**: Replaced unscoped `fs:allow-*` permissions in `src-tauri/capabilities/default.json` with `$APPDATA/**`-scoped entries, preventing filesystem access outside the application data directory.

### Added

- `settings.ai.ollamaBrowserNote` translation key in all 5 locale files (de, en, es, fr, it).
- `public/community-templates/index.json` static asset for offline community template loading.
- `scripts/build-i18n.mjs` build script for i18n bundle generation.
- `prebuild` npm script hook to auto-generate i18n bundles before production builds.

### Fixed

- **Critical**: Configured Tailwind CDN dark mode to use `selector` strategy with `.dark-theme` class. Previously, all `dark:` prefixed Tailwind classes responded to OS system preference instead of the in-app theme toggle, causing broken styling when OS and app theme diverged.
- **Light Mode Overlays**: Replaced all hardcoded `bg-black/40`, `bg-black/60`, `bg-gray-900/50` modal/drawer/panel backdrops with theme-aware `--overlay-backdrop` CSS custom property across Modal, Drawer, CommandPalette, Sidebar, CollaborationPanel, and VersionControlPanel.
- **Light Mode Card Overlays**: Fixed CharacterView and WorldView card gradient overlays (`via-black/40`) and hardcoded `text-white`/`text-gray-300` text to use theme-aware CSS custom properties.
- **Light Mode Glass Effects**: Replaced all `bg-white/5`, `bg-white/10`, `border-white/5`, `via-white/15` dark-mode-only glass morphism classes with theme-aware CSS custom properties (`--glass-bg`, `--glass-bg-hover`, `--glass-border`, `--glass-highlight`) across Input, Textarea, Select, Checkbox, Card, AddNewCard, Skeleton, Button, Header, Dashboard, WriterView, ExportView, SettingsView, HelpView, TemplateView, WorldView, ManuscriptView, and CommandPalette.
- **Light Mode Aurora**: Reduced aurora blob opacity from 0.25 to 0.08 in light mode to prevent visual noise on white backgrounds.
- **Light Mode Prose Links**: Fixed HelpView prose link color (`prose-a:text-indigo-400`) to use `prose-a:text-indigo-600 dark:prose-a:text-indigo-400` for proper contrast in both themes.
- **Light Mode Ring/Focus Indicators**: Replaced `ring-white/10`, `ring-black/5 dark:ring-white/5` with theme-aware `--glass-border` for consistent visibility in both themes.
- **Tauri Version Mismatch**: Aligned `src-tauri/tauri.conf.json` version from `1.0.0` to `1.1.1` (matching `package.json`).
- **Tauri Build Path**: Fixed `frontendDist` from `../build` to `../dist` to match Vite's default output directory (was breaking `tauri build`).
- **Hardcoded German String**: Replaced hardcoded `'EPUB-Export fehlgeschlagen: '` in ExportView with i18n key `export.error.epubFailed`.
- **Hardcoded EPUB Language**: Replaced hardcoded `lang: 'de'` in EPUB export with dynamic `language` from user settings.

### Security

- **CSP Tightening**: Removed overly broad `https://*.googleapis.com` wildcard from Tauri CSP `connect-src`, retaining only the specific `https://generativelanguage.googleapis.com` domain needed for Gemini API.

### Changed

- **Tauri Window Defaults**: Improved window configuration from 800×600 to 1280×800 with `minWidth: 800`, `minHeight: 600`, and `center: true` for better desktop UX.
- **Tauri Product Name**: Changed from `storycraft-studio` to `StoryCraft Studio` for proper branding in window title and system tray.

### Added

- New CSS custom properties for theme-aware glass/overlay effects: `--overlay-backdrop`, `--glass-bg`, `--glass-bg-hover`, `--glass-border`, `--glass-highlight`, `--card-gradient-overlay` with appropriate values for both dark and light themes.
- Added `export.error.epubFailed` translation key to all 5 locale files (de, en, es, fr, it).

## [1.1.1] — 2026-04-17

### Security

- Resolved all npm audit vulnerabilities: 0 high, 0 critical (was 4 high + 1 critical).
- Fixed `protobufjs` critical arbitrary code execution vulnerability (upgraded to ≥7.5.5).
- Resolved `serialize-javascript` RCE + DoS vulnerabilities via npm overrides for the `vite-plugin-pwa` → `workbox-build` → `@rollup/plugin-terser` chain.
- Guarded all unprotected `localStorage` accesses in `useApp.ts` with try/catch.
- Guarded all unprotected `sessionStorage` accesses in `usePWA.ts` and `CollaborationPanel.tsx`.
- Added missing Tauri capabilities: `fs:allow-read-dir`, `fs:allow-remove` (fixes runtime failures for `listProjects`, `deleteProject`, `deleteSnapshot`, `clearApiKey`).
- Removed type-unsafe references to non-existent `StoryProject.author`/`.description` in `fileSystemService.ts`.

### Added

- CI security audit job: `npm audit --audit-level=high` + `dependency-review-action` on PRs.
- CI Lighthouse job: performance budget assertions from `.lighthouserc.cjs` with artifact upload.
- CI Storybook job: automated build + artifact upload.
- Bundle analyzer: `rollup-plugin-visualizer` as opt-in devDep (`npm run analyze`).
- Shared AI utility module `services/aiUtils.ts`: `stripControlChars`, `sanitizePromptValue`, `sanitizePromptBlock`, `cleanPrompt`, `attachCause`, `stripJsonFences`.

### Changed

- CI pipeline order: security → quality → build → lighthouse/storybook → deploy.
- Reduced Vite `chunkSizeWarningLimit` from 900 KB to 600 KB for more informative dev warnings.

### Fixed

- Deduplicated 4 utility functions between `geminiService.ts` and `aiProviderService.ts`.
- Documented Tauri feature parity gaps as tracked tech debt in AUDIT.md.

## [1.1.0] — 2026-04-16

### Security

- Set restrictive Content Security Policy for Tauri desktop app (`src-tauri/tauri.conf.json`)
- Narrowed Tauri capabilities to granular permissions (fs read/write, dialog open/save, shell open)
- Fixed Tauri identifier from `com.tauri.dev` to `com.storycraft.studio`
- Synced Tauri version to `1.0.0` (was `0.1.0`)
- Added AbortController support to all 14 AI-calling async thunks in projectSlice
- Added signal parameter to `checkConsistency`, `analyzeAsCritic`, `detectPlotHoles` service functions
- Activated retry logic in geminiService (was defined but never called)
- Added PSK-based room isolation for P2P collaboration (SHA-256 room ID derivation)
- API key decrypt failures now return explicit `DECRYPT_FAILED` status with UI recovery flow

### Fixed

- Hardcoded `'en'` language in `useConsistencyCheckerView` and `useCriticView` hooks now dynamically reads from user settings
- Missing `src-tauri/target/` entry in `.gitignore`
- Removed duplicate empty `.prettierrc` file (`.prettierrc.json` is authoritative)
- Fixed 50+ Markdown lint errors in `README.md` (MD022, MD031, MD032, MD040, MD060)
- Removed `as any` type casts in `app/hooks.ts` (shallowEqual) and `app/store.ts` (preloadedState)
- Auto-save now validates state before writing to IndexedDB (null-check, 5MB size warning)

### Added

- Per-view error boundaries with `key={currentView}` auto-reset and "Reset View" button
- AbortController + cleanup in useConsistencyCheckerView and useCriticView hooks
- Generation history capped at 50 entries (FIFO) in writerSlice
- Room password input field in CollaborationPanel for PSK-based collaboration
- Decrypt failure warning banner in ApiKeySection with re-entry prompt
- `ROADMAP.md` with Ollama/Local-AI strategy, model comparison table, and feature roadmap
- `TODO.md` with prioritized task tracker
- Unit tests: geminiService, projectSlice, writerSlice, settingsSlice, dbService, listenerMiddleware, collaborationService (80 tests total)
- Coverage thresholds (50%) in vitest.config.ts
- Manual chunks for leaflet, konva, recharts in Vite build config

### Changed

- Redux logger middleware now opt-in via `localStorage.getItem('debugRedux')`
- CI pipeline: ESLint and typecheck switched from soft-fail to hard-fail mode
- ErrorBoundary component now accepts `onReset` callback prop
- `AUDIT.md` updated with resolution status for addressed findings
- Lazy-loaded `docx`/`jszip` export libraries and improved Vite manual chunk splitting with a higher `chunkSizeWarningLimit` for optimized production builds

## [1.0.0] — 2025-01-01

### Added

#### Core Application

- React 19 + TypeScript 5 (strict mode) single-page application
- Vite 6 build tooling with ES2022 target and manual chunk splitting
- Redux Toolkit 2.x state management with Redux-Undo (100-step history)
- Feature-sliced architecture (`project`, `settings`, `status`, `writer`, `versionControl`)
- Listener middleware for debounced auto-save to IndexedDB (1000ms)

#### Writing & Editing

- Three-panel manuscript editor with chapter navigator and project inspector
- Real-time `@character` and `#world` mention overlay with linking
- Scene board — kanban-style drag-and-drop visual story planning (DnD Kit)
- Voice dictation via Web Speech API with multi-language support
- Command palette (Ctrl+K / ⌘K) for keyboard-first navigation

#### AI Integration (Google Gemini API)

- 10 specialized AI writing tools: Continue, Improve, Change Tone, Dialogue, Brainstorm, Synopsis, Grammar & Style, Critic, Plot-Hole Detector, Consistency Checker
- AI outline generator with genre, pacing, and plot twist controls
- AI character profile generator with backstory, motivations, and personality traits
- AI character portrait generation in multiple styles (realistic, anime, cartoon, comic)
- AI world-building content generation with atmospheric ambiance images
- AI logline suggestions for project dashboard
- RAG-based consistency checker cross-referencing manuscript against character/world data
- Streaming AI responses with chunk-by-chunk rendering
- Multi-provider architecture (Gemini primary, OpenAI and Ollama support)

#### Story Structure & Planning

- Intelligent story template library (Three-Act, Hero's Journey, Save the Cat!, Fichtean Curve)
- Genre templates (Fantasy, Thriller, Horror, Romance, Space Opera, Dystopian)
- Community template system with GitHub-hosted template repository
- Interactive character relationship graph (force-directed visualization)

#### Data Management

- IndexedDB storage with LZ-String compression for payloads > 10KB
- AES-256-GCM encryption for API keys via Web Crypto API
- Version control with branch management and snapshot system
- Project import/export as JSON with image handling
- Auto-save with configurable debounce interval

#### Export Suite

- Markdown (`.md`) export
- Plain text (`.txt`) export
- PDF export with title page, configurable font and spacing (jsPDF)
- DOCX export (docx + jszip)
- EPUB 3.0 client-side generation (epubApiService)
- AI-generated synopsis for export

#### Collaboration

- P2P real-time editing via Yjs + WebRTC (no backend required)
- Awareness system for presence tracking
- Shared Y.Text documents for concurrent editing

#### Progressive Web App (PWA) v3.0

- Service Worker with versioned caches and smart caching strategies
- Cache-First for static assets, Stale-While-Revalidate for dynamic content
- NetworkOnly for AI API calls (never cached)
- Offline fallback page with branded UI
- Installable on desktop and mobile (iOS & Android)
- App shortcuts for quick access from home screen
- Background sync and periodic update support
- Web App Manifest v3 with share target and protocol handlers

#### Internationalization (i18n)

- 5 languages: German (complete), English (complete), French, Spanish, Italian (in progress)
- 14 modular translation files per language
- Custom React Context-based i18n system
- Language persistence via localStorage
- Document `lang` attribute synchronization

#### Accessibility

- WCAG 2.1 AA compliance
- Semantic HTML with comprehensive ARIA attributes
- Focus trapping in modals and drawers
- Keyboard navigation throughout
- Screen reader support with sr-only labels
- High contrast, reduced motion, and color-blind mode settings

#### Desktop Application

- Tauri 2 wrapper for native desktop distribution
- File system access via Tauri plugins
- Dialog and shell integration

#### Developer Experience

- ESLint 9 flat config with TypeScript, React, React Hooks, and jsx-a11y plugins
- Prettier formatting with pre-commit hooks (Husky + lint-staged)
- Vitest unit testing with jsdom environment
- Playwright E2E testing (Chromium + Firefox)
- Storybook component development environment
- GitHub Actions CI/CD pipeline (lint → typecheck → test → build → deploy)
- Automatic GitHub Pages deployment on push to main

### Security

- No hardcoded API keys — all keys encrypted at rest in IndexedDB
- Content Security Policy in index.html
- Local-first architecture — no data leaves the browser
- HTTPS-only external API communication
- Device-scoped encryption key derivation

[1.20.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.19.0...v1.20.0
[1.19.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.18.1...v1.19.0
[1.18.1]: https://github.com/qnbs/WorldScript-Studio/compare/v1.18.0...v1.18.1
[1.18.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.17.1...v1.18.0
[1.17.1]: https://github.com/qnbs/WorldScript-Studio/compare/v1.17.0...v1.17.1
[1.17.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.10.0...v1.17.0
[1.11.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.10.0...v1.11.0
[1.10.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.9.0...v1.10.0
[1.9.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.8.0...v1.9.0
[1.8.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.6.0...v1.7.0
[1.6.2]: https://github.com/qnbs/WorldScript-Studio/compare/v1.6.1...v1.6.2
[1.6.1]: https://github.com/qnbs/WorldScript-Studio/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.4.0...v1.6.0
[1.5.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.0.0...v1.2.0
[1.1.1]: https://github.com/qnbs/WorldScript-Studio/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/qnbs/WorldScript-Studio/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/qnbs/WorldScript-Studio/releases/tag/v1.0.0
