"""Send the single F8 chord already registered by native-shortcuts.cjs."""
import ctypes as c
import subprocess
import sys

if sys.platform == "darwin":
    cg = c.CDLL("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics")
    cg.CGEventCreateKeyboardEvent.restype = c.c_void_p
    cg.CGEventCreateKeyboardEvent.argtypes = [c.c_void_p, c.c_uint16, c.c_bool]
    cg.CGEventSetFlags.argtypes = [c.c_void_p, c.c_uint64]
    cg.CGEventPost.argtypes = [c.c_uint32, c.c_void_p]
    if not cg.CGPreflightPostEventAccess():
        raise PermissionError("macOS does not allow the test runner to post keyboard events")
    for down in (True, False):
        event = cg.CGEventCreateKeyboardEvent(None, 100, down)  # kVK_F8
        cg.CGEventSetFlags(event, 1 << 20)  # Command
        cg.CGEventPost(0, event)
elif sys.platform.startswith("linux"):
    subprocess.run(["xdotool", "key", "ctrl+F8"], check=True)
else:
    raise RuntimeError("Unsupported test desktop")
