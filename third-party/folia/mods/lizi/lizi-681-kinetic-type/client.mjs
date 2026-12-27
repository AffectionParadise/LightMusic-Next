// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-681-kinetic-type: LIZI 681 动能排版 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"动能排版","zh-TW":"動能排版","en":"Kinetic Type","in":"Tipografi Kinetik","vi":"Chữ Động Năng"};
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
    "key": "bgImg",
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
    "type": "text",
    "defaultValue": "",
    "placeholder": "URL / data: URL"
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
    "key": "bgMode",
    "label": {
      "zh-CN": "画布底色",
      "zh-TW": "畫布底色",
      "en": "Canvas base color",
      "in": "Warna dasar kanvas",
      "vi": "Màu nền canvas"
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
        "value": "black",
        "label": {
          "zh-CN": "纯黑",
          "zh-TW": "純黑",
          "en": "Pure Black",
          "in": "Hitam Murni",
          "vi": "Đen thuần"
        }
      },
      {
        "value": "green",
        "label": {
          "zh-CN": "绿幕",
          "zh-TW": "綠幕",
          "en": "Green screen",
          "in": "Layar hijau",
          "vi": "Phông xanh"
        }
      }
    ],
    "defaultValue": "black"
  },
  {
    "key": "accentMode",
    "label": {
      "zh-CN": "主色来源",
      "zh-TW": "主色來源",
      "en": "Primary Color Source",
      "in": "Sumber warna utama",
      "vi": "Nguồn màu chính"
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
          "zh-CN": "封面取色",
          "zh-TW": "封面取色",
          "en": "Cover color sampling",
          "in": "Ambil warna sampul",
          "vi": "Lấy màu ảnh bìa"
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
      },
      {
        "value": "red",
        "label": {
          "zh-CN": "霓虹红",
          "zh-TW": "霓虹紅",
          "en": "Neon red",
          "in": "Merah neon",
          "vi": "Đỏ neon"
        }
      },
      {
        "value": "white",
        "label": {
          "zh-CN": "纯白",
          "zh-TW": "純白",
          "en": "Pure White",
          "in": "Putih Murni",
          "vi": "Trắng tinh"
        }
      }
    ],
    "defaultValue": "cover"
  },
  {
    "key": "primaryColor",
    "label": {
      "zh-CN": "主颜色",
      "zh-TW": "主顏色",
      "en": "Main Color",
      "in": "Warna utama",
      "vi": "Màu chính"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "color",
    "defaultValue": "#ff1a1a"
  },
  {
    "key": "segMode",
    "label": {
      "zh-CN": "分词节奏",
      "zh-TW": "分詞節奏",
      "en": "Segmentation rhythm",
      "in": "Ritme segmentasi",
      "vi": "Nhịp phân đoạn"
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
        "value": "seg1",
        "label": {
          "zh-CN": "一词",
          "zh-TW": "一詞",
          "en": "Single Word",
          "in": "Satu kata",
          "vi": "Một từ"
        }
      },
      {
        "value": "seg2",
        "label": {
          "zh-CN": "两词",
          "zh-TW": "兩詞",
          "en": "Two words",
          "in": "Dua kata",
          "vi": "Hai từ"
        }
      },
      {
        "value": "seg3",
        "label": {
          "zh-CN": "三词",
          "zh-TW": "三詞",
          "en": "Three words",
          "in": "Tiga kata",
          "vi": "Ba từ"
        }
      },
      {
        "value": "line",
        "label": {
          "zh-CN": "整句",
          "zh-TW": "整句",
          "en": "Whole Line",
          "in": "Satu baris penuh",
          "vi": "Cả câu"
        }
      }
    ],
    "defaultValue": "seg2"
  },
  {
    "key": "shotMode",
    "label": {
      "zh-CN": "分镜模式",
      "zh-TW": "分鏡模式",
      "en": "Shot mode",
      "in": "Mode bidikan",
      "vi": "Chế độ phân cảnh"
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
        "value": "all",
        "label": {
          "zh-CN": "全部28镜",
          "zh-TW": "全部28鏡",
          "en": "All 28 shots",
          "in": "Semua 28 bidikan",
          "vi": "Tất cả 28 cảnh quay"
        }
      },
      {
        "value": "classic",
        "label": {
          "zh-CN": "经典8镜",
          "zh-TW": "經典8鏡",
          "en": "Classic 8 shots",
          "in": "8 bidikan klasik",
          "vi": "8 cảnh quay cổ điển"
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
    "defaultValue": "all"
  },
  {
    "key": "yrcMode",
    "label": {
      "zh-CN": "YRC 逐字动效",
      "zh-TW": "YRC 逐字動效",
      "en": "YRC Per-Character Motion Effect",
      "in": "YRC (efek gerak per karakter)",
      "vi": "YRC (hiệu ứng chuyển động từng ký tự)"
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
const STAGE_KEYS = ["bgImg","quality","bgMode","accentMode","primaryColor","segMode","shotMode","yrcMode","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 627,
        blendMode: "normal",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
