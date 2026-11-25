// Draws Resources/AppIcon.icns: a blue (#1447e6) rounded square with a white ring (the idle menu bar circle).
// Also writes the dashboard's favicon (apps/dashboard/app/favicon.ico), the same icon without the macOS margin.
// Its SVG twins are apps/dashboard/app/icon.svg and components/logo.tsx; keep their geometry in step with this file.
// Run when the design changes: swift scripts/make-icon.swift (needs `iconutil`, part of macOS).
import AppKit

func render(_ px: Int, padded: Bool = true) -> Data {
  let s = CGFloat(px)
  let image = NSImage(size: NSSize(width: s, height: s), flipped: false) { _ in
    // Apple's template: the shape fills 824/1024 of the canvas, corner radius ~22.5% of the shape
    let inset = padded ? s * 100 / 1024 : 0
    let shape = NSRect(x: inset, y: inset, width: s - 2 * inset, height: s - 2 * inset)
    let path = NSBezierPath(roundedRect: shape, xRadius: shape.width * 0.225, yRadius: shape.width * 0.225)
    // device RGB into a device RGB bitmap: the bytes stay exactly #1447e6 (sRGB colors would be converted)
    NSColor(deviceRed: 0x14 / 255, green: 0x47 / 255, blue: 0xe6 / 255, alpha: 1).setFill()
    path.fill()

    let ring = NSBezierPath(ovalIn: shape.insetBy(dx: shape.width * 0.22, dy: shape.width * 0.22))
    ring.lineWidth = shape.width * 0.095
    NSColor(deviceWhite: 1, alpha: 1).setStroke()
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

// favicon.ico: PNG images of 16, 32 and 48 px (the shape fills the canvas, a tab icon has no room for a margin)
let sizes = [16, 32, 48]
let pngs = sizes.map { render($0, padded: false) }
var ico = Data([0, 0, 1, 0, UInt8(sizes.count), 0])
var offset = 6 + 16 * sizes.count
func le<T: FixedWidthInteger>(_ value: T) -> Data { withUnsafeBytes(of: value.littleEndian) { Data($0) } }
for (size, png) in zip(sizes, pngs) {
  ico.append(contentsOf: [UInt8(size), UInt8(size), 0, 0])  // width, height, palette, reserved
  ico.append(le(UInt16(1)))  // planes
  ico.append(le(UInt16(32)))  // bits per pixel
  ico.append(le(UInt32(png.count)))
  ico.append(le(UInt32(offset)))
  offset += png.count
}
pngs.forEach { ico.append($0) }
let favicon = root.appendingPathComponent("../dashboard/app/favicon.ico").standardized
try ico.write(to: favicon)
print("Wrote \(favicon.path)")
