// "Night Gates": a small playable native game for exercising real display
// transitions without touching an installed game's settings or save data.
// Move with Up/Down to fly through the gates. Space resumes the demo pilot.
// F6 windowed, F7 borderless, F8 DXGI exclusive. Escape stops the game.
#pragma once
#include <d2d1.h>
#include <cmath>
#include <chrono>
#pragma comment(lib, "d2d1.lib")

class NightGates {
  using Clock = std::chrono::steady_clock;
  Clock::time_point last{};
  Microsoft::WRL::ComPtr<ID2D1Factory> paint;
  Microsoft::WRL::ComPtr<ID2D1RenderTarget> surface;
  Microsoft::WRL::ComPtr<ID2D1SolidColorBrush> brush;
  float y = 225, velocity = 0, gate = 404, flash = 0;
  bool autoFly = true, up = false, down = false;
  static float gap(unsigned index) { return 225.f + 112.f * std::sin(index * 1.72f); }
  void line(float x, float a, float right, float b, unsigned color, float width = 2) {
    brush->SetColor(D2D1::ColorF(color));
    surface->DrawLine({x, a}, {right, b}, brush.Get(), width);
  }
  void orb(float x, float a, float radius, unsigned color) {
    brush->SetColor(D2D1::ColorF(color));
    surface->FillEllipse(D2D1::Ellipse({x,a}, radius, radius), brush.Get());
  }

public:
  unsigned score = 0, missed = 0, ticks = 0;
  float distance = 0;

  void steer(WPARAM key, bool pressed) {
    if (key == VK_SPACE && pressed) autoFly = true;
    if (key != VK_UP && key != VK_DOWN) return;
    autoFly = false;
    if (key == VK_UP) up = pressed;
    if (key == VK_DOWN) down = pressed;
  }
  void detach() {
    brush.Reset();
    surface.Reset();
  }
  HRESULT attach(IDXGISwapChain* chain) {
    if (!paint) {
      HRESULT hr = D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, paint.GetAddressOf());
      if (FAILED(hr)) return hr;
    }
    Microsoft::WRL::ComPtr<IDXGISurface> back;
    auto hr = chain->GetBuffer(0, IID_PPV_ARGS(&back));
    if (FAILED(hr)) return hr;
    const auto props = D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_HARDWARE,
      D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_IGNORE), 96, 96);
    hr = paint->CreateDxgiSurfaceRenderTarget(back.Get(), props, &surface);
    if (FAILED(hr)) return hr;
    return surface->CreateSolidColorBrush(D2D1::ColorF(0xffffff), &brush);
  }
  HRESULT draw() {
    const auto now = Clock::now();
    float dt = std::chrono::duration<float>(now - last).count();
    last = now;
    // Never integrate a device reset or time spent in another app as travel.
    if (dt > .05f) dt = .016f;
    const unsigned next = score + missed;
    const float desired = autoFly ? (gap(next) - y) * 6.f : (int(down) - int(up)) * 380.f;
    velocity += (desired - velocity) * (1.f - std::exp(-14.f * dt));
    y += velocity * dt;
    if (y < 18 || y > 432) { y = y < 18 ? 18.f : 432.f; velocity = 0; }
    const float travel = dt * (310.f + 8.f * (score % 10));
    ++ticks;
    distance += travel;
    gate -= travel;
    flash -= dt;
    if (gate < 146) {
      if (std::abs(y - gap(next)) < 49) ++score;
      else { ++missed; flash = .3f; }
      gate += 307;
    }
    surface->BeginDraw();
    const auto size = surface->GetSize();
    const float scale = size.width / size.height < 800.f / 450 ? size.width / 800 : size.height / 450;
    surface->Clear(D2D1::ColorF(0x0b182b));
    surface->SetTransform(D2D1::Matrix3x2F::Scale(scale,scale) *
      D2D1::Matrix3x2F::Translation((size.width - 800*scale)*.5f, (size.height - 450*scale)*.5f));
    for (int i=0; i<93; ++i) {
      float x = std::fmod(1200.f + i*97 - std::fmod(distance * (.04f + (i%4)*.04f), 1200.f), 1200.f)-200;
      orb(x, float(i*113 % 440), i%4 ? .9f : 1.6f, i%3 ? 0x365379 : 0x7c94a8);
    }
    for (int i=0; i<3; ++i) {
      float x = gate + i*307, a = gap(score + missed + i);
      line(x, 0, x, a-60, 0x184366, 16);
      line(x, a+60, x, 450, 0x184366, 16);
      for (float dy : {-60.f,60.f}) {
        line(x-9, a+dy, x+9, a+dy, 0x50dabf, 5);
        orb(x, a+dy, 3, 0xcbffed);
      }
    }
    for (int i=0; i<14; ++i) orb(138-i*5.f, y+velocity*i*.003f, (14-i)*.39f, 0x286891);
    orb(146, y, 10, flash > 0 ? 0xff735c : 0xeac16a);
    orb(149, y-2, 5, 0xfff3c6);
    for (unsigned i=0; i<12; ++i) line(24.f+15*i,23,34.f+15*i,23,i < score%13 ? 0x8efadf : 0x355477,4);
    return surface->EndDraw();
  }
};
