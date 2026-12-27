// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-715-handwriting: LIZI 715 手写 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"手写","zh-TW":"手寫","en":"Handwriting","in":"Tulisan Tangan","vi":"Chữ Viết Tay"};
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
    "key": "scene",
    "label": {
      "zh-CN": "背景场景",
      "zh-TW": "背景場景",
      "en": "Background Scene",
      "in": "Adegan Latar Belakang",
      "vi": "Cảnh nền"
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
        "value": "sky",
        "label": {
          "zh-CN": "晴空铁丝网",
          "zh-TW": "晴空鐵絲網",
          "en": "Clear-sky chain-link fence",
          "in": "Pagar kawat di bawah langit cerah",
          "vi": "Hàng rào lưới thép dưới trời quang đãng"
        }
      },
      {
        "value": "paper",
        "label": {
          "zh-CN": "美术馆白纸",
          "zh-TW": "美術館白紙",
          "en": "Gallery white paper",
          "in": "Kertas putih galeri seni",
          "vi": "Giấy trắng bảo tàng nghệ thuật"
        }
      },
      {
        "value": "cinema",
        "label": {
          "zh-CN": "暗室黑幕",
          "zh-TW": "暗室黑幕",
          "en": "Darkroom Black Curtain",
          "in": "Tirai Hitam Ruang Gelap",
          "vi": "Màn đen buồng tối"
        }
      }
    ],
    "defaultValue": "sky"
  },
  {
    "key": "engine",
    "label": {
      "zh-CN": "书写引擎",
      "zh-TW": "書寫引擎",
      "en": "Writing engine",
      "in": "Mesin penulisan",
      "vi": "Engine viết"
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
        "value": "stroke",
        "label": {
          "zh-CN": "真实笔顺（默认）",
          "zh-TW": "真實筆順（預設）",
          "en": "Real Stroke Order (Default)",
          "in": "Urutan goresan sebenarnya (default)",
          "vi": "Thứ tự nét viết thật (mặc định)"
        }
      },
      {
        "value": "solid",
        "label": {
          "zh-CN": "实心手写",
          "zh-TW": "實心手寫",
          "en": "Solid handwriting",
          "in": "Tulisan tangan solid",
          "vi": "Viết tay nét đặc"
        }
      },
      {
        "value": "contour",
        "label": {
          "zh-CN": "空心复笔",
          "zh-TW": "空心複筆",
          "en": "Hollow contour strokes",
          "in": "Goresan kontur berongga",
          "vi": "Nét viền rỗng"
        }
      }
    ],
    "defaultValue": "stroke"
  },
  {
    "key": "fontStyle",
    "label": {
      "zh-CN": "手写字体",
      "zh-TW": "手寫字體",
      "en": "Handwriting font",
      "in": "Font tulisan tangan",
      "vi": "Phông chữ viết tay"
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
        "value": "hanzi",
        "label": {
          "zh-CN": "笔顺原体（默认）",
          "zh-TW": "筆順原體（預設）",
          "en": "Original Stroke-Order Glyphs (Default)",
          "in": "Urutan Goresan Bentuk Asli (Bawaan)",
          "vi": "Thứ tự nét dạng gốc (mặc định)"
        }
      },
      {
        "value": "Liu Jian Mao Cao",
        "label": {
          "zh-CN": "流江毛草",
          "zh-TW": "流江毛草",
          "en": "Liu Jian Mao Cao",
          "in": "Liu Jian Mao Cao",
          "vi": "Liu Jian Mao Cao"
        }
      },
      {
        "value": "Long Cang",
        "label": {
          "zh-CN": "龙藏体",
          "zh-TW": "龍藏體",
          "en": "Long Cang",
          "in": "Long Cang",
          "vi": "Long Cang"
        }
      },
      {
        "value": "Zhi Mang Xing",
        "label": {
          "zh-CN": "志莽行书",
          "zh-TW": "志莽行書",
          "en": "Zhimang Running Script",
          "in": "Aksara semi-kursif Zhimang",
          "vi": "Hành thư Zhimang"
        }
      },
      {
        "value": "Ma Shan Zheng",
        "label": {
          "zh-CN": "马善政毛笔",
          "zh-TW": "馬善政毛筆",
          "en": "Ma Shan Zheng",
          "in": "Ma Shan Zheng",
          "vi": "Ma Shan Zheng"
        }
      },
      {
        "value": "cycle",
        "label": {
          "zh-CN": "每句自动换字",
          "zh-TW": "每句自動換字",
          "en": "Auto-switch font each line",
          "in": "Ganti font otomatis tiap baris",
          "vi": "Tự động đổi phông chữ mỗi dòng"
        }
      },
      {
        "value": "mix",
        "label": {
          "zh-CN": "逐字混搭手写",
          "zh-TW": "逐字混搭手寫",
          "en": "Per-Character Mixed Handwriting",
          "in": "Tulisan tangan campuran per karakter",
          "vi": "Chữ viết tay kết hợp từng ký tự"
        }
      }
    ],
    "defaultValue": "hanzi"
  },
  {
    "key": "colorMode",
    "label": {
      "zh-CN": "笔触墨色",
      "zh-TW": "筆觸墨色",
      "en": "Brushstroke Ink Color",
      "in": "Warna Tinta Goresan Kuas",
      "vi": "Màu mực nét cọ"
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
        "value": "#FF1477",
        "label": {
          "zh-CN": "海报荧光玫红",
          "zh-TW": "海報螢光玫紅",
          "en": "Poster fluorescent magenta",
          "in": "Magenta neon gaya poster",
          "vi": "Hồng cánh sen huỳnh quang kiểu poster"
        }
      },
      {
        "value": "#FFFFFF",
        "label": {
          "zh-CN": "粉笔纯白",
          "zh-TW": "粉筆純白",
          "en": "Pure chalk white",
          "in": "Putih kapur murni",
          "vi": "Trắng phấn tinh khôi"
        }
      },
      {
        "value": "#1A1A1A",
        "label": {
          "zh-CN": "深墨黑",
          "zh-TW": "深墨黑",
          "en": "Deep ink black",
          "in": "Hitam tinta pekat",
          "vi": "Đen mực đậm"
        }
      },
      {
        "value": "#FF5E1A",
        "label": {
          "zh-CN": "夏日橘红",
          "zh-TW": "夏日橘紅",
          "en": "Summer Orange-Red",
          "in": "Merah jingga musim panas",
          "vi": "Đỏ cam mùa hè"
        }
      },
      {
        "value": "#2B6BFF",
        "label": {
          "zh-CN": "晴空钴蓝",
          "zh-TW": "晴空鈷藍",
          "en": "Cobalt sky blue",
          "in": "Biru kobalt langit",
          "vi": "Xanh coban trời quang"
        }
      },
      {
        "value": "#00C48C",
        "label": {
          "zh-CN": "薄荷绿",
          "zh-TW": "薄荷綠",
          "en": "Mint Green",
          "in": "Hijau Mint",
          "vi": "Xanh bạc hà"
        }
      },
      {
        "value": "accent",
        "label": {
          "zh-CN": "跟随封面主色",
          "zh-TW": "跟隨封面主色",
          "en": "Follow cover accent color",
          "in": "Ikuti warna utama sampul",
          "vi": "Theo màu chính ảnh bìa"
        }
      }
    ],
    "defaultValue": "#FFFFFF"
  },
  {
    "key": "writeMode",
    "label": {
      "zh-CN": "书写节奏",
      "zh-TW": "書寫節奏",
      "en": "Writing rhythm",
      "in": "Irama penulisan",
      "vi": "Nhịp điệu viết"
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
        "value": "yrc",
        "label": {
          "zh-CN": "随词一笔一划",
          "zh-TW": "隨詞一筆一劃",
          "en": "Stroke by stroke per word",
          "in": "Goresan demi goresan per kata",
          "vi": "Từng nét theo từng từ"
        }
      },
      {
        "value": "line",
        "label": {
          "zh-CN": "整句连写",
          "zh-TW": "整句連寫",
          "en": "Full-Line Connected Writing",
          "in": "Tulisan sambung satu baris penuh",
          "vi": "Viết liền cả câu"
        }
      }
    ],
    "defaultValue": "yrc"
  },
  {
    "key": "writeSpeed",
    "label": {
      "zh-CN": "书写速度",
      "zh-TW": "書寫速度",
      "en": "Writing speed",
      "in": "Kecepatan menulis",
      "vi": "Tốc độ viết"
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
    "max": 2.2,
    "step": 0.1,
    "defaultValue": 1
  },
  {
    "key": "boilFPS",
    "label": {
      "zh-CN": "沸腾帧率",
      "zh-TW": "沸騰幀率",
      "en": "Boil frame rate",
      "in": "Laju bingkai mendidih",
      "vi": "Tốc độ khung hình hiệu ứng sôi"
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
    "max": 16,
    "step": 1,
    "defaultValue": 8
  },
  {
    "key": "boilAmp",
    "label": {
      "zh-CN": "颤动幅度",
      "zh-TW": "顫動幅度",
      "en": "Quiver Amplitude",
      "in": "Amplitudo Getaran",
      "vi": "Biên độ rung"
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
    "max": 6,
    "step": 0.2,
    "defaultValue": 2.4
  },
  {
    "key": "passes",
    "label": {
      "zh-CN": "复笔层数",
      "zh-TW": "複筆層數",
      "en": "Stroke passes",
      "in": "Jumlah sapuan goresan",
      "vi": "Số lượt nét vẽ"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 1,
    "max": 4,
    "step": 1,
    "defaultValue": 3
  },
  {
    "key": "strokeWidth",
    "label": {
      "zh-CN": "线条粗细",
      "zh-TW": "線條粗細",
      "en": "Line Thickness",
      "in": "Ketebalan garis",
      "vi": "Độ dày nét"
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
    "max": 4.5,
    "step": 0.2,
    "defaultValue": 2
  },
  {
    "key": "fillAlpha",
    "label": {
      "zh-CN": "内部填充",
      "zh-TW": "內部填充",
      "en": "Inner fill",
      "in": "Isian dalam",
      "vi": "Độ lấp đầy bên trong"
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
    "step": 5,
    "defaultValue": 90
  },
  {
    "key": "tilt",
    "label": {
      "zh-CN": "倾斜角度",
      "zh-TW": "傾斜角度",
      "en": "Tilt angle",
      "in": "Sudut kemiringan",
      "vi": "Góc nghiêng"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": -25,
    "max": 10,
    "step": 1,
    "defaultValue": -13
  },
  {
    "key": "stretch",
    "label": {
      "zh-CN": "瘦长拉伸",
      "zh-TW": "瘦長拉伸",
      "en": "Slender stretch",
      "in": "Regangan ramping",
      "vi": "Kéo giãn thon dài"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.9,
    "max": 1.5,
    "step": 0.02,
    "defaultValue": 1.22
  },
  {
    "key": "bounce",
    "label": {
      "zh-CN": "高低错落",
      "zh-TW": "高低錯落",
      "en": "Staggered heights",
      "in": "Ketinggian berselang-seling",
      "vi": "Cao thấp so le"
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
    "step": 5,
    "defaultValue": 60
  },
  {
    "key": "showPenTip",
    "label": {
      "zh-CN": "笔尖光点",
      "zh-TW": "筆尖光點",
      "en": "Brush Tip Light Point",
      "in": "Titik Cahaya Ujung Kuas",
      "vi": "Điểm sáng đầu ngọn bút"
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
    "defaultValue": false
  }
];
const STAGE_KEYS = ["scene","engine","fontStyle","colorMode","writeMode","writeSpeed","boilFPS","boilAmp","passes","strokeWidth","fillAlpha","tilt","stretch","bounce","showPenTip","quality","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 639,
        blendMode: "normal",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
