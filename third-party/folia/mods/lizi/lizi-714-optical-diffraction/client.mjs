// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-714-optical-diffraction: LIZI 714 光栅字境 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"光栅字境","zh-TW":"光柵字境","en":"Optical Diffraction","in":"Difraksi Optik","vi":"Cảnh Chữ Nhiễu Xạ"};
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
      "zh-CN": "风格预设",
      "zh-TW": "風格預設",
      "en": "Style preset",
      "in": "Preset gaya",
      "vi": "Phong cách có sẵn"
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
        "value": "curtain",
        "label": {
          "zh-CN": "光帘",
          "zh-TW": "光簾",
          "en": "Light curtain",
          "in": "Tirai cahaya",
          "vi": "Rèm ánh sáng"
        }
      },
      {
        "value": "iridescent",
        "label": {
          "zh-CN": "虹流",
          "zh-TW": "虹流",
          "en": "Iridescent flow",
          "in": "Aliran pelangi",
          "vi": "Dòng ánh cầu vồng"
        }
      },
      {
        "value": "starburst",
        "label": {
          "zh-CN": "星芒",
          "zh-TW": "星芒",
          "en": "Starburst",
          "in": "Kilau bintang",
          "vi": "Tia sáng sao"
        }
      },
      {
        "value": "slitscan",
        "label": {
          "zh-CN": "熔流",
          "zh-TW": "熔流",
          "en": "Molten flow",
          "in": "Lelehan mengalir",
          "vi": "Dòng dung nham"
        }
      }
    ],
    "defaultValue": "curtain"
  },
  {
    "key": "coreMode",
    "label": {
      "zh-CN": "内核质感",
      "zh-TW": "內核質感",
      "en": "Core texture",
      "in": "Tekstur inti",
      "vi": "Kết cấu lõi"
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
        "value": "silhouette",
        "label": {
          "zh-CN": "剪影",
          "zh-TW": "剪影",
          "en": "Silhouette",
          "in": "Siluet",
          "vi": "Bóng đen"
        }
      },
      {
        "value": "crystal",
        "label": {
          "zh-CN": "晶耀",
          "zh-TW": "晶耀",
          "en": "Crystalline",
          "in": "Kristalin",
          "vi": "Lấp lánh pha lê"
        }
      }
    ],
    "defaultValue": "silhouette"
  },
  {
    "key": "fontStyle",
    "label": {
      "zh-CN": "字体排印",
      "zh-TW": "字型排印",
      "en": "Typography",
      "in": "Tipografi",
      "vi": "Nghệ thuật sắp chữ"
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
        "value": "serif",
        "label": {
          "zh-CN": "锐宋",
          "zh-TW": "銳宋",
          "en": "Sharp Song",
          "in": "Song tajam",
          "vi": "Tống sắc nét"
        }
      },
      {
        "value": "gothic",
        "label": {
          "zh-CN": "圣殿",
          "zh-TW": "聖殿",
          "en": "Sanctuary",
          "in": "Kuil",
          "vi": "Thánh điện"
        }
      },
      {
        "value": "tall",
        "label": {
          "zh-CN": "高拉",
          "zh-TW": "縱向拉伸",
          "en": "Tall stretch",
          "in": "Regangan tinggi",
          "vi": "Kéo giãn cao"
        }
      }
    ],
    "defaultValue": "serif"
  },
  {
    "key": "entryFx",
    "label": {
      "zh-CN": "出字特效",
      "zh-TW": "出字特效",
      "en": "Text Entrance Effects",
      "in": "Efek Kemunculan Teks",
      "vi": "Hiệu ứng xuất hiện chữ"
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
          "zh-CN": "自动轮换",
          "zh-TW": "自動輪換",
          "en": "Auto Rotate",
          "in": "Rotasi otomatis",
          "vi": "Tự động luân phiên"
        }
      },
      {
        "value": "louver",
        "label": {
          "zh-CN": "光栅抽丝",
          "zh-TW": "光柵抽絲",
          "en": "Louver streaks",
          "in": "Berkas kisi cahaya",
          "vi": "Vệt sáng song chắn"
        }
      },
      {
        "value": "prism",
        "label": {
          "zh-CN": "棱镜合焦",
          "zh-TW": "稜鏡合焦",
          "en": "Prism focus",
          "in": "Fokus prisma",
          "vi": "Lấy nét lăng kính"
        }
      },
      {
        "value": "slit",
        "label": {
          "zh-CN": "狭缝刻写",
          "zh-TW": "狹縫刻寫",
          "en": "Slit Engraving",
          "in": "Ukiran celah sempit",
          "vi": "Khắc khe hở"
        }
      },
      {
        "value": "anamorphic",
        "label": {
          "zh-CN": "宽银幕压缩",
          "zh-TW": "寬銀幕壓縮",
          "en": "Anamorphic squeeze",
          "in": "Pemampatan layar lebar",
          "vi": "Nén màn ảnh rộng"
        }
      },
      {
        "value": "etch",
        "label": {
          "zh-CN": "激光蚀刻",
          "zh-TW": "雷射蝕刻",
          "en": "Laser etching",
          "in": "Etsa laser",
          "vi": "Khắc laser"
        }
      },
      {
        "value": "tracking",
        "label": {
          "zh-CN": "字距落位",
          "zh-TW": "字距落位",
          "en": "Letter-Spacing Placement",
          "in": "Penempatan jarak huruf",
          "vi": "Vị trí giãn chữ"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "dispersion",
    "label": {
      "zh-CN": "色散强度",
      "zh-TW": "色散強度",
      "en": "Dispersion intensity",
      "in": "Intensitas dispersi",
      "vi": "Cường độ tán sắc"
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
    "max": 1.6,
    "step": 0.02,
    "defaultValue": 0.85
  },
  {
    "key": "star",
    "label": {
      "zh-CN": "星芒长度",
      "zh-TW": "星芒長度",
      "en": "Starburst Length",
      "in": "Panjang kilau bintang",
      "vi": "Độ dài tia sáng sao"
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
    "max": 1.8,
    "step": 0.02,
    "defaultValue": 1.05
  },
  {
    "key": "silk",
    "label": {
      "zh-CN": "光丝垂坠",
      "zh-TW": "光絲垂墜",
      "en": "Draped light strands",
      "in": "Untaian cahaya tergantung",
      "vi": "Sợi sáng buông rủ"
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
    "step": 0.02,
    "defaultValue": 0.92
  },
  {
    "key": "flow",
    "label": {
      "zh-CN": "流场扰动",
      "zh-TW": "流場擾動",
      "en": "Flow field perturbation",
      "in": "Gangguan medan aliran",
      "vi": "Nhiễu trường dòng chảy"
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
    "max": 1.6,
    "step": 0.02,
    "defaultValue": 0.55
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
    "min": 0,
    "max": 1.6,
    "step": 0.05,
    "defaultValue": 1
  },
  {
    "key": "useAccent",
    "label": {
      "zh-CN": "封面取色",
      "zh-TW": "封面取色",
      "en": "Cover color sampling",
      "in": "Ambil warna sampul",
      "vi": "Lấy màu ảnh bìa"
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
    "key": "showMeta",
    "label": {
      "zh-CN": "曲目角标",
      "zh-TW": "曲目角標",
      "en": "Track corner badge",
      "in": "Lencana sudut lagu",
      "vi": "Nhãn góc bài hát"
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
          "zh-CN": "省电",
          "zh-TW": "省電",
          "en": "Power saving",
          "in": "Hemat daya",
          "vi": "Tiết kiệm điện"
        }
      },
      {
        "value": "mid",
        "label": {
          "zh-CN": "均衡",
          "zh-TW": "均衡",
          "en": "Balanced",
          "in": "Seimbang",
          "vi": "Cân bằng"
        }
      },
      {
        "value": "high",
        "label": {
          "zh-CN": "精细",
          "zh-TW": "精細",
          "en": "Fine",
          "in": "Halus",
          "vi": "Tinh xảo"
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
const STAGE_KEYS = ["preset","coreMode","fontStyle","entryFx","dispersion","star","silk","flow","camAmp","useAccent","showMeta","quality","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 638,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
