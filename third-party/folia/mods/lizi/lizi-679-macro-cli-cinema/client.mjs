// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-679-macro-cli-cinema: LIZI 679 微距终端影院 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"微距终端影院","zh-TW":"微距終端影院","en":"Macro CLI Cinema","in":"Bioskop Terminal Makro","vi":"Rạp Terminal Cận Cảnh"};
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
    "key": "renderEngine",
    "label": {
      "zh-CN": "渲染材质",
      "zh-TW": "渲染材質",
      "en": "Render Material",
      "in": "Material render",
      "vi": "Chất liệu render"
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
        "value": "lens",
        "label": {
          "zh-CN": "光学屏摄",
          "zh-TW": "光學屏攝",
          "en": "Optical screen capture",
          "in": "Rekaman layar optik",
          "vi": "Ghi hình màn hình quang học"
        }
      },
      {
        "value": "dom",
        "label": {
          "zh-CN": "轻量原生",
          "zh-TW": "輕量原生",
          "en": "Lightweight native",
          "in": "Native ringan",
          "vi": "Native nhẹ"
        }
      }
    ],
    "defaultValue": "lens"
  },
  {
    "key": "lensFinish",
    "label": {
      "zh-CN": "屏幕质感",
      "zh-TW": "螢幕質感",
      "en": "Screen finish",
      "in": "Tekstur layar",
      "vi": "Chất liệu màn hình"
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
        "value": "oled",
        "label": {
          "zh-CN": "微距 OLED",
          "zh-TW": "微距 OLED",
          "en": "Macro OLED",
          "in": "Makro OLED",
          "vi": "Cận cảnh OLED"
        }
      },
      {
        "value": "crt",
        "label": {
          "zh-CN": "高感 CRT",
          "zh-TW": "高感度 CRT",
          "en": "High-sensitivity CRT",
          "in": "CRT sensibilitas tinggi",
          "vi": "CRT độ nhạy cao"
        }
      },
      {
        "value": "matte",
        "label": {
          "zh-CN": "雾面屏",
          "zh-TW": "霧面螢幕",
          "en": "Matte Screen",
          "in": "Layar matte",
          "vi": "Màn hình nhám"
        }
      }
    ],
    "defaultValue": "oled"
  },
  {
    "key": "flowMode",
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
        "value": "oner",
        "label": {
          "zh-CN": "一镜到底",
          "zh-TW": "一鏡到底",
          "en": "One-Take",
          "in": "Satu bidikan",
          "vi": "Một cú máy liền mạch"
        }
      },
      {
        "value": "cut",
        "label": {
          "zh-CN": "分镜切换",
          "zh-TW": "分鏡切換",
          "en": "Shot transition",
          "in": "Transisi bidikan",
          "vi": "Chuyển phân cảnh"
        }
      }
    ],
    "defaultValue": "oner"
  },
  {
    "key": "shotMode",
    "label": {
      "zh-CN": "机位",
      "zh-TW": "機位",
      "en": "Camera shot",
      "in": "Posisi kamera",
      "vi": "Vị trí máy quay"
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
          "zh-CN": "自动轮切 (01~20)",
          "zh-TW": "自動輪切 (01~20)",
          "en": "Auto Round-Robin Cut (01~20)",
          "in": "Pemotongan bergiliran otomatis (01~20)",
          "vi": "Tự động cắt luân phiên (01~20)"
        }
      },
      {
        "value": "1",
        "label": {
          "zh-CN": "01 · 远景微推",
          "zh-TW": "01 · 遠景微推",
          "en": "01 · Long Shot, Subtle Push-In",
          "in": "01 · Bidikan Jauh, Dorongan Masuk Halus",
          "vi": "01 · Cảnh xa, đẩy vào nhẹ"
        }
      },
      {
        "value": "2",
        "label": {
          "zh-CN": "02 · 85mm 侧切微距",
          "zh-TW": "02 · 85mm 側切微距",
          "en": "02 · 85mm Side-Cut Macro",
          "in": "02 · Makro Potongan Samping 85mm",
          "vi": "02 · 85mm macro cắt bên"
        }
      },
      {
        "value": "3",
        "label": {
          "zh-CN": "03 · 50mm 暗部琥珀",
          "zh-TW": "03 · 50mm 暗部琥珀",
          "en": "03 · 50mm Amber in the Shadows",
          "in": "03 · 50mm Amber di Bayangan",
          "vi": "03 · 50mm Hổ phách trong bóng tối"
        }
      },
      {
        "value": "4",
        "label": {
          "zh-CN": "04 · 拉远焦平面扫掠",
          "zh-TW": "04 · 拉遠焦平面掃掠",
          "en": "04 · Pull-Back Focal-Plane Sweep",
          "in": "04 · Sapuan Bidang Fokus dengan Tarik Mundur",
          "vi": "04 · Quét mặt phẳng lấy nét khi kéo xa"
        }
      },
      {
        "value": "5",
        "label": {
          "zh-CN": "05 · 100mm 尾字锁焦",
          "zh-TW": "05 · 100mm 尾字鎖焦",
          "en": "05 · 100mm Last-Word Focus Lock",
          "in": "05 · Kunci Fokus Kata Terakhir 100mm",
          "vi": "05 · 100mm khóa nét chữ cuối"
        }
      },
      {
        "value": "6",
        "label": {
          "zh-CN": "06 · 定格翠绿收尾",
          "zh-TW": "06 · 定格翠綠收尾",
          "en": "06 · Freeze-Frame Emerald Finale",
          "in": "06 · Penutup Hijau Zamrud dengan Frame Beku",
          "vi": "06 · Kết thúc bằng khung hình đông cứng màu xanh lục bảo"
        }
      },
      {
        "value": "7",
        "label": {
          "zh-CN": "07 · 135mm 极浅追焦",
          "zh-TW": "07 · 135mm 極淺追焦",
          "en": "07 · 135mm Ultra-Shallow Tracking Focus",
          "in": "07 · Fokus Pelacakan Sangat Dangkal 135mm",
          "vi": "07 · 135mm lấy nét theo dõi siêu nông"
        }
      },
      {
        "value": "8",
        "label": {
          "zh-CN": "08 · 仰角寻焦呼吸",
          "zh-TW": "08 · 仰角尋焦呼吸",
          "en": "08 · Low-Angle Focus Hunt with Breathing",
          "in": "08 · Pencarian Fokus Sudut Rendah dengan Napas",
          "vi": "08 · Góc thấp, dò nét kèm nhịp thở"
        }
      },
      {
        "value": "9",
        "label": {
          "zh-CN": "09 · 极端侧切像素微距",
          "zh-TW": "09 · 極端側切像素微距",
          "en": "09 · Extreme Side-Cut Pixel Macro",
          "in": "09 · Makro Piksel Potongan Samping Ekstrem",
          "vi": "09 · Cận cảnh macro điểm ảnh cắt bên cực gắt"
        }
      },
      {
        "value": "10",
        "label": {
          "zh-CN": "10 · 荧光绿跟拍微距",
          "zh-TW": "10 · 螢光綠跟拍微距",
          "en": "10 · Fluorescent Green Tracking Macro",
          "in": "10 · Makro Pelacakan Hijau Neon",
          "vi": "10 · Cận cảnh macro xanh huỳnh quang bám theo"
        }
      },
      {
        "value": "11",
        "label": {
          "zh-CN": "11 · 暗夜广角退轨",
          "zh-TW": "11 · 暗夜廣角退軌",
          "en": "11 · Wide-Angle Dark Night Pullback",
          "in": "11 · Sudut Lebar Malam Gelap, Mundur di Rel",
          "vi": "11 · Góc rộng đêm tối lùi theo đường ray"
        }
      },
      {
        "value": "12",
        "label": {
          "zh-CN": "12 · 左侧斜切扫掠",
          "zh-TW": "12 · 左側斜切掃掠",
          "en": "12 · Left-Side Diagonal Cut Sweep",
          "in": "12 · Sapuan Potongan Diagonal Sisi Kiri",
          "vi": "12 · Quét cắt chéo bên trái"
        }
      },
      {
        "value": "13",
        "label": {
          "zh-CN": "13 · 冰蓝 85mm 尾段定焦",
          "zh-TW": "13 · 冰藍 85mm 尾段定焦",
          "en": "13 · Ice-Blue 85mm Final-Segment Fixed Focus",
          "in": "13 · Biru Es 85mm, Fokus Tetap Segmen Akhir",
          "vi": "13 · Xanh băng 85mm, lấy nét cố định đoạn cuối"
        }
      },
      {
        "value": "14",
        "label": {
          "zh-CN": "14 · 静默黑场收束",
          "zh-TW": "14 · 靜默黑場收束",
          "en": "14 · Silent Blackout Ending",
          "in": "14 · Penutup Hitam Sunyi",
          "vi": "14 · Khép lại nền đen tĩnh lặng"
        }
      },
      {
        "value": "15",
        "label": {
          "zh-CN": "15 · 贴屏推近寻焦",
          "zh-TW": "15 · 貼螢幕推近尋焦",
          "en": "15 · Screen-Hugging Push-In Focus Hunt",
          "in": "15 · Pencarian Fokus Dorong Masuk Dekat Layar",
          "vi": "15 · Áp sát màn hình, đẩy tới tìm nét"
        }
      },
      {
        "value": "16",
        "label": {
          "zh-CN": "16 · 俯视斜切琥珀",
          "zh-TW": "16 · 俯視斜切琥珀",
          "en": "16 · Top-Down Diagonal Cut Amber",
          "in": "16 · Potongan Diagonal Amber dari Atas",
          "vi": "16 · Hổ phách cắt chéo từ trên cao"
        }
      },
      {
        "value": "17",
        "label": {
          "zh-CN": "17 · 极近纯白横摇",
          "zh-TW": "17 · 極近純白橫搖",
          "en": "17 · Extreme Close-Up Pure White Pan",
          "in": "17 · Jarak Sangat Dekat, Putih Murni, Geser Horizontal",
          "vi": "17 · Rất gần, trắng tinh, lia ngang"
        }
      },
      {
        "value": "18",
        "label": {
          "zh-CN": "18 · 低仰角全域锐利",
          "zh-TW": "18 · 低仰角全域銳利",
          "en": "18 · Low-Angle, All-Over Sharpness",
          "in": "18 · Sudut Rendah, Tajam di Seluruh Area",
          "vi": "18 · Góc thấp, sắc nét toàn vùng"
        }
      },
      {
        "value": "19",
        "label": {
          "zh-CN": "19 · 翠绿磷光侧摇",
          "zh-TW": "19 · 翠綠磷光側搖",
          "en": "19 · Emerald-Green Phosphorescent Side Pan",
          "in": "19 · Ayunan Samping Fosforesensi Hijau Zamrud",
          "vi": "19 · Lia ngang xanh lục bảo phát lân quang"
        }
      },
      {
        "value": "20",
        "label": {
          "zh-CN": "20 · 暗室回正全清",
          "zh-TW": "20 · 暗室回正全清",
          "en": "20 · Darkroom Recenter, Fully Clear",
          "in": "20 · Ruang Gelap, Kembali ke Tengah, Semua Jernih",
          "vi": "20 · Buồng tối, trở về chính giữa, toàn bộ rõ nét"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "colorMode",
    "label": {
      "zh-CN": "字符配色",
      "zh-TW": "字元配色",
      "en": "Character Color Scheme",
      "in": "Skema warna karakter",
      "vi": "Bảng màu ký tự"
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
        "value": "preset",
        "label": {
          "zh-CN": "终端原色",
          "zh-TW": "終端機原色",
          "en": "Terminal Native Colors",
          "in": "Warna asli terminal",
          "vi": "Màu gốc terminal"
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
    "defaultValue": "preset"
  },
  {
    "key": "microMatrix",
    "label": {
      "zh-CN": "屏幕像素格",
      "zh-TW": "螢幕像素格",
      "en": "Screen pixel grid",
      "in": "Kisi piksel layar",
      "vi": "Lưới điểm ảnh màn hình"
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
    "key": "filmGrain",
    "label": {
      "zh-CN": "胶片颗粒",
      "zh-TW": "底片顆粒",
      "en": "Film grain",
      "in": "Butiran film",
      "vi": "Nhiễu hạt phim"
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
    "key": "trackingBox",
    "label": {
      "zh-CN": "坐标追踪框",
      "zh-TW": "座標追蹤框",
      "en": "Coordinate Tracking Box",
      "in": "Kotak pelacakan koordinat",
      "vi": "Khung theo dõi tọa độ"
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
    "key": "showCursor",
    "label": {
      "zh-CN": "终端光标",
      "zh-TW": "終端機游標",
      "en": "Terminal Cursor",
      "in": "Kursor terminal",
      "vi": "Con trỏ terminal"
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
    "key": "lineBlackout",
    "label": {
      "zh-CN": "句尾黑场",
      "zh-TW": "句尾黑場",
      "en": "Line-end blackout",
      "in": "Layar hitam di akhir baris",
      "vi": "Màn đen cuối câu"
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
const STAGE_KEYS = ["bgImg","quality","renderEngine","lensFinish","flowMode","shotMode","colorMode","microMatrix","filmGrain","trackingBox","showCursor","lineBlackout","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 625,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
