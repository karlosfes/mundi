# Mundi for Lumiverse · Spindle preview 0.1.2

This is an independent port of [tjalis/Mundi](https://github.com/tjalis/Mundi) 0.2.1 at cd71706b7b72fa5f6a866a2d96839af5c07a82bd. The original simulation, UI, tutorial, worlds, and art are included. See LICENSE for AGPL-3.0 terms and assets/sfx for the sound credits. This modified version replaces the application entry, asset loading, persistence, library and generation integrations. It targets the Spindle APIs in prolix-oc/Lumiverse at d60addb.

## Install from GitHub

If your Lumiverse server has access to this private repository, use `https://github.com/karlosfes/mundi` in Spindle and select `main`. The prebuilt bundles are checked in. For servers without private repository access use the local installation below.

## Updating to 0.1.2

Update from the main branch in Spindle, then reload Lumiverse. For a local install, replace the files inside `extensions/mundi/repo/` and restart the backend. Leave your user storage intact. If portraits stay on the gray placeholder, check that Mundi has the Images permission and that the original card has a portrait in Lumiverse.

**People → Favorites** includes both Lumiverse favorites and characters starred locally in Mundi. The picker reads the current user's favorites on launch and when you enable the filter. Toggle it off and on to refresh. Changes in Mundi stay local. This integration uses Lumiverse's same-origin `/api/v1/settings/favorites` endpoint. If unavailable, local stars still work.

The picker and library now load small portraits as cards approach the viewport. Search results skip queued images that have left the grid. The host fetches the authenticated image URL provided by Spindle, with a fallback to Spindle's binary image API.

## Local installation

1. Download the repository ZIP and extract its contents to `<DATA_DIR>/extensions/mundi/repo/` on the backend. Check for `<DATA_DIR>/extensions/mundi/repo/spindle.json` and `repo/dist/frontend.js`. On Docker use the mounted data volume.
2. As the server owner, open the Spindle extensions panel and select **Import Local**. This scans the local extensions directory. Grant Mundi the permissions listed below and enable it. Reload the page if the new tab is missing.
3. Configure an active Lumiverse model connection. Open **Mundi** in the drawer or search the command palette, then select **Play Mundi**. Try the tour without a provider, or choose New game, a world, its example cast and a player.
4. Use **↩ Lumiverse** to leave. Allow pending saves to finish before shutting down the client. Open **Load** or **Continue** on your next visit.

## Data and permissions

- Generation uses Spindle quiet calls with the active connection. The configured provider receives the relevant character, player, scene, triggered lore and recent story. Other Mundi actions can generate extra calls.
- Characters, personas, images and world books let the port read your library. It keeps local copies for play. Changes never write back to Lumiverse cards. Copied records may become stale. Mundi's library can retain information after the originals change or are deleted.
- Per-user Spindle storage contains a compressed snapshot of games, local cards, settings, files and messages. The previous revision is retained during writes. Back up `<DATA_DIR>/users/<userId>/extensions/mundi/` before updating. Use one window per account. Reload if a competing save is detected.
- Games live in Mundi. Ordinary Lumiverse chats and SillyTavern saves are separate. No migration is included.

## Preview limits

The Spindle sandbox blocks remote media and some file downloads. The original native control panels, add-ons, speech, image generation, sprite management, library file imports, background library and automatic updater are unavailable. Some upstream labels, help, and controls still refer to SillyTavern. Custom world file workflows and exports are experimental. The embedded art uses WebP. First load can take a while.

Dialogue uses a single speaker per response, a 48-message history window and simple keyword or constant lore activation. Responses appear at completion. Stop discards a late reply and may leave a provider request running. Full Lumiverse prompt assembly, advanced lore rules, and native group turn scheduling are outside this preview.

## Source and checks

Use Node 22+ and run `npm ci`, `npm test`, then `npm run build` in the source folder. The two output bundles in dist and spindle.json are sufficient for local import. The source ZIP includes the originals used to generate the embedded assets. Normal builds exclude the smoke test entry.

The backend tests cover revision publication, conflicts, user separation, session targeting, library pagination and generation routing. A Chromium check used Lumiverse's sandbox implementation with a simulated Spindle transport, storage and provider. It exercised onboarding, created a modern game with ten residents via the game API, sent a line, received a reply, branched and reloaded a save. A live Lumiverse installation and real provider remain unverified.
