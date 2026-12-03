import SwiftUI
import AuthenticationServices

struct LoginView: View {
    @Environment(Store.self) private var store
    @State private var code = ""
    @State private var busy = false
    @State private var error: String?
    @State private var showCode = false
    @State private var page = 0
    @State private var passkey = Passkey()
    @FocusState private var focused: Bool

    private var clean: String { String(code.uppercased().filter { $0.isLetter || $0.isNumber }.prefix(10)) }

    var body: some View {
        ZStack {
            Color.canvas.ignoresSafeArea()
            MeshGradient(width: 3, height: 3, points: [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.6, 0.38], [1, 0.5], [0, 1], [0.5, 1], [1, 1]],
                         colors: [Color(hex: 0x081326), Color(hex: 0x0c2547), Color(hex: 0x081326), Color(hex: 0x07090d), Color(hex: 0x0d2c44), Color(hex: 0x07090d), Color(hex: 0x07090d), Color(hex: 0x07090d), Color(hex: 0x07090d)])
                .ignoresSafeArea().opacity(0.8)
            VStack(alignment: .leading, spacing: 0) {
                if !showCode {
                    Onboarding(page: $page).transition(.opacity)
                    PageDots(page: page, count: Onboarding.count).padding(.horizontal, 24).padding(.top, 18)
                    buttons.padding(.horizontal, 24).padding(.top, 22)
                } else {
                    Group {
                        Spacer()
                        Text("Gerät koppeln").font(.system(size: 30, weight: .bold, design: .rounded))
                        Spacer(minLength: 16)
                        codeEntry
                    }
                    .padding(.horizontal, 24).transition(.move(edge: .bottom).combined(with: .opacity))
                }
                if let error { Text(error).font(.footnote).foregroundStyle(Color.down).padding(.top, 12).padding(.horizontal, 24) }
            }
            .padding(.bottom, 12)
        }
        .animation(.smooth, value: showCode)
    }

    @ViewBuilder private var buttons: some View {
        VStack(spacing: 10) {
            Button { run { try await passkey.signIn() } } label: {
                Label("Mit Passkey anmelden", systemImage: "person.badge.key.fill").font(.body.weight(.semibold)).frame(maxWidth: .infinity).frame(height: 50)
                    .foregroundStyle(Color.black).background(Color.white, in: .rect(cornerRadius: 14, style: .continuous))
            }
            Button { Task { await store.startDemo() } } label: {
                Text("Beispieldepot ansehen").font(.body.weight(.medium)).frame(maxWidth: .infinity).frame(height: 50)
                    .foregroundStyle(Color.white).background(Color.white.opacity(0.1), in: .rect(cornerRadius: 14, style: .continuous))
            }
            Button { showCode = true; focused = true } label: { Text("Mit Code von der Website koppeln").font(.footnote.weight(.medium)).frame(maxWidth: .infinity).frame(height: 40).contentShape(.rect) }
                .foregroundStyle(Color.soft)
        }
        .buttonStyle(.plain)
        .disabled(busy)
    }

    @ViewBuilder private var codeEntry: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Öffne auf der Website dein Konto und tippe auf „Code anzeigen“.").font(.subheadline).foregroundStyle(Color.soft)
                .fixedSize(horizontal: false, vertical: true)
            TextField("Code", text: $code)
                .font(.system(size: 26, weight: .semibold, design: .monospaced)).kerning(3).multilineTextAlignment(.center)
                .textInputAutocapitalization(.characters).autocorrectionDisabled().textContentType(.oneTimeCode).submitLabel(.go)
                .focused($focused)
                .padding(.vertical, 14).background(Color.white.opacity(0.07), in: .rect(cornerRadius: 16, style: .continuous))
                // Only rewrite the text when it has to change, a rewrite per keystroke drops fast input.
                .onChange(of: code) { _, _ in if code != clean { code = clean } }
                .onSubmit(connect)
            Button(action: connect) {
                Group { if busy { ProgressView().tint(.black) } else { Text("Verbinden").font(.body.weight(.semibold)) } }.frame(maxWidth: .infinity).frame(height: 50)
                    .foregroundStyle(Color.black).background(Color.white.opacity(clean.count == 10 ? 1 : 0.35), in: .rect(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain).disabled(clean.count != 10 || busy)
            Button { showCode = false; focused = false; error = nil } label: { Text("Zurück").font(.subheadline.weight(.medium)).frame(maxWidth: .infinity).frame(height: 40).contentShape(.rect) }.buttonStyle(.plain).foregroundStyle(Color.soft)
        }
    }

    private func connect() {
        guard clean.count == 10 else { return }
        run { try await API.shared.claim(code: clean, device: UIDevice.current.name) }
    }

    private func run(_ work: @escaping () async throws -> Void) {
        busy = true; error = nil
        Task {
            do { try await work(); focused = false; await store.didSignIn() }
            catch let e as ASAuthorizationError where e.code == .canceled { error = nil }
            catch let e as ASAuthorizationError { error = L("Die Anmeldung mit Passkey hat nicht geklappt. Du kannst stattdessen einen Code von der Website nutzen. (\(e.code.rawValue))") }
            catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

