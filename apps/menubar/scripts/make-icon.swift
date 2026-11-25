// Draws Resources/AppIcon.icns: a dark grey rounded square with a white ring (the idle menu bar circle).
// Run when the design changes: swift scripts/make-icon.swift (needs `iconutil`, part of macOS).
import AppKit

func render(_ px: Int) -> Data {
  let s = CGFloat(px)
  let image = NSImage(size: NSSize(width: s, height: s), flipped: false) { _ in
    // Apple's template: the shape fills 824/1024 of the canvas, corner radius ~22.5% of the shape
    let inset = s * 100 / 1024
    let shape = NSRect(x: inset, y: inset, width: s - 2 * inset, height: s - 2 * inset)
    let path = NSBezierPath(roundedRect: shape, xRadius: shape.width * 0.225, yRadius: shape.width * 0.225)
    NSGradient(
      starting: NSColor(white: 0.24, alpha: 1),
      ending: NSColor(white: 0.09, alpha: 1)
    )!.draw(in: path, angle: -90)

    let ring = NSBezierPath(ovalIn: shape.insetBy(dx: shape.width * 0.22, dy: shape.width * 0.22))
    ring.lineWidth = shape.width * 0.095
    NSColor.white.setStroke()
    ring.stroke()
    return true
  }
  let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4,
    hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  rep.size = NSSize(width: px, height: px)
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  image.draw(in: NSRect(x: 0, y: 0, width: s, height: s))
  NSGraphicsContext.restoreGraphicsState()
  return rep.representation(using: .png, properties: [:])!
}

let root = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent().deletingLastPathComponent()
let iconset = FileManager.default.temporaryDirectory.appendingPathComponent("AppIcon.iconset")
try? FileManager.default.removeItem(at: iconset)
try FileManager.default.createDirectory(at: iconset, withIntermediateDirectories: true)
for base in [16, 32, 128, 256, 512] {
  try render(base).write(to: iconset.appendingPathComponent("icon_\(base)x\(base).png"))
  try render(base * 2).write(to: iconset.appendingPathComponent("icon_\(base)x\(base)@2x.png"))
}
let out = root.appendingPathComponent("Resources/AppIcon.icns")
let task = Process()
task.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
task.arguments = ["-c", "icns", iconset.path, "-o", out.path]
try task.run()
task.waitUntilExit()
print(task.terminationStatus == 0 ? "Wrote \(out.path)" : "iconutil failed")
