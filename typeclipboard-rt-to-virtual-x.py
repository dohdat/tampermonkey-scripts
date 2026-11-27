"""Repeat virtual Xbox X presses while RT is held on the physical XInput pad."""

import argparse
import ctypes
import sys
import time
from ctypes import wintypes
from pathlib import Path


VENDOR_DIRECTORY = Path(__file__).parent / "vendor" / "typeclipboard"
sys.path.insert(0, str(VENDOR_DIRECTORY))

import vgamepad as vg


RT_THRESHOLD = 30
REPEAT_INTERVAL_SECONDS = 0.05
PRESS_DURATION_SECONDS = 0.01
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000


class XInputGamepad(ctypes.Structure):
    _fields_ = [
        ("buttons", wintypes.WORD),
        ("left_trigger", ctypes.c_ubyte),
        ("right_trigger", ctypes.c_ubyte),
        ("thumb_lx", ctypes.c_short),
        ("thumb_ly", ctypes.c_short),
        ("thumb_rx", ctypes.c_short),
        ("thumb_ry", ctypes.c_short),
    ]


class XInputState(ctypes.Structure):
    _fields_ = [("packet_number", wintypes.DWORD), ("gamepad", XInputGamepad)]


xinput_get_state = ctypes.WinDLL("xinput1_4.dll").XInputGetState
xinput_get_state.argtypes = (wintypes.DWORD, ctypes.POINTER(XInputState))
xinput_get_state.restype = wintypes.DWORD

kernel32 = ctypes.WinDLL("kernel32.dll", use_last_error=True)
kernel32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
kernel32.OpenProcess.restype = wintypes.HANDLE
kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)
kernel32.CloseHandle.restype = wintypes.BOOL


def parent_is_running(parent_pid: int) -> bool:
    handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, parent_pid)
    if not handle:
        return False
    kernel32.CloseHandle(handle)
    return True


def right_trigger_is_held() -> bool:
    state = XInputState()
    return xinput_get_state(0, ctypes.byref(state)) == 0 and state.gamepad.right_trigger >= RT_THRESHOLD


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--parent-pid", type=int, required=True)
    arguments = parser.parse_args()

    gamepad = vg.VX360Gamepad()
    try:
        while parent_is_running(arguments.parent_pid):
            if not right_trigger_is_held():
                time.sleep(0.01)
                continue

            gamepad.press_button(vg.XUSB_BUTTON.XUSB_GAMEPAD_X)
            gamepad.update()
            time.sleep(PRESS_DURATION_SECONDS)
            gamepad.release_button(vg.XUSB_BUTTON.XUSB_GAMEPAD_X)
            gamepad.update()
            time.sleep(REPEAT_INTERVAL_SECONDS - PRESS_DURATION_SECONDS)
    finally:
        gamepad.reset()
        gamepad.update()


if __name__ == "__main__":
    main()
