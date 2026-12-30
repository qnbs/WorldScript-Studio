# Sketches for the redesign (#1582)

Working material for one decision. This branch is never merged, and nothing here is app code.

- `sketch/index.html` draws direction A, the atlas. `sketch/b.html` draws direction B, the book block (start page only).
- Address: `index.html?view=start|board|person|people|atlas&story=tide|krimi|sach|leer|gross&lang=de|en|ar|ja&theme=day|night|sepia|contrast`. Arabic exists for the start page, Japanese for the start page and the board.
- `sketch/shoot.mjs` renders pictures. The pictures live on the branch `evidence/1582-direction`, in `evidence/1582/`.
- The same branch has `ACTIONS.md`, the list of every action of the app as it is today.

## What is real and what is invented

The story, its people, its places and the first three chapters come from the demo project. Chapters 4 to 18, all word counts, dates and the other books are invented for the sketches.

## What each part needs from the project

| Part                            | Data                                              | State today                                                        |
| ------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------ |
| Route, written and planned      | order and text of the chapters                    | exists                                                             |
| Land on the start page          | words per chapter                                 | exists                                                             |
| Place names, route in the atlas | locations, coordinates, scene location            | exists, editor for coordinates in #1581                            |
| Who appears in a scene          | linked characters of a scene                      | exists                                                             |
| Tension line                    | tension per scene, set by the writer or estimated | exists on the canvas                                               |
| Connections of a character      | relationships with a type and a strength          | stored and shown in the graph                                      |
| Way sign of a character         | shape and color                                   | **new optional field**; without it the app picks one from the name |
| Own names for acts              | text per act                                      | **new optional field**; without it "Act 1" stays                   |

## Fonts

Commissioner (SIL Open Font License 1.1, `sketch/fonts/LICENSE-Commissioner`) is new. Inter, Merriweather and Noto are already part of the app. In the app only one weight and the needed characters of Commissioner would ship; #1583 has to show that the bundle does not grow.
