# Visual parity audit: iOS app vs PWA (report only)

Date 2026-11-29. Base: origin/ios-testflight e4829bc (worktree ios-tf-20261118, already up to date).
Method: PWA from the worktree's jacked-pwa/ in headless Chromium 393x852 @3x, signed in as the throwaway test account;
iOS = Debug build in the Mac simulator (iPhone, 1179x2556), same account, driven by DevHooks. Both rendered to the
same pixel size and put side by side (PWA left, iOS right), then zoom-checked. No code was changed.
Severity: H = obvious on first look, M = noticed side by side, L = small / only when you look for it.
Size: S under 1h, M 1-4h, L over 4h.

## Coverage (be honest about what was and was not compared)

Compared side by side: Home, Routines, Library, Friends, Metrics (iOS vs PWA cards), Active workout (top + rest bar),
Finish summary, Workout detail, Day sheet, Library detail (exercise info), My Profile, Achievements, Monthly recap,
Friend profile (partial, see F-1), nav capsule, page headers.
NOT compared on the iOS side: Add Exercise, Reorder, Plate calculator, Routine editor, routine menu, Start sheet, Gym years,
friend badges. DevHooks have no hook for them and tapping needs the cliclick Accessibility grant, so I only captured the PWA
references (kept in /tmp/pa/pwa, not committed). SCREEN-AUDIT.md already claims they use sheetScreen; that is still unverified.
Sign-in: captured on iOS only (it looks coherent: logo, rounded inputs, glossy button); the PWA sign-in was not captured, no verdict.
Not verifiable from stills: animations, haptics, the sticky behaviour of the compact stats bar on iOS (the DEBUG scroll hook did
not move the active-workout sheet or the Metrics page in these runs, so scrolled iOS states are missing).
Finish summary on iOS was shot with 2 PRs, the PWA mock with 0/1 PR, so only the chrome is compared, not the content.

## Things found that are not visual parity

- PWA bug: opening Metrics (and Achievements / Recap through it) throws `exGroups(...).includes is not a function` with this
  test account's data (index.html:7375). I shot the PWA Metrics only after wrapping exGroups in the test page; the repo was not touched.
- Auth rate limit: more than about 5 sign-ins in a few minutes from this network returns "Too many attempts from this connection"
  (both PWA and the iOS app, same IP). Cost me about 15 minutes. iOS now reuses its keychain session; the PWA harness logs in every run.
- iOS `friend:me` on the Friends tab renders a placeholder profile ("You (You)", @you, all zeros) while the PWA shows the real
  28 workouts / 50.4K. Likely hook-only (self is not in the friends list) but worth a 10 minute look, because a real "view my own
  profile" path would show the same empty page.
- With an unfinished workout, iOS shows a native iOS action sheet ("Resume your unfinished workout?" Resume / Discard / Cancel).
  That is system chrome in a fully custom-chrome app (see D-5 in Friends).

## Per-screen deviations (most visible first)

### Active workout (worst screen)
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| A-1 | PWA is a full page under a sticky header with the nav still visible; iOS is a modal sheet with grabber, X, centred title, `+/-` and text "Finish". Looks like a different app mid-workout. | Present as fullScreenCover (no grabber/rounded top), header = small caps "QUICK WORKOUT" over a 32pt glowing teal timer on the left, outlined Cancel + solid Finish pill on the right, as .ph/.wh. | M | H |
| A-2 | Exercise name: PWA teal, heading font (Barlow), with a glow; iOS white DM Sans semibold. | Use Theme.heading(20) in Theme.accent for the set-card title. | S | H |
| A-3 | Set rows: PWA done sets have green-bordered, green-tinted weight/reps boxes and a dim green check, rows separated by hairlines; iOS tints the whole row, leaves the boxes dark and uses a solid teal check button. | Done state = Theme.green fill .12 + 1px green border on the two boxes, green check box, hairline between rows, no row tint. | M | H |
| A-4 | Rest bar: PWA floating bordered pill above the nav (REST, outlined -15/+15, big teal time, solid teal Skip pill); iOS is a flat full-width bottom strip, text-only -15/+15/Skip, no pill, no border. | Rebuild RestBar as the PWA .rsb capsule: bg2, 1px border, radius 18, GhostButton -15/+15, AccentButton Skip. | M | H |
| A-5 | Card action row: PWA has 4 bordered icon buttons (reorder, link, swap, red delete); iOS has link + an ellipsis menu. | Match, or document as intentional (menu is the iOS idiom) in PARITY.md. | M | M |
| A-6 | Stats: PWA is a pill (5.2K LB LIFTED / 5 SETS DONE) that collapses to one sticky line under the header on scroll; iOS is a normal card with a divider that scrolls away. | Pin a compact one-line variant when scrolled (matches the sticky .wstats). | M | M |
| A-7 | PR badge sits at the right under the buttons in the PWA, on its own left row in iOS. | Move into the header trailing column. | S | L |
| A-8 | "+ Add Set" / "- Set" taller and larger text (about 18pt) than the PWA (14-15pt). | Use OutlinedButtonStyle metrics (14pt, padding 11). | S | L |
| A-9 | Not captured: "+ Add Exercise" / "Plates" buttons at the end of the list. | Re-check after the scroll hook is fixed. | S | ? |

### Profile / Settings
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| P-1 | PWA is stacked labels + inputs with a folder-style Profile/Body Metrics tab and a Preferences card; iOS is an iOS-Settings style grouped list with right-aligned values (plus rows the PWA lacks: Share username, Email, Auto rest). | Decide: keep (add to PARITY.md as intentional) or rebuild with the PWA label-above-input pattern. | L | H |
| P-2 | Units: PWA segmented teal control; iOS two outlined chips with a check. | Reuse the segmented control (already used on Friends This Month/All Time). | S | M |
| P-3 | Tabs: PWA folder tabs with teal top edge; iOS filled segmented pill. | Shared tab component. | S | M |

### Workout detail (Home > recent workout)
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| W-1 | No blurred backdrop: PWA blurs and darkens the page behind every modal; iOS dims only, so the calendar and JACKED title show clearly through. | Add a blur (UIVisualEffectView/.presentationBackground with material) to sheetChrome, one place. | S | M |
| W-2 | Stat tiles: PWA left-aligned teal numbers with UPPERCASE small labels in a dark gradient tile; iOS centred white numbers with sentence-case labels. | Shared StatTile (left, teal, caps, Theme.well). Same fix as Finish F-2. | S | M |
| W-3 | Exercise names white DM Sans in iOS, teal Barlow in the PWA. | Same heading style as A-2. | S | M |
| W-4 | Actions: PWA has full-width "Edit Workout" (teal) and outlined "Save as Routine" at the bottom; iOS puts "Save as Routine" as a teal text link in the header, Edit Workout not visible without scrolling. | Move to bottom buttons. | S | M |
| W-5 | Set text "195lb x 5 reps" vs "195 lb x 5"; date under the title left-aligned vs centred. | Match strings and alignment. | S | L |

### Finish summary
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| F-2 | Same stat-tile alignment/colour as W-2 (white centred vs teal left caps); gold PR count is left in the PWA, centred in iOS. | Shared StatTile. | S | M |
| F-3 | PWA is a floating centred card (all corners rounded, bottom buttons Save as routine + Done); iOS is a full-height bottom sheet and adds Share workout. | Presentation detents; keep Share as an iOS addition, list in PARITY.md. | S | M |
| F-4 | Time shows 00:01 (iOS) vs 0:42 (PWA) format. | Drop the leading zero for under an hour. | S | L |

### Home
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| H-1 | Suggested today: row titles about 12% smaller, Start buttons smaller (about 87 vs 93 px wide, 43 vs 48 tall at the same scale). | Row title 20pt, SmallAccent vertical 8. | S | M |
| H-2 | Close X on the card: PWA outlined rounded-square 28pt; iOS plain filled circle with no border. (Same on Routines Trusted Programs, bare x on Metrics cards.) | One CardCloseButton component. | S | M |
| H-3 | Calendar month arrows: iOS buttons larger with bigger chevrons. | Shrink to the PWA 30pt tile. | S | L |

### Routines
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| R-1 | Trusted Programs card about 25% taller (more internal padding, bigger program cards). | Card pad 14, gap 8. | S | L |
| R-2 | Section rows (Chest, Legs): iOS divider is brighter/thicker and chevrons smaller than PWA. | Use Theme.hairline 1px. | S | L |

### Library
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| L-1 | Catalogue count differs: "663 loaded" (iOS) vs "643 loaded" (PWA). Different exercise sets on the same account. | Check which side is stale; not a styling issue. | M | M |
| L-2 | "N loaded check" caption larger and lighter in iOS. | 12pt muted. | S | L |
| L-3 | Meta line truncates ("Weight+Re...") in iOS where the PWA wraps the suggested-weight text below. | Let the suggested text take its own line, as the PWA. | S | L |

### Library detail (exercise info)
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| X-1 | PWA is a half-height bottom sheet; iOS is full-height with a mostly empty page. | Medium detent. | S | M |
| X-2 | Close is an outlined text "Close" in iOS, a round X in the PWA; Favorite and Edit sit side by side in the PWA, Favorite full-width in iOS (Edit is in the menu). | Round X; two-up buttons. | S | L |

### Friends
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| D-1 | Leaderboard row: "(You)" sits inline and truncates the name ("iOS Dev Te... (You)"); the PWA stacks (You) on its own line so the name is whole. | Stack the tag under the name. | S | M |
| D-2 | Metric chips (Weight, PRs...) smaller in iOS (text about 16 vs 18, icons smaller); active Weight chip icon is dark, PWA's is blue. | Chip 14pt text, 18pt icon. | S | M |
| D-3 | Medal icons in the rank column smaller in iOS. | 22pt. | S | L |
| D-4 | Close-buddy star: PWA outlined square button, iOS filled grey tile. | CardCloseButton family (H-2). | S | L |
| D-5 | Native iOS action sheet for "Resume your unfinished workout?" (grey system blur, blue/red text). | Custom confirm sheet matching showConfirm. | S | M |

### Friend profile (partial: the iOS "me" page is a placeholder, see above)
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| FP-1 | Day streak / Badges tiles: iOS orange/gold numbers with the icon top-right; PWA teal numbers with icon left of the number. | Match. | S | L |
| FP-2 | iOS "Recent workouts" heading vs PWA "Workouts - last 30 days" (copy), not comparable beyond that. | Re-shoot with the pal profile once the Resume dialog is cleared (hook CANCEL=1 first). | S | ? |

### Achievements and Metrics sheets
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| M-1 | Achievements: current tier number highlight is teal in the PWA ("9 / 14 / 19", "8:50"), orange in iOS. | Theme.accent. | S | M |
| M-2 | JACKED banner: PWA grey 2px border, all caps; iOS gold-tinted border, "Jacked". | Match locked state. | S | M |
| M-3 | Metrics Achievements card: PWA "BADGES EARNED 3 / 13" small muted caps; iOS "Badges earned" white with a big teal "3 / 13". | Match. | S | M |
| M-4 | Row spacing/wrapping: iOS rows taller and wrap descriptions ("8:50 / 7:50 / 6:50"), Locked pills nearly invisible. | Reduce icon column, raise Locked pill contrast. | S | L |
| M-5 | Recap: PWA full page with X and bordered tiles; iOS sheet, no X, borderless tiles. | Add close X, tile border. | S | L |

### Global chrome
| ID | Deviation | Proposed fix | Size | Sev |
|---|---|---|---|---|
| G-1 | Nav capsule: PWA is frosted (blur 20 + saturate 1.5, content colour bleeds through) with a 1px lighter border; iOS is a flatter grey translucent. Active pill: PWA brighter teal tint with a 1px teal border and a glowing icon; iOS dimmer, no border, no glow. | Material + saturation overlay; indicator stroke teal .28, shadow on the icon. | S | M |
| G-2 | Page headers (title size, avatar, button) match within a pixel; pinned header confirmed present. No deviation. | none | - | - |
| G-3 | Page transition: PWA fades pages in (.22s); not verifiable from stills. | Verify on device. | - | ? |

Totals by table row: H = 5 (A-1, A-2, A-3, A-4, P-1), M = 24, L = 16, unverified = 3.
Counts are by table row; some rows are the same cause on several screens (see patterns).

## Root-cause patterns

1. Missing shared components, not missing tokens. Theme.swift mirrors the :root colours, radii and fonts well (22 hex literals and
   12 bare radii outside Theme in 400+ call sites). The deviations come from components that exist once in the PWA and were rebuilt
   per screen in iOS: stat tile (W-2, F-2, FP-1), card close button (H-2, D-4, Metrics), segmented/tab control (P-2, P-3), confirm
   sheet (D-5), chip. Fix = one StatTile, CardCloseButton, SegmentedTabs, ConfirmSheet.
2. Text styling by role: the PWA uses heading font + teal for names inside lists and cards (exercise names, program names) and small
   muted caps for labels; iOS defaults to white DM Sans and sentence case (A-2, W-3, W-2, M-3, M-1). A `Theme.entityName` and
   `Theme.caps` style would fix most of them.
3. Modal presentation: every PWA overlay has a blurred backdrop and either a floating card (day, finish) or a sized sheet
   (half height, ~90%); iOS uses default full sheets without blur (W-1, X-1, F-3, day sheet). One change in sheetChrome plus detents.
4. Active workout was built as a sheet instead of the PWA's page shell, so header, rest bar, stats, row state colours all drifted (A-1..A-6).
5. Material: the nav capsule and rest bar use flat translucent fills instead of the PWA's backdrop blur + saturate + hairline stroke (G-1, A-4).

## Recommended order

1. Shared StatTile + CardCloseButton + entity-name/caps text styles (patterns 1-2; clears about 12 rows, all S).
2. sheetChrome blur + detents (pattern 3; about 5 rows).
3. Active workout shell: header, rest bar, set-row done state, exercise name (A-1..A-4: the only H rows except P-1).
4. Nav capsule material and active pill (G-1).
5. Profile decision (P-1): keep as intentional or rebuild, plus P-2/P-3.
6. Remaining L rows as a polish pass; first re-shoot the unverified screens (needs the scroll hook + a way to open Add Exercise, Reorder,
   Plate calc, Routine editor in DevHooks, or the Accessibility grant for cliclick).
