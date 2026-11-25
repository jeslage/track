import AppKit
import TrackKit

/// A filled circle in the client's color. Not a template image, so the menu bar keeps the color.
func dotImage(hex: String?, size: CGFloat = 10, lift: CGFloat = 0) -> NSImage {
  if let rgb = Format.rgb(hex: hex) {
    return dotImage(color: NSColor(red: rgb.r, green: rgb.g, blue: rgb.b, alpha: 1), size: size, lift: lift)
  }
  return dotImage(color: .systemGreen, size: size, lift: lift)
}

/// Same shape and size for every dot (client colors, idle grey), so the menu bar item doesn't change size.
/// `lift` moves the dot up by that many points (the canvas grows by twice as much, so the dot stays centered otherwise).
func dotImage(color: NSColor, size: CGFloat = 10, lift: CGFloat = 0) -> NSImage {
  let pad = max(lift, 0)
  let canvas = NSSize(width: size, height: size + 2 * pad)
  let image = NSImage(size: canvas, flipped: false) { _ in
    color.setFill()
    let dot = NSRect(x: 0, y: pad + lift, width: size, height: size)
    NSBezierPath(ovalIn: dot.insetBy(dx: 0.5, dy: 0.5)).fill()
    return true
  }
  image.isTemplate = false
  return image
}
