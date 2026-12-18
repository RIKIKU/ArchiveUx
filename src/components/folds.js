// Groups that fold in the phone's More sheet (0.10.0, opt-in: a Group's
// folds). Each starts open, when the sheet opens, if it holds the current
// page, else as the person last left it (open, the app's to keep), else
// open unless the group is closed. While the sheet is open its heading
// button shows or hides its pages at once, and tells the app (ontoggle,
// with whether it WAS open, as Menu's does).

/** @typedef {import('./types.js').Group} Group */

/** Whether the group holds the current page (its start page or an entry). */
export const holdsPage = (/** @type {Group} */ g, /** @type {string} */ current) => current === g.href || g.entries.some((e) => e.href === current);

/**
 * Whether a folding group starts open when the sheet opens.
 * @param {Group} g
 * @param {string} current
 * @param {Record<string, boolean>} [open] what the person opened or closed
 */
export const startsOpen = (g, current, open = {}) => holdsPage(g, current) || (open[g.id] ?? !g.closed);

/**
 * Whether a folding group is open now: as toggled while the sheet is open
 * (flipped), else as it started.
 * @param {Record<string, boolean>} flipped the sheet's own toggles since it opened
 * @param {Group} g
 * @param {string} current
 * @param {Record<string, boolean>} [open]
 */
export const foldOpen = (flipped, g, current, open) => flipped[g.id] ?? startsOpen(g, current, open);

/**
 * A tap on a folding group's heading: flips it in flipped at once and tells
 * the app, with the group's id and whether it was open.
 * @param {Record<string, boolean>} flipped
 * @param {Group} g
 * @param {string} current
 * @param {Record<string, boolean>} [open]
 * @param {(id: string, open: boolean) => void} [ontoggle]
 */
export function toggleFold(flipped, g, current, open, ontoggle) {
	const was = foldOpen(flipped, g, current, open);
	flipped[g.id] = !was;
	ontoggle?.(g.id, was);
}
