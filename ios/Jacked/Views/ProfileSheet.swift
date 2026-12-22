import SwiftUI
import UIKit
import PhotosUI
import UniformTypeIdentifiers

/// #profModal (openProf / saveProf): name, the Profile and Body Metrics tabs (units, default rest,
/// progress rep range, auto rest timer, your username; body, body weight, birthday), Save Profile
/// through the careful save layer, Data & Backup (Export, Import, Sync now), the email on file
/// (my_email / set_my_email), Sign Out and, new for the App Store, Delete Account. The photo
/// (uploadAvatar / removeAvatar) and a username change (rename_profile) work like the web app's.
struct ProfileSheet: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var catalog: ExerciseCatalog
    @EnvironmentObject private var workout: WorkoutSession
    @Environment(\.dismiss) private var dismiss
    @FocusState private var bwFocused: Bool
    @State private var signOutMsg: String?
    @State private var signOutChecking = false

    @State private var syncing = false
    @State private var syncResult: (text: String, ok: Bool)?
    @State private var loaded = false
    @State private var tab = "main"
    @State private var name = ""
    @State private var unit = "lb"
    @State private var rest = ""
    @State private var repMin = ""
    @State private var repMax = ""
    @State private var autoRest = true
    @State private var shakeFlag = FlagShake.enabled
    @State private var healthOn = HealthLog.enabled
    @State private var faceOn = AppLock.enabled
    @State private var sex = "male"
    @State private var bw = ""
    @State private var bwShown = 0.0
    @State private var hasBirthday = false
    @State private var birthday = Date()
    @State private var message: (text: String, ok: Bool)?
    @State private var saving = false
    @State private var email: String?
    @State private var emailNote: String? = "Loading\u{2026}"
    @State private var editingEmail = false
    @State private var emailIn = ""
    @State private var showDelete = false
    @State private var exportURL: URL?
    @State private var username = ""
    @State private var photoItem: PhotosPickerItem?
    @State private var pickingPhoto = false
    @State private var photoMenu = false
    @State private var photoBusy = false
    @State private var importing = false
    @State private var feedbackText = ""
    @State private var feedbackBusy = false
    @State private var importBusy = false
    /// importJsonBackup's "REPLACE all current data" confirm, holding the file's jk_ keys.
    @State private var pendingBundle: [String: JSONValue]?
    /// askImportUnit: a CSV whose weights don't say lb or kg waits here for the answer.
    @State private var pendingCSV: ImportMath.CSVPlan?
    @State private var confirmReplace = false
    @State private var askUnit = false

    private static var webTop: CGFloat {
        switch Int(UIScreen.main.bounds.height) {
        case 874: return 101   // 402 wide
        case 932: return 100   // 430 wide
        case 956: return 104   // 440 wide
        case 812: return 88    // 375 wide (r36, measured 10pt higher on web)
        default: return 98     // 393
        }
    }

    var body: some View {
        // The web Profile is a modal card, not a sheet: full width, top at 98pt, bottom 32pt above the screen edge, the dimmed
        // page showing above and below (measured r11 on the 393 web shot). Presented as a clear full-screen cover so the
        // system adds no inset, scale-back or fill of its own.
        ZStack {
            Color.black.opacity(0.85).ignoresSafeArea()
            VStack(spacing: 0) {
                Color.clear.frame(height: Self.webTop)   // measured on the web Profile modal per phone height (r34)
                inner
                    .padding(.top, 0)
                    .padding(.horizontal, 7)   // web modal content inset is 25, the scaffold's is 18
                    .frame(maxWidth: 400)   // web .mo.ctr .md max-width 400, centered on wider phones (402/430/440); must sit before the background
                    .background(Theme.sheetBg)
                    .clipShape(RoundedRectangle(cornerRadius: Theme.sheetRadius))
                    .overlay(RoundedRectangle(cornerRadius: Theme.sheetRadius).strokeBorder(Theme.border2, lineWidth: 1))
                Color.clear.frame(height: 32)
            }
        }
        .ignoresSafeArea()
        .presentationBackground(.clear)
    }

    private var inner: some View {
        ScrollViewReader { proxy in
        SheetScaffold(title: "My Profile", showClose: true, plain: true) {
            VStack(alignment: .leading, spacing: 20) {
                // Photo header (Friends can see this).
                HStack(spacing: 14) {
                    // renderAvPrev: the photo, else initials on the name's colour (avHTML), like the web app.
                    ZStack {
                        Circle().fill(Color(hex: FriendsMath.avc(name)))
                        Text(FriendsMath.avi(name)).font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.onAccent)
                        if let u = store.backup.avatarURL {
                            CachedImage(url: u) { Color.clear }.clipShape(Circle())
                        }
                    }
                    .frame(width: 64, height: 64)
                    VStack(alignment: .leading, spacing: 6) {
                        // One "Edit Photo" button with a photo (Edit / Delete behind it), the plain picker without.
                        Button(photoBusy ? "Uploading\u{2026}" : store.backup.avatarURL == nil ? "Change Photo" : "Edit Photo") {
                            if store.backup.avatarURL == nil { pickingPhoto = true } else { withAnimation(.spring(response: 0.34, dampingFraction: 0.72)) { photoMenu.toggle() } }
                        }
                        .font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.text2).padding(.horizontal, 9).padding(.vertical, 4)
                        .overlay(RoundedRectangle(cornerRadius: 8).stroke(Theme.border2, lineWidth: 1))
                        .disabled(photoBusy)
                        .originPopover(isPresented: $photoMenu, items: [
                            OriginMenuItem(title: "Edit", image: "ic-pencil") { pickingPhoto = true },
                            OriginMenuItem(title: "Delete", image: "ic-trash", destructive: true) { Task { await removeAvatar() } },
                        ], leading: true)
                        Text("Friends can see this.").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                    }
                    Spacer(minLength: 0)
                }
                .padding(.top, 6).padding(.bottom, -4)   // r11: web avatar row sits 8pt lower, its label row 4pt

                VStack(alignment: .leading, spacing: 15) {
                    field("Display Name") { TextField("", text: $name).textInputAutocapitalization(.words) }
                    VStack(alignment: .leading, spacing: 4) {
                        field("Username (unique handle)") { TextField("", text: $username).textInputAutocapitalization(.never).autocorrectionDisabled() }
                        Text("This is your friend handle and the key for all your data.").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                    }
                }
                .padding(.bottom, -4)
                Rectangle().fill(Theme.border).frame(height: 1)

                // .ptabs: the active tab and its fields are one connected "folder" card, Save Profile inside it.
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .bottom, spacing: 6) {
                        ForEach([("main", "Profile"), ("body", "Body Metrics")], id: \.0) { v, t in
                            let on = tab == v
                            Button { tab = v } label: {
                                Text(t).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(on ? Theme.text : Theme.muted)
                                    .frame(maxWidth: .infinity).padding(.top, on ? 14 : 11).padding(.bottom, on ? 11 : 10)
                                    .background(on ? Tokens.wk : Theme.bg2, in: UnevenRoundedRectangle(topLeadingRadius: 14, topTrailingRadius: 14))
                                    .overlay(alignment: .top) { if on { UnevenRoundedRectangle(topLeadingRadius: 14, topTrailingRadius: 14).fill(Theme.accent).frame(height: 3).mask(alignment: .top) { Rectangle().frame(height: 3) } } }
                                    .overlay(UnevenRoundedRectangle(topLeadingRadius: 14, topTrailingRadius: 14).stroke(on ? Theme.border2 : .clear, lineWidth: 1))
                                    .opacity(on ? 1 : 0.55)
                                    .padding(.top, on ? 0 : 9).padding(.bottom, on ? -1 : 0)
                            }
                            .buttonStyle(.hapticPlain).zIndex(on ? 1 : 0)
                        }
                    }
                    .padding(.top, -5)   // r11: web folder tabs start 5pt higher
                    VStack(alignment: .leading, spacing: 14) {
                        if tab == "main" { mainTab } else { bodyTab }
                        VStack(alignment: .leading, spacing: 12) {
                            if let m = message {
                                Text(m.text).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(m.ok ? Theme.green : Theme.red)
                            }
                            Button(saving ? "Saving\u{2026}" : "Save Profile") { Task { await save() } }
                                .buttonStyle(AccentButtonStyle()).disabled(saving)
                        }
                    }
                    .padding(18)
                    .background(Tokens.wk, in: UnevenRoundedRectangle(topLeadingRadius: tab == "main" ? 0 : 18, bottomLeadingRadius: 18, bottomTrailingRadius: 18, topTrailingRadius: tab == "body" ? 0 : 18))
                    .overlay(UnevenRoundedRectangle(topLeadingRadius: tab == "main" ? 0 : 18, bottomLeadingRadius: 18, bottomTrailingRadius: 18, topTrailingRadius: tab == "body" ? 0 : 18).stroke(Theme.border2, lineWidth: 1))
                }

                section("Health", footer: "Applies right away and belongs to this phone only. It is not part of your synced backup.") {
                    toggleRow("Save workouts to Apple Health",
                              "Each finished workout is written to Health as strength training. Jacked only writes, it never reads Health.",
                              isOn: $healthOn)
                        .disabled(!HealthLog.available)
                        .onChange(of: healthOn) { _, on in HealthLog.enabled = on; if on { Task { await HealthLog.requestAccess() } } }
                }
                .id("thisphone")

                section("Security", footer: "Applies right away and belongs to this phone only. It is not part of your synced backup.") {
                    toggleRow("Face ID lock",
                              "Ask for Face ID (or your passcode) when Jacked opens and after it has been in the background for a minute.",
                              isOn: Binding(get: { faceOn }, set: { setFaceLock($0) }))
                }

                section("Data & Backup",
                        footer: store.dirty ? "Some changes are only on this phone so far. They go out on the next sync."
                                            : "Last synced " + (store.lastSynced.map { $0.formatted(date: .abbreviated, time: .shortened) } ?? "never") + ".") {
                    VStack(alignment: .leading, spacing: 12) {
                        note("Changes sync to the cloud automatically, and your watch picks them up from there. Export any time for an offline copy. Import a Jacked backup, or a Hevy CSV export (.csv/.txt) to bring in your history.")
                        HStack(spacing: 10) {
                            if let u = exportURL { ShareLink(item: u) { Text("Export") }.buttonStyle(GhostButtonStyle()) }
                            Button(importBusy ? "Importing\u{2026}" : "Import") { importing = true }.buttonStyle(GhostButtonStyle()).disabled(importBusy)
                            Button(syncing ? "Syncing\u{2026}" : "Sync now") {
                                // syncNow: say how it went, not just the last-synced time.
                                Task {
                                    syncing = true; syncResult = nil
                                    await store.refresh(auth: auth)
                                    if store.dirty { _ = await store.push(auth: auth) }
                                    let ok = store.state == .idle && !store.dirty
                                    syncResult = (ok ? "Synced \u{2713}" : "Sync incomplete \u{2014} try again later", ok)
                                    syncing = false
                                }
                            }
                            .buttonStyle(GhostButtonStyle()).disabled(syncing)
                        }
                        if let r = syncResult {
                            Text(r.text).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(r.ok ? Theme.green : Theme.red)
                        }
                    }
                    .padding(14)
                }

                section("Feedback", footer: "Found a bug or want a change? Send it our way.") {
                    VStack(alignment: .leading, spacing: 12) {
                        TextField("What should we fix or add?", text: $feedbackText, axis: .vertical).lineLimit(3...6)
                            .onChange(of: feedbackText) { _, v in if v.count > 2000 { feedbackText = String(v.prefix(2000)) } }
                            .modifier(JackedFieldStyle(focused: false))
                        Button(feedbackBusy ? "Sending\u{2026}" : "Send Feedback") { Task { await sendFeedback() } }
                            .buttonStyle(AccentButtonStyle()).disabled(feedbackBusy)
                    }
                    .padding(14)
                }
                .id("feedback")

                section("Account", footer: "Lets you log in with your email as well as your username.") { emailBlock }

                // Sign out and delete last, set apart from everything else.
                VStack(alignment: .leading, spacing: 12) {
                    Rectangle().fill(Theme.border).frame(height: 1)
                    note("Signing out removes this account's copy from this phone. Your workouts stay saved in your account.")
                    Button(signOutChecking ? "Syncing\u{2026}" : "Sign Out") { Task { await startSignOut() } }
                        .buttonStyle(GhostButtonStyle()).disabled(signOutChecking)
                        .choiceConfirm("Sign out on this device?", message: signOutMsg, isPresented: Binding(get: { signOutMsg != nil }, set: { if !$0 { signOutMsg = nil } }),
                                       choices: [ChoiceButton(title: "Sign Out", destructive: true) { Task { dismiss(); store.signedOut(); await auth.logOut() } }])
                    Button("Delete Account") { showDelete = true }
                        .buttonStyle(DestructiveGhostButtonStyle())
                    Text("Jacked for iPhone " + (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""))
                        .font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).frame(maxWidth: .infinity).padding(.top, 4)
                        .contentShape(Rectangle())
                        .onLongPressGesture(minimumDuration: 2) {   // hidden: on-device speed measurement
                            Haptics.medium(); dismiss()
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { NotificationCenter.default.post(name: .jackedDeviceBench, object: nil) }
                        }
                }
                .id("bottom")

                versionNotes
            }
        }
        .sheet(isPresented: $showDelete) { DeleteAccountSheet().popup() }
        .photosPicker(isPresented: $pickingPhoto, selection: $photoItem, matching: .images)
        .onChange(of: photoItem) { _, item in
            guard let item else { return }
            photoItem = nil
            Task { if let d = try? await item.loadTransferable(type: Data.self) { await uploadAvatar(d) } else { message = ("Pick an image file", false) } }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json, .commaSeparatedText, .plainText, .text, .data]) { r in
            guard case .success(let url) = r else { return }
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            guard let d = try? Data(contentsOf: url) else { message = ("Could not read that file", false); return }
            Task { await importText(String(decoding: d, as: UTF8.self)) }
        }
        .holdConfirm("Replace all current data?", message: "Import will REPLACE all current data on this device.", button: "Hold to replace", isPresented: $confirmReplace) { if let b = pendingBundle { pendingBundle = nil; Task { await applyBackup(b) } } }
        .alert("This file doesn't say whether its weights are in pounds or kilograms. Which are they?", isPresented: $askUnit) {
            Button("Pounds (lb)") { if let p = pendingCSV { pendingCSV = nil; Task { await importCSV(p, unit: .lb) } } }
            Button("Kilograms (kg)") { if let p = pendingCSV { pendingCSV = nil; Task { await importCSV(p, unit: .kg) } } }
            Button("Cancel", role: .cancel) { pendingCSV = nil; message = ("Import cancelled", false) }
        }
        .onAppear(perform: load)
        .task { await loadEmail() }
        .task(id: store.updatedAt) { exportURL = Self.writeExport(store.backup.raw) }
        .task {
            #if DEBUG
            if let p = DevHooks.profile, p == "scroll=feedback" { try? await Task.sleep(nanoseconds: 2_000_000_000); proxy.scrollTo("feedback", anchor: .top) }
            else if let p = DevHooks.profile, p == "scroll=bottom" { try? await Task.sleep(nanoseconds: 2_000_000_000); proxy.scrollTo("bottom", anchor: .bottom) }
            else if let p = DevHooks.profile, p == "scroll=security" { try? await Task.sleep(nanoseconds: 2_000_000_000); proxy.scrollTo("thisphone", anchor: .top) }
            else if let p = DevHooks.profile, p == "scroll=thisphone" { try? await Task.sleep(nanoseconds: 2_000_000_000); proxy.scrollTo("thisphone", anchor: .top) }
            else if let p = DevHooks.profile { await devApply(p) }
            if DevHooks.deleteAccount != nil { try? await Task.sleep(nanoseconds: 800_000_000); showDelete = true }
            if let path = DevHooks.importFile { await devImport(path) }
            #endif
        }
        }
    }

    // MARK: Tabs

    @ViewBuilder private var mainTab: some View {
        VStack(alignment: .leading, spacing: 16) {
            blkTitle("Preferences")
            VStack(alignment: .leading, spacing: 5) {
                FieldLabel("Units")
                UnitSeg(options: [("lb", "lb / in"), ("kg", "kg / cm")], selection: $unit)
            }
            field("Default Rest (sec)") { TextField("90", text: $rest).keyboardType(.numberPad) }
            VStack(alignment: .leading, spacing: 5) {
                FieldLabel("Progress badge rep range")
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Min").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                        boxField { TextField("5", text: $repMin).keyboardType(.numberPad) }
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Max").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                        boxField { TextField("12", text: $repMax).keyboardType(.numberPad) }
                    }
                }
                Text("Every set at your top weight at or above Max in your last workout shows \"Go up\" with the next weight; a workout where no set reaches Min shows \"Consider lighter\" right away. Default 5 to 12.")
                    .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 1)
            }
            toggleRow("Auto rest timer", "Start a rest countdown after each completed set", isOn: $autoRest)
                .padding(.horizontal, -14).padding(.vertical, -2)
                // toggleAutoRest: saved the moment it flips, no Save Profile needed.
                .onChange(of: autoRest) { _, on in
                    guard on != store.backup.settings.autoRest else { return }
                    Task {
                        _ = await store.edit(auth: auth) { raw in
                            var st = raw["jk_settings"]?.object ?? [:]; st["autoRest"] = .bool(on); raw["jk_settings"] = .object(st)
                        }
                    }
                }
            // Shake to flag: toggle hidden 2026-12-04 (screenshot is the one trigger); module kept, off by default.
            if false, !FlagShake.shared.jatbot.isEmpty {
                toggleRow("Shake to flag", "Shake the phone inside Jacked to flag what you see", isOn: $shakeFlag)
                    .onChange(of: shakeFlag) { _, on in FlagShake.enabled = on }
            }
            Rectangle().fill(Theme.border).frame(height: 1)
            blkTitle("Your Username")
            VStack(spacing: 6) {
                Text("Share this so friends can add you").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).frame(maxWidth: .infinity, alignment: .leading)
                Text(auth.session?.code ?? "\u{2014}").font(Theme.heading(Theme.fs24, .extraBold)).tracking(1).foregroundStyle(Theme.accent).textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Button("Copy Username") { UIPasteboard.general.string = auth.session?.code; message = ("Username copied", true) }
                    .buttonStyle(GhostButtonStyle())
            }
            .padding(14).frame(maxWidth: .infinity, alignment: .leading)
            .background(TileSurface())
            .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border, lineWidth: 1))
        }
    }

    @ViewBuilder private var bodyTab: some View {
        VStack(alignment: .leading, spacing: 14) {
            blkTitle("Body Metrics")
            note("Used for strength-based rankings on the Metrics tab and your achievement badges.")
            VStack(alignment: .leading, spacing: 5) {
                FieldLabel("Body")
                UnitSeg(options: [("male", "Male"), ("female", "Female")], selection: $sex)
            }
            field("Body Weight (\(unit == "kg" ? "kg" : "lb"))") {
                TextField(unit == "kg" ? "80" : "175", text: $bw).keyboardType(.decimalPad)
                    .focused($bwFocused)
                    // saveBWField: a weigh-in saves the moment the box is left, no Save Profile needed.
                    .onChange(of: bwFocused) { _, f in if !f { Task { await saveBWField() } } }
            }
            VStack(alignment: .leading, spacing: 5) {
                FieldLabel("Birthday")
                if hasBirthday {
                    HStack(spacing: 10) {
                        DatePicker("", selection: $birthday, in: ...Date(), displayedComponents: .date).labelsHidden().tint(Theme.accent)
                        if let a = Self.age(birthday) { Text("\(a)").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2) }
                        Spacer(minLength: 0)
                        smallButton("Clear birthday") { hasBirthday = false }
                    }
                } else {
                    boxField { Button("Set birthday") { hasBirthday = true }.foregroundStyle(Theme.muted) }
                }
            }
        }
    }

    @ViewBuilder private var emailBlock: some View {
        if editingEmail {
            VStack(alignment: .leading, spacing: 10) {
                Text("Email").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text)
                TextField("you@example.com", text: $emailIn).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .padding(12).background(Theme.bg, in: RoundedRectangle(cornerRadius: Theme.radius))
                    .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border2, lineWidth: 1))
                    .foregroundStyle(Theme.text)
                HStack(spacing: 10) {
                    Button("Cancel") { editingEmail = false }.buttonStyle(GhostButtonStyle())
                    Button("Save email") { Task { await saveEmail() } }.buttonStyle(AccentButtonStyle())
                }
                note("Lets you log in with your email as well as your username.")
            }
            .padding(14)
        } else {
            row("Email") {
                HStack(spacing: 10) {
                    Text(emailNote ?? email ?? "No email on file").font(Theme.body(Theme.fs13)).foregroundStyle(email == nil || emailNote != nil ? Theme.muted : Theme.text)
                        .lineLimit(1).truncationMode(.middle)
                    if emailNote == nil {
                        smallButton(email == nil ? "Add email" : "Change") { emailIn = email ?? ""; editingEmail = true }
                    }
                }
            }
        }
    }

    // MARK: Load / save

    private func load() {
        guard !loaded else { return }
        loaded = true
        let raw = store.backup.raw, s = store.backup.settings, p = raw["jk_prof"]?.object ?? [:]
        name = p["name"]?.string ?? ""
        username = auth.session?.code ?? p["code"]?.string ?? ""
        unit = s.wUnit == "kg" ? "kg" : "lb"
        rest = String(s.restDefault); repMin = String(s.repMin); repMax = String(s.repMax); autoRest = s.autoRest
        sex = p["sex"]?.string == "female" ? "female" : "male"
        let kg = jsNum(raw["jk_bw"])
        bwShown = kg > 0 ? Self.shown(kg, unit) : 0
        bw = kg > 0 ? WorkoutMath.jsNumberString(bwShown) : ""
        if let b = p["birthday"]?.string, let d = Self.dayFmt.date(from: b) { hasBirthday = true; birthday = d }
    }

    /// saveBWField() / logWeight(): a changed weight box is a weigh-in, saved on its own.
    private func saveBWField() async {
        let shownUnit = store.backup.settings.wUnit == "kg" ? "kg" : "lb"
        let v = Double(bw.replacingOccurrences(of: ",", with: ".")) ?? 0
        guard v > 0, v != bwShown else { return }
        let kg = shownUnit == "lb" ? v / 2.20462 : v
        _ = await store.edit(auth: auth) { raw in
            raw["jk_bw"] = .number(kg)
            var log = (raw["jk_bwlog"]?.array ?? []).compactMap(\.object)
            let today = JackedDate.dayKey(Date())
            if let i = log.firstIndex(where: { $0["d"]?.string == today }) { log[i]["kg"] = .number(kg) } else { log.append(["d": .string(today), "kg": .number(kg)]) }
            log.sort { ($0["d"]?.string ?? "") < ($1["d"]?.string ?? "") }
            raw["jk_bwlog"] = .array(log.map(JSONValue.object))
        }
        bwShown = Self.shown(kg, shownUnit); bw = WorkoutMath.jsNumberString(bwShown)
    }

    /// signOut(): blocked mid-workout; flush anything unsent first; then say what is actually true.
    private func startSignOut() async {
        if workout.active != nil { message = ("Finish or cancel your workout first \u{2014} signing out would lose it", false); return }
        signOutChecking = true; defer { signOutChecking = false }
        if store.dirty { _ = await store.push(auth: auth) }
        let code = auth.session?.code ?? "your account"
        signOutMsg = store.dirty || store.state != .idle
            ? "Some recent changes have NOT reached the cloud yet (offline?). Signing out now would lose them. Try again once you're online."
            : "Your workouts, PRs and routines are backed up to \(code) in the cloud \u{2014} log in again any time to get them back."
    }

    /// saveProf(): same checks and the same keys as the web app, one careful save.
    private func save() async {
        let n = name.trimmingCharacters(in: .whitespaces)
        guard !n.isEmpty else { message = ("Enter a display name", false); return }
        let oldU = auth.session?.code ?? "", newU = FriendsMath.normU(username)
        if let e = FriendsMath.validU(newU) { message = (e, false); return }
        let restV = min(600, max(5, Int(rest.trimmingCharacters(in: .whitespaces)) ?? 90))
        let mn = Int(repMin) ?? 5, mx = Int(repMax) ?? 12
        guard mn >= 1, mn <= 30, mx <= 50, mx > mn else { message = ("Rep range: Min must be lower than Max (Min 1-30, Max up to 50)", false); return }
        // The weight box is in the unit it was shown in; only a changed box is a new weigh-in.
        let shownUnit = store.backup.settings.wUnit == "kg" ? "kg" : "lb"
        let bwv = Double(bw.replacingOccurrences(of: ",", with: ".")) ?? 0
        let newKg: Double? = bwv > 0 && bwv != bwShown ? (shownUnit == "lb" ? bwv / 2.20462 : bwv) : nil
        let bday = hasBirthday ? Self.dayFmt.string(from: birthday) : ""
        let (u, a, sx) = (unit, autoRest, sex)
        saving = true; defer { saving = false }
        if newU != oldU {
            guard await changeUsername(from: oldU, to: newU) else { return }
            username = newU
        }
        let ok = await store.edit(auth: auth) { raw in
            var st = raw["jk_settings"]?.object ?? [:]
            st["wUnit"] = .string(u); st["restDefault"] = .number(Double(restV)); st["autoRest"] = .bool(a)
            st["repMin"] = .number(Double(mn)); st["repMax"] = .number(Double(mx))
            raw["jk_settings"] = .object(st)
            var p = raw["jk_prof"]?.object ?? [:]
            let code = newU
            p["name"] = .string(n); p["username"] = .string(code); p["code"] = .string(code); p["sex"] = .string(sx); p["birthday"] = .string(bday)
            raw["jk_prof"] = .object(p)
            if let kg = newKg {
                raw["jk_bw"] = .number(kg)
                var log = (raw["jk_bwlog"]?.array ?? []).compactMap(\.object)
                let today = JackedDate.dayKey(Date())
                if let i = log.firstIndex(where: { $0["d"]?.string == today }) { log[i]["kg"] = .number(kg) } else { log.append(["d": .string(today), "kg": .number(kg)]) }
                log.sort { ($0["d"]?.string ?? "") < ($1["d"]?.string ?? "") }
                raw["jk_bwlog"] = .array(log.map(JSONValue.object))
            }
        }
        message = ok ? ("Profile saved \u{2713}", true) : ("Saved on this phone. It goes out on the next sync.", true)
        DevHooks.log("dev profile saved=\(ok)")
        if let kg = newKg { bwShown = Self.shown(kg, unit); bw = WorkoutMath.jsNumberString(bwShown) }
    }

    /// saveProf()'s username branch: refuse one someone else has (public_profiles), then
    /// rename_profile re-keys the profile, backups, friend links and history on the server in one
    /// step. Sign-in keeps working: the login email belongs to the auth user, not the username.
    private func changeUsername(from old: String, to new: String) async -> Bool {
        guard let s = await auth.validSession() else { message = ("Sign in first to change your username", false); return false }
        if let d = try? await SupabaseHTTP().send("POST", "rest/v1/rpc/public_profiles", body: ["p_codes": [new]], bearer: s.accessToken),
           let row = (try? JSONDecoder().decode(JSONValue.self, from: d))?.array?.first?.object, row["code"]?.string != old {
            message = ("That username is already taken", false); return false
        }
        do {
            let o = try await Self.rpc("rename_profile", ["p_new": .string(new)], auth: auth)
            guard o["status"]?.string == "ok" else {
                message = (o["status"]?.string == "taken" ? "That username is already taken" : "Could not change username \u{2014} try again", false)
                DevHooks.log("dev rename_profile status=\(o["status"]?.string ?? "?")")
                return false
            }
        } catch {
            message = ("Could not change username \u{2014} try again", false); return false
        }
        // Follow the server: the phone's copies and the session move to the new name, then the
        // profile's own code/username are saved by the caller through the careful save layer.
        WorkoutSession.moveFile(from: old, to: new)
        store.rekey(to: new)
        auth.renamed(to: new)
        DevHooks.log("dev username changed \(old) -> \(new)")
        return true
    }

    /// uploadAvatar(): centre-cropped 256px JPEG at <code>.jpg in the avatars bucket (same path every
    /// time, so the profile gets a fresh ?v= stamp), then saved and published like the web app.
    private func uploadAvatar(_ data: Data) async {
        guard let jpeg = Self.squareJPEG(data) else { message = ("Pick an image file", false); return }
        guard let s = await auth.validSession() else { message = ("No connection \u{2014} try again later", false); return }
        photoBusy = true; defer { photoBusy = false }
        do {
            _ = try await SupabaseHTTP().upload("POST", "storage/v1/object/avatars/\(s.code).jpg", data: jpeg, contentType: "image/jpeg",
                                                bearer: s.accessToken, headers: ["x-upsert": "true", "cache-control": "max-age=3600"])
        } catch {
            DevHooks.log("dev avatar upload failed: \(error.localizedDescription)")
            message = ("Upload failed \u{2014} try again", false); return
        }
        let url = SupabaseConfig.url.absoluteString + "/storage/v1/object/public/avatars/\(s.code).jpg?v=\(Int64(Date().timeIntervalSince1970 * 1000))"
        let ok = await store.edit(auth: auth) { raw in
            var p = raw["jk_prof"]?.object ?? [:]; p["avatarUrl"] = .string(url); raw["jk_prof"] = .object(p)
        }
        DevHooks.log("dev avatar uploaded saved=\(ok)")
        message = ("Photo updated \u{2713}", true)
    }

    /// removeAvatar(): clear it on the profile first, then delete the file.
    private func removeAvatar() async {
        guard store.backup.avatarURL != nil else { return }
        let ok = await store.edit(auth: auth) { raw in
            var p = raw["jk_prof"]?.object ?? [:]; p["avatarUrl"] = .string(""); raw["jk_prof"] = .object(p)
        }
        if let s = await auth.validSession() {
            _ = try? await SupabaseHTTP().send("DELETE", "storage/v1/object/avatars", body: ["prefixes": ["\(s.code).jpg"]], bearer: s.accessToken)
        }
        DevHooks.log("dev avatar removed saved=\(ok)")
        message = ("Photo removed", true)
    }

    /// resizeAvatar(): centre square, 256 x 256, JPEG quality 0.82.
    static func squareJPEG(_ data: Data) -> Data? {
        guard let img = UIImage(data: data), img.size.width > 0, img.size.height > 0 else { return nil }
        let side = min(img.size.width, img.size.height), out = CGSize(width: 256, height: 256)
        let fmt = UIGraphicsImageRendererFormat(); fmt.scale = 1
        let scaled = UIGraphicsImageRenderer(size: out, format: fmt).image { _ in
            let k = 256 / side
            img.draw(in: CGRect(x: -(img.size.width - side) / 2 * k, y: -(img.size.height - side) / 2 * k,
                                width: img.size.width * k, height: img.size.height * k))
        }
        return scaled.jpegData(compressionQuality: 0.82)
    }

    /// submitFeedback(): one row into the `feedback` table (username + text), same as the web app.
    private func sendFeedback() async {
        let t = feedbackText.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.isEmpty { message = ("Type your feedback first", false); return }
        guard let s = auth.session else { message = ("Feedback needs a connection", false); return }
        feedbackBusy = true; defer { feedbackBusy = false }
        do {
            _ = try await SupabaseHTTP().send("POST", "rest/v1/feedback", body: ["username": s.code, "text": t], bearer: s.accessToken)
            feedbackText = ""; message = ("Thanks! Feedback sent", true)
        } catch let e as SupabaseError {
            message = (e.code == "53400" ? "Too much feedback in the last hour, try again later"
                       : e.isNetwork ? "Network error, try again" : "Could not send, try again", false)
        } catch { message = ("Network error, try again", false) }
    }

    private func loadEmail() async {
        do {
            let o = try await Self.rpc("my_email", [:], auth: auth)
            guard o["status"]?.string == "ok" else { emailNote = "Couldn't load your email, reopen Profile to retry"; return }
            email = o["email"]?.string; emailNote = nil
        } catch let e as SupabaseError where e.code == "PGRST202" {
            emailNote = "Adding an email isn't switched on yet"
        } catch {
            emailNote = auth.session == nil ? "Sign in to add an email" : "Couldn't load your email, reopen Profile to retry"
        }
    }

    private func saveEmail() async {
        let v = emailIn.trimmingCharacters(in: .whitespaces)
        guard !v.isEmpty else { message = ("Enter an email address", false); return }
        if let bad = Username.emailProblem(v) { message = (bad == "Email too long" ? bad : "Enter a valid email address", false); return }
        if let e = email, v.lowercased() == e { editingEmail = false; return }
        do {
            let o = try await Self.rpc("set_my_email", ["p_email": .string(v)], auth: auth)
            switch o["status"]?.string {
            case "ok": let first = email == nil; email = o["email"]?.string ?? v.lowercased(); editingEmail = false
                message = (first ? "Email added \u{2713}" : "Email updated \u{2713}", true)
            case "email_taken": message = ("That email is already in use on another account", false)
            case "invalid_email": message = ("Enter a valid email address", false)
            case "not_authenticated": message = ("Sign in again to change your email", false)
            default: message = ("Could not save email \u{2014} try again", false)
            }
        } catch {
            message = ("Could not save email \u{2014} try again", false)
        }
    }

    static func rpc(_ fn: String, _ args: [String: JSONValue], auth: AuthStore) async throws -> [String: JSONValue] {
        guard let s = await auth.validSession() else { throw SupabaseError(status: 401, code: nil, message: "Signed out") }
        let d = try await SupabaseHTTP().send("POST", "rest/v1/rpc/\(fn)", body: JSONValue.object(args), bearer: s.accessToken)
        return (try? JSONDecoder().decode(JSONValue.self, from: d))?.object ?? [:]
    }

    /// exportData(): {_app, _version, _exported, data} as jacked-backup-YYYY-MM-DD.json, shared from a temp file.
    static func writeExport(_ raw: [String: JSONValue]) -> URL? {
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let doc: JSONValue = .object(["_app": .string("jacked"), "_version": .string("ios"), "_exported": .string(f.string(from: Date())), "data": .object(raw)])
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("jacked-backup-\(JackedDate.dayKey(Date())).json")
        let enc = JSONEncoder(); enc.outputFormatting = [.prettyPrinted, .sortedKeys]
        guard let d = try? enc.encode(doc), (try? d.write(to: url)) != nil else { return nil }
        return url
    }

    // MARK: Import (importData / importJsonBackup / importWorkoutCsv)

    /// importData(): a Jacked backup or a workout-log CSV, told apart by the text, not the file name.
    private func importText(_ text: String) async {
        message = nil
        if ImportMath.isJSON(text) {
            switch ImportMath.parseBackup(text) {
            case .invalid: message = ("Invalid backup file", false)
            case .noData: message = ("No Jacked data found in file", false)
            case .bundle(let b): pendingBundle = b; confirmReplace = !DevHooks.headless
            }
            return
        }
        switch ImportMath.plan(text) {
        case .failure(let e): message = (e.message, false)
        case .success(let p):
            if p.needsUnit { pendingCSV = p; askUnit = !DevHooks.headless } else { await importCSV(p, unit: nil) }
        }
    }

    /// The file's keys laid over this account's copy, then saved through merge + CAS like the web app's next sync.
    private func applyBackup(_ bundle: [String: JSONValue]) async {
        importBusy = true; defer { importBusy = false }
        var res: (written: [String], rejected: [String]) = ([], [])
        let sent = await store.edit(auth: auth) { raw in res = ImportMath.applyBundle(&raw, bundle) }
        if res.written.isEmpty { message = ("Nothing importable in that file \u{2014} nothing was changed.", false); return }
        load()
        let base = res.rejected.isEmpty ? "Data imported" : "Imported \u{2014} skipped \(res.rejected.count) malformed section(s)"
        message = (base + (sent ? "" : ". Saved on this phone, it goes out on the next sync."), res.rejected.isEmpty)
    }

    private func importCSV(_ p: ImportMath.CSVPlan, unit: ImportMath.CSVPlan.Unit?) async {
        importBusy = true; defer { importBusy = false }
        message = ("Reading workouts\u{2026}", true)
        if catalog.db.isEmpty { await catalog.load() }   // loadDB(): the matcher needs the exercise library
        guard !catalog.db.isEmpty else { message = ("The exercise library hasn't loaded yet. Try again when you're online.", false); return }
        var result: Result<ImportMath.CSVResult, ImportMath.CSVError> = .failure(.noNew)
        let sent = await store.edit(auth: auth) { raw in
            result = ImportMath.importCSV(p, unit: unit, raw: raw, lib: catalog.all(custom: raw))
            if case .success(let r) = result { raw = r.raw }
        }
        switch result {
        case .failure(let e): message = (e.message, false)
        case .success(let r):
            message = (ImportMath.doneMessage(r) + (sent ? "" : ". Saved on this phone, it goes out on the next sync."), r.badDate == 0)
            DevHooks.log("import: \(r.imported) workouts, \(r.badDate) bad dates, saved=\(sent)")
        }
    }

    #if DEBUG
    /// IMPORT=<file path>: read it and import it through the same path as the picker; the replace confirm is
    /// answered OK and the pounds/kilograms question with IMPORT_UNIT (lb | kg, unset = cancel).
    private func devImport(_ path: String) async {
        try? await Task.sleep(nanoseconds: 1_500_000_000)
        guard let d = FileManager.default.contents(atPath: path) else { DevHooks.log("import: can't read \(path)"); return }
        await importText(String(decoding: d, as: UTF8.self))
        if let b = pendingBundle { pendingBundle = nil; await applyBackup(b) }
        if let p = pendingCSV {
            pendingCSV = nil
            if let u = DevHooks.importUnit.flatMap(ImportMath.CSVPlan.Unit.init(rawValue:)) { await importCSV(p, unit: u) } else { message = ("Import cancelled", false) }
        }
        DevHooks.log("import done: \(message?.text ?? "")")
    }

    /// PROFILE=<field>=<value>,...: set those fields (name, unit, rest, repMin, repMax, autoRest, sex, bw, birthday) and Save.
    private func devApply(_ spec: String) async {
        try? await Task.sleep(nanoseconds: 1_000_000_000)
        load()
        for kv in spec.split(separator: ",") {
            let parts = kv.split(separator: "=", maxSplits: 1).map(String.init); guard parts.count == 2 else { continue }
            switch parts[0] {
            case "name": name = parts[1]
            case "unit": unit = parts[1]
            case "rest": rest = parts[1]
            case "repMin": repMin = parts[1]
            case "repMax": repMax = parts[1]
            case "autoRest": autoRest = parts[1] == "1"
            case "sex": sex = parts[1]
            case "bw": bw = parts[1]
            case "birthday": if let d = Self.dayFmt.date(from: parts[1]) { birthday = d; hasBirthday = true } else { hasBirthday = false }
            case "tab": tab = parts[1]
            case "username": username = parts[1]
            case "photo":
                if parts[1] == "remove" { await removeAvatar() }
                else if let d = Self.devPhoto(parts[1]) { await uploadAvatar(d) }
                return
            default: break
            }
        }
        if !spec.hasPrefix("tab=") { await save() }
    }

    /// A generated test picture (the simulator's photo picker can't be driven over SSH): a teal
    /// square with these letters, sent through the same upload path as a picked photo.
    static func devPhoto(_ text: String) -> Data? {
        let size = CGSize(width: 600, height: 400)   // not square, so the centre crop is exercised too
        let img = UIGraphicsImageRenderer(size: size).image { ctx in
            UIColor(red: 0.1, green: 0.1, blue: 0.12, alpha: 1).setFill(); ctx.fill(CGRect(origin: .zero, size: size))
            UIColor(red: 0.13, green: 0.83, blue: 0.76, alpha: 1).setFill(); ctx.fill(CGRect(x: 100, y: 0, width: 400, height: 400))
            let a: [NSAttributedString.Key: Any] = [.font: UIFont.boldSystemFont(ofSize: 150), .foregroundColor: UIColor.black]
            let t = NSString(string: text), ts = t.size(withAttributes: a)
            t.draw(at: CGPoint(x: (size.width - ts.width) / 2, y: (size.height - ts.height) / 2), withAttributes: a)
        }
        return img.pngData()
    }
    #endif

    // MARK: Helpers

    static let dayFmt: DateFormatter = { let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"; return f }()
    static func shown(_ kg: Double, _ unit: String) -> Double { unit == "kg" ? (kg * 10).rounded() / 10 : (kg * 2.20462 * 10).rounded() / 10 }
    /// ageFromBirthday
    static func age(_ b: Date) -> Int? {
        let c = Calendar.current, t = c.dateComponents([.year, .month, .day], from: Date()), d = c.dateComponents([.year, .month, .day], from: b)
        var a = t.year! - d.year!
        if t.month! < d.month! || (t.month! == d.month! && t.day! < d.day!) { a -= 1 }
        return a >= 0 && a < 130 ? a : nil
    }
    /// Turning the lock on first proves the phone can unlock it (Face ID or passcode), so it can never lock him out.
    private func setFaceLock(_ on: Bool) {
        guard on else { AppLock.enabled = false; faceOn = false; return }
        Task { if await AppLock.canEnable() { AppLock.enabled = true; faceOn = true } else { faceOn = false; message = ("Could not turn on Face ID lock. Set a passcode in iOS Settings first.", false) } }
    }
    // MARK: Layout helpers: one card per section, rows with the label left and the control right.

    /// A section: small muted header, one bordered card, optional helper text under it.
    // Version notes (flag 12/19): the row is a button that opens the Version History page, every version as a
    // card with its date, web + iPhone numbers and all of its notes. Data is ReleaseNotes.all, generated from
    // release-notes.json (ios/Tools/release-notes.mjs sync).
    @State private var showVersionHistory = false
    private var versionNotes: some View {
        let cur = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
        return Button { showVersionHistory = true } label: {
            HStack(spacing: 8) {
                Text("VERSION NOTES").font(Theme.body(Theme.fs13, .semibold)).tracking(0.8).foregroundStyle(Theme.text2)
                Spacer(minLength: 0)
                Text(cur).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.muted)
                Image(systemName: "chevron.right").font(.system(size: Theme.fs13, weight: .semibold)).foregroundStyle(Theme.muted)
            }
            .padding(.horizontal, 14).frame(minHeight: 48).contentShape(Rectangle())
        }
        .buttonStyle(.hapticPlain)
        .accessibilityLabel("Version notes").accessibilityHint("Opens the version history")
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(TileSurface())
        .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border, lineWidth: 1))
        .id("versionNotes")
        .sheet(isPresented: $showVersionHistory) { VersionHistorySheet() }
    }
    private func section<C: View>(_ title: String, footer: String? = nil, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title.uppercased()).font(Theme.body(Theme.fs13, .semibold)).tracking(0.8).foregroundStyle(Theme.text2).padding(.horizontal, 4)
            content()
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(TileSurface())
                .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border, lineWidth: 1))
            if let f = footer { Text(f).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).fixedSize(horizontal: false, vertical: true).padding(.horizontal, 4) }
        }
    }
    private var rowDivider: some View { Rectangle().fill(Theme.border).frame(height: 1).padding(.leading, 14) }
    /// Label left, control right, 48pt minimum.
    private func row<C: View>(_ l: String, @ViewBuilder _ c: () -> C) -> some View {
        HStack(spacing: 12) {
            Text(l).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text).lineLimit(2).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            c().font(Theme.body(Theme.fs16)).foregroundStyle(Theme.text)
        }
        .padding(.horizontal, 14).frame(minHeight: 48)
    }
    private func toggleRow(_ title: String, _ help: String, isOn: Binding<Bool>) -> some View {
        Toggle(isOn: isOn) {
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text)
                Text(help).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).fixedSize(horizontal: false, vertical: true)
            }
        }
        .toggleStyle(JackedToggleStyle()).padding(.horizontal, 14).padding(.vertical, 10).frame(minHeight: 48)
    }
    private func smallButton(_ t: String, _ a: @escaping () -> Void) -> some View {
        Button(t, action: a).font(Theme.body(Theme.fs13, .semibold)).lineLimit(1).fixedSize().foregroundStyle(Theme.text2).padding(.horizontal, 12).padding(.vertical, 6)
            .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border2, lineWidth: 1))
    }
    private func blkTitle(_ t: String) -> some View {
        Text(t.uppercased()).font(Theme.heading(Theme.fs24, .extraBold)).tracking(0.6).foregroundStyle(Theme.text)
    }
    private func boxField<C: View>(@ViewBuilder _ c: () -> C) -> some View {
        c().font(Theme.body(Theme.fs16)).foregroundStyle(Theme.text).tint(Theme.accent).padding(.horizontal, 13).padding(.vertical, 10.5)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radius))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border, lineWidth: 1))
    }
    private func sep() -> some View { Rectangle().fill(Theme.border).frame(height: 1).padding(.vertical, 6) }
    /// The PWA's <label>: small, bold, uppercase, muted.
    private func label(_ t: String) -> some View { Text(t.uppercased()).font(Theme.body(Theme.fs11, .semibold)).tracking(0.6).foregroundStyle(Theme.text2) }
    private func note(_ t: String) -> some View { Text(t).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).fixedSize(horizontal: false, vertical: true) }
    private func field<C: View>(_ l: String, @ViewBuilder _ c: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 5) { FieldLabel(l); boxField(c) }
    }
}

/// .unit-tog exactly: bg4 track, 3pt padding and gap, 8pt radius, picked button solid accent with 6pt radius.
struct UnitSeg: View {
    let options: [(String, String)]
    @Binding var selection: String
    var body: some View {
        HStack(spacing: 3) {
            ForEach(options, id: \.0) { v, t in
                Button { selection = v } label: {
                    Text(t).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(selection == v ? Theme.onAccent : Theme.muted)
                        .frame(maxWidth: .infinity).padding(.vertical, 7)
                        .background(selection == v ? Theme.accent : .clear, in: RoundedRectangle(cornerRadius: 6))
                        .contentShape(RoundedRectangle(cornerRadius: 6))
                }
                .buttonStyle(.hapticPlain)
            }
        }
        .padding(3).background(Theme.bg4, in: RoundedRectangle(cornerRadius: 8))
    }
}

/// .unit-tog: two buttons in a dark track, the picked one solid teal.
struct Seg: View {
    let options: [(String, String)]
    @Binding var selection: String
    var body: some View {
        HStack(spacing: 4) {
            ForEach(options, id: \.0) { v, t in
                Button { selection = v } label: {
                    Text(t).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(selection == v ? Theme.onAccent : Theme.text2)
                        .frame(maxWidth: .infinity).padding(.vertical, 9)
                        .background(selection == v ? Theme.accent : .clear, in: RoundedRectangle(cornerRadius: Theme.radiusSM))
                        .contentShape(RoundedRectangle(cornerRadius: Theme.radiusSM))
                }
                .buttonStyle(.hapticPlain)
            }
        }
        .padding(4).background(Theme.bg4, in: RoundedRectangle(cornerRadius: Theme.radius))
    }
}

/// Units control: two small outlined option buttons, mint outline + check on the picked one.
/// Deliberately unlike `Seg` (the filled-pill tab switch) so a setting never reads as a tab.
struct UnitsPicker: View {
    let options: [(String, String)]
    @Binding var selection: String
    var body: some View {
        HStack(spacing: 10) {
            ForEach(options, id: \.0) { v, t in
                let on = selection == v
                Button { selection = v } label: {
                    HStack(spacing: 6) {
                        if on { JIcon("tick", 11) }
                        Text(t).font(Theme.body(Theme.fs13, .semibold))
                    }
                    .foregroundStyle(on ? Theme.accent : Theme.text2)
                    .frame(maxWidth: .infinity).frame(height: 34)
                    .overlay(RoundedRectangle(cornerRadius: Theme.radiusSM).stroke(on ? Theme.accent : Theme.border2, lineWidth: on ? 1.5 : 1))
                    .contentShape(RoundedRectangle(cornerRadius: Theme.radiusSM))
                }
                .buttonStyle(.hapticPlain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }
}

/// Delete Account (App Store rule 5.1.1(v)). Type your username to confirm, then the server
/// function deletes the account for real and the app signs out.
struct DeleteAccountSheet: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @Environment(\.dismiss) private var dismiss
    @State private var typed = ""
    @State private var busy = false
    @State private var result: String?

    var body: some View {
        let code = auth.session?.code ?? ""
        let matches = !code.isEmpty && Username.normalize(typed) == code
        SheetScaffold(title: "Delete Account") {
            VStack(alignment: .leading, spacing: 12) {
                JIcon("warning", 34).foregroundStyle(Theme.red).frame(maxWidth: .infinity)
                Text("This permanently deletes your Jacked account and everything in it: every workout, routine, personal record, body weight entry, badge and photo. You leave your friends' leaderboards and they can no longer see you. It can't be undone.")
                    .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
                Text("Want to keep your history? Use Export on your Profile first.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                Text("Type your username to confirm").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text2).padding(.top, 4)
                TextField(code, text: $typed).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .font(Theme.body(Theme.fs16)).foregroundStyle(Theme.text).padding(12)
                    .background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radius))
                    .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(matches ? Theme.red : Theme.border2, lineWidth: 1))
                if let r = result { Text(r).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.orange).fixedSize(horizontal: false, vertical: true) }
                Button { Task { await delete() } } label: {
                    Text(busy ? "Deleting\u{2026}" : "Delete my account")
                }
                .buttonStyle(DestructiveFilledButtonStyle(armed: matches && !busy))
                .disabled(!matches || busy)
                Button("Cancel") { dismiss() }.buttonStyle(GhostButtonStyle())
            }
        }
        .presentationDetents([.large])
        .task {
            #if DEBUG
            if let d = DevHooks.deleteAccount {
                try? await Task.sleep(nanoseconds: 600_000_000)
                typed = d == "confirm" ? (auth.session?.code ?? "") : d
                if d == "confirm" { await delete() }
            }
            #endif
        }
    }

    private func delete() async {
        busy = true; defer { busy = false }
        switch await AccountDeletion.delete(auth: auth) {
        case .deleted:
            dismiss(); store.signedOut(); await auth.logOut()
        case .notLive:
            result = "Account deletion isn't switched on yet. Nothing was deleted."
        case .failed(let m):
            result = "Could not delete your account: \(m). Nothing was deleted."
        }
        DevHooks.log("dev delete account result=\(result ?? "deleted")")
    }
}

/// The client half of account deletion. The server half is the jacked-delete-account Edge Function
/// (supabase/functions/jacked-delete-account): it checks the typed username against the caller's
/// own session and removes the backup, history, friendships, photo, profile and the auth user.
/// Live since 2026-11-08 (supabase/tests/delete_account_live_test.mjs). serverLive = false turns
/// the button back into a no-op that sends nothing.
enum AccountDeletion {
    static let serverLive = true
    static let functionPath = "functions/v1/jacked-delete-account"
    enum Outcome { case deleted, notLive, failed(String) }

    static func delete(auth: AuthStore) async -> Outcome {
        guard serverLive else { return .notLive }
        guard let s = await auth.validSession() else { return .failed("you're signed out") }
        do {
            _ = try await SupabaseHTTP().send("POST", functionPath, body: JSONValue.object(["confirm": .string(s.code)]), bearer: s.accessToken)
            return .deleted
        } catch let e as SupabaseError {
            return .failed(e.isNetwork ? "no connection" : e.message)
        } catch {
            return .failed(error.localizedDescription)
        }
    }
}

/// Version History (flag 12/19): opened from the Version notes row on Profile. Newest first, each version shows
/// its date, the web and iPhone version numbers it shipped as, and every note. Mirrors the PWA's #vnModal.
struct VersionHistorySheet: View {
    @Environment(\.dismiss) private var dismiss
    static func vnDate(_ d: String) -> String {
        let p = d.split(separator: "-"); guard p.count == 3, let m = Int(p[1]), let day = Int(p[2]) else { return d }
        return "\(m)/\(day)/\(p[0])"
    }
    var body: some View {
        let cur = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(Array(ReleaseNotes.all.enumerated()), id: \.offset) { i, e in
                        VStack(alignment: .leading, spacing: 8) {
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                Text(e.ios ?? e.pwa ?? "").font(Theme.body(Theme.fs16, .bold)).foregroundStyle(Theme.text)
                                if i == 0 || (e.ios != nil && e.ios == cur) {
                                    Text("CURRENT").font(Theme.body(Theme.fs11, .semibold)).tracking(0.6).foregroundStyle(Theme.accent)
                                }
                                Spacer(minLength: 0)
                                Text(Self.vnDate(e.date)).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                            }
                            Text([e.pwa.map { "Web " + $0 }, e.ios.map { "iPhone " + $0 }].compactMap { $0 }.joined(separator: " \u{00B7} "))
                                .font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                            VStack(alignment: .leading, spacing: 6) {
                                ForEach(Array(e.notes.enumerated()), id: \.offset) { _, n in
                                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                                        Text("\u{2022}").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                                        Text(n).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
                                    }
                                }
                            }
                        }
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(TileSurface())
                        .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border, lineWidth: 1))
                    }
                }
                .padding(.horizontal, 16).padding(.bottom, 24)
            }
            .background(Theme.sheetBg)
            .sheetScreen("Version History") { SheetCloseX { dismiss() } }
        }.blackNavBar()
    }
}


