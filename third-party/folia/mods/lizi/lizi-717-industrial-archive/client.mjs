// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-717-industrial-archive: LIZI 717 暗工业档案 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"暗工业档案","zh-TW":"暗工業檔案","en":"Dark Industrial Archive","in":"Arsip Industri Gelap","vi":"Hồ Sơ Công Nghiệp Tối"};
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
    "key": "plateMode",
    "label": {
      "zh-CN": "档案图版",
      "zh-TW": "檔案圖版",
      "en": "Archive Plate",
      "in": "Pelat Arsip",
      "vi": "Bản in lưu trữ"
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
          "zh-CN": "随句轮换",
          "zh-TW": "隨句輪換",
          "en": "Rotate per line",
          "in": "Bergiliran tiap baris",
          "vi": "Luân phiên theo dòng"
        }
      },
      {
        "value": "quad",
        "label": {
          "zh-CN": "每四句轮换",
          "zh-TW": "每四句輪換",
          "en": "Rotate every four lines",
          "in": "Bergiliran tiap empat baris",
          "vi": "Luân phiên mỗi bốn dòng"
        }
      },
      {
        "value": "0",
        "label": {
          "zh-CN": "锁定 Plate 01 (Vault)",
          "zh-TW": "鎖定 Plate 01 (Vault)",
          "en": "Lock Plate 01 (Vault)",
          "in": "Kunci Plate 01 (Vault)",
          "vi": "Khóa Plate 01 (Vault)"
        }
      },
      {
        "value": "1",
        "label": {
          "zh-CN": "锁定 Plate 02 (Turbine)",
          "zh-TW": "鎖定 Plate 02 (Turbine)",
          "en": "Lock Plate 02 (Turbine)",
          "in": "Kunci Plate 02 (Turbine)",
          "vi": "Khóa Plate 02 (Turbine)"
        }
      },
      {
        "value": "2",
        "label": {
          "zh-CN": "锁定 Plate 03 (Truss)",
          "zh-TW": "鎖定 Plate 03 (Truss)",
          "en": "Lock Plate 03 (Truss)",
          "in": "Kunci Plate 03 (Truss)",
          "vi": "Khóa Plate 03 (Truss)"
        }
      },
      {
        "value": "3",
        "label": {
          "zh-CN": "锁定 Plate 04 (Monolith)",
          "zh-TW": "鎖定 Plate 04 (Monolith)",
          "en": "Lock Plate 04 (Monolith)",
          "in": "Kunci Plate 04 (Monolith)",
          "vi": "Khóa Plate 04 (Monolith)"
        }
      }
    ],
    "defaultValue": "line"
  },
  {
    "key": "lyricSpace",
    "label": {
      "zh-CN": "歌词空间",
      "zh-TW": "歌詞空間",
      "en": "Lyric space",
      "in": "Ruang lirik",
      "vi": "Không gian lời ca"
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
        "value": "interlock",
        "label": {
          "zh-CN": "穿插架构",
          "zh-TW": "穿插架構",
          "en": "Interleaved Structure",
          "in": "Struktur Saling Menyela",
          "vi": "Cấu trúc xen kẽ"
        }
      },
      {
        "value": "orbit",
        "label": {
          "zh-CN": "环绕刻度",
          "zh-TW": "環繞刻度",
          "en": "Orbital scale",
          "in": "Skala orbit",
          "vi": "Thang chia quỹ đạo"
        }
      },
      {
        "value": "front",
        "label": {
          "zh-CN": "悬前碑阵",
          "zh-TW": "懸前碑陣",
          "en": "Floating Foreground Stele Array",
          "in": "Formasi prasasti melayang di depan",
          "vi": "Dãy bia đá lơ lửng phía trước"
        }
      }
    ],
    "defaultValue": "interlock"
  },
  {
    "key": "showReadout",
    "label": {
      "zh-CN": "左上角遥测读数",
      "zh-TW": "左上角遙測讀數",
      "en": "Top-Left Telemetry Readout",
      "in": "Pembacaan telemetri kiri atas",
      "vi": "Chỉ số đo từ xa góc trên bên trái"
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
    "key": "ditherDensity",
    "label": {
      "zh-CN": "抖动密度",
      "zh-TW": "抖動密度",
      "en": "Jitter Density",
      "in": "Kepadatan Getaran",
      "vi": "Mật độ rung"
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
    "max": 1.4,
    "step": 0.02,
    "defaultValue": 0.78
  },
  {
    "key": "rgbSmear",
    "label": {
      "zh-CN": "RGB 色散带",
      "zh-TW": "RGB 色散帶",
      "en": "RGB Dispersion Band",
      "in": "Pita dispersi RGB",
      "vi": "Dải tán sắc RGB"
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
    "max": 1.6,
    "step": 0.02,
    "defaultValue": 0.85
  },
  {
    "key": "byteTear",
    "label": {
      "zh-CN": "字节撕裂",
      "zh-TW": "位元組撕裂",
      "en": "Byte Tearing",
      "in": "Robekan byte",
      "vi": "Xé rách byte"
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
    "max": 1,
    "step": 0.02,
    "defaultValue": 0.24
  },
  {
    "key": "gridNoise",
    "label": {
      "zh-CN": "矩阵底噪",
      "zh-TW": "矩陣底噪",
      "en": "Matrix noise floor",
      "in": "Lantai noise matriks",
      "vi": "Nền nhiễu ma trận"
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
    "max": 1.4,
    "step": 0.02,
    "defaultValue": 0.68
  },
  {
    "key": "shake",
    "label": {
      "zh-CN": "鼓点信号脉冲",
      "zh-TW": "鼓點訊號脈衝",
      "en": "Drum beat signal pulse",
      "in": "Pulsa sinyal pukulan drum",
      "vi": "Xung tín hiệu nhịp trống"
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
  }
];
const STAGE_KEYS = ["plateMode","lyricSpace","showReadout","ditherDensity","rgbSmear","byteTear","gridNoise","shake","textSize","quality"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 641,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
