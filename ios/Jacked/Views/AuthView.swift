import SwiftUI
import UniformTypeIdentifiers

/// Login / sign-up, the native version of the PWA's onboarding steps ob0 (Log in) and
/// ob1 (Pick your username). Same copy, same rules, same server calls.
struct AuthView: View {
    @EnvironmentObject private var auth: AuthStore
    @State private var mode: Mode = .login

    enum Mode { case login, signup, reset }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                // .ob-logo: 64pt Barlow Condensed Black, teal, 2pt tracking.
                Text("JACKED.")
                    .font(Theme.heading(Theme.fsX64, .black))   // JACKED wordmark: original Black (900)
                    .tracking(2)
                    .foregroundStyle(Theme.accent)
                    .padding(.bottom, 8)
                Text("Your personal lifting companion")
                    .font(Theme.body(Theme.fs16))
                    .foregroundStyle(Theme.text2)
                    .padding(.bottom, 40)

                Group {
                    switch mode {
                    case .login: LoginForm(switchToSignup: { switchMode(.signup) }, switchToReset: { switchMode(.reset) })
                    case .signup: SignupForm(switchToLogin: { switchMode(.login) })
                    case .reset: ResetForm(switchToLogin: { switchMode(.login) })
                    }
                }
                .frame(maxWidth: 380)
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 48)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Theme.bg.ignoresSafeArea())
    }

    private func switchMode(_ m: Mode) {
        auth.message = nil
        withAnimation(.easeOut(duration: 0.2)) { mode = m }
    }
}

private struct LoginForm: View {
    @EnvironmentObject private var auth: AuthStore
    var switchToSignup: () -> Void
    var switchToReset: () -> Void

    @State private var identifier = ""
    @State private var password = ""
    @FocusState private var focus: Field?
    enum Field { case user, pass }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            StepTitle("Log in",
                      sub: "Enter your username or email and password to sign in to your account.")

            TextField("", text: $identifier, prompt: Text("@username or email").foregroundColor(Theme.muted))
                .textContentType(.username)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.emailAddress)
                .submitLabel(.next)
                .focused($focus, equals: .user)
                .onSubmit { focus = .pass }
                .modifier(JackedFieldStyle(focused: focus == .user))

            PasswordField(placeholder: "Password", text: $password, isNew: false,
                          focus: $focus, field: .pass)
                .submitLabel(.go)
                .onSubmit(submit)

            FormMessage()

            Button(action: submit) {
                BusyLabel(title: "Log in", busyTitle: "Logging in…")
            }
            .buttonStyle(AccentButtonStyle())
            .disabled(auth.busy)

            SwitchLine(prompt: "Forgot your password?", action: "Reset it", tap: switchToReset)
            SwitchLine(prompt: "Don't have an account?", action: "Sign up", tap: switchToSignup)
            RestoreLink()
        }
    }

    private func submit() {
        focus = nil
        Task { await auth.logIn(identifier: identifier, password: password) }
    }
}

private struct SignupForm: View {
    @EnvironmentObject private var auth: AuthStore
    var switchToLogin: () -> Void

    @State private var username = ""
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    @State private var confirm = ""
    @FocusState private var focus: Field?
    enum Field { case user, name, email, pass, confirm }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            StepTitle("Pick your username", sub: "This is your unique handle — friends add you by it")

            TextField("", text: $username, prompt: Text("@username").foregroundColor(Theme.muted))
                .textContentType(.username)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focus, equals: .user)
                .onSubmit { focus = .name }
                .modifier(JackedFieldStyle(focused: focus == .user))
                .onChange(of: username) { _, v in
                    // Same 20-character cap as the PWA's maxlength, on the handle itself.
                    if v.count > 21 { username = String(v.prefix(21)) }
                }

            TextField("", text: $name, prompt: Text("Display name (shown on leaderboard)").foregroundColor(Theme.muted))
                .textContentType(.name)
                .focused($focus, equals: .name)
                .onSubmit { focus = .email }
                .modifier(JackedFieldStyle(focused: focus == .name))

            TextField("", text: $email, prompt: Text("Email (optional — lets you log in with it too)").foregroundColor(Theme.muted))
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focus, equals: .email)
                .onSubmit { focus = .pass }
                .modifier(JackedFieldStyle(focused: focus == .email))

            PasswordField(placeholder: "Password (8+ characters)", text: $password, isNew: true,
                          focus: $focus, field: .pass)
                .onSubmit { focus = .confirm }

            PasswordField(placeholder: "Confirm password", text: $confirm, isNew: true,
                          focus: $focus, field: .confirm)
                .submitLabel(.go)
                .onSubmit(submit)

            FormMessage()

            Button(action: submit) {
                BusyLabel(title: "Continue →", busyTitle: "Creating account…")
            }
            .buttonStyle(AccentButtonStyle())
            .disabled(auth.busy)

            SwitchLine(prompt: "Already have an account?", action: "Log in", tap: switchToLogin)
        }
    }

    private func submit() {
        focus = nil
        let code = Username.normalize(username)
        Task {
            WelcomeStep.pendingCode = code   // ob3 "You're all set" shows once this account opens
            await auth.signUp(username: username, name: name, email: email,
                              password: password, confirm: confirm)
            if auth.session?.code != code { WelcomeStep.pendingCode = nil }
        }
    }
}

private struct ResetForm: View {
    @EnvironmentObject private var auth: AuthStore
    var switchToLogin: () -> Void

    @State private var identifier = ""
    @State private var token = ""
    @State private var password = ""
    @State private var confirm = ""
    @State private var haveCode = false
    @State private var done = false
    @FocusState private var focus: Field?
    enum Field { case user, token, pass, confirm }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if done {
                StepTitle("Password changed", sub: "Log in with your new password.")
                Button(action: switchToLogin) { Text("Back to log in") }
                    .buttonStyle(AccentButtonStyle())
            } else if !haveCode {
                StepTitle("Reset your password",
                          sub: "Enter your username or the email on your account. If it has an email, we send a reset link and code there. Accounts without an email can't reset by email.")
                TextField("", text: $identifier, prompt: Text("@username or email").foregroundColor(Theme.muted))
                    .textContentType(.username)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.emailAddress)
                    .submitLabel(.go)
                    .focused($focus, equals: .user)
                    .onSubmit(sendRequest)
                    .modifier(JackedFieldStyle(focused: focus == .user))
                FormMessage()
                Button(action: sendRequest) { BusyLabel(title: "Send reset link", busyTitle: "Sending…") }
                    .buttonStyle(AccentButtonStyle())
                    .disabled(auth.busy)
                SwitchLine(prompt: "Already have a code?", action: "Enter it", tap: { auth.message = nil; haveCode = true })
                SwitchLine(prompt: "Remembered it?", action: "Log in", tap: switchToLogin)
            } else {
                StepTitle("Choose a new password",
                          sub: "Paste the code (or the whole link) from the email, then pick a new password (8 to 72 characters). It works once and expires after 30 minutes.")
                TextField("", text: $token, prompt: Text("Reset code or link").foregroundColor(Theme.muted))
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .focused($focus, equals: .token)
                    .onSubmit { focus = .pass }
                    .modifier(JackedFieldStyle(focused: focus == .token))
                PasswordField(placeholder: "New password (8+ characters)", text: $password, isNew: true,
                              focus: $focus, field: .pass)
                    .onSubmit { focus = .confirm }
                PasswordField(placeholder: "Confirm new password", text: $confirm, isNew: true,
                              focus: $focus, field: .confirm)
                    .submitLabel(.go)
                    .onSubmit(sendConfirm)
                FormMessage()
                Button(action: sendConfirm) { BusyLabel(title: "Set new password", busyTitle: "Saving…") }
                    .buttonStyle(AccentButtonStyle())
                    .disabled(auth.busy)
                SwitchLine(prompt: "Need a new code?", action: "Request one", tap: { auth.message = nil; haveCode = false })
            }
        }
    }

    private func sendRequest() {
        focus = nil
        Task { if await auth.requestPasswordReset(identifier: identifier) { haveCode = true } }
    }

    private func sendConfirm() {
        focus = nil
        Task { if await auth.confirmPasswordReset(token: token, password: password, confirm: confirm) { done = true } }
    }
}

// MARK: - Pieces

private struct StepTitle: View {
    let title: String
    let sub: String
    init(_ title: String, sub: String) { self.title = title; self.sub = sub }

    var body: some View {
        VStack(spacing: 8) {
            Text(title)
                .font(Theme.heading(Theme.fs24, .bold))
                .foregroundStyle(Theme.text)
            Text(sub)
                .font(Theme.body(Theme.fs13))
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.bottom, 8)
    }
}

/// Password input with the PWA's eye toggle (.pw-tog).
private struct PasswordField<Field: Hashable>: View {
    let placeholder: String
    @Binding var text: String
    let isNew: Bool
    var focus: FocusState<Field?>.Binding
    let field: Field
    @State private var revealed = false

    var body: some View {
        HStack(spacing: 8) {
            Group {
                if revealed {
                    TextField("", text: $text, prompt: Text(placeholder).foregroundColor(Theme.muted))
                } else {
                    SecureField("", text: $text, prompt: Text(placeholder).foregroundColor(Theme.muted))
                }
            }
            .textContentType(isNew ? .newPassword : .password)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .focused(focus, equals: field)

            Button {
                revealed.toggle()
                focus.wrappedValue = field   // the swap replaces the field; keep the keyboard up
            } label: {
                SFIcon(revealed ? "eye.slash" : "eye", 15)
                    .foregroundStyle(Theme.muted)
                    .frame(width: 34, height: 24)
                    .tapTarget(Rectangle(), width: 34, height: 24)
            }
            .buttonStyle(.hapticPlain)
            .accessibilityLabel(revealed ? "Hide password" : "Show password")
        }
        .modifier(JackedFieldStyle(focused: focus.wrappedValue == field))
    }
}

/// The PWA's #loginMsg line (orange, 12pt).
private struct FormMessage: View {
    @EnvironmentObject private var auth: AuthStore
    var body: some View {
        if let m = auth.message {
            Text(m)
                .font(Theme.body(Theme.fs13))
                .foregroundStyle(Theme.orange)
                .frame(maxWidth: .infinity, alignment: .leading)
                .transition(.opacity)
        }
    }
}

private struct BusyLabel: View {
    @EnvironmentObject private var auth: AuthStore
    let title: String
    let busyTitle: String
    var body: some View {
        HStack(spacing: 8) {
            if auth.busy { ProgressView().tint(Theme.onAccent) }
            Text(auth.busy ? busyTitle : title)
        }
    }
}

/// ob0's "Restore from a backup file". The iPhone keeps data on the account, so the file is read now
/// and laid over the account (importJsonBackup's applyBundle) right after you log in or sign up.
@MainActor
enum PendingRestore {
    static var bundle: [String: JSONValue]?
    static func take() -> [String: JSONValue]? { defer { bundle = nil }; return bundle }
}

private struct RestoreLink: View {
    @State private var picking = false
    @State private var note: String?
    @State private var good = false
    var body: some View {
        VStack(spacing: 6) {
            Button("Restore from a backup file") { picking = true }
                .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).underline()
                .buttonStyle(.hapticPlain).padding(.vertical, 8).contentShape(Rectangle())
            if let note {
                Text(note).font(Theme.body(Theme.fs13)).foregroundStyle(good ? Theme.accent : Theme.orange).multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
        .fileImporter(isPresented: $picking, allowedContentTypes: [.json, .plainText, .text, .data]) { r in
            guard case .success(let url) = r else { return }
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            guard let d = try? Data(contentsOf: url) else { note = "Could not read that file"; good = false; return }
            switch ImportMath.parseBackup(String(decoding: d, as: UTF8.self)) {
            case .invalid: note = "Invalid backup file"; good = false
            case .noData: note = "No Jacked data found in file"; good = false
            case .bundle(let b):
                PendingRestore.bundle = b
                note = "Backup loaded. Log in or sign up and it is restored to that account."; good = true
            }
        }
    }
}

/// ob3: "You're all set" after sign-up, with Copy Username and Start Training.
struct WelcomeStep: View {
    static var pendingCode: String?
    let code: String
    let done: () -> Void
    @State private var copied = false
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            JIcon("checkcircle", 32).foregroundStyle(Theme.green).padding(.bottom, 10)
            Text("You're all set").font(Theme.heading(Theme.fs24, .bold)).foregroundStyle(Theme.text).padding(.bottom, 8)
            Text("Share your username so friends can add you").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).padding(.bottom, 16)
            VStack(spacing: 6) {
                Text("YOUR USERNAME").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                Text(code).font(Theme.heading(Theme.fs24, .bold)).tracking(1).foregroundStyle(Theme.accent)
            }
            .frame(maxWidth: .infinity).padding(.vertical, 18)
            .background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radius))
            .padding(.bottom, 16)
            Button { UIPasteboard.general.string = code; copied = true } label: { Text(copied ? "Copied" : "Copy Username") }
                .buttonStyle(OutlinedButtonStyle()).padding(.bottom, 10)
            Button(action: done) { Text("Start Training \u{2192}") }.buttonStyle(AccentButtonStyle())
        }
        .frame(maxWidth: 380)
        .padding(.horizontal, 24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.bg.ignoresSafeArea())
    }
}

private struct SwitchLine: View {
    let prompt: String
    let action: String
    let tap: () -> Void
    var body: some View {
        HStack(spacing: 4) {
            Text(prompt).foregroundStyle(Theme.muted)
            Button(action, action: tap)
                .foregroundStyle(Theme.accent)
                .fontWeight(.semibold)
                .underline()
                .buttonStyle(.hapticPlain).padding(.vertical, 8).contentShape(Rectangle()).padding(.vertical, -8)
        }
        .font(Theme.body(Theme.fs13))
        .frame(maxWidth: .infinity)
        .padding(.top, 10)
    }
}

#Preview {
    AuthView().environmentObject(AuthStore())
}
