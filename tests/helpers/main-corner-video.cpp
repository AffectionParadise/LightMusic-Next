// Opt-in DXGI edge video for main-corners-pointer.mjs. No desktop bitmap,
// unrelated window metadata or screenshots are written to disk or stdout.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <d3d11.h>
#include <dxgi1_2.h>
#include <wrl/client.h>
#include <algorithm>
#include <array>
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <thread>
#include <vector>
using Microsoft::WRL::ComPtr;

namespace {
constexpr int length = 256, depth = 16;
using Strip = std::array<DWORD, length * depth>;
struct Frame {
  long long time;
  unsigned phase, skipped;
  RECT client;
  LONG clipX, clipY;
  unsigned mask;
  Strip edges[4];
};

std::atomic<int> phase{0};
HWND window;
DWORD pid;
LARGE_INTEGER frequency;
bool client(RECT& box) {
  DWORD id = 0;
  POINT p{};
  if (!GetWindowThreadProcessId(window, &id) || id != pid ||
      GetForegroundWindow() != window || IsIconic(window) ||
      !GetClientRect(window, &box) || !ClientToScreen(window, &p) ||
      box.right < length + 64 || box.bottom < length + 64) return false;
  OffsetRect(&box, p.x, p.y);
  return true;
}

// Each output receives its own D3D device and independent present clock.
// Keep a bounded lossless BGRA sequence in memory. Export only line
// statistics in presentation order, including single-frame excursions.
void analyse(const Frame& f, unsigned output) {
  char line[512];
  int n = std::snprintf(line, sizeof(line), "[%u,%u,%.3f,%u,%ld,%ld,%ld,%ld,%ld,%ld",
      output, f.phase, f.time * 1000.0 / frequency.QuadPart, f.skipped,
      f.client.left, f.client.top, f.client.right, f.client.bottom, f.clipX, f.clipY);
  for (unsigned k = 0; k < 4; ++k) {
    if (!(f.mask & (1u << k))) {
      n += std::snprintf(line + n, sizeof(line) - n, ",null");
      continue;
    }
    const auto& video = f.edges[k];
    int white = 0, black = 0, green = 0, seam = 0, sum = 0, inner = 0;
    for (int i = 0; i < length; i++) {
      auto pixel = [&](int d) { return video[k < 2 ? d * length + i : i * depth + d]; };
      auto luma = [&](int d) {
        const DWORD c = pixel(d);
        return int((GetRValue(c) + GetBValue(c) + 2 * GetGValue(c)) / 4);
      };
      const DWORD c = pixel(0);
      const int l = luma(0);
      white += l > 242;
      black += l < 3;
      // The green board can be dimmed by a DWM shadow.
      green += GetGValue(c) > std::max(GetRValue(c), GetBValue(c)) + 48;
      seam += std::abs(l - luma(1)) > 85;
      sum += l;
      inner += luma(depth - 1);
    }
    n += std::snprintf(line + n, sizeof(line) - n, ",[%d,%d,%d,%d,%d,%d]",
        white, black, green, seam, sum / length, inner / length);
  }
  std::snprintf(line + n, sizeof(line) - n, "]");
  puts(line);
}

struct Feed {
  DXGI_OUTPUT_DESC desc{};
  ComPtr<ID3D11DeviceContext> ctx;
  ComPtr<IDXGIOutputDuplication> mirror;
  ComPtr<ID3D11Texture2D> stage;
  HRESULT open(IDXGIAdapter1* adapter, IDXGIOutput* output) {
    ComPtr<IDXGIOutput1> screen;
    ComPtr<ID3D11Device> device;
    HRESULT hr = output->QueryInterface(IID_PPV_ARGS(&screen));
    if (FAILED(hr)) return hr;
    hr = D3D11CreateDevice(adapter, D3D_DRIVER_TYPE_UNKNOWN, nullptr, 0, nullptr,
        0, D3D11_SDK_VERSION, &device, nullptr, &ctx);
    if (FAILED(hr)) return hr;
    hr = screen->DuplicateOutput(device.Get(), &mirror);
    if (FAILED(hr)) return hr;
    D3D11_TEXTURE2D_DESC d{};
    d.Width = length + 2 * depth;
    d.Height = length;
    d.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
    d.MipLevels = d.ArraySize = d.SampleDesc.Count = 1;
    d.Usage = D3D11_USAGE_STAGING;
    d.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
    return device->CreateTexture2D(&d, nullptr, &stage);
  }

  HRESULT copy(IDXGIResource* buffer, Frame& f) {
    ComPtr<ID3D11Texture2D> image;
    HRESULT hr = buffer->QueryInterface(IID_PPV_ARGS(&image));
    if (FAILED(hr)) return hr;
    const auto& r = f.client;
    const LONG x = (r.left + r.right - length) / 2, y = (r.top + r.bottom - length) / 2;
    RECT strips[] = {{x,r.top,x+length,r.top+depth}, {x,r.bottom-depth,x+length,r.bottom},
      {r.left,y,r.left+depth,y+length}, {r.right-depth,y,r.right,y+length}};
    const UINT dx[] = {0, 0, length, length + depth}, dy[] = {0, depth, 0, 0};
    const RECT& screen = desc.DesktopCoordinates;
    f.mask = 0;
    for (int k = 0; k < 4; k++) {
      auto b = strips[k];
      RECT overlap;
      if (!IntersectRect(&overlap, &b, &screen) || !EqualRect(&overlap, &b)) continue;
      OffsetRect(&b, -screen.left, -screen.top);
      D3D11_BOX box{UINT(b.left), UINT(b.top), 0, UINT(b.right), UINT(b.bottom), 1};
      ctx->CopySubresourceRegion(stage.Get(), 0, dx[k], dy[k], 0, image.Get(), 0, &box);
      f.mask |= 1u << k;
    }
    if (!f.mask) return S_FALSE;
    D3D11_MAPPED_SUBRESOURCE map{};
    hr = ctx->Map(stage.Get(), 0, D3D11_MAP_READ, 0, &map);
    if (FAILED(hr)) return hr;
    for (int k = 0; k < 4; k++) if (f.mask & (1u << k)) {
      auto& pixels = f.edges[k];
      const int width = k < 2 ? length : depth, height = k < 2 ? depth : length;
      for (int j = 0; j < height; j++) {
        auto row = static_cast<const BYTE*>(map.pData) + (dy[k] + j) * map.RowPitch;
        auto src = reinterpret_cast<const DWORD*>(row) + dx[k];
        auto dst = pixels.data() + (k == 1 ? height - 1 - j : j) * width;
        if (k == 3) std::reverse_copy(src, src + width, dst);
        else std::copy_n(src, width, dst);
      }
    }
    ctx->Unmap(stage.Get(), 0);
    return S_OK;
  }

  void record(unsigned index) {
    std::vector<Frame> clip(64);
    size_t used = 0;
    long long last = 0;
    auto flush = [&]() {
      for (size_t i = 0; i < used; i++) analyse(clip[i], index);
      used = 0;
    };
    const auto deadline = GetTickCount64() + 120000;
    while (phase >= 0 && IsWindow(window) && GetTickCount64() < deadline) {
      DXGI_OUTDUPL_FRAME_INFO info{};
      ComPtr<IDXGIResource> surface;
      const int before = phase;
      HRESULT hr = mirror->AcquireNextFrame(30, &info, &surface);
      if (hr == DXGI_ERROR_WAIT_TIMEOUT) continue;
      if (FAILED(hr)) { printf("error %08lx\n", hr); break; }
      auto& f = clip[used];
      // Discard pointer-only updates, repeated presents and transitions
      // between gestures. Never apply a later client size to a stalled copy.
      f.time = info.LastPresentTime.QuadPart;
      if (before > 0 && phase == before && f.time > last && client(f.client)) {
        last = f.time;
        f.phase = before;
        f.skipped = info.AccumulatedFrames > 0 ? info.AccumulatedFrames - 1 : 0;
        RECT frame, region;
        f.clipX = f.clipY = 0;
        if (GetWindowRect(window, &frame) && GetWindowRgnBox(window, &region) == COMPLEXREGION) {
          f.clipX = f.client.right - frame.left - region.right;
          f.clipY = f.client.bottom - frame.top - region.bottom;
        }
        hr = copy(surface.Get(), f);
        RECT after;
        if (hr == S_OK && client(after) && EqualRect(&f.client, &after)) ++used;
        else if (hr == S_OK) printf("changed %u\n", f.phase);
      }
      mirror->ReleaseFrame();
      if (FAILED(hr)) { printf("error %08lx\n", hr); break; }
      if (used == clip.size()) flush();
    }
    flush();
  }
};
}

int main(int argc, char** argv) {
  if (argc != 3) return 2;
  window = reinterpret_cast<HWND>(std::strtoull(argv[1], nullptr, 10));
  pid = std::strtoul(argv[2], nullptr, 10);
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  RECT box;
  if (!pid || !client(box) || !QueryPerformanceFrequency(&frequency)) return 3;
  ComPtr<IDXGIFactory1> factory;
  if (FAILED(CreateDXGIFactory1(IID_PPV_ARGS(&factory)))) return 4;
  std::vector<Feed> feeds;
  for (UINT i = 0;; i++) {
    ComPtr<IDXGIAdapter1> adapter;
    if (FAILED(factory->EnumAdapters1(i, &adapter))) break;
    for (UINT j = 0;; j++) {
      ComPtr<IDXGIOutput> output;
      if (FAILED(adapter->EnumOutputs(j, &output))) break;
      Feed feed;
      if (FAILED(output->GetDesc(&feed.desc)) || !feed.desc.AttachedToDesktop) continue;
      if (feed.desc.Rotation != DXGI_MODE_ROTATION_IDENTITY) return 5;
      HRESULT hr = feed.open(adapter.Get(), output.Get());
      if (FAILED(hr)) { fprintf(stderr, "DuplicateOutput: %08lx\n", hr); return 6; }
      feeds.push_back(std::move(feed));
    }
  }
  if (feeds.empty()) return 7;
  std::vector<std::thread> threads;
  for (unsigned k = 0; k < feeds.size(); k++) threads.emplace_back(&Feed::record, &feeds[k], k);
  printf("ready %zu\n", feeds.size());
  fflush(stdout);
  char line[32];
  while (fgets(line, sizeof(line), stdin)) {
    int next = std::atoi(line);
    if (next < 0) break;
    phase = next;
  }
  phase = -1;
  for (auto& thread : threads) thread.join();
}
