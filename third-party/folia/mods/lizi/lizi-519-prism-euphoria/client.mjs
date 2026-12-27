// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-519-prism-euphoria: LIZI 519 琉璃幻境 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"琉璃幻境","zh-TW":"琉璃幻境","en":"Prism Euphoria","in":"Euforia Prisma","vi":"Ảo Cảnh Pha Lê"};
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
    "key": "wallBkg",
    "label": {
      "zh-CN": "本机壁纸背景",
      "zh-TW": "本機桌布背景",
      "en": "Local Wallpaper Background",
      "in": "Latar Belakang Wallpaper Lokal",
      "vi": "Nền từ hình nền cục bộ"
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
    "key": "bgSource",
    "label": {
      "zh-CN": "背景来源",
      "zh-TW": "背景來源",
      "en": "Background Source",
      "in": "Sumber Latar Belakang",
      "vi": "Nguồn nền"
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
        "value": "default",
        "label": {
          "zh-CN": "默认",
          "zh-TW": "預設",
          "en": "Default",
          "in": "Bawaan",
          "vi": "Mặc định"
        }
      },
      {
        "value": "wallpaper",
        "label": {
          "zh-CN": "本机壁纸（只留字）",
          "zh-TW": "本機桌布（只留字）",
          "en": "Local Wallpaper (Text Only)",
          "in": "Wallpaper Lokal (Hanya Teks)",
          "vi": "Hình nền cục bộ (chỉ chữ)"
        }
      },
      {
        "value": "custom",
        "label": {
          "zh-CN": "自定义媒体（只留字）",
          "zh-TW": "自訂媒體（只留文字）",
          "en": "Custom Media (Keep Text Only)",
          "in": "Media kustom (hanya sisakan teks)",
          "vi": "Media tùy chỉnh (chỉ giữ chữ)"
        }
      }
    ],
    "defaultValue": "default"
  },
  {
    "key": "bgImage",
    "label": {
      "zh-CN": "自定义背景图片",
      "zh-TW": "自訂背景圖片",
      "en": "Custom Background Image",
      "in": "Gambar latar belakang kustom",
      "vi": "Ảnh nền tùy chỉnh"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "text",
    "defaultValue": "",
    "placeholder": "URL / data: URL"
  },
  {
    "key": "coverPalette",
    "label": {
      "zh-CN": "封面取色背景",
      "zh-TW": "封面取色背景",
      "en": "Cover color background",
      "in": "Latar warna dari sampul",
      "vi": "Nền lấy màu ảnh bìa"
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
    "key": "shake",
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
    },
    "type": "boolean",
    "defaultValue": true
  }
];
const STAGE_KEYS = ["wallBkg","bgSource","bgImage","coverPalette","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 604,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
