// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-700-zero-gravity: LIZI 700 失重建筑 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"失重建筑","zh-TW":"失重建築","en":"Zero Gravity","in":"Arsitektur Tanpa Bobot","vi":"Kiến Trúc Vô Trọng Lực"};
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
      "zh-CN": "视觉风格预设",
      "zh-TW": "視覺風格預設",
      "en": "Visual style preset",
      "in": "Preset gaya visual",
      "vi": "Preset phong cách hình ảnh"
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
        "value": "smooth",
        "label": {
          "zh-CN": "丝滑零震",
          "zh-TW": "絲滑零震",
          "en": "Silky smooth, zero shake",
          "in": "Mulus tanpa guncangan",
          "vi": "Mượt như lụa, không rung"
        }
      },
      {
        "value": "balanced",
        "label": {
          "zh-CN": "均衡卡点",
          "zh-TW": "均衡卡點",
          "en": "Balanced beat sync",
          "in": "Sinkronisasi ketukan seimbang",
          "vi": "Cân bằng bắt nhịp"
        }
      },
      {
        "value": "raw",
        "label": {
          "zh-CN": "原版狂震",
          "zh-TW": "原版狂震",
          "en": "Original Wild Shake",
          "in": "Guncangan liar asli",
          "vi": "Rung lắc điên cuồng nguyên bản"
        }
      }
    ],
    "defaultValue": "smooth"
  },
  {
    "key": "oneTake",
    "label": {
      "zh-CN": "一镜到底转场",
      "zh-TW": "一鏡到底轉場",
      "en": "One-Take Transition",
      "in": "Transisi satu bidikan",
      "vi": "Chuyển cảnh một cú máy liền mạch"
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
        "value": "portal",
        "label": {
          "zh-CN": "锚点穿镜",
          "zh-TW": "錨點穿鏡",
          "en": "Anchor fly-through",
          "in": "Tembus titik jangkar",
          "vi": "Xuyên cảnh qua điểm neo"
        }
      },
      {
        "value": "fly",
        "label": {
          "zh-CN": "运镜直飞",
          "zh-TW": "運鏡直飛",
          "en": "Straight Camera Flight",
          "in": "Penerbangan kamera lurus",
          "vi": "Máy quay bay thẳng"
        }
      },
      {
        "value": "cut",
        "label": {
          "zh-CN": "原版硬切",
          "zh-TW": "原版硬切",
          "en": "Original Hard Cut",
          "in": "Hard cut asli",
          "vi": "Cắt cứng nguyên bản"
        }
      }
    ],
    "defaultValue": "portal"
  },
  {
    "key": "shakeMode",
    "label": {
      "zh-CN": "震颤模式",
      "zh-TW": "震顫模式",
      "en": "Tremble Mode",
      "in": "Mode gemetar",
      "vi": "Chế độ run rẩy"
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
          "zh-CN": "随预设",
          "zh-TW": "隨預設",
          "en": "Follow preset",
          "in": "Ikuti preset",
          "vi": "Theo preset"
        }
      },
      {
        "value": "off",
        "label": {
          "zh-CN": "完全不震",
          "zh-TW": "完全不震",
          "en": "No shake at all",
          "in": "Sama sekali tanpa getaran",
          "vi": "Hoàn toàn không rung"
        }
      },
      {
        "value": "subtle",
        "label": {
          "zh-CN": "轻柔呼吸",
          "zh-TW": "輕柔呼吸",
          "en": "Soft breathing",
          "in": "Napas lembut",
          "vi": "Nhịp thở nhẹ nhàng"
        }
      },
      {
        "value": "heavy",
        "label": {
          "zh-CN": "原版猛震",
          "zh-TW": "原版猛震",
          "en": "Original Fierce Shake",
          "in": "Guncangan dahsyat asli",
          "vi": "Rung lắc dữ dội nguyên bản"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "camCurve",
    "label": {
      "zh-CN": "运镜质感",
      "zh-TW": "運鏡質感",
      "en": "Camera Movement Feel",
      "in": "Nuansa gerakan kamera",
      "vi": "Cảm giác chuyển động máy quay"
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
          "zh-CN": "随预设",
          "zh-TW": "隨預設",
          "en": "Follow preset",
          "in": "Ikuti preset",
          "vi": "Theo preset"
        }
      },
      {
        "value": "glide",
        "label": {
          "zh-CN": "丝滑流体",
          "zh-TW": "絲滑流體",
          "en": "Silky fluid",
          "in": "Fluida mulus",
          "vi": "Chất lưu mượt mà"
        }
      },
      {
        "value": "spring",
        "label": {
          "zh-CN": "弹性阻尼",
          "zh-TW": "彈性阻尼",
          "en": "Elastic Damping",
          "in": "Redaman Elastis",
          "vi": "Giảm chấn đàn hồi"
        }
      },
      {
        "value": "whip",
        "label": {
          "zh-CN": "原版硬甩",
          "zh-TW": "原版硬甩",
          "en": "Original Hard Whip",
          "in": "Ayunan keras asli",
          "vi": "Cú vụt mạnh nguyên bản"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "textMode",
    "label": {
      "zh-CN": "逐词模式",
      "zh-TW": "逐詞模式",
      "en": "Word-by-Word Mode",
      "in": "Mode per kata",
      "vi": "Chế độ từng từ"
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
        "value": "active_token",
        "label": {
          "zh-CN": "逐词跟唱",
          "zh-TW": "逐詞跟唱",
          "en": "Word-by-Word Sing-Along",
          "in": "Ikut bernyanyi per kata",
          "vi": "Hát theo từng từ"
        }
      },
      {
        "value": "slot_cycle",
        "label": {
          "zh-CN": "原版词槽",
          "zh-TW": "原版詞槽",
          "en": "Original Word Slot",
          "in": "Slot kata asli",
          "vi": "Ô từ gốc"
        }
      }
    ],
    "defaultValue": "active_token"
  },
  {
    "key": "textLevel",
    "label": {
      "zh-CN": "文字水平锁定",
      "zh-TW": "文字水平鎖定",
      "en": "Text horizontal lock",
      "in": "Kunci horizontal teks",
      "vi": "Khóa ngang văn bản"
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
          "zh-CN": "随预设",
          "zh-TW": "隨預設",
          "en": "Follow preset",
          "in": "Ikuti preset",
          "vi": "Theo preset"
        }
      },
      {
        "value": "lock",
        "label": {
          "zh-CN": "水平正向",
          "zh-TW": "水平正向",
          "en": "Horizontal, forward-facing",
          "in": "Horizontal menghadap depan",
          "vi": "Ngang, hướng thẳng"
        }
      },
      {
        "value": "soft",
        "label": {
          "zh-CN": "微倾立体",
          "zh-TW": "微傾立體",
          "en": "Slightly tilted 3D",
          "in": "3D sedikit miring",
          "vi": "3D nghiêng nhẹ"
        }
      },
      {
        "value": "free",
        "label": {
          "zh-CN": "原版自由翻转",
          "zh-TW": "原版自由翻轉",
          "en": "Original Free Flip",
          "in": "Putaran bebas asli",
          "vi": "Lật tự do nguyên bản"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "safeFit",
    "label": {
      "zh-CN": "歌词防裁切自适应",
      "zh-TW": "歌詞防裁切自適應",
      "en": "Lyric anti-crop auto-fit",
      "in": "Penyesuaian lirik anti-terpotong",
      "vi": "Tự khớp lời ca chống cắt"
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
    "key": "extrudeScale",
    "label": {
      "zh-CN": "3D 字块厚度",
      "zh-TW": "3D 字塊厚度",
      "en": "3D Text Block Thickness",
      "in": "Ketebalan Blok Teks 3D",
      "vi": "Độ dày khối chữ 3D"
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
    "max": 1.8,
    "step": 0.05,
    "defaultValue": 1
  },
  {
    "key": "cameraDynamics",
    "label": {
      "zh-CN": "镜头运镜幅度",
      "zh-TW": "鏡頭運鏡幅度",
      "en": "Camera movement amplitude",
      "in": "Amplitudo gerakan kamera",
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
    "min": 0.2,
    "max": 1.8,
    "step": 0.05,
    "defaultValue": 1
  },
  {
    "key": "beatImpulse",
    "label": {
      "zh-CN": "节拍脉冲强度",
      "zh-TW": "節拍脈衝強度",
      "en": "Beat pulse intensity",
      "in": "Intensitas pulsa ketukan",
      "vi": "Cường độ xung phách"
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
    "step": 0.05,
    "defaultValue": 0.9
  },
  {
    "key": "strobeMode",
    "label": {
      "zh-CN": "强拍频闪反相",
      "zh-TW": "強拍頻閃反相",
      "en": "Downbeat strobe inversion",
      "in": "Inversi strobo ketukan kuat",
      "vi": "Đảo màu nhấp nháy theo phách mạnh"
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
          "zh-CN": "随预设",
          "zh-TW": "隨預設",
          "en": "Follow preset",
          "in": "Ikuti preset",
          "vi": "Theo preset"
        }
      },
      {
        "value": "full",
        "label": {
          "zh-CN": "原版强闪",
          "zh-TW": "原版強閃",
          "en": "Original Strong Flash",
          "in": "Kilatan kuat asli",
          "vi": "Chớp sáng mạnh nguyên bản"
        }
      },
      {
        "value": "soft",
        "label": {
          "zh-CN": "柔和点亮",
          "zh-TW": "柔和點亮",
          "en": "Soft illumination",
          "in": "Penyalaan lembut",
          "vi": "Thắp sáng dịu nhẹ"
        }
      },
      {
        "value": "off",
        "label": {
          "zh-CN": "关闭",
          "zh-TW": "關閉",
          "en": "Off",
          "in": "Nonaktif",
          "vi": "Tắt"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "colorTheme",
    "label": {
      "zh-CN": "配色方案",
      "zh-TW": "配色方案",
      "en": "Color scheme",
      "in": "Skema warna",
      "vi": "Bộ phối màu"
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
          "zh-CN": "封面四色",
          "zh-TW": "封面四色",
          "en": "Cover four colors",
          "in": "Empat warna sampul",
          "vi": "Bốn màu ảnh bìa"
        }
      },
      {
        "value": "swiss",
        "label": {
          "zh-CN": "经典瑞士白朱红",
          "zh-TW": "經典瑞士白朱紅",
          "en": "Classic Swiss white & vermilion",
          "in": "Putih dan merah vermilion Swiss klasik",
          "vi": "Trắng và đỏ son Thụy Sĩ cổ điển"
        }
      },
      {
        "value": "dark",
        "label": {
          "zh-CN": "暗夜粗野黑红",
          "zh-TW": "暗夜粗野黑紅",
          "en": "Dark Night Raw Black-Red",
          "in": "Malam Kelam Hitam-Merah Kasar",
          "vi": "Đêm tối đen đỏ thô ráp"
        }
      }
    ],
    "defaultValue": "cover"
  },
  {
    "key": "coverMode",
    "label": {
      "zh-CN": "封面融入模式",
      "zh-TW": "封面融入模式",
      "en": "Cover integration mode",
      "in": "Mode integrasi sampul",
      "vi": "Chế độ tích hợp ảnh bìa"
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
          "zh-CN": "自动水印",
          "zh-TW": "自動浮水印",
          "en": "Auto Watermark",
          "in": "Watermark otomatis",
          "vi": "Watermark tự động"
        }
      },
      {
        "value": "show",
        "label": {
          "zh-CN": "融入3D建筑",
          "zh-TW": "融入3D建築",
          "en": "Blend into 3D architecture",
          "in": "Menyatu ke arsitektur 3D",
          "vi": "Hòa vào kiến trúc 3D"
        }
      },
      {
        "value": "palette-only",
        "label": {
          "zh-CN": "仅取色",
          "zh-TW": "僅取色",
          "en": "Color sampling only",
          "in": "Hanya ambil warna",
          "vi": "Chỉ lấy màu"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "shotOrder",
    "label": {
      "zh-CN": "20镜编排顺序",
      "zh-TW": "20鏡編排順序",
      "en": "20-Shot Arrangement Order",
      "in": "Urutan Penyusunan 20 Bidikan",
      "vi": "Thứ tự sắp xếp 20 cảnh quay"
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
        "value": "canonical",
        "label": {
          "zh-CN": "原版1-20顺序",
          "zh-TW": "原版1-20順序",
          "en": "Original 1-20 Order",
          "in": "Urutan asli 1-20",
          "vi": "Thứ tự gốc 1-20"
        }
      },
      {
        "value": "shuffle",
        "label": {
          "zh-CN": "种子随机洗牌",
          "zh-TW": "種子隨機洗牌",
          "en": "Seed-Based Random Shuffle",
          "in": "Pengacakan acak berdasarkan seed",
          "vi": "Xáo trộn ngẫu nhiên theo seed"
        }
      }
    ],
    "defaultValue": "canonical"
  },
  {
    "key": "cutRate",
    "label": {
      "zh-CN": "切镜频率",
      "zh-TW": "切鏡頻率",
      "en": "Cut frequency",
      "in": "Frekuensi pergantian bidikan",
      "vi": "Tần suất cắt cảnh"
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
        "value": "line",
        "label": {
          "zh-CN": "一句一镜",
          "zh-TW": "一句一鏡",
          "en": "One Shot per Line",
          "in": "Satu bidikan per baris",
          "vi": "Mỗi câu một cú máy"
        }
      },
      {
        "value": "2line",
        "label": {
          "zh-CN": "两句一镜",
          "zh-TW": "兩句一鏡",
          "en": "Two lines per shot",
          "in": "Dua baris per bidikan",
          "vi": "Hai dòng mỗi cảnh quay"
        }
      },
      {
        "value": "4beat",
        "label": {
          "zh-CN": "四拍快切",
          "zh-TW": "四拍快切",
          "en": "Fast cuts every four beats",
          "in": "Potongan cepat tiap empat ketukan",
          "vi": "Cắt nhanh mỗi bốn phách"
        }
      }
    ],
    "defaultValue": "line"
  },
  {
    "key": "seed",
    "label": {
      "zh-CN": "建筑变异种子",
      "zh-TW": "建築變異種子",
      "en": "Architecture variation seed",
      "in": "Benih variasi arsitektur",
      "vi": "Hạt giống biến thể kiến trúc"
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
    "max": 999,
    "step": 1,
    "defaultValue": 1
  },
  {
    "key": "tokenize",
    "label": {
      "zh-CN": "分词粒度",
      "zh-TW": "分詞粒度",
      "en": "Segmentation granularity",
      "in": "Granularitas segmentasi",
      "vi": "Độ chi tiết phân đoạn"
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
        "value": "word",
        "label": {
          "zh-CN": "词块",
          "zh-TW": "詞塊",
          "en": "Word Block",
          "in": "Blok Kata",
          "vi": "Khối từ"
        }
      },
      {
        "value": "char",
        "label": {
          "zh-CN": "逐字",
          "zh-TW": "逐字",
          "en": "Character by Character",
          "in": "Per karakter",
          "vi": "Từng ký tự"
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
    "defaultValue": "word"
  },
  {
    "key": "postFx",
    "label": {
      "zh-CN": "印刷与光学后处理",
      "zh-TW": "印刷與光學後製",
      "en": "Print and Optical Post-Processing",
      "in": "Pencetakan dan pascaproses optik",
      "vi": "In ấn và hậu kỳ quang học"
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
          "zh-CN": "全开(残影+色散+纸纹)",
          "zh-TW": "全開(殘影+色散+紙紋)",
          "en": "All on (afterimage + dispersion + paper grain)",
          "in": "Semua aktif (jejak bayangan + dispersi + tekstur kertas)",
          "vi": "Bật tất cả (dư ảnh + tán sắc + vân giấy)"
        }
      },
      {
        "value": "print",
        "label": {
          "zh-CN": "仅纸纹网点",
          "zh-TW": "僅紙紋網點",
          "en": "Paper texture and halftone only",
          "in": "Hanya tekstur kertas dan halftone",
          "vi": "Chỉ vân giấy và lưới halftone"
        }
      },
      {
        "value": "clean",
        "label": {
          "zh-CN": "纯净画面",
          "zh-TW": "純淨畫面",
          "en": "Clean Picture",
          "in": "Gambar Bersih",
          "vi": "Khung hình tinh sạch"
        }
      }
    ],
    "defaultValue": "full"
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
const STAGE_KEYS = ["preset","oneTake","shakeMode","camCurve","textMode","textLevel","safeFit","extrudeScale","cameraDynamics","beatImpulse","strobeMode","colorTheme","coverMode","shotOrder","cutRate","seed","tokenize","postFx","quality","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 635,
        blendMode: "screen",
        strip2d: false,
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
