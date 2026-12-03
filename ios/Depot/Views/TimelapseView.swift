import SwiftUI
import MetalKit

/** The portfolio over the years: every position is a disc of dots that grows and shrinks, each dot the same amount of money. */
struct TimelapseView: View {
    @Environment(Store.self) private var store
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var engine: TimelapseEngine?
    @State private var error: String?

    var body: some View {
        VStack(spacing: 14) {
            if let engine {
                LapseHeader(engine: engine)
                stage(engine)
                LapseControls(engine: engine)
            } else if let error {
                ContentUnavailableView("Keine Daten", systemImage: "wifi.slash", description: Text(error)).frame(maxHeight: .infinity)
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .padding(.horizontal, 16).padding(.bottom, 12)
        .background(Color.canvas)
        .navigationTitle("Zeitraffer")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            guard engine == nil else { return }
            do {
                let t = try await store.timeline()
                guard t.days.count > 1, !t.holdings.isEmpty else { error = L("Noch keine Aktivitäten"); return }
                let e = TimelapseEngine(data: t, labels: [L("Kauf"), L("Verkauf"), L("Dividende")])
                // Without motion the screen opens on today and waits for the slider.
                if still { e.seek(1) }
                engine = e
            } catch { self.error = (error as? URLError) != nil ? L("Keine Verbindung.") : error.localizedDescription }
        }
        .onDisappear { engine?.playing = false }
    }

    private func stage(_ e: TimelapseEngine) -> some View {
        Card(padding: 0) {
            VStack(spacing: 0) {
                GeometryReader { geo in
                    ZStack(alignment: .topLeading) {
                        LapseCanvas(engine: e)
                        Color.clear.contentShape(.rect).gesture(SpatialTapGesture().onEnded { e.pick($0.location) })
                        LapseLogos(engine: e)
                    }
                    .onChange(of: geo.size, initial: true) { _, size in e.resize(size, autoplay: !still) }
                }
                LapseCaption(engine: e).padding(.horizontal, 16).padding(.bottom, 14)
            }
        }
        .clipShape(.rect(cornerRadius: 24, style: .continuous))
        .sensoryFeedback(.selection, trigger: e.selected)
    }
}

/** Date and value of the moment on show. */
private struct LapseHeader: View {
    var engine: TimelapseEngine

    var body: some View {
        let e = engine, v = e.value, put = e.invested
        VStack(alignment: .leading, spacing: 6) {
            Text(Fmt.day(e.date)).font(.subheadline).foregroundStyle(Color.soft).monospacedDigit()
            Amount(text: Fmt.eur0(v)).font(.system(size: 36, weight: .bold, design: .rounded)).lineLimit(1).minimumScaleFactor(0.6)
            HStack(spacing: 6) {
                Text("Eingezahlt").foregroundStyle(Color.faint)
                Amount(text: Fmt.eur0(put)).foregroundStyle(Color.soft)
                Text(verbatim: "·").foregroundStyle(Color.faint)
                Amount(text: Fmt.signed0(v - put)).foregroundStyle(Color.tone(v - put))
            }
            .font(.subheadline.weight(.medium)).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 4)
    }

}

/** The logos in the middle of the larger discs. They keep one size and are only moved and scaled. */
private struct LapseLogos: View {
    var engine: TimelapseEngine

    var body: some View {
        let e = engine
        ZStack(alignment: .topLeading) {
            Color.clear
            ForEach(e.spots.indices, id: \.self) { i in
                let n = e.spots[i]
                if n.hole >= 5 {
                    Logo(isin: e.data.holdings[i].isin, name: e.data.holdings[i].name, size: 36).clipShape(.circle)
                        .scaleEffect((n.hole * 2 - 4) / 36)
                        .opacity(e.selected == nil || e.selected == i ? 1 : 0.3)
                        .position(n.center)
                }
            }
        }
        .allowsHitTesting(false)
    }
}

/** The chosen position, or what just happened. */
private struct LapseCaption: View {
    var engine: TimelapseEngine

    var body: some View {
        let e = engine
        VStack(alignment: .leading, spacing: 2) {
            if let i = e.selected {
                let value = e.amount(i)
                Text(e.data.holdings[i].name).font(.subheadline.weight(.semibold)).lineLimit(1)
                HStack(spacing: 6) { Amount(text: Fmt.eur0(value)); Text(verbatim: "· " + L("\(Fmt.pct1(e.value > 0 ? value / e.value : 0)) des Depots")) }.font(.caption).foregroundStyle(Color.soft).lineLimit(1)
            } else if let t = e.ticker {
                HStack(spacing: 7) {
                    Circle().fill(t.kind == 0 ? Color.up : t.kind == 1 ? Color.down : Color(hex: 0xe0a82e)).frame(width: 7, height: 7)
                    Text(t.label).font(.subheadline.weight(.semibold)).lineLimit(1)
                }
                HStack(spacing: 6) { Text(t.name).lineLimit(1); Text(verbatim: "·"); Amount(text: Fmt.eur0(t.amount)).layoutPriority(1) }.font(.caption).foregroundStyle(Color.soft)
            } else {
                Text("Tippe auf eine Position").font(.subheadline.weight(.medium)).foregroundStyle(Color.soft).lineLimit(1)
                Text("Jeder Punkt steht für denselben Betrag").font(.caption).foregroundStyle(Color.faint).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .frame(height: 40)
    }
}

/** Play button and the track to drag along. */
private struct LapseControls: View {
    var engine: TimelapseEngine

    var body: some View {
        let e = engine
        VStack(spacing: 6) {
            HStack(spacing: 12) {
                Button { e.toggle() } label: {
                    Image(systemName: e.playing ? "pause.fill" : e.fraction >= 1 ? "arrow.counterclockwise" : "play.fill").font(.system(size: 17, weight: .semibold))
                        .frame(width: 48, height: 48).background(Color.white.opacity(0.1), in: .circle).contentTransition(.symbolEffect(.replace))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(e.playing ? "Anhalten" : "Abspielen"))
                LapseScrubber(values: e.data.value, fraction: e.fraction) { f, done in e.scrub(f, done: done) }
            }
            HStack {
                Text(verbatim: String(e.data.days.first?.prefix(4) ?? ""))
                Spacer()
                Text(verbatim: String(e.data.days.last?.prefix(4) ?? ""))
            }
            .font(.caption).foregroundStyle(Color.faint).monospacedDigit().padding(.leading, 60)
        }
        .sensoryFeedback(.impact(weight: .light), trigger: e.playing)
    }
}

/** The entry on the overview that leads to the time-lapse. */
struct TimelapseLink: View {
    var body: some View {
        NavigationLink { TimelapseView() } label: {
            Card(padding: 16) {
                HStack(spacing: 12) {
                    Image(systemName: "play.fill").font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.up).frame(width: 36, height: 36).background(Color.up.opacity(0.16), in: .circle)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Zeitraffer").font(.subheadline.weight(.semibold))
                        Text("Sieh zu, wie dein Depot gewachsen ist").font(.caption).foregroundStyle(Color.faint).lineLimit(1).minimumScaleFactor(0.85)
                    }
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Color.faint)
                }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}

/** The value curve as a track to drag along. */
private struct LapseScrubber: View {
    var values: [Double]
    var fraction: Double
    var seek: (Double, Bool) -> Void

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height, x = w * fraction
            ZStack(alignment: .leading) {
                curve(w, h).fill(Color.white.opacity(0.09))
                curve(w, h).fill(Color.series[0].opacity(0.6)).mask(alignment: .leading) { Rectangle().frame(width: max(x, 0)) }
                Capsule().fill(Color.white).frame(width: 3, height: h + 6).offset(x: x - 1.5)
            }
            .contentShape(.rect)
            .gesture(DragGesture(minimumDistance: 0)
                .onChanged { seek(min(max($0.location.x / max(w, 1), 0), 1), false) }
                .onEnded { seek(min(max($0.location.x / max(w, 1), 0), 1), true) })
        }
        .frame(height: 44)
        .accessibilityHidden(true)
    }

    private func curve(_ w: CGFloat, _ h: CGFloat) -> Path {
        let hi = max(values.max() ?? 1, 1), n = max(values.count - 1, 1)
        return Path { p in
            p.move(to: CGPoint(x: 0, y: h))
            for (i, v) in values.enumerated() { p.addLine(to: CGPoint(x: w * CGFloat(i) / CGFloat(n), y: h - (h - 3) * CGFloat(v / hi) - 3)) }
            p.addLine(to: CGPoint(x: w, y: h)); p.closeSubpath()
        }
    }
}

// MARK: - Engine

/** Matches `Dot` in the shader below. */
private struct LapseDot { var holding: Float; var slot: Float; var seed: Float; var pad: Float = 0 }
/** Matches `Node` in the shader below. */
private struct LapseNode { var center: SIMD2<Float>; var count: Float; var hole: Float; var color: SIMD4<Float> }
/** Matches `Flight` in the shader below. */
private struct LapseFlight { var from: SIMD2<Float>; var to: SIMD2<Float>; var color: SIMD4<Float>; var misc: SIMD4<Float> }

/** Keeps the clock, lays the discs out and tells the renderer what flies where. */
@MainActor @Observable
final class TimelapseEngine {
    struct Node { var center: CGPoint; var radius: CGFloat = 0; var hole: CGFloat = 0; var value: Double = 0; var placed = false }
    struct Ticker: Equatable { var kind: Int; var label, name: String; var amount: Double }

    struct Spot: Equatable { var center: CGPoint; var hole: CGFloat }

    let data: LapseData
    /** Where the logos sit. Only written when one moved visibly. */
    private(set) var spots: [Spot]
    /** The moment the texts show, a few steps behind the clock at most. */
    private(set) var shown: Double = 0
    var playing = false
    private(set) var selected: Int?
    private(set) var ticker: Ticker?

    @ObservationIgnored fileprivate var nodes: [Node]
    @ObservationIgnored private var position: Double = 0
    @ObservationIgnored private let labels: [String]
    @ObservationIgnored private let dates: [Date]
    @ObservationIgnored private var size: CGSize = .zero
    @ObservationIgnored private var unit = 1.0
    @ObservationIgnored fileprivate var spacing: CGFloat = 1.6
    @ObservationIgnored private var cursor = 0
    @ObservationIgnored private var resume = false
    @ObservationIgnored private var lastTick: CFTimeInterval = 0
    @ObservationIgnored private var lastShown: CFTimeInterval = 0
    @ObservationIgnored private var dice: UInt64 = 7
    @ObservationIgnored fileprivate var flights: [LapseFlight] = []
    @ObservationIgnored fileprivate let epoch = CACurrentMediaTime()
    @ObservationIgnored fileprivate var dots: [LapseDot] = []
    @ObservationIgnored fileprivate var token = UUID()
    @ObservationIgnored private var events: [[(kind: Int, holding: Int, amount: Double)]]
    @ObservationIgnored private let haptic = UIImpactFeedbackGenerator(style: .soft)

    private static let palette: [SIMD3<Float>] = [0x4a94f5, 0xf08a4b, 0x3ecf8e, 0xe0a82e, 0xe36c9c, 0x9d8ff0, 0x4ec3cf, 0xe66767].map { [Float(($0 >> 16) & 0xff) / 255, Float(($0 >> 8) & 0xff) / 255, Float($0 & 0xff) / 255] }
    private static let gold: SIMD3<Float> = [0.88, 0.66, 0.18]
    /** Seconds the whole history takes. */
    private static let length = 18.0
    private static let dotCount = 9000.0

    init(data: LapseData, labels: [String]) {
        self.data = data; self.labels = labels
        dates = data.days.map { DayGrid.parser.date(from: $0) ?? .now }
        nodes = data.holdings.map { _ in Node(center: .zero) }
        spots = data.holdings.map { _ in Spot(center: .zero, hole: 0) }
        var e = [[(kind: Int, holding: Int, amount: Double)]](repeating: [], count: data.days.count)
        for (kind, rows) in [data.buys, data.sells, data.dividends].enumerated() {
            for r in rows where r.count >= 3 && Int(r[0]) >= 0 && Int(r[0]) < e.count && Int(r[1]) >= 0 && Int(r[1]) < data.holdings.count { e[Int(r[0])].append((kind, Int(r[1]), r[2])) }
        }
        events = e
    }

    private var last: Double { Double(max(data.days.count - 1, 1)) }
    var fraction: Double { shown / last }
    var date: Date { dates[min(Int(shown.rounded()), dates.count - 1)] }
    func amount(_ holding: Int) -> Double { _ = shown; return nodes[holding].value }
    var value: Double { lerp(data.value) }
    var invested: Double { lerp(data.invested) }

    private func lerp(_ a: [Double]) -> Double {
        let i = min(Int(shown), a.count - 1), j = min(i + 1, a.count - 1), f = shown - Double(i)
        return a[i] + (a[j] - a[i]) * f
    }

    private func random() -> CGFloat {
        dice &+= 0x9E3779B97F4A7C15
        var z = dice
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return CGFloat((z ^ (z >> 31)) >> 40) / CGFloat(1 << 24)
    }

    /** Sizes the dots so the portfolio at its largest fills about half of the stage. */
    func resize(_ size: CGSize, autoplay: Bool) {
        guard size.width > 0, size.height > 0, size != self.size else { return }
        let first = self.size == .zero
        self.size = size
        let peak = max(data.value.max() ?? 1, 1)
        unit = peak / Self.dotCount
        spacing = (0.42 * size.width * size.height / (.pi * Self.dotCount)).squareRoot()
        dots = []
        for (h, item) in data.holdings.enumerated() {
            let slots = Int(((item.values.max() ?? 0) / unit).rounded(.up))
            for j in 0..<slots { dots.append(LapseDot(holding: Float(h), slot: Float(j), seed: Float(random()))) }
        }
        token = UUID()
        for i in nodes.indices { nodes[i].placed = false }
        measure(); settle(rounds: 80); publish(force: true)
        if first, autoplay { playing = true }
    }

    func toggle() {
        if !playing, fraction >= 1 { position = 0; cursor = 0; ticker = nil; flights = []; measure(); settle(rounds: 60); publish(force: true) }
        playing.toggle()
    }

    /** Jumps to a share of the history. */
    func seek(_ f: Double) {
        position = min(max(f, 0), 1) * last
        cursor = Int(position); flights = []; ticker = nil
        measure(); settle(rounds: 24); publish(force: true)
    }

    func scrub(_ f: Double, done: Bool) {
        if playing { resume = true; playing = false }
        seek(f)
        if done { playing = resume && f < 1; resume = false }
    }

    func pick(_ p: CGPoint) {
        let hit = nodes.indices.filter { nodes[$0].radius > 1 && hypot(nodes[$0].center.x - p.x, nodes[$0].center.y - p.y) <= max(nodes[$0].radius, 16) }.min { nodes[$0].radius < nodes[$1].radius }
        selected = hit == selected ? nil : hit
    }

    /** One display frame. */
    fileprivate func tick() {
        let now = CACurrentMediaTime(), dt = min(now - lastTick, 0.05); lastTick = now
        if playing {
            position = min(position + dt * last / Self.length, last)
            while cursor < Int(position) { cursor += 1; emit(cursor, now: now) }
            if position >= last { playing = false }
        }
        measure(); settle(rounds: 6); publish(force: !playing)
        let t = Float(now - epoch)
        flights.removeAll { t > $0.misc.x + $0.misc.y }
    }

    /** Hands the views what changed. The texts follow at about 20 steps a second, the logos when they moved. */
    private func publish(force: Bool) {
        let now = CACurrentMediaTime()
        if shown != position, force || now - lastShown > 0.05 { shown = position; lastShown = now }
        for h in nodes.indices {
            let n = nodes[h], s = spots[h]
            if abs(n.center.x - s.center.x) > 0.2 || abs(n.center.y - s.center.y) > 0.2 || abs(n.hole - s.hole) > 0.1 { spots[h] = Spot(center: n.center, hole: n.hole) }
        }
    }

    /** Radius of every disc at the current moment. */
    private func measure() {
        let i = min(Int(position), data.days.count - 1), j = min(i + 1, data.days.count - 1), f = position - Double(i)
        for h in nodes.indices {
            let v = data.holdings[h].values, value = v[i] + (v[j] - v[i]) * f
            let body = spacing * CGFloat(max(value / unit, 0)).squareRoot()
            // Larger discs leave room for the logo in the middle.
            let ramp = min(max((body - 15) / 3, 0), 1)
            let hole = min(20, 10 * ramp * ramp * (3 - 2 * ramp) + max(0, (body - 18) * 0.5))
            nodes[h].value = value
            nodes[h].hole = hole
            nodes[h].radius = value > 0 ? (hole * hole + body * body).squareRoot() : 0
            if value <= 0 { nodes[h].placed = false }
        }
    }

    /** Pulls the discs to the middle and pushes them apart where they overlap. */
    private func settle(rounds: Int) {
        guard size.width > 0 else { return }
        let mid = CGPoint(x: size.width / 2, y: size.height / 2), gap: CGFloat = 5
        for h in nodes.indices where nodes[h].radius > 0 && !nodes[h].placed {
            // A new position comes in from the rim, at an angle of its own.
            let a = CGFloat(h) * 2.39996 + 0.6, far = min(size.width, size.height) * 0.42
            nodes[h].center = CGPoint(x: mid.x + cos(a) * far, y: mid.y + sin(a) * far)
            nodes[h].placed = true
        }
        let live = nodes.indices.filter { nodes[$0].radius > 0 }
        for _ in 0..<rounds {
            for h in live {
                nodes[h].center.x += (mid.x - nodes[h].center.x) * 0.02
                nodes[h].center.y += (mid.y - nodes[h].center.y) * 0.02
            }
            for _ in 0..<3 { for (n, a) in live.enumerated() {
                for b in live[(n + 1)...] {
                    var dx = nodes[b].center.x - nodes[a].center.x, dy = nodes[b].center.y - nodes[a].center.y
                    var d = hypot(dx, dy)
                    let need = nodes[a].radius + nodes[b].radius + gap
                    guard d < need else { continue }
                    if d < 0.01 { dx = cos(CGFloat(a + b)); dy = sin(CGFloat(a + b)); d = 1 }
                    // The smaller disc gives way.
                    let wa = nodes[b].radius * nodes[b].radius, wb = nodes[a].radius * nodes[a].radius, sum = max(wa + wb, 0.01)
                    let push = (need - d) * 0.5
                    nodes[a].center.x -= dx / d * push * wa / sum * 2; nodes[a].center.y -= dy / d * push * wa / sum * 2
                    nodes[b].center.x += dx / d * push * wb / sum * 2; nodes[b].center.y += dy / d * push * wb / sum * 2
                }
            } }
            for h in live {
                let r = min(nodes[h].radius, min(size.width, size.height) / 2 - 10)
                nodes[h].center.x = min(max(nodes[h].center.x, r + 10), size.width - r - 10)
                nodes[h].center.y = min(max(nodes[h].center.y, r + 10), size.height - r - 10)
            }
        }
    }

    /** What happened in a frame flies across the stage: purchases come in from above, sales leave, dividends rise. */
    private func emit(_ frame: Int, now: CFTimeInterval) {
        let list = events[frame]
        guard !list.isEmpty else { return }
        let t = Float(now - epoch)
        for e in list {
            let n = nodes[e.holding]
            guard n.placed || e.kind == 0 else { continue }
            let color = Self.palette[e.holding % Self.palette.count]
            let count = e.kind == 2 ? min(max(Int(e.amount / unit * 6), 3), 14) : min(max(Int(e.amount / unit), 2), 40)
            for _ in 0..<count where flights.count < 3000 {
                let a = random() * 2 * .pi, d = max(n.radius, 6) * random().squareRoot()
                let spot = SIMD2(Float(n.center.x + cos(a) * d), Float(n.center.y + sin(a) * d))
                let delay = Float(random()) * 0.25, seed = Float(random())
                switch e.kind {
                case 0: flights.append(LapseFlight(from: [spot.x + Float(random() - 0.5) * 140, -14], to: spot, color: SIMD4(color, 1), misc: [t + delay, 0.75, seed, 0]))
                case 1: flights.append(LapseFlight(from: spot, to: [spot.x + Float(random() - 0.5) * 140, Float(size.height) + 14], color: SIMD4(color, 1), misc: [t + delay, 0.75, seed, 1]))
                default: flights.append(LapseFlight(from: spot, to: [spot.x + Float(random() - 0.5) * 30, spot.y - 46 - Float(random()) * 34], color: SIMD4(Self.gold, 1), misc: [t + delay, 1.0, seed, 2]))
                }
            }
        }
        if let top = list.max(by: { ($0.kind == 2 ? $0.amount * 0.2 : $0.amount) < ($1.kind == 2 ? $1.amount * 0.2 : $1.amount) }) {
            ticker = Ticker(kind: top.kind, label: labels[top.kind], name: data.holdings[top.holding].name, amount: top.amount)
        }
        if list.contains(where: { $0.kind == 0 }) { haptic.impactOccurred(intensity: 0.45) }
    }

    fileprivate func gpuNodes() -> [LapseNode] {
        nodes.enumerated().map { h, n in
            let dim: Float = selected == nil || selected == h ? 1 : 0.22
            return LapseNode(center: [Float(n.center.x), Float(n.center.y)], count: Float(max(n.value / unit, 0)), hole: Float(n.hole), color: SIMD4(Self.palette[h % Self.palette.count], dim))
        }
    }
    fileprivate var canvas: SIMD2<Float> { [Float(size.width), Float(size.height)] }
}

// MARK: - Metal

private struct LapseUniforms { var size: SIMD2<Float>; var time: Float; var scale: Float; var spacing: Float; var dot: Float; var pad: SIMD2<Float> = .zero }

private struct LapseCanvas: UIViewRepresentable {
    var engine: TimelapseEngine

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
        context.coordinator.engine = engine
        context.coordinator.setup(view)
        return view
    }

    func updateUIView(_ view: MTKView, context: Context) { context.coordinator.engine = engine }

    @MainActor final class Renderer: NSObject, MTKViewDelegate {
        var engine: TimelapseEngine?
        private var queue: MTLCommandQueue?
        private var dotPipeline: MTLRenderPipelineState?
        private var flightPipeline: MTLRenderPipelineState?
        private var dots: MTLBuffer?
        private var count = 0
        private var token: UUID?

        func setup(_ view: MTKView) {
            // Compiled on the device, so the build needs no Metal toolchain.
            guard let device = view.device, let library = try? device.makeLibrary(source: lapseShader, options: nil) else { return }
            func pipeline(_ vertex: String) -> MTLRenderPipelineState? {
                let d = MTLRenderPipelineDescriptor()
                d.vertexFunction = library.makeFunction(name: vertex)
                d.fragmentFunction = library.makeFunction(name: "lapse_fragment")
                let c = d.colorAttachments[0]!
                c.pixelFormat = view.colorPixelFormat
                c.isBlendingEnabled = true
                c.sourceRGBBlendFactor = .one; c.sourceAlphaBlendFactor = .one
                c.destinationRGBBlendFactor = .oneMinusSourceAlpha; c.destinationAlphaBlendFactor = .oneMinusSourceAlpha
                return try? device.makeRenderPipelineState(descriptor: d)
            }
            dotPipeline = pipeline("lapse_dot"); flightPipeline = pipeline("lapse_flight")
            queue = device.makeCommandQueue()
        }

        nonisolated func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

        nonisolated func draw(in view: MTKView) { MainActor.assumeIsolated { render(view) } }

        private func render(_ view: MTKView) {
            guard let engine, let queue else { return }
            let device = queue.device
            engine.tick()
            if token != engine.token {
                token = engine.token; count = engine.dots.count
                dots = count == 0 ? nil : engine.dots.withUnsafeBytes { device.makeBuffer(bytes: $0.baseAddress!, length: $0.count, options: .storageModeShared) }
            }
            guard let dotPipeline, let flightPipeline, let pass = view.currentRenderPassDescriptor, let drawable = view.currentDrawable, let commands = queue.makeCommandBuffer(), let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
            var u = LapseUniforms(size: engine.canvas, time: Float(CACurrentMediaTime() - engine.epoch), scale: Float(view.drawableSize.width / max(view.bounds.width, 1)), spacing: Float(engine.spacing), dot: Float(engine.spacing) * 1.25)
            let nodes = engine.gpuNodes()
            if let dots, count > 0, !nodes.isEmpty, let nodeBuffer = nodes.withUnsafeBytes({ device.makeBuffer(bytes: $0.baseAddress!, length: $0.count, options: .storageModeShared) }) {
                encoder.setRenderPipelineState(dotPipeline)
                encoder.setVertexBuffer(dots, offset: 0, index: 0)
                encoder.setVertexBytes(&u, length: MemoryLayout<LapseUniforms>.stride, index: 1)
                encoder.setVertexBuffer(nodeBuffer, offset: 0, index: 2)
                encoder.drawPrimitives(type: .point, vertexStart: 0, vertexCount: count)
            }
            if !engine.flights.isEmpty, let flightBuffer = engine.flights.withUnsafeBytes({ device.makeBuffer(bytes: $0.baseAddress!, length: $0.count, options: .storageModeShared) }) {
                encoder.setRenderPipelineState(flightPipeline)
                encoder.setVertexBuffer(flightBuffer, offset: 0, index: 0)
                encoder.setVertexBytes(&u, length: MemoryLayout<LapseUniforms>.stride, index: 1)
                encoder.drawPrimitives(type: .point, vertexStart: 0, vertexCount: engine.flights.count)
            }
            encoder.endEncoding()
            commands.present(drawable)
            commands.commit()
        }
    }
}

private let lapseShader = """
#include <metal_stdlib>
using namespace metal;

// A dot of a position: its place in the disc follows from its slot, so a growing position gains dots at the rim.
struct Dot { float holding; float slot; float seed; float pad; };
struct Node { float2 center; float count; float hole; float4 color; };
// A dot on its way: kind 0 flies into a position, 1 leaves it, 2 rises from it and fades.
struct Flight { float2 from; float2 to; float4 color; float4 misc; };

struct Uniforms {
    float2 size;      // canvas in points
    float time;
    float scale;      // pixels per point
    float spacing;    // grows the disc: radius = spacing * sqrt(dots)
    float dot;        // diameter in points
    float2 pad;
};

struct Out {
    float4 position [[position]];
    float size [[point_size]];
    float4 color;
};

static float4 place(float2 pos, float2 size) { return float4(pos.x / size.x * 2.0 - 1.0, 1.0 - pos.y / size.y * 2.0, 0.0, 1.0); }

vertex Out lapse_dot(uint id [[vertex_id]], const device Dot *dots [[buffer(0)]], constant Uniforms &u [[buffer(1)]], const device Node *nodes [[buffer(2)]]) {
    Dot d = dots[id];
    Node n = nodes[uint(d.holding)];
    float show = clamp(n.count - d.slot, 0.0, 1.0);
    float r = sqrt(n.hole * n.hole + u.spacing * u.spacing * (d.slot + 0.5));
    // Sunflower order, turning slowly.
    float a = d.slot * 2.39996323 + d.holding * 1.7 + u.time * 0.05;
    float2 pos = n.center + float2(cos(a), sin(a)) * r;
    pos += float2(sin(u.time * 1.3 + d.seed * 40.0), cos(u.time * 1.1 + d.seed * 31.0)) * 0.3;
    float alpha = (0.8 + 0.2 * d.seed) * n.color.a * show;
    Out o;
    o.position = show > 0.0 ? place(pos, u.size) : float4(2.0, 2.0, 0.0, 1.0);
    o.size = u.dot * (0.4 + 0.6 * show) * u.scale;
    o.color = float4(n.color.rgb * alpha, alpha);
    return o;
}

vertex Out lapse_flight(uint id [[vertex_id]], const device Flight *flights [[buffer(0)]], constant Uniforms &u [[buffer(1)]]) {
    Flight f = flights[id];
    float t = clamp((u.time - f.misc.x) / f.misc.y, 0.0, 1.0);
    float kind = f.misc.w;
    float e = kind > 1.5 ? 1.0 - pow(1.0 - t, 2.0) : (t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0);
    float2 path = f.to - f.from;
    float2 side = normalize(float2(-path.y, path.x) + 1e-4);
    float2 pos = f.from + path * e + side * (f.misc.z - 0.5) * 60.0 * sin(3.14159265 * e) * (kind > 1.5 ? 0.2 : 1.0);
    float alpha = smoothstep(0.0, 0.08, t) * (kind > 1.5 ? 1.0 - t * t : 1.0 - smoothstep(0.85, 1.0, t));
    float3 rgb = mix(f.color.rgb, float3(1.0), kind > 1.5 ? 0.0 : 0.35 * sin(3.14159265 * e));
    Out o;
    o.position = u.time < f.misc.x ? float4(2.0, 2.0, 0.0, 1.0) : place(pos, u.size);
    o.size = u.dot * (kind > 1.5 ? 1.15 : 1.0 + 0.6 * sin(3.14159265 * e)) * u.scale;
    o.color = float4(rgb * alpha, alpha);
    return o;
}

struct Lit {
    float4 position [[position]];
    float4 color;
};

fragment float4 lapse_fragment(Lit in [[stage_in]], float2 point [[point_coord]]) {
    float d = length(point - 0.5) * 2.0;
    return in.color * smoothstep(1.0, 0.55, d);
}
"""
