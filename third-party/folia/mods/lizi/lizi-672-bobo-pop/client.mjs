// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-672-bobo-pop: LIZI 672 啵啵白纸 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"啵啵白纸","zh-TW":"啵啵白紙","en":"Bobo Pop","in":"Bobo Pop","vi":"Bobo Giấy Trắng"};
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
    "key": "theme",
    "label": {
      "zh-CN": "画布纸色",
      "zh-TW": "畫布紙色",
      "en": "Canvas paper color",
      "in": "Warna kertas kanvas",
      "vi": "Màu giấy của canvas"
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
        "value": "milk",
        "label": {
          "zh-CN": "奶白",
          "zh-TW": "奶白",
          "en": "Milky white",
          "in": "Putih susu",
          "vi": "Trắng sữa"
        }
      },
      {
        "value": "pure",
        "label": {
          "zh-CN": "纯白",
          "zh-TW": "純白",
          "en": "Pure White",
          "in": "Putih Murni",
          "vi": "Trắng tinh"
        }
      },
      {
        "value": "blush",
        "label": {
          "zh-CN": "奶樱",
          "zh-TW": "奶櫻",
          "en": "Creamy cherry",
          "in": "Ceri krem",
          "vi": "Anh đào kem"
        }
      },
      {
        "value": "mint",
        "label": {
          "zh-CN": "薄荷",
          "zh-TW": "薄荷",
          "en": "Mint",
          "in": "Mint",
          "vi": "Bạc hà"
        }
      },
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
        "value": "custom",
        "label": {
          "zh-CN": "自定义",
          "zh-TW": "自訂",
          "en": "Custom",
          "in": "Kustom",
          "vi": "Tùy chỉnh"
        }
      }
    ],
    "defaultValue": "milk"
  },
  {
    "key": "customBg",
    "label": {
      "zh-CN": "自定义背景（只留歌词）",
      "zh-TW": "自訂背景（只留歌詞）",
      "en": "Custom Background (Keep Lyrics Only)",
      "in": "Latar belakang kustom (hanya sisakan lirik)",
      "vi": "Nền tùy chỉnh (chỉ giữ lời bài hát)"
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
    "key": "bgImg",
    "label": {
      "zh-CN": "背景图片",
      "zh-TW": "背景圖片",
      "en": "Background Image",
      "in": "Gambar Latar Belakang",
      "vi": "Hình nền"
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
    "key": "swapColors",
    "label": {
      "zh-CN": "背景字体对调",
      "zh-TW": "背景字體對調",
      "en": "Swap Background and Font",
      "in": "Tukar Latar Belakang dan Huruf",
      "vi": "Hoán đổi nền và phông chữ"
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
    "key": "bgColor",
    "label": {
      "zh-CN": "背景颜色",
      "zh-TW": "背景顏色",
      "en": "Background Color",
      "in": "Warna Latar Belakang",
      "vi": "Màu nền"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "color",
    "defaultValue": "#faf9f6"
  },
  {
    "key": "inkColor",
    "label": {
      "zh-CN": "字体颜色",
      "zh-TW": "字型顏色",
      "en": "Font Color",
      "in": "Warna font",
      "vi": "Màu chữ"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "color",
    "defaultValue": "#232028"
  },
  {
    "key": "bounce",
    "label": {
      "zh-CN": "Q弹力度",
      "zh-TW": "Q彈力度",
      "en": "Q-Bounce Strength",
      "in": "Kekuatan pantulan Q",
      "vi": "Độ mạnh đàn hồi Q"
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
    "max": 1.8,
    "step": 0.05,
    "defaultValue": 1.8
  },
  {
    "key": "stagger",
    "label": {
      "zh-CN": "逐字间隔",
      "zh-TW": "逐字間隔",
      "en": "Per-Character Spacing",
      "in": "Jarak antarkarakter",
      "vi": "Khoảng cách từng ký tự"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 15,
    "max": 135,
    "step": 5,
    "defaultValue": 55
  },
  {
    "key": "shadow",
    "label": {
      "zh-CN": "浮空投影",
      "zh-TW": "浮空投影",
      "en": "Floating drop shadow",
      "in": "Bayangan apung",
      "vi": "Bóng đổ lơ lửng"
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
    "step": 0.05,
    "defaultValue": 0.7
  },
  {
    "key": "size",
    "label": {
      "zh-CN": "字号倍率",
      "zh-TW": "字級倍率",
      "en": "Font Size Multiplier",
      "in": "Pengali ukuran font",
      "vi": "Hệ số cỡ chữ"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.7,
    "max": 1.5,
    "step": 0.05,
    "defaultValue": 1
  },
  {
    "key": "beatPop",
    "label": {
      "zh-CN": "节拍轻弹",
      "zh-TW": "節拍輕彈",
      "en": "Beat bounce",
      "in": "Pantulan ketukan",
      "vi": "Nảy nhẹ theo phách"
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
    "key": "hud",
    "label": {
      "zh-CN": "底部歌名",
      "zh-TW": "底部歌名",
      "en": "Bottom Song Title",
      "in": "Judul Lagu di Bawah",
      "vi": "Tên bài hát phía dưới"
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
const STAGE_KEYS = ["theme","customBg","bgImg","swapColors","bgColor","inkColor","bounce","stagger","shadow","size","beatPop","hud","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 621,
        blendMode: "normal",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
