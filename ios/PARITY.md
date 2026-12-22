# PWA → iPhone parity ledger

## Standing rule

**Any PWA change a user can see must add or update a row in this file in the same commit.** If the
change is new work the iPhone app doesn't have yet, also add or update a stage in
`ios/REWRITE_STATUS.json` in that commit. When the iPhone app catches up on a row, flip its status
here in the same commit that builds it, with file:line evidence.

## What this was checked against

- **PWA:** the live web app, `origin/main` `jacked-pwa/index.html` (BUILD v1.11.0, 2026-11-11). That is
  3 commits ahead of this checkout's `main` (abcf99d, 5bf1481, 982b4d7), so they are included.
  Every one of the 283 commits that touched `jacked-pwa/` was walked, plus the base app from the
  first commit (7e0ad91, v1.6), which has no per-feature commits. `pwa.html:N` refers to that
  origin/main file; line numbers in the local checkout differ slightly.
- **iPhone:** `ios/` at `main` 0a932dc (2026-11-11). Evidence is `file:line` in the Swift code at
  that commit. Nothing was marked present from a commit message or status note alone.
- Chores (version bumps, docs, tests only, merges, reverted changes, removed debug readouts) are left
  out. Repeated tweaks to one thing are one row.

**Status:** present = does the same thing. partial = exists but something the user would see is
different or missing (the notes column says what). missing = not in the iPhone app.
n/a = only makes sense in a browser, or was removed from the PWA.

**Notice (1-5):** how much a user would notice the gap. 5 = every session, 1 = obscure or cosmetic.

## Counts

Updated 2026-12-11 (row 46 variants corrected to present, it was built 12/4); 2026-12-10 (row 67 added, present); 2026-11-18 (row 65 added, present); 2026-11-17 (parity backlog pass, then rows 16 and 54 decided by Mr. Roni the same evening): rows built that day stay in section 1 with status present and their evidence, so the change is visible; before the pass it was missing 33, partial 31, present 220.

| status | rows |
|---|---|
| missing | 4 |
| partial | 15 |
| present | 256 |
| n/a | 19 |
| **total** | **305** |

## Live sharing, gold look, live tier chip 2026-11-29 (D011, D018, D019 of PARITY-AUDIT-FULL.md)

Mr. Roni approved building these on branch ios-testflight. Built by a job on the desktop; compiled for the simulator on the Mac.

**What was measured first** (so the build copies numbers, not impressions): the live sync rules were lifted from the web app's own source (`index.html` LIVE SHARED WORKOUT, `WATCH_BRIDGE.md` A17, `SUPABASE_SETUP.sql` live_workouts) and the Swift merge, wire form, fold and idle clock were run against the web app's real functions on 500 random documents (`Tests/parity/live-run.sh`: 500/500 identical, 5006 merged sets, 77 documents with deleted items). The table exists on the real project (an anonymous read answers "permission denied", not "not found"). The Realtime join and heartbeat were tried against the real server from a node client: join answered ok, heartbeat answered ok; a join with only the public key is refused at the column check, which a signed-in token passes. Gold look numbers (3.6 s glint with a 45% rest, 4.5 s glow .6 to .95, 1.5pt 50% outline, 26 / 64 px glow radii) are the CSS values at `index.html:225-254`. Tier chip rules are `badgeTierForKey` / `exerciseBadgeKey` (`index.html:4779`, `5205`).

**What was NOT verified:** nothing here was run on two real devices (phone + watch, or phone + web app). The live sync was not run against a signed-in account end to end; the simulator build was compiled, not driven through a shared workout. Duplicate or lost workouts from a wrong finish-once are therefore not ruled out; that needs the two-device test before this is merged to main.

**Known differences from the web app:** fields of the shared doc the app does not model are dropped when another device's copy is adopted (web keeps them); the gold outline is on the gradient cards only, and the edge glow covers the whole screen height; the tier popup is a sheet, not the web's achievement modal.

**To run the parity check:** `ios/Tests/parity/live-run.sh` (compiles on the Mac over mac-ssh).

## Card title spacing 2026-11-28

One shared title-to-content gap on every card on every tab: iPhone `Theme.cardTitleGap` (16pt, used by `BlockTitle`, Suggested Today, Friends Pending, Library) and PWA `--title-gap` (16px, `.blk-t` margin and `.blk-head` margin). Value = Metrics' (12 title margin + 4 row inset). Library's first row inset and Routines' stack spacing are cancelled so they do not add on top; the Achievements row's own 4pt inset moved into the gap. Status: present on both. Checked from the three screenshots plus code only; not seen on a device.

## Design audit 2026-11-19 (iPhone vs the PWA, cosmetic only)

Method: every screen enumerated from `Jacked/Views`, tokens compared with the PWA CSS (`:root`, `.cw`/`.sec` at index.html:619, `.md` :257, `.es` :450, `.btn.sm`), simulator screenshots of Home, Routines, Library, Metrics, Friends, My Profile and a workout detail after the change. Behaviour unchanged.

| deviation found | PWA | fix (shared token or component) |
|---|---|---|
| Cards were flat bg2, 1px border, 18pt radius | gradient #1a1a21 to #131318, 20pt, no border, top highlight, shadow | `CardBackground` / `.card()` rewritten; new `.cwCard()` |
| Card padding was 14, 16 or 18 depending on screen | 18 | `Theme.cardPad`, `.cwCard()` on every top-level card |
| Suggested-today card hand-rolled its own fill | same card with a blue outline | uses `.cwCard()` plus blue stroke |
| Routines / Library / Metrics / Friends titles had the teal dot | only JACKED. has it | `PageHeader.accentDot` defaults off; Home passes true |
| Header actions (+ New, + Custom, Reorder, + Friend) were 14pt capsules | `.btn.bg.sm`: 12pt text, 12pt radius | `HeaderPillStyle` |
| Sheets mixed system grey, black and bg2, no shared top radius | `.md`: bg2, 24pt top radius | `sheetChrome()` inside `popup()`, `popup(dirty:)`, `SheetScaffold`; Reorder and Add Exercise pickers now bg2 |
| Five different empty states | `.es` | `EmptyState` component |
| Hex literals retyped (gold x30, suggested gold, amber, missed red, alert red, hairline, stat well) | one CSS value each | `Theme.gold/goldSoft/amber/missed/alert/hairline/well` |
| 37 bare corner radii (2, 6, 7, 8, 9, 10, 14, 20) | scale | `Theme.radiusXS/SM/radius/Tile/Card`; 7 and 9 folded to 8, 10 to 12 |
| Block gaps mixed across tabs (Home 22, Metrics 14, Routines 12) | 14 on every tab (12/21) | `Theme.tileGap` |
| Badge colours duplicated (teal, grey) | tokens | `BadgeUI` now points at `Theme.accent` / `Theme.muted` |

Not changed, on purpose: the floating nav is dark glass here, solid bg2 in the PWA (decided in e33118b). Still open: gold-while-holding-Jacked look (row 11), pinned page titles (row 32), Friends "Loading friends..." is text where Home uses a spinner. Not captured on screen after the change: the live workout, Finish summary, Add Friend, Create Exercise, Routine editor, Achievements and Recap sheets (they compile and take the same chrome).

---

## 1. Missing and partial, ranked by how much a user would notice

| # | feature | PWA commit or location | iOS status | evidence | notes | notice |
|---|---|---|---|---|---|---|
| 1 | Live workout shared with the watch: one shared record, set-by-set sync, Realtime with a 5 s poll only when Realtime is down | bc1b6b7, d955380, c43efae; pwa.html:3453-4017 live* | partial | ios/Jacked/Data/LiveSync.swift (syncOnce :286, claimFinish :493), LiveDoc.swift:88 merge, LiveWire.swift, Backend/LiveRealtime.swift; WorkoutSession.swift live hooks | Built 2026-11-29 (D011). Same table (live_workouts), same doc format and merge as the web app; the merge / wire / fold rules were checked against the web app's own code on 500 random documents (Tests/parity/live-run.sh, 500/500 identical). The Realtime join and heartbeat shape were checked against the real server with a node client; 5 s poll while it is down. NOT verified on two real devices (phone + watch, or phone + web) and NOT run against a live signed-in account: partial until that two-device test is done. Not carried: fields of the shared doc the app does not model are dropped when the other device's copy is adopted (the web app keeps them). | 4 |
| 2 | Pick up a workout started on the watch ("Resume the workout from your watch?") and merge two sessions ("Add this workout's sets to it?") | pwa.html:3887 liveIdle, 3824 liveOtherSession | partial | ios/Jacked/Data/LiveSync.swift idle :456 (resume), otherSession :366 (fold); LiveDoc.swift fold; LivePromptModifier alert in MainTabView | Built 2026-11-29. 'Resume the workout from your watch?' (once per session, a decline sticks) and 'Add this workout's sets to it?' (Add to it / Keep separate). Fold rule checked against the web app's liveFold. Not verified with two real devices. | 4 |
| 3 | Finish once across phone and watch (first finish wins, late sets folded in, "finished on your watch" closes it here, never stuck waiting on the server) | a2ca23e, d04da8c, e91e0c1, 193d740; pwa.html:3950 liveClaimFinish, 3866 liveCloseRemote | partial | ios/Jacked/Data/LiveSync.swift claimFinish :493, closeRemote :410, recompute :589, flushFinishQueue :548; WorkoutSession.swift finish (finish lock, lrev on the entry) | Built 2026-11-29. First finish wins on the server; the loser commits nothing and closes with a summary from the finished doc; no answer in 4 s = finish here and queue it, settled on the next foreground; Discard ends it on every device; auto-finish re-reads the row first and only locks in sets typed here. Late sets: the history entry is rebuilt (exercises, totals, PRs, lrev). Not verified with two real devices, so duplicate or lost workouts are not ruled out. | 4 |
| 4 | Pull from the cloud when you come back to the app (at most once a minute, not mid-workout) | 6e5a4d2; pwa.html:10025 visibilitychange | present | ios/Jacked/Views/MainTabView.swift:85-100 onChange(scenePhase): pull at most once a minute, skipped mid-workout | Built 2026-11-17 | 4 |
| 5 | Tap a set box to clear it; the old number becomes the grey hint and comes back if you type nothing | 9cca185; pwa.html:10003 focusin/focusout | present | ios/Jacked/Views/ActiveWorkoutView.swift:416-450 NumberField held/skipClear | Built 2026-11-17; restored value is re-committed if the box is left empty  Typing lag fix 2026-11-28: digits stay in the field until 350ms idle/blur/tick (iOS NumberField+InputFlush; PWA saveAWSoon 400ms). | 4 |
| 6 | Add Exercise picker order: "Used before" on top, then favourites, then the rest; hidden exercises left out | pwa.html:3325 renderAEList | present | ios/Jacked/Data/LibraryMath.swift:43-56 pickerList; ios/Jacked/Views/ActiveWorkoutView.swift:555-600 | Used before (8) on top, favourites then used then rest, hidden left out, first 60 + '+N more'. Built 2026-11-17 | 4 |
| 7 | Add/Switch picker muscle-group chips (10 groups, picked one first, swipeable) | a89d700, cfad0ff; pwa.html:3296 buildMuscleChips | present | ios/Jacked/Views/ActiveWorkoutView.swift:569 MuscleChipRow, :644-668 | Built 2026-11-17 | 3 |
| 8 | Switch Exercise opens pre-filtered to the old exercise's muscle group | 7db214d; pwa.html:3283 openAEModal | present | ios/Jacked/Views/ActiveWorkoutView.swift:605 chipOf on open; ios/Jacked/Data/LibraryMath.swift:34 | Built 2026-11-17 (simulator showed the picker; the pre-filter itself was not seen on screen, the test exercise had no muscle) | 3 |
| 9 | Auto-finish a forgotten workout (ONE rule since 12/19: 30 min after the last input -- weight/reps typed or set checked -- no total cap; typed-but-unticked sets count; clock stops at last set; empty one discarded) | 1187d72, 60c972a; pwa.html:3441 awIsStale, 4023 autoFinishStale | present | ios/Jacked/Data/WorkoutSession.swift:51-86 isStale / autoFinishStale; ios/Jacked/Views/MainTabView.swift:85-90 | Checked at launch and on return to the app. The shared-with-watch part comes with row 1. Built 2026-11-17 | 3 |
| 10 | Live Bronze/Silver/Gold tier chip on an exercise mid-workout, tap for a popup naming the exact number that crossed the line ("Nice!") | d490d6b, fdb61e5, 7b64503; pwa.html:4249 mTierBadge, 5247 metricBadgeInfo | present | ios/Jacked/Data/LiveTier.swift (liveTier, liveTierInfo, LiveTierCache); ActiveWorkoutView.swift makeChips + LiveTierSheet :201 | Built 2026-11-29 (D019). Chip (trophy + Bronze/Silver/Gold in the tier colour) only when this exercise's ticked sets lift the tier above what saved history alone gives; tap opens a sheet with the exact number that crossed the line and the ladder. Uses the badge math the Achievements page already has (cardio: current quarter only; kg users: the shown whole kg). Computed once per change of ticked sets, not per keystroke. | 3 |
| 11 | Gold look while you hold Jacked: shimmering gold page titles, gold dot after the title, pulsing gold edge glow, gold outline on every card, gold tab pill and icon, remembered at launch | a0e8959, 40a3b00, 4f8835d, a9122f4; pwa.html:7 jkui_gold, 225-252 | partial | ios/Jacked/Theme/Gold.swift (GoldState, GoldShimmer, GoldEdgeGlow); MainTabView.swift PageHeader, NavCapsule, CardBackground gold outline | Built 2026-11-29 (D018). Persisted flag (jkui_gold) set from the Jacked badge on every landed save: shimmering gold page titles and dot (3.6 s glint, rests then sweeps), pulsing edge glow (4.5 s, .6 to .95), gold outline (1.5pt, 50%) on the gradient cards, gold nav outline / icon / pill. Reduce Motion: static gold, no pulse. Differences: the outline is on the gradient cards (.sec/.cw/.metric-card), not on the small flat inner cards; the edge glow runs the full screen height (the web app stops above the tab bar). 2026-12-12: the edge glow now stops above the tab bar like the web app (GoldEdgeGlow bottom inset). Still different: the outline is on the gradient cards only. NOT compiled yet (cloud check waits on the watch package key). | 3 |
| 12 | Home calendar lights today as soon as one set is ticked in the live workout | 7d8f54e; pwa.html:2496 renderCal | present | ios/Jacked/Views/HomeView.swift:105 liveToday, CalendarCard trained set | Built 2026-11-17 | 3 |
| 13 | Tap the exercise name in a workout to open its info page | pwa.html:4262 openExInfo | present | ios/Jacked/Views/ActiveWorkoutView.swift:161 name opens ExerciseInfoSheet | Built 2026-11-17 | 3 |
| 14 | Workout detail: the set that made the PR is starred gold; a suggested PR set shows its tag | 18cf16b, 252dc08; pwa.html:6441 | present | ios/Jacked/Views/WorkoutSheets.swift:175-225 prAt / sugAt stars and SUGGESTED tag | Built 2026-11-17 | 3 |
| 15 | Workout detail stat tiles: Sets / Volume / Exercises, gold PRs tile when the workout set PRs, miles for a run | 18cf16b; pwa.html:6399-6416 openWD | present | ios/Jacked/Views/WorkoutSheets.swift:180-189 | Sets / Vol (or mi run) / Exercises / gold PRs. Date + time moved to a line above. Built 2026-11-17 | 3 |
| 16 | Share the monthly recap as an image + caption | 36dbb18; pwa.html:7629 recapImage, 7669 shareRecap | present | ios/Jacked/Views/MetricsView.swift:488-496 ImageRenderer + ShareLink in RecapSheet, :502-507 shareText (same caption as shareRecap) | Built 2026-11-17: Mr. Roni chose to bring it back (undoes 6573b35). BUILD SUCCEEDED; share sheet not tapped on a device | 3 |
| 17 | Hevy-imported workouts re-matched by exercise name for badges | pwa.html:4763 badgeStdId | n/a | ios/Jacked/Data/BadgeMath.swift:36 comment "not ported yet"; :67 uses stored id only | Decided 2026-11-16 (Mr. Roni): Hevy imports never count toward badges, so there is nothing to re-match. Closed, not a gap | 3 |
| 18 | Cached friends list paints instantly on launch | 1aa0103; pwa.html:8521 jk_friendsCache | present | ios/Jacked/Data/FriendsStore.swift:28-55 cache per account; ios/Jacked/Views/MainTabView.swift:105 | Built 2026-11-17 | 3 |
| 19 | Delete your own custom exercise (removes it from routines, keeps history, drops its photo) | 6af01e4; pwa.html:1964 deleteEx | present | ios/Jacked/Views/LibraryView.swift:373 deleteCustom + menu item | Built 2026-11-17. Like the PWA, deleting your only custom exercise can be undone by the cloud merge (an empty local list yields) | 3 |
| 20 | Friends loaded right after sign-in (list and request dot ready before you open the tab) | 1aa0103; pwa.html:8613 onAuthed | present | ios/Jacked/Views/MainTabView.swift:105-107 refresh at sign-in | Built 2026-11-17 | 3 |
| 21 | Opening an invite link (?add=user) prefills a one-tap Add Friend | b3b5a5e; pwa.html:8427 handleInviteLink | partial | iOS side built, not live: ios/Jacked/App/JackedApp.swift onOpenURL, ios/Jacked/Data/FriendsStore.swift InviteLink, ios/Jacked/Views/FriendsView.swift onChange(invite.pending), ios/Jacked/Jacked.entitlements associated-domains; file prepared in jacked-pwa/.well-known/apple-app-site-association + netlify.toml header | Compiles on the simulator; never run on a device. Goes live only when the association file is deployed to the web host (NOT done, by instruction) and the App ID has Associated Domains on. Never auto-adds; your own link does nothing, like the PWA. | 3 |
| 22 | One routine-update question at Finish listing what changed (A → B switches, adds, removes, order): Update routine / Keep original | 24758c7, c6357fe, f712a16, a2ca23e; pwa.html:6115 maybeUpdateRoutine, 4447 noteSwap | present | ios/Jacked/Views/ActiveWorkoutView.swift:732-748 routineChanges, summary card with Update routine / Keep original | Built 2026-11-17. Switches are inferred by pairing removed and added exercises in order; the PWA records them as they happen (noteSwap) | 3 |
| 23 | Routine editor's exercise picker: muscle chips, pick several then "Add Selected" bar, X with checked exercises asks Add / Discard, "+ Create new exercise" | a89d700, 982b4d7; pwa.html:3325 renderAEList, 3393 updateMSBar, 3410 closeAE, 3420 confirmAESelection | partial | ios/Jacked/Views/RoutinesView.swift:516-544 ExercisePickerSheet | Search only, one exercise per open, no create. Built 2026-12-12 (multi-select, muscle chips, Add Selected bar, Close asks Add/Discard, + Create new exercise), NOT compiled yet: the cloud compile check failed at package download (WATCHOS_REPO_TOKEN missing). Stays partial until it compiles. | 3 |
| 24 | Start Workout sheet: routines newest first, each with its first 4 exercises, "+N" and description | 97b0914; pwa.html:4095 openQS | present | ios/Jacked/Views/RoutinesView.swift:554-580, FlowTags :644 | Built 2026-11-17 | 3 |
| 25 | Mini sticky stat bar once the big lifted/sets tile scrolls away | e8749e1; pwa.html:9946 _wMiniSync | present | ios/Jacked/Views/ActiveWorkoutView.swift StatsBottomKey + MiniStatBar | Built 2026-11-18. Same text, 11/12pt, border2 pill; fades + slides 6pt in 0.15s once the tile bottom passes the header. NOT compiled or seen on a device (Linux) | 2 |
| 26 | Add Exercise refuses an exercise already in the workout | pwa.html:4382 addExToWorkout | present | ios/Jacked/Data/WorkoutSession.swift:183 add() refuses a duplicate | Built 2026-11-17 | 2 |
| 27 | "+ Create new exercise" from the workout's Add Exercise picker | pwa.html:991 aeModal | present | ios/Jacked/Views/ActiveWorkoutView.swift:572; ios/Jacked/Views/LibraryView.swift:548 onCreated | New exercise goes straight into the workout. Built 2026-11-17 | 2 |
| 28 | Tap the "suggested" PR tag to see what it means | 0a9c068; pwa.html:6093 SUG_EXPLAIN | present | ios/Jacked/Views/WorkoutSheets.swift DaySheet sugInfo alert + tag Button | Built 2026-11-18: day sheet tag now opens the same explanation | 2 |
| 29 | Workout detail shows the exercise note saved at finish | f9da482; pwa.html:6438 | present | ios/Jacked/Data/Backup.swift WorkoutExercise.note; ios/Jacked/Views/WorkoutSheets.swift:200 | Built 2026-11-17 | 2 |
| 30 | Workout detail: runs show total miles + best pace under the name; cable attachment shown | pwa.html:6427-6437 | partial | ios/Jacked/Views/WorkoutSheets.swift:142 runLine | Miles + best pace built 2026-11-17; cable attachment shown from 2026-11-18 (row 42) in the exercise heading 2026-12-12 re-check: miles, best pace and cable attachment all shown; nothing left from pwa.html:6427-6437. | 2 |
| 31 | Old PR records raised to the heaviest real lift at launch | 252dc08; pwa.html:5809 enforceDocumentedPRs | present | ios/Jacked/Data/LaunchRepair.swift enforceDocumentedPRs; run from BackupStore.runLaunchRepairs after each server read; Tests/parity/launchrepair-run.sh 300/300 identical to the PWA's own function | Same-input harness against the PWA (see row 52) | 2 |
| 32 | Page title and Library search/chips stay pinned while scrolling | 98531e8, 7642a3b; pwa.html:110/113 .ph .sticky-sub | partial | ios/Jacked/Views/MainTabView.swift pinnedPageHeader (used by Home, Routines, Library, Metrics, Friends) | 2026-11-29: the title row (JACKED. + avatar on Home, + New / + Custom / Reorder / + Friend elsewhere) is pinned on every main tab via safeAreaInset, 62pt row on an opaque Theme.bg band under the status bar, same height and colour on all five (the PWA header is flat #000, no blur); content scrolls under it; header buttons still tap. Library's search box and muscle chips are NOT pinned yet (PWA .sticky-sub). Unverified on device 2026-12-12: Library search box and muscle chips now pinned under the title (safeAreaInset, LibraryView). NOT compiled yet. | 2 |
| 33 | Hold time opens in the exercise's saved unit (set when creating or editing the exercise) | 37ef4e6; pwa.html:2957 ceRecompute, 5340 durUnit | present | ios/Jacked/Data/WorkoutSession.swift:168; ios/Jacked/Views/LibraryView.swift:548 create saves durUnit | Built 2026-11-17 | 2 |
| 34 | Bodyweight lifts default to Bodyweight even when the workout starts before the library loads | abcf99d; pwa.html:1917 hydrateAWFromLib | partial | ios/Jacked/Data/ExerciseCatalog.swift:17 phone cache; open workout never refilled | Only bites on first launch or an empty cache 2026-12-12: hydrateFromLibrary (WorkoutSession) ports hydrateAWFromLib; runs when the library count changes (MainTabView). NOT compiled yet. | 2 |
| 35 | Reopening the app asks "Resume your unfinished workout?"; one with no sets is dropped | pwa.html:4042 maybeResumeAW | present | ios/Jacked/Data/WorkoutSession.swift:59 resolveOnLaunch; ios/Jacked/Views/MainTabView.swift:50 | Empty one dropped, stale one auto-finished, else Resume / Discard. Built 2026-11-17 | 2 |
| 36 | "Return to workout" bar shows the running time | pwa.html:2305 updateResumeBar | present | ios/Jacked/Views/MainTabView.swift:37 | Built 2026-11-17 | 2 |
| 37 | Friends refresh when the app comes back to the front | pwa.html:10039-10040 | present | ios/Jacked/Views/MainTabView.swift:99 | Built 2026-11-17 | 2 |
| 38 | Library: selected muscle chip jumps to the front with a tick | a89d700; pwa.html:2134 buildMuscleChips | present | ios/Jacked/Views/LibraryView.swift:27 MuscleChipRow (shared) | Built 2026-11-17 | 2 |
| 39 | Create Exercise picks sensible tracking defaults (Bodyweight equipment → BW + reps, Cardio → distance) | pwa.html:2978 updateTrackingFields | present | ios/Jacked/Views/LibraryView.swift:485-492 | Built 2026-11-17 | 2 |
| 40 | Sign out with an honest warning: syncs first, warns if changes haven't reached the cloud, blocked mid-workout | 82a136a, a5a285b; pwa.html:9331 signOut | present | ios/Jacked/Views/ProfileSheet.swift startSignOut + Sign Out confirmationDialog | Built 2026-11-18: blocked mid-workout, pushes unsent changes first, then says backed up to <name> or "NOT reached the cloud yet". The fixed note above the button still says the phone copy is removed (BackupStore keeps it); no "saved only on this device" branch since an iOS account is always cloud-enrolled | 2 |
| 41 | Unsent changes retried when the app comes back to the front | 97deee9; pwa.html:9150-9196 markDirty / drainSync | present | ios/Jacked/Views/MainTabView.swift:85-100 (refresh pushes dirty; mid-workout push only) | Built 2026-11-17 | 2 |
| 42 | Cable lifts: Pulley / Single choice, saved on the workout and shown in history | 7e0ad91; pwa.html:4545 setCable | present | ios/Jacked/Data/WorkoutLog.swift LogExercise.cable; ios/Jacked/Views/ActiveWorkoutView.swift Cable OptionRow; ios/Jacked/Views/WorkoutSheets.swift name suffix | Built 2026-11-18: Pulley / Single on cable lifts, saved on the workout, shown beside the name in history. Pace/PR math unchanged (the PWA does not use it either) |
| 43 | Edit Workout: Sec / Min / Hr switch for timed holds | pwa.html:6490-6495 setDurUnitWE | present | ios/Jacked/Views/WorkoutSheets.swift EditWorkoutSheet exerciseCard UnitsPicker + setDurUnit | Built 2026-11-18: Sec / Min / Hr above the sets, values stay seconds |
| 44 | Grip / variant picker when creating an exercise (Close Grip, Incline…, added to the name) | 7e0ad91; pwa.html:2939 gripOptionsFor | missing | ios/Jacked/Views/LibraryView.swift:385 comment says not built | Built 2026-12-12 (LibraryView CreateExerciseSheet gripOptions, create only, added to the name like saveCE), NOT compiled yet (cloud check blocked on WATCHOS_REPO_TOKEN). | 1 |
| 45 | "+ New section…" option inside the routine editor's section picker | f4b7bc2; pwa.html:3145 renderRSectionOptions | present | ios/Jacked/Views/RoutinesView.swift RoutineEditorSheet "+ New section…" + findOrCreateSection | Built 2026-11-18: asks for a name, reuses a section with the same name (any case), else saves a new one and selects it | 1 |
| 46 | Exercise variants (Cable Pulley/Single, Arm Single/Both, Load) are different exercises: own PR, own past-set ghosts, own suggestion; derived at read time, default combo keeps the plain exId | 2026-12-02; pwa index.html vParts/vId/vPrevSets/vReseed, commitPRs/prReplay keyed by vId; tests/variant-prs.mjs | present | ios/Jacked/Data/WorkoutLog.swift vId (jk_prs, jk_prSug, jk_cardioPR, jk_holdPR keyed by vId); ios/Jacked/Data/PRReplay.swift kId = WorkoutMath.vId; ios/Jacked/Views/ActiveWorkoutView.swift | Ported in b37fd31, reached main with merge 967c6ab (2026-12-04). Row was left at missing; corrected 2026-12-11 after reading the code. | 1 |
| 46 | "Restore from a backup file" on the login screen | 7e0ad91; pwa.html:697 ob0 | missing | not in ios/Jacked/Views/AuthView.swift | Built 2026-12-12: link under Sign up reads the file, it is applied to the account right after log in / sign up (PendingRestore in AuthView, applied in MainTabView). NOT compiled yet. | 1 |
| 47 | "You're all set" step after sign-up with Copy Username | 7e0ad91; pwa.html:714 ob2 | missing | not in ios/Jacked/Views/AuthView.swift | Built 2026-12-12 (AuthView WelcomeStep, shown once after sign-up from MainTabView), NOT compiled yet (cloud check blocked on WATCHOS_REPO_TOKEN). | 1 |
| 48 | Workout detail lists only ticked sets (all if none ticked) | pwa.html:6420 | present | ios/Jacked/Views/WorkoutSheets.swift:191 | Built 2026-11-17 | 1 |
| 49 | Version number at the bottom of Home | pwa.html:2436 homeVersion | present | ios/Jacked/Views/HomeView.swift:42 | Built 2026-11-17 | 1 |
| 50 | Monthly recap fits one phone screen, no scrolling | d7a7ef5, f391ee5, b8f67ec | partial | ios/Jacked/Views/MetricsView.swift:485 scrolling sheet | | 1 | 2026-12-12: RecapSheet no longer scrolls; laid out at natural height and scaled down from the top to fit the sheet. NOT compiled yet.
| 51 | Muscle Map "how it's scored" popup | 364a823; pwa.html:7397 muscleMapInfo | partial | ios/Jacked/Views/MetricsView.swift:368-407 | Missing the tier-to-Strength-Level mapping and the "before age adjustment" note. Built 2026-12-12: tier-to-Strength-Level rows and the before-age-adjustment line added; NOT compiled yet. | 1 |
| 52 | Repaired PR records rebuilt at launch (back-extension repair marker) | 8565a62; pwa.html:5692 repairBackExtBW, 5745 enforcePRRepairs | present | ios/Jacked/Data/LaunchRepair.swift: all six launch passes (repairBackExtBW, repairDipAdded, repairCardioHoldPRs, enforcePRRepairs, enforcePRResets, enforceDocumentedPRs); Tests/parity/launchrepair-run.sh: 300/300 blobs identical to the PWA's real functions, same inputs | One-shot passes keep a per-account flag on the phone (UserDefaults); the data always comes from the server copy, so the flag is the only 'once'. A repaired workout also gets lrev + 1 (iPhone-only, as Edit Workout does). Not run on a device. | 1 |
| 53 | "Add assist/band weight?" toggle when creating an exercise | pwa.html:2957 ceRecompute | present | ios/Jacked/Views/LibraryView.swift:476 toggle shown on create, saved by create() | Built 2026-11-17 | 1 |
| 54 | Routines with no section are grouped by muscle group (was: filed under "Unsorted") | f4b7bc2; jacked-pwa/index.html:6963 routineGroupLabel, :6974 suggestSectionId, :6982 routineBlocks, :3127 renderRoutines, :7804 Reorder list | present | ios/Jacked/Views/RoutinesView.swift:321-324, 340-349, 399-410 (unchanged) | Decided 2026-11-17: iOS grouping wins, PWA ported to it. Both: majority group, tie = first of Chest/Back/Shoulders/Biceps/Triceps/Legs/Glutes/Core, none = Full Body; a legacy "Unsorted" section is hidden and its routines shown under their group. tests/e2e/routine-groups.mjs 13/13 | 1 |
| 55 | Auto rest and body weight save the moment they change | pwa.html:9196 toggleAutoRest, saveBWField | present | ios/Jacked/Views/ProfileSheet.swift saveBWField (focus loss on the weight box) | Built 2026-11-18: weigh-in logged when the box is left, no Save Profile needed | 1 |
| 56 | Tabler line icons everywhere | 3af3c0b, 141438f, 34047e9 | partial | ios/Jacked/Theme/JIcon.swift:6-37 | A few Apple system icons remain (plus, return arrow, search clear, units check, ellipsis). 2026-12-12: plus, search clear, units check and the Consistency chart icon now use PWA icons (ic-plus added); chevron.right, lock, plus/minus remain Apple icons. NOT compiled yet. | 1 |
| 57 | One centered X closes every popup | 130db44 | partial | ios/Jacked/Views/WorkoutSheets.swift:516-530 SheetScaffold | Exercise info and pickers say "Close", editors "Cancel" (ios/Jacked/Views/LibraryView.swift:220, ios/Jacked/Views/RoutinesView.swift:493, 541) 2026-12-12: Create/Edit Exercise, Routine editor and Add/Replace Exercise pickers now close with the round X (SheetCloseX), like the PWA .cb. NOT compiled yet. | 1 |
| 58 | Leaderboard chip icon in its own colour when selected (indigo Sessions etc.) | 5306853, 5aea04b | partial | ios/Jacked/Views/FriendsView.swift:301 | Icon takes the text colour. Built 2026-12-12: selected chip icon takes the category colour; NOT compiled yet. | 1 |
| 59 | Jacked box shimmer while held | 2662c0c; pwa.html:225 .jh | present | ios/Jacked/Views/AchievementsView.swift JackedBanner :337 | Built 2026-11-29: gold gradient outline, glow, drifting gold text and the light glint (3.6 s, rests 55%), grey box when locked; no motion under Reduce Motion. | 1 |
| 60 | Watch heart rate / calories line under the workout clock | pwa.html:3816 liveShowStats | present | ios/Jacked/Views/ActiveWorkoutView.swift LiveStatsLine :178; LiveSync.showStats | Built 2026-11-29: heart + 'NN bpm / NN kcal' under the workout clock while the watch's numbers are under 30 s old. Needs a watch writing hr/kcal to the row to be seen. | 2 |
| 61 | Supersets: "Paired as a superset" confirmation | 042673d; pwa.html:4403 tapSuperset | present | ios/Jacked/Data/WorkoutSession.swift:241 toast | Built 2026-11-17 | 1 |
| 62 | Sync now reports "Synced ✓ / Sync incomplete" | 6e5a4d2; pwa.html:9112 syncNow | present | ios/Jacked/Views/ProfileSheet.swift:123-140 | Built 2026-11-17 | 1 |
| 63 | Plate calculator keeps its numbers until the unit changes | pwa.html:6363 openPlate | present | ios/Jacked/Views/ActiveWorkoutView.swift:673-676 AppStorage, cleared on unit change | Built 2026-11-17 | 1 |
| 64 | Rest timer bar floats over every page, not just the workout screen | pwa.html:6351 restTick | partial | ios/Jacked/Views/ActiveWorkoutView.swift:423 RestBar | iOS adds a whole-workout Lock Screen / Dynamic Island Live Activity instead (ios/Jacked/Features/RestLiveActivity.swift): current set, rest countdown, check + weight/reps step buttons (LiveActivityIntents) 2026-12-12 re-check: already built (GlobalRestBar in MainTabView, 3328cb8); the checklist was out of date. | 1 |
| 65 | Routines merge per routine id (updatedAt, newest wins; cloud-only kept; deletions remembered in jk_routinesDel; legacy routines without updatedAt = oldest) | jacked-pwa/index.html mergeRoutines + mergeBackup, stampR/tombR at every routine write; WATCH_BRIDGE.md A19 | present | ios/Jacked/Data/BackupMerge.swift mergeRoutines, stamp/tombstone; stamped in ios/Jacked/Views/RoutinesView.swift (add program, delete, reorder, save), WorkoutSheets.swift, Data/WorkoutSession.swift (save-as / update routine), LibraryView.swift deleteCustom | Decided 2026-11-18 (Mr. Roni: yes, one main rule PWA + iOS); reconfirmed 2026-12-04 on the watch board. Ends the whole-key local-wins rule for jk_routines and the old "deleting the last routine can be undone by the cloud merge" caveat (row 19 note) for routines. Section order/names (jk_routineSections) still merge whole-key local-wins. Parity fixtures: ios/Tests/parity/gen.mjs (8 named routine cases + fuzz); PWA tests/e2e/routine-merge.mjs | 1 |
| 66 | Push-ups count 50% of body weight (knee push-ups 35%) toward max / PRs / volume / badges; pull-ups, dips etc. stay full body weight | jacked-pwa/index.html PUSHUP_BW_FRACTION, bwFraction, effWeight, listedWeight | present | ios/Jacked/Data/WorkoutLog.swift PUSHUP_BW_FRACTION, bwFraction, effWeight, listedWeight (uncompiled, unpushed) | Mr. Roni 2026-12-10: 180 lb user, push-ups listed weight 180 (set rows, history, summaries, profile, prefills), reported max/PR/volume/badges 90 lb; fraction only in effWeight. Handstand/pike push-ups excluded. Test: tests/pushup-fraction.mjs | 4 |
| 67 | Every finished workout records startedAt / endedAt (ms since 1970); detail and finish summary show "Started 6:42 PM"; old records backfilled (timesEst) | jacked-pwa/index.html buildFinishRec, histFillTimes, histBackfillTimes, startedLabel, saveWE, import; tests/workout-start-time.mjs | present | ios/Jacked/Data/WorkoutLog.swift buildFinishRec; HistRepair.fillTimes/backfillTimes (run from LaunchRepair.run); ImportMath; Backup.swift Workout.startedAt; JackedDate.startedLabel; WorkoutSheets, ActiveWorkoutView summary (uncompiled, unpushed) | Mr. Roni 2026-12-11. Old records: startedAt = date (the stored start) and endedAt = start + duration, timesEst true; a date that is only a day stays empty. History rides the JSON backup blob, so Supabase sync needs no schema change. | 1 |
| 67 | Start Workout muscle-group chips: All / Chest / Back / Shoulders / Arms / Legs / Glutes / Core above the routine list, with counts; a chip filters routines (best match first) (no auto Quick <group> Workout card, removed by Mr. Roni flag 12/19); tap again for All | jacked-pwa/index.html QS_LBLS, primLbl, routineLabels, renderQS | present | ios/Jacked/Views/RoutinesView.swift QSMath, StartWorkoutSheet | Mr. Roni flag 2026-12-07, Demo A (chips) of the 12/8 mockups. Main muscle only (squat = Legs). Routine files under a group at 2+ lifts or a third of them. Chips only for groups with a routine or logged lift. Test: tests/e2e/qs-muscle-chips.mjs | 3 |
| 68 | Add Set and minus Set behave identically in both directions: same light haptic, same press style, same label pattern (Add Set / Remove Set, plus/minus icons), same 0.22s ease for layout and for the set row fading/scaling in or out; minus always laid out, dimmed at one set. Live workout card and Edit Workout sheet share one helper | iOS-only polish, PWA not changed or compared (pwa.html addSet/rmSet not read) | present | ios/Jacked/Views/ActiveWorkoutView.swift SetCountMotion + SetCountButtons (end of file); used at ExerciseCard and ios/Jacked/Views/WorkoutSheets.swift EditWorkoutSheet.exerciseCard | Built 2026-11-29 on ios-testflight. Compiled for the iOS simulator on the Mac (BUILD SUCCEEDED). BEFORE capture taken (add: light haptic, remove: none; both one-frame snaps). AFTER capture NOT taken (Mac CoreSimulator wedged). Nothing seen or felt on a device | 1 |
| 69 | App icon shows the number of pending friend requests (refreshed on open / return to front / pull; clears at 0 and on sign-out); local only, no push | pwa index.html refreshFriends navigator.setAppBadge | present | ios/Jacked/Data/FriendsStore.swift AppBadge (setBadgeCount; asks the Badges permission the first time a request is pending); ios/Jacked/Views/MainTabView.swift scenePhase refresh | Built 2026-11-30. PWA badge only where the browser supports it (installed PWA) | 2 |
| 70 | Exercise variants (Cable Pulley/Single, Arm Single/Both, Load Body/+Added/-Assist) are different exercises: own PR, own suggested weight, own PR line and star, own past-set ghosts; derived at read time, default combo keeps the plain exId, old sets belong to the variant selected when logged (none = default) | 2026-12-02; pwa index.html vParts/vId/vPrevSets/vReseed, commitPRs/prReplay keyed by vId; tests/variant-prs.mjs | present | ios/Jacked/Data/WorkoutLog.swift WorkoutMath.vParts/vKey/vId/vPrevSets/vReseed, commitPRs, seedSets, suggestion, prIndex; ios/Jacked/Data/PRReplay.swift (books keyed by vId, hits keep the plain exId); ios/Jacked/Data/WorkoutSession.swift setCable/setSingle/setBWMode reseed ghosts; ActiveWorkoutView prLine | Built 2026-12-02 on ios-testflight. Parity harnesses prreplay (300/300), finish (600/600), histrepair (300/300) identical to the PWA with cable/arm fixtures added. Known gap, same on both sides: editing or deleting a finished workout rebuilds only the plain-id PR book, not a variant's. Library PR box, Metrics and badges are unchanged in the PWA (they read the plain-id book), so iOS matches. NOT run on a device; compile + sim only | 1 |
| 71 | No "Undo Typing" shake popup: shake-to-edit off at launch, and checking a set drops focus from the number box | PWA togSet blurs the focused input on check | present | ios/Jacked/App/JackedApp.swift applicationSupportsShakeToEdit=false; ios/Jacked/Views/ActiveWorkoutView.swift SetRow check button resigns first responder | Built 2026-12-02 | 1 |

---

## 2. Present

### Workout logging

| feature | PWA commit or location | iOS status | evidence | notes |
|---|---|---|---|---|
| Start Workout sheet with Empty Workout at the top | a293f40 | present | ios/Jacked/Views/RoutinesView.swift:547-560 | |
| Start from a routine: sets laid out like last time, last numbers greyed | pwa.html:4113 seedSets | present | ios/Jacked/Data/WorkoutSession.swift:64; ios/Jacked/Data/WorkoutLog.swift:345 | |
| Start an empty workout on a past calendar day | pwa.html:2546 startEmptyOn | present | ios/Jacked/Data/WorkoutSession.swift:53; ios/Jacked/Views/HomeView.swift:85 | |
| Starting while a workout is open asks Discard & start / Keep it | pwa.html:4137 | present | ios/Jacked/Data/WorkoutSession.swift:38; ios/Jacked/Views/MainTabView.swift:50-54 | |
| Running clock and workout name in the header | pwa.html:4183 updWT | present | ios/Jacked/Views/ActiveWorkoutView.swift:47-51, 110 | iOS shows h:mm:ss past an hour |
| Big lifted / sets-done tile | pwa.html:4200 renderWS | present | ios/Jacked/Views/ActiveWorkoutView.swift:84 | |
| Set rows: weight and reps in your unit, greyed suggestion | pwa.html:4318-4340, 4473 | present | ios/Jacked/Views/ActiveWorkoutView.swift:301; ios/Jacked/Data/WorkoutLog.swift:359 | |
| Typed negative numbers become 0 | 34a8960 | present | ios/Jacked/Data/WorkoutSession.swift:204-205 | |
| PREV column (last time, else PR, else dash) | pwa.html:4318 prevStr | present | ios/Jacked/Views/ActiveWorkoutView.swift:362 | |
| Done tick fills blanks from the suggestion, row highlights | pwa.html:4484 togSet | present | ios/Jacked/Data/WorkoutSession.swift:209; ios/Jacked/Views/ActiveWorkoutView.swift:348-354 | |
| Add Set / remove last set | pwa.html:4501 addSet | present | ios/Jacked/Views/ActiveWorkoutView.swift:213-220 | iOS also has long-press delete |
| Rest timer: countdown, −15 / +15 / Skip, buzz at the end | pwa.html:6351-6358 | present | ios/Jacked/Views/ActiveWorkoutView.swift:423; ios/Jacked/Data/WorkoutSession.swift:223-228 | See row 64 |
| Auto rest after each ticked set, default rest length | pwa.html:4495 | present | ios/Jacked/Data/WorkoutSession.swift:218 | |
| Plate calculator | pwa.html:6363, 6374 calcPlates | present | ios/Jacked/Views/ActiveWorkoutView.swift:560; ios/Jacked/Data/WorkoutLog.swift:488 | See row 63 |
| Supersets: link two exercises, "Superset with X", unlink, blue edge | 042673d | present | ios/Jacked/Data/WorkoutSession.swift:167-191; ios/Jacked/Views/ActiveWorkoutView.swift:137-159, 225 | |
| Reorder exercises by dragging, keyed by exercise id | ece635a, 0165c0e | present | ios/Jacked/Views/ActiveWorkoutView.swift:473, 479 | From the ⋯ menu |
| Remove an exercise, asks first if it has logged sets | 34a8960; pwa.html:5316 | present | ios/Jacked/Views/ActiveWorkoutView.swift:164-165, 229-231 | |
| Switch Exercise: duplicate refused, same one keeps its sets | e91e0c1; pwa.html:4431 | present | ios/Jacked/Data/WorkoutSession.swift:139-145 | |
| Single / Both control on the exercise card (105 dumbbell lifts + 32 alternating/one-arm/single-leg kettlebell and dumbbell lifts added 2026-12-11) | 93324d3, b69893d | present | ios/Jacked/Views/ActiveWorkoutView.swift:182-185; ios/Jacked/Data/WorkoutSession.swift:148 | |
| Single / Both carries over from last session | cc49ebc | present | ios/Jacked/Data/WorkoutLog.swift:345-356; ios/Jacked/Data/WorkoutSession.swift:131 | |
| Bodyweight lifts: Bodyweight / + Added / − Assist, set BW | a9d1a9f, f6c74a1; pwa.html:4580 | present | ios/Jacked/Views/ActiveWorkoutView.swift:187-190, 321-324; ios/Jacked/Data/WorkoutLog.swift:145-166 | |
| Cardio time typed like a stopwatch (5.30 = 5 min 30 s) | 869e8b7, d8bd12d | present | ios/Jacked/Data/WorkoutLog.swift:380-388 | |
| Holds typed like a stopwatch | bcd66f7 | present | ios/Jacked/Data/WorkoutLog.swift:389-405 | |
| Hold unit Sec / Min / Hr on the card | 37ef4e6 | present | ios/Jacked/Views/ActiveWorkoutView.swift:191-195 | See row 33 |
| Runs: miles + minutes, pace per set, Best pace · Longest | pwa.html:4337, 4466 | present | ios/Jacked/Views/ActiveWorkoutView.swift:207-211, 283-287 | |
| One gold ★ on the record set, ★ PR chip | 19290ca, b4779ed | present | ios/Jacked/Data/WorkoutLog.swift:461; ios/Jacked/Views/ActiveWorkoutView.swift:251, 316 | |
| Suggested-PR tags hidden while logging | 80a7221 | present | ios/Jacked/Views/ActiveWorkoutView.swift:291 | |
| "PR: … · Suggested …" line under the name | 252dc08 | present | ios/Jacked/Views/ActiveWorkoutView.swift:281 | |
| Go up / Lighter chips by your rep range, tap to explain | 3fe5987, e513de7, c4ee8c5, 4754bd0 | present | ios/Jacked/Views/ActiveWorkoutView.swift:247-262; ios/Jacked/Data/WorkoutLog.swift:417 | |
| Exercise note: last note as grey hint | 984dacb | present | ios/Jacked/Views/ActiveWorkoutView.swift:451; ios/Jacked/Data/BackupStore.swift:119 | |
| Note copied onto the workout at finish | f9da482 | present | ios/Jacked/Data/WorkoutLog.swift:316, 327 | See row 29 |
| Finish asks first when no sets logged | pwa.html:6097 | present | ios/Jacked/Views/ActiveWorkoutView.swift:69-80 | |
| Finish summary: time, sets, lifted, PRs, suggested PRs, moved-up / lighter notes | pwa.html:6295, 6164 | present | ios/Jacked/Views/ActiveWorkoutView.swift:606; ios/Jacked/Data/WorkoutLog.swift:441 | iOS adds a share card |
| Summary: Save as a new routine | pwa.html:6334 | present | ios/Jacked/Views/ActiveWorkoutView.swift:668-669, 687-696 | |
| Untitled workouts named after the top lift | 3fe5987 | present | ios/Jacked/Data/WorkoutLog.swift:287, 330 | |
| Cancel workout (asks) | pwa.html:6343 | present | ios/Jacked/Views/ActiveWorkoutView.swift:33, 72-74 | |
| Minimize the workout and come back | pwa.html resumeBar | present | ios/Jacked/Views/ActiveWorkoutView.swift:44; ios/Jacked/Views/MainTabView.swift:44 | See row 36 |
| Haptics on tick, Single/Both, rest over, discard | f94ec8e | present | ios/Jacked/Theme/Haptics.swift; ios/Jacked/Data/WorkoutSession.swift:150, 212-214 | |
| Volume counts ticked sets; single-arm sets doubled | 6080711 | present | ios/Jacked/Data/WorkoutLog.swift:178, 309-311 | |
| Planks and static holds are timed | a9ba56b | present | ios/Jacked/Data/PWATables.swift:9; ios/Jacked/Data/ExerciseCatalog.swift:73 | |
| Back extensions never add body weight | 4bb37a7 | present | ios/Jacked/Data/PWATables.swift:8; ios/Jacked/Data/WorkoutLog.swift:146 | |

### Home and history

| feature | PWA commit or location | iOS status | evidence | notes |
|---|---|---|---|---|
| Home profile button shows your photo, no square around it | 622cd87, 8d01bfe | present | ios/Jacked/Views/HomeView.swift:24-28, 286-307 | |
| Avatar address rebuilt from username + version | e415055 | present | ios/Jacked/Data/Backup.swift:22-26; ios/Jacked/Data/FriendsMath.swift:77-82 | |
| Streak box with keep-it-alive line | f3bdca3 | present | ios/Jacked/Views/HomeView.swift:106-135 | |
| Streak box hidden at 0 days | 4614e57 | present | ios/Jacked/Views/HomeView.swift:111 | |
| Best streak pill | a4eb27d | present | ios/Jacked/Views/HomeView.swift:112, 123-127 | |
| Streak math by calendar day, today not trained doesn't break it | 34a8960 | present | ios/Jacked/Data/HomeMath.swift:59-84 | |
| Month calendar: trained teal, missed faint red, future muted | 7e0ad91; pwa.html:2490 | present | ios/Jacked/Views/HomeView.swift:139-218 | |
| Today outlined; lit once a workout is finished | 9244bba | present | ios/Jacked/Views/HomeView.swift:193-197 | See row 12 |
| Tap the month name for Gym years | e1d61f1 | present | ios/Jacked/Views/HomeView.swift:161-164 | |
| Gym years: one flat day grid per year | bc9c8d5 | present | ios/Jacked/Views/HomeView.swift:312-383 | |
| Day sheet with title | pwa.html:2514 openDay | present | ios/Jacked/Views/WorkoutSheets.swift:44-54 | |
| Rest-day message | pwa.html:2524 | present | ios/Jacked/Views/WorkoutSheets.swift:6-41 | iOS rotates 21 lines; PWA has one |
| Day sheet: one exercise per row, gold PR lines, ★ N PRs | 18cf16b | present | ios/Jacked/Views/WorkoutSheets.swift:63-101 | |
| PR stars agree with the saved PR count | 5c1e3eb | present | ios/Jacked/Data/Backup.swift:115-145 | |
| Day sheet: suggested PR with tag | 252dc08, fc517d4 | present | ios/Jacked/Views/WorkoutSheets.swift:87-91 | See row 28 |
| Day sheet: View details, + Log a workout for this day | pwa.html:2525, 2552 | present | ios/Jacked/Views/WorkoutSheets.swift:102, 109 | |
| Start Workout on Home | 7e0ad91 | present | ios/Jacked/Views/HomeView.swift:35-39 | |
| Recent workouts: last 6, photo, date, sets, volume, runs show miles + pace | 7e0ad91 | present | ios/Jacked/Views/HomeView.swift:221-276 | |
| Suggested today: 3 groups ranked by longest untrained | a6999d9 | present | ios/Jacked/Data/SuggestMath.swift:175-192; ios/Jacked/Views/SuggestCard.swift:257-264 | |
| Suggestion knows what a workout trained | e0db06f | present | ios/Jacked/Data/SuggestMath.swift:122-140 | |
| Suggestion Start: matching routine, else your 5 most-done exercises | pwa.html:2392 | present | ios/Jacked/Data/SuggestMath.swift:148-170 | |
| Trusted-program pick of the day, rotating, synced | 79be845 | present | ios/Jacked/Data/SuggestMath.swift:206-226; ios/Jacked/Views/SuggestCard.swift:265-303 | |
| Trusted pick uses your saved copy if you added the program | pwa.html startCuratedRoutine | present | ios/Jacked/Views/SuggestCard.swift:337-345 | |
| "Let's get started" suggestion with no history | pwa.html:2398 | present | ios/Jacked/Views/SuggestCard.swift:245, 255 | |
| Dismiss the suggestion until tomorrow | pwa.html:2367 | present | ios/Jacked/Views/SuggestCard.swift:241, 325-327 | |
| Monthly recap card on Home, days 1-7 | 36dbb18 | present | ios/Jacked/Views/MetricsView.swift:561-596; ios/Jacked/Views/HomeView.swift:31 | |
| Full recap page with tiered badge grid | 36dbb18 | present | ios/Jacked/Views/MetricsView.swift:464-555 | See rows 16, 50 |
| Recap chips: crown, Challenge done, Comeback | a69cb7d | present | ios/Jacked/Views/MetricsView.swift:480-484, 510-523 | |
| Workout detail 3-dot menu: Edit / Save as Routine / Delete | 6af01e4 | present | ios/Jacked/Views/WorkoutSheets.swift:153-162 | 2026-11-29: Save as Routine gets the ic-clipboard icon (PWA openActMenu row has no icon, so iOS picked one; PWA row left as-is, icon-less = a small PWA gap). Menu audit: also added icons to "Remove exercise" (ActiveWorkoutView, ic-trash) and "Hide from Library" (LibraryView, ic-eyeoff); all other menus are uniformly icon-less or icon-complete. Simulator compile only, nothing verified on a device |
| Delete workout: confirm, stays deleted, records rebuilt | 6af01e4, 34a8960 | present | ios/Jacked/Views/WorkoutSheets.swift:208-231; ios/Jacked/Data/HistRepair.swift:55-62 | |
| Save workout as routine | pwa.html:6563 | present | ios/Jacked/Views/WorkoutSheets.swift:190-194, 234-248 | |
| Edit workout: name, date, sets, ticks, add/remove set, remove exercise | pwa.html:6470-6561 | present | ios/Jacked/Views/WorkoutSheets.swift:263-427; ios/Jacked/Data/HistRepair.swift:23-52 | |
| Edit workout: add a forgotten exercise | b487c03 | present | ios/Jacked/Views/WorkoutSheets.swift:308-309, 394-404 | |
| Edit workout rebuilds PR, run and hold records | 7c33135, dc1b68e | present | ios/Jacked/Data/HistRepair.swift:83-139 | |
| Edit workout: stopwatch notation for runs and holds | 869e8b7, bcd66f7 | present | ios/Jacked/Views/WorkoutSheets.swift:353, 361 | |

### Metrics and PR rules

| feature | PWA commit or location | iOS status | evidence | notes |
|---|---|---|---|---|
| Overview card | 9776fb8 | present | ios/Jacked/Views/MetricsView.swift:104-106 | |
| Card default order | 9776fb8 | present | ios/Jacked/Data/MetricsMath.swift:528-546 | iOS default (Achievements, Muscle Map first) differs on purpose, ea50aca |
| Workout Summary card | pwa.html:7431 | present | ios/Jacked/Views/MetricsView.swift:109-126 | |
| Avg min/session in minutes, unrecorded left out | 4614e57 | present | ios/Jacked/Data/MetricsMath.swift:123-128 | |
| Body Weight card: log, synced with Profile, trend line | pwa.html:7452, 1714 | present | ios/Jacked/Views/MetricsView.swift:215-225, 253-308 | |
| Body-weight log merged by date across devices | 77901e2 | present | ios/Jacked/Data/BackupMerge.swift:75-78 | |
| Lifetime Stats | pwa.html:7502 | present | ios/Jacked/Views/MetricsView.swift:127-132 | |
| Top PR = heaviest raw weight | e7b940a | present | ios/Jacked/Data/MetricsMath.swift:133-161 | |
| Monthly Recaps card, crown if you won | 36dbb18 | present | ios/Jacked/Views/MetricsView.swift:145-174 | |
| Muscle Map: body figure + ranked list in one card | 86a544e, 4081f6d, 0e23fee | present | ios/Jacked/Views/MetricsView.swift:311-365; ios/Jacked/Views/BodyFigure.swift:5-30 | |
| Ranking by strength vs body weight, set counts fallback | dfc6a58 | present | ios/Jacked/Data/MetricsMath.swift:499-512 | |
| Tiers: 90 days, rep cap, per-exercise scaling, top-3 average | 5832e21 | present | ios/Jacked/Data/MetricsMath.swift:373, 422-447 | |
| Multi-muscle credit | 02aaab3 | present | ios/Jacked/Data/MetricsMath.swift:307-337, 450-467 | |
| Triceps and core from the strongest lift | d0abf57 | present | ios/Jacked/Data/MetricsMath.swift:382, 469-497 | |
| Sourced strength ladders scaled by sex and age | 364a823, a6999d9 | present | ios/Jacked/Data/MetricsMath.swift:355-404 | |
| Only ticked sets count toward tiers | 4b95792 | present | ios/Jacked/Data/MetricsMath.swift:425 | |
| Card reorder popup with drag | d03ae9b, 981263d | present | ios/Jacked/Views/MetricsView.swift:410-461 | |
| Hide a card with ✕; bring back from Reorder | 7a1d817, a9a5cbc | present | ios/Jacked/Views/MetricsView.swift:35-39, 191-198, 426-436 | |
| Documented PR = heaviest real lift, estimates saved as suggested | 252dc08 | present | ios/Jacked/Data/WorkoutLog.swift:209-225 | See row 31 |
| Suggested PR shown in Library, day sheet and finish screen | 252dc08 | present | ios/Jacked/Views/LibraryView.swift:147-153 | Not on workout detail, row 14 |
| Same weight with more reps is a PR | b4779ed | present | ios/Jacked/Data/WorkoutLog.swift:217, 220 | |
| Reset PR on the exercise page | b4f6d5e | present | ios/Jacked/Views/LibraryView.swift:198-201, 228-233, 351-359; ios/Jacked/Data/BackupMerge.swift:51-55 | |

### Achievements

| feature | PWA commit or location | iOS status | evidence | notes |
|---|---|---|---|---|
| Bench-Maxing | 5c453c3; pwa.html:6587 computeBadges | present | ios/Jacked/Data/BadgeMath.swift:324 | |
| Bench ladder from IPF GOODLIFT, eased for 41+ | 5c453c3, a6999d9 | present | ios/Jacked/Data/BadgeMath.swift:73, 79-91 | |
| Shoulder-Maxing (standing OHP; seated never counts) | 79db82b, f712a16 | present | ios/Jacked/Data/BadgeMath.swift:328-330 | |
| Leg-Maxing (both squat ids incl. full squat) | 79db82b, 23abad8 | present | ios/Jacked/Data/BadgeMath.swift:331-334 | |
| Pull-up-Maxing | 10d7b45 | present | ios/Jacked/Data/BadgeMath.swift:69, 164-168 | |
| Push-up-Maxing | 10d7b45 | present | ios/Jacked/Data/BadgeMath.swift:344-345 | |
| Cardio-Maxing (mile pace, sex + age graded, Gold 6:30) | 10d7b45, f3d5c58 | present | ios/Jacked/Data/BadgeMath.swift:121-126, 169-182 | |
| Cardio-Maxing counts bikes: Cycling (outdoor) and Cycling (stationary bike) built in, 3 bike mi = 1 run mi | pwa cardioEquiv, BIKE_IDS, RUNS | present | ios/Jacked/Data/BadgeMath.swift cardioEquiv/BIKE_IDS, LiveTier.swift, PWATables.swift, BadgeTables.swift | Built 2026-12-12; tests/bike-cardio.mjs |
| Sourced standards scaled by sex, body weight, age | a6999d9, 2125939 | present | ios/Jacked/Data/BadgeMath.swift:92-126 | |
| Silver always the midpoint, no kept old tiers | 742b76e | present | ios/Jacked/Data/BadgeMath.swift:101-103, 117-118 | |
| Dumbbell +15%, Smith −15%, highest credited wins | 21fa0c5, 275ecbd | present | ios/Jacked/Data/BadgeMath.swift:46-52, 142-158 | |
| Each badge counts its exact library ids incl. duplicates | cc7058a, 9e7a073 | present | ios/Jacked/Data/BadgeMath.swift:67-68 | See row 17 |
| Badges count ticked sets only | 4b95792 | present | ios/Jacked/Data/BadgeMath.swift:146, 166, 186 | |
| 1000lb Club | b5555fa, 21fa0c5 | present | ios/Jacked/Data/BadgeMath.swift:236-253, 335-341 | |
| PR-Maxing (7 PRs in any rolling 7 days) | 90eda66 | present | ios/Jacked/Data/BadgeMath.swift:194-207, 351 | |
| Consistency-Maxing | 9cca185 | present | ios/Jacked/Data/BadgeMath.swift:209, 353 | |
| Coward-Maxing, hidden until earned | 9cca185, 5d969e0 | present | ios/Jacked/Data/BadgeMath.swift:222-232; ios/Jacked/Views/AchievementsView.swift:69 | |
| Challenge-Maxing | 36dbb18 | present | ios/Jacked/Data/BadgeMath.swift:291-311, 356-361 | |
| Comeback-Maxing (Steady / Bounce back) | 36dbb18, 504784b | present | ios/Jacked/Data/BadgeMath.swift:282-289, 362-370 | |
| Variety-Maxing | pwa.html:6587 | present | ios/Jacked/Data/BadgeMath.swift:261-266, 349 | |
| Jacked (monthly + 3-month badges, any tier; locked by Coward) | d59bfb7, 3fbc3e1 | present | ios/Jacked/Data/BadgeMath.swift:376-386 | |
| Monthly badge record saved to the account | pwa.html:6796 | present | ios/Jacked/Views/AchievementsView.swift:333-341; ios/Jacked/Views/MetricsView.swift:65-68 | iOS writes it only while Metrics is on screen |
| Highest-ever kept per badge | f7ac70a | present | ios/Jacked/Data/BadgeMath.swift:268-279 | |
| Metrics card: one "Badges earned X / Y" bar | 7a1d817 | present | ios/Jacked/Views/AchievementsView.swift:78-95 | |
| Achievements page grouped Monthly / 3-month / Permanent | 970f5dd, 2662c0c | present | ios/Jacked/Views/AchievementsView.swift:61-67, 108-142 | |
| Jacked box on top, gold when held, grey when locked | 0ead20c, 8a71b06 | present | ios/Jacked/Views/AchievementsView.swift:120-132 | See row 59 |
| Badge row pills (tier / Earned / Locked) | 2662c0c | present | ios/Jacked/Views/AchievementsView.swift:150-178 | |
| Badge page: how to earn, per-exercise how-to | c281b50, 37d1c1e | present | ios/Jacked/Views/AchievementsView.swift:185-218 | |
| Tier rows with You and each lift | 1f8e7ea | present | ios/Jacked/Views/AchievementsView.swift:219-252 | |
| Tap a reached tier for the exact set | 3fbc3e1 | present | ios/Jacked/Views/AchievementsView.swift:223-242 | |
| Tap Highest-ever for the exact set | d6e1454 | present | ios/Jacked/Views/AchievementsView.swift:261-278 | |
| Locked Jacked teases a Reward; months held | 32cfc53 | present | ios/Jacked/Views/AchievementsView.swift:279-284 | |
| Resets note per badge | 1c22576 | present | ios/Jacked/Views/AchievementsView.swift:285 | |
| Start-workout button per badge | 329970a, 9e7a073 | present | ios/Jacked/Data/BadgeMath.swift:556-591; ios/Jacked/Views/AchievementsView.swift:293-296 | |

### Friends

| feature | PWA commit or location | iOS status | evidence | notes |
|---|---|---|---|---|
| One list: Close buddies then Buddies, star toggle | 622cd87 | present | ios/Jacked/Views/FriendsView.swift:52-65, 209-223, 263-269 | |
| Friend row: avatar, name, stats, crown, Jacked glow | pwa.html:8059 | present | ios/Jacked/Views/FriendsView.swift:209-249, 311-332 | |
| Pending and sent requests stay pending until acted on | 9cb6197 | present | ios/Jacked/Views/FriendsView.swift:66-88; ios/Jacked/Data/FriendsStore.swift:62-74 | |
| Request count on + Friend and red dot on the tab | pwa.html:8326 | present | ios/Jacked/Views/FriendsView.swift:43-46; ios/Jacked/Views/MainTabView.swift:27 | See row 20 |
| Add friend by username | pwa.html:8437 doAF | present | ios/Jacked/Data/FriendsStore.swift:92-125 | |
| Accept guard, no stacked "Friend added" | 0321da2 | present | ios/Jacked/Data/FriendsStore.swift:62-74 | |
| Invite link with Share and Copy | b3b5a5e | present | ios/Jacked/Views/FriendsView.swift:374-395 | See row 21 |
| Failed refresh keeps the list | 8182d1c | present | ios/Jacked/Data/FriendsStore.swift:28-59 | |
| Leaderboards: ranked, medals, fresh-month message | bcd411b | present | ios/Jacked/Views/FriendsView.swift:122-185 | |
| Six chips with explanation | pwa.html:8275 | present | ios/Jacked/Views/FriendsView.swift:18-25, 143-144 | See row 58 |
| This Month default, resets on the 1st | 98531e8, 9037bc5 | present | ios/Jacked/Views/FriendsView.swift:12 | |
| Crown for last month's top lifter per board | a69cb7d, 7d23535 | present | ios/Jacked/Views/FriendsView.swift:35, 157 | |
| Crown key popup | 1f66e6d | present | ios/Jacked/Views/FriendsView.swift:103-105, 128-131 | |
| Gold glow rows = Jacked | e7e3b31 | present | ios/Jacked/Views/FriendsView.swift:179, 221, 311-321 | |
| Own row painted immediately | 3cd1267 | present | ios/Jacked/Views/FriendsView.swift:31 | |
| Your stats and badges published for friends | pwa.html:8673 syncMe | present | ios/Jacked/Views/MainTabView.swift:63-70 | |
| Leaderboard poll slowed to save server load | 1c3e334 | present | ios/Jacked/Views/FriendsView.swift:112-117 | 75 s |
| Friend profile: avatar, tap for lightbox | 94663e9, 3df1a3e | present | ios/Jacked/Views/FriendProfileView.swift:26-28, 292-308 | |
| Friend profile stats | pwa.html:8089 | present | ios/Jacked/Views/FriendProfileView.swift:76-90 | |
| Certified Jacked tile | 7a1d817, a9a5cbc | present | ios/Jacked/Views/FriendProfileView.swift:63-75 | |
| Friend mini calendar, today outlined | 47b8ed2 | present | ios/Jacked/Views/FriendProfileView.swift:91-94, 203-239 | |
| Gym years from a friend's profile | e1d61f1 | present | ios/Jacked/Views/FriendProfileView.swift:96-104 | |
| Last 30 days of workouts, every set in your unit | pwa.html:8181 | present | ios/Jacked/Views/FriendProfileView.swift:105-114, 159-199 | |
| Copy a friend's workout to your own | pwa.html:8220 | present | ios/Jacked/Views/FriendProfileView.swift:142-156 | |
| Friend badge list, Jacked first | f87a658 | present | ios/Jacked/Views/FriendProfileView.swift:242-290 | |
| Remove Friend with confirm at the bottom of their profile | 6af01e4 | present | ios/Jacked/Views/FriendProfileView.swift:115-120 | |
| Bad friend data never blanks the tab | 3ed0940, 88f2672 | present | ios/Jacked/Data/FriendsMath.swift Person init?(row:) | |

### Library

| feature | PWA commit or location | iOS status | evidence | notes |
|---|---|---|---|---|
| Search tolerant of plurals and punctuation | pwa.html:2563 | present | ios/Jacked/Data/LibraryMath.swift:41 | |
| 10 body-map muscle chips | a89d700 | present | ios/Jacked/Data/LibraryMath.swift:6; ios/Jacked/Views/LibraryView.swift:27-37 | See row 38 |
| "643 loaded" next to the title | ac11206 | present | ios/Jacked/Views/LibraryView.swift:43-44 | |
| Favourites, then used before, then the rest | pwa.html:2575 | present | ios/Jacked/Data/LibraryMath.swift:68-80 | |
| Library row with photo, star, details and PRs | 252dc08 | present | ios/Jacked/Views/LibraryView.swift:111-158 | |
| Favourite an exercise | pwa.html:1952 | present | ios/Jacked/Views/LibraryView.swift:192, 364 | |
| Hide a built-in exercise behind 3-dot | 6af01e4 | present | ios/Jacked/Views/LibraryView.swift:224, 266, 372 | |
| Exercise page photos | 1943b6f | present | ios/Jacked/Views/LibraryView.swift:273-288 | |
| Exercise page top-weight / hold chart | pwa.html:2615 | present | ios/Jacked/Views/LibraryView.swift:307-335 | |
| Exercise page how-to | pwa.html:2615 | present | ios/Jacked/Views/LibraryView.swift:203-213 | |
| Exercise page Suggested PR block | 252dc08 | present | ios/Jacked/Views/LibraryView.swift:290-304 | |
| Edit a built-in exercise (rename, equipment, notes, assist) | 37ef4e6 | present | ios/Jacked/Views/LibraryView.swift:518-546 | |
| Edit muscle group | 37ef4e6 | present | ios/Jacked/Views/LibraryView.swift:446, 539-543 | iOS also allows it on built-ins (26d3891) |
| Create custom exercise | pwa.html:2838 | present | ios/Jacked/Views/LibraryView.swift:386-472, 552-564 | See rows 39, 44, 53 |
| Bodyweight toggle in Create Exercise | ea3a8a9 | present | ios/Jacked/Views/LibraryView.swift:448 | |
| Photo for a custom exercise, this device only | 1943b6f | present | ios/Jacked/Views/LibraryView.swift:425-443, 503-513; ios/Jacked/Data/ExPhotoStore.swift | |
| Built-in machines (Lateral Raise, Hip Thrust, Assisted Pull-Up, Assisted Dip) | dc595ca | present | ios/Jacked/Data/PWATables.swift:258-261 | |
| Whole-word name matching, categorization audit | b77d383, 1633504 | present | ios/Jacked/Data/MetricsMath.swift:551; ios/Jacked/Data/ImportMath.swift:250 | |
| Bodyweight tag fixes | a9d1a9f, f6c74a1 | present | ios/Jacked/Data/PWATables.swift:238, 240 | |
| Photos and list from Jacked's own storage | 93b6ebf | present | ios/Jacked/Data/Backup.swift:195-200; ios/Jacked/Data/ExerciseCatalog.swift:96 | |

### Routines

| feature | PWA commit or location | iOS status | evidence | notes |
|---|---|---|---|---|
| Trusted Programs with today's pick | df5667f | present | ios/Jacked/Views/RoutinesView.swift:147-186 | |
| One shared bottom inset: nav capsule + Return-to-workout bar (while a workout is open) both reserve space, so no tab/list's last rows sit under either | 2026-11-18 local commit | present (written, NOT compiled) | ios/Jacked/Views/MainTabView.swift safeAreaInset(.bottom) VStack | PWA: --navClear/--resumeX in index.html; tests/e2e/nav-resume-audit.mjs |
| Remove a Trusted Program (x on each card), synced as jk_hiddenCurated (names); daily pick skips hidden; "Restore removed programs (n)"; section hidden when all removed | 2026-11-18 local commit | present (written, NOT compiled: no Xcode on Linux) | ios/Jacked/Views/RoutinesView.swift TrustedPrograms; ios/Jacked/Data/SuggestMath.swift todaysCuratedPick; ios/Jacked/Data/ImportMath.swift keyShape | PWA: index.html renderCurated/hideCurated/restoreCurated/todaysCuratedPick; tests/e2e/trusted-remove.mjs |
| + Add to Routines | 79be845, 309681e | present | ios/Jacked/Views/RoutinesView.swift:195-209 | |
| Routines never added without asking | 9dbce00 | present | ios/Jacked/Views/SuggestCard.swift:109-113 | |
| Sections, alphabetical default | f4b7bc2 | present | ios/Jacked/Views/RoutinesView.swift:318-350 | See row 54 |
| Collapsible sections, saved | 97937c0 | present | ios/Jacked/Views/RoutinesView.swift:41-52, 122-128 | |
| Smaller section headers with a line | c10c747 | present | ios/Jacked/Views/RoutinesView.swift:43-49 | 2026-11-28: one rule under the header only, no gap band or second line before the first routine (PWA index.html .rsec>.blk-head+.rc; iOS section VStack spacing 0) |
| Rename a section, duplicates refused | 309681e | present | ios/Jacked/Views/RoutinesView.swift:53-57, 131-143 | Long-press |
| + Section in the Reorder popup | 9b93ecb | present | ios/Jacked/Views/RoutinesView.swift:619-626 | |
| Reorder sections and routines by dragging | 64af965 | present | ios/Jacked/Views/RoutinesView.swift:582-631 | |
| Edit / Delete routine behind 3-dot | 93ac4bc | present | ios/Jacked/Views/RoutinesView.swift:231-235, 246-253 | |
| New / edit routine editor | pwa.html:3165 | present | ios/Jacked/Views/RoutinesView.swift:446-513 | See rows 23, 45 |

### Profile, account and sign-in

| feature | PWA commit or location | iOS status | evidence | notes |
|---|---|---|---|---|
| Profile / Body Metrics tabs | 1dfa496, 93ed450 | present | ios/Jacked/Views/ProfileSheet.swift:84-86 | |
| Profile photo add / edit / delete | 6af01e4 | present | ios/Jacked/Views/ProfileSheet.swift:73-78, 386-416 | |
| Display name | pwa.html:9457 | present | ios/Jacked/Views/ProfileSheet.swift:203, 315 | |
| Change username, Copy Username | 0d20216 | present | ios/Jacked/Views/ProfileSheet.swift:205-215, 359-382 | |
| Units lb / kg | pwa.html:9457 | present | ios/Jacked/Views/ProfileSheet.swift:222, 335 | |
| Default rest, auto rest toggle | pwa.html:9196 | present | ios/Jacked/Views/ProfileSheet.swift:224, 234, 319 | See row 55 |
| Rep range Min / Max | e513de7 | present | ios/Jacked/Views/ProfileSheet.swift:226-231 | |
| Sex, birthday with age, body weight as a weigh-in | dfc6a58, 8182d1c | present | ios/Jacked/Views/ProfileSheet.swift:239-266, 322-325 | |
| Email add / change | 10f4508 | present | ios/Jacked/Views/ProfileSheet.swift:268-294, 446-476 | |
| Export backup | pwa.html:9642 | present | ios/Jacked/Views/ProfileSheet.swift:118, 485-492 | |
| Import Jacked backup | 88f2672 | present | ios/Jacked/Views/ProfileSheet.swift:497-523 | |
| Import Hevy / Strong CSV, lb or kg asked, negatives → 0 | d8d71ac, 816dc9e | present | ios/Jacked/Views/ProfileSheet.swift:171-175, 525-541; ios/Jacked/Data/ImportMath.swift:381-386 | |
| Sync now | 6e5a4d2, c7039e3 | present | ios/Jacked/Views/ProfileSheet.swift:120; ios/Jacked/Data/BackupStore.swift:50-79 | See row 62 |
| Send feedback | pwa.html:9575 | present | ios/Jacked/Views/ProfileSheet.swift:126-136, 432-444 | |
| Version label in Profile | pwa.html:9286 | present | ios/Jacked/Views/ProfileSheet.swift:146 | |
| Log in is the default screen | ccdddc5 | present | ios/Jacked/Views/AuthView.swift:7, 84 | |
| Log in with username or email | 73f1abd | present | ios/Jacked/Auth/AuthStore.swift:52-92 | |
| Sign up with optional email | 73f1abd | present | ios/Jacked/Views/AuthView.swift:94-165 | |
| Show / hide password | 09e77ec | present | ios/Jacked/Views/AuthView.swift:190-225 | |
| Weak / breached password message | 9cb6197 | present | ios/Jacked/Auth/AuthStore.swift:169 | |
| No-password-yet and rate-limit messages | 0d20216 | present | ios/Jacked/Auth/AuthStore.swift:77-79, 157 | |
| Forgot password by email (jacked-reset: link + code mailed via Resend, 30 min, single use) | 2026-12-03 pwreset | present | ios/Jacked/Views/AuthView.swift ResetForm; ios/Jacked/Auth/AuthStore.swift requestPasswordReset/confirmPasswordReset; ios/Jacked/Auth/AuthAPI.swift | Built 2026-12-03, not live until a domain + Resend key exist. The email link opens the web app (no universal link yet); the iPhone user pastes the code from the same email. |

### Sync and app-wide

| feature | PWA commit or location | iOS status | evidence | notes |
|---|---|---|---|---|
| Save on every change: read, merge, write only if nobody wrote in between | 6e5a4d2 | present | ios/Jacked/Data/BackupStore.swift:101-110, 186-247 | |
| Exercise notes merged per exercise; empty device never wipes cloud | ee1887c | present | ios/Jacked/Data/BackupMerge.swift:15, 25 | |
| Logging in never destroys this device's data | a6a41bd, 88f2672 | present | ios/Jacked/Data/BackupStore.swift:11-12, 270-285 | |
| Floating capsule nav, sliding pill, frosted glass | 79879f0, 3db2134, 631dd85 | present | ios/Jacked/Views/MainTabView.swift NavCapsule | 2026-11-30 pill now full tab width, radius 24, as PWA. 2026-11-30 color fix: now solid #111016 fill, #2B2C30 hairline, teal pill rgba(32,211,194,.16) with .28 teal border (see section below). |
| Haptic on tab taps | f94ec8e | present | ios/Jacked/Views/MainTabView.swift:234 | |
| Nothing hidden behind the bottom nav | 5bf1481, d857676 | present | ios/Jacked/Views/MainTabView.swift contentMargins | 2026-11-29: bar stack is now an overlay (no black band); tab content scrolls under the capsule/resume bar and contentMargins(.bottom) keeps the last row clear. Unverified on device |
| Opening a tab closes any popup | a6b675c | present | ios/Jacked/Views/MainTabView.swift:44 | Popups cover the tab bar |
| Single-button "Got it" info popups | 17bd87e | present | ios/Jacked/Views/ActiveWorkoutView.swift:233; ios/Jacked/Views/FriendsView.swift:103 | |
| One block-title style and spacing | 58ff2bc, ee2ab98 | present | ios/Jacked/Views/MainTabView.swift:191-201 | |
| Flat black background | 7642a3b | present | ios/Jacked/Theme/Theme.swift:6 | |

---

## 3. Not applicable to the native app

| feature | PWA commit or location | iOS status | why |
|---|---|---|---|
| Service worker cache fix and auto-update | a7f0999; pwa.html:10070-10137 | n/a | App Store handles updates |
| Keyboard closing instantly on text fields | 11d9a1e | n/a | Web input bug |
| Keyboard hides the bottom bar while typing | pwa.html:9992 | n/a | Browser layout |
| Android back button returns to Home | 2ba96a0, 3a14c93 | n/a | Android browser only |
| Fake portrait lock in landscape | a3783c9 | n/a | iOS app is portrait-only |
| iOS home-screen bottom strip and standalone gap fixes | 9b3b255, ae7d68b, 3e521b2 | n/a | Web app in Safari only |
| Browser tab scrolls under Safari's address bar | 04395a2 | n/a | Browser only |
| Old-install banner | 179aaa4, 550bf70 | n/a | Removed from the PWA |
| Page locked behind popups, nav never moves | e21b130, 8eaadec, 9b431e8, 449316a | n/a | Browser layout bugs |
| In-app confirm popup instead of the browser's | 46c9497 | n/a | Native alerts always show |
| Names escaped everywhere | a6a41bd | n/a | SwiftUI text can't run a name as code |
| Two browser tabs editing one workout | pwa.html:4057 | n/a | Browser only |
| GPS run tracker | d1e4a66, 51963dd | n/a | Removed from the PWA |
| Friend request realtime channel | f03803a | n/a | Removed from the PWA; poll replaces it |
| Legacy account gate (set a first password) | 0d20216; pwa.html:8615 | n/a | No password-less local accounts on iPhone |
| First-time "back up to cloud?" prompt | pwa.html:9076 | n/a | iPhone is always signed in |
| One-shot data repairs for specific accounts (@jat dips, Hevy relabels) | 0884afe, 8068bce | partial | The @jat dips fix is ported with the launch passes (LaunchRepair.repairDipAdded, same account check). Hevy relabel is not ported: already fixed in the shared data |
| Share from a past workout | none | n/a | PWA has none either |
| Live-sync safety fixes (concurrent switches, stale positions) | cd17752, 0d281db, 9220b4a | n/a | Row 1 now exists; the merge rules these fixed are in LiveDoc.swift and parity-checked, no separate row |
| Active workout: one chrome colour | pwa index.html `--wk` | present | #0A0A0B (the header's own sampled colour; photo read 0A0A0C) behind status strip, header, sheet, scroll, rest bar and bottom. iOS: `Theme.navBar` in ActiveWorkoutView (scroll/page/rest bar), MainTabView (sheet background, no-dim, cover overlay). PWA: `--wk` on .ab/.wmini/#restBar, page + html background while the workout page is up, theme-color. Device look not confirmed from here |

iPhone-only, not in the PWA (not counted): Delete Account, Face ID lock, Apple Health write, rest
timer Live Activity, a local notification when a rest ends (cancelled on skip / adjust / finish), screen kept awake while a workout is open, workout share card on the finish screen, 21 rotating rest-day lines.

Set-check speed (iOS only, no behavior change): the open workout publishes on its own channel
(WorkoutLive) that only the workout sheet observes, and exercise cards / set rows redraw only when their
own data changed. The PWA edits one DOM row on a check, so it has no equivalent problem and needs no change.

App-wide tap lag (iOS only, no behavior change): the exercise list (custom + built-ins + exercise-db, ~900 rows) was
rebuilt on every `all(custom:)` / `byId` call, which Routines/Library/Home/Metrics bodies make per row, so tab switches
stalled the main thread 400-500 ms. It is now memoized (list + id index), computeBadges() is memoized too, the exercise
JSON decode and photo disk-read/decode run off the main thread, and Library's row list is lazy. The PWA has a plain
in-memory array and DOM, so it has no equivalent problem and needs no change. DEBUG-only: JACKED_DEV_APPBENCH=1 /
JACKED_DEV_HANG=1 (runloop stall watchdog).

## Sheet chrome (2026-11-29)
All NavigationStack-hosted secondary screens (reorder x3, routine editor, pickers, exercise info, create/edit exercise) now use the shared sheet chrome. See SCREEN-AUDIT.md.

## BUILD-LIST pass (2026-11-30, Mr. Roni's own decisions)
iOS now matches the PWA on these, with his custom notes: Workout detail (blurred+darkened page behind, centred teal stat tiles with small caps labels, teal heading-font exercise names, compact 3-dot menu in the title row, no Close/X, swipe down); Finish summary (floating card, no Share button, centred, time as 0:42); Routine editor (labels above fields, EXERCISES heading, a card per exercise with Up/Down/Replace/Delete); Home Suggested today (larger rows + Start, outlined rounded-square dismiss); Exercise detail (medium sheet, no Close/X, Favorite + Edit side by side); Resume prompt (app's own confirm card, teal Resume); Achievements (JACKED banner: grey border, all caps, gold border + shimmer ONLY while Jacked is held; rows tighter, one line, clearer Locked pill); Add Exercise sheet (no Close, no X, swipe down); Add Set / - Set (14pt, equal size); Routines (tighter Trusted Programs card, hairline dividers); Library (small muted loaded caption, suggested weight on its own line); Leaderboard close-buddy star (outlined square).
Shared pieces: StatTile (centered option), SquareIconButtonStyle, ConfirmCard, FieldLabel, goldShimmer, backdropBlur, floatingCardSheet, Theme.hairlineWidth. Item 11 (full gold look) is still not built; the banner shimmer is the only gold-held state so far. Not verified: gold shimmer while held (test account does not hold Jacked), any device. Standing rule: Achievements sheet still has its own X (not on the list).

Own profile via Friends (audit D017): the real way in is tapping the You row on the leaderboard, which builds the profile from the loaded data (FriendsView board -> yourStats), the same as every friend row. The empty 'You / @you / zeros' seen earlier came only from the debug open hook running before the data loaded; the hook now waits for the data. No code path reaches an empty own profile from real use.

## On-device speed measurement (2026-11-30, D025 set-check and D026 tab switch)
Mr. Roni chose to measure on his real iPhone before changing any perf path. The TAPBENCH/APPBENCH hooks are DEBUG/simulator only, so a hidden mode now exists in the TestFlight (Release) build: long-press the "Jacked for iPhone x.y" line at the bottom of Profile for 2 seconds. Profile closes, the app runs about a minute of the same measurements (idle, 12 tab switches without and with a minimized workout, then 24 set checks on a 6 x 4 throwaway workout, using the same session.toggle call and NavCapsule's own animation), then shows the numbers with a Share button. Code: Features/DeviceBench.swift, wiring in MainTabView (onReceive, status pill, report sheet) and ProfileSheet (the long-press). No perf path changed.
Behavior otherwise unchanged. It refuses to run while a workout is open. The throwaway "Quick Workout" is cancelled, never finished, so nothing reaches history, sync or backup (a rest alert / Live Activity may flash during the set checks and is cleared by the cancel; a crash mid-run could leave a Quick Workout behind that the resume prompt would offer).
Difference from the simulator hooks: Release has no render counters, so "settle" is the end of the last main-thread turn of 8 ms or more after the tap, plus total main-thread busy time, stalls over 50 ms and main-queue latency. Compare device numbers with each other, not digit for digit with the simulator log.
Verified: compiles (Debug and Release, simulator). Not verified: anything on a device, the 2 s long-press gesture inside the scrolling Profile sheet, the report layout or Share sheet.


## Nav bars are pure black (2026-11-30)

PWA header is --bg #000. Build 19 workout sheet bar was bg2 (#16161C, measured 18,18,22 in the simulator, read as brownish). Every NavigationStack now ends in `.blackNavBar()` (WorkoutSheets.swift: toolbarBackground(Theme.bg) visible + dark color scheme, no material), on top of the global opaque UINavigationBarAppearance; the workout sheet's own background and mini bar are Theme.bg too. Simulator pixel sample of the bar: 0,0,0. Verified in simulator only.


## Workout nav bar and mini bar, measured against the PWA (2026-11-30, round 2)
Round 1 was wrong that the PWA header is pure #000: `.ab` and `.wmini` are rgba(10,10,11,.96) (measured in WebKit at 393x852, sat 59: header 10,10,11 over the black page) with a 1px --border2 (#363642) line under the header. Mini bar in the PWA is a floating card: 16pt side inset, top = header bottom + 10, 28pt high, radius 10, 1px --border2, padding 5x14, 11pt --muted text, 12pt/800 --accent numbers, 14pt gap, 1x12 --border divider, fades in with a 6pt slide (.15s). It shows when the .wstats tile bottom passes 4pt above the card's top (header bottom + 4); measured trigger in the PWA: tile bottom 132 -> 128.
iOS now matches: workout sheet bar is Theme.navBar (10,10,11) drawn as a strip behind the toolbar (the global black UINavigationBarAppearance beats toolbarBackground(color)), 1px border2 under it, system bar background hidden; LiveMiniBar is the same floating card, mounted only while shown. Simulator (sim screenshots are P3-encoded so numbers read slightly lower than sRGB: 10,10,11 reads 8,8,9, #363642 reads 43,43,53): bar 8,8,9, line 43,43,53, mini card 8,8,9 with 43,43,53 border, 10pt below the bar, ~27pt high. Other screens' nav bars are unchanged (pure black). Simulator only, not a device.


## Glass colors: tab bar and workout header buttons (2026-11-30)
Mr. Roni's phone photos showed the iOS tab bar and the workout header buttons (X, plate calculator, Finish) as brownish warm gray; the PWA bar is near-black with a cool hairline and a teal pill.
Cause: the tab bar was a system blur material over a 60% black tint, so any warm content behind it was blurred into the bar (photo samples: bar #222224 to #242A27, border #39393B, versus the PWA bar #111014 / #100E15, border #2B2C30). The three header buttons were iOS 26 system glass pills, which sample the content behind them too (photo: #2A292B).
PWA side (index.html, nav rules at the .nb block and the later glass override): fill rgba(22,22,30,.62) with blur, border rgba(255,255,255,.12), active pill rgba(32,211,194,.16) with an inset 1px rgba(32,211,194,.28). Photo samples of the PWA bar: fill #111014, hairline #2B2C30, pill #0F3330 with border #2B5B57. The PWA rule is itself translucent, so over strongly colored content it can tint slightly; over the app's black/dark pages (the photo) it reads near-black. The PWA code matches its own photo, no change made there.
iOS now: Theme.glassFill #111016, Theme.glassBorder #2B2C30, solid (no material); active pill teal .16 with teal .28 border (was .12, no border); X, plate calculator and Finish are flat capsules in the same fill/border with the system glass pill turned off on iOS 26 (sharedBackgroundVisibility). Files: Theme.swift, MainTabView.swift NavCapsule, ActiveWorkoutView.swift toolbar.
Difference kept: the iOS bar is opaque where the PWA is 62% translucent with blur. Not verified on a real phone; only checked against the sampled photo values. Built by CI for TestFlight.

## Active tab pill: same width and height as the PWA (2026-11-30)

Mr. Roni's photos: PWA pill about 212 of 1179 px wide and nearly the full bar height; iOS about 175 (inset 7pt each side, 3pt top/bottom, full capsule). The PWA pill (index.html moveNavInd, inset 0, #navInd radius 24px) is exactly the size of its tab button, so the PWA needed no change. iOS NavCapsule now fills the whole tab button (no inset) with a 24pt circular-corner rounded rectangle, same teal .16 fill and .28 border (gold border while held). Not measured on a device screenshot from Linux; the TestFlight build is the check.

## Parity audit 2026-12-03 (PWA main b036a46 vs ios-testflight)

Set buttons now read "+ Add Set" and "− Set", one 44pt row, − Set always laid out and dimmed at one set (PWA .setbtns, commit 1ffefc7 on main). Tab bar fill is Theme.navFill #060609 (PWA nav rgba(8,8,12,.78), a5fe9ac), the old #111016 matched the earlier .62 fill. Not compiled (no Swift on Linux); build on the Mac before TestFlight.

## Duplicate routine 2026-12-12

Routine 3-dot menu now has Duplicate between Edit and Delete (PWA rMenuDup/dupR/dupRoutine in index.html, iOS RoutineRow onDuplicate + RoutineDraft.duplicate(of:)). It opens the routine editor titled "Duplicate Routine" on a deep copy with the name prefilled "<name> copy" (editable), same description, section and exercises. Nothing is stored until Save, which files it under a new id with a fresh updatedAt. The original is never touched. Test: tests/duplicate-routine.mjs (PWA function). Swift not compiled (no Swift on Linux); build on the Mac before TestFlight.

## Active-workout header: Finish never truncates, re-applied (2026-12-13)

Mr. Roni flagged "Fin..." again on 12/13. The 12/3 fix (check + Finish, fixedSize with layout priority, X and plate buttons fixedSize, title one line scaling to 0.6) had been dropped by a later merge, so the header was back to a plain Text pill the toolbar could squeeze. Re-applied unchanged, plus an accessibility label "Finish workout". If this header is touched in a merge again, keep `.fixedSize().layoutPriority(1)` on the Finish label.

## Live Activity check: one press per set (2026-12-21)

Mr. Roni voice memo 12/21: the Lock Screen check (lock in / complete set) could be pressed again while the set-done
animation was still playing. Now the first press locks it: the app (LiveActivityControls.handle with the pure
CheckLock in LiveActivityOps.swift) drops every further CompleteSetIntent until the next set is on the card and the
whole animation (SetDoneFX.sweep 1.8 s + 0.2 s) has played, then pushes an unlock update. The card carries
ContentState.checkLocked: the widget draws the Button(intent:) disabled with the check glyph dimmed (Lock Screen and
Dynamic Island). Safety: the lock never lasts more than CheckLock.cap (6 s) from the press, and while locked the card's
staleDate is no later than that, so if the app dies before unlocking the widget sees isStale and draws the check live.
+/- presses are not locked. PWA: no equivalent (no Lock Screen card or notification action buttons), nothing to mirror.
Logic test: ios/Tests/liveactivity-run.sh (11 check-lock checks).

## Live Activity: numbers change with the haptic (2026-12-21, build 48 video)

Mr. Roni video 12/21 7:30 PM on Jacked Dev build 48: pressing +/- or the check gave the haptic at once but the numbers
dimmed and changed late. Root cause in code: the step numbers and "Set N of M" carried `.invalidatableContent()`, which
makes iOS grey them from the tap until the intent's perform() returns; the check's perform() also slept through the
whole set-done animation (~2 s) before returning. Fix: no invalidatableContent on the card; +/- paint the stepped
number on the card first thing after the haptic (RestLiveActivity.paintStep, from the card's own state, same maths as
the app, checked equal by the logic test); the check's unlock wait runs outside the intent under a background task,
lock and 6 s safety cap unchanged. PWA: no Lock Screen card, nothing to mirror.

## Live Activity: buzz at the press (2026-12-21, build 50)

Mr. Roni 12/21 8:52 PM on Jacked Dev build 50: "There should be no delay. The buzz should be immediate when you press."
The buzz was still called first in the app's press, but only after the intent hopped to the main actor, which on a
background wake waits for the app's launch work; with the number now painted right after it, the buzz no longer led.
Fix: PressHaptic.press (Shared/LiveActivityIntents.swift) is the first line of every app-side intent's perform(), off the
main actor, never awaits; sound service warmed at launch; check repeats stay silent while CheckLock holds (mirrored).
Timing: os_log "[haptic] timing <action>: press->buzz X ms, press->number Y ms". Order check:
ios/Tests/liveactivity-haptic-order.sh. A widget-process buzz is not possible: a LiveActivityIntent always runs in the
app, and a plain widget intent cannot reach the activity (12/20). PWA: no Lock Screen card, nothing to mirror.

## Live Activity: even solid check button, buzz decoupled from the main thread (2026-12-21, build 51 follow-up)

Mr. Roni 12/21 9:02 PM on build 51: the check button was "not even" (black inside, teal outline drawn separately from
the set-done fill). The Lock Screen check is now one solid Jacked teal shape like the PWA primary button (.btn.ba: solid
--accent, dark --on-accent glyph), no outline, continuous 11 pt corners. Locked (one press per set) keeps the same shape
in an opaque dimmed teal (#1A6B67, accent 45% over bg2) with a dimmed glyph. Pressed: the system press highlight dims it
evenly. The three app-side Live Activity intents now declare `nonisolated perform()`, so the 1519 buzz runs on the
intent's executor and never waits for the app's main thread; the number update is the separate main-actor step after it.
Timing lines carry epoch stamps for tap-to-buzz / tap-to-number measurement. PWA: no Lock Screen card, nothing to mirror.

## Live Activity: check stays one even teal when locked, no sweep (2026-12-21, build 52 follow-up)

Mr. Roni 12/21 9:17 PM on build 52: "Still not right" (video: after a press the check went a darker, duller teal with a
dark block wiping in from the left). Cause: the set-done teal sweep overlay slid off over the locked dim fill (#1A6B67),
and `.disabled(locked)` made iOS dim the whole button about 40% more. Now the check fill is plain accent in every state
(resting, pressed, locked), no overlay and no `.disabled`; locked = the check glyph eases slightly lighter (#0C4D41);
a logged set = the glyph pops in place. The one-press CheckLock (app drops and silences repeats, 6 s cap) is unchanged.
The +/- tiles now use the same continuous 11 pt corner as the check. PWA: no Lock Screen card, nothing to mirror.

- Live Activity check (12/22, Mr. Roni spec): rest = black inside, 1.5 pt C.accent outline, teal mark; tap = teal fill from the mark, white ripple rings, dot flies to its slot; locked = full teal, a clear CheckLockedIntent button on top swallows taps; unlock = fade back to rest. iOS-only: the PWA has no lock screen card, so no web mirror.
