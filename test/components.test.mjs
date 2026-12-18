// The frame's components, rendered on the server (Svelte's render) through
// Vite with the Svelte plugin, as an app's build compiles them. What they
// draw by default matters most: no app switcher and no dock unless the app
// asks (an app that doesn't, PagerArchive, sees nothing new).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const NAMES = ['Frame', 'Menu', 'BottomBar', 'AccountMenu', 'AppSwitcher', 'LiveBadge', 'Icon', 'DateRange', 'Suggest', 'StateBadge', 'Banner', 'DataTable', 'Confirm', 'MoreActions', 'ErrorSummary'];
let server;
// Svelte's own render and snippets, through the same Vite, so they share its copy of Svelte.
let render;
let createRawSnippet;
const c = {};
before(async () => {
	server = await createServer({
		configFile: false,
		root: fileURLToPath(new URL('..', import.meta.url)),
		plugins: [svelte()],
		server: { middlewareMode: true, hmr: false, ws: false },
		appType: 'custom',
		logLevel: 'silent'
	});
	({ render } = await server.ssrLoadModule('svelte/server'));
	({ createRawSnippet } = await server.ssrLoadModule('svelte'));
	for (const n of NAMES) c[n] = (await server.ssrLoadModule(`/src/components/${n}.svelte`)).default;
	c.index = await server.ssrLoadModule('/src/components/index.js');
});
after(() => server?.close());

const snip = (html) => createRawSnippet(() => ({ render: () => html }));
// Svelte's hydration markers (<!--[-->) taken out, so the tests read the markup.
const html = (C, props = {}) => render(C, { props }).body.replace(/<!--[^>]*-->/g, '');

test('every component is in the index', () => {
	for (const n of NAMES) assert.equal(typeof c.index[n], 'function', n);
	assert.ok(['signin', 'switch', 'calendar', 'previous', 'next', 'sort-none', 'sort-up', 'sort-down', 'info', 'error', 'warning', 'pager', 'radio'].every((n) => c.index.iconNames.includes(n)));
	assert.equal(typeof c.index.openPicker, 'function');
	assert.equal(typeof c.index.focusField, 'function');
});

test('the frame by default: no app switcher, no dock, nothing offset', () => {
	const out = html(c.Frame, { children: snip('<p>The page</p>'), account: snip('<span>account</span>') });
	assert.match(out, /<main id="main"/);
	assert.match(out, /The page/);
	assert.doesNotMatch(out, /data-app-switcher|Switch to/);
	assert.doesNotMatch(out, /class="dock|data-dock|--dock-offset/);
	// Unnamed or half-given, still no switcher.
	assert.doesNotMatch(html(c.Frame, { otherApp: null }), /data-app-switcher/);
	assert.doesNotMatch(html(c.Frame, { otherApp: { name: 'PagerArchive', href: '' } }), /data-app-switcher/);
});

test('the app switcher: the other app by name, in the same tab, before the account menu', () => {
	const out = html(c.Frame, { otherApp: { name: 'PagerArchive', href: 'https://pager.example.org/' }, account: snip('<span id="acct">account</span>') });
	const link = out.match(/<a[^>]*data-app-switcher[^>]*>/)?.[0];
	assert.ok(link, out);
	assert.match(link, /href="https:\/\/pager\.example\.org\/"/);
	assert.match(link, /aria-label="Switch to PagerArchive"/);
	assert.doesNotMatch(link, /target=/);
	assert.match(out, />PagerArchive</);
	assert.ok(out.indexOf('data-app-switcher') < out.indexOf('id="acct"'));
	// Without an icon, as before 0.8.0: the switch icon, the name shown, no tooltip, nothing hidden on phones.
	assert.doesNotMatch(link, /title=|class="[^"]*own/);
	assert.match(out, new RegExp(`<svg[^>]*>${escape(c.index.icons.switch)}</svg><span class="name[^"]*">PagerArchive</span>`));
});

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('the app switcher with the other app\'s icon: drawn in place of the switch icon, the name in the tooltip and the accessible name', () => {
	const svg = '<circle cx="12" cy="12" r="3"></circle>';
	const out = html(c.Frame, { otherApp: { name: 'Radio', href: '/radio/', svg } });
	const link = out.match(/<a[^>]*data-app-switcher[^>]*>/)?.[0];
	assert.ok(link, out);
	assert.match(link, /aria-label="Switch to Radio"/);
	assert.match(link, /title="Radio"/);
	assert.match(link, /class="switcher[^"]*\bown\b/);
	assert.match(out, new RegExp(`<svg[^>]*>${escape(svg)}</svg><span class="name[^"]*">Radio</span>`));
	assert.ok(!out.includes(c.index.icons.switch), 'no switch icon');
	// One of the frame's icons by name, as a menu entry's.
	const named = html(c.AppSwitcher, { name: 'PagerArchive', href: '/', icon: 'list' });
	assert.ok(named.includes(c.index.icons.list));
	assert.match(named, /title="PagerArchive"/);
	// The phone rule: the name hidden only with an icon, and the link a --target square.
	const src = readFileSync(new URL('../src/components/AppSwitcher.svelte', import.meta.url), 'utf8');
	const phone = src.slice(src.indexOf('@media (max-width: 47.99rem)'));
	assert.match(phone, /\.own \.name \{[^}]*position: absolute;[^}]*clip: rect\(0, 0, 0, 0\)/);
	assert.match(phone, /\.own \{[^}]*min-width: var\(--target\);/);
	assert.match(src, /\.switcher \{[^}]*min-height: var\(--target\)/);
});

test('the dock: only when the app passes one, as a labelled region after the page', () => {
	const out = html(c.Frame, { dock: snip('<div>Now playing: Channel 5</div>'), dockLabel: 'Now playing', children: snip('<p>The page</p>') });
	assert.match(out, /<section class="dock[^"]*" aria-label="Now playing">/);
	assert.match(out, /data-dock=""/);
	assert.match(out, /class="frame[^"]*docked/);
	assert.ok(out.indexOf('Now playing: Channel 5') > out.indexOf('The page'));
});

test('notices render inside the frame, so they follow its menu width and dock offset', () => {
	const out = html(c.Frame, { notices: snip('<div class="notice-place">New release!</div>'), dock: snip('<div>dock</div>') });
	const frameAt = out.indexOf('class="frame');
	assert.ok(frameAt >= 0 && out.indexOf('notice-place') > frameAt);
});

test('the account menu signed out: Sign in, and the theme and look still choosable', () => {
	const out = html(c.AccountMenu, { account: null, theme: 'dark', look: 'console', signIn: '/auth/signin' });
	assert.match(out, /aria-label="Account menu, signed out"/);
	assert.match(out, /<a class="row[^"]*" href="\/auth\/signin"[^>]*>.*Sign in<\/a>/s);
	assert.match(out, /Not signed in/);
	assert.doesNotMatch(out, /Sign out/);
	const selects = out.match(/<select[^>]*>/g);
	assert.equal(selects.length, 2);
	for (const s of selects) assert.doesNotMatch(s, /disabled/);
	assert.match(out, /<option value="dark" selected/);
	assert.match(out, /<option value="console" selected/);
	// Sign in as a callback draws a button.
	assert.match(html(c.AccountMenu, { account: null, signIn: () => {} }), /<button class="row[^"]*" type="button"[^>]*>.*Sign in<\/button>/s);
});

test('the account menu signed in: who, the links, Sign out; no Sign in', () => {
	const out = html(c.AccountMenu, { account: { name: 'Sam Example', email: 'sam@example.org' }, links: [{ href: '/account', label: 'Profile', icon: 'profile' }] });
	assert.match(out, /aria-label="SE, Account menu, Sam Example"/);
	assert.match(out, />SE</);
	assert.match(out, /sam@example\.org/);
	assert.match(out, /href="\/account"[^>]*>.*Profile/s);
	assert.match(out, /Sign out/);
	assert.doesNotMatch(out, /Sign in|Not signed in/);
});

test('the Live badge: its state and its words', () => {
	assert.match(html(c.LiveBadge, {}), /<span class="live-badge" data-state="live">Live<\/span>/);
	assert.match(html(c.LiveBadge, { behind: 12 }), /data-state="behind">Behind by 12 s</);
	assert.match(html(c.LiveBadge, { delay: 5 }), /data-state="delayed">Delayed 5 min</);
});

test('the side menu: the current page, counts said in words, a closed group stays closed unless it holds the page', () => {
	const groups = [
		{ id: 'a', label: 'Admin', href: '/admin', icon: 'shield', closed: true, entries: [{ href: '/admin/x', label: 'X', icon: 'list', count: 2, says: ', 2 waiting' }] },
		{ id: 'b', label: 'Help', href: '/help', icon: 'help', closed: true, entries: [{ href: '/help/start', label: 'Start', icon: 'help' }] }
	];
	const out = html(c.Menu, { brand: { name: 'Example', href: '/' }, current: '/help/start', top: [{ href: '/', label: 'Home', icon: 'list' }], groups, version: '1.2.3' });
	assert.match(out, /href="\/help\/start" aria-current="page"/);
	assert.match(out, /aria-label="X, 2 waiting"/);
	assert.match(out, /id="menu-a" class="entries[^"]*" hidden/);
	assert.doesNotMatch(out, /id="menu-b" class="entries[^"]*" hidden/);
	assert.match(out, /data-release-target[^>]*>v1\.2\.3/);
});

// Label in name (WCAG 2.5.3; axe's label-content-name-mismatch, on by
// default from axe-core 4.14): every element with an aria-label shows only
// words its name holds, whole and in order. Its text is read as axe reads
// it: every text inside it, aria-hidden or not, joined with nothing
// between (so "Admin" then a "3" pill reads "Admin3" unless the markup has
// a space), split into words. CSS isn't applied here, so the caller names
// the classes whose text the styles hide (the shrunk menu's labels).
const words = (s) =>
	s
		.toLowerCase()
		.replace(/&[a-z]+;|&#\d+;/g, ' ')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim()
		.split(/\s+/)
		.filter(Boolean);
function labelsNotInName(out, hidden = []) {
	const bad = [];
	for (const m of out.matchAll(/<(a|button)\b([^>]*)\saria-label="([^"]*)"[^>]*>([\s\S]*?)<\/\1>/g)) {
		let inner = m[4];
		for (const cls of hidden) inner = inner.replace(new RegExp(`<span class="${cls}[ "][^>]*>[^<]*</span>`, 'g'), '');
		const shown = words(inner.replace(/<[^>]*>/g, ''));
		const name = words(m[3]);
		if (shown.length && !name.some((_, i) => shown.every((w, j) => name[i + j] === w))) bad.push(`"${m[3]}" shows "${shown.join(' ')}"`);
	}
	return bad;
}

test('label in name (0.8.3): the side menu, open and shrunk, its counts and brand; the account menu; the bottom bar', () => {
	const top = [{ href: '/saved', label: 'Saved', icon: 'bookmark', count: 3, quiet: true, says: ', 3 calls' }];
	const groups = [
		{ id: 'a', label: 'Admin', href: '/admin', icon: 'shield', count: 2, says: ', 2 waiting', entries: [{ href: '/admin/x', label: 'X', icon: 'list', count: 2, says: ', 2 waiting' }, { href: '/admin/y', label: 'Y', icon: 'list', count: 4 }] },
		{ id: 'b', label: 'Albums', href: '/albums', icon: 'list', dot: true, says: ', new pages', entries: [{ href: '/albums/7', label: 'Storm', icon: 'list' }] }
	];
	const brand = { name: 'PagerArchive', mark: 'PA', href: '/' };
	for (const shrunk of [false, true]) {
		const out = html(c.Menu, { brand, top, groups, shrunk, version: '1.2.3', versionHref: '/notes' });
		// Shrunk, the styles hide the labels and the brand's name (.shrunk .label, .shrunk .brand .name).
		assert.deepEqual(labelsNotInName(out, shrunk ? ['label', 'name'] : []), [], `shrunk: ${shrunk}`);
		// The count is a word apart from the label, though the row draws no space.
		assert.match(out, /<span class="label[^"]*">Admin<\/span> <span class="count/);
	}
	const shrunk = html(c.Menu, { brand, shrunk: true });
	assert.match(shrunk, /<a class="brand[^"]*" href="\/" aria-label="PA, PagerArchive">/);
	// The mark defaults to the name's first two letters, and names it first too.
	assert.match(html(c.Menu, { brand: { name: 'Example', href: '/' }, shrunk: true }), /aria-label="Ex, Example"/);
	// Open, the brand's words are its name: no aria-label.
	assert.doesNotMatch(html(c.Menu, { brand }), /class="brand[^"]*"[^>]*aria-label/);

	const account = html(c.AccountMenu, { account: { name: 'Sam Example', email: 'sam@example.org' } });
	assert.deepEqual(labelsNotInName(account), []);
	assert.match(account, /aria-label="SE, Account menu, Sam Example"[^>]*>.*>SE</s);
	// By email alone: its initials, from the email.
	assert.match(html(c.AccountMenu, { account: { email: 'sam@example.org' } }), /aria-label="SE, Account menu, sam@example\.org"/);
	assert.deepEqual(labelsNotInName(html(c.AccountMenu, { account: null })), []);

	const bar = html(c.BottomBar, { entries: top, groups, moreDot: true, moreSays: ', new pages', version: '1.2.3', versionHref: '/notes' });
	assert.deepEqual(labelsNotInName(bar), []);
	assert.deepEqual(labelsNotInName(html(c.AppSwitcher, { name: 'PagerArchive', href: '/', icon: 'pager' })), []);
});

test("What's new: none by default; the side menu's row, where the notice lands; first in More's sheet; a dot said as new while unseen", () => {
	const brand = { name: 'PagerArchive', mark: 'PA', href: '/' };
	const groups = [{ id: 'help', label: 'Help', href: '/help', icon: 'help', entries: [{ href: '/help/start', label: 'Start', icon: 'help' }] }];
	const whatsNew = { href: '/notes/1.2.3', version: '1.2.3', unseen: true };
	// None by default: the version is where the notice lands, as before.
	assert.doesNotMatch(html(c.Menu, { brand, version: '1.2.3', versionHref: '/notes' }), /data-whats-new|What's new/);
	assert.doesNotMatch(html(c.BottomBar, { groups, version: '1.2.3' }), /data-whats-new|What's new/);
	for (const shrunk of [false, true]) {
		const out = html(c.Menu, { brand, groups, shrunk, version: '1.2.3', versionHref: '/notes', whatsNew });
		const row = out.match(/<a[^>]*data-whats-new[^>]*>[\s\S]*?<\/a>/)?.[0];
		assert.ok(row, out);
		assert.match(row, /href="\/notes\/1\.2\.3"/);
		assert.match(row, /target="_blank"/);
		assert.match(row, /rel="noopener noreferrer"/);
		assert.match(row, /aria-label="What&#39;s new in v1\.2\.3, new"|aria-label="What's new in v1\.2\.3, new"/);
		assert.match(row, /class="dot[^"]*" aria-hidden="true"/);
		// It's where the notice lands; the version no longer is.
		assert.match(row, /data-release-target/);
		assert.equal((out.match(/data-release-target/g) ?? []).length, 1, `shrunk: ${shrunk}`);
		assert.deepEqual(labelsNotInName(out, shrunk ? ['label', 'name'] : []), [], `shrunk: ${shrunk}`);
	}
	// Seen: no dot, and its words are its name.
	const seen = html(c.Menu, { brand, version: '1.2.3', whatsNew: { ...whatsNew, unseen: false } }).match(/<a[^>]*data-whats-new[^>]*>[\s\S]*?<\/a>/)[0];
	assert.doesNotMatch(seen, /class="dot|aria-label/);
	assert.match(seen, /What(&#39;|')s new in v1\.2\.3/);
	// More's sheet: first, before the groups.
	const bar = html(c.BottomBar, { groups, version: '1.2.3', versionHref: '/notes', whatsNew });
	const sheet = bar.match(/<dialog[\s\S]*<\/dialog>/)[0];
	assert.ok(sheet.indexOf('data-whats-new') >= 0 && sheet.indexOf('data-whats-new') < sheet.indexOf('href="/help"'), sheet);
	assert.match(sheet, /<a[^>]*data-whats-new[^>]*target="_blank"[^>]*aria-label="What(&#39;|')s new in v1\.2\.3, new"/);
	assert.deepEqual(labelsNotInName(bar), []);
});

test("the bottom bar: three entries and More; More's sheet leaves out what's desktop only", () => {
	const entries = ['/a', '/b', '/c', '/d'].map((href) => ({ href, label: href.slice(1).toUpperCase(), icon: 'list' }));
	const groups = [
		{ id: 'admin', label: 'Admin', href: '/admin', icon: 'shield', desktopOnly: true, entries: [{ href: '/admin/x', label: 'X', icon: 'list' }] },
		{ id: 'help', label: 'Help', href: '/help', icon: 'help', entries: [{ href: '/help/start', label: 'Start', icon: 'help' }, { href: '/help/wide', label: 'Wide', icon: 'help', desktopOnly: true }] }
	];
	const out = html(c.BottomBar, { entries, groups, current: '/help/start' });
	assert.equal((out.match(/<nav class="bottom[^"]*" aria-label="Main">[\s\S]*?<\/nav>/)[0].match(/<li/g) ?? []).length, 4);
	assert.doesNotMatch(out, /href="\/d"/);
	assert.doesNotMatch(out, /Admin|\/help\/wide/);
	assert.match(out, /href="\/help\/start"[^>]*aria-current="page"/);
	assert.match(out, /aria-current="page"[^>]*data-release-target|data-release-target[^>]*aria-current="page"|aria-haspopup="dialog"[^>]*aria-current="page"/);
});

// Groups that fold in More (0.10.0, opt-in).
const foldGroups = () => [
	{ id: 'reports', label: 'Reports', href: '/reports', icon: 'list', folds: true, closed: true, count: 4, dot: true, says: ', 4 new', entries: [{ href: '/reports/day', label: 'Day', icon: 'list', count: 4, says: ', 4 new' }] },
	{ id: 'admin', label: 'Administration', href: '/admin', icon: 'shield', folds: true, closed: true, entries: [{ href: '/admin/people', label: 'People', icon: 'users' }] },
	{ id: 'help', label: 'Help', href: '/help', icon: 'help', count: 2, dot: true, says: ', 2 new', entries: [{ href: '/help/start', label: 'Start', icon: 'help' }] }
];
const sheetOf = (props) => html(c.BottomBar, props).match(/<dialog[\s\S]*<\/dialog>/)[0];
const foldOf = (sheet, id) => {
	const button = sheet.match(new RegExp(`<h3 class="fold[^"]*"><button[^>]*aria-controls="more-${id}"[^>]*>[\\s\\S]*?</button></h3>`))?.[0];
	const list = sheet.match(new RegExp(`<ul id="more-${id}"[^>]*>`))?.[0];
	return { button, list, expanded: button?.match(/aria-expanded="(true|false)"/)?.[1], hidden: /\shidden/.test(list ?? '') };
};

test('folds in More: a closed group is a heading button, aria-expanded false, its list hidden; no count, dot or says in it', () => {
	const sheet = sheetOf({ groups: foldGroups(), current: '/help/start' });
	const r = foldOf(sheet, 'reports');
	assert.ok(r.button && r.list, sheet);
	assert.match(r.button, /<button type="button"/);
	assert.equal(r.expanded, 'false');
	assert.ok(r.hidden, r.list);
	// Its icon, its label, the closed chevron; nothing else, and named by its words alone.
	assert.match(r.button, new RegExp(`${escape(c.index.icons.list)}</svg><span class="label[^"]*">Reports</span><svg[^>]*>${escape(c.index.icons.closed)}</svg></button>`));
	assert.doesNotMatch(r.button, /class="count|class="dot|aria-label|4 new|href=/);
	// The heading is no longer a link to the group's start page.
	assert.doesNotMatch(sheet, /href="\/reports"/);
	// Its pages keep their own marks.
	assert.match(sheet, /href="\/reports\/day"[^>]*aria-label="Day, 4 new"/);
	assert.deepEqual(labelsNotInName(sheet), []);
});

test('folds in More: the group holding the current page starts open; open[id] overrides closed; else not closed is open', () => {
	// Holding the current page (an entry, or its start page): open, whatever open says.
	for (const current of ['/admin/people', '/admin']) {
		const a = foldOf(sheetOf({ groups: foldGroups(), current, open: { admin: false } }), 'admin');
		assert.equal(a.expanded, 'true', current);
		assert.ok(!a.hidden, a.list);
		assert.match(a.button, new RegExp(`${escape(c.index.icons.open)}</svg></button>`));
	}
	// What the person left: open[id] over closed, both ways.
	const opened = sheetOf({ groups: foldGroups(), current: '/help/start', open: { reports: true } });
	assert.equal(foldOf(opened, 'reports').expanded, 'true');
	assert.equal(foldOf(opened, 'admin').expanded, 'false');
	const shut = sheetOf({ groups: foldGroups().map((g) => ({ ...g, closed: false })), current: '/help/start', open: { reports: false } });
	assert.equal(foldOf(shut, 'reports').expanded, 'false');
	assert.equal(foldOf(shut, 'admin').expanded, 'true');
});

test("folds in More: a tap flips it at once and calls ontoggle(id, wasOpen), as Menu's does", async () => {
	const { foldOpen, toggleFold, startsOpen } = await server.ssrLoadModule('/src/components/folds.js');
	const [reports] = foldGroups();
	const calls = [];
	const ontoggle = (id, was) => calls.push([id, was]);
	const shown = {};
	assert.equal(startsOpen(reports, '/'), false);
	toggleFold(shown, reports, '/', {}, ontoggle);
	assert.equal(foldOpen(shown, reports, '/', {}), true);
	toggleFold(shown, reports, '/', {}, ontoggle);
	assert.equal(foldOpen(shown, reports, '/', {}), false);
	assert.deepEqual(calls, [['reports', false], ['reports', true]]);
	// Without ontoggle it still flips.
	toggleFold(shown, reports, '/', {});
	assert.equal(shown.reports, true);
	// An app keeping open as Menu's handler does: the next time More opens, it opens as left.
	let open = {};
	const keep = (id, was) => (open = { ...open, [id]: !was });
	toggleFold({}, reports, '/', open, keep);
	assert.deepEqual(open, { reports: true });
	assert.equal(foldOf(sheetOf({ groups: foldGroups(), open }), 'reports').expanded, 'true');
	toggleFold({}, reports, '/', open, keep);
	assert.equal(foldOf(sheetOf({ groups: foldGroups(), open }), 'reports').expanded, 'false');
});

test('folds in More: a group without folds is drawn as before (a link heading, its marks); the side menu ignores folds', () => {
	const sheet = sheetOf({ groups: foldGroups(), current: '/help/start' });
	assert.match(sheet, /<h3 class="[^"]*"><svg[^>]*>[\s\S]*?<\/svg><a href="\/help" aria-label="Help, 2 new"[^>]*>Help<\/a><span class="dot[^"]*" aria-hidden="true"><\/span><\/h3>/);
	assert.doesNotMatch(sheet, /more-help|<h3 class="fold[^"]*"><button[^>]*more-help/);
	const plain = sheetOf({ groups: foldGroups().filter((g) => !g.folds) });
	assert.doesNotMatch(plain, /aria-expanded|\shidden[\s>=]|class="fold|<ul id=/);
	// Menu draws the same groups exactly as without folds.
	const brand = { name: 'Example', href: '/' };
	const without = foldGroups().map(({ folds, ...g }) => g);
	assert.equal(html(c.Menu, { brand, groups: foldGroups(), current: '/help/start' }), html(c.Menu, { brand, groups: without, current: '/help/start' }));
});

test('an icon is hidden from assistive technology; an app passes its own as svg', () => {
	assert.match(html(c.Icon, { name: 'switch' }), /<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path/);
	assert.match(html(c.Icon, { svg: '<circle cx="12" cy="12" r="4" />' }), /<circle cx="12"/);
	assert.match(html(c.Icon, { name: 'no-such-icon' }), /<svg class="ui-icon"[^>]*><\/svg>/);
});

test('the radio (0.8.2): the paths PagerArchive drew its Listen button with, by name in Icon and the switcher', () => {
	const radio = '<path d="M14 3l-9.371 3.749a1 1 0 0 0 -.629 .928v11.323a1 1 0 0 0 1 1h14a1 1 0 0 0 1 -1v-11a1 1 0 0 0 -1 -1h-14.5" /><path d="M4 12h16" /><path d="M7 12v-2" /><path d="M17 16v.01" /><path d="M13 16v.01" />';
	assert.equal(c.index.icons.radio, radio);
	assert.ok(html(c.Icon, { name: 'radio' }).includes(radio));
	const out = html(c.AppSwitcher, { name: 'RadioArchive', href: '/', icon: 'radio' });
	assert.ok(out.includes(radio));
	assert.ok(!out.includes(c.index.icons.switch), 'no switch icon');
});

// DateRange (0.4.0). Days in 2020, so the labels carry the year whatever today is.
const range = { from: '2020-11-03', to: '2020-11-05', timeZone: 'Australia/Melbourne', firstPage: '2019-01-01', lastPage: '2020-12-31' };
const hidden = (out) => [...out.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map((m) => `${m[1]}=${m[2]}`);

test('DateRange by default: whole days, the from and to fields only, no times', () => {
	const out = html(c.DateRange, range);
	assert.match(out, /aria-label="Dates: 3 Nov 2020 – 5 Nov 2020"/);
	assert.match(out, /<span class="label[^"]*">3 Nov 2020 – 5 Nov 2020<\/span>/);
	assert.deepEqual(hidden(out), ['from=2020-11-03', 'to=2020-11-05']);
	assert.doesNotMatch(out, /time/i);
	// Times given without times on are ignored.
	assert.deepEqual(hidden(html(c.DateRange, { ...range, fromTime: '14:00', toTime: '16:30' })), ['from=2020-11-03', 'to=2020-11-05']);
	// Nothing picked: the icon alone, named Dates.
	assert.match(html(c.DateRange, { timeZone: 'UTC' }), /aria-label="Dates"/);
});

test('DateRange with times: the time fields, and the times in the label', () => {
	const out = html(c.DateRange, { ...range, times: true, fromTime: '14:00', toTime: '09:30' });
	assert.match(out, /aria-label="Dates: 3 Nov 2020 14:00 – 5 Nov 2020 09:30"/);
	assert.deepEqual(hidden(out), ['from=2020-11-03', 'to=2020-11-05', 'from_time=14:00', 'to_time=09:30']);
	// An empty time is the whole day, and is sent empty.
	const half = html(c.DateRange, { ...range, times: true, fromTime: '14:00' });
	assert.match(half, /aria-label="Dates: 3 Nov 2020 14:00 – 5 Nov 2020"/);
	assert.deepEqual(hidden(half), ['from=2020-11-03', 'to=2020-11-05', 'from_time=14:00', 'to_time=']);
	// One day.
	const one = { ...range, to: '', times: true };
	assert.match(html(c.DateRange, { ...one, fromTime: '14:00', toTime: '16:30' }), /aria-label="Dates: 3 Nov 2020 14:00 – 16:30"/);
	assert.match(html(c.DateRange, { ...one, fromTime: '14:00' }), /aria-label="Dates: 3 Nov 2020 from 14:00"/);
	assert.match(html(c.DateRange, { ...one, toTime: '16:30' }), /aria-label="Dates: 3 Nov 2020 until 16:30"/);
	assert.match(html(c.DateRange, one), /aria-label="Dates: 3 Nov 2020"/);
	// No day, no times: a time means nothing without its day.
	assert.deepEqual(hidden(html(c.DateRange, { timeZone: 'UTC', times: true, fromTime: '14:00' })), ['from=', 'to=', 'from_time=', 'to_time=']);
});

test('DateRange: the calendar is a closed dialog until the button opens it', () => {
	const out = html(c.DateRange, { ...range, times: true });
	assert.match(out, /<button[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"/s);
	assert.match(out, /role="dialog" aria-label="Choose dates" hidden/);
	assert.doesNotMatch(out, /role="grid"/);
});

test('Suggest: an ARIA combobox, its list closed and labelled, the count announced politely', () => {
	const out = html(c.Suggest, { suggest: () => ({ options: [], what: 'suggestion' }), label: 'Channel', listLabel: 'Channels', icon: 'search' });
	const input = out.match(/<input[^>]*>/)[0];
	for (const a of ['role="combobox"', 'aria-autocomplete="list"', 'aria-expanded="false"', 'autocomplete="off"', 'type="text"']) assert.ok(input.includes(a), a);
	assert.match(input, /aria-controls="([^"]+)-list"/);
	assert.match(out, /role="listbox" aria-label="Channels" hidden/);
	assert.match(out, /<span class="visually-hidden[^"]*">Channel<\/span>/);
	assert.match(out, /aria-live="polite"/);
	assert.match(out, /<svg class="ui-icon"/);
	// Shown above, required, invalid (rules, section 5).
	const field = html(c.Suggest, { suggest: () => ({ options: [], what: 'suggestion' }), label: 'Channel', listLabel: 'Channels', showLabel: true, marker: 'required', invalid: true, id: 'ch' });
	assert.match(field, /<label class="above[^"]*" for="ch">Channel <span class="required">required<\/span><\/label>/);
	assert.match(field, /<input[^>]*id="ch"[^>]*required[^>]*aria-invalid="true"/);
});

// The admin pages' building blocks (0.5.0, ADR 0004).
test('StateBadge: the state, and its word', () => {
	assert.match(html(c.StateBadge, {}), /<span class="state-badge" data-state="ok">OK<\/span>/);
	assert.match(html(c.StateBadge, { state: 'warning' }), /data-state="warning">Warning</);
	assert.match(html(c.StateBadge, { state: 'error' }), /data-state="error">Error</);
	assert.match(html(c.StateBadge, { state: 'neutral', text: 'Retired' }), /data-state="neutral">Retired</);
	assert.match(html(c.StateBadge, { state: 'ok', text: 'Connected' }), />Connected</);
});

test('Banner: its tone, its icon hidden, a role only when asked', () => {
	const out = html(c.Banner, { tone: 'error', title: 'Not saved', children: snip('<p>The server said no.</p>') });
	assert.match(out, /<div class="banner[^"]*" data-tone="error">/);
	assert.match(out, /<svg class="ui-icon"[^>]*aria-hidden="true"/);
	assert.match(out, />Not saved</);
	assert.match(out, /The server said no\./);
	assert.doesNotMatch(out, /role=/);
	assert.match(html(c.Banner, {}), /data-tone="warning"/);
	assert.match(html(c.Banner, { tone: 'info', role: 'status' }), /data-tone="info" role="status"/);
	assert.doesNotMatch(html(c.Banner, { icon: false }), /<svg/);
});

const columns = [
	{ key: 'name', label: 'Name', sortable: true, primary: true },
	{ key: 'calls', label: 'Calls', sortable: true, align: 'end', firstDir: 'descending' },
	{ key: 'state', label: 'State', custom: true }
];
const rows = [
	{ id: 1, name: 'TG 10', calls: 4, state: 'ok' },
	{ id: 2, name: 'TG 9', calls: 12, state: 'warning' },
	{ id: 3, name: 'Alpha', calls: null, state: 'neutral' }
];
const order = (out) => [...out.matchAll(/<th scope="row"[^>]*>\s*([^<]*?)\s*<\/th>/g)].map((m) => m[1]);

test('DataTable: a captioned table, headers that sort, rows in order', () => {
	const out = html(c.DataTable, { columns, rows, caption: 'Talkgroups', key: (r) => r.id, sort: { key: 'name', dir: 'ascending' } });
	assert.match(out, /<table role="table"[^>]*>\s*<caption class="[^"]*visually-hidden[^"]*">Talkgroups<\/caption>/);
	assert.equal((out.match(/<th scope="col"/g) ?? []).length, 3);
	// Only the sorted column says aria-sort; only sortable columns are buttons.
	assert.match(out, /<th scope="col"[^>]*aria-sort="ascending"[^>]*>\s*<button type="button" class="sort[^"]*"><span>Name<\/span>/);
	assert.equal((out.match(/aria-sort=/g) ?? []).length, 1);
	assert.equal((out.match(/class="sort /g) ?? []).length + (out.match(/class="sort"/g) ?? []).length, 2);
	assert.match(out, /<th scope="col"[^>]*>\s*State\s*<\/th>/);
	assert.deepEqual(order(out), ['Alpha', 'TG 9', 'TG 10']);
	// Descending by calls: the empty one stays last.
	assert.deepEqual(order(html(c.DataTable, { columns, rows, caption: 'T', sort: { key: 'calls', dir: 'descending' } })), ['TG 9', 'TG 10', 'Alpha']);
	// The server sorted them: as given.
	assert.deepEqual(order(html(c.DataTable, { columns, rows, caption: 'T', sort: { key: 'name', dir: 'ascending' }, sortRows: false })), ['TG 10', 'TG 9', 'Alpha']);
	// Each value carries its label, for the narrow layout; the Sort by select is there for it.
	assert.match(out, /<td role="cell"[^>]*>\s*<span class="label[^"]*">Calls<\/span>/);
	assert.match(out, /<select id="[^"]+-sort"/);
	assert.match(out, /<option value="calls:descending"[^>]*>Calls, descending<\/option>/);
	// The polite announcement of a sort.
	assert.match(out, /aria-live="polite"/);
});

test('DataTable: a custom cell, an actions column named for screen readers, and nothing to show', () => {
	const out = html(c.DataTable, {
		columns,
		rows,
		caption: 'Talkgroups',
		cell: createRawSnippet((row, col) => ({ render: () => `<b>${row()[col().key]}</b>` })),
		actions: createRawSnippet((row) => ({ render: () => `<button type="button">Edit ${row().name}</button>` }))
	});
	assert.match(out, /<b>warning<\/b>/);
	assert.match(out, /<th scope="col" class="actions[^"]*"><span class="visually-hidden">Actions<\/span><\/th>/);
	assert.equal((out.match(/>Edit TG/g) ?? []).length, 2);
	const none = html(c.DataTable, { columns, rows: [], caption: 'Talkgroups', empty: 'No talkgroups yet.' });
	assert.match(none, /<p class="empty[^"]*">No talkgroups yet\.<\/p>/);
	assert.doesNotMatch(none, /<table|<select/);
	// stack="never" scrolls instead of stacking.
	assert.match(html(c.DataTable, { columns, rows, caption: 'T', stack: 'never' }), /class="data-table never/);
});

test('Confirm: the question, what happens, the action named, a danger button then Cancel', () => {
	const props = { title: 'Delete Channel 5?', confirmLabel: 'Delete Channel 5', onconfirm: () => {}, oncancel: () => {}, children: snip('<p>Its 40 calls go too. This cannot be undone.</p>') };
	const out = html(c.Confirm, props);
	assert.match(out, /<section class="confirm inline[^"]*" aria-labelledby="([^"]+)-title">/);
	assert.match(out, /<h2 class="title[^"]*" id="[^"]+-title" tabindex="-1">Delete Channel 5\?<\/h2>/);
	assert.match(out, /cannot be undone/);
	const buttons = [...out.matchAll(/<button[^>]*>([^<]*)<\/button>/g)];
	assert.deepEqual(buttons.map((b) => b[1]), ['Delete Channel 5', 'Cancel']);
	assert.match(buttons[0][0], /class="danger/);
	assert.match(buttons[1][0], /class="secondary/);
	// Not destructive: a primary button. A heading under a section: h3.
	assert.doesNotMatch(html(c.Confirm, { ...props, danger: false }).match(/<button[^>]*>/)[0], /danger/);
	assert.match(html(c.Confirm, { ...props, level: 3 }), /<h3 class="title/);
	// Modal: a dialog, labelled and described.
	const modal = html(c.Confirm, { ...props, modal: true });
	assert.match(modal, /<dialog class="confirm modal[^"]*" aria-labelledby="[^"]+-title" aria-describedby="[^"]+-what">/);
	// A problem, said in the panel.
	assert.match(html(c.Confirm, { ...props, error: 'Someone else changed it.' }), /<p class="field-error[^"]*" role="alert">Someone else changed it\.<\/p>/);
});

test('MoreActions: a closed disclosure, named for its thing, the actions hidden until it opens', () => {
	const out = html(c.MoreActions, { label: 'More actions: Channel 5', children: snip('<button type="button" class="danger">Delete</button>') });
	const button = out.match(/<button[^>]*aria-expanded[^>]*>/)[0];
	assert.match(button, /aria-expanded="false"/);
	assert.match(button, /aria-label="More actions: Channel 5"/);
	const id = button.match(/aria-controls="([^"]+)"/)[1];
	assert.match(out, new RegExp(`<div class="panel end[^"]*" id="${id}" hidden`));
	assert.match(out, /<span class="tooltip" aria-hidden="true">More actions<\/span>/);
	assert.doesNotMatch(out, /role="menu"/);
	// Open, with words: no tooltip, pressed.
	const open = html(c.MoreActions, { open: true, text: 'Actions', align: 'start', children: snip('<button type="button">Rename</button>') });
	assert.match(open, /aria-expanded="true"/);
	assert.match(open, /<span>Actions<\/span>/);
	assert.doesNotMatch(open, /class="tooltip/);
	assert.match(open, /<div class="panel start[^"]*" id="[^"]+"(?! hidden)/);
});

test('ErrorSummary: a title counting the fields, and a link to each, naming it', () => {
	const problems = [
		{ id: 'g-name', label: 'Name', message: 'Give it a name.' },
		{ id: 'g-capcode', label: 'Pages', message: 'Choose at least one capcode or alias.' }
	];
	const out = html(c.ErrorSummary, { problems });
	const box = out.match(/<div class="error-summary[^"]*"[^>]*>/)?.[0];
	assert.ok(box, out);
	assert.match(box, /tabindex="-1"/);
	const title = box.match(/aria-labelledby="([^"]+)"/)[1];
	assert.match(out, new RegExp(`<h2 class="error-summary-title[^"]*" id="${title}"><svg[^>]*aria-hidden="true"[^>]*>.*?</svg>2 fields need attention</h2>`));
	const links = [...out.matchAll(/<a href="([^"]+)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[1], m[2]]);
	assert.deepEqual(links, [
		['#g-name', 'Name: Give it a name.'],
		['#g-capcode', 'Pages: Choose at least one capcode or alias.']
	]);
	// One field; a title of the app's own; a heading under a section.
	assert.match(html(c.ErrorSummary, { problems: problems.slice(0, 1) }), />1 field needs attention<\/h2>/);
	assert.match(html(c.ErrorSummary, { problems, title: 'There is a problem', level: 3 }), /<h3[^>]*>.*There is a problem<\/h3>/);
	// No problems: nothing.
	assert.equal(html(c.ErrorSummary, { problems: [] }).trim(), '');
});

test("DateRange's button: an id for an error summary's link, and a problem shown on it", () => {
	const plain = html(c.DateRange, { timeZone: 'UTC' }).match(/<button[^>]*aria-haspopup[^>]*>/)[0];
	assert.doesNotMatch(plain, /\bid=|invalid|aria-describedby/);
	const out = html(c.DateRange, { timeZone: 'UTC', id: 'recent-dates', invalid: true, describedby: 'dates-hint dates-error' }).match(/<button[^>]*aria-haspopup[^>]*>/)[0];
	assert.match(out, /id="recent-dates"/);
	assert.match(out, /class="[^"]*\binvalid\b/);
	assert.match(out, /aria-describedby="dates-hint dates-error"/);
	assert.doesNotMatch(out, /aria-invalid/);
});

test('DateRange on a phone: the calendar is fixed above the bottom bar and the dock, and scrolls itself', () => {
	const src = readFileSync(new URL('../src/components/DateRange.svelte', import.meta.url), 'utf8');
	const phone = src.match(/@media \(max-width: 47\.99rem\) \{\s*\.calendar \{([^}]*)\}/)?.[1];
	assert.ok(phone, 'a phone rule for the calendar');
	assert.match(phone, /position: fixed/);
	assert.match(phone, /bottom: calc\(var\(--bottom-bar-height\) \+ env\(safe-area-inset-bottom\) \+ var\(--dock-offset\)/);
	assert.match(phone, /max-height: calc\(\s*var\(--full-height\) - var\(--topbar-height, 0px\)/);
	assert.match(phone, /overflow-y: auto/);
});
