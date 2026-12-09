---
name: masterji
description: The Masterji design system, the look of Masterji, ChaiCode's learning platform (square corners, flat surfaces with hairline rings, warm neutrals, Manrope body and Montserrat headings, small tracked uppercase labels and buttons, underline input fields, orange only for the main action and links, UI click sounds, a grain gradient backdrop for home and sign-in pages). Use when building an app, dashboard or form "like Masterji", when the user mentions Masterji, @masterji, or the Masterji theme, and when adding @masterji components with the shadcn CLI. Not for the chaicode.com marketing look; that is the chaiui skill.
---

# Masterji

The look of Masterji, ChaiCode's learning platform, shared for students to build their
own apps on. Calm, square and practical: everything is warm neutral except the one thing
to do next, which is orange.

The live docs at https://ui.chaicode.com/masterji show every component in dark and light
with its code. When a detail is not covered here, read those, never guess from a screenshot.

## Set up

1. React 19 and Tailwind v4 with shadcn (`npx shadcn@latest init`).
2. Add the registry to `components.json`:
   ```json
   { "registries": { "@chaiui": "https://ui.chaicode.com/r/{name}.json" } }
   ```
3. `npx shadcn@latest add @chaiui/masterji` (the theme; every component brings it anyway).
   Masterji's items are the ones named `masterji-<name>`: `@chaiui/masterji-button`, not
   `@chaiui/button`, which is the ChaiCode look's.
4. Put `@layer ui-sdk;` as the **first line** of the main CSS file, before `@import 'tailwindcss'`.
5. Render `<UiSounds />` once at the root and a `<SoundToggle />` where people can reach it
   (`npx shadcn@latest add @chaiui/masterji-sound-toggle`). The soft click is a small recording
   the CLI puts at `public/sounds/ui/soft-click.wav`.
6. For light and dark, add `@chaiui/masterji-theme-switcher` and put `COLOR_MODE_SCRIPT` (from
   `lib/theme-provider`) in a `<script>` in `<head>`.

**Prefer an existing item over hand-rolling one.** `references/components.md` lists them all.

## The rules

- **Square.** No rounded corners on buttons, fields, cards, dialogs, menus or badges. Avatars
  are the one round thing.
- **Flat.** Depth is a one pixel ring (`ring-1 ring-foreground/5` or `/10`) or a border, never
  a large shadow. Keep the shadows the components ship; add none.
- **Orange is the main action.** One solid `<Button>` (the default variant) per view. Other
  actions are `outline`, `secondary` or `ghost`. Links use `text-link`. Do not fill panels,
  headers or cards with orange; `brand-*` colours are for tints and charts.
- **Tracked capitals for labels.** Buttons, tabs, badges, labels, card and dialog titles and
  table headings set themselves in small uppercase with letter spacing. Write their text in
  sentence case; never type capitals yourself. Body text, descriptions and hints stay
  normal case.
- **Underline fields.** Inputs, textareas and selects are a bottom line that turns orange on
  focus. Wrap each in `FormItem` with a `FormLabel` and, if needed, `FormDescription` and
  `FormMessage`.
- **Type.** Manrope (`font-sans`) for reading, Montserrat (`font-montserrat`) for page
  headings, Geist Mono (`font-mono`) for numbers and code.
- **Light and dark are equal.** Light is white with warm greys; dark is warm charcoal. Use
  the tokens (`bg-background`, `bg-card`, `text-muted-foreground`, `border-border`) and
  check both.
- **Triggers take `render`.** ui-sdk parts open from a trigger given an element to render as:
  `<DialogTrigger render={<Button variant="outline" />}>Rename</DialogTrigger>`. Do not use
  `asChild`.
- **Sound.** Clicks play by themselves once `<UiSounds />` is mounted. Mark a control
  `data-silent` if it plays its own sound; call `playNotification('success' | 'error' |
  'message')` with a toast. The theme toggle plays a drip.
- **The gradient.** `<GrainBackground fixed />` (soft warm glows under film grain) goes
  behind home, sign-in, error and other full-screen pages, with the content above it in
  `relative z-10`. Use `dim` on pages with a lot of text. Dashboards, tables and long forms
  stay on the plain page colour.
- **Whole screens.** Start an app from `masterji-app-shell` (sidebar, header with breadcrumb,
  scrolling page panel, phone menu). Inside it go `masterji-dashboard-page`,
  `masterji-list-page` (columns plus one `fetchPage` function) and `masterji-settings-page`.
  Signing in is `masterji-sign-in-page`, `masterji-sign-up-page` and
  `masterji-forgot-password-page`, on the grain backdrop. Pass `renderLink` to the shell when
  the app has a router.
- **Lists that load as you scroll** use `@chaiui/masterji-data-table`: TanStack Start server
  function, TanStack Query `useInfiniteQuery`, TanStack Table v9 `useTable` with
  `manualSorting: true`. Sort, search and filter on the server. The full recipe is at
  https://ui.chaicode.com/masterji/docs/data-tables.
- **Copy.** Plain English, sentence case, short. No em dashes.

## Not included

Masterji's own brand and product pieces (logo, wordmark, mascot, splash, loaders, text
effects, microcopy) are not part of this registry. Do not recreate them; use your own
app's name and mark.
