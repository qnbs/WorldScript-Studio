# Product

What WorldScript Studio is for, and what it must never do. One page on purpose; details are linked.

## For whom

People who write long stories: novels, series, screenplays, game worlds. They work alone or in a small group, often for months on one project, on a laptop and a phone, sometimes offline. Many do not write in English. They are writers, not engineers.

## What it does for them

It keeps the manuscript, characters, worlds, plot and research of one story together, from the first idea to the export. It is a writing application first. AI is an optional helper, and everything except AI features works without it. The full tour is in the [README](../README.md#product-tour).

## What it must never do

1. **Lose or overwrite text silently.** If something cannot be saved, the app says so, keeps the text on screen and offers a copy.
2. **Claim something that is not true.** "Saved" means stored. "Local" means nothing left the device. "Encrypted" names what is encrypted.
3. **Send a manuscript anywhere without the writer's choice.** Each networked feature says where the text goes. See [privacy, storage and security](../README.md#privacy-storage-and-security).
4. **Require an account, a subscription or an AI provider** in order to write.
5. **Change the manuscript on its own.** AI proposes; the writer accepts or rejects.
6. **Spend the writer's money or data volume unasked.** Paid AI requests and large model downloads start only after a clear action.
7. **Lock work in.** Projects can always be exported and backed up.
8. **Shut people out.** Every feature works by keyboard and screen reader, on a phone, and in every supported language. See [accessibility](ACCESSIBILITY.md).

When a feature conflicts with one of these, the feature waits.

## Where to look next

- [Design](DESIGN.md): how it should look and feel
- [Known limitations](../README.md#known-limitations-and-truth-boundaries): where the app does not meet its own bar yet
- [Threat model](SECURITY-THREAT-MODEL.md): what we protect against
