import AuthenticationServices
import CryptoKit
import Network
import UIKit

/** Opens a sign-in page of a bank or broker in the system's browser sheet. */
@MainActor
final class WebSignIn: NSObject, ASWebAuthenticationPresentationContextProviding {
    private var session: ASWebAuthenticationSession?

    func open(_ url: URL, callback: ASWebAuthenticationSession.Callback) async throws -> URL {
        defer { session = nil }
        return try await withCheckedThrowingContinuation { c in
            let s = ASWebAuthenticationSession(url: url, callback: callback) { url, error in
                if let url { c.resume(returning: url) } else { c.resume(throwing: error ?? APIError(message: L("Unerwartete Antwort"))) }
            }
            s.presentationContextProvider = self
            session = s
            if !s.start() { s.cancel() }
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
    }
}

/**
 Sign-in at Scalable Capital's official interface. Scalable sends native apps back to 127.0.0.1, so a tiny server
 listens there during the sign-in and hands the answer on to the browser sheet, which then closes.
 The session stays in the keychain of this device and ends after seven days at the latest.
 */
@MainActor
enum ScalableAuth {
    /** Debug builds can sign in at a local stand-in with the launch argument `-scalable http://localhost:8799`. */
    private static let base: String = {
        #if DEBUG
        if let s = UserDefaults.standard.string(forKey: "scalable") { return s }
        #endif
        return "https://mcp.scalable.capital"
    }()
    private static let resource = base + "/mcp"
    private static let port: UInt16 = 47862
    private static let scheme = "depot-scalable"
    private static let scope = "openid profile offline_access"
    private static var redirect: String { "http://127.0.0.1:\(port)/callback" }

    private struct Session: Codable { var access: String; var refresh: String?; var expires: Date }
    private struct Rejected: Error {}

    private static var session: Session? {
        get { Keychain.read("sc-session").flatMap { try? JSONDecoder().decode(Session.self, from: Data($0.utf8)) } }
        set { Keychain.write(newValue.flatMap { try? JSONEncoder().encode($0) }.map { String(decoding: $0, as: UTF8.self) }, account: "sc-session", unlockedOnly: true) }
    }

    static var isSet: Bool { session != nil }
    static func clear() { session = nil }

    /** A token that still works, or nil when a new sign-in is needed. */
    static func token() async throws -> String? {
        guard let s = session else { return nil }
        if s.expires > .now.addingTimeInterval(90) { return s.access }
        guard let refresh = s.refresh, let client = Keychain.read("sc-client") else { return nil }
        do { return try await exchange(client, ["grant_type": "refresh_token", "refresh_token": refresh], keep: refresh) } catch is Rejected { session = nil; return nil }
    }

    static func signIn() async throws -> String {
        let client = try await clientID()
        let verifier = random(48), state = random(16)
        var url = URLComponents(string: base + "/authorize")!
        url.queryItems = [
            "response_type": "code", "client_id": client, "redirect_uri": redirect, "scope": scope, "state": state, "resource": resource,
            "code_challenge": Passkey.b64url(Data(SHA256.hash(data: Data(verifier.utf8)))), "code_challenge_method": "S256",
        ].map { URLQueryItem(name: $0.key, value: $0.value) }
        let server = LoopbackServer(port: port, scheme: scheme)
        try server.start()
        defer { server.stop() }
        let answer = try await WebSignIn().open(url.url!, callback: .customScheme(scheme))
        let items = URLComponents(url: answer, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func item(_ name: String) -> String? { items.first { $0.name == name }?.value }
        guard item("state") == state, let code = item("code") else { throw APIError(message: L("Scalable hat die Anmeldung abgelehnt.")) }
        do { return try await exchange(client, ["grant_type": "authorization_code", "code": code, "redirect_uri": redirect, "code_verifier": verifier], keep: nil) }
        catch is Rejected { throw APIError(message: L("Scalable hat die Anmeldung abgelehnt.")) }
    }

    /** Every installation registers itself once, as the interface asks of native apps. */
    private static func clientID() async throws -> String {
        if let id = Keychain.read("sc-client") { return id }
        var req = URLRequest(url: URL(string: base + "/register")!)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: [
            "client_name": "Depot (iPhone)", "redirect_uris": [redirect], "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"],
            "token_endpoint_auth_method": "none", "scope": scope,
        ] as [String: Any])
        let (data, _) = try await URLSession.shared.data(for: req)
        guard let id = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["client_id"] as? String else { throw APIError(message: L("Scalable nimmt die App gerade nicht an.")) }
        Keychain.write(id, account: "sc-client")
        return id
    }

    private static func exchange(_ client: String, _ params: [String: String], keep: String?) async throws -> String {
        var req = URLRequest(url: URL(string: base + "/token")!)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        var safe = CharacterSet.alphanumerics; safe.insert(charactersIn: "-._~")
        req.httpBody = Data(params.merging(["client_id": client, "resource": resource]) { a, _ in a }
            .map { "\($0.key)=\($0.value.addingPercentEncoding(withAllowedCharacters: safe) ?? "")" }.joined(separator: "&").utf8)
        let (data, res) = try await URLSession.shared.data(for: req)
        let status = (res as? HTTPURLResponse)?.statusCode ?? 0
        // An outage must not throw away a session that may still be good.
        if status == 429 || status >= 500 { throw APIError(message: L("Scalable ist gerade nicht erreichbar."), status: status) }
        guard let d = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let access = d["access_token"] as? String else { throw Rejected() }
        session = Session(access: access, refresh: d["refresh_token"] as? String ?? keep, expires: .now.addingTimeInterval(d["expires_in"] as? Double ?? 600))
        return access
    }

    private static func random(_ count: Int) -> String {
        Passkey.b64url(Data((0..<count).map { _ in UInt8.random(in: .min ... .max) }))
    }
}

/** Answers the redirect to 127.0.0.1 by sending the browser sheet on to the scheme it waits for. */
@MainActor
private final class LoopbackServer {
    private let port: UInt16, scheme: String
    private var listener: NWListener?

    init(port: UInt16, scheme: String) { self.port = port; self.scheme = scheme }

    private var observers: [NSObjectProtocol] = []
    private var running = false

    func start() throws {
        running = true
        listen()
        // The sign-in is confirmed in Scalable's app. iOS may close the socket meanwhile, so it is checked on return.
        for name in [UIApplication.willEnterForegroundNotification, UIApplication.didBecomeActiveNotification] {
            observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.check() }
            })
        }
    }

    func stop() {
        running = false
        listener?.cancel(); listener = nil
        observers.forEach(NotificationCenter.default.removeObserver)
        observers = []
    }

    /** Opens the socket, and again a little later for as long as the port is not free yet. */
    private func listen(attempt: Int = 0) {
        guard running else { return }
        listener?.cancel(); listener = nil
        let params = NWParameters.tcp
        params.allowLocalEndpointReuse = true
        params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!)
        guard let l = try? NWListener(using: params) else { retry(attempt); return }
        let scheme = scheme
        l.newConnectionHandler = { c in
            c.start(queue: .main)
            Self.receive(c, Data(), scheme)
        }
        l.stateUpdateHandler = { [weak self, weak l] state in
            switch state {
            case .failed, .waiting: MainActor.assumeIsolated { if let self, self.listener === l { self.retry(attempt) } }
            default: break
            }
        }
        l.start(queue: .main)
        listener = l
    }

    private func retry(_ attempt: Int) {
        guard running, attempt < 40 else { return }
        Task { try? await Task.sleep(for: .milliseconds(250)); listen(attempt: attempt + 1) }
    }

    /** A socket that iOS closed in the background can still look open, so it is tried with a real connection. */
    private func check() {
        guard running else { return }
        let probe = NWConnection(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!, using: .tcp)
        var settled = false
        let settle: (Bool) -> Void = { [weak self] alive in
            MainActor.assumeIsolated {
                guard !settled else { return }
                settled = true
                probe.cancel()
                if !alive { self?.listen() }
            }
        }
        probe.stateUpdateHandler = { state in
            switch state {
            case .ready: settle(true)
            case .failed, .waiting: settle(false)
            default: break
            }
        }
        probe.start(queue: .main)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { settle(false) }
    }

    nonisolated private static func receive(_ c: NWConnection, _ sofar: Data, _ scheme: String) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 16_384) { data, _, done, error in
            let all = sofar + (data ?? Data())
            guard let end = all.range(of: Data("\r\n".utf8)) else {
                if done || error != nil || all.count > 16_384 { c.cancel() } else { receive(c, all, scheme) }
                return
            }
            // "GET /callback?code=…&state=… HTTP/1.1"
            let parts = String(decoding: all[..<end.lowerBound], as: UTF8.self).split(separator: " ")
            let path = parts.count > 1 ? parts[1] : ""
            let head = parts.first == "GET" && path.hasPrefix("/callback?") ? "302 Found\r\nLocation: \(scheme)://callback?\(path.dropFirst("/callback?".count))" : "404 Not Found"
            c.send(content: Data("HTTP/1.1 \(head)\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8), completion: .contentProcessed { _ in c.cancel() })
        }
    }
}
