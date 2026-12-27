// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-701-daw-lens: LIZI 701 声轨锁镜 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"声轨锁镜","zh-TW":"聲軌鎖鏡","en":"DAW Tracker Lens","in":"Lensa Trek DAW","vi":"Ống Kính Âm Thanh"};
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
        "value": "auto",
        "label": {
          "zh-CN": "自动飞行",
          "zh-TW": "自動飛行",
          "en": "Auto Flight",
          "in": "Penerbangan otomatis",
          "vi": "Bay tự động"
        }
      },
      {
        "value": "follow",
        "label": {
          "zh-CN": "紧跟游标",
          "zh-TW": "緊跟游標",
          "en": "Follow cursor closely",
          "in": "Ikuti kursor dengan cermat",
          "vi": "Bám sát con trỏ"
        }
      },
      {
        "value": "overview",
        "label": {
          "zh-CN": "整轨全景",
          "zh-TW": "整軌全景",
          "en": "Full-Track Panorama",
          "in": "Panorama seluruh trek",
          "vi": "Toàn cảnh toàn bộ bản nhạc"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "motionStyle",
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
    "type": "select",
    "options": [
      {
        "value": "calm",
        "label": {
          "zh-CN": "稳态轻荡",
          "zh-TW": "穩態輕蕩",
          "en": "Steady gentle sway",
          "in": "Ayunan lembut stabil",
          "vi": "Đung đưa nhẹ ổn định"
        }
      },
      {
        "value": "still",
        "label": {
          "zh-CN": "极稳锁定",
          "zh-TW": "極穩鎖定",
          "en": "Ultra-steady lock",
          "in": "Kunci sangat stabil",
          "vi": "Khóa siêu ổn định"
        }
      },
      {
        "value": "fly",
        "label": {
          "zh-CN": "温和巡航",
          "zh-TW": "溫和巡航",
          "en": "Gentle cruise",
          "in": "Berkeliling lembut",
          "vi": "Lướt nhẹ nhàng"
        }
      },
      {
        "value": "original",
        "label": {
          "zh-CN": "原版运镜",
          "zh-TW": "原版運鏡",
          "en": "Original Camera Movement",
          "in": "Gerakan kamera asli",
          "vi": "Chuyển động máy quay nguyên bản"
        }
      }
    ],
    "defaultValue": "original"
  },
  {
    "key": "palette",
    "label": {
      "zh-CN": "光学色盘",
      "zh-TW": "光學色盤",
      "en": "Optical palette",
      "in": "Palet warna optik",
      "vi": "Bảng màu quang học"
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
          "zh-CN": "自动流转",
          "zh-TW": "自動流轉",
          "en": "Auto Flow",
          "in": "Aliran otomatis",
          "vi": "Luân chuyển tự động"
        }
      },
      {
        "value": "mono",
        "label": {
          "zh-CN": "Mono 单色",
          "zh-TW": "Mono 單色",
          "en": "Mono (Monochrome)",
          "in": "Mono (monokrom)",
          "vi": "Mono (đơn sắc)"
        }
      },
      {
        "value": "navy",
        "label": {
          "zh-CN": "Navy 深蓝",
          "zh-TW": "Navy 深藍",
          "en": "Navy (Dark Blue)",
          "in": "Navy (biru tua)",
          "vi": "Navy (xanh lam đậm)"
        }
      },
      {
        "value": "thermal",
        "label": {
          "zh-CN": "Thermal 热成像",
          "zh-TW": "Thermal 熱成像",
          "en": "Thermal Imaging",
          "in": "Thermal (pencitraan termal)",
          "vi": "Thermal (chụp ảnh nhiệt)"
        }
      },
      {
        "value": "phosphor",
        "label": {
          "zh-CN": "Phosphor 荧光绿",
          "zh-TW": "Phosphor 螢光綠",
          "en": "Phosphor (Fluorescent Green)",
          "in": "Phosphor (hijau neon)",
          "vi": "Phosphor (xanh dạ quang)"
        }
      },
      {
        "value": "amber",
        "label": {
          "zh-CN": "Amber 琥珀",
          "zh-TW": "Amber 琥珀",
          "en": "Amber",
          "in": "Amber (kuning kecokelatan)",
          "vi": "Amber (hổ phách)"
        }
      },
      {
        "value": "neon",
        "label": {
          "zh-CN": "Neon 霓虹",
          "zh-TW": "Neon 霓虹",
          "en": "Neon Lights",
          "in": "Neon (cahaya neon)",
          "vi": "Neon (ánh đèn neon)"
        }
      },
      {
        "value": "paper",
        "label": {
          "zh-CN": "Paper 纸墨",
          "zh-TW": "Paper 紙墨",
          "en": "Paper & Ink",
          "in": "Paper (kertas & tinta)",
          "vi": "Paper (giấy & mực)"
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
    "defaultValue": "auto"
  },
  {
    "key": "paletteTempo",
    "label": {
      "zh-CN": "变色节奏",
      "zh-TW": "變色節奏",
      "en": "Color-Change Rhythm",
      "in": "Ritme Perubahan Warna",
      "vi": "Nhịp đổi màu"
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
        "value": "bar4",
        "label": {
          "zh-CN": "每 4 小节",
          "zh-TW": "每 4 小節",
          "en": "Every 4 bars",
          "in": "Setiap 4 birama",
          "vi": "Mỗi 4 ô nhịp"
        }
      },
      {
        "value": "bar8",
        "label": {
          "zh-CN": "每 8 小节",
          "zh-TW": "每 8 小節",
          "en": "Every 8 bars",
          "in": "Setiap 8 birama",
          "vi": "Mỗi 8 ô nhịp"
        }
      },
      {
        "value": "section",
        "label": {
          "zh-CN": "按段落",
          "zh-TW": "按段落",
          "en": "By Paragraph",
          "in": "Per Paragraf",
          "vi": "Theo đoạn"
        }
      }
    ],
    "defaultValue": "bar4"
  },
  {
    "key": "lockColor",
    "label": {
      "zh-CN": "出场高亮色",
      "zh-TW": "出場高亮色",
      "en": "Entrance Highlight Color",
      "in": "Warna Sorotan Saat Muncul",
      "vi": "Màu nổi bật khi xuất hiện"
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
          "zh-CN": "封面取色（温柔）",
          "zh-TW": "封面取色（溫柔）",
          "en": "Cover color sampling (gentle)",
          "in": "Ambil warna sampul (lembut)",
          "vi": "Lấy màu ảnh bìa (nhẹ nhàng)"
        }
      },
      {
        "value": "palette",
        "label": {
          "zh-CN": "跟随色盘",
          "zh-TW": "跟隨色盤",
          "en": "Follow palette",
          "in": "Ikuti palet warna",
          "vi": "Theo bảng màu"
        }
      },
      {
        "value": "white",
        "label": {
          "zh-CN": "柔白微光",
          "zh-TW": "柔白微光",
          "en": "Soft white glow",
          "in": "Cahaya putih lembut",
          "vi": "Ánh trắng dịu"
        }
      },
      {
        "value": "amber",
        "label": {
          "zh-CN": "暖琥珀",
          "zh-TW": "暖琥珀",
          "en": "Warm amber",
          "in": "Amber hangat",
          "vi": "Hổ phách ấm"
        }
      },
      {
        "value": "cyan",
        "label": {
          "zh-CN": "雾青",
          "zh-TW": "霧青",
          "en": "Misty Cyan",
          "in": "Sian berkabut",
          "vi": "Xanh lam sương mờ"
        }
      },
      {
        "value": "mint",
        "label": {
          "zh-CN": "柔薄荷",
          "zh-TW": "柔薄荷",
          "en": "Soft mint",
          "in": "Mint lembut",
          "vi": "Bạc hà dịu"
        }
      },
      {
        "value": "violet",
        "label": {
          "zh-CN": "淡紫",
          "zh-TW": "淡紫",
          "en": "Pale Purple",
          "in": "Ungu Muda",
          "vi": "Tím nhạt"
        }
      },
      {
        "value": "red",
        "label": {
          "zh-CN": "原版纯红",
          "zh-TW": "原版純紅",
          "en": "Original Pure Red",
          "in": "Merah murni asli",
          "vi": "Đỏ thuần nguyên bản"
        }
      }
    ],
    "defaultValue": "cover"
  },
  {
    "key": "sectionMarkers",
    "label": {
      "zh-CN": "标尺段落标",
      "zh-TW": "標尺段落標",
      "en": "Ruler Paragraph Marker",
      "in": "Penanda Paragraf Penggaris",
      "vi": "Vạch đoạn trên thước"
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
    "key": "lyricHud",
    "label": {
      "zh-CN": "歌词显示",
      "zh-TW": "歌詞顯示",
      "en": "Lyric display",
      "in": "Tampilan lirik",
      "vi": "Hiển thị lời ca"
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
        "value": "both",
        "label": {
          "zh-CN": "顶部清晰",
          "zh-TW": "頂部清晰",
          "en": "Top Sharpness",
          "in": "Kejernihan di Bagian Atas",
          "vi": "Độ rõ nét phía trên"
        }
      },
      {
        "value": "chain",
        "label": {
          "zh-CN": "逐字连线",
          "zh-TW": "逐字連線",
          "en": "Per-Character Connecting Lines",
          "in": "Garis penghubung antarkarakter",
          "vi": "Đường nối từng ký tự"
        }
      },
      {
        "value": "lane",
        "label": {
          "zh-CN": "仅轨内",
          "zh-TW": "僅軌內",
          "en": "In-track only",
          "in": "Hanya di dalam trek",
          "vi": "Chỉ trong rãnh"
        }
      },
      {
        "value": "off",
        "label": {
          "zh-CN": "隐藏",
          "zh-TW": "隱藏",
          "en": "Hide",
          "in": "Sembunyikan",
          "vi": "Ẩn"
        }
      }
    ],
    "defaultValue": "chain"
  },
  {
    "key": "lyricCamMode",
    "label": {
      "zh-CN": "镜头跟词",
      "zh-TW": "鏡頭跟詞",
      "en": "Camera follows words",
      "in": "Kamera mengikuti kata",
      "vi": "Máy quay theo từ"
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
        "value": "agile",
        "label": {
          "zh-CN": "灵动跟词",
          "zh-TW": "靈動跟詞",
          "en": "Agile word tracking",
          "in": "Pelacakan kata lincah",
          "vi": "Theo từ linh hoạt"
        }
      },
      {
        "value": "lock",
        "label": {
          "zh-CN": "精准钉焦",
          "zh-TW": "精準釘焦",
          "en": "Precision focus lock",
          "in": "Kunci fokus presisi",
          "vi": "Khóa nét chính xác"
        }
      },
      {
        "value": "free",
        "label": {
          "zh-CN": "自由巡航",
          "zh-TW": "自由巡航",
          "en": "Free Cruise",
          "in": "Jelajah bebas",
          "vi": "Hành trình tự do"
        }
      }
    ],
    "defaultValue": "agile"
  },
  {
    "key": "lensMode",
    "label": {
      "zh-CN": "光学镜头",
      "zh-TW": "光學鏡頭",
      "en": "Optical lens",
      "in": "Lensa optik",
      "vi": "Ống kính quang học"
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
        "value": "full",
        "label": {
          "zh-CN": "完整光学",
          "zh-TW": "完整光學",
          "en": "Full optics",
          "in": "Optik penuh",
          "vi": "Quang học đầy đủ"
        }
      },
      {
        "value": "notear",
        "label": {
          "zh-CN": "无撕裂",
          "zh-TW": "無撕裂",
          "en": "No tearing",
          "in": "Tanpa robekan",
          "vi": "Không xé hình"
        }
      },
      {
        "value": "flat",
        "label": {
          "zh-CN": "扁平原画",
          "zh-TW": "扁平原畫",
          "en": "Flat Original Artwork",
          "in": "Karya Seni Asli Datar",
          "vi": "Tác phẩm gốc phẳng"
        }
      }
    ],
    "defaultValue": "notear"
  },
  {
    "key": "camCut",
    "label": {
      "zh-CN": "镜头闪切",
      "zh-TW": "鏡頭閃切",
      "en": "Camera flash cut",
      "in": "Potongan kilat kamera",
      "vi": "Cắt nhanh máy quay"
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
        "value": "off",
        "label": {
          "zh-CN": "关闭",
          "zh-TW": "關閉",
          "en": "Off",
          "in": "Nonaktif",
          "vi": "Tắt"
        }
      },
      {
        "value": "soft",
        "label": {
          "zh-CN": "轻切两下",
          "zh-TW": "輕切兩下",
          "en": "Light double cut",
          "in": "Dua potongan ringan",
          "vi": "Cắt nhẹ hai lần"
        }
      },
      {
        "value": "punch",
        "label": {
          "zh-CN": "强切频闪",
          "zh-TW": "強切頻閃",
          "en": "Hard-cut strobe",
          "in": "Strobo potongan keras",
          "vi": "Chớp nháy cắt cảnh mạnh"
        }
      }
    ],
    "defaultValue": "off"
  },
  {
    "key": "shakeStyle",
    "label": {
      "zh-CN": "震动手感",
      "zh-TW": "震動手感",
      "en": "Shake Feel",
      "in": "Sensasi guncangan",
      "vi": "Cảm giác rung lắc"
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
        "value": "spring",
        "label": {
          "zh-CN": "自然轻晃",
          "zh-TW": "自然輕晃",
          "en": "Natural Gentle Sway",
          "in": "Ayunan lembut alami",
          "vi": "Đung đưa nhẹ tự nhiên"
        }
      },
      {
        "value": "breath",
        "label": {
          "zh-CN": "仅微呼吸",
          "zh-TW": "僅微呼吸",
          "en": "Subtle breathing only",
          "in": "Hanya napas halus",
          "vi": "Chỉ thở nhẹ"
        }
      },
      {
        "value": "glitch",
        "label": {
          "zh-CN": "原版撕裂",
          "zh-TW": "原版撕裂",
          "en": "Original Tearing",
          "in": "Robekan asli",
          "vi": "Xé rách nguyên bản"
        }
      },
      {
        "value": "off",
        "label": {
          "zh-CN": "无震动",
          "zh-TW": "無震動",
          "en": "No Shake",
          "in": "Tanpa guncangan",
          "vi": "Không rung lắc"
        }
      }
    ],
    "defaultValue": "spring"
  },
  {
    "key": "shakeAmt",
    "label": {
      "zh-CN": "幅度调节",
      "zh-TW": "幅度調節",
      "en": "Amplitude adjustment",
      "in": "Pengaturan amplitudo",
      "vi": "Điều chỉnh biên độ"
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
    "step": 0.1,
    "defaultValue": 0.6
  },
  {
    "key": "shake",
    "label": {
      "zh-CN": "鼓点动态总闸",
      "zh-TW": "鼓點動態總開關",
      "en": "Drum beat motion master switch",
      "in": "Sakelar utama gerakan pukulan drum",
      "vi": "Công tắc tổng chuyển động nhịp trống"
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
    "key": "preAnalyze",
    "label": {
      "zh-CN": "全曲真波形预分析",
      "zh-TW": "全曲真波形預分析",
      "en": "Full-song true waveform pre-analysis",
      "in": "Pra-analisis bentuk gelombang asli seluruh lagu",
      "vi": "Phân tích trước dạng sóng thật toàn bài"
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
      "zh-CN": "画质档位",
      "zh-TW": "畫質檔位",
      "en": "Quality level",
      "in": "Tingkat kualitas",
      "vi": "Mức chất lượng"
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
const STAGE_KEYS = ["cameraMode","motionStyle","palette","paletteTempo","lockColor","sectionMarkers","lyricHud","lyricCamMode","lensMode","camCut","shakeStyle","shakeAmt","shake","preAnalyze","quality"];

const BG_LABEL = LABEL;
const BG_DEFAULTS = {"lyricHud":"off"};
const BG_SETTINGS = SETTINGS.map((field) => Object.prototype.hasOwnProperty.call(BG_DEFAULTS, field.key) ? { ...field, defaultValue: BG_DEFAULTS[field.key] } : field);
export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 636,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
    registerLiziStage(folium, {
        kind: 'background', id: 'bg', label: BG_LABEL, order: 636, blendMode: 'screen',
        html: STAGE_HTML, stageKeys: STAGE_KEYS, settings: BG_SETTINGS,
        backgroundSong: { id: 'lizi-701-daw-lens-bg', name: 'DAW TRACKER LENS', artist: 'INSTRUMENTAL', album: '' },
        backgroundDuration: 180,
    });
}
