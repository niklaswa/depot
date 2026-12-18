import AuthenticationServices
import SwiftUI

enum SyncPhase: Equatable { case idle, working(String), done(String), failed(String) }

/** One account source with its state and a button, shared by banks and brokers. */
struct SyncCard: View {
    var brand: String?
    var name: String
    var title: LocalizedStringKey
    var hint: String
    var phase: SyncPhase
    var action: LocalizedStringKey
    var run: () -> Void
    var secondary: (label: LocalizedStringKey, run: () -> Void)?

    private var busy: Bool { if case .working = phase { true } else { false } }
    private var status: String {
        switch phase {
        case .idle: hint
        case .working(let t), .done(let t), .failed(let t): t
        }
    }
    private var tone: Color {
        switch phase {
        case .failed: .down
        case .done: .up
        default: .soft
        }
    }

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 12) {
                    Logo(brand: brand, name: name, size: 40, symbol: "building.columns")
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title).font(.subheadline.weight(.semibold))
                        Text(status).font(.caption).foregroundStyle(tone).fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                }
                Button(action: run) {
                    Group { if busy { ProgressView().tint(.black) } else { Text(action).font(.subheadline.weight(.semibold)) } }
                        .frame(maxWidth: .infinity).frame(height: 44).foregroundStyle(Color.black).background(Color.white, in: .rect(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(.plain).disabled(busy)
                if let secondary {
                    Button(action: secondary.run) { Text(secondary.label).font(.footnote.weight(.medium)).frame(maxWidth: .infinity).contentShape(.rect) }
                        .buttonStyle(.plain).foregroundStyle(Color.soft).disabled(busy)
                }
            }
        }
        .animation(.smooth(duration: 0.25), value: phase)
        .sensoryFeedback(trigger: phase) { _, new in
            if case .done = new { return .success }
            if case .failed = new { return .error }
            return nil
        }
    }
}

private func object(_ d: Data) -> [String: Any] { ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any]) ?? [:] }

private func problem(_ error: Error) -> SyncPhase {
    // Closing the browser sheet is a decision, not a fault.
    if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin { return .idle }
    return .failed(error is URLError ? L("Keine Verbindung.") : error.localizedDescription)
}

/** Balance and transactions of a bank connected with the holder's consent, C24 for instance. */
struct BankSyncCard: View {
    @Environment(Store.self) private var store
    @State private var phase = SyncPhase.idle
    @State private var expired: Bool
    var accounts: [Overview.Account]

    init(accounts: [Overview.Account]) {
        self.accounts = accounts
        _expired = State(initialValue: accounts.contains { $0.expired == true })
    }

    private var bank: String { accounts.first?.bank ?? "" }
    private var hint: String {
        if expired { return L("Die Freigabe bei der Bank ist abgelaufen.") }
        let at = accounts.map(\.at).min() ?? 0
        return at > 0 ? L("Stand \(Date(timeIntervalSince1970: at / 1000).formatted(.dateTime.day().month().hour().minute().locale(AppLanguage.locale)))") : L("Noch nicht abgerufen.")
    }

    var body: some View {
        SectionTitle(text: LocalizedStringKey(bank))
        SyncCard(brand: accounts.first?.brand, name: bank, title: "Kontostand und Umsätze", hint: hint, phase: phase,
                 action: expired ? "Neu verbinden" : "Jetzt aktualisieren", run: { Task { if expired { await connect() } else { await sync() } } })
    }

    private func sync() async {
        phase = .working(L("Rufe Umsätze ab …"))
        do { await finish(object(try await API.shared.data("/bank/sync", method: "POST", body: [:], timeout: 120))) } catch { phase = problem(error) }
    }

    /** The consent page belongs to the bank; it returns to the website's address, which this app may receive. */
    private func connect() async {
        phase = .working(L("Öffne die Freigabe der Bank …"))
        do {
            let api = API.shared
            guard let url = (object(try await api.data("/bank/connect", method: "POST", body: ["bank": bank]))["url"] as? String).flatMap(URL.init(string:)), let host = api.base.host() else { throw APIError(message: L("Unerwartete Antwort")) }
            let answer = try await WebSignIn().open(url, callback: .https(host: host, path: "/bank-callback"))
            let items = URLComponents(url: answer, resolvingAgainstBaseURL: false)?.queryItems ?? []
            guard let code = items.first(where: { $0.name == "code" })?.value, let state = items.first(where: { $0.name == "state" })?.value else { throw APIError(message: L("Die Bank hat die Freigabe abgelehnt.")) }
            phase = .working(L("Rufe Umsätze ab …"))
            await finish(object(try await api.data("/bank/session", method: "POST", body: ["code": code, "state": state], timeout: 120)))
        } catch { phase = problem(error) }
    }

    private func finish(_ r: [String: Any]) async {
        let failed = r["failed"] as? Int ?? 0
        await store.load()
        if r["expired"] as? Int ?? 0 > 0 { expired = true; phase = .failed(L("Die Freigabe bei der Bank ist abgelaufen.")) }
        else if failed > 0 { phase = .failed(L("Die Bank hat nicht alle Konten geliefert. Versuch es später noch einmal.")) }
        else { expired = false; phase = .done(L("Alles aktuell.")) }
    }
}

struct ScalableSyncCard: View {
    @Environment(Store.self) private var store
    @State private var phase = SyncPhase.idle
    @State private var connected = ScalableAuth.isSet

    var body: some View {
        SectionTitle(text: "Scalable Capital")
        SyncCard(brand: "scalable", name: "Scalable Capital", title: "Erträge und Konten abgleichen",
                 hint: connected ? L("Holt Dividenden, Zinsen und Kontostände.") : L("Du meldest dich direkt bei Scalable an, etwa einmal pro Woche."),
                 phase: phase, action: connected ? "Jetzt aktualisieren" : "Anmelden", run: { Task { await run() } },
                 secondary: connected ? (label: "Anmeldung entfernen", run: { ScalableAuth.clear(); connected = false; phase = .idle }) : nil)
    }

    private func run() async {
        // Confirming happens in another app. iOS gives this one a little time to keep going in the background.
        let task = UIApplication.shared.beginBackgroundTask(withName: "sc-sync")
        defer { UIApplication.shared.endBackgroundTask(task) }
        do {
            phase = .working(L("Lese Buchungen …"))
            var token = try await ScalableAuth.token()
            var fresh = false
            if token == nil { token = try await signIn(); fresh = true }
            do { try await read(token!) }
            catch let e as APIError where e.status == 409 && !fresh {
                ScalableAuth.clear()
                try await read(try await signIn())
            }
        } catch { connected = ScalableAuth.isSet; phase = problem(error) }
    }

    private func signIn() async throws -> String {
        phase = .working(L("Melde dich bei Scalable an und bestätige in der Scalable-App."))
        let token = try await ScalableAuth.signIn()
        connected = true
        phase = .working(L("Lese Buchungen …"))
        return token
    }

    private func read(_ token: String) async throws {
        let r = object(try await API.shared.data("/sc/sync", method: "POST", body: ["token": token], timeout: 120))
        let added = r["added"] as? Int ?? 0, trades = r["trades"] as? Int ?? 0, more = r["more"] as? Int ?? 0
        var text = added == 0 ? L("Konten aktuell, keine neuen Erträge.") : added == 1 ? L("1 neue Buchung übernommen.") : L("\(added) neue Buchungen übernommen.")
        if more > 0 { text += " " + L("Es gibt noch mehr, tippe noch einmal.") }
        if trades > 0 { text += " " + L("Käufe und Verkäufe werden noch nicht übernommen.") }
        await store.load(refreshPrices: added > 0)
        phase = .done(text)
    }
}
