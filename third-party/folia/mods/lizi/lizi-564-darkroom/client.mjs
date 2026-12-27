// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-564-darkroom: LIZI 564 暗房显影 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"暗房显影","zh-TW":"暗房顯影","en":"Darkroom","in":"Ruang Gelap","vi":"Phòng Tối"};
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
    "key": "photoMode",
    "label": {
      "zh-CN": "相片模式",
      "zh-TW": "相片模式",
      "en": "Photo Mode",
      "in": "Mode foto",
      "vi": "Chế độ ảnh"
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
        "value": "multi",
        "label": {
          "zh-CN": "多相片巡游",
          "zh-TW": "多相片巡遊",
          "en": "Multi-photo tour",
          "in": "Tur multi-foto",
          "vi": "Du hành đa ảnh"
        }
      },
      {
        "value": "single",
        "label": {
          "zh-CN": "单相片模式",
          "zh-TW": "單相片模式",
          "en": "Single Photo Mode",
          "in": "Mode Foto Tunggal",
          "vi": "Chế độ ảnh đơn"
        }
      }
    ],
    "defaultValue": "multi"
  },
  {
    "key": "camStyle",
    "label": {
      "zh-CN": "运镜风格",
      "zh-TW": "運鏡風格",
      "en": "Camera Movement Style",
      "in": "Gaya gerakan kamera",
      "vi": "Phong cách chuyển động máy quay"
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
        "value": "whip",
        "label": {
          "zh-CN": "非线性甩镜",
          "zh-TW": "非線性甩鏡",
          "en": "Nonlinear whip pan",
          "in": "Pan cepat nonlinier",
          "vi": "Lia máy phi tuyến"
        }
      },
      {
        "value": "orbit",
        "label": {
          "zh-CN": "游弋绕飞",
          "zh-TW": "游弋繞飛",
          "en": "Roaming Orbit Flight",
          "in": "Melayang mengitari",
          "vi": "Bay lượn vòng quanh"
        }
      },
      {
        "value": "impact",
        "label": {
          "zh-CN": "重拍冲镜",
          "zh-TW": "重拍衝鏡",
          "en": "Downbeat Camera Rush",
          "in": "Hantaman kamera saat ketukan kuat",
          "vi": "Cú lao máy quay theo phách mạnh"
        }
      },
      {
        "value": "calm",
        "label": {
          "zh-CN": "静稳机位",
          "zh-TW": "靜穩機位",
          "en": "Steady quiet camera",
          "in": "Kamera tenang stabil",
          "vi": "Máy quay tĩnh ổn định"
        }
      }
    ],
    "defaultValue": "whip"
  },
  {
    "key": "textAlign",
    "label": {
      "zh-CN": "文字对正",
      "zh-TW": "文字對正",
      "en": "Text alignment",
      "in": "Perataan teks",
      "vi": "Căn chỉnh văn bản"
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
        "value": "center",
        "label": {
          "zh-CN": "正对居中",
          "zh-TW": "正對居中",
          "en": "Front-Facing and Centered",
          "in": "Menghadap depan di tengah",
          "vi": "Chính diện, căn giữa"
        }
      },
      {
        "value": "angled",
        "label": {
          "zh-CN": "立体斜切",
          "zh-TW": "立體斜切",
          "en": "3D angled cut",
          "in": "Potongan miring 3D",
          "vi": "Cắt xiên 3D"
        }
      }
    ],
    "defaultValue": "center"
  },
  {
    "key": "textSize",
    "label": {
      "zh-CN": "字号",
      "zh-TW": "字體大小",
      "en": "Font Size",
      "in": "Ukuran font",
      "vi": "Cỡ chữ"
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
        "value": "s",
        "label": {
          "zh-CN": "标准",
          "zh-TW": "標準",
          "en": "Standard",
          "in": "Standar",
          "vi": "Tiêu chuẩn"
        }
      },
      {
        "value": "m",
        "label": {
          "zh-CN": "放大",
          "zh-TW": "放大",
          "en": "Enlarged",
          "in": "Diperbesar",
          "vi": "Phóng lớn"
        }
      },
      {
        "value": "l",
        "label": {
          "zh-CN": "超大",
          "zh-TW": "超大",
          "en": "Extra Large",
          "in": "Sangat Besar",
          "vi": "Cực lớn"
        }
      }
    ],
    "defaultValue": "m"
  },
  {
    "key": "camAmp",
    "label": {
      "zh-CN": "运镜幅度",
      "zh-TW": "運鏡幅度",
      "en": "Camera Movement Range",
      "in": "Rentang gerakan kamera",
      "vi": "Biên độ chuyển động máy quay"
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
    "max": 1.5,
    "step": 0.05,
    "defaultValue": 1
  },
  {
    "key": "beatReact",
    "label": {
      "zh-CN": "鼓点冲击",
      "zh-TW": "鼓點衝擊",
      "en": "Drum beat impact",
      "in": "Hentakan drum",
      "vi": "Tác động nhịp trống"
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
const STAGE_KEYS = ["photoMode","camStyle","textAlign","textSize","camAmp","beatReact","quality","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 606,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
