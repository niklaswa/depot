import SwiftUI

/** The price line of the logo, in the 32 point box the mark is drawn in. */
private struct MarkLine: Shape {
    func path(in rect: CGRect) -> Path {
        let k = rect.width / 32
        var p = Path()
        p.move(to: CGPoint(x: 5.5 * k, y: 22.5 * k))
        p.addLine(to: CGPoint(x: 12.5 * k, y: 17.5 * k))
        p.addLine(to: CGPoint(x: 16.3 * k, y: 20 * k))
        p.addLine(to: CGPoint(x: 27 * k, y: 9.5 * k))
        return p
    }
}

private struct MarkLetter: Shape {
    func path(in rect: CGRect) -> Path {
        let k = rect.width / 32
        var p = Path()
        p.move(to: CGPoint(x: 9.5 * k, y: 6.5 * k))
        p.addLine(to: CGPoint(x: 15.5 * k, y: 6.5 * k))
        p.addArc(center: CGPoint(x: 15.5 * k, y: 16 * k), radius: 9.5 * k, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
        p.addLine(to: CGPoint(x: 9.5 * k, y: 25.5 * k))
        p.addArc(center: CGPoint(x: 9.5 * k, y: 24.5 * k), radius: k, startAngle: .degrees(90), endAngle: .degrees(180), clockwise: false)
        p.addLine(to: CGPoint(x: 8.5 * k, y: 7.5 * k))
        p.addArc(center: CGPoint(x: 9.5 * k, y: 7.5 * k), radius: k, startAngle: .degrees(180), endAngle: .degrees(270), clockwise: false)
        p.closeSubpath()
        return p
    }
}

/** The logo: a white D with the green price line cut through it. `drawn` is how much of the line is there, `letter` how much of the D. */
struct Mark: View {
    var size: CGFloat
    var drawn: CGFloat = 1
    var letter: CGFloat = 1
    /** Width of the line; by default the weight it has in the logo. */
    var line: CGFloat?
    var ground: Color = .canvas

    var body: some View {
        let w = line ?? 2.4 * size / 32
        ZStack {
            MarkLetter().fill(LinearGradient(colors: [.white, Color(hex: 0xd9e3f5)], startPoint: .top, endPoint: .bottom))
                .opacity(letter).scaleEffect(0.86 + 0.14 * letter)
            MarkLine().trim(from: 0, to: drawn).stroke(ground, style: StrokeStyle(lineWidth: w * 2.1, lineCap: .round, lineJoin: .round)).opacity(letter)
            MarkLine().trim(from: 0, to: drawn).stroke(Color.up, style: StrokeStyle(lineWidth: w, lineCap: .round, lineJoin: .round))
        }
        .frame(width: size, height: size)
    }
}

/**
 Opening animation: the price line draws itself across the screen, pulls together into the logo
 and the app comes forward through it. It stays until the first figures are there.
 */
struct Splash: View {
    enum Stage { case playing, leaving, gone }
    var ready: Bool
    @Binding var stage: Stage
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var drawn: CGFloat = 0
    @State private var letter: CGFloat = 0
    @State private var wide = true
    @State private var settled = false

    var body: some View {
        GeometryReader { geo in
            let leaving = stage != .playing
            // Wide, the line spans the screen like a chart; settled, it is the stroke of the logo.
            let size: CGFloat = wide ? geo.size.width * 1.5 : 104
            let weight: CGFloat = wide ? 3.5 : 7.8
            ZStack {
                Color.canvas
                RadialGradient(colors: [Color(hex: 0x1f4c94).opacity(0.55), .clear], center: .center, startRadius: 0, endRadius: geo.size.width * 0.75)
                    .opacity(Double(letter))
                TimelineView(.animation(paused: !settled || stage != .playing || reduce)) { t in
                    // While the figures load, a light runs along the line.
                    let phase = settled && !reduce ? CGFloat(t.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.5) / 1.5) : -1
                    Mark(size: size, drawn: drawn, letter: letter, line: weight)
                        .overlay {
                            if phase >= 0 {
                                MarkLine().trim(from: max(0, phase * 1.3 - 0.3), to: min(1, phase * 1.3))
                                    .stroke(Color.white.opacity(0.75), style: StrokeStyle(lineWidth: weight, lineCap: .round, lineJoin: .round))
                                    .blur(radius: 1.5)
                            }
                        }
                }
                .scaleEffect(leaving ? 9 : 1)
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .ignoresSafeArea()
        .opacity(stage == .playing ? 1 : 0)
        .allowsHitTesting(stage == .playing)
        .task { await play() }
        // Opens as soon as the logo stands and the first figures are there.
        .onChange(of: settled && ready) { _, go in if go { leave() } }
    }

    private func play() async {
        if reduce {
            drawn = 1; letter = 1; wide = false
        } else {
            // The system is still zooming the app open; start once the screen is ours.
            try? await Task.sleep(for: .milliseconds(160))
            withAnimation(.easeInOut(duration: 0.5)) { drawn = 1 }
            try? await Task.sleep(for: .milliseconds(430))
            withAnimation(.spring(duration: 0.5, bounce: 0)) { wide = false }
            withAnimation(.easeOut(duration: 0.35).delay(0.15)) { letter = 1 }
            try? await Task.sleep(for: .milliseconds(600))
        }
        settled = true
        // Never keep the app behind the logo for long; its own loading state takes over.
        try? await Task.sleep(for: .seconds(4))
        leave()
    }

    private func leave() {
        guard stage == .playing else { return }
        withAnimation(reduce ? .easeOut(duration: 0.25) : .easeIn(duration: 0.4)) { stage = .leaving }
        Task { try? await Task.sleep(for: .milliseconds(reduce ? 260 : 420)); stage = .gone }
    }
}

/** Loading state of a screen: the price line of the logo with a light running along it. */
struct LineLoader: View {
    @Environment(\.accessibilityReduceMotion) private var reduce
    var body: some View {
        TimelineView(.animation(paused: reduce)) { t in
            let phase = CGFloat(t.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.4) / 1.4)
            ZStack {
                MarkLine().stroke(Color.white.opacity(0.12), style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
                MarkLine().trim(from: reduce ? 0 : max(0, phase * 1.4 - 0.4), to: reduce ? 1 : min(1, phase * 1.4))
                    .stroke(Color.up, style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
            }
            .frame(width: 56, height: 56)
        }
        .frame(maxWidth: .infinity)
        .accessibilityLabel(Text("Lädt"))
    }
}
