# Jacked: full parity audit, native iOS app vs PWA (REPORT ONLY)

Date 2026-11-29. Base: worktree ios-tf-20261118, branch ios-tf-carry = origin/ios-testflight e4829bc (already up to date, 0 commits behind) plus the earlier visual report commit.
Nothing in the app or the PWA was changed and nothing was pushed. Only this file was added.
PWA baseline: the worktree's jacked-pwa/index.html (10218 lines). NOT origin/main: origin/main does not have 9 PWA commits that exist on ios-testflight (see SY-2), so the branch copy is the PWA the iOS app was built to match.

How to read: each item is a decision (D001...). Severity: high = wrong data, lost data, broken core flow, or obvious on first look; med = a user notices; low = polish. Size: S under 1 h, M 1-4 h, L over 4 h.
Items tagged [E-x] come from ios/PARITY-VISUAL-AUDIT.md (written earlier today); they are carried here so this one list is complete. Their PWA/iOS wording is merged in one sentence there.

## Totals

Decision items: 87. Severity: high 7, med 37, low 40, unverified 3.
Features checked: 67 feature lines (section 9): same 48, different 3, missing 9, iOS-only 6, n/a 1, unverified 0.
Screens compared side by side with images: 19 (14 from the earlier round + Add Exercise, Reorder, Plate calculator, Routine editor (state mismatch, partial), Start Workout). Screens not compared: see V-7 and V-9.

## 0. What was actually run (honest coverage)

- Logic, same input data, Swift vs the PWA's own functions (existing ios/Tests/parity harnesses, Swift compiled and run on the Mac): merge 414/414 identical, badges 1712/1712, friends/leaderboards 300/300, finish summary 600/600, edit/delete workout 300/300, import 360/360, PR replay 300/300, metrics 300/300. Seven of the eight harnesses did NOT compile as shipped at HEAD (LG-2); I fixed the file lists in a scratch copy only (/tmp/jk-audit/tree2) to run them. The metrics one additionally needed a one-token fix to the PWA itself because of a PWA bug (LG-1); that fix is also scratch only. Harness fixtures are random plus the fixed clock-change cases; I did not add new edge fixtures beyond what they hold.
- Visuals: PWA in headless Chromium 393x852 at 3x, test account; iOS Debug build in the Mac iPhone 15 simulator driven by DevHooks. New iOS captures this round used scratch DEBUG hooks (plates, new routine editor, start sheet) in a COPY of ios/; the worktree was not touched. Images are evidence only and live in /tmp/jk-audit/shots (not in the repo).
- Performance: iOS numbers come from the app's own TAPBENCH and APPBENCH hooks on the simulator; PWA numbers from a Playwright script (/tmp/jk-audit/pwa-perf.mjs). A simulator on a Mac is not a phone and headless Chromium on a desktop is not Safari on a phone: treat the ratio as a hint, not a measurement.
- Functions: I listed the PWA's 593 named functions and 60+ localStorage keys, grepped each concept in ios/, read both sides of the ones that matter, and spot-checked PARITY.md rows (9, 10, 11, 17, 21, 23, 31, 44, 46, 47, 52, 63 plus the Single/Both and stale-workout rows). I did NOT audit all 254 'present' rows one by one, and did not run the simulator through taps (no cliclick on the Mac), so interaction flows are verified by code reading and harness outputs, not by tapping.
- Subagents were not used: the harness refused them on this lane, so all of it was done in one session.

## 1. Decision list (grouped by area)

### 1. Logic and data correctness

#### D001 [LG-1] PWA Metrics tab throws on open (PWA bug, not iOS)
- area: Logic / Metrics
- PWA: Metrics render calls exGroups(ex).includes('core') at jacked-pwa/index.html:7375, but exGroups returns a Set (index.html:2323-2338). The first non-core exercise in the window throws TypeError 'exGroups(...).includes is not a function' and the whole Metrics page (and Achievements/Recap reached from it) fails to render. Reproduced in headless Chromium with the test account, and again inside the parity harness. Introduced by 22d9066 (2026-11-28) on this branch only.
- iOS: Works: MetricsMath.swift:517 uses exGroups(ex).contains('core') on an array.
- severity: high
- proposed fix: Spread the Set: [...exGroups(ex)].includes('core') (one token). Add an e2e that opens Metrics with a non-core workout in the window.
- size: S
- risk: low: one expression, same result as iOS
- recommendation: DO FIRST, before this branch's PWA changes are merged or deployed to web users

#### D002 [LG-2] 7 of the 8 Swift-vs-JS parity harnesses no longer compile or run at HEAD
- area: Logic / test net
- PWA: n/a (tests). ios/Tests/parity/*-run.sh compare the PWA's real functions to the Swift port on random fixtures.
- iOS: As shipped, badges/metrics/friends/finish/histrepair/import/prreplay fail: SuggestMath.swift (now pulled in by MetricsMath.swift:517 exGroups) and Curated.swift are missing from every file list, and metrics-gen.mjs does not extract exGroups/CORE_MOVE/GLUTE_MOVE. Only the merge harness (run.sh) ran as shipped. With those added (scratch copy only) every harness passes (see Logic results).
- severity: med
- proposed fix: Add $src/Data/SuggestMath.swift and Curated.swift to each files=() list; add 'exGroups','CORE_MOVE','GLUTE_MOVE' to the names list in metrics-gen.mjs; run all harnesses in CI/pre-push so they cannot rot silently.
- size: S
- risk: low
- recommendation: DO: this is the safety net for every number the user sees

#### D003 [LG-3] Logic areas with no same-input harness (unverified)
- area: Logic / test net
- PWA: Pure functions that decide what the user sees: seedSets / setSuggestion / evaluateProgress (progressive overload), exSearchMatch / chipMatch / exRankCmp (Library order), calcPlates, awIsStale / autoFinishStale, fmtV / fmtPace / toDispDur / fmtHold, calcStreak (home streak tile), recapData weekly lines, autoNameWorkout, workoutDistance/pace.
- iOS: SuggestMath.swift, LibraryMath.swift, WorkoutLog.swift, HomeMath.swift port them. I read searchMatch, plates, stale thresholds and found them equal by code reading, but no output comparison exists for them.
- severity: med
- proposed fix: Extend the harness pattern (gen.mjs + Main.swift + compare.py) to these functions; 3-4 new harnesses.
- size: M
- risk: low
- recommendation: DO after LG-2; highest value: suggestions and Library order

#### D004 [LG-4] kg-lb factor and rounding duplicated at 13 sites on iOS
- area: Logic / units
- PWA: One place: toDisp/fromDisp/dW/lbN (index.html:1696-1704), factor 2.20462.
- iOS: 2.20462 literal in Backup.swift:58, BadgeMath.swift:58,87,147,158,193,267,528,532, ImportMath.swift:320, MetricsView.swift:273, ProfileSheet.swift:354,389,668, ActiveWorkoutView.swift:505, MainTabView.swift:180, WorkoutSheets.swift:411; rounding is a mix of jsRound and Swift .rounded() (identical for positive values, different for halves of negatives).
- severity: low
- proposed fix: One Units helper (toDisp/fromDisp/dW/lbN) used everywhere. No behaviour change today (all harness outputs identical).
- size: M
- risk: low (covered by harnesses)
- recommendation: Do when touching units next; not urgent

#### D005 [LG-5] Search flattening differs for accented letters
- area: Logic / Library search
- PWA: exSearchMatch strips everything outside a-z0-9 when building the 'pullup' style flat match (index.html:2563-2572).
- iOS: LibraryMath.swift:65-76 keeps any isLetter/isNumber character, so 'é' survives. Only matters for non-English custom exercise names.
- severity: low
- proposed fix: Filter to ASCII a-z0-9 to match, or leave and document.
- size: S
- risk: low
- recommendation: Skip / document as intentional

#### D006 [LG-6] Launch-time PR repair and enforcement is web-only
- area: Logic / PR records
- PWA: enforceDocumentedPRs (raise old estimate-based records to the heaviest real lift), enforcePRRepairs, enforcePRResets, repairBackExtBW, repairDipAdded, repairCardioHoldPRs run at launch and write corrections into the blob (PARITY rows 31, 52).
- iOS: Zero matches in ios/ for any of them. iOS honours the repair markers in merges (BackupMerge.swift:49-50,166-185) and has HistRepair for edit/delete (300/300 identical) but never rebuilds a stale record itself.
- severity: med
- proposed fix: Port the six functions (each is a pure pass over jk_hist/jk_prs) with a harness, or accept that iOS-only users keep an old record until the web app runs on that account.
- size: M
- risk: med: writes PR records into the shared blob
- recommendation: DECIDE: matters only for people who use iOS without ever opening the web app

#### D007 [LG-7] Bodyweight default when a workout starts before the library has loaded
- area: Logic / Active workout
- PWA: hydrateAWFromLib (index.html:1917, abcf99d) refills the open workout once the library arrives.
- iOS: ExerciseCatalog.swift:17 uses the phone cache; an open workout is never refilled (PARITY row 34). Only bites on first launch or empty cache.
- severity: low
- proposed fix: Refill the active workout's bodyweight flags when catalog.load() completes.
- size: S
- risk: low
- recommendation: Do in a polish pass

#### D008 [LG-8] Routine-update question infers switches instead of recording them
- area: Logic / Finish
- PWA: noteSwap records A to B switches as they happen (index.html:4447) and maybeUpdateRoutine (6115) lists them.
- iOS: ActiveWorkoutView.swift:732-748 pairs removed and added exercises in order; a remove+add that was not a swap can read as a switch.
- severity: low
- proposed fix: Record swaps in WorkoutSession.switchEx, like noteSwap.
- size: S
- risk: low
- recommendation: Do in a polish pass

#### D009 [LG-9] Hevy relabel pass not on iOS
- area: Logic / Import
- PWA: hevyRelabelPlan / relabelHevyImports (index.html:6025-6043) rename imported Hevy exercises to library ids, enabled per account.
- iOS: Not present. Since Hevy imports never count toward badges (decided 2026-11-16) the badge impact is nil; names stay as imported.
- severity: low
- proposed fix: None unless imported names look wrong in iOS history.
- size: S
- risk: low
- recommendation: Skip

#### D010 [LG-10] Library 'loaded' caption differs (earlier L-1 resolved: not a data bug)
- area: Logic / Library count
- PWA: Caption counts the exercise database only (643). allEx() including custom is 663 in the PWA (measured).
- iOS: iOS prints 663 (database + 20 custom), so both lists hold the same 663 exercises; only the caption differs.
- severity: low
- proposed fix: Print the same number in both (or drop the caption).
- size: S
- risk: low
- recommendation: Do in a polish pass; closes earlier item L-1

### 2. Sync, accounts and deploy

#### D011 [SY-1] Live workout shared between phone and watch is missing
- area: Sync / Live workout
- PWA: live_workouts record with Realtime plus a 5 s poll only when Realtime is down: set-by-set sync, 'Resume the workout from your watch?', 'Add this workout's sets to it?', finish-once across devices (first finish wins), 'finished on your watch' closes it here, heart-rate/calories line (index.html:3453-4017 live*, 3816 liveShowStats, 3950 liveClaimFinish, 3866 liveCloseRemote; PARITY rows 1-3, 60).
- iOS: Zero matches for live_workouts / realtime in ios/. The workout lives on the phone only (WorkoutSession.swift:3-6). A watch workout reaches the phone only as a finished history entry after sync.
- severity: high
- proposed fix: Build the live_workouts client (CAS write, Realtime subscribe, fold/merge, claim-finish) plus the watch pickup prompts. Needed as soon as the Apple Watch app ships alongside it; medium if the watch ships later.
- size: L
- risk: high: duplicate or lost workouts if finish-once is wrong; needs a two-device test
- recommendation: DECIDE: tie to the watch release date

#### D012 [SY-2] 9 PWA commits (7 content + 2 merges) live only on ios-testflight; web and iOS give different answers meanwhile
- area: Sync / Deploy
- PWA: origin/main jacked-pwa does not have: 3a9ac0e (Hevy imports never count toward badges, kg tier follows shown kg), 919ff2a (routine grouping by muscle), 742e04b (PR-Maxing calendar-day window), 8da3a50 (card gap), and the TestFlight sweeps 22d9066, e2f389f, 71fefd0 (7 content commits plus 2 merges in all). The live web app is origin/main.
- iOS: iOS has all of them (badge harness 1712/1712 identical against the branch PWA).
- severity: med
- proposed fix: Merge the PWA part of the branch to main only after LG-1 is fixed; until then web badges (Hevy counted) differ from iOS.
- size: S
- risk: med: LG-1 would ship to every web user
- recommendation: DECIDE with LG-1: fix then merge

#### D013 [SY-3] Opening an invite link (?add=user) does not prefill Add Friend
- area: Sync / Links
- PWA: handleInviteLink (index.html:8427) prefills a one-tap Add Friend. shareInvite/copyInvite create the link.
- iOS: No onOpenURL or universal link anywhere in ios/. Sending the link works; opening one lands in the web app (PARITY row 21).
- severity: med
- proposed fix: Associated-domains entitlement + apple-app-site-association file on the web host + onOpenURL to FriendsView prefill (hook already exists at FriendsView.swift:97).
- size: M
- risk: low; needs the web host file
- recommendation: DECIDE: worth it once the App Store build is public

#### D014 [SY-4] Login screen: no 'Restore from a backup file', no 'You're all set / Copy Username' step
- area: Sync / Auth
- PWA: ob0 has a Restore link (index.html:697, row 46); ob2 shows the username with Copy Username and Start Training (714-723, row 47).
- iOS: Neither in AuthView.swift. Import exists after sign-in; username is visible in Profile.
- severity: low
- proposed fix: Skip, or add the copy-username step.
- size: S
- risk: low
- recommendation: Skip / optional

#### D015 [SY-5] Account deletion exists only on iOS
- area: Sync / Auth
- PWA: No delete-account UI in the PWA (grep found none); a Supabase function jacked-delete-account exists in the branch.
- iOS: ProfileSheet 'Delete Account' flow (typed username confirm); the server call is a function not yet live per DevHooks comment.
- severity: low
- proposed fix: iOS-only and required by App Store 5.1.1(v). Add a web entry only if web users need it.
- size: S
- risk: low
- recommendation: iOS-only: keep; confirm the server function is deployed before submission

#### D016 [SY-6] Local-only keys: plate bar and unit are not in the cloud blob on iOS
- area: Sync / Storage
- PWA: collectBackup syncs every jk_* key (index.html:9602) including jk_plateBar, jk_plateUnit, jk_hideTrusted.
- iOS: iOS keeps plate bar/unit in UserDefaults (jk_plateUnit/jk_plateBar AppStorage, ActiveWorkoutView.swift:673) and jk_hideTrusted locally; the raw blob preserves unknown keys, so nothing is lost.
- severity: low
- proposed fix: Move to the blob if cross-device sync of these matters; otherwise leave.
- size: S
- risk: low
- recommendation: Skip

#### D017 [SY-8] Own profile via Friends renders a placeholder (earlier note)
- area: Sync / Friends
- PWA: Viewing yourself shows your real stats (28 workouts / 50.4K).
- iOS: DevHooks OPEN=friend:me showed 'You (You)', @you, all zeros (previous round). Likely hook-only because self is not in the friends list; a real own-profile path was not found in the code.
- severity: med
- proposed fix: Confirm whether any real UI reaches the self profile; if yes load from published stats.
- size: S
- risk: low
- recommendation: DECIDE after a 10-minute check

### 3. Platform features (gold look, tier chip, notifications, accessibility, haptics, animation)

#### D018 [PL-1] The gold 'while you hold Jacked' appearance is missing
- area: Platform / Gold look
- PWA: Shimmering gold titles, gold dot, pulsing edge glow, gold card outlines, gold tab pill; keyframes jhSweep, jhTxt, jGlow, ptSweep (index.html:7, 225-254; PARITY rows 11, 59).
- iOS: Page header dot always teal (MainTabView.swift:166-182), NavCapsule has no gold state, Jacked banner is a plain gold outline (AchievementsView.swift:122-129).
- severity: med
- proposed fix: Add a gold theme flag to Theme/NavCapsule/PageHeader/cards, with a Reduce Motion fallback.
- size: M
- risk: low
- recommendation: DECIDE: it is the reward for the top badge, so users notice its absence

#### D019 [PL-2] Live tier chip (Bronze/Silver/Gold) mid-workout and its 'Nice!' popup is missing
- area: Platform / Active workout
- PWA: mTierBadge (index.html:4255-4288) shows the tier chip on an exercise; tap opens metricBadgeInfo naming the exact number that crossed the line.
- iOS: ActiveWorkoutView.swift:247-262 builds PR / Go up / Lighter only; tier helpers exist in BadgeMath.swift:144-173 and are used by the badge pages only.
- severity: med
- proposed fix: Show the chip from tierOfLive in the exercise header; reuse the badge detail sheet for the tap.
- size: M
- risk: low
- recommendation: DO: pure presentation on logic that already matches

#### D020 [PL-3] No alert when a rest ends while the app is in the background
- area: Platform / Notifications
- PWA: None either (a PWA cannot). Rest end buzz only if the app is open (restTick, index.html:6336).
- iOS: Live Activity counts down on the lock screen (RestLiveActivity.swift) but no local notification, sound or haptic fires at zero; UserNotifications is not used anywhere.
- severity: low
- proposed fix: iOS-only improvement: schedule a UNNotificationRequest for restEndsAt and cancel on skip/adjust.
- size: S
- risk: low
- recommendation: DECIDE: nice-to-have

#### D021 [PL-4] Screen can auto-lock during a workout on both
- area: Platform / Screen
- PWA: No wake lock (Screen Wake Lock API not used).
- iOS: isIdleTimerDisabled never set.
- severity: low
- proposed fix: iOS-only: UIApplication.shared.isIdleTimerDisabled = true while a workout is open.
- size: S
- risk: low
- recommendation: DECIDE: easy win

#### D022 [PL-5] Reduce Motion and Dynamic Type are not honoured on iOS
- area: Platform / Accessibility
- PWA: prefers-reduced-motion disables the page fade and gold animation (index.html:254, 556).
- iOS: No accessibilityReduceMotion or dynamicTypeSize use anywhere; 24 accessibility labels on iOS versus 32 aria-labels on the PWA. Fixed font sizes throughout (Theme.body(n)).
- severity: low
- proposed fix: Read the environment value in the animated pieces; use relative fonts for body text.
- size: M
- risk: low-med: layouts are tuned to fixed sizes
- recommendation: DECIDE: App Store review does not require it

#### D023 [PL-6] Haptics: core set same, iOS adds more, the PWA does nothing on iPhone
- area: Platform / Haptics
- PWA: haptic() (index.html:2173) light/medium/heavy/success on tab switch, set check (medium when done, light when undone), single toggle, plate add, rest end success, recap open, 8 call sites. On iPhone Safari it is a no-op (navigator.vibrate unsupported) unless Capacitor wraps it.
- iOS: Haptics.swift: tab switch (MainTabView.swift:353), set check medium/light (ActiveWorkoutView.swift:463), rest end success (616), PR success (989), plates (853) plus Add Set, Remove, Cancel, Discard, Cable/Single, resume bar. Warm-up generators on appear.
- severity: low
- proposed fix: None. Same feel on the core taps; iOS is a superset.
- size: -
- risk: -
- recommendation: Same / iOS-only extras: keep

#### D024 [PL-7] Page transition and tab-switch animation differ
- area: Platform / Animation
- PWA: Each page fades in 0.22 s (pageIn, index.html:555); nav indicator slides (#navInd).
- iOS: Nav pill springs (MainTabView.swift:353, response 0.34 damping 0.82); page content swaps with no fade (14 withAnimation/transition sites in all of ios/). Not verifiable from stills.
- severity: low
- proposed fix: Optional 0.22 s fade on tab content.
- size: S
- risk: low
- recommendation: Skip / polish

### 4. Performance and tap latency

#### D025 [PF-1] Set check: handler is instant, but tap-to-last-render is about 5x slower on iOS simulator than PWA
- area: Performance / Tap latency
- PWA: togSet sync handler median 6.8 ms (max 8.3); tap to next paint median 16.4 ms (max 32.2) over 24 taps on a 6 x 4 workout, headless Chromium emulating 393x852, no CPU throttle, desktop CPU.
- iOS: TAPBENCH (MainTabView.swift:397): toggle() median 0.9 ms (max 1.3); tap-to-last-render median 86.3 ms, max 119.1 ms over 24 taps, 29 history workouts, iPhone 15 simulator on a Mac. Device numbers not measured.
- severity: med
- proposed fix: Re-run TAPBENCH on a real iPhone before acting; if it holds, the render after toggle (PR line, suggestion, rest bar, Live Activity) is the cost, not the handler.
- size: M
- risk: low
- recommendation: DECIDE after a device measurement

#### D026 [PF-2] Tab switches 200-490 ms to last render and launch main-thread stalls up to 476 ms on the simulator
- area: Performance / Tab switch and launch
- PWA: sp() tab switch: routines 7.8 ms sync / 22 ms to paint, library 16 / 33, friends 0.3 / 24, home 16 / 33 (metrics could not be timed: LG-1). Library render 5.9 ms for 663 exercises. Sign-in to history loaded 1.37 s.
- iOS: APPBENCH (MainTabView.swift:441): launch stalls 119, 306, 413, 476 ms runloop turns; idle main-queue latency p95 171 ms, max 483 ms; tab switch tap-to-last-render routines 232 ms, library 204 ms, friends 324-491 ms (metrics and home: no render recorded). Simulator on a Mac, not a device.
- severity: med
- proposed fix: Profile on device with the hang watchdog (JACKED_DEV_HANG=1); Friends and the launch turn are the suspects (the APPBENCH bodies counts show Metrics re-evaluated alongside Friends on that switch; not diagnosed further).
- size: M
- risk: low
- recommendation: DECIDE after a device run

### 5. Screen functions (routines, library, metrics, friends, global)

#### D027 [FN-1] Routine editor's exercise picker: no multi-select, no muscle chips, no create
- area: Routines / Editor
- PWA: Muscle chips, tick several then 'Add Selected' bar, X with ticked exercises asks Add / Discard, '+ Create new exercise' (index.html:3325 renderAEList, 3393 updateMSBar, 3410 closeAE, 3420 confirmAESelection; PARITY row 23).
- iOS: ExercisePickerSheet (RoutinesView.swift:~516-544): search only, one exercise per open, closes on pick; a chip state var exists but nothing renders it. No create button.
- severity: med
- proposed fix: Reuse the workout Add Exercise picker (it already has chips, Used-before, Create) with a multi-select mode.
- size: M
- risk: low
- recommendation: DO: building a routine is slow without it

#### D028 [FN-2] Grip / variant picker when creating an exercise is missing
- area: Library / Create exercise
- PWA: gripOptionsFor / renderGripOptions (index.html:2939) append Close Grip, Incline etc. to the name.
- iOS: LibraryView.swift:385 comment says not built (row 44).
- severity: low
- proposed fix: Port the option table.
- size: S
- risk: low
- recommendation: Skip / optional

#### D029 [FN-3] 'How it's scored' popup is incomplete
- area: Metrics / Muscle map
- PWA: muscleMapInfo (index.html:7397) includes the tier to Strength Level mapping and the 'before age adjustment' note.
- iOS: MetricsView.swift:368-407 lacks both (row 51).
- severity: low
- proposed fix: Add the two paragraphs.
- size: S
- risk: low
- recommendation: Do in a polish pass

#### D030 [FN-4] Monthly recap fits one screen on the PWA, scrolls on iOS
- area: Metrics / Recap
- PWA: d7a7ef5/f391ee5/b8f67ec make recap fit 360x640 without scrolling.
- iOS: MetricsView.swift:485 scrolling sheet (row 50).
- severity: low
- proposed fix: Compact layout or leave scrolling (more native).
- size: S
- risk: low
- recommendation: Skip / intentional

#### D031 [FN-5] Library search box and muscle chips are not pinned while scrolling
- area: Library / Pinned controls
- PWA: Sticky sub header .sticky-sub (index.html:110/113).
- iOS: Title row is pinned on every tab (MainTabView pinnedPageHeader); search + chips scroll away (row 32).
- severity: low
- proposed fix: Move SearchBox + chip row into the pinned inset on Library.
- size: S
- risk: low
- recommendation: Do in a polish pass

#### D032 [FN-6] Leaderboard chip icon keeps text colour when selected
- area: Friends / Chips
- PWA: Selected chip icon takes its own colour (indigo for Sessions etc.; 5306853).
- iOS: FriendsView.swift:301 icon takes the text colour (row 58; matches earlier D-2).
- severity: low
- proposed fix: Per-metric icon colour.
- size: S
- risk: low
- recommendation: Polish pass

#### D033 [FN-7] Some system icons and 'Close'/'Cancel' wording remain
- area: Global / Icons and close buttons
- PWA: Tabler line icons everywhere; one centred X closes every popup (130db44).
- iOS: A few SF Symbols remain (plus, return arrow, search clear, units check, ellipsis); Exercise info and pickers say 'Close', editors 'Cancel' (rows 56, 57).
- severity: low
- proposed fix: Swap to JIcon set; one close-button component (same as earlier H-2/D-4).
- size: M
- risk: low
- recommendation: Polish pass

#### D034 [FN-8] Rest timer bar shows only on the workout screen
- area: Active workout / Rest bar
- PWA: #restBar floats over every page while resting (index.html:6351 restTick; row 64).
- iOS: RestBar is inside the workout view (ActiveWorkoutView.swift:595); the Live Activity covers the lock screen; the return-to-workout bar is shown on other tabs (MainTabView.swift:37) but not the rest countdown.
- severity: low
- proposed fix: Show the countdown on the return bar.
- size: S
- risk: low
- recommendation: DECIDE (cheap)

### 6. Visual, new this round (screens captured on both sides)

#### D035 [V-1] Chrome differs: Close text button vs round X, full-height vs partial sheet, create button style
- area: Visual / Add Exercise picker
- PWA: Sheet from the bottom (about 85% height), title left, round X, search, muscle chips, outlined '+ Create new exercise' (teal text, small). The shot was taken before the list loaded, so PWA row styling is unverified.
- iOS: Full-height sheet under the status bar, outlined 'Close' pill, search, chips (faded at the right edge), a tinted filled 'Create new exercise' card, 'Used before' section with thumbnail cards.
- severity: low
- proposed fix: Round X to match the shared close pattern (see FN-7); decide whether the filled create card stays.
- size: S
- risk: low
- recommendation: Polish pass

#### D036 [V-2] Reorder sheet is a bare list
- area: Visual / Reorder exercises (workout)
- PWA: Half-height sheet 'Reorder Exercises', X, helper text 'Drag the grip to set the order...', numbered rows with a 6-dot grip, full-width glossy Done.
- iOS: Full-height sheet titled 'Reorder', Done pill top right, unnumbered rows with a 3-line grip, no helper text; bottom 80% empty.
- severity: med
- proposed fix: Number the rows, add the helper line, grip dots, medium detent, bottom Done (reuse the Routine order sheet look).
- size: S
- risk: low
- recommendation: Do in the sheet-chrome pass

#### D037 [V-3] Plate calculator layout and styling differ
- area: Visual / Plate calculator
- PWA: Compact centred card, title left + X, 'BAR (LB)' label above a pre-filled 45, plate buttons outlined with teal numbers in a 4+2 grid, bar graphic below the plates, then big total, Undo / Clear.
- iOS: Full-height sheet, uppercase centred title, no X, 'Bar (lb)' with an EMPTY field showing a grey placeholder 45, plate buttons filled teal tint, bar graphic above the plates, Undo has a back-arrow icon.
- severity: med
- proposed fix: Pre-fill the bar, outlined plate buttons, order plates then graphic, title left, X, card detent.
- size: S
- risk: low
- recommendation: Do in the sheet-chrome pass

#### D038 [V-4] Routine editor form pattern differs
- area: Visual / Routine editor
- PWA: Edit Routine: label above each input (ROUTINE NAME, DESCRIPTION, SECTION), 'EXERCISES' heading in the heading font, each exercise a card with thumbnail and four labelled buttons (Up, Down, Replace, Delete in red).
- iOS: New Routine (empty state; the PWA reference was an existing routine, so exercise cards could not be compared): placeholder-only inputs without labels, Section as a system-style menu row ('Auto-suggest from exercises' with up/down chevron), 'Add Exercises' row, Cancel + Save pills.
- severity: med
- proposed fix: Labels above inputs, same Section field, exercise cards with the four buttons. Re-shoot iOS with an existing routine to finish the comparison.
- size: M
- risk: low
- recommendation: Do in the sheet-chrome pass

#### D039 [V-5] Start sheet: CTA and heading style
- area: Visual / Start Workout sheet
- PWA: Sheet with title left + X, outlined 'Empty Workout' with a bolt icon, 'CHOOSE ROUTINE' heading. Its routine list was empty in the PWA shot.
- iOS: Medium sheet, centred title, no X, big glossy teal '+ Empty Workout', 'FROM A ROUTINE' heading, routine cards with first exercises as chips and a play arrow.
- severity: low
- proposed fix: Decide if the glossy CTA stays (it is the one primary action); add the X.
- size: S
- risk: low
- recommendation: DECIDE (arguably better on iOS)

#### D040 [V-6] System action sheet for 'Resume your unfinished workout?' (seen again on Routines and Start)
- area: Visual / Native alert over custom UI
- PWA: showConfirm: custom dark confirm with app buttons.
- iOS: iOS-native translucent action sheet with blue/red system text, shown over the Routines tab; blocks the whole UI until answered (MainTabView.swift:60-80). Same as earlier D-5.
- severity: med
- proposed fix: Custom confirm sheet matching showConfirm.
- size: S
- risk: low
- recommendation: DO with D-5

#### D041 [V-7] Active-workout scrolled state and the sticky mini stat bar were not captured (third round running)
- area: Visual / Scrolled states not verifiable
- PWA: Header and stats pill stick under the page header; mini stat line appears (index.html:9946 _wMiniSync).
- iOS: DEBUG SCROLL hook does not move the workout sheet (shot unchanged at the top). PARITY row 25 says built and 'unverified on device'.
- severity: med
- proposed fix: Fix the DEBUG scroll hook (scroll the sheet's ScrollViewProxy) or verify by hand on a device.
- size: S
- risk: low
- recommendation: DO: closes an open verification gap

#### D042 [V-8] Sign-in copy differs slightly; PWA screen not captured
- area: Visual / Sign-in
- PWA: 'Log in' title, description 'Enter your username or email and password to load that account and all of its workouts onto this device.', button 'Log in & load my data', note 'This replaces any data currently on this device.', links 'Create one', 'Restore from a backup file' (index.html:680-690).
- iOS: Same title, fields and placeholders; description 'to sign in to your account', button 'Log in' / 'Logging in...', 'Sign up' switch line (AuthView.swift:56-90). iOS wording is correct for a cloud-first app. Visual layout not compared (no PWA capture).
- severity: low
- proposed fix: None for the copy. Capture the PWA sign-in once for a visual check.
- size: S
- risk: low
- recommendation: Skip (intentional)

#### D043 [V-9] Screens with no side-by-side this round
- area: Visual / Not compared at all
- PWA: Gym years, friend badges, Routines section reorder, Metrics card detail sheets, empty states (new account), Preferences section, library detail variants (custom exercise).
- iOS: Hooks exist for some (SECTION=order, OPEN=badge/gymyears); iOS shot of the routines section order sheet was captured but there is no PWA reference for it. No cliclick on the Mac, so nothing can be tapped.
- severity: low
- proposed fix: Capture pairs when someone is at the Mac, or add DevHooks for the rest.
- size: M
- risk: low
- recommendation: DECIDE

### 7. Visual, carried from PARITY-VISUAL-AUDIT.md (same-day earlier round; ids prefixed E-)

#### D044 [E-A-1] PWA is a full page under a sticky header with the nav still visible; i...
- area: Active workout / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): PWA is a full page under a sticky header with the nav still visible; iOS is a modal sheet with grabber, X, centred title, `+/-` and text "Finish". Looks like a different app mid-workout.
- severity: high
- proposed fix: Present as fullScreenCover (no grabber/rounded top), header = small caps "QUICK WORKOUT" over a 32pt glowing teal timer on the left, outlined Cancel + solid Finish pill on the right, as .ph/.wh.
- size: M
- risk: low-med
- recommendation: DO: first-look difference

#### D045 [E-A-2] Exercise name: PWA teal, heading font (Barlow), with a glow; iOS white...
- area: Active workout / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Exercise name: PWA teal, heading font (Barlow), with a glow; iOS white DM Sans semibold.
- severity: high
- proposed fix: Use Theme.heading(20) in Theme.accent for the set-card title.
- size: S
- risk: low
- recommendation: DO: first-look difference

#### D046 [E-A-3] Set rows: PWA done sets have green-bordered, green-tinted weight/reps...
- area: Active workout / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Set rows: PWA done sets have green-bordered, green-tinted weight/reps boxes and a dim green check, rows separated by hairlines; iOS tints the whole row, leaves the boxes dark and uses a solid teal check button.
- severity: high
- proposed fix: Done state = Theme.green fill .12 + 1px green border on the two boxes, green check box, hairline between rows, no row tint.
- size: M
- risk: low-med
- recommendation: DO: first-look difference

#### D047 [E-A-4] Rest bar: PWA floating bordered pill above the nav (REST, outlined -15...
- area: Active workout / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Rest bar: PWA floating bordered pill above the nav (REST, outlined -15/+15, big teal time, solid teal Skip pill); iOS is a flat full-width bottom strip, text-only -15/+15/Skip, no pill, no border.
- severity: high
- proposed fix: Rebuild RestBar as the PWA .rsb capsule: bg2, 1px border, radius 18, GhostButton -15/+15, AccentButton Skip.
- size: M
- risk: low-med
- recommendation: DO: first-look difference

#### D048 [E-A-5] Card action row: PWA has 4 bordered icon buttons (reorder, link, swap...
- area: Active workout / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Card action row: PWA has 4 bordered icon buttons (reorder, link, swap, red delete); iOS has link + an ellipsis menu.
- severity: med
- proposed fix: Match, or document as intentional (menu is the iOS idiom) in PARITY.md.
- size: M
- risk: low-med
- recommendation: DO in the shared-component passes

#### D049 [E-A-6] Stats: PWA is a pill (5.2K LB LIFTED / 5 SETS DONE) that collapses to...
- area: Active workout / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Stats: PWA is a pill (5.2K LB LIFTED / 5 SETS DONE) that collapses to one sticky line under the header on scroll; iOS is a normal card with a divider that scrolls away.
- severity: med
- proposed fix: Pin a compact one-line variant when scrolled (matches the sticky .wstats).
- size: M
- risk: low-med
- recommendation: DO in the shared-component passes

#### D050 [E-A-7] PR badge sits at the right under the buttons in the PWA, on its own le...
- area: Active workout / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): PR badge sits at the right under the buttons in the PWA, on its own left row in iOS.
- severity: low
- proposed fix: Move into the header trailing column.
- size: S
- risk: low
- recommendation: Polish pass

#### D051 [E-A-8] "+ Add Set" / "- Set" taller and larger text (about 18pt) than the PWA...
- area: Active workout / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): "+ Add Set" / "- Set" taller and larger text (about 18pt) than the PWA (14-15pt).
- severity: low
- proposed fix: Use OutlinedButtonStyle metrics (14pt, padding 11).
- size: S
- risk: low
- recommendation: Polish pass

#### D052 [E-A-9] Not captured: "+ Add Exercise" / "Plates" buttons at the end of the li...
- area: Active workout / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Not captured: "+ Add Exercise" / "Plates" buttons at the end of the list.
- severity: unverified
- proposed fix: Re-check after the scroll hook is fixed.
- size: S
- risk: low
- recommendation: Re-shoot, then decide

#### D053 [E-P-1] PWA is stacked labels + inputs with a folder-style Profile/Body Metric...
- area: Profile / Settings / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): PWA is stacked labels + inputs with a folder-style Profile/Body Metrics tab and a Preferences card; iOS is an iOS-Settings style grouped list with right-aligned values (plus rows the PWA lacks: Share username, Email, Auto rest).
- severity: high
- proposed fix: Decide: keep (add to PARITY.md as intentional) or rebuild with the PWA label-above-input pattern.
- size: L
- risk: med
- recommendation: DO: first-look difference

#### D054 [E-P-2] Units: PWA segmented teal control; iOS two outlined chips with a check...
- area: Profile / Settings / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Units: PWA segmented teal control; iOS two outlined chips with a check.
- severity: med
- proposed fix: Reuse the segmented control (already used on Friends This Month/All Time).
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D055 [E-P-3] Tabs: PWA folder tabs with teal top edge; iOS filled segmented pill
- area: Profile / Settings / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Tabs: PWA folder tabs with teal top edge; iOS filled segmented pill.
- severity: med
- proposed fix: Shared tab component.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D056 [E-W-1] No blurred backdrop: PWA blurs and darkens the page behind every modal...
- area: Workout detail / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): No blurred backdrop: PWA blurs and darkens the page behind every modal; iOS dims only, so the calendar and JACKED title show clearly through.
- severity: med
- proposed fix: Add a blur (UIVisualEffectView/.presentationBackground with material) to sheetChrome, one place.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D057 [E-W-2] Stat tiles: PWA left-aligned teal numbers with UPPERCASE small labels...
- area: Workout detail / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Stat tiles: PWA left-aligned teal numbers with UPPERCASE small labels in a dark gradient tile; iOS centred white numbers with sentence-case labels.
- severity: med
- proposed fix: Shared StatTile (left, teal, caps, Theme.well). Same fix as Finish F-2.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D058 [E-W-3] Exercise names white DM Sans in iOS, teal Barlow in the PWA
- area: Workout detail / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Exercise names white DM Sans in iOS, teal Barlow in the PWA.
- severity: med
- proposed fix: Same heading style as A-2.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D059 [E-W-4] Actions: PWA has full-width "Edit Workout" (teal) and outlined "Save a...
- area: Workout detail / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Actions: PWA has full-width "Edit Workout" (teal) and outlined "Save as Routine" at the bottom; iOS puts "Save as Routine" as a teal text link in the header, Edit Workout not visible without scrolling.
- severity: med
- proposed fix: Move to bottom buttons.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D060 [E-W-5] Set text "195lb x 5 reps" vs "195 lb x 5"; date under the title left-a...
- area: Workout detail / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Set text "195lb x 5 reps" vs "195 lb x 5"; date under the title left-aligned vs centred.
- severity: low
- proposed fix: Match strings and alignment.
- size: S
- risk: low
- recommendation: Polish pass

#### D061 [E-F-2] Same stat-tile alignment/colour as W-2 (white centred vs teal left cap...
- area: Finish summary / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Same stat-tile alignment/colour as W-2 (white centred vs teal left caps); gold PR count is left in the PWA, centred in iOS.
- severity: med
- proposed fix: Shared StatTile.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D062 [E-F-3] PWA is a floating centred card (all corners rounded, bottom buttons Sa...
- area: Finish summary / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): PWA is a floating centred card (all corners rounded, bottom buttons Save as routine + Done); iOS is a full-height bottom sheet and adds Share workout.
- severity: med
- proposed fix: Presentation detents; keep Share as an iOS addition, list in PARITY.md.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D063 [E-F-4] Time shows 00:01 (iOS) vs 0:42 (PWA) format
- area: Finish summary / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Time shows 00:01 (iOS) vs 0:42 (PWA) format.
- severity: low
- proposed fix: Drop the leading zero for under an hour.
- size: S
- risk: low
- recommendation: Polish pass

#### D064 [E-H-1] Suggested today: row titles about 12% smaller, Start buttons smaller (...
- area: Home / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Suggested today: row titles about 12% smaller, Start buttons smaller (about 87 vs 93 px wide, 43 vs 48 tall at the same scale).
- severity: med
- proposed fix: Row title 20pt, SmallAccent vertical 8.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D065 [E-H-2] Close X on the card: PWA outlined rounded-square 28pt; iOS plain fille...
- area: Home / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Close X on the card: PWA outlined rounded-square 28pt; iOS plain filled circle with no border. (Same on Routines Trusted Programs, bare x on Metrics cards.)
- severity: med
- proposed fix: One CardCloseButton component.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D066 [E-H-3] Calendar month arrows: iOS buttons larger with bigger chevrons
- area: Home / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Calendar month arrows: iOS buttons larger with bigger chevrons.
- severity: low
- proposed fix: Shrink to the PWA 30pt tile.
- size: S
- risk: low
- recommendation: Polish pass

#### D067 [E-R-1] Trusted Programs card about 25% taller (more internal padding, bigger...
- area: Routines / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Trusted Programs card about 25% taller (more internal padding, bigger program cards).
- severity: low
- proposed fix: Card pad 14, gap 8.
- size: S
- risk: low
- recommendation: Polish pass

#### D068 [E-R-2] Section rows (Chest, Legs): iOS divider is brighter/thicker and chevro...
- area: Routines / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Section rows (Chest, Legs): iOS divider is brighter/thicker and chevrons smaller than PWA.
- severity: low
- proposed fix: Use Theme.hairline 1px.
- size: S
- risk: low
- recommendation: Polish pass

#### D069 [E-L-1] Catalogue count differs: "663 loaded" (iOS) vs "643 loaded" (PWA). Dif...
- area: Library / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Catalogue count differs: "663 loaded" (iOS) vs "643 loaded" (PWA). Different exercise sets on the same account.
- severity: med
- proposed fix: Check which side is stale; not a styling issue.
- size: M
- risk: low-med
- recommendation: DO in the shared-component passes

#### D070 [E-L-2] "N loaded check" caption larger and lighter in iOS
- area: Library / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): "N loaded check" caption larger and lighter in iOS.
- severity: low
- proposed fix: 12pt muted.
- size: S
- risk: low
- recommendation: Polish pass

#### D071 [E-L-3] Meta line truncates ("Weight+Re...") in iOS where the PWA wraps the su...
- area: Library / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Meta line truncates ("Weight+Re...") in iOS where the PWA wraps the suggested-weight text below.
- severity: low
- proposed fix: Let the suggested text take its own line, as the PWA.
- size: S
- risk: low
- recommendation: Polish pass

#### D072 [E-X-1] PWA is a half-height bottom sheet; iOS is full-height with a mostly em...
- area: Library detail / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): PWA is a half-height bottom sheet; iOS is full-height with a mostly empty page.
- severity: med
- proposed fix: Medium detent.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D073 [E-X-2] Close is an outlined text "Close" in iOS, a round X in the PWA; Favori...
- area: Library detail / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Close is an outlined text "Close" in iOS, a round X in the PWA; Favorite and Edit sit side by side in the PWA, Favorite full-width in iOS (Edit is in the menu).
- severity: low
- proposed fix: Round X; two-up buttons.
- size: S
- risk: low
- recommendation: Polish pass

#### D074 [E-D-1] Leaderboard row: "(You)" sits inline and truncates the name ("iOS Dev...
- area: Friends / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Leaderboard row: "(You)" sits inline and truncates the name ("iOS Dev Te... (You)"); the PWA stacks (You) on its own line so the name is whole.
- severity: med
- proposed fix: Stack the tag under the name.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D075 [E-D-2] Metric chips (Weight, PRs...) smaller in iOS (text about 16 vs 18, ico...
- area: Friends / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Metric chips (Weight, PRs...) smaller in iOS (text about 16 vs 18, icons smaller); active Weight chip icon is dark, PWA's is blue.
- severity: med
- proposed fix: Chip 14pt text, 18pt icon.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D076 [E-D-3] Medal icons in the rank column smaller in iOS
- area: Friends / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Medal icons in the rank column smaller in iOS.
- severity: low
- proposed fix: 22pt.
- size: S
- risk: low
- recommendation: Polish pass

#### D077 [E-D-4] Close-buddy star: PWA outlined square button, iOS filled grey tile
- area: Friends / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Close-buddy star: PWA outlined square button, iOS filled grey tile.
- severity: low
- proposed fix: CardCloseButton family (H-2).
- size: S
- risk: low
- recommendation: Polish pass

#### D078 [E-D-5] Native iOS action sheet for "Resume your unfinished workout?" (grey sy...
- area: Friends / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Native iOS action sheet for "Resume your unfinished workout?" (grey system blur, blue/red text).
- severity: med
- proposed fix: Custom confirm sheet matching showConfirm.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D079 [E-FP-1] Day streak / Badges tiles: iOS orange/gold numbers with the icon top-r...
- area: Friend profile / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Day streak / Badges tiles: iOS orange/gold numbers with the icon top-right; PWA teal numbers with icon left of the number.
- severity: low
- proposed fix: Match.
- size: S
- risk: low
- recommendation: Polish pass

#### D080 [E-FP-2] iOS "Recent workouts" heading vs PWA "Workouts - last 30 days" (copy)...
- area: Friend profile / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): iOS "Recent workouts" heading vs PWA "Workouts - last 30 days" (copy), not comparable beyond that.
- severity: unverified
- proposed fix: Re-shoot with the pal profile once the Resume dialog is cleared (hook CANCEL=1 first).
- size: S
- risk: low
- recommendation: Re-shoot, then decide

#### D081 [E-M-1] Achievements: current tier number highlight is teal in the PWA ("9 / 1...
- area: Achievements and Metrics / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Achievements: current tier number highlight is teal in the PWA ("9 / 14 / 19", "8:50"), orange in iOS.
- severity: med
- proposed fix: Theme.accent.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D082 [E-M-2] JACKED banner: PWA grey 2px border, all caps; iOS gold-tinted border...
- area: Achievements and Metrics / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): JACKED banner: PWA grey 2px border, all caps; iOS gold-tinted border, "Jacked".
- severity: med
- proposed fix: Match locked state.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D083 [E-M-3] Metrics Achievements card: PWA "BADGES EARNED 3 / 13" small muted caps...
- area: Achievements and Metrics / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Metrics Achievements card: PWA "BADGES EARNED 3 / 13" small muted caps; iOS "Badges earned" white with a big teal "3 / 13".
- severity: med
- proposed fix: Match.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D084 [E-M-4] Row spacing/wrapping: iOS rows taller and wrap descriptions ("8:50 / 7...
- area: Achievements and Metrics / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Row spacing/wrapping: iOS rows taller and wrap descriptions ("8:50 / 7:50 / 6:50"), Locked pills nearly invisible.
- severity: low
- proposed fix: Reduce icon column, raise Locked pill contrast.
- size: S
- risk: low
- recommendation: Polish pass

#### D085 [E-M-5] Recap: PWA full page with X and bordered tiles; iOS sheet, no X, borde...
- area: Achievements and Metrics / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Recap: PWA full page with X and bordered tiles; iOS sheet, no X, borderless tiles.
- severity: low
- proposed fix: Add close X, tile border.
- size: S
- risk: low
- recommendation: Polish pass

#### D086 [E-G-1] Nav capsule: PWA is frosted (blur 20 + saturate 1.5, content colour bl...
- area: Global chrome / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Nav capsule: PWA is frosted (blur 20 + saturate 1.5, content colour bleeds through) with a 1px lighter border; iOS is a flatter grey translucent. Active pill: PWA brighter teal tint with a 1px teal border and a glowing icon; iOS dimmer, no border, no glow.
- severity: med
- proposed fix: Material + saturation overlay; indicator stroke teal .28, shadow on the icon.
- size: S
- risk: low
- recommendation: DO in the shared-component passes

#### D087 [E-G-3] Page transition: PWA fades pages in (.22s); not verifiable from stills...
- area: Global chrome / earlier visual audit
- difference (PWA first, then iOS, as written in the earlier audit): Page transition: PWA fades pages in (.22s); not verifiable from stills.
- severity: unverified
- proposed fix: Verify on device.
- size: -
- risk: low
- recommendation: Re-shoot, then decide


## 7. Performance and tap latency (numbers)

Method and caveats are in section 0. All iOS figures: iPhone 15 simulator, Debug build, test account with 29 workouts. All PWA figures: headless Chromium, mobile emulation 393x852, same account, no throttling.

- Set check (24 taps, 6 exercises x 4 sets): iOS handler median 0.9 ms (max 1.3); tap to last render median 86.3 ms (max 119.1). PWA handler median 6.8 ms (max 8.3); tap to paint median 16.4 ms (max 32.2).
- Tab switch to render: iOS routines 232 ms, library 204 ms, friends 324 to 491 ms (home/metrics recorded no render). PWA routines 22 ms, library 33, friends 24, home 33; Metrics threw (LG-1).
- Launch and idle on iOS: main-thread turns of 119, 306, 413 and 476 ms in the first seconds, then 332 ms; idle main-queue latency p95 171 ms, max 483 ms (n=306).
- PWA: Library render of 663 exercises 5.9 ms; sign-in to history present 1.37 s (network).
- Observations: the iOS handler is faster than the PWA's; the time is in what re-renders after (rest bar, PR line, Live Activity request, Friends body also rebuilds Metrics, bodies counts in the APPBENCH log). Tap-to-render under 100 ms on the simulator is not alarming; the launch stalls are the item to look at on a device. These are PF-1 and PF-2.


## 8. Logic results, same input data

- Merge (mergeBackup, every jk_ key): 414 cases, 414 identical (PWA main-branch copy also 414/414).
- Badges (computeBadges, tiers, ladders, streaks, Hevy exclusion): 1712 random accounts incl. clock-change fixtures, TZ America/Denver: 0 mismatches.
- Metrics cards (volume, strength, muscle map, recaps): 300 accounts: 0 mismatches, run with the one-token PWA fix from LG-1 in the scratch copy.
- Friends/leaderboards: 300 accounts: 0 mismatches. Finish summary: 600 workouts: 0. Edit/Delete workout: 300: 0. Import (Hevy CSV, JSON backups, unit prompts): 360: 0. PR replay: 300 histories: 0.
- Not run (no harness): see LG-3. Badges were not re-run in a second time zone (the script supports it: TZ=Europe/London).

## 9. Feature inventory (PWA to iOS)

Format: area | feature | status | evidence or item id

- Workout | Start empty / from routine / from Suggested today / copy friend's workout | same | WorkoutSession.swift, SuggestCard.swift, FriendProfileView.swift:153
- Workout | Set entry: weight/reps boxes, tap-to-clear with grey hint restored | same | ActiveWorkoutView.swift:416-450 (PARITY row 5)
- Workout | Check a set: adopts greyed suggestion, starts rest if auto rest on | same | WorkoutSession.swift:306-319 vs togSet
- Workout | Add set / remove set / remove exercise / duplicate-exercise refusal | same | WorkoutSession.swift:183
- Workout | Per-set types (warm-up/drop/failure) | same (none on either side; 'Warm-up' is only an exercise category, index.html:912,1827) | grep of both code bases
- Workout | Tracking modes: weight+reps, bodyweight, assisted, hold time with sec/min/hr, distance/run | same | WorkoutLog.swift, WorkoutSession.swift:168; Edit Workout unit picker
- Workout | Supersets link/unlink, pairing toast | same | WorkoutSession.swift:241
- Workout | Switch exercise, reorder, delete | same (UI differs, see V-2) | ActiveWorkoutView.swift:219-336
- Workout | Per-exercise note remembered next time | same | ActiveWorkoutView.swift NoteField
- Workout | Single/Both arm choice carried into a re-added exercise (cc49ebc) | same | WorkoutLog.swift:358 seedSets carries s.single
- Workout | Rest timer: default, +/-15, skip, 5 s floor, persists in workout | same | WorkoutSession.swift:319-329 vs adjRest
- Workout | Rest ends: success haptic | same | ActiveWorkoutView.swift:616
- Workout | Rest alert while backgrounded | iOS-only partial (Live Activity) | RestLiveActivity.swift
- Workout | Plate calculator math and plate lists (lb 45..2.5, kg 25..1.25) | same (layout differs V-3) | ActiveWorkoutView.swift:835-880
- Workout | Volume (effWeight/volWeight incl. bodyweight and x2 single) | same | finish harness 600/600
- Workout | e1RM formula w*(1+r/30), 1 rep = w | same | WorkoutLog.swift:133 vs index.html:4586
- Workout | PR rules (replay, suggested PRs, ties) | same | prreplay harness 300/300
- Workout | Finish summary: stats, PRs, suggested, routine update question | same (inferred switches LG-8) | finish harness 600/600
- Workout | Auto-finish stale workout 30/90 min, resume prompt, empty one dropped | same | WorkoutSession.swift:62-86
- Workout | Workout detail, edit, delete, save as routine | same | histrepair harness 300/300
- Workout | Live Bronze/Silver/Gold chip with popup | missing | PL-2
- Workout | Live workout shared with watch / pickup / finish-once | missing | SY-1
- Workout | Share card for a finished workout | iOS-only | Features/WorkoutShareCard.swift
- Units | kg/lb display, entry conversion, 0.1 rounding | same (scattered LG-4) | badge+metrics harnesses
- Units | Weight unit chosen in Profile affects every screen | same | Backup.swift:58
- Badges | All badge families, tiers, thresholds, age factor | same | badges harness 1712/1712
- Badges | Hevy imports excluded | same | u-badges 0 imported-changed
- Badges | Tier crossing detail pages, XP lines | same | AchievementsView.swift:200-274
- Badges | Gold 'Jacked' reward look | missing | PL-1
- Streaks | Current and best day streak, calendar day logic, DST | same | badges + metrics harness (clock-change fixtures)
- Home | Calendar, day sheet, live-today light-up, streak tile | same | HomeView.swift:105
- Home | Suggested today picks and dismiss | same (no output harness LG-3) | SuggestCard.swift
- Metrics | All cards: volume, strength, muscle map, recovery, body weight, recaps, order/hide | same | metrics harness 300/300 (after scratch PWA fix LG-1)
- Metrics | Muscle scoring popup text | different | FN-3
- Metrics | Monthly recap data and share | same / iOS ShareLink | MetricsView.swift:488
- Leaderboard | Month/All time, every metric, ranking, close buddies, own row | same | friends harness 300/300
- Friends | Add by username, requests, accept/decline/remove, cached list, refresh on foreground | same | FriendsStore.swift
- Friends | Invite link opens prefilled Add Friend | missing | SY-3
- Friends | Friend profile, copy workout, badges | same | FriendProfileView.swift
- Library | Search, muscle chips, used-before/favourite order, hidden, 60+N more | same (LG-5 accents) | LibraryMath.swift
- Library | Custom exercise create/edit/delete, photo, durUnit, bodyweight defaults | same | LibraryView.swift:373,485-548
- Library | Grip/variant picker on create | missing | FN-2
- Library | Reset PR, notes, favourite | same | DevHooks RESETPR/NOTE/FAV paths
- Routines | Sections, collapse, rename, reorder, group by muscle, trusted programs, + New section | same | RoutinesView.swift
- Routines | Editor exercise picker multi-select/chips/create | different | FN-1
- Routines | Start sheet newest first with first 4 exercises | same | RoutinesView.swift:587
- Profile | Name, units, rest, auto rest, rep range, sex, birthday, body weight autosave | same | ProfileSheet.swift
- Profile | Email add/change, rename username, photo upload | same | ProfileSheet.swift:433-478
- Profile | Sync now, sign out with honest warning, blocked mid-workout | same | ProfileSheet.swift
- Profile | Delete account | iOS-only | SY-5
- Auth | Sign up (username rules, email optional, 8+ chars), log in with username or email | same | AuthView.swift
- Auth | Restore from backup file on login, 'You're all set' step | missing | SY-4
- Auth | Face ID app lock | iOS-only | Features/AppLock.swift
- Auth | Apple Health weight log | iOS-only | Features/HealthLog.swift
- Sync | Pull on open and foreground (once a minute, not mid-workout), push on change | same | BackupStore.swift, MainTabView.swift:85-100
- Sync | Conditional write with updated_at, 4 retries, skip if unchanged | same | SY-7
- Sync | Merge rules for every jk_* key (tombstones, PR repair, notes) | same | merge harness 414/414
- Sync | Offline: edits kept on disk, retried | same | BackupStore dirty flag
- Sync | Import Hevy CSV / Jacked JSON, unit prompt, replace confirm, dedupe | same | import harness 360/360
- Sync | Export data | same | ProfileSheet exportData
- Sync | PR repair/enforce at launch | missing | LG-6
- Platform | Haptics | same + iOS extras | PL-6
- Platform | Page transitions | different | PL-7
- Platform | Reduce Motion / Dynamic Type | missing on iOS | PL-5
- Platform | Rest-end notification, screen wake | missing on both | PL-3, PL-4
- Platform | Service worker, install banner, update banner | n/a (web only) | index.html:10078-10141
- Platform | Widgets / Live Activity | iOS-only | JackedWidgets/RestLiveActivityWidget.swift

Counts: same 48, different 3, missing 9, iOS-only 6, n/a 1, unverified 0.

## 10. PARITY.md ledger accuracy

- Counts at the top of PARITY.md (254 present, 15 partial, 16 missing, 19 n/a = 304) are not re-derived here. Of the rows I spot-checked, none was false: row 10, 11, 21, 31, 44, 46, 47, 52, 60 are truly missing/partial as written; rows 5, 9, 17, 25, 63 hold.
- Row 23 note 'Search only, one exercise per open, no create' is accurate but understates it: a chip state var exists in the picker and nothing renders it (FN-1).
- Stale statement in the header of PARITY.md: it says the PWA baseline is origin/main 3 commits ahead of the checkout. Today it is the other way round: this branch holds 9 PWA commits that origin/main lacks (SY-2).
- The parity tests described as the proof for rows (Tests/parity) were not runnable at HEAD (LG-2), so rows that cite them were green only as of an older commit.

## 11. Root-cause patterns

1. Rebuilt-per-screen components instead of shared ones (about 30 of the 87 items): stat tile, close button, segmented tabs, confirm sheet, sheet chrome (presentation, detents, X, labels above inputs). Fix once in the shared layer and 20+ rows close (E-W2, E-F2, E-FP1, E-H2, E-D4, E-P2, E-P3, E-D5, V-1..V-6).
2. The active workout was built as a sheet, not the PWA's page shell, so header, rest bar, set-row state, name styling and the sticky mini bar all drifted (E-A1..A8, V-7, FN-8).
3. Logic is in very good shape; the risk is the safety net. Every compared output is identical, but 7 of 8 harnesses stopped compiling and four areas have none (LG-2, LG-3). The only real logic bug found is on the PWA side (LG-1) and came from a TestFlight sweep that edited the PWA without running its Metrics page.
4. Branch divergence: PWA work done for iOS (9 commits) lives only on ios-testflight, so web and iOS differ until it is merged (SY-2) and the ledger's baseline sentence is wrong.
5. Web-only maintenance code never ported: launch-time PR repair/enforcement, Hevy relabel, live watch sync (LG-6, LG-9, SY-1). Invisible until a user mixes web and iOS.
6. Platform polish iOS can do and the PWA cannot (notification at rest end, wake lock, Reduce Motion, Dynamic Type) is absent on both (PL-3..PL-5).
7. Latency is unmeasured on a device. The simulator suggests 5x the PWA's tap-to-render and 200-490 ms tab switches (PF-1, PF-2).

## 12. Suggested order

1. LG-1 (fix the PWA Metrics crash, one token) and SY-2 (then merge the PWA part to main): stops a web-wide break and removes the divergence.
2. LG-2 then LG-3 (revive and extend the harnesses; run them before every push).
3. Shared components and sheet chrome (pattern 1): StatTile, CloseButton, SegmentedTabs, ConfirmSheet, blur + detents, labelled form fields. Closes V-1..V-6 and about 20 E- rows.
4. Active workout shell (pattern 2: E-A1..A4 are the only first-look high items besides E-P1), plus V-7 verification.
5. Decide E-P1 (Profile layout: keep iOS grouped list as intentional, or rebuild).
6. PL-2 tier chip, FN-1 routine picker, PL-1 gold look (feature gaps users notice).
7. SY-1 live watch sync once the watch release date is fixed; SY-3 invite links with the App Store build.
8. Device measurement for PF-1/PF-2, then act.
9. Polish pass for the low items; PL-3/PL-4 (rest notification, screen wake) are cheap wins.

## 13. Not verified

- Anything needing a tap: the Mac has no cliclick Accessibility grant, so interaction flows, drag reorder, keyboard behaviour, haptics feel, animation timing and gesture handling were read from code, not exercised.
- Scrolled iOS states, sticky mini stat bar, Gym years, friend badges, routines section order (PWA ref missing), Metrics card sheets, empty-account states, custom-exercise detail.
- Real-device performance; Safari-on-iPhone performance for the PWA.
- Set-type features and any PWA function reachable only from a rarely-used menu were not individually exercised (inventory is by name and grep, 593 functions).
- Worktree is unchanged except this file; the iOS scratch hooks and patched harnesses are only in /tmp/jk-audit.
