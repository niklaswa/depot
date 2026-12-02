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

    func data(_ path: String, method: String = "GET", body: [String: Any]? = nil, auth: Bool = true) async throws -> Data {
        var req = URLRequest(url: base.appending(path: "api" + path))
        req.httpMethod = method
        if auth, let token { req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if let body { req.httpBody = try JSONSerialization.data(withJSONObject: body); req.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let (data, res) = try await session.data(for: req)
        let status = (res as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let msg = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
            throw APIError(message: status == 401 ? "Bitte melde dich erneut an." : msg ?? "Fehler \(status)", status: status)
        }
        return data
    }

    func get<T: Decodable>(_ path: String) async throws -> T { try JSONDecoder().decode(T.self, from: try await data(path)) }

    /** Trades a pairing code from the website for a device token. */
    func claim(code: String, device: String) async throws {
        let data = try await data("/app/claim", method: "POST", body: ["code": code, "name": device], auth: false)
        guard let t = (try JSONSerialization.jsonObject(with: data) as? [String: Any])?["token"] as? String else { throw APIError(message: "Unerwartete Antwort") }
        token = t
    }

    /** After a passkey sign-in the session cookie is swapped for a device token and dropped. */
    func adoptSession(device: String) async throws {
        let data = try await data("/app/pair", method: "POST", body: [:], auth: false)
        guard let code = (try JSONSerialization.jsonObject(with: data) as? [String: Any])?["code"] as? String else { throw APIError(message: "Unerwartete Antwort") }
        try await claim(code: code, device: device)
        HTTPCookieStorage.shared.cookies(for: base)?.forEach(HTTPCookieStorage.shared.deleteCookie)
    }

    func signOut() async {
        _ = try? await data("/app/session", method: "DELETE")
        token = nil
    }
}

enum Keychain {
    private static let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "top.niklas.depot", kSecAttrAccount as String: "device-token"]

    static func read() -> String? {
        var q = query; q[kSecReturnData as String] = true
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    static func write(_ value: String?) {
        SecItemDelete(query as CFDictionary)
        guard let value else { return }
        var q = query
        q[kSecValueData as String] = Data(value.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }
}
