// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-683-convex-mirror: LIZI 683 凸镜剧场 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"凸镜剧场","zh-TW":"凸鏡劇場","en":"Convex Mirror","in":"Teater Cermin Cembung","vi":"Rạp Gương Lồi"};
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
    "key": "cameraMode",
    "label": {
      "zh-CN": "镜头",
      "zh-TW": "鏡頭",
      "en": "Camera",
      "in": "Kamera",
      "vi": "Máy quay"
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
        "value": "choreo",
        "label": {
          "zh-CN": "编排",
          "zh-TW": "編排",
          "en": "Choreography",
          "in": "Koreografi",
          "vi": "Dàn dựng"
        }
      },
      {
        "value": "combined",
        "label": {
          "zh-CN": "编排+鼠标",
          "zh-TW": "編排+滑鼠",
          "en": "Choreography + Mouse",
          "in": "Koreografi + Mouse",
          "vi": "Dàn dựng + chuột"
        }
      }
    ],
    "defaultValue": "combined"
  },
  {
    "key": "camStyle",
    "label": {
      "zh-CN": "运镜方式",
      "zh-TW": "運鏡方式",
      "en": "Camera Movement Method",
      "in": "Metode gerakan kamera",
      "vi": "Phương thức chuyển động máy quay"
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
        "value": "robotic",
        "label": {
          "zh-CN": "机械臂（平滑不前探）",
          "zh-TW": "機械臂（平滑不前探）",
          "en": "Robotic arm (smooth, no dolly-in)",
          "in": "Lengan robot (halus, tanpa gerak maju)",
          "vi": "Cánh tay robot (mượt, không đẩy tới)"
        }
      },
      {
        "value": "smooth",
        "label": {
          "zh-CN": "丝滑曲线",
          "zh-TW": "絲滑曲線",
          "en": "Silky curve",
          "in": "Kurva mulus",
          "vi": "Đường cong mượt mà"
        }
      },
      {
        "value": "pendulum",
        "label": {
          "zh-CN": "钟摆弧扫",
          "zh-TW": "鐘擺弧掃",
          "en": "Pendulum Arc Sweep",
          "in": "Sapuan busur pendulum",
          "vi": "Quét cung con lắc"
        }
      },
      {
        "value": "cinema",
        "label": {
          "zh-CN": "电影呼吸",
          "zh-TW": "電影呼吸",
          "en": "Cinematic Breathing",
          "in": "Napas Sinematik",
          "vi": "Nhịp thở điện ảnh"
        }
      },
      {
        "value": "whip",
        "label": {
          "zh-CN": "甩镜骤停",
          "zh-TW": "甩鏡驟停",
          "en": "Whip pan with sudden stop",
          "in": "Whip pan berhenti mendadak",
          "vi": "Lia máy nhanh dừng đột ngột"
        }
      },
      {
        "value": "elastic",
        "label": {
          "zh-CN": "弹性回弹",
          "zh-TW": "彈性回彈",
          "en": "Elastic Rebound",
          "in": "Pantulan Elastis",
          "vi": "Nảy đàn hồi"
        }
      },
      {
        "value": "mix",
        "label": {
          "zh-CN": "随机穿插",
          "zh-TW": "隨機穿插",
          "en": "Random interleaving",
          "in": "Selang-seling acak",
          "vi": "Xen kẽ ngẫu nhiên"
        }
      },
      {
        "value": "glide",
        "label": {
          "zh-CN": "经典弧线",
          "zh-TW": "經典弧線",
          "en": "Classic arc",
          "in": "Busur klasik",
          "vi": "Đường cung cổ điển"
        }
      }
    ],
    "defaultValue": "robotic"
  },
  {
    "key": "oneTake",
    "label": {
      "zh-CN": "一镜到底",
      "zh-TW": "一鏡到底",
      "en": "One-Take",
      "in": "Satu bidikan",
      "vi": "Một cú máy liền mạch"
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
    "key": "fullScreen",
    "label": {
      "zh-CN": "全屏模式",
      "zh-TW": "全螢幕模式",
      "en": "Full-screen mode",
      "in": "Mode layar penuh",
      "vi": "Chế độ toàn màn hình"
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
    "key": "tone",
    "label": {
      "zh-CN": "色调",
      "zh-TW": "色調",
      "en": "Tone",
      "in": "Nada warna",
      "vi": "Tông màu"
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
        "value": "cool",
        "label": {
          "zh-CN": "冷银",
          "zh-TW": "冷銀",
          "en": "Cool silver",
          "in": "Perak dingin",
          "vi": "Bạc lạnh"
        }
      },
      {
        "value": "fire",
        "label": {
          "zh-CN": "炽橙",
          "zh-TW": "熾橙",
          "en": "Blazing Orange",
          "in": "Oranye Membara",
          "vi": "Cam rực lửa"
        }
      },
      {
        "value": "cover",
        "label": {
          "zh-CN": "封面取色",
          "zh-TW": "封面取色",
          "en": "Cover color sampling",
          "in": "Ambil warna sampul",
          "vi": "Lấy màu ảnh bìa"
        }
      }
    ],
    "defaultValue": "cover"
  },
  {
    "key": "motion",
    "label": {
      "zh-CN": "运镜强度",
      "zh-TW": "運鏡強度",
      "en": "Camera Movement Intensity",
      "in": "Intensitas gerakan kamera",
      "vi": "Cường độ chuyển động máy quay"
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
    "max": 150,
    "step": 1,
    "defaultValue": 100
  },
  {
    "key": "curvature",
    "label": {
      "zh-CN": "凸面弧度",
      "zh-TW": "凸面弧度",
      "en": "Convex curvature",
      "in": "Kelengkungan cembung",
      "vi": "Độ cong lồi"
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
    "defaultValue": 68
  },
  {
    "key": "edgeBlur",
    "label": {
      "zh-CN": "边缘虚化",
      "zh-TW": "邊緣虛化",
      "en": "Edge Blur",
      "in": "Pemburaman Tepi",
      "vi": "Làm mờ viền"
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
    "defaultValue": 65
  },
  {
    "key": "tilt",
    "label": {
      "zh-CN": "镜内倾斜",
      "zh-TW": "鏡內傾斜",
      "en": "In-lens tilt",
      "in": "Kemiringan dalam lensa",
      "vi": "Nghiêng trong ống kính"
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
    "max": 160,
    "step": 1,
    "defaultValue": 100
  },
  {
    "key": "rim",
    "label": {
      "zh-CN": "玻璃边缘亮度",
      "zh-TW": "玻璃邊緣亮度",
      "en": "Glass Edge Brightness",
      "in": "Kecerahan Tepi Kaca",
      "vi": "Độ sáng viền kính"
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
    "max": 160,
    "step": 1,
    "defaultValue": 100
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
          "zh-CN": "小",
          "zh-TW": "小",
          "en": "Small",
          "in": "Kecil",
          "vi": "Nhỏ"
        }
      },
      {
        "value": "m",
        "label": {
          "zh-CN": "中",
          "zh-TW": "中",
          "en": "Medium",
          "in": "Sedang",
          "vi": "Trung bình"
        }
      },
      {
        "value": "l",
        "label": {
          "zh-CN": "大",
          "zh-TW": "大",
          "en": "Large",
          "in": "Besar",
          "vi": "Lớn"
        }
      }
    ],
    "defaultValue": "m"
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
const STAGE_KEYS = ["cameraMode","camStyle","oneTake","fullScreen","tone","motion","curvature","edgeBlur","tilt","rim","textSize","quality","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 628,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
