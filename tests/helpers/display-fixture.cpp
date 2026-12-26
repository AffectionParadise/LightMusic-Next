// Opt-in Windows UI fixture. No external media, system settings or hooks.
// Run through tests/e2e/windows-shell.mjs. Keep the current monitor mode.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shobjidl.h>
#include <d3d11.h>
#include <wrl/client.h>
#include <cstdio>
#include <cwchar>
using Microsoft::WRL::ComPtr;

namespace {
constexpr UINT enter = WM_APP + 10, leave = WM_APP + 11, inspect = WM_APP + 12;
ComPtr<IVirtualDesktopManager> desktops;
ComPtr<IDXGISwapChain> chain;
ComPtr<ID3D11Device> device;
ComPtr<ID3D11DeviceContext> context;
ComPtr<ID3D11RenderTargetView> target;
HRESULT result = S_FALSE;
UINT frames = 0;
ULONGLONG deadline = 0;
RECT home{};
bool active = false;

void report(HWND w) {
  GUID id{};
  BOOL current = false, full = false;
  if (desktops) {
    desktops->GetWindowDesktopId(w, &id);
    desktops->IsWindowOnCurrentVirtualDesktop(w, &current);
  }
  if (chain) chain->GetFullscreenState(&full, nullptr);
  std::printf("{\"hwnd\":%llu,\"desktop\":\"", (unsigned long long)(UINT_PTR)w);
  for (auto b : reinterpret_cast<const BYTE(&)[16]>(id)) std::printf("%02x", b);
  std::printf("\",\"current\":%d,\"exclusive\":%d,\"frames\":%u,\"hr\":\"%08lx\"}\n",
              current, full, frames, static_cast<unsigned long>(result));
  std::fflush(stdout);
}
void release(HWND w) {
  active = false;
  if (!chain) return;
  target.Reset();
  result = chain->SetFullscreenState(FALSE, nullptr);
  chain.Reset();
  context.Reset();
  device.Reset();
  SetWindowPos(w, nullptr, home.left, home.top, home.right - home.left, home.bottom - home.top,
               SWP_NOZORDER | SWP_NOACTIVATE);
  InvalidateRect(w, nullptr, TRUE);
}
HRESULT start(HWND w) {
  if (GetForegroundWindow() != w || chain) return E_UNEXPECTED;
  GetWindowRect(w, &home);
  DXGI_SWAP_CHAIN_DESC desc{};
  desc.OutputWindow = w;
  desc.BufferDesc.Width = GetSystemMetrics(SM_CXSCREEN);
  desc.BufferDesc.Height = GetSystemMetrics(SM_CYSCREEN);
  desc.BufferDesc.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
  desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
  desc.BufferCount = 2;
  desc.SampleDesc.Count = 1;
  desc.Windowed = TRUE;
  desc.SwapEffect = DXGI_SWAP_EFFECT_DISCARD;
  auto hr = D3D11CreateDeviceAndSwapChain(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0,
      nullptr, 0, D3D11_SDK_VERSION, &desc, &chain, &device, nullptr, &context);
  if (FAILED(hr)) return hr;
  hr = chain->SetFullscreenState(TRUE, nullptr);
  if (hr != S_OK) return hr;
  ComPtr<ID3D11Texture2D> texture;
  hr = chain->GetBuffer(0, IID_PPV_ARGS(&texture));
  if (FAILED(hr)) return hr;
  hr = device->CreateRenderTargetView(texture.Get(), nullptr, &target);
  if (FAILED(hr)) return hr;
  frames = 0;
  active = true;
  deadline = GetTickCount64() + 8000;
  return S_OK;
}
LRESULT CALLBACK handle(HWND w, UINT msg, WPARAM a, LPARAM b) {
  switch (msg) {
    case enter: result = start(w); report(w); return 0;
    case leave: release(w); report(w); return 0;
    case inspect: report(w); return 0;
    case WM_ERASEBKGND: return 1;
    case WM_PAINT: {
      PAINTSTRUCT ps{};
      auto dc = BeginPaint(w, &ps);
      RECT r{};
      GetClientRect(w, &r);
      auto paint = CreateSolidBrush(RGB(18, 37, 58));
      FillRect(dc, &r, paint);
      DeleteObject(paint);
      SetTextColor(dc, RGB(208, 232, 254));
      SetBkMode(dc, TRANSPARENT);
      DrawTextW(dc, L"LightMusic  /  Windows display test", -1, &r,
                DT_CENTER | DT_VCENTER | DT_SINGLELINE);
      EndPaint(w, &ps);
      return 0;
    }
    case WM_CLOSE: release(w); DestroyWindow(w); return 0;
    case WM_DESTROY: PostQuitMessage(0); return 0;
  }
  return DefWindowProcW(w, msg, a, b);
}
}

int wmain(int argc, wchar_t **argv) {
  if (argc != 2 || wcscmp(argv[1], L"--lightmusic-display-test")) return 2;
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  if (FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED))) return 3;
  if (FAILED(CoCreateInstance(__uuidof(VirtualDesktopManager), nullptr, CLSCTX_ALL,
                              IID_PPV_ARGS(&desktops)))) return 4;
  WNDCLASSW c{};
  c.lpfnWndProc = handle;
  c.lpszClassName = L"LightMusicDisplayFixture";
  c.hInstance = GetModuleHandleW(nullptr);
  c.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  if (!RegisterClassW(&c)) return 5;
  auto w = CreateWindowW(c.lpszClassName, L"LightMusic · Display test", WS_OVERLAPPEDWINDOW,
      96, 96, 460, 210, nullptr, nullptr, c.hInstance, nullptr);
  if (!w) return 6;
  ShowWindow(w, SW_SHOWNOACTIVATE);
  report(w);
  const auto stop = GetTickCount64() + 180000;
  MSG msg{};
  while (IsWindow(w)) {
    while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
    if (!IsWindow(w)) break;
    if (GetTickCount64() > stop) { SendMessageW(w, WM_CLOSE, 0, 0); break; }
    if (active && (GetForegroundWindow() != w || GetTickCount64() > deadline)) release(w);
    if (active) {
      constexpr float color[] = { 0.038f, 0.09f, 0.155f, 1.f };
      context->ClearRenderTargetView(target.Get(), color);
      result = chain->Present(1, 0);
      if (result == S_OK) ++frames;
    }
    MsgWaitForMultipleObjects(0, nullptr, FALSE, active ? 10 : 100, QS_ALLINPUT);
  }
  desktops.Reset();
  CoUninitialize();
  return 0;
}
