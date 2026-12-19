$ErrorActionPreference = 'Stop'
Add-Type @'
using System.Runtime.InteropServices;
public static class NativeShortcutTest {
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, System.UIntPtr extra);
}
'@
foreach ($key in 16,17,18,91,92,119) {
    if ([NativeShortcutTest]::GetAsyncKeyState($key) -lt 0) { throw 'Modifier or F8 already held' }
}
$unused = [UIntPtr]::Zero
[NativeShortcutTest]::keybd_event(17,0,0,$unused)
try {
    [NativeShortcutTest]::keybd_event(119,0,0,$unused)
    [NativeShortcutTest]::keybd_event(119,0,2,$unused)
} finally {
    [NativeShortcutTest]::keybd_event(17,0,2,$unused)
}
