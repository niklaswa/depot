import SwiftUI

@MainActor @Observable
final class Store {
    var signedIn = API.shared.token != nil
    var overview: Overview?
    var loading = false
    var error: String?
    var range: ChartRange = ChartRange(rawValue: UserDefaults.standard.string(forKey: "range") ?? "") ?? .y1 { didSet { UserDefaults.standard.set(range.rawValue, forKey: "range") } }
    var hideAmounts = UserDefaults.standard.bool(forKey: "hideAmounts") { didSet { UserDefaults.standard.set(hideAmounts, forKey: "hideAmounts") } }
    private var details: [String: HoldingDetail] = [:]
    private var loadedAt = Date.distantPast

    private static let cacheURL = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "overview.json")

    init() {
        // The last state shows at once, fresh figures follow.
        if signedIn, let d = try? Data(contentsOf: Self.cacheURL) { overview = try? JSONDecoder().decode(Overview.self, from: d) }
    }

    var grid: DayGrid? { overview.flatMap { o in o.start.map { DayGrid(start: $0, count: o.value?.count ?? 0) } } }

    func load(refreshPrices: Bool = false) async {
        guard signedIn, !loading else { return }
        loading = true
        defer { loading = false }
        do {
            if refreshPrices {
                // The server fetches quotes within a budget per call, so it may take a few rounds.
                for round in 0..<8 {
                    let d = try await API.shared.data("/refresh", method: "POST", body: ["force": round == 0])
                    let left = ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any])?["remaining"] as? Int ?? 0
                    if left == 0 { break }
                }
            }
            let data = try await API.shared.data("/app")
            overview = try JSONDecoder().decode(Overview.self, from: data)
            try? data.write(to: Self.cacheURL, options: [.atomic, .completeFileProtection])
            details = [:]
            loadedAt = .now
            error = nil
        } catch let e as APIError where e.status == 401 {
            await signOut()
        } catch {
            self.error = (error as? URLError) != nil ? "Keine Verbindung. Es wird der letzte Stand gezeigt." : error.localizedDescription
        }
    }

    /** Reloads when the app comes back after a while. */
    func loadIfStale() async { if Date.now.timeIntervalSince(loadedAt) > 120 { await load() } }

    func detail(_ isin: String) async throws -> HoldingDetail {
        if let d = details[isin] { return d }
        let d: HoldingDetail = try await API.shared.get("/app/holding/" + isin)
        details[isin] = d
        return d
    }

    func didSignIn() async { signedIn = true; await load() }

    func signOut() async {
        await API.shared.signOut()
        try? FileManager.default.removeItem(at: Self.cacheURL)
        Task { await LogoCache.shared.clear() }
        overview = nil; details = [:]; signedIn = false
    }
}
