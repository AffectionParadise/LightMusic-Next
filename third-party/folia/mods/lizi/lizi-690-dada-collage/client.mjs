// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-690-dada-collage: LIZI 690 达达剪贴 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"达达剪贴","zh-TW":"達達剪貼","en":"Dada Collage","in":"Kolase Dada","vi":"Cắt Dán Dada"};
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
    "key": "frameRate",
    "label": {
      "zh-CN": "定格帧率",
      "zh-TW": "定格幀率",
      "en": "Freeze-Frame Rate",
      "in": "Laju Frame Beku",
      "vi": "Tốc độ khung hình đóng băng"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 4,
    "max": 12,
    "step": 1,
    "defaultValue": 8
  },
  {
    "key": "tear",
    "label": {
      "zh-CN": "撕边强度",
      "zh-TW": "撕邊強度",
      "en": "Torn-edge intensity",
      "in": "Intensitas tepi robek",
      "vi": "Cường độ mép rách"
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
    "step": 0.1,
    "defaultValue": 1
  },
  {
    "key": "density",
    "label": {
      "zh-CN": "纸片密度",
      "zh-TW": "紙片密度",
      "en": "Paper-Fragment Density",
      "in": "Kepadatan potongan kertas",
      "vi": "Mật độ mảnh giấy"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.4,
    "max": 2,
    "step": 0.1,
    "defaultValue": 1
  },
  {
    "key": "tone",
    "label": {
      "zh-CN": "纸张色调",
      "zh-TW": "紙張色調",
      "en": "Paper Tone",
      "in": "Rona kertas",
      "vi": "Tông màu giấy"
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
        "value": "paper",
        "label": {
          "zh-CN": "牛皮纸",
          "zh-TW": "牛皮紙",
          "en": "Kraft paper",
          "in": "Kertas kraft",
          "vi": "Giấy kraft"
        }
      },
      {
        "value": "news",
        "label": {
          "zh-CN": "报纸",
          "zh-TW": "報紙",
          "en": "Newspaper",
          "in": "Koran",
          "vi": "Báo giấy"
        }
      },
      {
        "value": "ink",
        "label": {
          "zh-CN": "油墨",
          "zh-TW": "油墨",
          "en": "Ink",
          "in": "Tinta",
          "vi": "Mực in"
        }
      }
    ],
    "defaultValue": "paper"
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
const STAGE_KEYS = ["frameRate","tear","density","tone","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 631,
        blendMode: "normal",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
