import Foundation
import Security

struct APIError: LocalizedError { var message: String; var status = 0; var errorDescription: String? { message } }

/** Talks to the Depot website, which does all the calculating. */
final class API {
    static let shared = API()
    /** Debug builds can point at a local server with the launch argument `-server http://localhost:8787`. */
    let base: URL = {
        #if DEBUG
        if let s = UserDefaults.standard.string(forKey: "server"), let u = URL(string: s) { return u }
        #endif
        return URL(string: "https://depot.niklas.top")!
    }()
    private let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 30
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c)
    }()
    var token: String? = Keychain.read() { didSet { Keychain.write(token) } }

    func data(_ path: String, method: String = "GET", body: [String: Any]? = nil, auth: Bool = true, query: String? = nil, timeout: TimeInterval = 30) async throws -> Data {
        var url = base.appending(path: "api" + path)
        if let query, var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) { parts.percentEncodedQuery = query; url = parts.url ?? url }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = timeout
        if auth, let token { req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if let body { req.httpBody = try JSONSerialization.data(withJSONObject: body); req.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let (data, res) = try await session.data(for: req)
        let status = (res as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let msg = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
            // Server messages are German, the catalog translates the ones it knows.
            throw APIError(message: status == 401 ? L("Bitte melde dich erneut an.") : msg.map { L(String.LocalizationValue($0)) } ?? L("Fehler \(status)"), status: status)
        }
        return data
    }

    func get<T: Decodable>(_ path: String, auth: Bool = true, query: String? = nil) async throws -> T { try JSONDecoder().decode(T.self, from: try await data(path, auth: auth, query: query)) }

    /** Trades a pairing code from the website for a device token. */
    func claim(code: String, device: String) async throws {
        let data = try await data("/app/claim", method: "POST", body: ["code": code, "name": device], auth: false)
        guard let t = (try JSONSerialization.jsonObject(with: data) as? [String: Any])?["token"] as? String else { throw APIError(message: L("Unerwartete Antwort")) }
        token = t
    }

    /** After a passkey sign-in the session cookie is swapped for a device token and dropped. */
    func adoptSession(device: String) async throws {
        let data = try await data("/app/pair", method: "POST", body: [:], auth: false)
        guard let code = (try JSONSerialization.jsonObject(with: data) as? [String: Any])?["code"] as? String else { throw APIError(message: L("Unerwartete Antwort")) }
        try await claim(code: code, device: device)
        HTTPCookieStorage.shared.cookies(for: base)?.forEach(HTTPCookieStorage.shared.deleteCookie)
    }

    func signOut() async {
        _ = try? await data("/app/session", method: "DELETE")
        token = nil
    }
}

enum Keychain {
    private static func query(_ account: String) -> [String: Any] { [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "top.niklas.depot", kSecAttrAccount as String: account] }

    static func read(_ account: String = "device-token") -> String? {
        var q = query(account); q[kSecReturnData as String] = true
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    /** `unlockedOnly` keeps the value unreadable while the phone is locked. */
    static func write(_ value: String?, account: String = "device-token", unlockedOnly: Bool = false) {
        SecItemDelete(query(account) as CFDictionary)
        guard let value else { return }
        var q = query(account)
        q[kSecValueData as String] = Data(value.utf8)
        q[kSecAttrAccessible as String] = unlockedOnly ? kSecAttrAccessibleWhenUnlockedThisDeviceOnly : kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }
}
