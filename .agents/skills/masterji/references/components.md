# Masterji components

Install any with `npx shadcn@latest add @chaiui/<name>`, using the name shown. Every item brings the theme.

## Foundations

- `masterji`: The Masterji look: square, flat, warm neutrals, Manrope and Montserrat, orange as the main action. Light and dark.
- `masterji-ui-props`: The props type every ui-sdk wrapper takes: plain class names and children.
- `masterji-popup-container`: Where dialogs, drawers and popovers render, so a popup inside a form never nests a form.
- `masterji-sound`: UI sounds: key clicks, the soft click, latches, ticks, popup pops, notification chimes and the theme drip.
- `masterji-sound-toggle`: The Sound on / off switch with moving bars, and UiSounds, which makes every button click.
- `masterji-theme-provider`: Light, dark or the same as the device, remembered, with a no-flash script.
- `masterji-theme-droplet`: The theme switch as a droplet: rings ripple from the press, a drip sounds, and the next mode floods in as a circle. Ported from Pin UI's Theme Switch (MIT).
- `masterji-theme-switcher`: One button through light, dark and system, switching with the droplet and its drip.
- `masterji-backdrop`: A static backdrop of soft warm glows under film grain, for home, sign-in and other full-screen pages. Light and dark.

## Primitives

- `masterji-button`: Square, uppercase and tracked. Solid orange for the main action, then outline, secondary, ghost, destructive and link.
- `masterji-badge`: A small square label in tracked capitals.
- `masterji-card`: A flat square panel with a hairline ring, a header, content and footer.
- `masterji-avatar`: A round photo with initials while it loads, a status badge and a group.
- `masterji-kbd`: A square key cap for shortcuts.
- `masterji-separator`: A one pixel rule, across or down.
- `masterji-button-group`: Buttons joined edge to edge, for a stepper or a small set of related actions.
- `masterji-marker`: A small status line with an icon: importing, saved, waiting.
- `masterji-chat`: Message, Bubble (replies, reactions, meta), ChatDivider, ChatTyping, ChatComposer, useChatScroll and ChatJumpButton: the parts of a chat thread.
- `masterji-chart`: ChartContainer, ChartTooltip, ChartLegend and ChartPieLegend over Recharts; colours are `var(--chart-1)` to `var(--chart-5)`.
- `masterji-attachment`: a file tile or row with idle, uploading, processing, error and done states.
- `masterji-stat-card`: One number with its title, a note, an icon and a change badge. A link when given one.
- `masterji-star-rating`: Stars to pick a rating, or to show one.
- `masterji-chip`: A small outlined fact about a thing: hours, language, level. Quieter than a badge.
- `masterji-level`: Easy, Medium or Hard as a coloured word in tracked capitals with a square mark.
- `masterji-live-dot`: A pinging square mark with a label, for a class or room that is on now.
- `masterji-highlight`: The phrase a sentence turns on: full ink with an orange line under it. One per paragraph.

## Forms

- `masterji-label`: Tracked capitals above a field; normal case beside a checkbox, radio or switch.
- `masterji-input`: An underline field: no box, a line that turns orange on focus.
- `masterji-textarea`: The underline field over several lines, growing with its text, fast while typing.
- `masterji-input-group`: An input or textarea with icons, text or buttons inside its line.
- `masterji-field`: FormItem, FormLabel, FormDescription and FormMessage: a field with its label, hint and error, wired for screen readers.
- `masterji-checkbox`: A square box that fills orange with a square-capped tick.
- `masterji-switch`: A square switch, orange when on, in two sizes.
- `masterji-select`: An underline trigger that opens a square list, with groups, labels and a clear button.
- `masterji-slider`: A thin track with a square thumb, for one value or a range.
- `masterji-toggle-group`: A row of pressed-or-not buttons, for one choice or several.
- `masterji-radio-group`: One choice from a few: square boxes with a square orange dot.
- `masterji-slide-switch`: A lever that slides between two or three named stops, ticking at each.
- `masterji-combobox`: A field you type into to filter a list, for one value or several as chips.
- `masterji-local-search-select`: A combobox over a list you already have: type to narrow, pick one.
- `masterji-calendar`: A month of square days for one date, several or a range, with month and year pickers.
- `masterji-date-picker-input`: A date you can type or pick from a calendar that opens under the field.
- `masterji-time-picker-input`: A time you can type or pick from columns of hours and minutes.
- `masterji-checkbox-group`: Several choices with one array value, each with an optional hint.
- `masterji-input-otp`: A one-time code, one square box per digit, with paste and SMS autofill.

## Overlays

- `masterji-dialog`: A square panel over a blurred page, with a title in tracked capitals.
- `masterji-alert-dialog`: A dialog that asks before something that cannot be undone.
- `masterji-drawer`: A panel that slides up from the bottom on phones.
- `masterji-sheet`: A side panel for forms and details, from any edge.
- `masterji-dropdown-menu`: A square menu in tracked capitals, with checkbox and radio items, submenus and shortcuts.
- `masterji-popover`: A small square panel anchored to its trigger.
- `masterji-tooltip`: Inverted ink with a square arrow, room for a key cap.
- `masterji-hover-card`: A small card that opens when a link is hovered or focused.
- `masterji-command`: A searchable list of actions, on its own or as a command palette dialog.
- `masterji-toast`: A dark pill with a thinking orb that opens into a card: message, success, error and promise, each with its chime.
- `masterji-island`: The phone menu: a bar that opens downward into a panel.

## Navigation and data

- `masterji-tabs`: Tracked capital tabs with a sliding box, a line, or an underline variant.
- `masterji-table`: The plain table parts: header in tracked capitals, rows with a quiet hover.
- `masterji-table-features`: The TanStack Table v9 feature set every list uses (sorting, column visibility) and its types.
- `masterji-data-table`: The list pattern: sticky header, server sort, skeleton rows, infinite scroll and a Columns menu. Built for TanStack Table, Query and Start.
- `masterji-search-input`: The search field above a list, debounced, with a Cmd K shortcut.
- `masterji-breadcrumbs`: Where a page sits: links in tracked capitals, the current page last.
- `masterji-pagination`: Square page numbers with gaps, for lists split into pages.
- `masterji-accordion`: Rows that open to their answers, a hairline between each.
- `masterji-collapsible`: One section that opens and closes, with a chevron that turns.
- `masterji-scroll-area`: A scrolling box with a thin square scrollbar.
- `masterji-resizable`: Panels with a handle between them that you drag to resize.
- `masterji-use-mobile`: A hook that says whether the screen is phone width.
- `masterji-sidebar`: The app shell: a sidebar that collapses to icons on desktop and becomes the island menu on phones.

## Feedback

- `masterji-skeleton`: A flat muted block that stands in while content loads.
- `masterji-spinner`: A small spinning mark, labelled for screen readers.
- `masterji-progress`: A hairline track filled in orange, with a label and value.
- `masterji-alert`: A flat note with a line down its edge: plain, info, success or something wrong.

## Flourishes

- `masterji-animated-badge`: A small square label with an orange glint running round its edge.
- `masterji-shiny-text`: A highlight sweeping across grey text. Once per page at most.
- `masterji-rotating-word`: A headline word that swaps with a blur and a rise, without moving the layout.
- `masterji-fancy-arrow`: The hand-drawn looping arrow.
- `masterji-tilt-card`: A square card that turns toward the pointer, with layers that rise on hover.
- `masterji-card-swap`: A 3D stack of cards where the front one drops away and returns at the back.
- `masterji-media-frame`: A square image frame that goes from a little grey to full colour on hover.
- `masterji-share-buttons`: LinkedIn, X, WhatsApp and copy link, each tagged with ?via=share.
- `masterji-menu-toggle`: Three bars that morph into an X, with a little overshoot.

## Templates

- `masterji-app-shell`: The frame an app lives in: a sidebar of grouped pages, a header with a breadcrumb, and a page panel that scrolls. A drop-down menu on phones.
- `masterji-auth-shell`: The frame the email auth pages share: the grain backdrop and one centred column with your brand, a title, the form and a line of links. With a password field and a submit helper.
- `masterji-sign-in-page`: Sign-in on the grain gradient: your brand, one line, and a button per provider, with busy and error states.
- `masterji-sign-up-page`: Name, email and a password of eight or more, with busy and error states and the terms line.
- `masterji-forgot-password-page`: Ask for a reset link, then a check-your-inbox screen that shows the address.
- `masterji-dashboard-page`: The first page after signing in: the next thing to do, three numbers, recent work, the week and notices.
- `masterji-list-page`: A page that is one list: an add button, tabs, search and the data table, given columns and one function that fetches a page.
- `masterji-settings-page`: Settings for this device in one column: a name, a line and a row of toggles each, applied at once. Mode and sound built in; add your own blocks.
