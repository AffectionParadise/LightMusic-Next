// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-665-color-gazette: LIZI 665 彩色刊报 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"彩色刊报","zh-TW":"彩色刊報","en":"Color Gazette","in":"Gazeta Warna","vi":"Nhật Báo Màu"};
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
    "key": "palette",
    "label": {
      "zh-CN": "色板",
      "zh-TW": "色板",
      "en": "Palette",
      "in": "Palet",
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
          "zh-CN": "跟随封面",
          "zh-TW": "跟隨封面",
          "en": "Follow cover",
          "in": "Ikuti sampul",
          "vi": "Theo ảnh bìa"
        }
      },
      {
        "value": "editorial",
        "label": {
          "zh-CN": "现代红黑",
          "zh-TW": "現代紅黑",
          "en": "Modern Red & Black",
          "in": "Merah-hitam modern",
          "vi": "Đỏ đen hiện đại"
        }
      },
      {
        "value": "cobalt",
        "label": {
          "zh-CN": "钴蓝校样",
          "zh-TW": "鈷藍校樣",
          "en": "Cobalt blue proof",
          "in": "Bukti biru kobalt",
          "vi": "Bản in thử xanh coban"
        }
      }
    ],
    "defaultValue": "cover"
  },
  {
    "key": "paperTone",
    "label": {
      "zh-CN": "纸张底色",
      "zh-TW": "紙張底色",
      "en": "Paper Base Color",
      "in": "Warna dasar kertas",
      "vi": "Màu nền giấy"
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
        "value": "ivory",
        "label": {
          "zh-CN": "复古微黄",
          "zh-TW": "復古微黃",
          "en": "Vintage warm yellow",
          "in": "Kuning hangat retro",
          "vi": "Vàng ấm hoài cổ"
        }
      },
      {
        "value": "white",
        "label": {
          "zh-CN": "纯白铜版",
          "zh-TW": "純白銅版",
          "en": "Pure White Copperplate",
          "in": "Pelat Tembaga Putih Murni",
          "vi": "Bản đồng trắng tinh"
        }
      }
    ],
    "defaultValue": "ivory"
  },
  {
    "key": "camStyle",
    "label": {
      "zh-CN": "运镜",
      "zh-TW": "運鏡",
      "en": "Camera Movement",
      "in": "Gerakan kamera",
      "vi": "Chuyển động máy quay"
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
        "value": "cinema",
        "label": {
          "zh-CN": "电影运镜",
          "zh-TW": "電影運鏡",
          "en": "Cinematic Camera Movement",
          "in": "Gerakan Kamera Sinematik",
          "vi": "Chuyển động máy quay điện ảnh"
        }
      },
      {
        "value": "gentle",
        "label": {
          "zh-CN": "柔和阅读",
          "zh-TW": "柔和閱讀",
          "en": "Soft reading",
          "in": "Bacaan lembut",
          "vi": "Đọc dịu nhẹ"
        }
      }
    ],
    "defaultValue": "cinema"
  },
  {
    "key": "markStyle",
    "label": {
      "zh-CN": "标记",
      "zh-TW": "標記",
      "en": "Marker",
      "in": "Penanda",
      "vi": "Dấu đánh dấu"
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
        "value": "highlight",
        "label": {
          "zh-CN": "荧光划重点",
          "zh-TW": "螢光筆畫重點",
          "en": "Fluorescent Highlighter Emphasis",
          "in": "Penandaan dengan stabilo neon",
          "vi": "Đánh dấu trọng tâm bằng bút dạ quang"
        }
      },
      {
        "value": "stamp",
        "label": {
          "zh-CN": "专色印压",
          "zh-TW": "特別色印壓",
          "en": "Spot-Color Ink Press",
          "in": "Tekanan cetak warna khusus",
          "vi": "Ép mực màu riêng"
        }
      }
    ],
    "defaultValue": "highlight"
  },
  {
    "key": "grain",
    "label": {
      "zh-CN": "纸纹光影",
      "zh-TW": "紙紋光影",
      "en": "Paper Texture Light and Shadow",
      "in": "Cahaya dan bayangan tekstur kertas",
      "vi": "Ánh sáng và bóng đổ của vân giấy"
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
    "defaultValue": 0.65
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
const STAGE_KEYS = ["quality","palette","paperTone","camStyle","markStyle","grain","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 616,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
