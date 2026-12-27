// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-697-glitter-stack: LIZI 697 流光表情堆 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"流光表情堆","zh-TW":"流光表情堆","en":"Glitter Stack","in":"Tumpukan Kilau","vi":"Chồng Biểu Cảm Lấp Lánh"};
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
    "key": "styleMode",
    "label": {
      "zh-CN": "流光字效",
      "zh-TW": "流光字效",
      "en": "Shimmer text effects",
      "in": "Efek teks berkilau",
      "vi": "Hiệu ứng chữ lấp lánh"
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
        "value": "s01_zishou",
        "label": {
          "zh-CN": "01.紫绶金章",
          "zh-TW": "01.紫綬金章",
          "en": "01. Purple Ribbon & Golden Seal",
          "in": "01. Pita Ungu & Meterai Emas",
          "vi": "01. Dải tía & Ấn vàng"
        }
      },
      {
        "value": "s03_starlight",
        "label": {
          "zh-CN": "03.炫彩星芒",
          "zh-TW": "03.炫彩星芒",
          "en": "03. Dazzling Starburst",
          "in": "03. Pancaran Bintang Warna-Warni",
          "vi": "03. Tia sao rực rỡ"
        }
      },
      {
        "value": "s04_crack",
        "label": {
          "zh-CN": "04.裂纹闪光",
          "zh-TW": "04.裂紋閃光",
          "en": "04. Crackle Flash",
          "in": "04. Kilatan Retak",
          "vi": "04. Lóe sáng rạn nứt"
        }
      },
      {
        "value": "s05_3d",
        "label": {
          "zh-CN": "05.3D立体彩虹",
          "zh-TW": "05.3D立體彩虹",
          "en": "05. 3D Layered Rainbow",
          "in": "05. Pelangi 3D Timbul",
          "vi": "05. Cầu vồng 3D nổi"
        }
      },
      {
        "value": "s06_rainbow",
        "label": {
          "zh-CN": "06.彩虹细闪",
          "zh-TW": "06.彩虹細閃",
          "en": "06. Fine Rainbow Shimmer",
          "in": "06. Kilau Pelangi Halus",
          "vi": "06. Lấp lánh cầu vồng mịn"
        }
      },
      {
        "value": "s07_neon",
        "label": {
          "zh-CN": "07.暗夜霓虹",
          "zh-TW": "07.暗夜霓虹",
          "en": "07. Dark Night Neon",
          "in": "07. Neon Malam Gelap",
          "vi": "07. Neon đêm tối"
        }
      },
      {
        "value": "s08_flame",
        "label": {
          "zh-CN": "08.烈焰射光",
          "zh-TW": "08.烈焰射光",
          "en": "08. Blazing Flame Rays",
          "in": "08. Sinar Api Berkobar",
          "vi": "08. Tia sáng lửa rực cháy"
        }
      },
      {
        "value": "s09_ice",
        "label": {
          "zh-CN": "09.冰蓝棱镜",
          "zh-TW": "09.冰藍稜鏡",
          "en": "09. Ice-Blue Prism",
          "in": "09. Prisma Biru Es",
          "vi": "09. Lăng kính xanh băng"
        }
      },
      {
        "value": "s10_pink",
        "label": {
          "zh-CN": "10.粉恋爱季",
          "zh-TW": "10.粉戀愛季",
          "en": "10. Pink Love Season",
          "in": "10. Musim Cinta Merah Muda",
          "vi": "10. Mùa yêu màu hồng"
        }
      },
      {
        "value": "s11_gold",
        "label": {
          "zh-CN": "11.炫金皇冠",
          "zh-TW": "11.炫金皇冠",
          "en": "11. Dazzling Golden Crown",
          "in": "11. Mahkota Emas Berkilau",
          "vi": "11. Vương miện vàng lấp lánh"
        }
      },
      {
        "value": "mix",
        "label": {
          "zh-CN": "十全混贴",
          "zh-TW": "十全混貼",
          "en": "Mix all 10 stickers",
          "in": "Campur semua 10 stiker",
          "vi": "Trộn tất cả 10 sticker"
        }
      }
    ],
    "defaultValue": "s01_zishou"
  },
  {
    "key": "fontMode",
    "label": {
      "zh-CN": "字体造型",
      "zh-TW": "字型造型",
      "en": "Font Styling",
      "in": "Gaya font",
      "vi": "Tạo dáng chữ"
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
          "zh-CN": "自动配字",
          "zh-TW": "自動配字",
          "en": "Auto Text Pairing",
          "in": "Pencocokan teks otomatis",
          "vi": "Tự động ghép chữ"
        }
      },
      {
        "value": "f1_xlx",
        "label": {
          "zh-CN": "1.小菱心",
          "zh-TW": "1.小菱心",
          "en": "1. Little Diamond Heart",
          "in": "1. Hati Berlian Kecil",
          "vi": "1. Trái tim kim cương nhỏ"
        }
      },
      {
        "value": "f2_dlt",
        "label": {
          "zh-CN": "2.大菱体",
          "zh-TW": "2.大菱體",
          "en": "2. Large Diamond Typeface",
          "in": "2. Gaya Huruf Berlian Besar",
          "vi": "2. Kiểu chữ kim cương lớn"
        }
      },
      {
        "value": "f3_xkz",
        "label": {
          "zh-CN": "3.行楷字",
          "zh-TW": "3.行楷字",
          "en": "3. Xingkai Script",
          "in": "3. Huruf Xingkai",
          "vi": "3. Chữ Hành Khải"
        }
      },
      {
        "value": "f4_fsz",
        "label": {
          "zh-CN": "4.仿宋字",
          "zh-TW": "4.仿宋字",
          "en": "4. FangSong Script",
          "in": "4. Huruf FangSong",
          "vi": "4. Chữ Phỏng Tống"
        }
      },
      {
        "value": "f5_mqt",
        "label": {
          "zh-CN": "5.萌趣兔",
          "zh-TW": "5.萌趣兔",
          "en": "5. Playful Bunny",
          "in": "5. Kelinci Lucu",
          "vi": "5. Thỏ con ngộ nghĩnh"
        }
      },
      {
        "value": "f6_lsyj",
        "label": {
          "zh-CN": "6.乱世妖姬",
          "zh-TW": "6.亂世妖姬",
          "en": "6. Femme Fatale of a Chaotic Era",
          "in": "6. Wanita Penggoda Era Kekacauan",
          "vi": "6. Yêu nữ thời loạn thế"
        }
      },
      {
        "value": "f7_xbd",
        "label": {
          "zh-CN": "7.小布丁",
          "zh-TW": "7.小布丁",
          "en": "7. Little Pudding",
          "in": "7. Puding Kecil",
          "vi": "7. Bánh pudding nhỏ"
        }
      },
      {
        "value": "f8_mlt",
        "label": {
          "zh-CN": "8.莫莉体",
          "zh-TW": "8.莫莉體",
          "en": "8. Molly Typeface",
          "in": "8. Gaya Huruf Molly",
          "vi": "8. Kiểu chữ Molly"
        }
      },
      {
        "value": "f9_fft",
        "label": {
          "zh-CN": "9.非凡体",
          "zh-TW": "9.非凡體",
          "en": "9. Extraordinary Typeface",
          "in": "9. Gaya Huruf Luar Biasa",
          "vi": "9. Kiểu chữ phi thường"
        }
      },
      {
        "value": "f10_ysjs",
        "label": {
          "zh-CN": "10.御守锦书",
          "zh-TW": "10.御守錦書",
          "en": "10. Omamori & Brocade Letter",
          "in": "10. Jimat Omamori & Surat Brokat",
          "vi": "10. Bùa Omamori & Thư gấm"
        }
      },
      {
        "value": "mix",
        "label": {
          "zh-CN": "混贴轮换",
          "zh-TW": "混貼輪換",
          "en": "Mixed typography rotation",
          "in": "Rotasi tipografi campuran",
          "vi": "Luân phiên phối ghép kiểu chữ"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "flashSpeed",
    "label": {
      "zh-CN": "闪动速度",
      "zh-TW": "閃動速度",
      "en": "Shimmer speed",
      "in": "Kecepatan kilau",
      "vi": "Tốc độ lấp lánh"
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
        "value": "step10",
        "label": {
          "zh-CN": "0.1秒/图",
          "zh-TW": "0.1秒/圖",
          "en": "0.1 s/image",
          "in": "0.1 detik/gambar",
          "vi": "0.1 giây/ảnh"
        }
      },
      {
        "value": "step5",
        "label": {
          "zh-CN": "0.2秒/图",
          "zh-TW": "0.2秒/圖",
          "en": "0.2 s/image",
          "in": "0.2 detik/gambar",
          "vi": "0.2 giây/ảnh"
        }
      },
      {
        "value": "smooth",
        "label": {
          "zh-CN": "丝滑流光",
          "zh-TW": "絲滑流光",
          "en": "Silky shimmer",
          "in": "Kilau mulus",
          "vi": "Lấp lánh mượt mà"
        }
      }
    ],
    "defaultValue": "smooth"
  },
  {
    "key": "stackMode",
    "label": {
      "zh-CN": "堆叠模式",
      "zh-TW": "堆疊模式",
      "en": "Stacking Mode",
      "in": "Mode Penumpukan",
      "vi": "Chế độ xếp chồng"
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
        "value": "chat",
        "label": {
          "zh-CN": "微信刷屏",
          "zh-TW": "微信刷屏",
          "en": "WeChat screen flood",
          "in": "Banjir layar WeChat",
          "vi": "WeChat tràn màn hình"
        }
      },
      {
        "value": "sticker",
        "label": {
          "zh-CN": "贴纸微倾",
          "zh-TW": "貼紙微傾",
          "en": "Slightly tilted stickers",
          "in": "Stiker sedikit miring",
          "vi": "Sticker hơi nghiêng"
        }
      }
    ],
    "defaultValue": "chat"
  },
  {
    "key": "bgMode",
    "label": {
      "zh-CN": "背景底色",
      "zh-TW": "背景底色",
      "en": "Background Base Color",
      "in": "Warna Dasar Latar Belakang",
      "vi": "Màu nền cơ bản"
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
        "value": "pure_white",
        "label": {
          "zh-CN": "纯白底",
          "zh-TW": "純白底",
          "en": "Pure White Background",
          "in": "Latar Putih Murni",
          "vi": "Nền trắng tinh"
        }
      },
      {
        "value": "chat_gray",
        "label": {
          "zh-CN": "微信聊天灰",
          "zh-TW": "微信聊天灰",
          "en": "WeChat chat gray",
          "in": "Abu-abu obrolan WeChat",
          "vi": "Xám trò chuyện WeChat"
        }
      },
      {
        "value": "pink_web",
        "label": {
          "zh-CN": "浅粉底",
          "zh-TW": "淺粉底",
          "en": "Light pink background",
          "in": "Latar merah muda terang",
          "vi": "Nền hồng nhạt"
        }
      },
      {
        "value": "dark_stage",
        "label": {
          "zh-CN": "暗夜舞台",
          "zh-TW": "暗夜舞台",
          "en": "Dark Night Stage",
          "in": "Panggung Malam Kelam",
          "vi": "Sân khấu đêm tối"
        }
      },
      {
        "value": "cover_glow",
        "label": {
          "zh-CN": "封面氛围底",
          "zh-TW": "封面氛圍底",
          "en": "Cover ambient backdrop",
          "in": "Latar suasana sampul",
          "vi": "Nền quầng sáng ảnh bìa"
        }
      }
    ],
    "defaultValue": "pure_white"
  },
  {
    "key": "kickBounce",
    "label": {
      "zh-CN": "底鼓Q弹",
      "zh-TW": "底鼓Q彈",
      "en": "Bouncy Kick Drum",
      "in": "Drum Kick yang Elastis",
      "vi": "Trống kick nảy đàn hồi"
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
const STAGE_KEYS = ["styleMode","fontMode","flashSpeed","stackMode","bgMode","kickBounce","textSize","quality","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 633,
        blendMode: "multiply",
        strip2d: false,
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
