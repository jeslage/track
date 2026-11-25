import AppKit
import TrackKit

/// A filled circle in the client's color. Not a template image, so the menu bar keeps the color.
func dotImage(hex: String?, size: CGFloat = 10) -> NSImage {
  if let rgb = Format.rgb(hex: hex) {
    return dotImage(color: NSColor(red: rgb.r, green: rgb.g, blue: rgb.b, alpha: 1), size: size)
  }
  return dotImage(color: .systemGreen, size: size)
}

/// Same shape and size for every dot (client colors, idle grey), so the menu bar item doesn't change size.
func dotImage(color: NSColor, size: CGFloat = 10) -> NSImage {
  let image = NSImage(size: NSSize(width: size, height: size), flipped: false) { rect in
    color.setFill()
    NSBezierPath(ovalIn: rect.insetBy(dx: 0.5, dy: 0.5)).fill()
    return true
  }
  image.isTemplate = false
  return image
}
