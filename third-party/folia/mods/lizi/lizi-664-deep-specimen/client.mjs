// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-664-deep-specimen: LIZI 664 深渊标本 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"深渊标本","zh-TW":"深淵標本","en":"Deep Specimen","in":"Spesimen Samudra","vi":"Mẫu Vật Vực Sâu"};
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
    "key": "slices",
    "label": {
      "zh-CN": "切片",
      "zh-TW": "切片",
      "en": "Slices",
      "in": "Irisan",
      "vi": "Lát cắt"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 3,
    "max": 7,
    "step": 1,
    "defaultValue": 5
  },
  {
    "key": "mode",
    "label": {
      "zh-CN": "成像",
      "zh-TW": "成像",
      "en": "Imaging",
      "in": "Pencitraan",
      "vi": "Tạo ảnh"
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
        "value": "xray",
        "label": {
          "zh-CN": "X光",
          "zh-TW": "X光",
          "en": "X-Ray",
          "in": "Sinar-X",
          "vi": "Tia X"
        }
      },
      {
        "value": "negative",
        "label": {
          "zh-CN": "负片",
          "zh-TW": "負片",
          "en": "Negative",
          "in": "Negatif",
          "vi": "Âm bản"
        }
      },
      {
        "value": "halftone",
        "label": {
          "zh-CN": "网点",
          "zh-TW": "網點",
          "en": "Halftone",
          "in": "Titik halftone",
          "vi": "Lưới chấm halftone"
        }
      },
      {
        "value": "edge",
        "label": {
          "zh-CN": "线稿",
          "zh-TW": "線稿",
          "en": "Line Art",
          "in": "Seni garis",
          "vi": "Nét vẽ"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "subject",
    "label": {
      "zh-CN": "主体",
      "zh-TW": "主體",
      "en": "Main Subject",
      "in": "Subjek utama",
      "vi": "Chủ thể chính"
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
          "zh-CN": "封面",
          "zh-TW": "封面",
          "en": "Cover",
          "in": "Sampul",
          "vi": "Ảnh bìa"
        }
      },
      {
        "value": "specimen",
        "label": {
          "zh-CN": "标本",
          "zh-TW": "標本",
          "en": "Specimen",
          "in": "Spesimen",
          "vi": "Mẫu vật"
        }
      }
    ],
    "defaultValue": "cover"
  },
  {
    "key": "frames",
    "label": {
      "zh-CN": "框密度",
      "zh-TW": "框密度",
      "en": "Frame density",
      "in": "Kerapatan bingkai",
      "vi": "Mật độ khung"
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
    "defaultValue": 0.7
  },
  {
    "key": "dust",
    "label": {
      "zh-CN": "粒子",
      "zh-TW": "粒子",
      "en": "Particles",
      "in": "Partikel",
      "vi": "Hạt"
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
    "defaultValue": 0.55
  },
  {
    "key": "tint",
    "label": {
      "zh-CN": "取色",
      "zh-TW": "取色",
      "en": "Tint",
      "in": "Pewarnaan",
      "vi": "Nhuộm màu"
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
        "value": "off",
        "label": {
          "zh-CN": "关",
          "zh-TW": "關",
          "en": "Off",
          "in": "Mati",
          "vi": "Tắt"
        }
      },
      {
        "value": "light",
        "label": {
          "zh-CN": "淡",
          "zh-TW": "淡",
          "en": "Light",
          "in": "Tipis",
          "vi": "Nhạt"
        }
      },
      {
        "value": "deep",
        "label": {
          "zh-CN": "浓",
          "zh-TW": "濃",
          "en": "Strong",
          "in": "Pekat",
          "vi": "Đậm"
        }
      }
    ],
    "defaultValue": "light"
  },
  {
    "key": "camera",
    "label": {
      "zh-CN": "自动镜头",
      "zh-TW": "自動鏡頭",
      "en": "Auto Camera",
      "in": "Kamera otomatis",
      "vi": "Cú máy tự động"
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
    "key": "shake",
    "type": "boolean",
    "defaultValue": true,
    "label": {
      "zh-CN": "震动",
      "zh-TW": "震動",
      "en": "Shake",
      "in": "Guncangan",
      "vi": "Rung lắc"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    }
  }
];
const STAGE_KEYS = ["quality","slices","mode","subject","frames","dust","tint","camera","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 615,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
