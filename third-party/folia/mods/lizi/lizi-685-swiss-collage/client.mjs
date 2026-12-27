// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-685-swiss-collage: LIZI 685 瑞士拼贴 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"瑞士拼贴","zh-TW":"瑞士拼貼","en":"Swiss Collage","in":"Kolase Swiss","vi":"Cắt Dán Thụy Sĩ"};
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
    "key": "camDyn",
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
    "type": "number",
    "min": 0,
    "max": 100,
    "step": 1,
    "defaultValue": 75
  },
  {
    "key": "beatImpulse",
    "label": {
      "zh-CN": "节拍冲量",
      "zh-TW": "節拍衝量",
      "en": "Beat impulse",
      "in": "Impuls ketukan",
      "vi": "Xung lượng phách"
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
    "defaultValue": 85
  },
  {
    "key": "coverMode",
    "label": {
      "zh-CN": "封面显示",
      "zh-TW": "封面顯示",
      "en": "Show cover",
      "in": "Tampilkan sampul",
      "vi": "Hiển thị ảnh bìa"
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
        "value": "show",
        "label": {
          "zh-CN": "显示",
          "zh-TW": "顯示",
          "en": "Show",
          "in": "Tampilkan",
          "vi": "Hiển thị"
        }
      },
      {
        "value": "palette-only",
        "label": {
          "zh-CN": "仅调色板",
          "zh-TW": "僅調色盤",
          "en": "Palette only",
          "in": "Hanya palet warna",
          "vi": "Chỉ bảng màu"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "layoutMode",
    "label": {
      "zh-CN": "排版版式",
      "zh-TW": "排版版式",
      "en": "Layout style",
      "in": "Gaya tata letak",
      "vi": "Kiểu bố cục"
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
        "value": "random",
        "label": {
          "zh-CN": "随机排版（默认）",
          "zh-TW": "隨機排版（預設）",
          "en": "Random layout (default)",
          "in": "Tata letak acak (bawaan)",
          "vi": "Bố cục ngẫu nhiên (mặc định)"
        }
      },
      {
        "value": "0",
        "label": {
          "zh-CN": "版式 1 · 左大横+右两格",
          "zh-TW": "版式 1 · 左大橫+右兩格",
          "en": "Layout 1 · Large Left Horizontal + Two Right Cells",
          "in": "Tata Letak 1 · Horizontal Besar Kiri + Dua Sel Kanan",
          "vi": "Bố cục 1 · Ô ngang lớn bên trái + hai ô bên phải"
        }
      },
      {
        "value": "1",
        "label": {
          "zh-CN": "版式 2 · 左通栏+右四格",
          "zh-TW": "版式 2 · 左通欄+右四格",
          "en": "Layout 2 · Full-Span Left + Four Right Cells",
          "in": "Tata Letak 2 · Rentang Penuh Kiri + Empat Sel Kanan",
          "vi": "Bố cục 2 · Trái toàn chiều + bốn ô bên phải"
        }
      },
      {
        "value": "2",
        "label": {
          "zh-CN": "版式 3 · 左横+右拼图",
          "zh-TW": "版式 3 · 左橫+右拼圖",
          "en": "Layout 3 · Left Horizontal + Right Collage",
          "in": "Tata Letak 3 · Horizontal Kiri + Kolase Kanan",
          "vi": "Bố cục 3 · Ô ngang bên trái + ghép hình bên phải"
        }
      },
      {
        "value": "3",
        "label": {
          "zh-CN": "版式 4 · 左方+右双柱",
          "zh-TW": "版式 4 · 左方+右雙柱",
          "en": "Layout 4 · Left Square + Two Right Columns",
          "in": "Tata Letak 4 · Persegi Kiri + Dua Kolom Kanan",
          "vi": "Bố cục 4 · Vuông bên trái + hai cột bên phải"
        }
      },
      {
        "value": "4",
        "label": {
          "zh-CN": "版式 5 · 左窄+右大横",
          "zh-TW": "版式 5 · 左窄+右大橫",
          "en": "Layout 5 · Narrow Left + Large Right Horizontal",
          "in": "Tata Letak 5 · Kiri Sempit + Horizontal Besar Kanan",
          "vi": "Bố cục 5 · Trái hẹp + ngang lớn bên phải"
        }
      },
      {
        "value": "5",
        "label": {
          "zh-CN": "版式 6 · 顶宽+右通栏",
          "zh-TW": "版式 6 · 頂寬+右通欄",
          "en": "Layout 6 · Wide Top + Right Full-Span",
          "in": "Tata Letak 6 · Atas Lebar + Rentang Penuh Kanan",
          "vi": "Bố cục 6 · Trên rộng + cột phải toàn chiều"
        }
      }
    ],
    "defaultValue": "random"
  },
  {
    "key": "layoutPaceUnit",
    "label": {
      "zh-CN": "换版方式",
      "zh-TW": "換版方式",
      "en": "Layout change mode",
      "in": "Mode pergantian tata letak",
      "vi": "Cách chuyển bố cục"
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
          "zh-CN": "按句换",
          "zh-TW": "按句換",
          "en": "Switch by Line",
          "in": "Ganti per Baris",
          "vi": "Đổi theo câu"
        }
      },
      {
        "value": "token",
        "label": {
          "zh-CN": "按词换",
          "zh-TW": "按詞換",
          "en": "Switch by Word",
          "in": "Ganti per Kata",
          "vi": "Đổi theo từ"
        }
      }
    ],
    "defaultValue": "line"
  },
  {
    "key": "layoutPaceCount",
    "label": {
      "zh-CN": "换版间隔（句/词）",
      "zh-TW": "換版間隔（句/詞）",
      "en": "Layout change interval (lines/words)",
      "in": "Interval pergantian tata letak (baris/kata)",
      "vi": "Khoảng cách chuyển bố cục (câu/từ)"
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
    "defaultValue": 1
  },
  {
    "key": "invert",
    "label": {
      "zh-CN": "浅色主题",
      "zh-TW": "淺色主題",
      "en": "Light theme",
      "in": "Tema terang",
      "vi": "Chủ đề sáng"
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
    "key": "beatFlash",
    "label": {
      "zh-CN": "鼓点反色",
      "zh-TW": "鼓點反色",
      "en": "Drum beat color inversion",
      "in": "Pembalikan warna pukulan drum",
      "vi": "Đảo màu theo nhịp trống"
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
    "defaultValue": false
  }
];
const STAGE_KEYS = ["camDyn","beatImpulse","coverMode","layoutMode","layoutPaceUnit","layoutPaceCount","invert","beatFlash","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 629,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
