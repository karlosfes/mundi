import {localRequest as fetch} from '../host.js';
// After an update: a window with what the new version brought, and the tour of only that. And on the main menu, a
// small note at the top right when a newer Mundi is out (from the manifest on GitHub; quiet when offline).
import { state, notify, settings, saveSettings, toast } from '../core/store.js';
import { VERSION, CHANGELOG, newer } from '../core/version.js';
import { tutorialOn, startTutorial, TOUR_VERSION } from './tutorial.js';
import { icon } from './icons.js';
import { ACT } from './reg.js';

const S = () => settings() as any;
const REMOTE = 'https://raw.githubusercontent.com/tjalis/Mundi/main/manifest.json';
const REPO = 'https://github.com/tjalis/Mundi';

/* ---------- the changelog, once after an update ---------- */

// Someone who played before has seen the tour; someone new gets the welcome instead (and never this window).
function seenVersion(): string {
    const s = S();
    if (!s.lastVersion) { s.lastVersion = VERSION; saveSettings(); }
    return s.lastVersion;
}
// opened by hand (Settings → Game → What's new): this version's changelog, anywhere, with only "Got it"
let asked = false;
export function whatsNewHtml(): string {
    if (asked && !tutorialOn()) return changelogHtml(false);
    if (state.view !== 'menu' || tutorialOn() || !S().tourSeen) return '';
    if (!newer(VERSION, seenVersion())) return '';
    return changelogHtml(newer(TOUR_VERSION, seenVersion()));
}
function changelogHtml(offerTour: boolean): string {
    const r = CHANGELOG[0];
    return `<div class="mu-recap-veil mu-wn-veil"><section class="mu-recap mh-glass mu-wn" role="dialog" aria-label="What's new">
        <header><small>Mundi ${r.v.replace(/\.0$/, '')}</small><h3>${r.title}</h3></header>
        <ul class="mu-wn-list">${r.items.map(([ic, t]) => `<li>${icon(ic)}<span>${t}</span></li>`).join('')}</ul>
        ${offerTour   // Stella's tour of what's new: only for someone coming from before it
            ? `<footer><p>Want a quick look at what's new? Stella shows only the new things.</p>
            <div class="mu-row"><button class="mu-ghost" data-act="wn-close">Not now</button><button class="mu-primary" data-act="wn-tour">${icon('forward')}<span>Show me</span></button></div></footer>`
            : `<footer><div class="mu-row"><button class="mu-primary" data-act="wn-close">Got it</button></div></footer>`}</section></div>`;
}
function seen() { S().lastVersion = VERSION; saveSettings(); }

/* ---------- a newer version on GitHub ---------- */

const U = { checked: false, remote: '', busy: false, help: false };
async function check() {
    U.checked = true;
    try {
        const r = await fetch(`${REMOTE}?t=${Date.now()}`, { cache: 'no-store' });
        if (!r.ok) return;
        const v = String((await r.json())?.version ?? '');
        if (/^\d+(\.\d+){0,3}$/.test(v) && newer(v, VERSION)) { U.remote = v; notify(); }
    } catch { /* offline: say nothing */ }
}
export function updateHtml(): string {
    if (state.view !== 'menu') return '';
    if (!U.checked) void check();
    if (!U.remote || S().updateDismissed === U.remote || tutorialOn() || whatsNewHtml()) return '';   // not over the changelog
    return `<aside class="mu-upd mh-glass" role="status">
        <span class="mu-upd-ic">${icon('download')}</span>
        <div><b>Mundi ${U.remote} is out</b><small>You have ${VERSION}.${U.help ? ' Update it in SillyTavern: Extensions → Manage extensions → Mundi → Update, then reload the page.' : ''}</small>
            <div class="mu-row"><button class="mu-primary" data-act="upd-go" ${U.busy ? 'aria-disabled="true"' : ''}>${U.busy ? 'Updating…' : 'Update'}</button><a class="mu-upd-link" href="${REPO}" target="_blank" rel="noopener">What's new</a></div></div>
        <button class="mu-ibtn mu-ghost" data-act="upd-x" aria-label="Dismiss" title="Not now">${icon('x')}</button></aside>`;
}
// SillyTavern's own extension update (a git pull); Mundi can be installed for one user or for all of them.
// (the folder it was installed in: "Mundi" from the URL, but a zip can be "Mundi-main")
const FOLDER = decodeURIComponent(/\/third-party\/([^/]+)\//.exec(import.meta.url)?.[1] ?? 'Mundi');
async function update() {
    if (U.busy) return;
    U.busy = true; notify();
    const headers = (globalThis as any).SillyTavern?.getContext?.().getRequestHeaders?.() ?? { 'Content-Type': 'application/json' };
    let ok = false;
    for (const global of [false, true]) {
        try {
            const r = await fetch('/api/extensions/update', { method: 'POST', headers, body: JSON.stringify({ extensionName: FOLDER, global }) });
            if (r.ok) { ok = true; break; }
        } catch { /* try the other */ }
    }
    U.busy = false;
    if (ok) { S().updateDismissed = U.remote; saveSettings(); toast('Mundi updated. Reloading…', 'success'); setTimeout(() => location.reload(), 1200); }
    else { U.help = true; toast('Could not update from here.', 'info'); }
    notify();
}

Object.assign(ACT, {
    'wn-close': () => { asked = false; seen(); notify(); },
    'wn-open': () => { asked = true; notify(); },
    'wn-tour': () => { seen(); startTutorial('new'); },
    'upd-go': () => { void update(); },
    'upd-x': () => { S().updateDismissed = U.remote; saveSettings(); notify(); },
});
