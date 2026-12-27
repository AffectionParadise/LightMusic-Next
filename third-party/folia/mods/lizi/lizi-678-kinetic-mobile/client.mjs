// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-678-kinetic-mobile: LIZI 678 悬塑平衡术 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"悬塑平衡术","zh-TW":"懸塑平衡術","en":"Kinetic Mobile","in":"Mobil Kinetik","vi":"Mô Hình Cân Bằng"};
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
    "key": "galleryTheme",
    "label": {
      "zh-CN": "展厅风格",
      "zh-TW": "展廳風格",
      "en": "Gallery Style",
      "in": "Gaya galeri",
      "vi": "Phong cách phòng triển lãm"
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
        "value": "gallery",
        "label": {
          "zh-CN": "象牙石膏",
          "zh-TW": "象牙石膏",
          "en": "Ivory Plaster",
          "in": "Gips gading",
          "vi": "Thạch cao ngà"
        }
      },
      {
        "value": "concrete",
        "label": {
          "zh-CN": "清水混凝土",
          "zh-TW": "清水混凝土",
          "en": "Fair-faced concrete",
          "in": "Beton ekspos",
          "vi": "Bê tông mộc"
        }
      },
      {
        "value": "obsidian",
        "label": {
          "zh-CN": "暗夜聚光",
          "zh-TW": "暗夜聚光",
          "en": "Dark Night Spotlight",
          "in": "Sorotan Malam Kelam",
          "vi": "Đèn rọi đêm tối"
        }
      }
    ],
    "defaultValue": "gallery"
  },
  {
    "key": "useAccent",
    "label": {
      "zh-CN": "封面主色",
      "zh-TW": "封面主色",
      "en": "Dominant cover color",
      "in": "Warna utama sampul",
      "vi": "Màu chính của ảnh bìa"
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
    "key": "camPreset",
    "label": {
      "zh-CN": "策展机位",
      "zh-TW": "策展機位",
      "en": "Curated Camera Position",
      "in": "Posisi Kamera Kurasi",
      "vi": "Vị trí máy quay tuyển chọn"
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
          "zh-CN": "自动漫游",
          "zh-TW": "自動漫遊",
          "en": "Auto Roam",
          "in": "Penjelajahan otomatis",
          "vi": "Tự động dạo quanh"
        }
      },
      {
        "value": "wide",
        "label": {
          "zh-CN": "策展全景",
          "zh-TW": "策展全景",
          "en": "Curated Panorama",
          "in": "Panorama Kurasi",
          "vi": "Toàn cảnh tuyển chọn"
        }
      },
      {
        "value": "macro",
        "label": {
          "zh-CN": "近距悬臂",
          "zh-TW": "近距懸臂",
          "en": "Close-range boom",
          "in": "Lengan kamera jarak dekat",
          "vi": "Cần máy quay tầm gần"
        }
      },
      {
        "value": "shadow",
        "label": {
          "zh-CN": "墙影特写",
          "zh-TW": "牆影特寫",
          "en": "Wall shadow close-up",
          "in": "Close-up bayangan dinding",
          "vi": "Cận cảnh bóng tường"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "windPower",
    "label": {
      "zh-CN": "气流强度",
      "zh-TW": "氣流強度",
      "en": "Airflow intensity",
      "in": "Intensitas aliran udara",
      "vi": "Cường độ luồng gió"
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
    "step": 0.1,
    "defaultValue": 1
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
const STAGE_KEYS = ["galleryTheme","useAccent","camPreset","windPower","lyricSize","quality","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 624,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
