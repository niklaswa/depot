import SwiftUI
import MetalKit

/** The funds break apart into dots that fly to the single stocks they hold. Each dot is the same share of the portfolio. */
struct XrayBurst: View {
    @Environment(Store.self) private var store
    @Environment(\.accessibilityReduceMotion) private var still
    var xray: Xray

    private enum Focus: Equatable { case source(Int), bubble(Int) }
    @State private var scene: BurstScene?
    @State private var started = CACurrentMediaTime()
    @State private var broken = 0
    @State private var settled = false
    @State private var focus: Focus?
    @State private var run = 0

    private static let height: CGFloat = 348

    var body: some View {
        Card(padding: 0) {
            VStack(spacing: 0) {
                GeometryReader { geo in
                    ZStack(alignment: .topLeading) {
                        if let scene, scene.size.width == geo.size.width {
                            BurstCanvas(scene: scene, started: started, focus: uniform)
                            Color.clear.contentShape(.rect).onTapGesture { focus = nil }
                            ForEach(scene.bubbles) { b in bubble(b) }
                            ForEach(scene.sources) { s in tile(s) }
                        }
                    }
                    .task(id: geo.size.width) { build(width: geo.size.width) }
                }
                .frame(height: Self.height)
                caption.padding(.horizontal, 16).padding(.bottom, 14)
            }
        }
        .clipShape(.rect(cornerRadius: 24, style: .continuous))
        .sensoryFeedback(.impact(weight: .light, intensity: 0.7), trigger: broken)
        .sensoryFeedback(.selection, trigger: focus)
        .task(id: run) { await play() }
    }

    private var uniform: SIMD2<Float> {
        switch focus {
        case .source(let i): [1, Float(i)]
        case .bubble(let i): [2, Float(i)]
        case nil: [0, 0]
        }
    }

    private func build(width: CGFloat) {
        guard width > 0, scene?.size.width != width else { return }
        scene = BurstScene(xray: xray, size: CGSize(width: width, height: Self.height), otherFunds: L("Weitere Fonds"), direct: L("Direkt gehalten"))
        run += 1
    }

    /** Runs the clock the tiles and logos follow. The dots follow the same clock on the GPU. */
    private func play() async {
        guard let scene else { return }
        focus = nil
        if still {
            started = CACurrentMediaTime() - scene.duration - 1
            broken = scene.sources.count; settled = true
            return
        }
        broken = 0; settled = false
        started = CACurrentMediaTime()
        for s in scene.sources {
            try? await Task.sleep(for: .seconds(max(0, s.delay - (CACurrentMediaTime() - started))))
            if Task.isCancelled { return }
            withAnimation(.easeOut(duration: 0.25)) { broken = s.id + 1 }
        }
        try? await Task.sleep(for: .seconds(max(0, scene.duration - 0.5 - (CACurrentMediaTime() - started))))
        if Task.isCancelled { return }
        withAnimation(.easeOut(duration: 0.5)) { settled = true }
    }

    private func tile(_ s: BurstScene.Source) -> some View {
        let gone = broken > s.id && !settled
        // A picked stock leaves the funds lit that hold it.
        let dim: Bool = switch focus { case .source(let i): i != s.id; case .bubble(let i): scene?.bubbles[i].from.contains(s.id) != true; case nil: false }
        return Button { focus = focus == .source(s.id) ? nil : .source(s.id) } label: {
            Logo(isin: s.isin, name: s.name, size: s.rect.width, symbol: s.symbol)
                .overlay(RoundedRectangle(cornerRadius: s.rect.width * 0.28, style: .continuous).strokeBorder(Color(burst: s.color), lineWidth: 2))
                .opacity(gone ? 0 : dim ? 0.35 : 1)
                .scaleEffect(gone ? 0.6 : 1)
                .frame(width: s.rect.width + 8, height: s.rect.height + 12).contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(s.name)
        .position(x: s.rect.midX, y: s.rect.midY)
        .animation(.easeOut(duration: 0.2), value: focus)
    }

    private func bubble(_ b: BurstScene.Bubble) -> some View {
        let dim = focus != nil && focus != .bubble(b.id)
        return Button { focus = focus == .bubble(b.id) ? nil : .bubble(b.id) } label: {
            ZStack {
                if b.radius >= 15 {
                    let side = min(b.radius * 0.9, 40)
                    Logo(isin: b.isin, name: b.name, size: side).clipShape(.circle).opacity(settled ? (dim ? 0.3 : 1) : 0).scaleEffect(settled ? 1 : 0.7)
                }
            }
            .frame(width: b.radius * 2, height: b.radius * 2).contentShape(.circle)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(b.name)
        .position(b.center)
        .animation(.easeOut(duration: 0.2), value: focus)
    }

    @ViewBuilder private var caption: some View {
        let total = max(xray.total, 0.01)
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                switch focus {
                case .bubble(let i):
                    if let b = scene?.bubbles[i] {
                        Text(b.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                        HStack(spacing: 6) { Amount(text: Fmt.eur(b.value)); Text(verbatim: "· \(Fmt.pct1(b.value / total)) · \(b.note)") }.font(.caption).foregroundStyle(Color.soft).lineLimit(1)
                    }
                case .source(let i):
                    if let s = scene?.sources[i] {
                        Text(s.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                        HStack(spacing: 6) { Amount(text: Fmt.eur(s.value)); Text(verbatim: "· " + L("\(Fmt.pct1(s.value / total)) des Depots")) }.font(.caption).foregroundStyle(Color.soft).lineLimit(1)
                    }
                case nil:
                    Text("Tippe auf einen Fonds oder Titel").font(.subheadline.weight(.medium)).foregroundStyle(Color.soft).lineLimit(1)
                    Text("Die feinen Punkte sind die übrigen \(max(xray.count - (scene?.bubbles.count ?? 0), 0)) Titel").font(.caption).foregroundStyle(Color.faint).lineLimit(1).minimumScaleFactor(0.8)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button { run += 1 } label: {
                Image(systemName: "arrow.counterclockwise").font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.soft)
                    .frame(width: 36, height: 36).background(Color.white.opacity(0.07), in: .circle)
            }
            .buttonStyle(.plain).accessibilityLabel(Text("Nochmal abspielen"))
        }
        .frame(height: 40)
    }
}

private extension Color {
    init(burst c: SIMD3<Float>) { self.init(.sRGB, red: Double(c.x), green: Double(c.y), blue: Double(c.z)) }
}

// MARK: - Scene

/** Matches `Particle` in the shader below. */
struct BurstParticle {
    var start: SIMD2<Float>
    var target: SIMD2<Float>
    var color: SIMD4<Float>
    var misc: SIMD4<Float>
    var ids: SIMD2<Float>
    var pad: SIMD2<Float> = .zero
}

/** Deterministic, so the picture is the same on every visit. */
private struct Dice {
    var state: UInt64
    mutating func next() -> Float {
        state &+= 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return Float((z ^ (z >> 31)) >> 40) / Float(1 << 24)
    }
}

struct BurstScene {
    struct Source: Identifiable { var id: Int; var name: String; var isin: String?; var symbol: String?; var value: Double; var color: SIMD3<Float>; var rect: CGRect; var delay: Double }
    struct Bubble: Identifiable { var id: Int; var name: String; var isin: String?; var value: Double; var note: String; var center: CGPoint; var radius: CGFloat; var from: Set<Int> = [] }

    var size: CGSize
    var sources: [Source] = []
    var bubbles: [Bubble] = []
    var particles: [BurstParticle] = []
    var duration: Double = 0
    let token = UUID()

    private static let palette: [SIMD3<Float>] = [0x4a94f5, 0xf08a4b, 0x3ecf8e, 0xe0a82e, 0xe36c9c, 0x9d8ff0, 0x4ec3cf].map(rgb)
    private static let grey = rgb(0x8a909c), white = rgb(0xaeb8c6)
    private static func rgb(_ hex: UInt32) -> SIMD3<Float> { [Float((hex >> 16) & 0xff) / 255, Float((hex >> 8) & 0xff) / 255, Float(hex & 0xff) / 255] }

    init(xray x: Xray, size: CGSize, otherFunds: String, direct: String) {
        self.size = size
        let funds = x.sources ?? []
        guard !funds.isEmpty, x.total > 0 else { return }

        // Sources: the largest funds in colour, the rest of the funds in grey, direct holdings in white.
        let shown = funds.count > 7 ? 6 : funds.count
        var index: [String: Int] = [:]
        for (i, f) in funds.enumerated() { index[f.name] = min(i, shown) }
        var list = funds.prefix(shown).enumerated().map { i, f in Source(id: i, name: f.name, isin: f.isin, value: f.value, color: Self.palette[i], rect: .zero, delay: 0) }
        if funds.count > shown { list.append(Source(id: shown, name: otherFunds, symbol: "ellipsis", value: funds.dropFirst(shown).reduce(0) { $0 + $1.value }, color: Self.grey, rect: .zero, delay: 0)) }
        let directValue = max(x.total - x.fundValue, 0)
        let directId = list.count
        if directValue > 0.5 { list.append(Source(id: directId, name: direct, symbol: "person.fill", value: directValue, color: Self.white, rect: .zero, delay: 0)) }

        let side = min(38, (size.width - 32 - CGFloat(list.count - 1) * 8) / CGFloat(list.count)), row = CGFloat(list.count) * side + CGFloat(list.count - 1) * 8
        for i in list.indices {
            list[i].rect = CGRect(x: (size.width - row) / 2 + CGFloat(i) * (side + 8), y: 18, width: side, height: side)
            list[i].delay = 0.45 + Double(i) * 0.2
        }
        sources = list

        // Bubbles: the largest single stocks, packed around the middle of the field below the tiles.
        let field = CGRect(x: 10, y: 18 + side + 16, width: size.width - 20, height: size.height - (18 + side + 16) - 8)
        let top = x.positions.filter { !$0.rest && $0.total > 0 }.prefix(14)
        let sum = top.reduce(0) { $0 + $1.total }
        guard sum > 0 else { return }
        var unit = (0.44 * field.width * field.height / (.pi * sum)).squareRoot()
        var placed: [(CGPoint, CGFloat)] = []
        for _ in 0..<40 {
            placed = Self.pack(top.map { CGFloat($0.total.squareRoot()) * unit }, in: field)
            if placed.count == top.count { break }
            unit *= 0.94
        }
        bubbles = zip(top, placed).enumerated().map { i, pair in
            let (p, spot) = pair
            let count = p.via.count
            let funds = count == 1 ? L("in 1 Fonds") : L("in \(count) Fonds")
            let note = count == 0 ? L("direkt gehalten") : p.direct > 0 ? L("direkt und \(funds)") : funds
            return Bubble(id: i, name: p.name, isin: p.isin, value: p.total, note: note, center: spot.0, radius: spot.1)
        }

        // Every dot stands for the same amount, so the bubbles come out equally dense.
        let area = bubbles.reduce(0) { $0 + Double.pi * Double($1.radius * $1.radius) }
        let count = min(70_000, max(4_000, 0.34 * area / max(sum / x.total, 0.02)))
        let per = x.total / count
        var dice = Dice(state: 42)
        var left = list.map(\.value)
        var dots: [BurstParticle] = []
        var solid: [BurstParticle] = []

        func add(_ into: inout [BurstParticle], source s: Int, bubble: Int, target: CGPoint, alpha: Float, diameter: Float) {
            let r = sources[s].rect
            let start = CGPoint(x: r.minX + CGFloat(dice.next()) * r.width, y: r.minY + CGFloat(dice.next()) * r.height)
            let delay = Float(sources[s].delay) + dice.next() * 0.75, flight = 1.15 + dice.next() * 0.55
            into.append(BurstParticle(start: [Float(start.x), Float(start.y)], target: [Float(target.x), Float(target.y)], color: SIMD4(sources[s].color, alpha), misc: [delay, flight, dice.next(), diameter], ids: [Float(s), Float(bubble)]))
        }

        for (i, b) in bubbles.enumerated() {
            let p = top[top.startIndex + i]
            var parts: [(Int, Double)] = []
            for v in p.via { if let s = index[v.fund] { parts.append((s, v.value)) } }
            if p.direct > 0, directId < list.count { parts.append((directId, p.direct)) }
            bubbles[i].from = Set(parts.map(\.0))
            // One wedge per source, so the ring around the logo reads like the mix behind the stock.
            let whole = max(parts.reduce(0) { $0 + $1.1 }, 0.01)
            let inner: Float = b.radius >= 15 ? Float(min(b.radius * 0.9, 40) / 2 + 3) / Float(b.radius) : 0
            var angle = -Float.pi / 2
            for (s, value) in parts.sorted(by: { $0.0 < $1.0 }) {
                let span = Float(value / whole) * 2 * .pi
                left[s] -= value
                for _ in 0..<Int((value / per).rounded()) {
                    let a = angle + dice.next() * span, d = Float(b.radius) * (inner * inner + (1 - inner * inner) * dice.next()).squareRoot()
                    add(&solid, source: s, bubble: i, target: CGPoint(x: b.center.x + CGFloat(cos(a) * d), y: b.center.y + CGFloat(sin(a) * d)), alpha: 0.92, diameter: 2.1)
                }
                angle += span
            }
        }
        // What is left of every source spreads as fine dots between the bubbles.
        for (s, value) in left.enumerated() where value > 0 {
            for _ in 0..<Int((value / per).rounded()) {
                var spot = CGPoint.zero
                for _ in 0..<10 {
                    // Thick in the middle and thinning out towards the edges, so the cloud has no border.
                    let gx = CGFloat(dice.next() + dice.next() + dice.next() + dice.next() - 2) * 0.58, gy = CGFloat(dice.next() + dice.next() + dice.next() + dice.next() - 2) * 0.58
                    spot = CGPoint(x: field.midX + gx * field.width / 2, y: field.midY + gy * field.height / 2)
                    guard field.insetBy(dx: -6, dy: -4).contains(spot) else { continue }
                    if !bubbles.contains(where: { hypot($0.center.x - spot.x, $0.center.y - spot.y) < $0.radius + 3 }) { break }
                }
                add(&dots, source: s, bubble: -1, target: spot, alpha: 0.24, diameter: 1.3)
            }
        }
        particles = dots + solid
        duration = (list.last?.delay ?? 0) + 0.75 + 1.7
    }

    /** Largest first, each circle as close to the middle as it fits. Returns fewer circles when the field is full. */
    private static func pack(_ radii: [CGFloat], in field: CGRect) -> [(CGPoint, CGFloat)] {
        var out: [(CGPoint, CGFloat)] = []
        let mid = CGPoint(x: field.midX, y: field.midY), gap: CGFloat = 5
        for r in radii {
            var best: CGPoint?, bestScore = CGFloat.infinity
            var d: CGFloat = 0
            while d < max(field.width, field.height) {
                let steps = d == 0 ? 1 : max(12, Int(d * 0.5))
                for k in 0..<steps {
                    let a = CGFloat(k) / CGFloat(steps) * 2 * .pi
                    let c = CGPoint(x: mid.x + cos(a) * d, y: mid.y + sin(a) * d)
                    guard c.x - r >= field.minX, c.x + r <= field.maxX, c.y - r >= field.minY, c.y + r <= field.maxY else { continue }
                    guard !out.contains(where: { hypot($0.0.x - c.x, $0.0.y - c.y) < $0.1 + r + gap }) else { continue }
                    // The field is wider than tall, so sideways counts for less.
                    let score = hypot((c.x - mid.x) * 0.72, c.y - mid.y)
                    if score < bestScore { bestScore = score; best = c }
                }
                if best != nil, d > bestScore / 0.72 + 4 { break }
                d += 3
            }
            guard let best else { return out }
            out.append((best, r))
        }
        return out
    }
}

// MARK: - Metal

private struct BurstUniforms {
    var size: SIMD2<Float>
    var time: Float
    var scale: Float
    var focusKind: Float
    var focusId: Float
    var focusAmount: Float
    var pad: Float = 0
}

private struct BurstCanvas: UIViewRepresentable {
    var scene: BurstScene
    var started: CFTimeInterval
    var focus: SIMD2<Float>

    func makeCoordinator() -> Renderer { Renderer() }

    func makeUIView(context: Context) -> MTKView {
        let view = MTKView(frame: .zero, device: MTLCreateSystemDefaultDevice())
        view.isOpaque = false
        view.backgroundColor = .clear
        view.clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        view.colorPixelFormat = .bgra8Unorm
        view.preferredFramesPerSecond = 120
        view.isUserInteractionEnabled = false
        view.delegate = context.coordinator
        context.coordinator.setup(view)
        return view
    }

    func updateUIView(_ view: MTKView, context: Context) {
        context.coordinator.update(scene: scene, started: started, focus: focus)
        view.isPaused = false
    }

    final class Renderer: NSObject, MTKViewDelegate {
        private var queue: MTLCommandQueue?
        private var pipeline: MTLRenderPipelineState?
        private var buffer: MTLBuffer?
        private var count = 0
        private var token: UUID?
        private var size: SIMD2<Float> = .zero
        private var started: CFTimeInterval = 0
        private var duration: Double = 0
        private var focus: SIMD2<Float> = .zero
        private var shownFocus: SIMD2<Float> = .zero
        private var amount: Float = 0
        private var last: CFTimeInterval = 0

        func setup(_ view: MTKView) {
            // Compiled on the device, so the build needs no Metal toolchain.
            guard let device = view.device, let library = try? device.makeLibrary(source: burstShader, options: nil) else { return }
            let d = MTLRenderPipelineDescriptor()
            d.vertexFunction = library.makeFunction(name: "burst_vertex")
            d.fragmentFunction = library.makeFunction(name: "burst_fragment")
            let c = d.colorAttachments[0]!
            c.pixelFormat = view.colorPixelFormat
            // Premultiplied colours over a transparent view.
            c.isBlendingEnabled = true
            c.sourceRGBBlendFactor = .one; c.sourceAlphaBlendFactor = .one
            c.destinationRGBBlendFactor = .oneMinusSourceAlpha; c.destinationAlphaBlendFactor = .oneMinusSourceAlpha
            pipeline = try? device.makeRenderPipelineState(descriptor: d)
            queue = device.makeCommandQueue()
        }

        func update(scene: BurstScene, started: CFTimeInterval, focus: SIMD2<Float>) {
            self.started = started; self.focus = focus; duration = scene.duration
            size = [Float(scene.size.width), Float(scene.size.height)]
            guard token != scene.token, let device = queue?.device else { return }
            token = scene.token; count = scene.particles.count
            buffer = count == 0 ? nil : scene.particles.withUnsafeBytes { device.makeBuffer(bytes: $0.baseAddress!, length: $0.count, options: .storageModeShared) }
        }

        func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

        func draw(in view: MTKView) {
            let now = CACurrentMediaTime(), dt = Float(min(now - last, 0.1)); last = now
            // The dimming eases in and out, and keeps pointing at the last target while it fades.
            let wanted: Float = focus.x > 0 ? 1 : 0
            if focus.x > 0 { if shownFocus != focus, amount > 0.01, shownFocus.x > 0 { amount = 0.35 }; shownFocus = focus }
            amount += (wanted - amount) * min(1, dt * 12)
            if abs(wanted - amount) < 0.004 { amount = wanted }

            guard let queue, let pipeline, let pass = view.currentRenderPassDescriptor, let drawable = view.currentDrawable, let commands = queue.makeCommandBuffer(), let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
            if let buffer, count > 0 {
                var u = BurstUniforms(size: size, time: Float(now - started), scale: Float(view.drawableSize.width / max(view.bounds.width, 1)), focusKind: shownFocus.x, focusId: shownFocus.y, focusAmount: amount)
                encoder.setRenderPipelineState(pipeline)
                encoder.setVertexBuffer(buffer, offset: 0, index: 0)
                encoder.setVertexBytes(&u, length: MemoryLayout<BurstUniforms>.stride, index: 1)
                encoder.drawPrimitives(type: .point, vertexStart: 0, vertexCount: count)
            }
            encoder.endEncoding()
            commands.present(drawable)
            commands.commit()
            // Nothing moves once the dots have landed, so the display link rests until the next change.
            if now - started > duration + 0.3, amount == wanted { view.isPaused = true }
        }
    }
}

private let burstShader = """
#include <metal_stdlib>
using namespace metal;

// One dot of the X-Ray burst. The whole flight is computed here from the clock, the app only fills the buffer once.
struct Particle {
    float2 start;
    float2 target;
    float4 color;
    float4 misc;   // delay, duration, seed, diameter in points
    float2 ids;    // source index, bubble index (-1 for the fine dots)
};

struct Uniforms {
    float2 size;        // canvas in points
    float time;
    float scale;        // pixels per point
    float focusKind;    // 0 none, 1 source, 2 bubble
    float focusId;
    float focusAmount;
    float pad;
};

struct Dot {
    float4 position [[position]];
    float size [[point_size]];
    float4 color;
};

vertex Dot burst_vertex(uint id [[vertex_id]], const device Particle *particles [[buffer(0)]], constant Uniforms &u [[buffer(1)]]) {
    Particle p = particles[id];
    float t = clamp((u.time - p.misc.x) / p.misc.y, 0.0, 1.0);
    float e = t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
    float seed = p.misc.z;
    float angle = seed * 6.2831853;
    float flight = sin(3.14159265 * e);

    float2 path = p.target - p.start;
    float2 side = normalize(float2(-path.y, path.x) + 1e-4);
    // The tile bursts first, then every dot swings out to one side on its way down.
    float2 burst = float2(cos(angle * 7.0), sin(angle * 7.0)) * (8.0 + 22.0 * fract(seed * 13.7));
    float out = 1.0 - pow(1.0 - min(t / 0.22, 1.0), 3.0);
    float2 pos = p.start + burst * out * (1.0 - e) + path * e;
    pos += side * (fract(seed * 5.3) - 0.5) * 110.0 * flight;
    pos += float2(sin(u.time * 2.3 + angle * 3.0), cos(u.time * 1.9 + angle * 5.0)) * 4.0 * flight;

    float alpha = mix(p.color.a, 1.0, flight) * smoothstep(0.0, 0.03, t);
    if (u.focusKind > 0.5) {
        bool hit = u.focusKind < 1.5 ? abs(p.ids.x - u.focusId) < 0.5 : abs(p.ids.y - u.focusId) < 0.5;
        alpha = mix(alpha, hit ? max(alpha, 0.9) : alpha * 0.1, u.focusAmount);
    }

    Dot o;
    o.position = float4(pos.x / u.size.x * 2.0 - 1.0, 1.0 - pos.y / u.size.y * 2.0, 0.0, 1.0);
    o.size = p.misc.w * (1.0 + 0.7 * flight) * u.scale;
    o.color = float4(p.color.rgb * alpha, alpha);
    return o;
}

struct Lit {
    float4 position [[position]];
    float4 color;
};

fragment float4 burst_fragment(Lit in [[stage_in]], float2 point [[point_coord]]) {
    float d = length(point - 0.5) * 2.0;
    return in.color * smoothstep(1.0, 0.55, d);
}
"""
