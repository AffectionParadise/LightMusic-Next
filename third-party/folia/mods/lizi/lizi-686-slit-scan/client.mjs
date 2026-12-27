// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-686-slit-scan: LIZI 686 光学狭缝 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"光学狭缝","zh-TW":"光學狹縫","en":"Slit Scan","in":"Pemindaian Celah","vi":"Quét Khe Sáng"};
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
    "key": "layoutMode",
    "label": {
      "zh-CN": "排版方式",
      "zh-TW": "排版方式",
      "en": "Layout method",
      "in": "Metode tata letak",
      "vi": "Cách bố cục"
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
        "value": "mix",
        "label": {
          "zh-CN": "多样轮换",
          "zh-TW": "多樣輪換",
          "en": "Varied rotation",
          "in": "Rotasi bervariasi",
          "vi": "Luân phiên đa dạng"
        }
      },
      {
        "value": "cascade",
        "label": {
          "zh-CN": "斜向阶梯",
          "zh-TW": "斜向階梯",
          "en": "Diagonal Staircase",
          "in": "Tangga diagonal",
          "vi": "Cầu thang chéo"
        }
      },
      {
        "value": "arc",
        "label": {
          "zh-CN": "拱形穹顶",
          "zh-TW": "拱形穹頂",
          "en": "Arched dome",
          "in": "Kubah melengkung",
          "vi": "Mái vòm uốn cong"
        }
      },
      {
        "value": "zflow",
        "label": {
          "zh-CN": "双行 Z 排",
          "zh-TW": "雙行 Z 排",
          "en": "Two-line Z layout",
          "in": "Tata letak Z dua baris",
          "vi": "Bố cục Z hai dòng"
        }
      },
      {
        "value": "split",
        "label": {
          "zh-CN": "左右对撞",
          "zh-TW": "左右對撞",
          "en": "Left-Right Collision",
          "in": "Tabrakan kiri-kanan",
          "vi": "Va chạm trái-phải"
        }
      },
      {
        "value": "center",
        "label": {
          "zh-CN": "居中叠排",
          "zh-TW": "居中疊排",
          "en": "Center stack",
          "in": "Tumpuk di tengah",
          "vi": "Xếp chồng ở giữa"
        }
      },
      {
        "value": "wave",
        "label": {
          "zh-CN": "波浪起伏",
          "zh-TW": "波浪起伏",
          "en": "Wave Undulation",
          "in": "Naik Turun Gelombang",
          "vi": "Nhấp nhô theo sóng"
        }
      },
      {
        "value": "saw",
        "label": {
          "zh-CN": "锯齿交错",
          "zh-TW": "鋸齒交錯",
          "en": "Sawtooth interlace",
          "in": "Gerigi selang-seling",
          "vi": "Răng cưa đan xen"
        }
      }
    ],
    "defaultValue": "mix"
  },
  {
    "key": "swayLoop",
    "label": {
      "zh-CN": "持续摇摆",
      "zh-TW": "持續搖擺",
      "en": "Continuous Sway",
      "in": "Goyangan Terus-Menerus",
      "vi": "Đung đưa liên tục"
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
    "key": "camDyn",
    "label": {
      "zh-CN": "镜头动态",
      "zh-TW": "鏡頭動態",
      "en": "Camera dynamics",
      "in": "Dinamika kamera",
      "vi": "Chuyển động máy quay"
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
    "max": 100,
    "step": 1,
    "defaultValue": 72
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
    "max": 100,
    "step": 1,
    "defaultValue": 82
  },
  {
    "key": "coverMode",
    "label": {
      "zh-CN": "封面显示",
      "zh-TW": "封面顯示",
      "en": "Show cover",
      "in": "Tampilkan sampul",
      "vi": "Hiển thị ảnh bìa"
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
          "zh-CN": "显示封面",
          "zh-TW": "顯示封面",
          "en": "Show Cover",
          "in": "Tampilkan sampul",
          "vi": "Hiển thị bìa"
        }
      },
      {
        "value": "palette-only",
        "label": {
          "zh-CN": "仅取色",
          "zh-TW": "僅取色",
          "en": "Color sampling only",
          "in": "Hanya ambil warna",
          "vi": "Chỉ lấy màu"
        }
      }
    ],
    "defaultValue": "auto"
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
const STAGE_KEYS = ["layoutMode","swayLoop","camDyn","beatImpulse","coverMode","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 630,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
