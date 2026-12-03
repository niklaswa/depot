import SwiftUI
import MetalKit

/** The world as a globe of dots: the money sits as bright dots on the countries it is invested in. */
struct XrayGlobe: View {
    @Environment(\.accessibilityReduceMotion) private var still
    var globe: Xray.Globe
    var total: Double

    @State private var selected: Int?
    private static let height: CGFloat = 330

    var body: some View {
        Card(padding: 0) {
            VStack(spacing: 0) {
                GeometryReader { geo in
                    let r = GlobeScene.radius(in: geo.size)
                    ZStack {
                        Circle().fill(RadialGradient(colors: [Color(hex: 0x1a2740), Color(hex: 0x0d121c)], center: UnitPoint(x: 0.35, y: 0.3), startRadius: 0, endRadius: r * 1.4))
                            .overlay(Circle().strokeBorder(Color.white.opacity(0.08)))
                            .frame(width: r * 2, height: r * 2)
                        GlobeCanvas(globe: globe, selected: $selected, still: still)
                    }
                    .frame(width: geo.size.width, height: geo.size.height)
                }
                .frame(height: Self.height)
                caption.padding(.horizontal, 16)
                chips.padding(.top, 10).padding(.bottom, 14)
            }
        }
        .clipShape(.rect(cornerRadius: 24, style: .continuous))
        .sensoryFeedback(.selection, trigger: selected)
    }

    @ViewBuilder private var caption: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let i = selected, i < globe.spots.count {
                let s = globe.spots[i]
                Text(s.key).font(.subheadline.weight(.semibold)).lineLimit(1)
                HStack(spacing: 6) { Amount(text: Fmt.eur0(s.value)); Text(verbatim: "· " + L("\(Fmt.pct1(total > 0 ? s.value / total : 0)) des Depots")) }.font(.caption).foregroundStyle(Color.soft).lineLimit(1)
                Text(L("über \(s.from.map(\.name).joined(separator: ", "))")).font(.caption).foregroundStyle(Color.faint).lineLimit(1)
            } else {
                Text("Dreh den Globus oder tippe auf ein Land").font(.subheadline.weight(.medium)).foregroundStyle(Color.soft).lineLimit(1)
                Text("Jeder helle Punkt steht für denselben Betrag").font(.caption).foregroundStyle(Color.faint).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .frame(height: 56, alignment: .top)
    }

    private var chips: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(Array(globe.spots.prefix(12).enumerated()), id: \.offset) { i, s in
                    Button { selected = selected == i ? nil : i } label: {
                        HStack(spacing: 6) {
                            Circle().fill(Color(globe: GlobeScene.color(of: s.iso))).frame(width: 7, height: 7)
                            Text(s.key).font(.footnote.weight(.medium))
                            Text(Fmt.pct1(total > 0 ? s.value / total : 0)).font(.footnote).monospacedDigit().foregroundStyle(Color.soft)
                        }
                        .padding(.horizontal, 12).frame(height: 34)
                        .background(Color.white.opacity(selected == i ? 0.16 : 0.06), in: .capsule)
                        .contentShape(.capsule)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16)
        }
        .scrollIndicators(.hidden)
        .animation(.easeOut(duration: 0.2), value: selected)
    }
}

private extension Color {
    init(globe c: SIMD3<Float>) { self.init(.sRGB, red: Double(c.x), green: Double(c.y), blue: Double(c.z)) }
}

// MARK: - Scene

/** Matches `Dot` in the shader below. */
private struct GlobeDot {
    var target: SIMD4<Float>   // place on the unit sphere, spot index (-1 for land)
    var start: SIMD4<Float>    // where it flies in from, delay
    var color: SIMD4<Float>
    var misc: SIMD4<Float>     // diameter in points, seed
}

struct GlobeScene {
    fileprivate var dots: [GlobeDot] = []
    /** Centre of every spot on the unit sphere and the angle its dots spread over. */
    var centers: [(place: SIMD3<Float>, spread: Float)] = []

    static func radius(in size: CGSize) -> CGFloat { min(size.width, size.height) / 2 - 14 }

    private static func rgb(_ hex: UInt32) -> SIMD3<Float> { [Float((hex >> 16) & 0xff) / 255, Float((hex >> 8) & 0xff) / 255, Float(hex & 0xff) / 255] }
    private static let america = Set("US CA BM KY MX PA CW BR CL CO PE AR".split(separator: " ").map(String.init))
    private static let europe = Set("DE GB FR CH NL IT ES SE DK NO FI BE AT IE PT PL GR HU CZ LU BG RO IS LI CY MT JE RU TR".split(separator: " ").map(String.init))
    private static let asia = Set("JP CN TW IN KR SG HK MO AU NZ ID TH MY PH VN PK KZ".split(separator: " ").map(String.init))
    /** One colour per part of the world. */
    static func color(of iso: String) -> SIMD3<Float> { america.contains(iso) ? rgb(0x4a94f5) : europe.contains(iso) ? rgb(0xf08a4b) : asia.contains(iso) ? rgb(0x3ecf8e) : rgb(0xe0a82e) }

    static func place(lat: Double, lon: Double) -> SIMD3<Float> {
        let a = lat * .pi / 180, o = lon * .pi / 180
        return [Float(cos(a) * sin(o)), Float(sin(a)), Float(cos(a) * cos(o))]
    }

    init(globe: Xray.Globe) {
        var state: UInt64 = 11
        func random() -> Double {
            state &+= 0x9E3779B97F4A7C15
            var z = state
            z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
            z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
            return Double((z ^ (z >> 31)) >> 40) / Double(1 << 24)
        }
        // Land: evenly spaced dots all over the sphere, kept where the mask (one cell per 2 degrees, from 82° north) has land.
        let mask = globe.land.map { row in row.flatMap { ch -> [Bool] in let n = Int(String(ch), radix: 16) ?? 0; return (0..<4).map { n & (8 >> $0) != 0 } } }
        let all = 11000
        for i in 0..<all {
            let y = 1 - 2 * (Double(i) + 0.5) / Double(all), lat = asin(y) * 180 / .pi
            let lon = (Double(i) * 137.50776405).truncatingRemainder(dividingBy: 360) - 180
            let row = Int(((82 - lat) / 2).rounded(.down)), col = Int(((lon + 180) / 2).rounded(.down))
            guard row >= 0, row < mask.count, col >= 0, col < mask[row].count, mask[row][col] else { continue }
            let p = Self.place(lat: lat, lon: lon)
            dots.append(GlobeDot(target: SIMD4(p, -1), start: SIMD4(p, 0), color: [1, 1, 1, 0.5], misc: [1.7, Float(random()), 0, 0]))
        }
        // Money: every dot the same amount, scattered around the middle of its country.
        let sum = max(globe.spots.reduce(0) { $0 + $1.value }, 0.01), per = sum / 3200
        for (i, s) in globe.spots.enumerated() {
            let count = max(1, Int((s.value / per).rounded()))
            let spread = min(max(0.17 * Double(count).squareRoot(), 1.2), 9.5)
            let color = Self.color(of: s.iso)
            centers.append((Self.place(lat: s.lat, lon: s.lon), Float(spread * 2.2 * .pi / 180)))
            for _ in 0..<count {
                let g1 = (random() + random() + random() + random() - 2) * 1.7, g2 = (random() + random() + random() + random() - 2) * 1.7
                let lat = min(max(s.lat + g1 * spread, -85), 85), lon = s.lon + g2 * spread / max(cos(s.lat * .pi / 180), 0.3)
                let p = Self.place(lat: lat, lon: lon) * Float(1.015 + random() * 0.035)
                // Flies in from far outside, on its own side of the globe.
                let from = simd_normalize(p + SIMD3(Float(random() - 0.5), Float(random() - 0.5), Float(random() - 0.5)) * 1.2) * Float(2.2 + random() * 0.8)
                dots.append(GlobeDot(target: SIMD4(p, Float(i)), start: SIMD4(from, Float(0.25 + random() * 1.1 + Double(i) * 0.03)), color: SIMD4(color, 0.95), misc: [2.0, Float(random()), 0, 0]))
            }
        }
    }
}

// MARK: - Metal

private struct GlobeUniforms {
    var size: SIMD2<Float>
    var radius: Float
    var scale: Float
    var yaw: Float
    var pitch: Float
    var time: Float
    var selected: Float
    var dim: Float
    var pad: SIMD3<Float> = .zero
}

private struct GlobeCanvas: UIViewRepresentable {
    var globe: Xray.Globe
    @Binding var selected: Int?
    var still: Bool

    func makeCoordinator() -> Renderer { Renderer(scene: GlobeScene(globe: globe), still: still) }

    func makeUIView(context: Context) -> MTKView {
        let view = MTKView(frame: .zero, device: MTLCreateSystemDefaultDevice())
        view.isOpaque = false
        view.backgroundColor = .clear
        view.clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        view.colorPixelFormat = .bgra8Unorm
        view.preferredFramesPerSecond = 60
        view.delegate = context.coordinator
        let c = context.coordinator
        c.setup(view)
        c.pick = { i in selected = i }
        let pan = UIPanGestureRecognizer(target: c, action: #selector(Renderer.pan(_:)))
        pan.delegate = c
        view.addGestureRecognizer(pan)
        view.addGestureRecognizer(UITapGestureRecognizer(target: c, action: #selector(Renderer.tap(_:))))
        return view
    }

    func updateUIView(_ view: MTKView, context: Context) {
        context.coordinator.pick = { i in selected = i }
        context.coordinator.select(selected)
    }

    @MainActor final class Renderer: NSObject, MTKViewDelegate, UIGestureRecognizerDelegate {
        private let scene: GlobeScene
        private let still: Bool
        var pick: (Int?) -> Void = { _ in }
        private var queue: MTLCommandQueue?
        private var pipeline: MTLRenderPipelineState?
        private var buffer: MTLBuffer?
        private let started = CACurrentMediaTime()
        private var last = CACurrentMediaTime()
        // Opens on the Atlantic, tilted towards the north.
        private var yaw: Float = 0.5
        private var pitch: Float = 0.38
        private var spin: Float = 0
        private var dragging = false
        private var selected: Int?
        private var shown: Float = -1
        private var dim: Float = 0
        private var idle: CFTimeInterval = 0

        init(scene: GlobeScene, still: Bool) { self.scene = scene; self.still = still }

        func setup(_ view: MTKView) {
            // Compiled on the device, so the build needs no Metal toolchain.
            guard let device = view.device, let library = try? device.makeLibrary(source: globeShader, options: nil) else { return }
            let d = MTLRenderPipelineDescriptor()
            d.vertexFunction = library.makeFunction(name: "globe_vertex")
            d.fragmentFunction = library.makeFunction(name: "globe_fragment")
            let c = d.colorAttachments[0]!
            c.pixelFormat = view.colorPixelFormat
            c.isBlendingEnabled = true
            c.sourceRGBBlendFactor = .one; c.sourceAlphaBlendFactor = .one
            c.destinationRGBBlendFactor = .oneMinusSourceAlpha; c.destinationAlphaBlendFactor = .oneMinusSourceAlpha
            pipeline = try? device.makeRenderPipelineState(descriptor: d)
            queue = device.makeCommandQueue()
            buffer = scene.dots.isEmpty ? nil : scene.dots.withUnsafeBytes { device.makeBuffer(bytes: $0.baseAddress!, length: $0.count, options: .storageModeShared) }
        }

        func select(_ i: Int?) {
            guard i != selected else { return }
            selected = i
            if let i { shown = Float(i) }
        }

        private func rotated(_ p: SIMD3<Float>) -> SIMD3<Float> {
            let x = p.x * cos(yaw) + p.z * sin(yaw), z = -p.x * sin(yaw) + p.z * cos(yaw)
            return [x, p.y * cos(pitch) - z * sin(pitch), p.y * sin(pitch) + z * cos(pitch)]
        }

        @objc func tap(_ g: UITapGestureRecognizer) {
            guard let view = g.view else { return }
            let p = g.location(in: view), r = Float(GlobeScene.radius(in: view.bounds.size))
            var best: Int?, bestDistance = Float.infinity
            for (i, c) in scene.centers.enumerated() {
                let q = rotated(c.place)
                guard q.z > 0.1 else { continue }
                let d = hypot(Float(p.x - view.bounds.midX) - q.x * r, Float(p.y - view.bounds.midY) + q.y * r)
                if d < max(22, c.spread * r), d < bestDistance { best = i; bestDistance = d }
            }
            pick(best == selected ? nil : best)
        }

        @objc func pan(_ g: UIPanGestureRecognizer) {
            guard let view = g.view else { return }
            let r = Float(GlobeScene.radius(in: view.bounds.size))
            switch g.state {
            case .began: dragging = true; spin = 0; if selected != nil { pick(nil) }
            case .changed:
                let t = g.translation(in: view)
                yaw += Float(t.x) / r; pitch = min(max(pitch + Float(t.y) / r, -1.1), 1.1)
                g.setTranslation(.zero, in: view)
            default:
                dragging = false; idle = CACurrentMediaTime()
                spin = Float(g.velocity(in: view).x) / r
            }
        }

        /** Sideways drags turn the globe, the rest belongs to the page. */
        func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
            guard let pan = g as? UIPanGestureRecognizer, let view = g.view else { return true }
            let v = pan.velocity(in: view)
            return abs(v.x) > abs(v.y)
        }

        nonisolated func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

        nonisolated func draw(in view: MTKView) { MainActor.assumeIsolated { render(view) } }

        private func render(_ view: MTKView) {
            let now = CACurrentMediaTime(), dt = Float(min(now - last, 0.05)); last = now
            if let i = selected, !dragging, i < scene.centers.count {
                // Turns the picked country to the front, the short way round.
                let c = scene.centers[i].place
                var turn = -atan2(c.x, c.z) - yaw
                turn = atan2(sin(turn), cos(turn))
                yaw += turn * min(1, dt * 4)
                pitch += (asin(c.y) * 0.85 - pitch) * min(1, dt * 4)
            } else if !dragging {
                yaw += spin * dt
                spin *= exp(-dt * 2.2)
                // Drifts on by itself once the finger has been gone for a moment.
                if !still, abs(spin) < 0.05, now - idle > 1.2 { yaw += 0.1 * dt }
                pitch += (0.38 - pitch) * min(1, dt * 0.6)
            }
            let wanted: Float = selected == nil ? 0 : 1
            dim += (wanted - dim) * min(1, dt * 10)

            guard let queue, let pipeline, let pass = view.currentRenderPassDescriptor, let drawable = view.currentDrawable, let commands = queue.makeCommandBuffer(), let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
            if let buffer {
                var u = GlobeUniforms(size: [Float(view.bounds.width), Float(view.bounds.height)], radius: Float(GlobeScene.radius(in: view.bounds.size)), scale: Float(view.drawableSize.width / max(view.bounds.width, 1)),
                                      yaw: yaw, pitch: pitch, time: still ? 100 : Float(now - started), selected: shown, dim: dim)
                encoder.setRenderPipelineState(pipeline)
                encoder.setVertexBuffer(buffer, offset: 0, index: 0)
                encoder.setVertexBytes(&u, length: MemoryLayout<GlobeUniforms>.stride, index: 1)
                encoder.drawPrimitives(type: .point, vertexStart: 0, vertexCount: scene.dots.count)
            }
            encoder.endEncoding()
            commands.present(drawable)
            commands.commit()
        }
    }
}

private let globeShader = """
#include <metal_stdlib>
using namespace metal;

// A dot on the globe: land dots sit still, money dots fly in to their country.
struct Dot {
    float4 target;   // place on the unit sphere, spot index (-1 for land)
    float4 start;    // where it comes from, delay
    float4 color;
    float4 misc;     // diameter in points, seed
};

struct Uniforms {
    float2 size;     // canvas in points
    float radius;    // of the globe in points
    float scale;     // pixels per point
    float yaw;
    float pitch;
    float time;
    float selected;  // spot index that stays lit
    float dim;       // how far the others are dimmed
    float3 pad;
};

struct Out {
    float4 position [[position]];
    float size [[point_size]];
    float4 color;
};

vertex Out globe_vertex(uint id [[vertex_id]], const device Dot *dots [[buffer(0)]], constant Uniforms &u [[buffer(1)]]) {
    Dot d = dots[id];
    bool land = d.target.w < -0.5;
    float t = land ? 1.0 : clamp((u.time - d.start.w) / 1.3, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - t, 3.0);
    float3 p = mix(d.start.xyz, d.target.xyz, e);

    float cy = cos(u.yaw), sy = sin(u.yaw), cp = cos(u.pitch), sp = sin(u.pitch);
    float3 q = float3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
    q = float3(q.x, q.y * cp - q.z * sp, q.y * sp + q.z * cp);

    // The far side shows through faintly, which gives the globe its depth.
    float front = smoothstep(-0.08, 0.12, q.z);
    float alpha = d.color.a * mix(land ? 0.16 : 0.1, land ? 0.45 + 0.55 * q.z : 1.0, front);
    if (!land) {
        alpha *= smoothstep(0.0, 0.15, t);
        bool hit = abs(d.target.w - u.selected) < 0.5;
        alpha *= mix(1.0, hit ? 1.0 : 0.22, u.dim);
    }

    float2 pos = u.size * 0.5 + float2(q.x, -q.y) * u.radius;
    Out o;
    o.position = float4(pos.x / u.size.x * 2.0 - 1.0, 1.0 - pos.y / u.size.y * 2.0, 0.0, 1.0);
    o.size = d.misc.x * (0.75 + 0.25 * max(q.z, 0.0)) * (land ? 1.0 : 1.0 + 0.8 * (1.0 - e)) * u.scale;
    o.color = float4(d.color.rgb * alpha, alpha);
    return o;
}

struct Lit {
    float4 position [[position]];
    float4 color;
};

fragment float4 globe_fragment(Lit in [[stage_in]], float2 point [[point_coord]]) {
    float d = length(point - 0.5) * 2.0;
    return in.color * smoothstep(1.0, 0.55, d);
}
"""
