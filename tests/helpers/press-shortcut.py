"""Send the single chord already registered by native-shortcuts.cjs."""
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
    # A physical chord includes modifier transitions as well as the target key.
    import time
    cmd, shift = 1 << 20, 1 << 17
    def post(code, down, flags):
        event = cg.CGEventCreateKeyboardEvent(None, code, down)
        cg.CGEventSetFlags(event, flags)
        cg.CGEventPost(0, event)
        time.sleep(0.035)
    function_key = sys.argv[1:] == ["f8"]
    try:
        post(55, True, cmd)
        if function_key:
            post(100, True, cmd | (1 << 23))  # kVK_F8 + SecondaryFn
            post(100, False, cmd | (1 << 23))
        else:
            post(56, True, cmd | shift)
            post(40, True, cmd | shift)  # kVK_ANSI_K
            post(40, False, cmd | shift)
    finally:
        if not function_key:
            post(56, False, cmd)
        post(55, False, 0)
elif sys.platform.startswith("linux"):
    subprocess.run(["xdotool", "key", "ctrl+F8"], check=True)
else:
    raise RuntimeError("Unsupported test desktop")
