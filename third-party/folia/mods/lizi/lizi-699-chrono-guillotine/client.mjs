// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-699-chrono-guillotine: LIZI 699 断时巨刃 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"断时巨刃","zh-TW":"斷時巨刃","en":"Chrono Guillotine","in":"Guillotine Waktu","vi":"Đoạn Thời Lưỡi Dao"};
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
    "key": "preset",
    "label": {
      "zh-CN": "视觉强度预设",
      "zh-TW": "視覺強度預設",
      "en": "Visual intensity preset",
      "in": "Preset intensitas visual",
      "vi": "Preset cường độ hình ảnh"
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
        "value": "raw",
        "label": {
          "zh-CN": "原版",
          "zh-TW": "原版",
          "en": "Original",
          "in": "Versi asli",
          "vi": "Bản gốc"
        }
      },
      {
        "value": "balanced",
        "label": {
          "zh-CN": "缓和",
          "zh-TW": "緩和",
          "en": "Gentle",
          "in": "Lembut",
          "vi": "Dịu nhẹ"
        }
      },
      {
        "value": "calm",
        "label": {
          "zh-CN": "克制",
          "zh-TW": "克制",
          "en": "Restrained",
          "in": "Terkendali",
          "vi": "Tiết chế"
        }
      }
    ],
    "defaultValue": "balanced"
  },
  {
    "key": "shake",
    "label": {
      "zh-CN": "镜头震颤（关即不颤）",
      "zh-TW": "鏡頭震顫（關即不顫）",
      "en": "Camera shake (off = no shake)",
      "in": "Getaran kamera (mati = tanpa getaran)",
      "vi": "Rung máy quay (tắt = không rung)"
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
    "key": "textMode",
    "label": {
      "zh-CN": "歌词排布模式",
      "zh-TW": "歌詞排列模式",
      "en": "Lyric layout mode",
      "in": "Mode tata letak lirik",
      "vi": "Chế độ bố trí lời ca"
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
          "zh-CN": "随预设",
          "zh-TW": "隨預設",
          "en": "Follow preset",
          "in": "Ikuti preset",
          "vi": "Theo preset"
        }
      },
      {
        "value": "line_hi",
        "label": {
          "zh-CN": "整句高亮",
          "zh-TW": "整句高亮",
          "en": "Full-Line Highlight",
          "in": "Sorotan baris penuh",
          "vi": "Tô sáng cả câu"
        }
      },
      {
        "value": "token",
        "label": {
          "zh-CN": "单词快切",
          "zh-TW": "單字快切",
          "en": "Rapid Word Cuts",
          "in": "Potongan Cepat per Kata",
          "vi": "Cắt nhanh từng từ"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "textLevel",
    "label": {
      "zh-CN": "文字水平锁定",
      "zh-TW": "文字水平鎖定",
      "en": "Text horizontal lock",
      "in": "Kunci horizontal teks",
      "vi": "Khóa ngang văn bản"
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
          "zh-CN": "随预设",
          "zh-TW": "隨預設",
          "en": "Follow preset",
          "in": "Ikuti preset",
          "vi": "Theo preset"
        }
      },
      {
        "value": "lock",
        "label": {
          "zh-CN": "水平锁定",
          "zh-TW": "水平鎖定",
          "en": "Horizontal lock",
          "in": "Kunci horizontal",
          "vi": "Khóa ngang"
        }
      },
      {
        "value": "soft",
        "label": {
          "zh-CN": "轻微倾角",
          "zh-TW": "輕微傾角",
          "en": "Slight tilt",
          "in": "Kemiringan ringan",
          "vi": "Nghiêng nhẹ"
        }
      },
      {
        "value": "free",
        "label": {
          "zh-CN": "随镜头转",
          "zh-TW": "隨鏡頭轉",
          "en": "Turn with camera",
          "in": "Berputar mengikuti kamera",
          "vi": "Xoay theo camera"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "strobeMode",
    "label": {
      "zh-CN": "频闪强度",
      "zh-TW": "頻閃強度",
      "en": "Strobe intensity",
      "in": "Intensitas strobo",
      "vi": "Cường độ nhấp nháy"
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
          "zh-CN": "随预设",
          "zh-TW": "隨預設",
          "en": "Follow preset",
          "in": "Ikuti preset",
          "vi": "Theo preset"
        }
      },
      {
        "value": "full",
        "label": {
          "zh-CN": "原版强闪",
          "zh-TW": "原版強閃",
          "en": "Original Strong Flash",
          "in": "Kilatan kuat asli",
          "vi": "Chớp sáng mạnh nguyên bản"
        }
      },
      {
        "value": "soft",
        "label": {
          "zh-CN": "柔和切闪",
          "zh-TW": "柔和切閃",
          "en": "Soft cut flash",
          "in": "Kilatan potongan lembut",
          "vi": "Chớp cắt dịu nhẹ"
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
    "defaultValue": "auto"
  },
  {
    "key": "safeFit",
    "label": {
      "zh-CN": "视口防裁切",
      "zh-TW": "視口防裁切",
      "en": "Prevent viewport clipping",
      "in": "Cegah pemotongan viewport",
      "vi": "Ngăn cắt khung nhìn"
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
    "key": "cameraDynamics",
    "label": {
      "zh-CN": "镜头幅度",
      "zh-TW": "鏡頭幅度",
      "en": "Camera amplitude",
      "in": "Amplitudo kamera",
      "vi": "Biên độ máy quay"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.2,
    "max": 2,
    "step": 0.05,
    "defaultValue": 1.15
  },
  {
    "key": "beatImpulse",
    "label": {
      "zh-CN": "节拍冲击",
      "zh-TW": "節拍衝擊",
      "en": "Beat impact",
      "in": "Hentakan ketukan",
      "vi": "Tác động phách"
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
    "max": 2,
    "step": 0.05,
    "defaultValue": 1.2
  },
  {
    "key": "simBeat",
    "label": {
      "zh-CN": "无鼓点模拟节拍",
      "zh-TW": "無鼓點模擬節拍",
      "en": "Beat simulation without drums",
      "in": "Simulasi ketukan tanpa drum",
      "vi": "Mô phỏng nhịp khi không có trống"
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
    "key": "coverMode",
    "label": {
      "zh-CN": "封面展示",
      "zh-TW": "封面展示",
      "en": "Cover display",
      "in": "Tampilan sampul",
      "vi": "Trưng bày ảnh bìa"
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
        "value": "show",
        "label": {
          "zh-CN": "常显",
          "zh-TW": "常顯",
          "en": "Always Visible",
          "in": "Selalu Tampil",
          "vi": "Luôn hiển thị"
        }
      },
      {
        "value": "palette-only",
        "label": {
          "zh-CN": "仅调色",
          "zh-TW": "僅調色",
          "en": "Color adjustment only",
          "in": "Hanya pewarnaan",
          "vi": "Chỉ chỉnh màu"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "seed",
    "label": {
      "zh-CN": "排布种子",
      "zh-TW": "排布種子",
      "en": "Layout seed",
      "in": "Seed tata letak",
      "vi": "Hạt giống bố cục"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 1,
    "max": 9999,
    "step": 1,
    "defaultValue": 4242
  },
  {
    "key": "shotOrder",
    "label": {
      "zh-CN": "构图顺序",
      "zh-TW": "構圖順序",
      "en": "Composition order",
      "in": "Urutan komposisi",
      "vi": "Thứ tự bố cục"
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
        "value": "random",
        "label": {
          "zh-CN": "轮换",
          "zh-TW": "輪換",
          "en": "Cycle",
          "in": "Bergiliran",
          "vi": "Luân phiên"
        }
      },
      {
        "value": "fixed",
        "label": {
          "zh-CN": "顺序",
          "zh-TW": "順序",
          "en": "Sequential",
          "in": "Berurutan",
          "vi": "Tuần tự"
        }
      }
    ],
    "defaultValue": "random"
  },
  {
    "key": "tokenize",
    "label": {
      "zh-CN": "分词粒度",
      "zh-TW": "分詞粒度",
      "en": "Segmentation granularity",
      "in": "Granularitas segmentasi",
      "vi": "Độ chi tiết phân đoạn"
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
        "value": "word",
        "label": {
          "zh-CN": "词块",
          "zh-TW": "詞塊",
          "en": "Word Block",
          "in": "Blok Kata",
          "vi": "Khối từ"
        }
      },
      {
        "value": "char",
        "label": {
          "zh-CN": "逐字",
          "zh-TW": "逐字",
          "en": "Character by Character",
          "in": "Per karakter",
          "vi": "Từng ký tự"
        }
      },
      {
        "value": "line",
        "label": {
          "zh-CN": "整句",
          "zh-TW": "整句",
          "en": "Whole Line",
          "in": "Satu baris penuh",
          "vi": "Cả câu"
        }
      }
    ],
    "defaultValue": "word"
  },
  {
    "key": "chroma",
    "label": {
      "zh-CN": "色散重影",
      "zh-TW": "色散重影",
      "en": "Dispersion ghosting",
      "in": "Bayangan ganda dispersi",
      "vi": "Bóng mờ tán sắc"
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
    "key": "grain",
    "label": {
      "zh-CN": "胶片颗粒",
      "zh-TW": "底片顆粒",
      "en": "Film grain",
      "in": "Butiran film",
      "vi": "Nhiễu hạt phim"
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
    "key": "scanlines",
    "label": {
      "zh-CN": "扫描线",
      "zh-TW": "掃描線",
      "en": "Scanlines",
      "in": "Garis pindai",
      "vi": "Đường quét"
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
    "defaultValue": "high"
  }
];
const STAGE_KEYS = ["preset","shake","textMode","textLevel","strobeMode","safeFit","cameraDynamics","beatImpulse","simBeat","coverMode","seed","shotOrder","tokenize","chroma","grain","scanlines","quality"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 634,
        blendMode: "screen",
        strip2d: false,
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
