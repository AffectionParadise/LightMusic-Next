// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-669-sent-ios26: LIZI 669 已发送 · iOS 26 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"已发送 · iOS 26","zh-TW":"已傳送 · iOS 26","en":"Sent · iOS 26","in":"Terkirim · iOS 26","vi":"Đã Gửi · iOS 26"};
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
    "key": "wallImg",
    "label": {
      "zh-CN": "自定义壁纸 (DIY)",
      "zh-TW": "自訂桌布 (DIY)",
      "en": "Custom Wallpaper (DIY)",
      "in": "Wallpaper kustom (DIY)",
      "vi": "Hình nền tùy chỉnh (DIY)"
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
    "key": "wallDim",
    "label": {
      "zh-CN": "壁纸暗化",
      "zh-TW": "桌布暗化",
      "en": "Wallpaper Darkening",
      "in": "Penggelapan Wallpaper",
      "vi": "Làm tối hình nền"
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
    "max": 0.5,
    "step": 0.04,
    "defaultValue": 0.04
  },
  {
    "key": "mode",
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
        "value": "auto",
        "label": {
          "zh-CN": "自动运镜",
          "zh-TW": "自動運鏡",
          "en": "Auto Camera Movement",
          "in": "Gerakan kamera otomatis",
          "vi": "Chuyển động máy quay tự động"
        }
      },
      {
        "value": "hold",
        "label": {
          "zh-CN": "固定视角",
          "zh-TW": "固定視角",
          "en": "Fixed view",
          "in": "Sudut pandang tetap",
          "vi": "Góc nhìn cố định"
        }
      },
      {
        "value": "free",
        "label": {
          "zh-CN": "自由视角",
          "zh-TW": "自由視角",
          "en": "Free Viewpoint",
          "in": "Sudut pandang bebas",
          "vi": "Góc nhìn tự do"
        }
      }
    ],
    "defaultValue": "auto"
  },
  {
    "key": "shot",
    "label": {
      "zh-CN": "固定在哪",
      "zh-TW": "固定在哪",
      "en": "Fixed position",
      "in": "Posisi tetap",
      "vi": "Cố định ở đâu"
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
        "value": "0",
        "label": {
          "zh-CN": "① 近景·偏左",
          "zh-TW": "① 近景·偏左",
          "en": "① Close Shot · Offset Left",
          "in": "① Bidikan Dekat · Agak ke Kiri",
          "vi": "① Cảnh gần · lệch trái"
        }
      },
      {
        "value": "1",
        "label": {
          "zh-CN": "② 近景·偏右",
          "zh-TW": "② 近景·偏右",
          "en": "② Close Shot · Offset Right",
          "in": "② Bidikan Dekat · Agak ke Kanan",
          "vi": "② Cảnh gần · lệch phải"
        }
      },
      {
        "value": "2",
        "label": {
          "zh-CN": "③ 中景·左倾",
          "zh-TW": "③ 中景·左傾",
          "en": "③ Medium Shot · Left Tilt",
          "in": "③ Bidikan Sedang · Miring ke Kiri",
          "vi": "③ Trung cảnh · nghiêng trái"
        }
      },
      {
        "value": "3",
        "label": {
          "zh-CN": "④ 特写",
          "zh-TW": "④ 特寫",
          "en": "④ Close-Up",
          "in": "④ Bidikan Rapat",
          "vi": "④ Cận cảnh đặc tả"
        }
      },
      {
        "value": "4",
        "label": {
          "zh-CN": "⑤ 仰拍",
          "zh-TW": "⑤ 仰拍",
          "en": "⑤ Low-Angle Shot",
          "in": "⑤ Pengambilan Sudut Rendah",
          "vi": "⑤ Chụp góc thấp"
        }
      },
      {
        "value": "5",
        "label": {
          "zh-CN": "⑥ 全景",
          "zh-TW": "⑥ 全景",
          "en": "⑥ Full Shot",
          "in": "⑥ Gambar Penuh",
          "vi": "⑥ Toàn cảnh"
        }
      },
      {
        "value": "6",
        "label": {
          "zh-CN": "⑦ 微距",
          "zh-TW": "⑦ 微距",
          "en": "⑦ Macro",
          "in": "⑦ Makro",
          "vi": "⑦ Macro"
        }
      },
      {
        "value": "7",
        "label": {
          "zh-CN": "⑧ 侧移",
          "zh-TW": "⑧ 側移",
          "en": "⑧ Lateral Shift",
          "in": "⑧ Geser Samping",
          "vi": "⑧ Dịch ngang"
        }
      }
    ],
    "defaultValue": "0"
  },
  {
    "key": "every",
    "label": {
      "zh-CN": "几句换一次镜",
      "zh-TW": "幾句換一次鏡",
      "en": "Lines per camera cut",
      "in": "Baris per potongan kamera",
      "vi": "Số câu mỗi lần chuyển máy quay"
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
        "value": "1",
        "label": {
          "zh-CN": "每句都换",
          "zh-TW": "每句都換",
          "en": "Change every line",
          "in": "Ganti setiap baris",
          "vi": "Đổi mỗi dòng"
        }
      },
      {
        "value": "2",
        "label": {
          "zh-CN": "2 句",
          "zh-TW": "2 句",
          "en": "2 Lines",
          "in": "2 Baris",
          "vi": "2 câu"
        }
      },
      {
        "value": "3",
        "label": {
          "zh-CN": "3 句",
          "zh-TW": "3 句",
          "en": "3 Lines",
          "in": "3 Baris",
          "vi": "3 câu"
        }
      },
      {
        "value": "4",
        "label": {
          "zh-CN": "4 句",
          "zh-TW": "4 句",
          "en": "4 Lines",
          "in": "4 Baris",
          "vi": "4 câu"
        }
      }
    ],
    "defaultValue": "1"
  },
  {
    "key": "meta",
    "label": {
      "zh-CN": "左侧歌曲信息",
      "zh-TW": "左側歌曲資訊",
      "en": "Left-Side Song Info",
      "in": "Info lagu sisi kiri",
      "vi": "Thông tin bài hát bên trái"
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
    "key": "bg",
    "label": {
      "zh-CN": "自定义背景",
      "zh-TW": "自訂背景",
      "en": "Custom Background",
      "in": "Latar belakang kustom",
      "vi": "Nền tùy chỉnh"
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
    "key": "scrim",
    "label": {
      "zh-CN": "壁纸暗化",
      "zh-TW": "桌布暗化",
      "en": "Wallpaper Darkening",
      "in": "Penggelapan Wallpaper",
      "vi": "Làm tối hình nền"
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
    "max": 0.9,
    "step": 0.05,
    "defaultValue": 0.45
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
const STAGE_KEYS = ["wallImg","wallDim","mode","shot","every","meta","bg","scrim","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 619,
        blendMode: "screen",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
