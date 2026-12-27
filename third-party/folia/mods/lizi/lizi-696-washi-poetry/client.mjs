// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-696-washi-poetry: LIZI 696 和纸诗镜 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"和纸诗镜","zh-TW":"和紙詩鏡","en":"Washi Poetry","in":"Puisi Washi","vi":"Thơ Washi"};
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
    "key": "cameraDynamics",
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
    "min": 0.4,
    "max": 1.6,
    "step": 0.05,
    "defaultValue": 1
  },
  {
    "key": "beatImpulse",
    "label": {
      "zh-CN": "呼吸脉冲",
      "zh-TW": "呼吸脈衝",
      "en": "Breathing pulse",
      "in": "Denyut napas",
      "vi": "Xung nhịp thở"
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
    "key": "breathClock",
    "label": {
      "zh-CN": "柔和呼吸时钟",
      "zh-TW": "柔和呼吸時鐘",
      "en": "Gentle breathing clock",
      "in": "Jam pernapasan lembut",
      "vi": "Đồng hồ nhịp thở dịu nhẹ"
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
    "key": "coverMode",
    "label": {
      "zh-CN": "封面模式",
      "zh-TW": "封面模式",
      "en": "Cover mode",
      "in": "Mode sampul",
      "vi": "Chế độ ảnh bìa"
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
        "value": "palette",
        "label": {
          "zh-CN": "只取色",
          "zh-TW": "只取色",
          "en": "Color Only",
          "in": "Hanya ambil warna",
          "vi": "Chỉ lấy màu"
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
      }
    ],
    "defaultValue": "palette"
  },
  {
    "key": "layoutPreset",
    "label": {
      "zh-CN": "版式预设",
      "zh-TW": "版式預設",
      "en": "Layout Presets",
      "in": "Preset Tata Letak",
      "vi": "Mẫu bố cục"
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
        "value": "classic",
        "label": {
          "zh-CN": "经典 6 套",
          "zh-TW": "經典 6 套",
          "en": "Classic 6 sets",
          "in": "6 set klasik",
          "vi": "6 bộ cổ điển"
        }
      },
      {
        "value": "expanded",
        "label": {
          "zh-CN": "更多新版式",
          "zh-TW": "更多新版式",
          "en": "More new layouts",
          "in": "Lebih banyak tata letak baru",
          "vi": "Thêm kiểu bố cục mới"
        }
      }
    ],
    "defaultValue": "classic"
  },
  {
    "key": "shotOrder",
    "label": {
      "zh-CN": "构图轮换",
      "zh-TW": "構圖輪換",
      "en": "Composition rotation",
      "in": "Rotasi komposisi",
      "vi": "Luân phiên bố cục"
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
        "value": "sequence",
        "label": {
          "zh-CN": "顺序",
          "zh-TW": "順序",
          "en": "Sequential",
          "in": "Berurutan",
          "vi": "Tuần tự"
        }
      },
      {
        "value": "shuffle",
        "label": {
          "zh-CN": "随机",
          "zh-TW": "隨機",
          "en": "Random",
          "in": "Acak",
          "vi": "Ngẫu nhiên"
        }
      }
    ],
    "defaultValue": "sequence"
  },
  {
    "key": "seed",
    "label": {
      "zh-CN": "空间种子",
      "zh-TW": "空間種子",
      "en": "Space seed",
      "in": "Benih ruang",
      "vi": "Hạt giống không gian"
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
    "max": 99,
    "step": 1,
    "defaultValue": 0
  },
  {
    "key": "trail",
    "label": {
      "zh-CN": "残影层数",
      "zh-TW": "殘影層數",
      "en": "Afterimage Layer Count",
      "in": "Jumlah Lapisan Bayangan Sisa",
      "vi": "Số lớp dư ảnh"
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
        "value": "0",
        "label": {
          "zh-CN": "0",
          "zh-TW": "0",
          "en": "0",
          "in": "0",
          "vi": "0"
        }
      },
      {
        "value": "1",
        "label": {
          "zh-CN": "1",
          "zh-TW": "1",
          "en": "1",
          "in": "1",
          "vi": "1"
        }
      },
      {
        "value": "2",
        "label": {
          "zh-CN": "2",
          "zh-TW": "2",
          "en": "2",
          "in": "2",
          "vi": "2"
        }
      }
    ],
    "defaultValue": "2"
  },
  {
    "key": "threadMode",
    "label": {
      "zh-CN": "笔迹模式",
      "zh-TW": "筆跡模式",
      "en": "Stroke Mode",
      "in": "Mode Jejak Goresan",
      "vi": "Chế độ nét bút"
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
        "value": "orbit",
        "label": {
          "zh-CN": "A 牵引",
          "zh-TW": "A 牽引",
          "en": "A Traction",
          "in": "A Traksi",
          "vi": "A Lực kéo"
        }
      },
      {
        "value": "follow",
        "label": {
          "zh-CN": "B 伴字",
          "zh-TW": "B 伴字",
          "en": "B Companion Text",
          "in": "B Teks pendamping",
          "vi": "B Chữ đồng hành"
        }
      },
      {
        "value": "static",
        "label": {
          "zh-CN": "静线",
          "zh-TW": "靜線",
          "en": "Static line",
          "in": "Garis statis",
          "vi": "Đường tĩnh"
        }
      }
    ],
    "defaultValue": "follow"
  },
  {
    "key": "brushLength",
    "label": {
      "zh-CN": "笔迹留存",
      "zh-TW": "筆跡留存",
      "en": "Stroke Persistence",
      "in": "Ketahanan Jejak Goresan",
      "vi": "Độ lưu giữ nét bút"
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
    "max": 20,
    "step": 1,
    "defaultValue": 10
  },
  {
    "key": "brushWidth",
    "label": {
      "zh-CN": "笔锋粗细",
      "zh-TW": "筆鋒粗細",
      "en": "Brush Tip Thickness",
      "in": "Ketebalan Ujung Kuas",
      "vi": "Độ dày đầu cọ"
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
    "max": 2.4,
    "step": 0.1,
    "defaultValue": 1
  },
  {
    "key": "brushInk",
    "label": {
      "zh-CN": "笔墨色调",
      "zh-TW": "筆墨色調",
      "en": "Ink Tone",
      "in": "Nada Warna Tinta",
      "vi": "Tông màu mực"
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
        "value": "ink",
        "label": {
          "zh-CN": "松烟墨",
          "zh-TW": "松煙墨",
          "en": "Pine soot ink",
          "in": "Tinta jelaga pinus",
          "vi": "Mực bồ hóng thông"
        }
      },
      {
        "value": "accent",
        "label": {
          "zh-CN": "封面色",
          "zh-TW": "封面色",
          "en": "Cover color",
          "in": "Warna sampul",
          "vi": "Màu ảnh bìa"
        }
      }
    ],
    "defaultValue": "ink"
  },
  {
    "key": "brushDepth",
    "label": {
      "zh-CN": "立体穿插",
      "zh-TW": "立體穿插",
      "en": "3D interweave",
      "in": "Jalinan 3D",
      "vi": "Đan xen 3D"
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
const STAGE_KEYS = ["cameraDynamics","beatImpulse","breathClock","coverMode","layoutPreset","shotOrder","seed","trail","threadMode","brushLength","brushWidth","brushInk","brushDepth","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 632,
        blendMode: "normal",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
