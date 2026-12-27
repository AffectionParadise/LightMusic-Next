// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-716-walking-line: LIZI 716 空间游走之线 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"空间游走之线","zh-TW":"空間遊走之線","en":"Walking Line","in":"Garis Berjalan","vi":"Đường Nét Lang Thang"};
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
    "key": "layout",
    "label": {
      "zh-CN": "空间拓扑",
      "zh-TW": "空間拓撲",
      "en": "Spatial topology",
      "in": "Topologi ruang",
      "vi": "Tôpô không gian"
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
        "value": "zigzag",
        "label": {
          "zh-CN": "无限折线",
          "zh-TW": "無限折線",
          "en": "Infinite zigzag",
          "in": "Garis zig-zag tak terbatas",
          "vi": "Đường gấp khúc vô tận"
        }
      },
      {
        "value": "courtyard",
        "label": {
          "zh-CN": "方形回廊",
          "zh-TW": "方形迴廊",
          "en": "Square cloister",
          "in": "Selasar persegi",
          "vi": "Hành lang vuông"
        }
      },
      {
        "value": "corridor",
        "label": {
          "zh-CN": "纵深走廊",
          "zh-TW": "縱深走廊",
          "en": "Depth Corridor",
          "in": "Koridor kedalaman",
          "vi": "Hành lang chiều sâu"
        }
      }
    ],
    "defaultValue": "zigzag"
  },
  {
    "key": "palette",
    "label": {
      "zh-CN": "氛围光晕",
      "zh-TW": "氛圍光暈",
      "en": "Ambient glow",
      "in": "Pendar suasana",
      "vi": "Quầng sáng không gian"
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
        "value": "accent",
        "label": {
          "zh-CN": "跟随封面主色（默认）",
          "zh-TW": "跟隨封面主色（預設）",
          "en": "Follow cover accent color (default)",
          "in": "Ikuti warna utama sampul (default)",
          "vi": "Theo màu chính ảnh bìa (mặc định)"
        }
      },
      {
        "value": "neon",
        "label": {
          "zh-CN": "荧光绿",
          "zh-TW": "螢光綠",
          "en": "Fluorescent Green",
          "in": "Hijau neon",
          "vi": "Xanh dạ quang"
        }
      },
      {
        "value": "ice",
        "label": {
          "zh-CN": "冰蓝",
          "zh-TW": "冰藍",
          "en": "Ice Blue",
          "in": "Biru Es",
          "vi": "Xanh băng"
        }
      },
      {
        "value": "peach",
        "label": {
          "zh-CN": "暖桃",
          "zh-TW": "暖桃",
          "en": "Warm peach",
          "in": "Persik hangat",
          "vi": "Hồng đào ấm"
        }
      },
      {
        "value": "mono",
        "label": {
          "zh-CN": "极简灰",
          "zh-TW": "極簡灰",
          "en": "Minimal gray",
          "in": "Abu-abu minimalis",
          "vi": "Xám tối giản"
        }
      }
    ],
    "defaultValue": "accent"
  },
  {
    "key": "fontStyle",
    "label": {
      "zh-CN": "中文字体",
      "zh-TW": "中文字型",
      "en": "Chinese Font",
      "in": "Font Tionghoa",
      "vi": "Phông chữ Trung Quốc"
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
        "value": "square",
        "label": {
          "zh-CN": "方正几何（默认）",
          "zh-TW": "方正幾何（預設）",
          "en": "Square geometry (default)",
          "in": "Geometri persegi (default)",
          "vi": "Hình học vuông vắn (mặc định)"
        }
      },
      {
        "value": "sans",
        "label": {
          "zh-CN": "黑体现代轮廓",
          "zh-TW": "黑體現代輪廓",
          "en": "Modern sans-serif outline",
          "in": "Garis luar sans-serif modern",
          "vi": "Đường viền sans-serif hiện đại"
        }
      },
      {
        "value": "natural",
        "label": {
          "zh-CN": "楷意舒展笔顺",
          "zh-TW": "楷意舒展筆順",
          "en": "Fluid regular-script strokes",
          "in": "Goresan aksara reguler yang luwes",
          "vi": "Nét chữ khải uyển chuyển"
        }
      },
      {
        "value": "serif",
        "label": {
          "zh-CN": "宋体建筑轮廓",
          "zh-TW": "宋體建築輪廓",
          "en": "Song-style architectural outline",
          "in": "Siluet arsitektur gaya Song",
          "vi": "Đường nét kiến trúc kiểu chữ Tống"
        }
      },
      {
        "value": "geometric",
        "label": {
          "zh-CN": "原版宽扁几何",
          "zh-TW": "原版寬扁幾何",
          "en": "Original Wide-Flat Geometry",
          "in": "Geometri lebar dan pipih asli",
          "vi": "Hình học rộng dẹt nguyên bản"
        }
      }
    ],
    "defaultValue": "square"
  },
  {
    "key": "camMode",
    "label": {
      "zh-CN": "运镜模式",
      "zh-TW": "運鏡模式",
      "en": "Camera Movement Mode",
      "in": "Mode gerakan kamera",
      "vi": "Chế độ chuyển động máy quay"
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
          "zh-CN": "导演",
          "zh-TW": "導演",
          "en": "Director",
          "in": "Sutradara",
          "vi": "Đạo diễn"
        }
      },
      {
        "value": "plan",
        "label": {
          "zh-CN": "俯瞰",
          "zh-TW": "俯瞰",
          "en": "Top-down view",
          "in": "Tampilan dari atas",
          "vi": "Nhìn từ trên xuống"
        }
      },
      {
        "value": "orbit",
        "label": {
          "zh-CN": "自由环绕",
          "zh-TW": "自由環繞",
          "en": "Free Orbit",
          "in": "Orbit bebas",
          "vi": "Quay quanh tự do"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "syncMode",
    "label": {
      "zh-CN": "书写节奏",
      "zh-TW": "書寫節奏",
      "en": "Writing rhythm",
      "in": "Irama penulisan",
      "vi": "Nhịp điệu viết"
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
        "value": "yrc",
        "label": {
          "zh-CN": "逐字追踪",
          "zh-TW": "逐字追蹤",
          "en": "Per-Character Tracking",
          "in": "Pelacakan per karakter",
          "vi": "Theo dõi từng ký tự"
        }
      },
      {
        "value": "line",
        "label": {
          "zh-CN": "整句匀速",
          "zh-TW": "整句勻速",
          "en": "Full-Line Constant Speed",
          "in": "Kecepatan konstan baris penuh",
          "vi": "Tốc độ đều cả câu"
        }
      }
    ],
    "defaultValue": "yrc"
  },
  {
    "key": "ghost",
    "label": {
      "zh-CN": "蓝图残影",
      "zh-TW": "藍圖殘影",
      "en": "Blueprint ghosting",
      "in": "Jejak bayangan cetak biru",
      "vi": "Bóng ma bản vẽ kỹ thuật"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "boolean",
    "defaultValue": false
  },
  {
    "key": "showHud",
    "label": {
      "zh-CN": "空间遥测角标",
      "zh-TW": "空間遙測角標",
      "en": "Spatial telemetry HUD",
      "in": "HUD telemetri ruang",
      "vi": "HUD đo từ xa không gian"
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
    "key": "speed",
    "label": {
      "zh-CN": "巡航倍率",
      "zh-TW": "巡航倍率",
      "en": "Cruise Multiplier",
      "in": "Pengali kecepatan jelajah",
      "vi": "Hệ số tốc độ hành trình"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.3,
    "max": 2.4,
    "step": 0.1,
    "defaultValue": 1
  },
  {
    "key": "trailLength",
    "label": {
      "zh-CN": "丝带长度",
      "zh-TW": "絲帶長度",
      "en": "Ribbon length",
      "in": "Panjang pita",
      "vi": "Độ dài dải ruy băng"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 900,
    "max": 5400,
    "step": 100,
    "defaultValue": 2600
  },
  {
    "key": "whipIntensity",
    "label": {
      "zh-CN": "转角甩镜强度",
      "zh-TW": "轉角甩鏡強度",
      "en": "Corner Whip-Pan Intensity",
      "in": "Intensitas ayunan tajam kamera saat berbelok",
      "vi": "Cường độ vung máy khi chuyển hướng"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0,
    "max": 1.6,
    "step": 0.1,
    "defaultValue": 1
  },
  {
    "key": "motionBlur",
    "label": {
      "zh-CN": "动态模糊",
      "zh-TW": "動態模糊",
      "en": "Motion Blur",
      "in": "Blur Gerakan",
      "vi": "Làm mờ chuyển động"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0,
    "max": 1.5,
    "step": 0.1,
    "defaultValue": 0.8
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
    "defaultValue": false
  }
];
const STAGE_KEYS = ["layout","palette","fontStyle","camMode","syncMode","ghost","showHud","speed","trailLength","whipIntensity","motionBlur","quality","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 640,
        blendMode: "normal",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
