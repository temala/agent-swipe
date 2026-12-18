import koffi from 'koffi'
import type { MouseDriver } from './index'

const kCGEventMouseMoved = 5
const kCGHIDEventTap = 0

/** macOS: post a CoreGraphics mouse-moved event 1 px away from the cursor. Needs Accessibility permission. */
export function createMacDriver(): MouseDriver {
  const cg = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
  const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')
  const CGPoint = koffi.struct('CGPoint', { x: 'double', y: 'double' })
  const CGEventCreate = cg.func('void *CGEventCreate(void *source)')
  const CGEventGetLocation = cg.func('CGPoint CGEventGetLocation(void *event)')
  const CGEventCreateMouseEvent = cg.func('void *CGEventCreateMouseEvent(void *source, uint32 type, CGPoint pos, uint32 button)')
  const CGEventPost = cg.func('void CGEventPost(uint32 tap, void *event)')
  const CFRelease = cf.func('void CFRelease(void *cf)')
  return {
    nudge(dx: number) {
      const probe = CGEventCreate(null)
      const pos = CGEventGetLocation(probe) as { x: number; y: number }
      CFRelease(probe)
      const ev = CGEventCreateMouseEvent(null, kCGEventMouseMoved, { x: pos.x + dx, y: pos.y }, 0)
      CGEventPost(kCGHIDEventTap, ev)
      CFRelease(ev)
    }
  }
}
