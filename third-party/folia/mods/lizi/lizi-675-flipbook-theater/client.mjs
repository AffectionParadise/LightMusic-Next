// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-675-flipbook-theater: LIZI 675 手翻书剧场 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"手翻书剧场","zh-TW":"手翻書劇場","en":"Flipbook Theater","in":"Teater Buku Lipat","vi":"Rạp Sách Lật"};
const SETTINGS = [
  {
    "key": "transparentBg",
    "type": "boolean",
    "defaultValue": true,
    "label": {
      "zh-CN": "透明背景",
      "zh-TW": "透明背景",
      "en": "Transparent background",
      "in": "Latar transparan",
      "vi": "Nền trong suốt"
    },
    "description": {
      "zh-CN": "去掉形态自己的底色，让 Folia 的背景透出来。",
      "zh-TW": "去掉形態自己的底色，讓 Folia 的背景透出來。",
      "en": "Remove the stage paint so the Folia background shows through.",
      "in": "Hapus latar panggung agar latar Folia terlihat.",
      "vi": "Bỏ nền của hiệu ứng để lộ nền Folia."
    },
    "group": {
      "zh-CN": "背景与外观",
      "zh-TW": "背景與外觀",
      "en": "Background & appearance",
      "in": "Latar & tampilan",
      "vi": "Nền & hiển thị"
    }
  },
  {
    "key": "opacity",
    "type": "number",
    "min": 0.2,
    "max": 1,
    "step": 0.01,
    "defaultValue": 1,
    "label": {
      "zh-CN": "不透明度",
      "zh-TW": "不透明度",
      "en": "Opacity",
      "in": "Opasitas",
      "vi": "Độ mờ"
    },
    "description": {
      "zh-CN": "整个舞台的不透明度。",
      "zh-TW": "整個舞台的不透明度。",
      "en": "Opacity of the whole stage.",
      "in": "Opasitas seluruh panggung.",
      "vi": "Độ mờ của toàn bộ sân khấu."
    },
    "group": {
      "zh-CN": "背景与外观",
      "zh-TW": "背景與外觀",
      "en": "Background & appearance",
      "in": "Latar & tampilan",
      "vi": "Nền & hiển thị"
    }
  },
  {
    "key": "followTheme",
    "type": "boolean",
    "defaultValue": true,
    "label": {
      "zh-CN": "跟随宿主主题",
      "zh-TW": "跟隨宿主主題",
      "en": "Follow host theme",
      "in": "Ikuti tema inang",
      "vi": "Theo chủ đề máy chủ"
    },
    "description": {
      "zh-CN": "用当前 Folia 主题的强调色驱动舞台；关闭后使用自定义强调色。",
      "zh-TW": "用目前 Folia 主題的強調色驅動舞台；關閉後使用自訂強調色。",
      "en": "Drive the stage with the current Folia theme accent. Turn off to use the custom accent.",
      "in": "Gunakan aksen tema Folia saat ini. Matikan untuk memakai aksen khusus.",
      "vi": "Dùng màu nhấn của chủ đề Folia hiện tại; tắt để dùng màu tùy chỉnh."
    },
    "group": {
      "zh-CN": "背景与外观",
      "zh-TW": "背景與外觀",
      "en": "Background & appearance",
      "in": "Latar & tampilan",
      "vi": "Nền & hiển thị"
    }
  },
  {
    "key": "accentColor",
    "type": "color",
    "defaultValue": "#96a5ff",
    "label": {
      "zh-CN": "强调色",
      "zh-TW": "強調色",
      "en": "Accent color",
      "in": "Warna aksen",
      "vi": "Màu nhấn"
    },
    "description": {
      "zh-CN": "仅在不跟随主题时生效。更改会重新向舞台发送 init。",
      "zh-TW": "僅在不跟隨主題時生效。更改會重新向舞台傳送 init。",
      "en": "Used only when Follow theme is off. Changing it re-sends init.",
      "in": "Dipakai hanya bila Ikuti tema mati. Mengubahnya mengirim ulang init.",
      "vi": "Chỉ dùng khi tắt Theo chủ đề. Đổi màu sẽ gửi lại init."
    },
    "group": {
      "zh-CN": "背景与外观",
      "zh-TW": "背景與外觀",
      "en": "Background & appearance",
      "in": "Latar & tampilan",
      "vi": "Nền & hiển thị"
    }
  },
  {
    "key": "fps",
    "label": {
      "zh-CN": "翻页帧率",
      "zh-TW": "翻頁幀率",
      "en": "Page-flip frame rate",
      "in": "Laju bingkai balik halaman",
      "vi": "Tốc độ khung hình lật trang"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 10,
    "max": 20,
    "step": 1,
    "defaultValue": 14
  },
  {
    "key": "paperTheme",
    "label": {
      "zh-CN": "纸张风格",
      "zh-TW": "紙張風格",
      "en": "Paper Style",
      "in": "Gaya kertas",
      "vi": "Phong cách giấy"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "select",
    "options": [
      {
        "value": "cream",
        "label": {
          "zh-CN": "米白素描",
          "zh-TW": "米白素描",
          "en": "Cream sketch",
          "in": "Sketsa krem",
          "vi": "Ký họa màu kem"
        }
      },
      {
        "value": "kraft",
        "label": {
          "zh-CN": "牛皮纸",
          "zh-TW": "牛皮紙",
          "en": "Kraft paper",
          "in": "Kertas kraft",
          "vi": "Giấy kraft"
        }
      },
      {
        "value": "chalk",
        "label": {
          "zh-CN": "黑板粉笔",
          "zh-TW": "黑板粉筆",
          "en": "Blackboard chalk",
          "in": "Kapur papan tulis",
          "vi": "Phấn bảng đen"
        }
      }
    ],
    "defaultValue": "cream"
  },
  {
    "key": "camMode",
    "label": {
      "zh-CN": "镜头视角",
      "zh-TW": "鏡頭視角",
      "en": "Camera angle",
      "in": "Sudut pandang kamera",
      "vi": "Góc nhìn máy quay"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "select",
    "options": [
      {
        "value": "auto",
        "label": {
          "zh-CN": "自动推近",
          "zh-TW": "自動推近",
          "en": "Auto Push-In",
          "in": "Dorongan maju otomatis",
          "vi": "Tự động đẩy tới"
        }
      },
      {
        "value": "closeup",
        "label": {
          "zh-CN": "满屏画稿",
          "zh-TW": "滿屏畫稿",
          "en": "Full-screen artwork",
          "in": "Gambar penuh layar",
          "vi": "Tranh vẽ toàn màn hình"
        }
      },
      {
        "value": "desk",
        "label": {
          "zh-CN": "桌面全景",
          "zh-TW": "桌面全景",
          "en": "Desktop Panorama",
          "in": "Panorama desktop",
          "vi": "Toàn cảnh màn hình"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "beatSync",
    "label": {
      "zh-CN": "节拍拨页",
      "zh-TW": "節拍撥頁",
      "en": "Beat page flip",
      "in": "Balik halaman per ketukan",
      "vi": "Lật trang theo phách"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "boolean",
    "defaultValue": true
  },
  {
    "key": "waveStyle",
    "label": {
      "zh-CN": "音频波浪",
      "zh-TW": "音訊波浪",
      "en": "Audio Wave",
      "in": "Gelombang audio",
      "vi": "Sóng âm thanh"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "select",
    "options": [
      {
        "value": "bars",
        "label": {
          "zh-CN": "律动竖条",
          "zh-TW": "律動豎條",
          "en": "Rhythmic vertical bars",
          "in": "Batang vertikal berirama",
          "vi": "Thanh dọc theo nhịp"
        }
      },
      {
        "value": "wave",
        "label": {
          "zh-CN": "手绘声波",
          "zh-TW": "手繪聲波",
          "en": "Hand-drawn sound wave",
          "in": "Gelombang suara gambar tangan",
          "vi": "Sóng âm vẽ tay"
        }
      },
      {
        "value": "off",
        "label": {
          "zh-CN": "关闭",
          "zh-TW": "關閉",
          "en": "Off",
          "in": "Nonaktif",
          "vi": "Tắt"
        }
      }
    ],
    "defaultValue": "bars"
  },
  {
    "key": "lyricSize",
    "label": {
      "zh-CN": "歌词大小",
      "zh-TW": "歌詞大小",
      "en": "Lyric size",
      "in": "Ukuran lirik",
      "vi": "Kích thước lời ca"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.8,
    "max": 1.4,
    "step": 0.05,
    "defaultValue": 1
  },
  {
    "key": "quality",
    "label": {
      "zh-CN": "画质",
      "zh-TW": "畫質",
      "en": "Quality",
      "in": "Kualitas",
      "vi": "Chất lượng"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "select",
    "options": [
      {
        "value": "auto",
        "label": {
          "zh-CN": "自动",
          "zh-TW": "自動",
          "en": "Auto",
          "in": "Otomatis",
          "vi": "Tự động"
        }
      },
      {
        "value": "high",
        "label": {
          "zh-CN": "高",
          "zh-TW": "高",
          "en": "High",
          "in": "Tinggi",
          "vi": "Cao"
        }
      },
      {
        "value": "mid",
        "label": {
          "zh-CN": "中",
          "zh-TW": "中",
          "en": "Medium",
          "in": "Sedang",
          "vi": "Trung bình"
        }
      },
      {
        "value": "low",
        "label": {
          "zh-CN": "低",
          "zh-TW": "低",
          "en": "Low",
          "in": "Rendah",
          "vi": "Thấp"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "shake",
    "label": {
      "zh-CN": "节拍微震",
      "zh-TW": "節拍微震",
      "en": "Subtle beat shake",
      "in": "Getaran halus ketukan",
      "vi": "Rung nhẹ theo phách"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "boolean",
    "defaultValue": true
  }
];
const STAGE_KEYS = ["fps","paperTheme","camMode","beatSync","waveStyle","lyricSize","quality","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 623,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
