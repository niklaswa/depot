import SwiftUI

/** Phone number and PIN for Trade Republic. They only ever live in the keychain of this device. */
enum TrLogin {
    static var phone: String? { Keychain.read("tr-phone") }
    static var pin: String? { Keychain.read("tr-pin") }
    static var isSet: Bool { phone != nil && pin != nil }

    static func save(phone: String, pin: String) {
        Keychain.write(phone, account: "tr-phone", unlockedOnly: true)
        Keychain.write(pin, account: "tr-pin", unlockedOnly: true)
    }

    static func clear() {
        Keychain.write(nil, account: "tr-phone")
        Keychain.write(nil, account: "tr-pin")
    }
}

/** Runs the sync on the server and signs in at Trade Republic first when its session has run out. */
@MainActor @Observable final class TrSync {
    enum Phase: Equatable { case idle, reading, signingIn, confirm, code, done(String), failed(String) }
    var phase = Phase.idle
    var hasLogin = TrLogin.isSet
    private var process = ""

    var busy: Bool { [.reading, .signingIn, .confirm].contains(phase) }

    func run(_ store: Store) async {
        guard !busy else { return }
        // Confirming happens in another app. iOS gives this one a little time to keep going in the background.
        let task = UIApplication.shared.beginBackgroundTask(withName: "tr-sync")
        defer { UIApplication.shared.endBackgroundTask(task) }
        do {
            phase = .reading
            do { try await read(store) }
            catch let e as APIError where e.status == 409 {
                // The server has no valid session at Trade Republic any more.
                guard let phone = TrLogin.phone, let pin = TrLogin.pin else { hasLogin = false; phase = .idle; return }
                phase = .signingIn
                let d = try await API.shared.data("/tr/login", method: "POST", body: ["phone": phone, "pin": pin])
                process = ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any])?["processId"] as? String ?? ""
                phase = .confirm
                try await wait(store)
            }
        } catch { fail(error) }
    }

    func submit(code: String, _ store: Store) async {
        phase = .confirm
        do { try await wait(store, code: code) } catch { fail(error) }
    }

    /** Requests break off while the app is in the background. Those are asked again instead of ending the sync. */
    private func send(_ path: String, _ body: [String: Any], until: Date) async throws -> [String: Any] {
        while true {
            do { return (try JSONSerialization.jsonObject(with: try await API.shared.data(path, method: "POST", body: body)) as? [String: Any]) ?? [:] }
            catch let e as URLError {
                guard Date.now < until else { throw e }
                try await Task.sleep(for: .seconds(1))
            }
        }
    }

    private func wait(_ store: Store, code: String? = nil) async throws {
        var send = code
        let until = Date.now.addingTimeInterval(300)
        while Date.now < until {
            var body: [String: Any] = ["processId": process]
            if let send { body["code"] = send }
            send = nil
            switch try await self.send("/tr/poll", body, until: until)["status"] as? String {
            case "done": phase = .reading; try await read(store); return
            case "code": phase = .code; return
            default: try await Task.sleep(for: .seconds(2))
            }
        }
        phase = .failed(L("Die Anmeldung wurde nicht rechtzeitig bestätigt."))
    }

    private func read(_ store: Store) async throws {
        let added = try await send("/tr/sync", [:], until: Date.now.addingTimeInterval(60))["added"] as? Int ?? 0
        phase = .done(added == 0 ? L("Alles aktuell, nichts Neues.") : added == 1 ? L("1 neue Buchung übernommen.") : L("\(added) neue Buchungen übernommen."))
        await store.load(refreshPrices: added > 0)
    }

    private func fail(_ error: Error) {
        phase = .failed((error as? URLError) != nil ? L("Keine Verbindung.") : error.localizedDescription)
    }
}

struct TrSyncCard: View {
    @Environment(Store.self) private var store
    @State private var sync = TrSync()
    @State private var editing = false
    @State private var code = ""

    private var status: String {
        switch sync.phase {
        case .idle: sync.hasLogin ? L("Holt neue Käufe, Dividenden und Zinsen.") : L("Hinterlege Handynummer und PIN, danach reicht ein Tipp.")
        case .reading: L("Lese Buchungen …")
        case .signingIn: L("Melde an …")
        case .confirm: L("Bestätige die Anmeldung in der Trade-Republic-App.")
        case .code: L("Gib den Code aus deiner Authenticator-App ein.")
        case .done(let text), .failed(let text): text
        }
    }

    var body: some View {
        SectionTitle(text: "Trade Republic")
        Card {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 12) {
                    Image(systemName: "arrow.triangle.2.circlepath").font(.system(size: 15, weight: .semibold)).foregroundStyle(Color.series[0])
                        .frame(width: 40, height: 40).background(Color.series[0].opacity(0.16), in: .circle)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Buchungen abgleichen").font(.subheadline.weight(.semibold))
                        Text(status).font(.caption).foregroundStyle(statusColor).fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                }
                if sync.phase == .code {
                    HStack(spacing: 10) {
                        TextField("Code", text: $code).keyboardType(.numberPad).textContentType(.oneTimeCode).font(.body.monospacedDigit())
                            .padding(.horizontal, 14).frame(height: 44).background(Color.white.opacity(0.07), in: .rect(cornerRadius: 12, style: .continuous))
                        Button("Senden") { let c = code; code = ""; Task { await sync.submit(code: c, store) } }
                            .font(.subheadline.weight(.semibold)).disabled(code.count < 4)
                    }
                }
                Button { if sync.hasLogin { Task { await sync.run(store) } } else { editing = true } } label: {
                    Group { if sync.busy { ProgressView().tint(.black) } else { Text(sync.hasLogin ? LocalizedStringKey("Jetzt aktualisieren") : LocalizedStringKey("Einrichten")).font(.subheadline.weight(.semibold)) } }
                        .frame(maxWidth: .infinity).frame(height: 44).foregroundStyle(Color.black).background(Color.white, in: .rect(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(.plain).disabled(sync.busy)
                if sync.hasLogin {
                    Button { editing = true } label: { Text("Zugangsdaten ändern").font(.footnote.weight(.medium)).frame(maxWidth: .infinity).contentShape(.rect) }
                        .buttonStyle(.plain).foregroundStyle(Color.soft).disabled(sync.busy)
                }
            }
        }
        .animation(.smooth(duration: 0.25), value: sync.phase)
        .sensoryFeedback(trigger: sync.phase) { _, new in
            if case .done = new { return .success }
            if case .failed = new { return .error }
            return nil
        }
        .sheet(isPresented: $editing) { TrLoginSheet { sync.hasLogin = TrLogin.isSet; sync.phase = .idle } }
    }

    private var statusColor: Color {
        switch sync.phase {
        case .failed: .down
        case .done: .up
        default: .soft
        }
    }
}

private struct TrLoginSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var phone = TrLogin.phone ?? "+49"
    @State private var pin = ""
    var changed: () -> Void

    private var cleanPhone: String { phone.filter { $0 == "+" || $0.isNumber } }
    private var valid: Bool { cleanPhone.hasPrefix("+") && cleanPhone.count >= 9 && pin.count == 4 && pin.allSatisfy(\.isNumber) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    field("Handynummer") { TextField("+49 …", text: $phone).keyboardType(.phonePad).textContentType(.telephoneNumber) }
                    field("PIN") { SecureField("4 Ziffern", text: $pin).keyboardType(.numberPad).onChange(of: pin) { _, v in if v.count > 4 { pin = String(v.prefix(4)) } } }
                    Text("Beides liegt nur im Schlüsselbund dieses iPhones. Zum Anmelden geht es verschlüsselt über \(API.shared.base.host() ?? "") an Trade Republic und wird dort nicht gespeichert. Jede Anmeldung bestätigst du in der Trade-Republic-App.")
                        .font(.footnote).foregroundStyle(Color.soft).fixedSize(horizontal: false, vertical: true)
                    Button { TrLogin.save(phone: cleanPhone, pin: pin); changed(); dismiss() } label: {
                        Text("Speichern").font(.body.weight(.semibold)).frame(maxWidth: .infinity).frame(height: 50)
                            .foregroundStyle(Color.black).background(Color.white.opacity(valid ? 1 : 0.35), in: .rect(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(.plain).disabled(!valid).padding(.top, 4)
                    if TrLogin.isSet {
                        Button(role: .destructive) {
                            TrLogin.clear(); changed(); dismiss()
                            Task { _ = try? await API.shared.data("/tr", method: "DELETE") }
                        } label: { Text("Zugangsdaten entfernen").font(.subheadline.weight(.medium)).frame(maxWidth: .infinity).frame(height: 40).contentShape(.rect) }
                            .buttonStyle(.plain).foregroundStyle(Color.down)
                    }
                }
                .padding(20)
            }
            .background(Color.canvas)
            .navigationTitle("Trade Republic")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
        .preferredColorScheme(.dark)
    }

    private func field<F: View>(_ label: LocalizedStringKey, @ViewBuilder _ input: () -> F) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.footnote).foregroundStyle(Color.soft)
            input().font(.body.monospacedDigit()).padding(.horizontal, 14).frame(height: 48).background(Color.white.opacity(0.07), in: .rect(cornerRadius: 12, style: .continuous))
        }
    }
}
