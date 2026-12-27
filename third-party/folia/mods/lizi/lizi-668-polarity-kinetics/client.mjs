// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-668-polarity-kinetics: LIZI 668 极性排版 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"极性排版","zh-TW":"極性排版","en":"Polarity Kinetics","in":"Seni Polaritas","vi":"Điện Cực Chữ Động"};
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
        "value": "low",
        "label": {
          "zh-CN": "低",
          "zh-TW": "低",
          "en": "Low",
          "in": "Rendah",
          "vi": "Thấp"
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
        "value": "high",
        "label": {
          "zh-CN": "高",
          "zh-TW": "高",
          "en": "High",
          "in": "Tinggi",
          "vi": "Cao"
        }
      }
    ],
    "defaultValue": "high"
  },
  {
    "key": "polarity",
    "label": {
      "zh-CN": "极性",
      "zh-TW": "極性",
      "en": "Polarity",
      "in": "Polaritas",
      "vi": "Cực tính"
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
          "zh-CN": "随镜反转",
          "zh-TW": "隨鏡反轉",
          "en": "Invert per shot",
          "in": "Inversi mengikuti bidikan",
          "vi": "Đảo theo cảnh quay"
        }
      },
      {
        "value": "dark",
        "label": {
          "zh-CN": "纯黑极性",
          "zh-TW": "純黑極性",
          "en": "Pure Black Polarity",
          "in": "Polaritas Hitam Murni",
          "vi": "Cực tính đen thuần"
        }
      },
      {
        "value": "light",
        "label": {
          "zh-CN": "纸白极性",
          "zh-TW": "紙白極性",
          "en": "Paper-White Polarity",
          "in": "Polaritas putih kertas",
          "vi": "Cực tính trắng giấy"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "bwFreq",
    "label": {
      "zh-CN": "黑白频率",
      "zh-TW": "黑白頻率",
      "en": "Black-and-white frequency",
      "in": "Frekuensi hitam-putih",
      "vi": "Tần số đen trắng"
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
        "value": "slow",
        "label": {
          "zh-CN": "舒缓",
          "zh-TW": "舒緩",
          "en": "Relaxed",
          "in": "Santai",
          "vi": "Êm dịu"
        }
      },
      {
        "value": "mid",
        "label": {
          "zh-CN": "适中",
          "zh-TW": "適中",
          "en": "Moderate",
          "in": "Sedang",
          "vi": "Vừa phải"
        }
      },
      {
        "value": "high",
        "label": {
          "zh-CN": "高频",
          "zh-TW": "高頻",
          "en": "High frequency",
          "in": "Frekuensi tinggi",
          "vi": "Tần số cao"
        }
      },
      {
        "value": "flash",
        "label": {
          "zh-CN": "极速",
          "zh-TW": "極速",
          "en": "Ultra-fast",
          "in": "Sangat cepat",
          "vi": "Siêu nhanh"
        }
      }
    ],
    "defaultValue": "high"
  },
  {
    "key": "neon",
    "label": {
      "zh-CN": "配色",
      "zh-TW": "配色",
      "en": "Color palette",
      "in": "Palet warna",
      "vi": "Bảng màu"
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
        "value": "cover",
        "label": {
          "zh-CN": "封面取色",
          "zh-TW": "封面取色",
          "en": "Cover color sampling",
          "in": "Ambil warna sampul",
          "vi": "Lấy màu ảnh bìa"
        }
      },
      {
        "value": "mono",
        "label": {
          "zh-CN": "纯粹黑白",
          "zh-TW": "純粹黑白",
          "en": "Pure Black & White",
          "in": "Hitam Putih Murni",
          "vi": "Đen trắng thuần túy"
        }
      },
      {
        "value": "editorial",
        "label": {
          "zh-CN": "印墨朱红",
          "zh-TW": "印墨朱紅",
          "en": "Vermilion Printing Ink",
          "in": "Tinta cetak vermilion",
          "vi": "Mực in đỏ son"
        }
      }
    ],
    "defaultValue": "cover"
  },
  {
    "key": "segMode",
    "label": {
      "zh-CN": "画面词数",
      "zh-TW": "畫面詞數",
      "en": "Words on screen",
      "in": "Jumlah kata di layar",
      "vi": "Số từ trên màn hình"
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
        "value": "seg1",
        "label": {
          "zh-CN": "一词",
          "zh-TW": "一詞",
          "en": "Single Word",
          "in": "Satu kata",
          "vi": "Một từ"
        }
      },
      {
        "value": "seg2",
        "label": {
          "zh-CN": "两词",
          "zh-TW": "兩詞",
          "en": "Two words",
          "in": "Dua kata",
          "vi": "Hai từ"
        }
      },
      {
        "value": "seg3",
        "label": {
          "zh-CN": "三词",
          "zh-TW": "三詞",
          "en": "Three words",
          "in": "Tiga kata",
          "vi": "Ba từ"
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
    "defaultValue": "seg1"
  },
  {
    "key": "grain",
    "label": {
      "zh-CN": "胶片噪点",
      "zh-TW": "底片噪點",
      "en": "Film noise",
      "in": "Noise film",
      "vi": "Nhiễu phim"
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
    "max": 1,
    "step": 0.05,
    "defaultValue": 0.35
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
const STAGE_KEYS = ["quality","polarity","bwFreq","neon","segMode","grain","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 618,
        blendMode: "normal",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
