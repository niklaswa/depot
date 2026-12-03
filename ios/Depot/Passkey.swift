import AuthenticationServices
import UIKit

/** Signs in with the passkey of the website. Needs the associated domain, so it only works in a build signed by a paid team. */
@MainActor
final class Passkey: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private var done: CheckedContinuation<ASAuthorization, Error>?

    static func b64url(_ d: Data) -> String { d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "") }
    static func data(b64url s: String) -> Data? {
        var t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while t.count % 4 != 0 { t += "=" }
        return Data(base64Encoded: t)
    }

    func signIn() async throws {
        let api = API.shared
        let options = try JSONSerialization.jsonObject(with: try await api.data("/auth/login/options", method: "POST", body: [:], auth: false)) as? [String: Any]
        guard let challenge = (options?["challenge"] as? String).flatMap(Self.data(b64url:)), let host = api.base.host() else { throw APIError(message: L("Unerwartete Antwort")) }
        let request = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: host).createCredentialAssertionRequest(challenge: challenge)
        let controller = ASAuthorizationController(authorizationRequests: [request])
        controller.delegate = self
        controller.presentationContextProvider = self
        let auth = try await withCheckedThrowingContinuation { (c: CheckedContinuation<ASAuthorization, Error>) in done = c; controller.performRequests() }
        guard let cred = auth.credential as? ASAuthorizationPlatformPublicKeyCredentialAssertion else { throw APIError(message: L("Dieser Passkey passt nicht.")) }
        let id = Self.b64url(cred.credentialID)
        let response: [String: Any] = [
            "id": id, "rawId": id, "type": "public-key", "authenticatorAttachment": "platform", "clientExtensionResults": [String: Any](),
            "response": ["clientDataJSON": Self.b64url(cred.rawClientDataJSON), "authenticatorData": Self.b64url(cred.rawAuthenticatorData), "signature": Self.b64url(cred.signature), "userHandle": Self.b64url(cred.userID)],
        ]
        _ = try await api.data("/auth/login/verify", method: "POST", body: ["response": response], auth: false)
        try await api.adoptSession(device: UIDevice.current.name)
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) { done?.resume(returning: authorization); done = nil }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) { done?.resume(throwing: error); done = nil }
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
    }
}
