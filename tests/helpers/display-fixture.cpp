// Opt-in Windows UI fixture. No external media, system settings or hooks.
// Run through tests/e2e/windows-shell.mjs. Keep the current monitor mode.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shobjidl.h>
#include <d3d11.h>
#include <wrl/client.h>
#include <cstdio>
#include <cwchar>
#include <initializer_list>
#include "night-gates.h"
using Microsoft::WRL::ComPtr;

namespace {
constexpr UINT enter = WM_APP + 10, leave = WM_APP + 11, inspect = WM_APP + 12;
ComPtr<IVirtualDesktopManager> desktops;
ComPtr<IDXGISwapChain> chain;
ComPtr<ID3D11Device> device;
ComPtr<ID3D11DeviceContext> context;
ComPtr<ID3D11RenderTargetView> target;
HRESULT result = S_FALSE;
UINT frames = 0, overlap = 0, foreign = 0, lost = 0;
HWND probes[6]{};
NightGates flight;
UINT releaseCause = 0, mode = 0, lastCover = 0, coveredRoles = 0, flashes = 0;
HMONITOR selected{};
RECT screenRect{};
UINT wanted{}, ordinal{};

BOOL CALLBACK enumerate(HMONITOR display, HDC, LPRECT rect, LPARAM) {
  if (ordinal++ == wanted) { selected = display; screenRect = *rect; }
  return TRUE;
}

// Check every successful Present, including frame #1. No desktop pixels,
// captions, paths or unrelated window handles leave the test process.
void measure(HWND w) {
  if (GetForegroundWindow() != w) ++lost;
  bool above = false, other = false;
  for (auto probe : probes) {
    RECT r{};
    if (!probe || !GetWindowRect(probe, &r)) continue;
    POINT p{(r.left + r.right) / 2, (r.top + r.bottom) / 2};
    if (!PtInRect(&screenRect, p)) continue;
    auto hit = GetAncestor(WindowFromPoint(p), GA_ROOT);
    if (hit == w) continue;
    bool ours = false;
    for (unsigned i = 0; i < 6; ++i) {
      if (!probes[i] || probes[i] != hit) continue;
      coveredRoles |= 1U << i;
      ours = true;
    }
    if (ours) above = true;
    else other = true;
  }
  if (above) {
    if (frames > 1 && lastCover + 1 != frames) ++flashes;
    lastCover = frames;
    ++overlap;
  }
  if (other) ++foreign;
}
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
  std::printf("{\"releaseCause\":%u,\"hwnd\":%llu,\"desktop\":\"", releaseCause, (unsigned long long)(UINT_PTR)w);
  for (auto b : reinterpret_cast<const BYTE(&)[16]>(id)) std::printf("%02x", b);
  std::printf("\",\"overlap\":%u,\"foreign\":%u,\"lost\":%u,\"outputs\":%u,", overlap, foreign, lost, ordinal);
  std::printf("\"mode\":%u,\"lastCover\":%u,\"roles\":%u,\"flashes\":%u,", mode, lastCover, coveredRoles, flashes);
  std::printf("\"ticks\":%u,\"score\":%u,\"missed\":%u,\"distance\":%u,",
              flight.ticks, flight.score, flight.missed, (unsigned)flight.distance);
  std::printf("\"current\":%d,\"exclusive\":%d,\"frames\":%u,\"hr\":\"%08lx\"}\n",
              current, full, frames, static_cast<unsigned long>(result));
  std::fflush(stdout);
}
void release(HWND w) {
  active = false;
  if (!chain) return;
  flight.detach();
  target.Reset();
  result = chain->SetFullscreenState(FALSE, nullptr);
  chain.Reset();
  context.Reset();
  device.Reset();
  if (mode) SetWindowLongW(w, GWL_STYLE, WS_OVERLAPPEDWINDOW | WS_VISIBLE);
  mode = 0;
  SetWindowPos(w, HWND_NOTOPMOST, home.left, home.top, home.right - home.left, home.bottom - home.top,
               SWP_FRAMECHANGED | SWP_NOACTIVATE);
  InvalidateRect(w, nullptr, TRUE);
}
// Change presentation modes on the existing HWND and swap chain, retaining
// gameplay state. Never call ResizeTarget or change the user's desktop mode.
HRESULT modeChange(HWND w, UINT requested) {
  if (!chain || !mode || GetForegroundWindow() != w) return E_UNEXPECTED;
  flight.detach();
  BOOL exclusive = FALSE;
  auto hr = chain->GetFullscreenState(&exclusive, nullptr);
  if (FAILED(hr)) return hr;
  if (exclusive) {
    hr = chain->SetFullscreenState(FALSE, nullptr);
    if (hr != S_OK) return hr;
  }
  const bool windowed = requested == 1;
  const auto width = screenRect.right - screenRect.left, height = screenRect.bottom - screenRect.top;
  RECT area = screenRect;
  if (windowed) {
    area.left += width / 6; area.top += height / 6;
    area.right -= width / 6; area.bottom -= height / 6;
  }
  SetWindowLongW(w, GWL_STYLE, (windowed ? WS_OVERLAPPEDWINDOW : WS_POPUP) | WS_VISIBLE);
  if (!SetWindowPos(w, HWND_NOTOPMOST, area.left, area.top, area.right-area.left, area.bottom-area.top,
                    SWP_NOACTIVATE | SWP_FRAMECHANGED)) return E_FAIL;
  if (requested == 3) {
    ComPtr<IDXGIOutput> out;
    hr = chain->GetContainingOutput(&out);
    DXGI_OUTPUT_DESC details{};
    if (FAILED(hr) || FAILED(out->GetDesc(&details)) || details.Monitor != selected) return DXGI_ERROR_NOT_FOUND;
    hr = chain->SetFullscreenState(TRUE, out.Get());
    if (hr != S_OK) return hr;
  }
  RECT client{};
  GetClientRect(w, &client);
  hr = chain->ResizeBuffers(0, client.right, client.bottom, DXGI_FORMAT_UNKNOWN, 0);
  if (FAILED(hr)) return hr;
  hr = flight.attach(chain.Get());
  if (FAILED(hr)) return hr;
  frames = overlap = foreign = lost = lastCover = coveredRoles = flashes = 0;
  mode = requested;
  active = true;
  deadline = GetTickCount64() + 8000;
  return S_OK;
}
HRESULT start(HWND w, bool game = false) {
  if (GetForegroundWindow() != w || chain) return E_UNEXPECTED;
  releaseCause = 0;
  GetWindowRect(w, &home);
  DXGI_SWAP_CHAIN_DESC desc{};
  desc.OutputWindow = w;
  desc.BufferDesc.Width = screenRect.right - screenRect.left;
  desc.BufferDesc.Height = screenRect.bottom - screenRect.top;
  desc.BufferDesc.Format = game ? DXGI_FORMAT_B8G8R8A8_UNORM : DXGI_FORMAT_R8G8B8A8_UNORM;
  desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
  desc.BufferCount = 2;
  desc.SampleDesc.Count = 1;
  desc.Windowed = TRUE;
  desc.SwapEffect = DXGI_SWAP_EFFECT_DISCARD;
  auto hr = D3D11CreateDeviceAndSwapChain(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT,
      nullptr, 0, D3D11_SDK_VERSION, &desc, &chain, &device, nullptr, &context);
  if (FAILED(hr)) return hr;
  if (game) {
    mode = 1;
    flight = NightGates{};
    return modeChange(w, mode);
  }
  ComPtr<IDXGIOutput> output;
  hr = chain->GetContainingOutput(&output);
  DXGI_OUTPUT_DESC details{};
  if (FAILED(hr) || FAILED(output->GetDesc(&details)) || details.Monitor != selected)
    return DXGI_ERROR_NOT_FOUND;
  hr = chain->SetFullscreenState(TRUE, output.Get());
  if (hr != S_OK) return hr;
  ComPtr<ID3D11Texture2D> texture;
  hr = chain->GetBuffer(0, IID_PPV_ARGS(&texture));
  if (FAILED(hr)) return hr;
  hr = device->CreateRenderTargetView(texture.Get(), nullptr, &target);
  if (FAILED(hr)) return hr;
  frames = overlap = foreign = lost = lastCover = coveredRoles = flashes = 0;
  active = true;
  deadline = GetTickCount64() + 8000;
  return S_OK;
}
LRESULT CALLBACK handle(HWND w, UINT msg, WPARAM a, LPARAM b) {
  switch (msg) {
    case WM_APP + 13:
      if (a < 6) probes[a] = reinterpret_cast<HWND>(b);
      return 0;
    case WM_APP + 14:
    case WM_APP + 15:
    case WM_APP + 16:
    case WM_KEYDOWN:
      if (msg == WM_KEYDOWN) {
        if (a == VK_ESCAPE && mode) { release(w); return 0; }
        if (a < VK_F6 || a > VK_F8) {
          if (mode) flight.steer(a, true);
          break;
        }
        if (b & (1LL << 30)) return 0;
      }
      {
        const auto requested = msg == WM_KEYDOWN ? UINT(a - VK_F6 + 1) : msg - WM_APP - 13;
        result = mode ? modeChange(w, requested) : start(w, true);
        if (result == S_OK && mode != requested) result = modeChange(w, requested);
        if (result != S_OK && mode) {
          const auto error = result;
          release(w);
          result = error;
        }
      }
      if (msg != WM_KEYDOWN) report(w);
      return 0;
    case WM_KEYUP: if (mode) flight.steer(a, false); break;
    case enter: result = start(w); report(w); return 0;
    case leave: release(w); report(w); return 0;
    case inspect: report(w); return 0;
    case WM_ERASEBKGND: return 1;
    case WM_PAINT: {
      PAINTSTRUCT ps{};
      auto dc = BeginPaint(w, &ps);
      if (active) { EndPaint(w, &ps); return 0; }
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
  const bool overlay = argc == 4 && !wcscmp(argv[3], L"--passive-overlay");
  if ((argc != 2 && argc != 3 && !overlay) || wcscmp(argv[1], L"--lightmusic-display-test")) return 2;
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  if (argc >= 3) wanted = wcstoul(argv[2], nullptr, 10);
  EnumDisplayMonitors(nullptr, nullptr, enumerate, 0);
  if (!selected) return 7;
  if (FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED))) return 3;
  if (FAILED(CoCreateInstance(__uuidof(VirtualDesktopManager), nullptr, CLSCTX_ALL,
                              IID_PPV_ARGS(&desktops)))) return 4;
  WNDCLASSW c{};
  c.lpfnWndProc = handle;
  c.lpszClassName = L"LightMusicDisplayFixture";
  c.hInstance = GetModuleHandleW(nullptr);
  c.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  if (!RegisterClassW(&c)) return 5;
  // The positive control must never become the foreground or an Alt+Tab
  // destination. Its caller places and reveals it with SWP_NOACTIVATE.
  auto w = CreateWindowExW(overlay ? WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW : 0,
      c.lpszClassName, L"LightMusic · Display test", overlay ? WS_POPUP : WS_OVERLAPPEDWINDOW,
      screenRect.left + 96, screenRect.top + 96, 460, 210, nullptr, nullptr, c.hInstance, nullptr);
  if (!w) return 6;
  if (!overlay) ShowWindow(w, SW_SHOWNOACTIVATE);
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
    if (active) {
      const auto current = GetForegroundWindow();
      if (current != w || GetTickCount64() > deadline) {
        releaseCause = !current ? 1 : current != w ? 3 : 4;
        for (auto probe : probes) if (probe && probe == current) releaseCause = 2;
        release(w);
      }
    }
    if (active) {
      constexpr float color[] = { 0.038f, 0.09f, 0.155f, 1.f };
      if (mode) result = flight.draw();
      else { context->ClearRenderTargetView(target.Get(), color); result = S_OK; }
      if (result == S_OK) result = chain->Present(1, 0);
      if (result == S_OK) {
        ++frames;
        if (mode != 1) measure(w);
        else if (GetForegroundWindow() != w) ++lost;
      }
    }
    MsgWaitForMultipleObjects(0, nullptr, FALSE, active ? 0 : 100, QS_ALLINPUT);
  }
  desktops.Reset();
  CoUninitialize();
  return 0;
}
