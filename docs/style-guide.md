# Pharmus style guide

The look follows the reference screenshots 1:1: a white page, a white sidebar
with thin grey lines, an orange main button, a grey block for the current menu
item, and 4px corners everywhere. All sizes are in rem, so the text-size switch
(A A A: 16, 18 and 20px) scales the whole app evenly. The values live in
`packages/tokens/tokens.css` and `apps/desktop/src/styles.css`.

## Colours

| Use | Token | Hex |
| --- | --- | --- |
| Primary: main buttons, focus ring, current patient, charts | `--c-primary` | `#F27925` |
| Primary hover | `--c-primary-hover` | `#E06A17` |
| Primary soft background (notices, highlighted rows) | `--c-primary-soft` | `#FEF8F3` |
| Primary soft border | `--c-primary-line` | `#F3E2D6` |
| Accent: success, synced, done, initials box | `--c-green` | `#9CD653` |
| Accent soft background | `--c-green-soft` | `#F5FCEB` |
| Accent soft border | `--c-green-line` | `#CDE9A8` |
| Green text on white | `--c-pine` | `#5E9A2C` |
| Dark buttons (Call, Start prescription) | `--c-dark` | `#363636` |
| Headings | `--c-heading` | `#242424` |
| Page title | | `#3A3A3A` |
| Body text | `--c-charcoal` | `#333333` |
| Menu text, secondary text | `--c-muted` | `#737373` |
| Menu group labels | `--c-muted2` | `#9E9E9E` |
| Current menu item background | `--sel` | `#EFEFEF` |
| Card and table lines | `--line` | `#ECECEC` |
| Sidebar dividers | | `#EEEEEE`, `#EFEFEF` |
| Input border | | `#E3E3E3` |
| Page background | `--bg` | `#FFFFFF` |
| Allergy and danger only | `--c-alert` | `#D92D20` on `#FEF0EF` |

Text on orange and on green buttons is white.

## Type

- English: DM Sans. Bangla: Hind Siliguri.
- Body and menu: 1rem (16px), weight 400.
- Page title: 1.5rem, weight 500.
- Card title: 1.125rem, weight 500.
- Greeting: 1.75rem, weight 500.
- Big numbers on cards: 2.4rem, weight 400.
- Labels and menu groups: 0.85rem, normal case (no capitals).

## Corners and lines

- Every corner is 4px (`.25rem`): buttons, inputs, cards, badges, menu items, dialogs.
- Only round things stay round: status dots and medicine numbers.
- Lines are 1px. No shadows on cards.

## Spacing

| Part | Size |
| --- | --- |
| Sidebar width | 17.75rem (284px) |
| Sidebar side padding | .625rem |
| Logo row height (line under it) | 4.75rem |
| Doctor row height (line under it) | 3.125rem |
| Gap above New prescription | 1.5rem |
| New prescription button height | 1.875rem |
| Gap above a menu group label | 1.5rem; .8rem under it |
| Menu item height | 1.875rem, .4375rem above and below (2.75rem from one item to the next) |
| Menu icon | .875rem, .8rem gap to the text |
| Current menu item | text moves in by .4375rem |
| Page padding | 1.75rem top, 1.875rem sides |
| Gap between cards | 1.25rem |
| Card padding | 1.125rem top and bottom, 1.25rem sides |
| Button height | 2.25rem (small 1.875rem, big 2.75rem) |
| Input height | 2.5rem |

## Components

- **Main button** (`.btn.green`, `.newrx`): orange, white text.
- **Dark button** (`.btn.primary`): `#363636`, white text.
- **Plain button** (`.btn`): white, 1px `#ECECEC` line.
- **Notice** (`.note`): `#FEF8F3` background, `#F3E2D6` line, orange text.
- **Badge in menu**: orange block with white number; green when it is good news.
- **Help card**: one line, "Need help?" with a small dark Call button.
- **Text size and language switch**: small 1.75rem buttons at the bottom of the menu.
