import SwiftUI
import WebKit

actor LogoCache {
    static let shared = LogoCache()
    private let memory = NSCache<NSString, UIImage>()
    private var missing = Set<String>()
    private let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "logos")

    init() { try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true) }

    /** Icon of a bank or broker, kept next to the instrument logos. */
    func brand(_ key: String) async -> UIImage? { await image("BRAND-" + key, path: "/brand/" + key) }

    func image(_ isin: String, path: String? = nil) async -> UIImage? {
        if let hit = memory.object(forKey: isin as NSString) { return hit }
        if missing.contains(isin) { return nil }
        let file = dir.appending(path: isin)
        var data = try? Data(contentsOf: file)
        if data == nil {
            data = try? await API.shared.data(path ?? "/logo/" + isin)
            if let data { try? data.write(to: file) }
        }
        guard let data else { missing.insert(isin); return nil }
        var img = UIImage(data: data)
        if img == nil, let drawn = await SVGRasterizer.shared.render(data), let png = drawn.pngData() {
            // Keep the rendered bitmap, so a vector logo is drawn only once.
            try? png.write(to: file)
            img = drawn
        }
        guard let img else { missing.insert(isin); return nil }
        memory.setObject(img, forKey: isin as NSString)
        return img
    }

    func clear() { memory.removeAllObjects(); missing = []; try? FileManager.default.removeItem(at: dir); try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true) }
}

/** Draws vector logos in an offscreen web view without scripts, one at a time. */
@MainActor
final class SVGRasterizer: NSObject, WKNavigationDelegate {
    static let shared = SVGRasterizer()
    private var web: WKWebView?
    private var loaded: CheckedContinuation<Void, Never>?
    private var tail: Task<UIImage?, Never>?
    private let side: CGFloat = 96

    func render(_ svg: Data) async -> UIImage? {
        guard svg.prefix(600).range(of: Data("<svg".utf8)) != nil else { return nil }
        let before = tail
        let job = Task { @MainActor () -> UIImage? in
            _ = await before?.value
            return await self.draw(svg)
        }
        tail = job
        return await job.value
    }

    private func draw(_ svg: Data) async -> UIImage? {
        if web == nil {
            let config = WKWebViewConfiguration()
            config.defaultWebpagePreferences.allowsContentJavaScript = false
            config.websiteDataStore = .nonPersistent()
            let view = WKWebView(frame: CGRect(x: 0, y: 0, width: side, height: side), configuration: config)
            view.isOpaque = false; view.backgroundColor = .clear; view.scrollView.backgroundColor = .clear
            view.navigationDelegate = self
            web = view
        }
        guard let web else { return nil }
        // An image element never runs scripts and never loads anything the file points to.
        let html = "<html><head><meta name='viewport' content='width=\(Int(side)),initial-scale=1'><style>html,body{margin:0;background:transparent}img{width:\(Int(side))px;height:\(Int(side))px;object-fit:contain;display:block}</style></head><body><img src='data:image/svg+xml;base64,\(svg.base64EncodedString())'></body></html>"
        await withCheckedContinuation { c in loaded = c; web.loadHTMLString(html, baseURL: nil) }
        try? await Task.sleep(for: .milliseconds(40))
        let shot = WKSnapshotConfiguration()
        shot.rect = CGRect(x: 0, y: 0, width: side, height: side)
        return try? await web.takeSnapshot(configuration: shot)
    }

    private func finish() { loaded?.resume(); loaded = nil }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { finish() }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { finish() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { finish() }
}

struct Logo: View {
    var isin: String?
    var brand: String?
    var name: String
    var size: CGFloat = 40
    /** Shown instead of the initial while there is no image. */
    var symbol: String?
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image).resizable().scaledToFit()
            } else {
                Color.white.opacity(0.08)
                if let symbol { Image(systemName: symbol).font(.system(size: size * 0.4, weight: .semibold)).foregroundStyle(Color.soft) }
                else { Text(String(name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased()).font(.system(size: size * 0.42, weight: .semibold)).foregroundStyle(Color.soft) }
            }
        }
        .frame(width: size, height: size)
        .clipShape(.rect(cornerRadius: size * 0.28, style: .continuous))
        .task(id: isin ?? brand) {
            if let isin { image = await LogoCache.shared.image(isin) } else if let brand { image = await LogoCache.shared.brand(brand) }
        }
    }
}
