// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-671-four-seasons: LIZI 671 四季林径 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"四季林径","zh-TW":"四季林徑","en":"Four Seasons Trail","in":"Jalur Empat Musim","vi":"Lối Rừng Bốn Mùa"};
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
    "key": "seasonMode",
    "label": {
      "zh-CN": "季节",
      "zh-TW": "季節",
      "en": "Season",
      "in": "Musim",
      "vi": "Mùa"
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
          "zh-CN": "随曲",
          "zh-TW": "隨曲",
          "en": "Follow song",
          "in": "Ikuti lagu",
          "vi": "Theo bài hát"
        }
      },
      {
        "value": "0",
        "label": {
          "zh-CN": "春",
          "zh-TW": "春",
          "en": "Spring",
          "in": "Musim Semi",
          "vi": "Mùa xuân"
        }
      },
      {
        "value": "1",
        "label": {
          "zh-CN": "夏",
          "zh-TW": "夏",
          "en": "Summer",
          "in": "Musim panas",
          "vi": "Mùa hè"
        }
      },
      {
        "value": "2",
        "label": {
          "zh-CN": "秋",
          "zh-TW": "秋",
          "en": "Autumn",
          "in": "Musim gugur",
          "vi": "Mùa thu"
        }
      },
      {
        "value": "3",
        "label": {
          "zh-CN": "冬",
          "zh-TW": "冬",
          "en": "Winter",
          "in": "Musim Dingin",
          "vi": "Mùa đông"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "seasonChanges",
    "label": {
      "zh-CN": "单曲季节次数",
      "zh-TW": "單曲季節次數",
      "en": "Season Count per Song",
      "in": "Jumlah Musim per Lagu",
      "vi": "Số mùa mỗi bài hát"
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
    "max": 12,
    "step": 1,
    "defaultValue": 4
  },
  {
    "key": "timeMode",
    "label": {
      "zh-CN": "时段",
      "zh-TW": "時段",
      "en": "Time of day",
      "in": "Waktu dalam sehari",
      "vi": "Thời điểm trong ngày"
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
          "zh-CN": "昼夜",
          "zh-TW": "晝夜",
          "en": "Day/Night",
          "in": "Siang/Malam",
          "vi": "Ngày/Đêm"
        }
      },
      {
        "value": "night",
        "label": {
          "zh-CN": "夜晚",
          "zh-TW": "夜晚",
          "en": "Night",
          "in": "Malam",
          "vi": "Ban đêm"
        }
      },
      {
        "value": "dawn",
        "label": {
          "zh-CN": "清晨",
          "zh-TW": "清晨",
          "en": "Early morning",
          "in": "Fajar",
          "vi": "Sáng sớm"
        }
      },
      {
        "value": "day",
        "label": {
          "zh-CN": "白天",
          "zh-TW": "白天",
          "en": "Daytime",
          "in": "Siang Hari",
          "vi": "Ban ngày"
        }
      },
      {
        "value": "dusk",
        "label": {
          "zh-CN": "黄昏",
          "zh-TW": "黃昏",
          "en": "Dusk",
          "in": "Senja",
          "vi": "Hoàng hôn"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "weatherMode",
    "label": {
      "zh-CN": "天气",
      "zh-TW": "天氣",
      "en": "Weather",
      "in": "Cuaca",
      "vi": "Thời tiết"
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
          "zh-CN": "随季",
          "zh-TW": "隨季",
          "en": "By season",
          "in": "Mengikuti musim",
          "vi": "Theo mùa"
        }
      },
      {
        "value": "clear",
        "label": {
          "zh-CN": "晴朗",
          "zh-TW": "晴朗",
          "en": "Clear",
          "in": "Cerah",
          "vi": "Quang đãng"
        }
      },
      {
        "value": "petals",
        "label": {
          "zh-CN": "飞花",
          "zh-TW": "飛花",
          "en": "Flying petals",
          "in": "Kelopak beterbangan",
          "vi": "Hoa bay"
        }
      },
      {
        "value": "rain",
        "label": {
          "zh-CN": "细雨",
          "zh-TW": "細雨",
          "en": "Drizzle",
          "in": "Gerimis",
          "vi": "Mưa phùn"
        }
      },
      {
        "value": "snow",
        "label": {
          "zh-CN": "降雪",
          "zh-TW": "降雪",
          "en": "Snowfall",
          "in": "Turun salju",
          "vi": "Tuyết rơi"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "speed",
    "label": {
      "zh-CN": "漫步速度",
      "zh-TW": "漫步速度",
      "en": "Walk speed",
      "in": "Kecepatan berjalan",
      "vi": "Tốc độ tản bộ"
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
    "key": "leafDensity",
    "label": {
      "zh-CN": "飘落密度",
      "zh-TW": "飄落密度",
      "en": "Falling leaf density",
      "in": "Kepadatan daun berguguran",
      "vi": "Mật độ lá rơi"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.3,
    "max": 1.5,
    "step": 0.1,
    "defaultValue": 1
  },
  {
    "key": "wind",
    "label": {
      "zh-CN": "林风强度",
      "zh-TW": "林風強度",
      "en": "Forest wind strength",
      "in": "Kekuatan angin hutan",
      "vi": "Cường độ gió rừng"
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
    "max": 2,
    "step": 0.1,
    "defaultValue": 1
  },
  {
    "key": "textSize",
    "label": {
      "zh-CN": "歌词大小",
      "zh-TW": "歌詞大小",
      "en": "Lyric size",
      "in": "Ukuran lirik",
      "vi": "Kích thước lời ca"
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
    "key": "look",
    "label": {
      "zh-CN": "转头灵敏度",
      "zh-TW": "轉頭靈敏度",
      "en": "Head-Turn Sensitivity",
      "in": "Sensitivitas putaran kepala",
      "vi": "Độ nhạy quay đầu"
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
    "key": "recenter",
    "label": {
      "zh-CN": "松手回正",
      "zh-TW": "鬆手回正",
      "en": "Recenter on release",
      "in": "Kembali ke tengah saat dilepas",
      "vi": "Căn lại khi buông tay"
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
const STAGE_KEYS = ["quality","seasonMode","seasonChanges","timeMode","weatherMode","speed","leafDensity","wind","textSize","look","recenter","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 620,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
