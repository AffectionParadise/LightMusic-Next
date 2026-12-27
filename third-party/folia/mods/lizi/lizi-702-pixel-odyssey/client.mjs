// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-702-pixel-odyssey: LIZI 702 像素奇旅 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"像素奇旅","zh-TW":"像素奇旅","en":"Pixel Odyssey","in":"Petualangan Piksel","vi":"Hành Trình Pixel"};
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
    "key": "camMode",
    "label": {
      "zh-CN": "运镜模式",
      "zh-TW": "運鏡模式",
      "en": "Camera Movement Mode",
      "in": "Mode gerakan kamera",
      "vi": "Chế độ chuyển động máy quay"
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
        "value": "director",
        "label": {
          "zh-CN": "智能导演",
          "zh-TW": "智慧導演",
          "en": "Smart Director",
          "in": "Sutradara pintar",
          "vi": "Đạo diễn thông minh"
        }
      },
      {
        "value": "illusion",
        "label": {
          "zh-CN": "错视变焦 · 673同款",
          "zh-TW": "錯視變焦 · 673同款",
          "en": "Optical Illusion Zoom · Same Style as 673",
          "in": "Zoom Ilusi Optik · Sama dengan 673",
          "vi": "Thu phóng ảo giác thị giác · Giống mẫu 673"
        }
      },
      {
        "value": "side25d",
        "label": {
          "zh-CN": "经典侧视",
          "zh-TW": "經典側視",
          "en": "Classic side view",
          "in": "Tampilan samping klasik",
          "vi": "Góc nhìn nghiêng cổ điển"
        }
      },
      {
        "value": "chase",
        "label": {
          "zh-CN": "正后追拍",
          "zh-TW": "正後追拍",
          "en": "Rear Chase Shot",
          "in": "Bidikan pengejaran dari belakang",
          "vi": "Cú máy bám đuổi từ ngay phía sau"
        }
      },
      {
        "value": "front",
        "label": {
          "zh-CN": "正前特写",
          "zh-TW": "正前特寫",
          "en": "Front Close-Up",
          "in": "Close-up tepat dari depan",
          "vi": "Cận cảnh chính diện"
        }
      },
      {
        "value": "orbit",
        "label": {
          "zh-CN": "自动环绕",
          "zh-TW": "自動環繞",
          "en": "Auto Orbit",
          "in": "Orbit otomatis",
          "vi": "Tự động quay quanh"
        }
      },
      {
        "value": "free",
        "label": {
          "zh-CN": "自由锁定",
          "zh-TW": "自由鎖定",
          "en": "Free Lock",
          "in": "Kunci bebas",
          "vi": "Khóa tự do"
        }
      }
    ],
    "defaultValue": "director"
  },
  {
    "key": "camCutMode",
    "label": {
      "zh-CN": "换镜节奏",
      "zh-TW": "換鏡節奏",
      "en": "Camera cut rhythm",
      "in": "Irama potongan kamera",
      "vi": "Nhịp chuyển máy quay"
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
        "value": "1line",
        "label": {
          "zh-CN": "一句换镜",
          "zh-TW": "一句換鏡",
          "en": "Switch Shot Every Line",
          "in": "Ganti bidikan setiap baris",
          "vi": "Đổi cú máy mỗi câu"
        }
      },
      {
        "value": "2lines",
        "label": {
          "zh-CN": "两句换镜",
          "zh-TW": "兩句換鏡",
          "en": "Switch shots every 2 lines",
          "in": "Ganti bidikan setiap 2 baris",
          "vi": "Đổi cảnh quay mỗi 2 dòng"
        }
      },
      {
        "value": "timer",
        "label": {
          "zh-CN": "定时轮换",
          "zh-TW": "定時輪換",
          "en": "Timed Rotation",
          "in": "Rotasi Berkala",
          "vi": "Luân phiên định kỳ"
        }
      }
    ],
    "defaultValue": "1line"
  },
  {
    "key": "illusionStyle",
    "label": {
      "zh-CN": "错视风格",
      "zh-TW": "錯視風格",
      "en": "Optical Illusion Style",
      "in": "Gaya Ilusi Optik",
      "vi": "Phong cách ảo giác thị giác"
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
        "value": "dolly",
        "label": {
          "zh-CN": "滑动变焦",
          "zh-TW": "滑動變焦",
          "en": "Dolly zoom",
          "in": "Zoom dolly",
          "vi": "Thu phóng dolly"
        }
      },
      {
        "value": "beatSnap",
        "label": {
          "zh-CN": "鼓点错视",
          "zh-TW": "鼓點錯視",
          "en": "Drum beat optical illusion",
          "in": "Ilusi optik pukulan drum",
          "vi": "Ảo giác quang học nhịp trống"
        }
      },
      {
        "value": "flat",
        "label": {
          "zh-CN": "纯2D长焦",
          "zh-TW": "純2D長焦",
          "en": "Pure 2D Telephoto",
          "in": "Telefoto 2D Murni",
          "vi": "Tele 2D thuần túy"
        }
      }
    ],
    "defaultValue": "dolly"
  },
  {
    "key": "bgWallMode",
    "label": {
      "zh-CN": "远景背景",
      "zh-TW": "遠景背景",
      "en": "Distant Background",
      "in": "Latar belakang jarak jauh",
      "vi": "Nền phong cảnh xa"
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
        "value": "forest",
        "label": {
          "zh-CN": "像素密林墙",
          "zh-TW": "像素密林牆",
          "en": "Pixel Jungle Wall",
          "in": "Dinding hutan piksel",
          "vi": "Tường rừng pixel"
        }
      },
      {
        "value": "classic",
        "label": {
          "zh-CN": "原版散景",
          "zh-TW": "原版散景",
          "en": "Original Bokeh",
          "in": "Bokeh asli",
          "vi": "Bokeh nguyên bản"
        }
      },
      {
        "value": "none",
        "label": {
          "zh-CN": "纯空极简",
          "zh-TW": "純空極簡",
          "en": "Pure Empty Minimalism",
          "in": "Minimalisme Kosong Murni",
          "vi": "Tối giản trống trơn thuần túy"
        }
      }
    ],
    "defaultValue": "forest"
  },
  {
    "key": "bgWallDist",
    "label": {
      "zh-CN": "密林距离",
      "zh-TW": "密林距離",
      "en": "Dense forest distance",
      "in": "Jarak hutan lebat",
      "vi": "Khoảng cách rừng rậm"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 14,
    "max": 42,
    "step": 2,
    "defaultValue": 26
  },
  {
    "key": "autoRotateSpeed",
    "label": {
      "zh-CN": "环绕速度",
      "zh-TW": "環繞速度",
      "en": "Orbit speed",
      "in": "Kecepatan orbit",
      "vi": "Tốc độ quỹ đạo"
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
    "defaultValue": 0.45
  },
  {
    "key": "timeMode",
    "label": {
      "zh-CN": "时段光影",
      "zh-TW": "時段光影",
      "en": "Time-of-day lighting",
      "in": "Pencahayaan menurut waktu",
      "vi": "Ánh sáng theo thời khắc"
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
        "value": "day",
        "label": {
          "zh-CN": "白昼",
          "zh-TW": "白晝",
          "en": "Daylight",
          "in": "Cahaya Siang",
          "vi": "Ánh sáng ban ngày"
        }
      },
      {
        "value": "sunset",
        "label": {
          "zh-CN": "黄昏",
          "zh-TW": "黃昏",
          "en": "Dusk",
          "in": "Senja",
          "vi": "Hoàng hôn"
        }
      },
      {
        "value": "night",
        "label": {
          "zh-CN": "星夜",
          "zh-TW": "星夜",
          "en": "Starry Night",
          "in": "Malam berbintang",
          "vi": "Đêm sao"
        }
      },
      {
        "value": "dawn",
        "label": {
          "zh-CN": "晨曦",
          "zh-TW": "晨曦",
          "en": "Dawn",
          "in": "Fajar",
          "vi": "Bình minh"
        }
      }
    ],
    "defaultValue": "day"
  },
  {
    "key": "weatherMode",
    "label": {
      "zh-CN": "天气氛围",
      "zh-TW": "天氣氛圍",
      "en": "Weather atmosphere",
      "in": "Suasana cuaca",
      "vi": "Không khí thời tiết"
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
        "value": "clear",
        "label": {
          "zh-CN": "晴空",
          "zh-TW": "晴空",
          "en": "Clear sky",
          "in": "Langit cerah",
          "vi": "Bầu trời trong xanh"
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
        "value": "storm",
        "label": {
          "zh-CN": "雷暴",
          "zh-TW": "雷暴",
          "en": "Thunderstorm",
          "in": "Badai petir",
          "vi": "Bão sấm sét"
        }
      },
      {
        "value": "snow",
        "label": {
          "zh-CN": "飘雪",
          "zh-TW": "飄雪",
          "en": "Snowfall",
          "in": "Salju turun",
          "vi": "Tuyết rơi"
        }
      }
    ],
    "defaultValue": "clear"
  },
  {
    "key": "showLyrics",
    "label": {
      "zh-CN": "显示歌词",
      "zh-TW": "顯示歌詞",
      "en": "Show Lyrics",
      "in": "Tampilkan lirik",
      "vi": "Hiển thị lời bài hát"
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
    "key": "lyricAnim",
    "label": {
      "zh-CN": "歌词动效",
      "zh-TW": "歌詞動效",
      "en": "Lyric animation",
      "in": "Animasi lirik",
      "vi": "Hiệu ứng lời ca"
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
        "value": "float",
        "label": {
          "zh-CN": "头顶柔现",
          "zh-TW": "頭頂柔現",
          "en": "Soft overhead appearance",
          "in": "Tampil lembut di atas kepala",
          "vi": "Xuất hiện dịu nhẹ trên đầu"
        }
      },
      {
        "value": "pop",
        "label": {
          "zh-CN": "轻弹涌现",
          "zh-TW": "輕彈湧現",
          "en": "Gentle bouncy pop-in",
          "in": "Muncul memantul lembut",
          "vi": "Xuất hiện nảy nhẹ"
        }
      },
      {
        "value": "bonk",
        "label": {
          "zh-CN": "顶砖碎落",
          "zh-TW": "頂磚碎落",
          "en": "Top Bricks Crumble Down",
          "in": "Bata Atas Pecah dan Berjatuhan",
          "vi": "Gạch phía trên vỡ vụn rơi xuống"
        }
      }
    ],
    "defaultValue": "float"
  },
  {
    "key": "textSize",
    "label": {
      "zh-CN": "歌词字号",
      "zh-TW": "歌詞字號",
      "en": "Lyric font size",
      "in": "Ukuran huruf lirik",
      "vi": "Cỡ chữ lời ca"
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
    "key": "cinemaBars",
    "label": {
      "zh-CN": "电影遮幅",
      "zh-TW": "電影遮幅",
      "en": "Cinematic Letterbox",
      "in": "Letterbox Sinematik",
      "vi": "Mặt nạ điện ảnh"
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
    "key": "shake",
    "label": {
      "zh-CN": "节拍震动",
      "zh-TW": "節拍震動",
      "en": "Beat shake",
      "in": "Getaran ketukan",
      "vi": "Rung theo phách"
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
    "defaultValue": "low"
  }
];
const STAGE_KEYS = ["camMode","camCutMode","illusionStyle","bgWallMode","bgWallDist","autoRotateSpeed","timeMode","weatherMode","showLyrics","lyricAnim","textSize","cinemaBars","shake","quality"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 637,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
