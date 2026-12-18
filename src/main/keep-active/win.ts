import koffi from 'koffi'
import type { MouseDriver } from './index'

const INPUT_MOUSE = 0
const MOUSEEVENTF_MOVE = 0x0001

/** Windows: SendInput with a relative mouse move, like keep-active.py. */
export function createWindowsDriver(): MouseDriver {
  const user32 = koffi.load('user32.dll')
  const MOUSEINPUT = koffi.struct('MOUSEINPUT', {
    dx: 'long',
    dy: 'long',
    mouseData: 'uint32',
    dwFlags: 'uint32',
    time: 'uint32',
    dwExtraInfo: 'uintptr_t'
  })
  // INPUT = { DWORD type; union { MOUSEINPUT; KEYBDINPUT; HARDWAREINPUT } } - MOUSEINPUT is the largest member.
  const INPUT = koffi.struct('INPUT', { type: 'uint32', mi: MOUSEINPUT })
  const SendInput = user32.func('uint32 __stdcall SendInput(uint32 cInputs, INPUT *pInputs, int cbSize)')
  const size = koffi.sizeof(INPUT)
  return {
    nudge(dx: number) {
      const sent = SendInput(1, [{ type: INPUT_MOUSE, mi: { dx, dy: 0, mouseData: 0, dwFlags: MOUSEEVENTF_MOVE, time: 0, dwExtraInfo: 0 } }], size)
      if (sent !== 1) throw new Error('SendInput returned 0')
    }
  }
}
