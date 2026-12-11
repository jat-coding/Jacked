# iOS secondary-screen audit (2026-11-29)

Scheme read from Theme.swift and the five tabs: black page (Theme.bg) for tabs, bg2 for sheets with a 24pt top radius and grabber; cards are bg2/bg3 with a 1px Theme.border and radius 20 (cards) or 12 (rows/inputs); titles in Barlow Condensed (Theme.heading), block titles small muted caps; actions are SmallAccentButtonStyle (solid teal) for Done/Save and HeaderPillStyle/GhostButtonStyle (outlined) for Cancel/Close; no system nav bar, no system hairline rows.

Shared chrome (Views/WorkoutSheets.swift): `sheetScreen(title) { actions }` + `sheetList()` + `sheetRowCard()` + `SheetSectionTitle` + `SheetButton` for NavigationStack-hosted lists/forms; `SheetScaffold` for scroll-content sheets; both include `sheetChrome()`.

RULE: every new sheet, popup or pushed screen must use SheetScaffold or sheetScreen. No `.navigationTitle`, `.toolbar` buttons, bare `List`/`Form` rows or `Color.black` on a secondary screen. Add the screen to this table.

| Screen | Deviation found | Fixed |
|---|---|---|
| Reorder exercises (workout) | system nav bar on black, system Done, plain hairline rows | y |
| Reorder Sections (Metrics) | same, system section header | y |
| Reorder Sections & Routines | same, +Section as system text button | y |
| Routine editor (New/Edit) | system nav bar + Cancel/Save, system Form rows, push-style pickers | y |
| Routine exercise picker | system nav bar on black, searchable drawer, plain rows | y |
| Add / Switch Exercise (workout) | same, bg (black) toolbar, system search | y |
| Exercise info (Library/workout) | system nav bar, Close/ellipsis as system items | y |
| Create / Edit Exercise | system nav bar, system Form rows, push pickers | y |
| Day / Workout detail / Edit workout, My Profile, Delete Account | none, already SheetScaffold | n/a |
| Plate calculator, Start workout | own heading + bg2, no system chrome | n/a |
| Finish summary | custom, bg2, accent buttons | n/a (not re-verified visually) |
| Achievements, Badge detail, Recap, Muscle scoring, Gym years, Friend badges, Add friend | custom sheets with sheetChrome | n/a |
| Friend profile avatar lightbox | intentional dim black overlay | n/a |
| Active workout page | uses a system nav bar with bg2 toolbar (title/clock/Finish); left as is, it is a full page, not a sheet | no, listed for follow-up |
| Auth | not a sheet, own styling | n/a |

Unverified visually in the simulator: exercise info, create/edit exercise, routine editor, routine exercise picker (compiled only).
