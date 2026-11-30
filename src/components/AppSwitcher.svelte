<script>
	// The app switcher (docs/design-system.md, section 4, "App switcher";
	// 0.3.0, ADR 0002): in a combined deployment, a link in the top bar to the
	// other app, by name, opened in the same tab. The app hands the frame the
	// other app's name and address from its own setting; with none (a
	// standalone app), the frame draws no switcher. Its name says where it
	// goes: "Switch to PagerArchive", which holds the words shown (WCAG
	// 2.5.3).
	//
	// 0.8.0: the other app's own icon, as a menu entry takes one (icon, one
	// of the frame's icons; or svg, the app's own icon's inner markup). With
	// one, it is drawn in place of the switch icon, and on phones (under
	// 48rem) the icon alone shows: the name is visually hidden, still in the
	// accessible name, and the tooltip (title) shows it. Without one, as
	// before.
	import Icon from './Icon.svelte';

	/** @type {{ name: string, href: string, icon?: string, svg?: string, onswitch?: (e: MouseEvent) => unknown }} */
	let { name, href, icon, svg, onswitch } = $props();
	const own = $derived(!!(icon || svg));
</script>

<a
	class="switcher"
	class:own
	{href}
	aria-label="Switch to {name}"
	title={own ? name : undefined}
	data-app-switcher
	onclick={(e) => onswitch?.(e)}
	>{#if own}<Icon name={icon} {svg} />{:else}<Icon name="switch" />{/if}<span class="name">{name}</span></a
>

<style>
	.switcher {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		min-height: var(--target);
		padding: 0 var(--space-sm);
		border-radius: var(--radius-button);
		color: var(--fg);
		font-size: var(--text-sm);
		font-weight: var(--weight-strong);
		text-decoration: none;
		white-space: nowrap;
	}
	.switcher:hover {
		background: var(--hover);
	}
	.switcher:active {
		background: var(--accent-soft);
		color: var(--accent-soft-fg);
	}
	/* Phones, with the other app's icon: the icon alone, in a square at
	   least --target wide; the name stays for screen readers. */
	@media (max-width: 47.99rem) {
		.own {
			position: relative;
			justify-content: center;
			min-width: var(--target);
			padding: 0;
		}
		.own :global(.ui-icon) {
			width: var(--icon-size-large);
			height: var(--icon-size-large);
		}
		.own .name {
			position: absolute;
			width: var(--hidden-size);
			height: var(--hidden-size);
			padding: 0;
			margin: calc(-1 * var(--hidden-size));
			overflow: hidden;
			clip: rect(0, 0, 0, 0);
			white-space: nowrap;
			border: 0;
		}
	}
	@media print {
		.switcher {
			display: none;
		}
	}
</style>
