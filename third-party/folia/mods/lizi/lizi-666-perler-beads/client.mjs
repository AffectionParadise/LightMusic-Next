// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-666-perler-beads: LIZI 666 拼豆工坊 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"拼豆工坊","zh-TW":"拼豆工坊","en":"Perler Beads","in":"Bengkel Manik","vi":"Xưởng Hạt Cườm"};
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
    "key": "playMode",
    "label": {
      "zh-CN": "拼豆模式",
      "zh-TW": "拼豆模式",
      "en": "Perler bead mode",
      "in": "Mode manik Perler",
      "vi": "Chế độ hạt cườm Perler"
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
        "value": "build",
        "label": {
          "zh-CN": "逐行拼封面",
          "zh-TW": "逐行拼封面",
          "en": "Line-by-Line Cover Assembly",
          "in": "Penyusunan sampul baris demi baris",
          "vi": "Ghép bìa từng dòng"
        }
      },
      {
        "value": "scatter",
        "label": {
          "zh-CN": "逐豆飞拼",
          "zh-TW": "逐豆飛拼",
          "en": "Bean-by-Bean Flying Assembly",
          "in": "Perakitan terbang per biji",
          "vi": "Từng hạt bay ghép"
        }
      },
      {
        "value": "classic",
        "label": {
          "zh-CN": "整图封面",
          "zh-TW": "整圖封面",
          "en": "Full-Image Cover",
          "in": "Sampul gambar penuh",
          "vi": "Bìa toàn ảnh"
        }
      }
    ],
    "defaultValue": "classic"
  },
  {
    "key": "endingMode",
    "label": {
      "zh-CN": "句末结局",
      "zh-TW": "句末結局",
      "en": "End-of-line finale",
      "in": "Akhir baris penutup",
      "vi": "Kết cục cuối câu"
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
          "zh-CN": "随模式",
          "zh-TW": "隨模式",
          "en": "Follow mode",
          "in": "Ikuti mode",
          "vi": "Theo chế độ"
        }
      },
      {
        "value": "explode",
        "label": {
          "zh-CN": "全炸飞",
          "zh-TW": "全炸飛",
          "en": "Blast all away",
          "in": "Ledakkan semua",
          "vi": "Thổi bay tất cả"
        }
      },
      {
        "value": "iron",
        "label": {
          "zh-CN": "全熨平",
          "zh-TW": "全熨平",
          "en": "Iron all flat",
          "in": "Setrika semua hingga rata",
          "vi": "Ủi phẳng tất cả"
        }
      },
      {
        "value": "random",
        "label": {
          "zh-CN": "随机",
          "zh-TW": "隨機",
          "en": "Random",
          "in": "Acak",
          "vi": "Ngẫu nhiên"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "explodePower",
    "label": {
      "zh-CN": "炸飞力度",
      "zh-TW": "炸飛力度",
      "en": "Blast Force",
      "in": "Kekuatan ledakan",
      "vi": "Lực thổi bay"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.5,
    "max": 1.8,
    "step": 0.1,
    "defaultValue": 1
  },
  {
    "key": "beadSpec",
    "label": {
      "zh-CN": "豆粒规格",
      "zh-TW": "豆粒規格",
      "en": "Bead Size",
      "in": "Ukuran Butiran",
      "vi": "Kích cỡ hạt"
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
        "value": "mini",
        "label": {
          "zh-CN": "2.6mm 细豆",
          "zh-TW": "2.6mm 細豆",
          "en": "2.6mm Fine Beads",
          "in": "2.6mm Butiran Halus",
          "vi": "2.6mm hạt nhỏ"
        }
      },
      {
        "value": "midi",
        "label": {
          "zh-CN": "5mm 大豆",
          "zh-TW": "5mm 大豆",
          "en": "5mm Large Beads",
          "in": "5mm Butiran Besar",
          "vi": "5mm hạt lớn"
        }
      }
    ],
    "defaultValue": "mini"
  },
  {
    "key": "boardGrid",
    "label": {
      "zh-CN": "钉板像素",
      "zh-TW": "釘板像素",
      "en": "Pegboard Pixels",
      "in": "Piksel Papan Pasak",
      "vi": "Điểm ảnh bảng ghim"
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
        "value": "29",
        "label": {
          "zh-CN": "29×29",
          "zh-TW": "29×29",
          "en": "29×29",
          "in": "29×29",
          "vi": "29×29"
        }
      },
      {
        "value": "52",
        "label": {
          "zh-CN": "52×52",
          "zh-TW": "52×52",
          "en": "52×52",
          "in": "52×52",
          "vi": "52×52"
        }
      },
      {
        "value": "78",
        "label": {
          "zh-CN": "78×78",
          "zh-TW": "78×78",
          "en": "78×78",
          "in": "78×78",
          "vi": "78×78"
        }
      },
      {
        "value": "104",
        "label": {
          "zh-CN": "104×104",
          "zh-TW": "104×104",
          "en": "104×104",
          "in": "104×104",
          "vi": "104×104"
        }
      }
    ],
    "defaultValue": "104"
  },
  {
    "key": "paletteSet",
    "label": {
      "zh-CN": "拼豆色库",
      "zh-TW": "拼豆色庫",
      "en": "Perler bead color library",
      "in": "Pustaka warna manik Perler",
      "vi": "Thư viện màu hạt cườm Perler"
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
        "value": "full144",
        "label": {
          "zh-CN": "全系 144色",
          "zh-TW": "全系列 144色",
          "en": "Full range, 144 colors",
          "in": "Seri lengkap 144 warna",
          "vi": "Trọn bộ 144 màu"
        }
      },
      {
        "value": "std48",
        "label": {
          "zh-CN": "入门 48色",
          "zh-TW": "入門 48色",
          "en": "Starter 48 colors",
          "in": "Pemula 48 warna",
          "vi": "Khởi đầu 48 màu"
        }
      },
      {
        "value": "raw",
        "label": {
          "zh-CN": "原彩直出",
          "zh-TW": "原彩直出",
          "en": "True-Color Direct Output",
          "in": "Keluaran langsung warna asli",
          "vi": "Xuất trực tiếp màu nguyên bản"
        }
      }
    ],
    "defaultValue": "full144"
  },
  {
    "key": "colorMatch",
    "label": {
      "zh-CN": "选色逻辑",
      "zh-TW": "選色邏輯",
      "en": "Color Selection Logic",
      "in": "Logika pemilihan warna",
      "vi": "Logic chọn màu"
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
        "value": "oklab",
        "label": {
          "zh-CN": "Oklab 感知",
          "zh-TW": "Oklab 感知",
          "en": "Oklab (Perceptual)",
          "in": "Oklab (perseptual)",
          "vi": "Oklab (cảm quan)"
        }
      },
      {
        "value": "dither",
        "label": {
          "zh-CN": "抖动渐变",
          "zh-TW": "抖動漸變",
          "en": "Jitter Gradient",
          "in": "Gradien Getaran",
          "vi": "Chuyển sắc rung"
        }
      },
      {
        "value": "rgb",
        "label": {
          "zh-CN": "经典 RGB",
          "zh-TW": "經典 RGB",
          "en": "Classic RGB",
          "in": "RGB klasik",
          "vi": "RGB cổ điển"
        }
      }
    ],
    "defaultValue": "oklab"
  },
  {
    "key": "failRate",
    "label": {
      "zh-CN": "炸板概率",
      "zh-TW": "炸板機率",
      "en": "Panel Burst Probability",
      "in": "Peluang ledakan panel",
      "vi": "Xác suất nổ bảng"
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
    "step": 0.1,
    "defaultValue": 0.5
  },
  {
    "key": "coverDim",
    "label": {
      "zh-CN": "封面压暗",
      "zh-TW": "封面壓暗",
      "en": "Cover dimming",
      "in": "Peredupan sampul",
      "vi": "Làm tối ảnh bìa"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.15,
    "max": 0.85,
    "step": 0.05,
    "defaultValue": 0.45
  },
  {
    "key": "camTilt",
    "label": {
      "zh-CN": "立体倾角",
      "zh-TW": "立體傾角",
      "en": "3D tilt angle",
      "in": "Sudut kemiringan 3D",
      "vi": "Góc nghiêng 3D"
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
const STAGE_KEYS = ["quality","playMode","endingMode","explodePower","beadSpec","boardGrid","paletteSet","colorMatch","failRate","coverDim","camTilt","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 617,
        blendMode: "screen",
        coverData: true,
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
