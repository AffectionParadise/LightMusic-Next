// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// lizi-680-fl-track-deck: LIZI 680 FL 音轨台 for Folium.
import STAGE_HTML from './stage.mjs';
import { registerLiziStage } from './bridge.mjs';

const LABEL = {"zh-CN":"FL 音轨台","zh-TW":"FL 音軌台","en":"FL Track Deck","in":"Dek Trek FL","vi":"Bàn Âm FL"};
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
    "key": "theme",
    "label": {
      "zh-CN": "配色主题",
      "zh-TW": "配色主題",
      "en": "Color theme",
      "in": "Tema warna",
      "vi": "Chủ đề màu"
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
          "zh-CN": "封面取色",
          "zh-TW": "封面取色",
          "en": "Cover color sampling",
          "in": "Ambil warna sampul",
          "vi": "Lấy màu ảnh bìa"
        }
      },
      {
        "value": "fl",
        "label": {
          "zh-CN": "经典炭绿",
          "zh-TW": "經典炭綠",
          "en": "Classic charcoal green",
          "in": "Hijau arang klasik",
          "vi": "Xanh than cổ điển"
        }
      },
      {
        "value": "custom",
        "label": {
          "zh-CN": "自定义",
          "zh-TW": "自訂",
          "en": "Custom",
          "in": "Kustom",
          "vi": "Tùy chỉnh"
        }
      }
    ],
    "defaultValue": "cover"
  },
  {
    "key": "vocalColor",
    "label": {
      "zh-CN": "人声轨颜色",
      "zh-TW": "人聲軌顏色",
      "en": "Vocal track color",
      "in": "Warna trek vokal",
      "vi": "Màu rãnh giọng hát"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "color",
    "defaultValue": "#ff9d3b"
  },
  {
    "key": "melodyColor",
    "label": {
      "zh-CN": "旋律轨颜色",
      "zh-TW": "旋律軌顏色",
      "en": "Melody Track Color",
      "in": "Warna trek melodi",
      "vi": "Màu track giai điệu"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "color",
    "defaultValue": "#34d399"
  },
  {
    "key": "scrollMode",
    "label": {
      "zh-CN": "滚动模式",
      "zh-TW": "捲動模式",
      "en": "Scroll mode",
      "in": "Mode gulir",
      "vi": "Chế độ cuộn"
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
        "value": "follow",
        "label": {
          "zh-CN": "跟随游标",
          "zh-TW": "跟隨游標",
          "en": "Follow cursor",
          "in": "Ikuti kursor dengan cermat",
          "vi": "Theo con trỏ"
        }
      },
      {
        "value": "page",
        "label": {
          "zh-CN": "按屏翻页",
          "zh-TW": "按螢幕翻頁",
          "en": "Page by Screen",
          "in": "Halaman per Layar",
          "vi": "Lật trang theo màn hình"
        }
      }
    ],
    "defaultValue": "follow"
  },
  {
    "key": "timeZoom",
    "label": {
      "zh-CN": "横向缩放",
      "zh-TW": "橫向縮放",
      "en": "Horizontal zoom",
      "in": "Zoom horizontal",
      "vi": "Thu phóng ngang"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.5,
    "max": 2.5,
    "step": 0.05,
    "defaultValue": 1
  },
  {
    "key": "showDock",
    "label": {
      "zh-CN": "底部字幕条",
      "zh-TW": "底部字幕條",
      "en": "Bottom Subtitle Bar",
      "in": "Bilah Subtitle di Bawah",
      "vi": "Thanh phụ đề phía dưới"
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
    "key": "lyricSize",
    "label": {
      "zh-CN": "监听字号",
      "zh-TW": "監聽字號",
      "en": "Monitor font size",
      "in": "Ukuran huruf monitor",
      "vi": "Cỡ chữ màn hình theo dõi"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.75,
    "max": 1.45,
    "step": 0.05,
    "defaultValue": 1
  },
  {
    "key": "waveGain",
    "label": {
      "zh-CN": "波条增益",
      "zh-TW": "波條增益",
      "en": "Wave Bar Gain",
      "in": "Penguatan Bilah Gelombang",
      "vi": "Độ khuếch đại thanh sóng"
    },
    "group": {
      "zh-CN": "舞台参数",
      "zh-TW": "舞台參數",
      "en": "Stage settings",
      "in": "Pengaturan panggung",
      "vi": "Cài đặt sân khấu"
    },
    "type": "number",
    "min": 0.6,
    "max": 1.8,
    "step": 0.1,
    "defaultValue": 1.1
  },
  {
    "key": "showGrid",
    "label": {
      "zh-CN": "小节网格",
      "zh-TW": "小節網格",
      "en": "Measure Grid",
      "in": "Grid birama",
      "vi": "Lưới ô nhịp"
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
    "key": "hud",
    "label": {
      "zh-CN": "顶栏歌名",
      "zh-TW": "頂欄歌名",
      "en": "Top Bar Song Title",
      "in": "Judul Lagu di Bilah Atas",
      "vi": "Tên bài hát trên thanh trên cùng"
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
      "zh-CN": "渲染画质",
      "zh-TW": "渲染畫質",
      "en": "Render Quality",
      "in": "Kualitas render",
      "vi": "Chất lượng render"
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
const STAGE_KEYS = ["theme","vocalColor","melodyColor","scrollMode","timeZoom","showDock","lyricSize","waveGain","showGrid","hud","quality","shake"];

export default function activate(folium) {
    registerLiziStage(folium, {
        id: 'stage',
        label: LABEL,
        order: 626,
        blendMode: "normal",
        html: STAGE_HTML,
        stageKeys: STAGE_KEYS,
        settings: SETTINGS,
    });
}
