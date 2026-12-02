import SwiftUI
import AuthenticationServices

struct LoginView: View {
    @Environment(Store.self) private var store
    @State private var code = ""
    @State private var busy = false
    @State private var error: String?
    @State private var showCode = false
    @State private var passkey = Passkey()
    @FocusState private var focused: Bool

    private var clean: String { String(code.uppercased().filter { $0.isLetter || $0.isNumber }.prefix(10)) }

    var body: some View {
        ZStack {
            Color.canvas.ignoresSafeArea()
            MeshGradient(width: 3, height: 3, points: [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.55, 0.42], [1, 0.5], [0, 1], [0.5, 1], [1, 1]],
                         colors: [Color(hex: 0x0b1a33), Color(hex: 0x10305e), Color(hex: 0x0a1424), Color(hex: 0x07090d), Color(hex: 0x123a5a), Color(hex: 0x07090d), Color(hex: 0x07090d), Color(hex: 0x07090d), Color(hex: 0x07090d)])
                .ignoresSafeArea().opacity(0.9)
            VStack(alignment: .leading, spacing: 0) {
                Spacer()
                if !showCode {
                    Image(systemName: "chart.line.uptrend.xyaxis").font(.system(size: 26, weight: .bold)).foregroundStyle(Color(hex: 0x4a94f5))
                        .frame(width: 60, height: 60).background(Color.white.opacity(0.08), in: .rect(cornerRadius: 18, style: .continuous))
                        .padding(.bottom, 22)
                }
                Text(showCode ? "Gerät koppeln" : "Dein Depot\nauf einen Blick").font(.system(size: showCode ? 30 : 38, weight: .bold, design: .rounded))
                    .fixedSize(horizontal: false, vertical: true)
                if !showCode {
                    Text("Wertentwicklung, Dividenden und Kurse, direkt aus deinem Depot auf \(API.shared.base.host() ?? "").").font(.body).foregroundStyle(Color.soft).padding(.top, 10)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 16)
                if showCode { codeEntry.transition(.move(edge: .bottom).combined(with: .opacity)) } else { buttons }
                if let error { Text(error).font(.footnote).foregroundStyle(Color.down).padding(.top, 12) }
            }
            .padding(24)
        }
        .animation(.smooth, value: showCode)
    }

    @ViewBuilder private var buttons: some View {
        VStack(spacing: 12) {
            Button { run { try await passkey.signIn() } } label: {
                Label("Mit Passkey anmelden", systemImage: "person.badge.key.fill").font(.headline).frame(maxWidth: .infinity).frame(height: 54)
            }
            .buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
            Button { showCode = true; focused = true } label: { Text("Mit Code von der Website koppeln").font(.subheadline.weight(.medium)).frame(maxWidth: .infinity).frame(height: 44) }
                .foregroundStyle(Color.soft)
        }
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
                Group { if busy { ProgressView() } else { Text("Verbinden").font(.headline) } }.frame(maxWidth: .infinity).frame(height: 54)
            }
            .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).disabled(clean.count != 10 || busy)
            Button { showCode = false; focused = false; error = nil } label: { Text("Zurück").font(.subheadline.weight(.medium)).frame(maxWidth: .infinity).frame(height: 40) }.foregroundStyle(Color.soft)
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
            catch let e as ASAuthorizationError { error = "Die Anmeldung mit Passkey hat nicht geklappt. Du kannst stattdessen einen Code von der Website nutzen. (\(e.code.rawValue))" }
            catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}
