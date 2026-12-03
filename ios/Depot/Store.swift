import SwiftUI

@MainActor @Observable
final class Store {
    /** The sample portfolio, shown without an account. Debug builds can start in it with `-demo YES`. */
    var demo = UserDefaults.standard.bool(forKey: "demo")
    var signedIn = API.shared.token != nil || UserDefaults.standard.bool(forKey: "demo")
    private var root: String { demo ? "/app/demo" : "/app" }
    var overview: Overview?
    var loading = false
    var error: String?
    var range: ChartRange = ChartRange(rawValue: UserDefaults.standard.string(forKey: "range") ?? "") ?? .y1 { didSet { UserDefaults.standard.set(range.rawValue, forKey: "range") } }
    var hideAmounts = UserDefaults.standard.bool(forKey: "hideAmounts") { didSet { UserDefaults.standard.set(hideAmounts, forKey: "hideAmounts") } }
    private var details: [String: HoldingDetail] = [:]
    private var xrayBase: Xray?
    private var lapse: LapseData?
    private var loadedAt = Date.distantPast

    private static let cacheURL = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "overview.json")

    init() {
        // The last state shows at once, fresh figures follow.
        if signedIn, !demo, let d = try? Data(contentsOf: Self.cacheURL) { overview = try? JSONDecoder().decode(Overview.self, from: d) }
    }

    var grid: DayGrid? { overview.flatMap { o in o.start.map { DayGrid(start: $0, count: o.value?.count ?? 0) } } }

    func load(refreshPrices: Bool = false) async {
        guard signedIn, !loading else { return }
        loading = true
        defer { loading = false }
        do {
            if refreshPrices, !demo {
                // The server fetches quotes within a budget per call, so it may take a few rounds.
                for round in 0..<8 {
                    let d = try await API.shared.data("/refresh", method: "POST", body: ["force": round == 0])
                    let left = ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any])?["remaining"] as? Int ?? 0
                    if left == 0 { break }
                }
            }
            let data = try await API.shared.data(root, auth: !demo, query: "lang=" + AppLanguage.code)
            overview = try JSONDecoder().decode(Overview.self, from: data)
            if !demo { try? data.write(to: Self.cacheURL, options: [.atomic, .completeFileProtection]) }
            details = [:]; xrayBase = nil; lapse = nil
            loadedAt = .now
            error = nil
        } catch let e as APIError where e.status == 401 && !demo {
            await signOut()
        } catch {
            self.error = (error as? URLError) != nil ? L("Keine Verbindung. Es wird der letzte Stand gezeigt.") : error.localizedDescription
        }
    }

    /** Reloads when the app comes back after a while. */
    func loadIfStale() async { if Date.now.timeIntervalSince(loadedAt) > 120 { await load() } }

    func detail(_ isin: String) async throws -> HoldingDetail {
        if let d = details[isin] { return d }
        let d: HoldingDetail = try await API.shared.get(root + "/holding/" + isin, auth: !demo, query: "lang=" + AppLanguage.code)
        details[isin] = d
        return d
    }

    /** Without a query the largest constituents, which are kept until the next reload. */
    func xray(query: String = "", fresh: Bool = false) async throws -> Xray {
        if query.isEmpty, !fresh, let x = xrayBase { return x }
        let q = query.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
        let x: Xray = try await API.shared.get(root + "/xray", auth: !demo, query: "lang=" + AppLanguage.code + (q.isEmpty ? "" : "&q=" + q))
        if query.isEmpty { xrayBase = x }
        return x
    }

    func timeline() async throws -> LapseData {
        if let l = lapse { return l }
        let l: LapseData = try await API.shared.get(root + "/timeline", auth: !demo)
        lapse = l
        return l
    }

    func didSignIn() async { demo = false; signedIn = true; await load() }

    func startDemo() async { demo = true; signedIn = true; await load() }

    func signOut() async {
        if !demo { await API.shared.signOut() }
        demo = false
        try? FileManager.default.removeItem(at: Self.cacheURL)
        Task { await LogoCache.shared.clear() }
        overview = nil; details = [:]; xrayBase = nil; lapse = nil; signedIn = false
    }
}
