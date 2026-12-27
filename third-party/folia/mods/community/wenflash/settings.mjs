/**
 * 文闪设置表：从 Zilux2 的「文闪设置」面板（web/src/ui/wenflashSettingsPanel.ts）逐项移植。
 * key、取值、范围、步进、默认值都与 Zilux2 的 WenflashSettings 一致；
 * 「歌词显示」这一项对应 Zilux2 的 splitLyrics + mixedLyrics 两个字段，接入层会折算。
 * 本文件由 .tmp-wf/gen-settings.mjs 生成，改参数请同步改生成脚本。
 */
export const SETTINGS = [
    {
        "key": "layout",
        "type": "select",
        "label": {
            "zh-CN": "歌词显示",
            "zh-TW": "歌詞顯示",
            "en": "Lyric display",
            "in": "Tampilan lirik",
            "vi": "Hiển thị lời"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "options": [
            {
                "value": "whole",
                "label": {
                    "zh-CN": "整句",
                    "zh-TW": "整句",
                    "en": "Whole line",
                    "in": "Satu baris",
                    "vi": "Cả dòng"
                }
            },
            {
                "value": "split",
                "label": {
                    "zh-CN": "拆分短句",
                    "zh-TW": "拆分短句",
                    "en": "Split phrases",
                    "in": "Frasa terpisah",
                    "vi": "Tách cụm"
                }
            },
            {
                "value": "mixed",
                "label": {
                    "zh-CN": "混合",
                    "zh-TW": "混合",
                    "en": "Mixed",
                    "in": "Campuran",
                    "vi": "Hỗn hợp"
                }
            }
        ],
        "defaultValue": "mixed"
    },
    {
        "key": "entryStyle",
        "type": "select",
        "label": {
            "zh-CN": "入场动作",
            "zh-TW": "入場動作",
            "en": "Entrance motion",
            "in": "Gerak masuk",
            "vi": "Động tác vào"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "options": [
            {
                "value": "wenflash",
                "label": {
                    "zh-CN": "只用缩放",
                    "zh-TW": "只用縮放",
                    "en": "Scale only",
                    "in": "Hanya skala",
                    "vi": "Chỉ phóng"
                }
            },
            {
                "value": "overlap",
                "label": {
                    "zh-CN": "重合逐字",
                    "zh-TW": "重合逐字",
                    "en": "Overlap per glyph",
                    "in": "Tumpang per huruf",
                    "vi": "Chồng từng chữ"
                }
            },
            {
                "value": "both",
                "label": {
                    "zh-CN": "叠加两者",
                    "zh-TW": "疊加兩者",
                    "en": "Both",
                    "in": "Keduanya",
                    "vi": "Cả hai"
                }
            }
        ],
        "defaultValue": "both"
    },
    {
        "key": "order",
        "type": "select",
        "label": {
            "zh-CN": "出现顺序",
            "zh-TW": "出現順序",
            "en": "Appear order",
            "in": "Urutan muncul",
            "vi": "Thứ tự xuất hiện"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "options": [
            {
                "value": "time",
                "label": {
                    "zh-CN": "按歌词时间",
                    "zh-TW": "按歌詞時間",
                    "en": "By lyric time",
                    "in": "Menurut waktu lirik",
                    "vi": "Theo thời gian lời"
                }
            },
            {
                "value": "random",
                "label": {
                    "zh-CN": "短句随机",
                    "zh-TW": "短句隨機",
                    "en": "Random per phrase",
                    "in": "Acak per frasa",
                    "vi": "Ngẫu nhiên theo cụm"
                }
            },
            {
                "value": "all-random",
                "label": {
                    "zh-CN": "随机出现",
                    "zh-TW": "隨機出現",
                    "en": "Random",
                    "in": "Acak",
                    "vi": "Ngẫu nhiên"
                }
            }
        ],
        "defaultValue": "all-random"
    },
    {
        "key": "arrangement",
        "type": "select",
        "label": {
            "zh-CN": "文字排列",
            "zh-TW": "文字排列",
            "en": "Text layout",
            "in": "Tata letak teks",
            "vi": "Bố trí chữ"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "options": [
            {
                "value": "horizontal",
                "label": {
                    "zh-CN": "横向",
                    "zh-TW": "橫向",
                    "en": "Horizontal",
                    "in": "Horizontal",
                    "vi": "Ngang"
                }
            },
            {
                "value": "vertical",
                "label": {
                    "zh-CN": "竖排",
                    "zh-TW": "豎排",
                    "en": "Vertical",
                    "in": "Vertikal",
                    "vi": "Dọc"
                }
            },
            {
                "value": "mixed",
                "label": {
                    "zh-CN": "横竖混合",
                    "zh-TW": "橫豎混合",
                    "en": "Mixed",
                    "in": "Campuran",
                    "vi": "Ngang dọc"
                }
            },
            {
                "value": "graphic",
                "label": {
                    "zh-CN": "图形",
                    "zh-TW": "圖形",
                    "en": "Graphic",
                    "in": "Grafis",
                    "vi": "Hình"
                }
            }
        ],
        "defaultValue": "mixed"
    },
    {
        "key": "linePlacement",
        "type": "select",
        "label": {
            "zh-CN": "下一句位置",
            "zh-TW": "下一句位置",
            "en": "Next line position",
            "in": "Posisi baris berikutnya",
            "vi": "Vị trí dòng sau"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "options": [
            {
                "value": "follow",
                "label": {
                    "zh-CN": "链式向下",
                    "zh-TW": "鏈式向下",
                    "en": "Chained down",
                    "in": "Berantai ke bawah",
                    "vi": "Nối xuống"
                }
            },
            {
                "value": "direction",
                "label": {
                    "zh-CN": "方向链",
                    "zh-TW": "方向鏈",
                    "en": "Direction chain",
                    "in": "Rantai arah",
                    "vi": "Chuỗi hướng"
                }
            },
            {
                "value": "random",
                "label": {
                    "zh-CN": "画面随机",
                    "zh-TW": "畫面隨機",
                    "en": "Random on canvas",
                    "in": "Acak di kanvas",
                    "vi": "Ngẫu nhiên trên khung"
                }
            }
        ],
        "defaultValue": "follow"
    },
    {
        "key": "lineDirection",
        "type": "select",
        "label": {
            "zh-CN": "接续方向",
            "zh-TW": "接續方向",
            "en": "Continue direction",
            "in": "Arah lanjut",
            "vi": "Hướng tiếp"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "options": [
            {
                "value": "south",
                "label": {
                    "zh-CN": "向下 ↓",
                    "zh-TW": "向下 ↓",
                    "en": "Down ↓",
                    "in": "Bawah ↓",
                    "vi": "Xuống ↓"
                }
            },
            {
                "value": "southeast",
                "label": {
                    "zh-CN": "右下 ↘",
                    "zh-TW": "右下 ↘",
                    "en": "Down-right ↘",
                    "in": "Kanan bawah ↘",
                    "vi": "Xuống phải ↘"
                }
            },
            {
                "value": "east",
                "label": {
                    "zh-CN": "向右 →",
                    "zh-TW": "向右 →",
                    "en": "Right →",
                    "in": "Kanan →",
                    "vi": "Sang phải →"
                }
            },
            {
                "value": "northeast",
                "label": {
                    "zh-CN": "右上 ↗",
                    "zh-TW": "右上 ↗",
                    "en": "Up-right ↗",
                    "in": "Kanan atas ↗",
                    "vi": "Lên phải ↗"
                }
            },
            {
                "value": "north",
                "label": {
                    "zh-CN": "向上 ↑",
                    "zh-TW": "向上 ↑",
                    "en": "Up ↑",
                    "in": "Atas ↑",
                    "vi": "Lên ↑"
                }
            },
            {
                "value": "northwest",
                "label": {
                    "zh-CN": "左上 ↖",
                    "zh-TW": "左上 ↖",
                    "en": "Up-left ↖",
                    "in": "Kiri atas ↖",
                    "vi": "Lên trái ↖"
                }
            },
            {
                "value": "west",
                "label": {
                    "zh-CN": "向左 ←",
                    "zh-TW": "向左 ←",
                    "en": "Left ←",
                    "in": "Kiri ←",
                    "vi": "Sang trái ←"
                }
            },
            {
                "value": "southwest",
                "label": {
                    "zh-CN": "左下 ↙",
                    "zh-TW": "左下 ↙",
                    "en": "Down-left ↙",
                    "in": "Kiri bawah ↙",
                    "vi": "Xuống trái ↙"
                }
            }
        ],
        "defaultValue": "northeast"
    },
    {
        "key": "lineDirectionMode",
        "type": "select",
        "label": {
            "zh-CN": "方向变化",
            "zh-TW": "方向變化",
            "en": "Direction change",
            "in": "Perubahan arah",
            "vi": "Đổi hướng"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "options": [
            {
                "value": "fixed",
                "label": {
                    "zh-CN": "固定",
                    "zh-TW": "固定",
                    "en": "Fixed",
                    "in": "Tetap",
                    "vi": "Cố định"
                }
            },
            {
                "value": "rotate",
                "label": {
                    "zh-CN": "每句轮转",
                    "zh-TW": "每句輪轉",
                    "en": "Rotate per line",
                    "in": "Bergilir per baris",
                    "vi": "Xoay mỗi dòng"
                }
            },
            {
                "value": "random",
                "label": {
                    "zh-CN": "每句随机",
                    "zh-TW": "每句隨機",
                    "en": "Random per line",
                    "in": "Acak per baris",
                    "vi": "Ngẫu nhiên mỗi dòng"
                }
            }
        ],
        "defaultValue": "random"
    },
    {
        "key": "graphicShape",
        "type": "select",
        "label": {
            "zh-CN": "图形轨迹",
            "zh-TW": "圖形軌跡",
            "en": "Graphic path",
            "in": "Jalur grafis",
            "vi": "Đường hình"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "options": [
            {
                "value": "ring",
                "label": {
                    "zh-CN": "环形",
                    "zh-TW": "環形",
                    "en": "Ring",
                    "in": "Cincin",
                    "vi": "Vòng"
                }
            },
            {
                "value": "wave",
                "label": {
                    "zh-CN": "波浪",
                    "zh-TW": "波浪",
                    "en": "Wave",
                    "in": "Gelombang",
                    "vi": "Sóng"
                }
            },
            {
                "value": "burst",
                "label": {
                    "zh-CN": "放射",
                    "zh-TW": "放射",
                    "en": "Radial",
                    "in": "Radial",
                    "vi": "Toả"
                }
            }
        ],
        "defaultValue": "ring"
    },
    {
        "key": "sizeMin",
        "type": "number",
        "label": {
            "zh-CN": "起始倍率下限",
            "zh-TW": "起始倍率下限",
            "en": "Start scale min",
            "in": "Skala awal min",
            "vi": "Tỉ lệ đầu tối thiểu"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "min": 1,
        "max": 3,
        "step": 0.05,
        "defaultValue": 1
    },
    {
        "key": "sizeMax",
        "type": "number",
        "label": {
            "zh-CN": "起始倍率上限",
            "zh-TW": "起始倍率上限",
            "en": "Start scale max",
            "in": "Skala awal maks",
            "vi": "Tỉ lệ đầu tối đa"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "min": 1,
        "max": 3,
        "step": 0.05,
        "defaultValue": 3
    },
    {
        "key": "phraseSize",
        "type": "number",
        "label": {
            "zh-CN": "拆分粒度",
            "zh-TW": "拆分粒度",
            "en": "Split granularity",
            "in": "Granularitas pecahan",
            "vi": "Mức chia"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "min": 1,
        "max": 8,
        "step": 1,
        "defaultValue": 3,
        "description": {
            "zh-CN": "中日泰等无空格文字按字计；英文、韩文、阿拉伯文等按词计；1 最碎，8 接近长句。",
            "zh-TW": "中日泰等無空格文字按字計；英文、韓文、阿拉伯文等按詞計；1 最碎，8 接近長句。",
            "en": "Scripts without spaces (Chinese, Japanese, Thai) count glyphs; English, Korean, Arabic count words. 1 is the most fragmented, 8 is close to a whole line.",
            "in": "Scripts without spaces (Chinese, Japanese, Thai) count glyphs; English, Korean, Arabic count words. 1 is the most fragmented, 8 is close to a whole line.",
            "vi": "Scripts without spaces (Chinese, Japanese, Thai) count glyphs; English, Korean, Arabic count words. 1 is the most fragmented, 8 is close to a whole line."
        }
    },
    {
        "key": "entryDelay",
        "type": "number",
        "label": {
            "zh-CN": "入场延后",
            "zh-TW": "入場延後",
            "en": "Entrance delay",
            "in": "Tunda masuk",
            "vi": "Trễ khi vào"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "min": 0,
        "max": 1.5,
        "step": 0.05,
        "defaultValue": 0.1,
        "description": {
            "zh-CN": "字形出现后先等这么久，再开始放大收束；默认 0.30s，正好接在入场闪烁之后。",
            "zh-TW": "字形出現後先等這麼久，再開始放大收束；預設 0.30s，正好接在入場閃爍之後。",
            "en": "Wait this long after a glyph appears before the zoom settles; 0.30s by default, right after the entrance flash.",
            "in": "Wait this long after a glyph appears before the zoom settles; 0.30s by default, right after the entrance flash.",
            "vi": "Wait this long after a glyph appears before the zoom settles; 0.30s by default, right after the entrance flash."
        }
    },
    {
        "key": "entryZoom",
        "type": "number",
        "label": {
            "zh-CN": "收束时长",
            "zh-TW": "收束時長",
            "en": "Settle length",
            "in": "Durasi rapat",
            "vi": "Thời lượng gom"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "min": 0.2,
        "max": 3,
        "step": 0.05,
        "defaultValue": 1,
        "description": {
            "zh-CN": "从起始倍率收到 1 倍所用的时间；越长越容易看清这段动画。",
            "zh-TW": "從起始倍率收到 1 倍所用的時間；越長越容易看清這段動畫。",
            "en": "How long the start scale takes to settle to 1×; longer makes the motion easier to read.",
            "in": "How long the start scale takes to settle to 1×; longer makes the motion easier to read.",
            "vi": "How long the start scale takes to settle to 1×; longer makes the motion easier to read."
        }
    },
    {
        "key": "entryRotation",
        "type": "number",
        "label": {
            "zh-CN": "入场随机角度",
            "zh-TW": "入場隨機角度",
            "en": "Entrance random angle",
            "in": "Sudut acak masuk",
            "vi": "Góc ngẫu nhiên khi vào"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "min": 0,
        "max": 360,
        "step": 1,
        "defaultValue": 223,
        "description": {
            "zh-CN": "每个字在原有入场角上再随机偏转这么多（左右各一半），落位时转正；0° 关闭。",
            "zh-TW": "每個字在原有入場角上再隨機偏轉這麼多（左右各一半），落位時轉正；0° 關閉。",
            "en": "Each glyph gets this much extra random rotation on top of its entrance angle (half each way) and straightens on landing; 0° turns it off.",
            "in": "Each glyph gets this much extra random rotation on top of its entrance angle (half each way) and straightens on landing; 0° turns it off.",
            "vi": "Each glyph gets this much extra random rotation on top of its entrance angle (half each way) and straightens on landing; 0° turns it off."
        }
    },
    {
        "key": "lineRotation",
        "type": "number",
        "label": {
            "zh-CN": "整句随机角度",
            "zh-TW": "整句隨機角度",
            "en": "Line random angle",
            "in": "Sudut acak baris",
            "vi": "Góc ngẫu nhiên dòng"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "min": 0,
        "max": 360,
        "step": 1,
        "defaultValue": 78,
        "description": {
            "zh-CN": "每一整句额外随机倾斜一个角度，同一句所有字共用；落位时转正，镜头会反向抵消这句的倾斜；0° 关闭。",
            "zh-TW": "每一整句額外隨機傾斜一個角度，同一句所有字共用；落位時轉正，鏡頭會反向抵消這句的傾斜；0° 關閉。",
            "en": "Each line tilts by one extra random angle shared by all its glyphs; it straightens on landing and the camera counter-rotates; 0° turns it off.",
            "in": "Each line tilts by one extra random angle shared by all its glyphs; it straightens on landing and the camera counter-rotates; 0° turns it off.",
            "vi": "Each line tilts by one extra random angle shared by all its glyphs; it straightens on landing and the camera counter-rotates; 0° turns it off."
        }
    },
    {
        "key": "entryBlurChance",
        "type": "number",
        "label": {
            "zh-CN": "入场模糊概率",
            "zh-TW": "入場模糊機率",
            "en": "Entrance blur chance",
            "in": "Peluang buram masuk",
            "vi": "Xác suất nhoè khi vào"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 50,
        "description": {
            "zh-CN": "每个字独立掷骰；0% 关闭，所有字都清晰入场。",
            "zh-TW": "每個字獨立擲骰；0% 關閉，所有字都清晰入場。",
            "en": "Rolled per glyph; 0% turns it off and every glyph enters crisp.",
            "in": "Rolled per glyph; 0% turns it off and every glyph enters crisp.",
            "vi": "Rolled per glyph; 0% turns it off and every glyph enters crisp."
        }
    },
    {
        "key": "entryBlurAmount",
        "type": "number",
        "label": {
            "zh-CN": "入场模糊强度",
            "zh-TW": "入場模糊強度",
            "en": "Entrance blur strength",
            "in": "Kekuatan buram masuk",
            "vi": "Độ nhoè khi vào"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "min": 0,
        "max": 200,
        "step": 1,
        "defaultValue": 146,
        "description": {
            "zh-CN": "100% 为原有湿墨底模糊上再加一档；越高越虚，模糊从字出现开始收敛到清晰。",
            "zh-TW": "100% 為原有溼墨底模糊上再加一檔；越高越虛，模糊從字出現開始收斂到清晰。",
            "en": "100% adds one more step on top of the wet-ink blur; higher is softer, and the blur settles to sharp from the moment the glyph appears.",
            "in": "100% adds one more step on top of the wet-ink blur; higher is softer, and the blur settles to sharp from the moment the glyph appears.",
            "vi": "100% adds one more step on top of the wet-ink blur; higher is softer, and the blur settles to sharp from the moment the glyph appears."
        }
    },
    {
        "key": "entryBlurDuration",
        "type": "number",
        "label": {
            "zh-CN": "入场模糊时长",
            "zh-TW": "入場模糊時長",
            "en": "Entrance blur length",
            "in": "Durasi buram masuk",
            "vi": "Thời lượng nhoè khi vào"
        },
        "group": {
            "zh-CN": "文字入场",
            "zh-TW": "文字入場",
            "en": "Text entrance",
            "in": "Masuknya teks",
            "vi": "Chữ xuất hiện"
        },
        "min": 0.1,
        "max": 1.2,
        "step": 0.05,
        "defaultValue": 0.6,
        "description": {
            "zh-CN": "每个字在这个基准附近随机取时长；越长，模糊停留越久。",
            "zh-TW": "每個字在這個基準附近隨機取時長；越長，模糊停留越久。",
            "en": "Each glyph takes a length around this base; longer keeps the blur for longer.",
            "in": "Each glyph takes a length around this base; longer keeps the blur for longer.",
            "vi": "Each glyph takes a length around this base; longer keeps the blur for longer."
        }
    },
    {
        "key": "textColorMode",
        "type": "select",
        "label": {
            "zh-CN": "颜色来源",
            "zh-TW": "顏色來源",
            "en": "Colour source",
            "in": "Sumber warna",
            "vi": "Nguồn màu"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "options": [
            {
                "value": "cover",
                "label": {
                    "zh-CN": "跟随封面",
                    "zh-TW": "跟隨封面",
                    "en": "Follow cover",
                    "in": "Ikuti sampul",
                    "vi": "Theo ảnh bìa"
                }
            },
            {
                "value": "custom",
                "label": {
                    "zh-CN": "自定义",
                    "zh-TW": "自訂",
                    "en": "Custom",
                    "in": "Khusus",
                    "vi": "Tuỳ chỉnh"
                }
            },
            {
                "value": "complement",
                "label": {
                    "zh-CN": "互补色",
                    "zh-TW": "互補色",
                    "en": "Complement",
                    "in": "Komplementer",
                    "vi": "Bổ sung"
                }
            },
            {
                "value": "invert",
                "label": {
                    "zh-CN": "背景反色",
                    "zh-TW": "背景反色",
                    "en": "Invert backdrop",
                    "in": "Inversi latar",
                    "vi": "Đảo nền"
                }
            }
        ],
        "defaultValue": "cover"
    },
    {
        "key": "textColor",
        "type": "color",
        "label": {
            "zh-CN": "自定义文字颜色",
            "zh-TW": "自訂文字顏色",
            "en": "Custom text colour",
            "in": "Warna teks khusus",
            "vi": "Màu chữ tuỳ chỉnh"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "defaultValue": "#000000"
    },
    {
        "key": "invertFlash",
        "type": "boolean",
        "label": {
            "zh-CN": "反色闪烁",
            "zh-TW": "反色閃爍",
            "en": "Invert flash",
            "in": "Kilat inversi",
            "vi": "Nháy đảo màu"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "defaultValue": true
    },
    {
        "key": "invertKeyword",
        "type": "boolean",
        "label": {
            "zh-CN": "重点词触发",
            "zh-TW": "重點詞觸發",
            "en": "Tripped by keywords",
            "in": "Dipicu kata kunci",
            "vi": "Kích hoạt bởi từ khoá"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "defaultValue": true
    },
    {
        "key": "invertDark",
        "type": "color",
        "label": {
            "zh-CN": "反色深色",
            "zh-TW": "反色深色",
            "en": "Inverted dark",
            "in": "Inversi gelap",
            "vi": "Đảo màu tối"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "defaultValue": "#000000"
    },
    {
        "key": "invertLight",
        "type": "color",
        "label": {
            "zh-CN": "反色浅色",
            "zh-TW": "反色淺色",
            "en": "Inverted light",
            "in": "Inversi terang",
            "vi": "Đảo màu sáng"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "defaultValue": "#ffffff"
    },
    {
        "key": "textColorChance",
        "type": "number",
        "label": {
            "zh-CN": "异色概率",
            "zh-TW": "異色機率",
            "en": "Odd-colour chance",
            "in": "Peluang warna lain",
            "vi": "Xác suất khác màu"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 52,
        "description": {
            "zh-CN": "按整句普通字数量抽取；抽中的字从下面的异色色盘取色，重点词颜色不变。",
            "zh-TW": "按整句普通字數量抽取；抽中的字從下面的異色色盤取色，重點詞顏色不變。",
            "en": "Drawn against the plain glyph count of the line; picked glyphs take a colour from the odd-colour palette below, keywords keep theirs.",
            "in": "Drawn against the plain glyph count of the line; picked glyphs take a colour from the odd-colour palette below, keywords keep theirs.",
            "vi": "Drawn against the plain glyph count of the line; picked glyphs take a colour from the odd-colour palette below, keywords keep theirs."
        }
    },
    {
        "key": "textColorCount",
        "type": "number",
        "label": {
            "zh-CN": "异色数量",
            "zh-TW": "異色數量",
            "en": "Odd-colour count",
            "in": "Jumlah warna lain",
            "vi": "Số chữ khác màu"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "min": 2,
        "max": 32,
        "step": 1,
        "defaultValue": 10,
        "description": {
            "zh-CN": "色盘沿色环铺开，抽中的字尽量分散取色；数量越多，同一句里的颜色越丰富。",
            "zh-TW": "色盤沿色環鋪開，抽中的字儘量分散取色；數量越多，同一句裡的顏色越豐富。",
            "en": "The palette spreads around the hue wheel and picked glyphs take colours as far apart as possible; more picks means richer colour in one line.",
            "in": "The palette spreads around the hue wheel and picked glyphs take colours as far apart as possible; more picks means richer colour in one line.",
            "vi": "The palette spreads around the hue wheel and picked glyphs take colours as far apart as possible; more picks means richer colour in one line."
        }
    },
    {
        "key": "invertEveryMin",
        "type": "number",
        "label": {
            "zh-CN": "最短间隔",
            "zh-TW": "最短間隔",
            "en": "Shortest gap",
            "in": "Jeda terpendek",
            "vi": "Khoảng ngắn nhất"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "min": 1,
        "max": 12,
        "step": 1,
        "defaultValue": 3,
        "description": {
            "zh-CN": "每隔这么多句至少触发一次反色闪烁；和最长间隔一起随机。",
            "zh-TW": "每隔這麼多句至少觸發一次反色閃爍；和最長間隔一起隨機。",
            "en": "Force an invert flash at least once every this many lines; randomised together with the longest gap.",
            "in": "Force an invert flash at least once every this many lines; randomised together with the longest gap.",
            "vi": "Force an invert flash at least once every this many lines; randomised together with the longest gap."
        }
    },
    {
        "key": "invertEveryMax",
        "type": "number",
        "label": {
            "zh-CN": "最长间隔",
            "zh-TW": "最長間隔",
            "en": "Longest gap",
            "in": "Jeda terpanjang",
            "vi": "Khoảng dài nhất"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "min": 1,
        "max": 12,
        "step": 1,
        "defaultValue": 6,
        "description": {
            "zh-CN": "实际间隔在这个范围内按句种子随机取；不会小于最短间隔。",
            "zh-TW": "實際間隔在這個範圍內按句種子隨機取；不會小於最短間隔。",
            "en": "The actual gap is drawn within this range from the line seed; never shorter than the shortest gap.",
            "in": "The actual gap is drawn within this range from the line seed; never shorter than the shortest gap.",
            "vi": "The actual gap is drawn within this range from the line seed; never shorter than the shortest gap."
        }
    },
    {
        "key": "invertFlashCount",
        "type": "number",
        "label": {
            "zh-CN": "闪烁次数",
            "zh-TW": "閃爍次數",
            "en": "Flash count",
            "in": "Jumlah kilat",
            "vi": "Số lần nháy"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "min": 1,
        "max": 8,
        "step": 1,
        "defaultValue": 2,
        "description": {
            "zh-CN": "每次反色翻转时闪几下；独立于文字入退场闪烁。",
            "zh-TW": "每次反色翻轉時閃幾下；獨立於文字入退場閃爍。",
            "en": "How many blinks per inversion; independent of the entrance/exit flash.",
            "in": "How many blinks per inversion; independent of the entrance/exit flash.",
            "vi": "How many blinks per inversion; independent of the entrance/exit flash."
        }
    },
    {
        "key": "invertFlashWindow",
        "type": "number",
        "label": {
            "zh-CN": "闪烁时长",
            "zh-TW": "閃爍時長",
            "en": "Flash length",
            "in": "Durasi kilat",
            "vi": "Thời lượng nháy"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "min": 0.05,
        "max": 2,
        "step": 0.05,
        "defaultValue": 0.2,
        "description": {
            "zh-CN": "整段反色翻转闪烁持续多久；越长越慢。",
            "zh-TW": "整段反色翻轉閃爍持續多久；越長越慢。",
            "en": "How long the whole inversion flash lasts; longer is slower.",
            "in": "How long the whole inversion flash lasts; longer is slower.",
            "vi": "How long the whole inversion flash lasts; longer is slower."
        }
    },
    {
        "key": "invertFlashDark",
        "type": "number",
        "label": {
            "zh-CN": "暗拍占比",
            "zh-TW": "暗拍佔比",
            "en": "Off-beat share",
            "in": "Porsi luar ketukan",
            "vi": "Tỉ lệ ngoài nhịp"
        },
        "group": {
            "zh-CN": "歌词颜色",
            "zh-TW": "歌詞顏色",
            "en": "Lyric colour",
            "in": "Warna lirik",
            "vi": "Màu lời"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 45,
        "description": {
            "zh-CN": "每次闪烁里停在旧状态的比例；越高越偏暗，越低越偏亮。",
            "zh-TW": "每次閃爍裡停在舊狀態的比例；越高越偏暗，越低越偏亮。",
            "en": "Share of each blink spent in the old state; higher reads darker, lower reads brighter.",
            "in": "Share of each blink spent in the old state; higher reads darker, lower reads brighter.",
            "vi": "Share of each blink spent in the old state; higher reads darker, lower reads brighter."
        }
    },
    {
        "key": "ghostLayers",
        "type": "number",
        "label": {
            "zh-CN": "色版层数",
            "zh-TW": "色版層數",
            "en": "Plate layers",
            "in": "Lapisan lempeng",
            "vi": "Số lớp bản màu"
        },
        "group": {
            "zh-CN": "层叠色版",
            "zh-TW": "層疊色版",
            "en": "Layered plates",
            "in": "Lempeng berlapis",
            "vi": "Bản màu xếp lớp"
        },
        "min": 0,
        "max": 4,
        "step": 1,
        "defaultValue": 4,
        "description": {
            "zh-CN": "每个字后方预置几张错位色版；0 层只保留原来的单层阴影。",
            "zh-TW": "每個字後方預置幾張錯位色版；0 層只保留原來的單層陰影。",
            "en": "How many offset plates sit behind each glyph; 0 keeps the single original shadow.",
            "in": "How many offset plates sit behind each glyph; 0 keeps the single original shadow.",
            "vi": "How many offset plates sit behind each glyph; 0 keeps the single original shadow."
        }
    },
    {
        "key": "ghostOffset",
        "type": "number",
        "label": {
            "zh-CN": "色版错位",
            "zh-TW": "色版錯位",
            "en": "Plate offset",
            "in": "Geser lempeng",
            "vi": "Lệch bản màu"
        },
        "group": {
            "zh-CN": "层叠色版",
            "zh-TW": "層疊色版",
            "en": "Layered plates",
            "in": "Lempeng berlapis",
            "vi": "Bản màu xếp lớp"
        },
        "min": 0,
        "max": 40,
        "step": 1,
        "defaultValue": 9,
        "description": {
            "zh-CN": "每往后一层，色版沿右下方向多错开这么多像素。",
            "zh-TW": "每往後一層，色版沿右下方向多錯開這麼多畫素。",
            "en": "Each further plate shifts this many pixels down-right.",
            "in": "Each further plate shifts this many pixels down-right.",
            "vi": "Each further plate shifts this many pixels down-right."
        }
    },
    {
        "key": "ghostAlpha",
        "type": "number",
        "label": {
            "zh-CN": "色版浓度",
            "zh-TW": "色版濃度",
            "en": "Plate density",
            "in": "Kepadatan lempeng",
            "vi": "Độ đậm bản màu"
        },
        "group": {
            "zh-CN": "层叠色版",
            "zh-TW": "層疊色版",
            "en": "Layered plates",
            "in": "Lempeng berlapis",
            "vi": "Bản màu xếp lớp"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 26,
        "description": {
            "zh-CN": "每层色版的透明度；越往后越淡，随文字一起入场、闪烁和退场。",
            "zh-TW": "每層色版的透明度；越往後越淡，隨文字一起入場、閃爍和退場。",
            "en": "Opacity of each plate; further plates fade out, and they enter, flash and exit with the text.",
            "in": "Opacity of each plate; further plates fade out, and they enter, flash and exit with the text.",
            "vi": "Opacity of each plate; further plates fade out, and they enter, flash and exit with the text."
        }
    },
    {
        "key": "glyphDecor",
        "type": "boolean",
        "label": {
            "zh-CN": "装饰开关",
            "zh-TW": "裝飾開關",
            "en": "Decor switch",
            "in": "Sakelar dekorasi",
            "vi": "Công tắc trang trí"
        },
        "group": {
            "zh-CN": "字形装饰",
            "zh-TW": "字形裝飾",
            "en": "Glyph decor",
            "in": "Dekorasi huruf",
            "vi": "Trang trí con chữ"
        },
        "defaultValue": true
    },
    {
        "key": "glyphDecorStyle",
        "type": "select",
        "label": {
            "zh-CN": "装饰样式",
            "zh-TW": "裝飾樣式",
            "en": "Decor style",
            "in": "Gaya dekorasi",
            "vi": "Kiểu trang trí"
        },
        "group": {
            "zh-CN": "字形装饰",
            "zh-TW": "字形裝飾",
            "en": "Glyph decor",
            "in": "Dekorasi huruf",
            "vi": "Trang trí con chữ"
        },
        "options": [
            {
                "value": "random",
                "label": {
                    "zh-CN": "随机",
                    "zh-TW": "隨機",
                    "en": "Random",
                    "in": "Acak",
                    "vi": "Ngẫu nhiên"
                }
            },
            {
                "value": "sparkle",
                "label": {
                    "zh-CN": "星芒",
                    "zh-TW": "星芒",
                    "en": "Sparkle",
                    "in": "Kilau",
                    "vi": "Lấp lánh"
                }
            },
            {
                "value": "bracket",
                "label": {
                    "zh-CN": "角标",
                    "zh-TW": "角標",
                    "en": "Corners",
                    "in": "Sudut",
                    "vi": "Góc"
                }
            },
            {
                "value": "orbit",
                "label": {
                    "zh-CN": "环绕",
                    "zh-TW": "環繞",
                    "en": "Orbit",
                    "in": "Mengorbit",
                    "vi": "Quanh co"
                }
            },
            {
                "value": "dash",
                "label": {
                    "zh-CN": "划线",
                    "zh-TW": "劃線",
                    "en": "Underline",
                    "in": "Garis bawah",
                    "vi": "Gạch chân"
                }
            }
        ],
        "defaultValue": "random"
    },
    {
        "key": "glyphDecorChance",
        "type": "number",
        "label": {
            "zh-CN": "出现概率",
            "zh-TW": "出現機率",
            "en": "Appear chance",
            "in": "Peluang muncul",
            "vi": "Xác suất xuất hiện"
        },
        "group": {
            "zh-CN": "字形装饰",
            "zh-TW": "字形裝飾",
            "en": "Glyph decor",
            "in": "Dekorasi huruf",
            "vi": "Trang trí con chữ"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 35,
        "description": {
            "zh-CN": "每个字独立抽取；只会有一部分字带装饰，不会整句每个字都加。",
            "zh-TW": "每個字獨立抽取；只會有一部分字帶裝飾，不會整句每個字都加。",
            "en": "Rolled per glyph; only some glyphs get decor, never the whole line.",
            "in": "Rolled per glyph; only some glyphs get decor, never the whole line.",
            "vi": "Rolled per glyph; only some glyphs get decor, never the whole line."
        }
    },
    {
        "key": "glyphDecorSize",
        "type": "number",
        "label": {
            "zh-CN": "装饰大小",
            "zh-TW": "裝飾大小",
            "en": "Decor size",
            "in": "Ukuran dekorasi",
            "vi": "Cỡ trang trí"
        },
        "group": {
            "zh-CN": "字形装饰",
            "zh-TW": "字形裝飾",
            "en": "Glyph decor",
            "in": "Dekorasi huruf",
            "vi": "Trang trí con chữ"
        },
        "min": 30,
        "max": 220,
        "step": 1,
        "defaultValue": 130,
        "description": {
            "zh-CN": "相对字号的大小。",
            "zh-TW": "相對字號的大小。",
            "en": "Size relative to the font.",
            "in": "Size relative to the font.",
            "vi": "Size relative to the font."
        }
    },
    {
        "key": "glyphDecorSpeed",
        "type": "number",
        "label": {
            "zh-CN": "动画速度",
            "zh-TW": "動畫速度",
            "en": "Animation speed",
            "in": "Kecepatan animasi",
            "vi": "Tốc độ hoạt ảnh"
        },
        "group": {
            "zh-CN": "字形装饰",
            "zh-TW": "字形裝飾",
            "en": "Glyph decor",
            "in": "Dekorasi huruf",
            "vi": "Trang trí con chữ"
        },
        "min": 20,
        "max": 200,
        "step": 1,
        "defaultValue": 124,
        "description": {
            "zh-CN": "星芒旋转、环绕墨点和划线呼吸的速度。",
            "zh-TW": "星芒旋轉、環繞墨點和劃線呼吸的速度。",
            "en": "Speed of the sparkle spin, orbiting dots and underline breathing.",
            "in": "Speed of the sparkle spin, orbiting dots and underline breathing.",
            "vi": "Speed of the sparkle spin, orbiting dots and underline breathing."
        }
    },
    {
        "key": "kineticDecor",
        "type": "boolean",
        "label": {
            "zh-CN": "跟随图形",
            "zh-TW": "跟隨圖形",
            "en": "Follow the graphic",
            "in": "Ikuti grafis",
            "vi": "Theo hình"
        },
        "group": {
            "zh-CN": "动态图示",
            "zh-TW": "動態圖示",
            "en": "Kinetic marks",
            "in": "Tanda kinetik",
            "vi": "Dấu động"
        },
        "defaultValue": true
    },
    {
        "key": "kineticChance",
        "type": "number",
        "label": {
            "zh-CN": "出现概率",
            "zh-TW": "出現機率",
            "en": "Appear chance",
            "in": "Peluang muncul",
            "vi": "Xác suất xuất hiện"
        },
        "group": {
            "zh-CN": "动态图示",
            "zh-TW": "動態圖示",
            "en": "Kinetic marks",
            "in": "Tanda kinetik",
            "vi": "Dấu động"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 36,
        "description": {
            "zh-CN": "每一句独立抽取，抽中才出现动态图示；0% 等于关掉。",
            "zh-TW": "每一句獨立抽取，抽中才出現動態圖示；0% 等於關掉。",
            "en": "Rolled per line; only picked lines show kinetic marks, so 0% turns them off.",
            "in": "Rolled per line; only picked lines show kinetic marks, so 0% turns them off.",
            "vi": "Rolled per line; only picked lines show kinetic marks, so 0% turns them off."
        }
    },
    {
        "key": "kineticDensity",
        "type": "number",
        "label": {
            "zh-CN": "图形密度",
            "zh-TW": "圖形密度",
            "en": "Graphic density",
            "in": "Kepadatan grafis",
            "vi": "Mật độ hình"
        },
        "group": {
            "zh-CN": "动态图示",
            "zh-TW": "動態圖示",
            "en": "Kinetic marks",
            "in": "Tanda kinetik",
            "vi": "Dấu động"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 56,
        "description": {
            "zh-CN": "进度格数量与逐字刻度的疏密；越低越留白。",
            "zh-TW": "進度格數量與逐字刻度的疏密；越低越留白。",
            "en": "Number of progress cells and tick density; lower leaves more empty space.",
            "in": "Number of progress cells and tick density; lower leaves more empty space.",
            "vi": "Number of progress cells and tick density; lower leaves more empty space."
        }
    },
    {
        "key": "kineticSpeed",
        "type": "number",
        "label": {
            "zh-CN": "流动速度",
            "zh-TW": "流動速度",
            "en": "Flow speed",
            "in": "Kecepatan alir",
            "vi": "Tốc độ trôi"
        },
        "group": {
            "zh-CN": "动态图示",
            "zh-TW": "動態圖示",
            "en": "Kinetic marks",
            "in": "Tanda kinetik",
            "vi": "Dấu động"
        },
        "min": 20,
        "max": 200,
        "step": 1,
        "defaultValue": 145,
        "description": {
            "zh-CN": "游标呼吸与刻度摆动的速度；100% 为基准。",
            "zh-TW": "游標呼吸與刻度擺動的速度；100% 為基準。",
            "en": "Speed of the cursor breathing and tick sway; 100% is the baseline.",
            "in": "Speed of the cursor breathing and tick sway; 100% is the baseline.",
            "vi": "Speed of the cursor breathing and tick sway; 100% is the baseline."
        }
    },
    {
        "key": "backdropMode",
        "type": "select",
        "label": {
            "zh-CN": "背景",
            "zh-TW": "背景",
            "en": "Backdrop",
            "in": "Latar",
            "vi": "Nền"
        },
        "group": {
            "zh-CN": "歌词背景",
            "zh-TW": "歌詞背景",
            "en": "Lyric backdrop",
            "in": "Latar lirik",
            "vi": "Nền lời"
        },
        "options": [
            {
                "value": "semi",
                "label": {
                    "zh-CN": "半透明（默认，露出宿主背景，保留黑边与镜头）",
                    "zh-TW": "半透明（預設，露出宿主背景，保留黑邊與鏡頭）",
                    "en": "Translucent (default: host backdrop shows, letterbox and camera kept)",
                    "in": "Semi transparan (bawaan: latar host terlihat, bingkai dan kamera dipertahankan)",
                    "vi": "Bán trong (mặc định: lộ nền host, giữ viền đen và camera)"
                }
            },
            {
                "value": "clear",
                "label": {
                    "zh-CN": "完全透明（只有文字）",
                    "zh-TW": "完全透明（只有文字）",
                    "en": "Fully transparent (text only)",
                    "in": "Transparan penuh (hanya teks)",
                    "vi": "Trong hoàn toàn (chỉ chữ)"
                }
            }
        ],
        "defaultValue": "semi"
    },
    {
        "key": "decorIntensity",
        "type": "number",
        "label": {
            "zh-CN": "画面装饰强度",
            "zh-TW": "畫面裝飾強度",
            "en": "Canvas decor strength",
            "in": "Kekuatan dekorasi kanvas",
            "vi": "Độ mạnh trang trí nền"
        },
        "group": {
            "zh-CN": "歌词背景",
            "zh-TW": "歌詞背景",
            "en": "Lyric backdrop",
            "in": "Latar lirik",
            "vi": "Nền lời"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 80,
        "description": {
            "zh-CN": "调节 32 组句边动效及文字装饰的浓度，0% 关闭。",
            "zh-TW": "調節 32 組句邊動效及文字裝飾的濃度，0% 關閉。",
            "en": "Density of the 32 line-edge effects and text decor; 0% turns them off.",
            "in": "Density of the 32 line-edge effects and text decor; 0% turns them off.",
            "vi": "Density of the 32 line-edge effects and text decor; 0% turns them off."
        }
    },
    {
        "key": "phraseArtRun",
        "type": "number",
        "label": {
            "zh-CN": "句边动效运动时长",
            "zh-TW": "句邊動效運動時長",
            "en": "Line-edge motion length",
            "in": "Durasi gerak tepi baris",
            "vi": "Thời lượng chuyển động mép dòng"
        },
        "group": {
            "zh-CN": "歌词背景",
            "zh-TW": "歌詞背景",
            "en": "Lyric backdrop",
            "in": "Latar lirik",
            "vi": "Nền lời"
        },
        "min": 0,
        "max": 30,
        "step": 0.1,
        "defaultValue": 1.3,
        "description": {
            "zh-CN": "32 组句边动效共用。设为 0 时持续运动到退场。",
            "zh-TW": "32 組句邊動效共用。設為 0 時持續運動到退場。",
            "en": "Shared by the 32 line-edge effects. Set to 0 to keep moving until the exit.",
            "in": "Shared by the 32 line-edge effects. Set to 0 to keep moving until the exit.",
            "vi": "Shared by the 32 line-edge effects. Set to 0 to keep moving until the exit."
        }
    },
    {
        "key": "phraseArtBrake",
        "type": "number",
        "label": {
            "zh-CN": "句边动效刹停时长",
            "zh-TW": "句邊動效剎停時長",
            "en": "Line-edge brake length",
            "in": "Durasi rem tepi baris",
            "vi": "Thời lượng hãm mép dòng"
        },
        "group": {
            "zh-CN": "歌词背景",
            "zh-TW": "歌詞背景",
            "en": "Lyric backdrop",
            "in": "Latar lirik",
            "vi": "Nền lời"
        },
        "min": 0.1,
        "max": 8,
        "step": 0.1,
        "defaultValue": 0.8,
        "description": {
            "zh-CN": "从当前速度减到静止所需的时间。停住后仍按歌词时间闪退。",
            "zh-TW": "從當前速度減到靜止所需的時間。停住後仍按歌詞時間閃退。",
            "en": "Time to slow from the current speed to a stop. Once stopped it still flashes out on lyric time.",
            "in": "Time to slow from the current speed to a stop. Once stopped it still flashes out on lyric time.",
            "vi": "Time to slow from the current speed to a stop. Once stopped it still flashes out on lyric time."
        }
    },
    {
        "key": "fullscreen",
        "type": "boolean",
        "label": {
            "zh-CN": "全屏（去掉黑边）",
            "zh-TW": "全螢幕（去掉黑邊）",
            "en": "Full screen (no letterbox)",
            "in": "Layar penuh (tanpa bingkai)",
            "vi": "Toàn màn hình (bỏ viền đen)"
        },
        "group": {
            "zh-CN": "镜头移动",
            "zh-TW": "鏡頭移動",
            "en": "Camera",
            "in": "Kamera",
            "vi": "Chuyển động camera"
        },
        "defaultValue": false,
        "description": {
            "zh-CN": "半透明背景时，打开去掉上下黑边、画面铺满；关掉按「黑边占比上限」保留黑边与镜头收窄。完全透明背景不受它影响。",
            "zh-TW": "半透明背景時，開啟去掉上下黑邊、畫面鋪滿；關掉按「黑邊佔比上限」保留黑邊與鏡頭收窄。完全透明背景不受它影響。",
            "en": "With a translucent backdrop, on removes the letterbox and fills the frame; off keeps the letterbox and the narrowed camera per the letterbox cap. A fully transparent backdrop ignores it.",
            "in": "With a translucent backdrop, on removes the letterbox and fills the frame; off keeps the letterbox and the narrowed camera per the letterbox cap. A fully transparent backdrop ignores it.",
            "vi": "With a translucent backdrop, on removes the letterbox and fills the frame; off keeps the letterbox and the narrowed camera per the letterbox cap. A fully transparent backdrop ignores it."
        }
    },
    {
        "key": "cameraOverlapLinked",
        "type": "boolean",
        "label": {
            "zh-CN": "共用错帧",
            "zh-TW": "共用錯幀",
            "en": "Shared offset",
            "in": "Offset bersama",
            "vi": "Lệch khung chung"
        },
        "group": {
            "zh-CN": "镜头移动",
            "zh-TW": "鏡頭移動",
            "en": "Camera",
            "in": "Kamera",
            "vi": "Chuyển động camera"
        },
        "defaultValue": false
    },
    {
        "key": "cameraSteps",
        "type": "number",
        "label": {
            "zh-CN": "镜头抽帧",
            "zh-TW": "鏡頭抽幀",
            "en": "Camera steps",
            "in": "Undakan kamera",
            "vi": "Bậc camera"
        },
        "group": {
            "zh-CN": "镜头移动",
            "zh-TW": "鏡頭移動",
            "en": "Camera",
            "in": "Kamera",
            "vi": "Chuyển động camera"
        },
        "min": 0,
        "max": 24,
        "step": 1,
        "defaultValue": 0,
        "description": {
            "zh-CN": "0/1 为连续跟随；2–24 为每秒更新镜头位置的次数，越低越像定格。",
            "zh-TW": "0/1 為連續跟隨；2–24 為每秒更新鏡頭位置的次數，越低越像定格。",
            "en": "0/1 follows continuously; 2–24 is how many times a second the camera position updates, lower looks more like stop-motion.",
            "in": "0/1 follows continuously; 2–24 is how many times a second the camera position updates, lower looks more like stop-motion.",
            "vi": "0/1 follows continuously; 2–24 is how many times a second the camera position updates, lower looks more like stop-motion."
        }
    },
    {
        "key": "cameraRotation",
        "type": "number",
        "label": {
            "zh-CN": "镜头跟随旋转",
            "zh-TW": "鏡頭跟隨旋轉",
            "en": "Camera follows rotation",
            "in": "Kamera ikut rotasi",
            "vi": "Camera theo xoay"
        },
        "group": {
            "zh-CN": "镜头移动",
            "zh-TW": "鏡頭移動",
            "en": "Camera",
            "in": "Kamera",
            "vi": "Chuyển động camera"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 47,
        "description": {
            "zh-CN": "镜头反向抵消整句的随机倾斜（按文字实际的逐字动态缩放），让文字看着保持水平；100% 完全抵消，0% 保留原始倾斜。",
            "zh-TW": "鏡頭反向抵消整句的隨機傾斜（按文字實際的逐字動態縮放），讓文字看著保持水平；100% 完全抵消，0% 保留原始傾斜。",
            "en": "The camera counter-rotates the line tilt (using the real per-glyph scale) so the text reads level; 100% fully cancels it, 0% keeps the original tilt.",
            "in": "The camera counter-rotates the line tilt (using the real per-glyph scale) so the text reads level; 100% fully cancels it, 0% keeps the original tilt.",
            "vi": "The camera counter-rotates the line tilt (using the real per-glyph scale) so the text reads level; 100% fully cancels it, 0% keeps the original tilt."
        }
    },
    {
        "key": "letterboxPercent",
        "type": "number",
        "label": {
            "zh-CN": "黑边占比上限",
            "zh-TW": "黑邊佔比上限",
            "en": "Letterbox cap",
            "in": "Batas bingkai hitam",
            "vi": "Giới hạn viền đen"
        },
        "group": {
            "zh-CN": "镜头移动",
            "zh-TW": "鏡頭移動",
            "en": "Camera",
            "in": "Kamera",
            "vi": "Chuyển động camera"
        },
        "min": 0,
        "max": 30,
        "step": 1,
        "defaultValue": 25,
        "description": {
            "zh-CN": "每条黑边最多占画面高度的比例。小幅推拉只带动少量变化，大幅拉远时逐渐接近上限。",
            "zh-TW": "每條黑邊最多佔畫面高度的比例。小幅推拉只帶動少量變化，大幅拉遠時逐漸接近上限。",
            "en": "Maximum share of the frame height each black bar may take. Small pushes move it a little, big pull-backs approach the cap.",
            "in": "Maximum share of the frame height each black bar may take. Small pushes move it a little, big pull-backs approach the cap.",
            "vi": "Maximum share of the frame height each black bar may take. Small pushes move it a little, big pull-backs approach the cap."
        }
    },
    {
        "key": "renderFps",
        "type": "number",
        "label": {
            "zh-CN": "画面帧率",
            "zh-TW": "畫面幀率",
            "en": "Frame rate",
            "in": "Laju bingkai",
            "vi": "Tốc độ khung"
        },
        "group": {
            "zh-CN": "镜头移动",
            "zh-TW": "鏡頭移動",
            "en": "Camera",
            "in": "Kamera",
            "vi": "Chuyển động camera"
        },
        "min": 0,
        "max": 30,
        "step": 1,
        "defaultValue": 0,
        "description": {
            "zh-CN": "真正限制整幅画面的重绘帧率：2–30 时文字、色块和镜头一起降帧，模拟动漫低帧；0/1 为原生。",
            "zh-TW": "真正限制整幅畫面的重繪幀率：2–30 時文字、色塊和鏡頭一起降幀，模擬動漫低幀；0/1 為原生。",
            "en": "Actually caps the redraw rate of the whole frame: 2–30 drops text, blocks and camera together for an anime low-frame look; 0/1 keeps it native.",
            "in": "Actually caps the redraw rate of the whole frame: 2–30 drops text, blocks and camera together for an anime low-frame look; 0/1 keeps it native.",
            "vi": "Actually caps the redraw rate of the whole frame: 2–30 drops text, blocks and camera together for an anime low-frame look; 0/1 keeps it native."
        }
    },
    {
        "key": "cameraOverlap",
        "type": "number",
        "label": {
            "zh-CN": "位置错帧",
            "zh-TW": "位置錯幀",
            "en": "Position offset",
            "in": "Offset posisi",
            "vi": "Lệch vị trí"
        },
        "group": {
            "zh-CN": "镜头移动",
            "zh-TW": "鏡頭移動",
            "en": "Camera",
            "in": "Kamera",
            "vi": "Chuyển động camera"
        },
        "min": 0,
        "max": 2,
        "step": 0.05,
        "defaultValue": 0.7,
        "description": {
            "zh-CN": "下一句的镜头位置和黑边旋转提前这么久开始叠加。",
            "zh-TW": "下一句的鏡頭位置和黑邊旋轉提前這麼久開始疊加。",
            "en": "The next line’s camera position and letterbox rotation start blending in this much earlier.",
            "in": "The next line’s camera position and letterbox rotation start blending in this much earlier.",
            "vi": "The next line’s camera position and letterbox rotation start blending in this much earlier."
        }
    },
    {
        "key": "cameraZoomOverlap",
        "type": "number",
        "label": {
            "zh-CN": "缩放错帧",
            "zh-TW": "縮放錯幀",
            "en": "Scale offset",
            "in": "Offset skala",
            "vi": "Lệch tỉ lệ"
        },
        "group": {
            "zh-CN": "镜头移动",
            "zh-TW": "鏡頭移動",
            "en": "Camera",
            "in": "Kamera",
            "vi": "Chuyển động camera"
        },
        "min": 0,
        "max": 2,
        "step": 0.05,
        "defaultValue": 0.35,
        "description": {
            "zh-CN": "只控制缩放：下一句的镜头推拉提前这么久开始叠加。",
            "zh-TW": "只控制縮放：下一句的鏡頭推拉提前這麼久開始疊加。",
            "en": "Scale only: the next line’s camera push starts blending in this much earlier.",
            "in": "Scale only: the next line’s camera push starts blending in this much earlier.",
            "vi": "Scale only: the next line’s camera push starts blending in this much earlier."
        }
    },
    {
        "key": "shakeChance",
        "type": "number",
        "label": {
            "zh-CN": "撞击概率",
            "zh-TW": "撞擊機率",
            "en": "Impact chance",
            "in": "Peluang hentakan",
            "vi": "Xác suất va chạm"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 67,
        "description": {
            "zh-CN": "每一条歌词行独立抽取；拆分短句同行只撞一次。",
            "zh-TW": "每一條歌詞行獨立抽取；拆分短句同行只撞一次。",
            "en": "Rolled per lyric line; split phrases on the same line hit once.",
            "in": "Rolled per lyric line; split phrases on the same line hit once.",
            "vi": "Rolled per lyric line; split phrases on the same line hit once."
        }
    },
    {
        "key": "shakeElastic",
        "type": "number",
        "label": {
            "zh-CN": "撞击弹性",
            "zh-TW": "撞擊彈性",
            "en": "Impact bounce",
            "in": "Pantulan hentakan",
            "vi": "Đàn hồi va chạm"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0.3,
        "max": 5,
        "step": 0.05,
        "defaultValue": 2.95,
        "description": {
            "zh-CN": "越大越软、余振越长。",
            "zh-TW": "越大越軟、餘振越長。",
            "en": "Higher is softer and rings longer.",
            "in": "Higher is softer and rings longer.",
            "vi": "Higher is softer and rings longer."
        }
    },
    {
        "key": "shakeX",
        "type": "number",
        "label": {
            "zh-CN": "横向位移",
            "zh-TW": "橫向位移",
            "en": "Horizontal shift",
            "in": "Geser horizontal",
            "vi": "Dịch ngang"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0,
        "max": 320,
        "step": 1,
        "defaultValue": 51,
        "description": {
            "zh-CN": "横向撞开的距离，单位 px。",
            "zh-TW": "橫向撞開的距離，單位 px。",
            "en": "Horizontal kick distance in px.",
            "in": "Horizontal kick distance in px.",
            "vi": "Horizontal kick distance in px."
        }
    },
    {
        "key": "shakeY",
        "type": "number",
        "label": {
            "zh-CN": "纵向位移",
            "zh-TW": "縱向位移",
            "en": "Vertical shift",
            "in": "Geser vertikal",
            "vi": "Dịch dọc"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0,
        "max": 320,
        "step": 1,
        "defaultValue": 73,
        "description": {
            "zh-CN": "纵向撞开的距离，单位 px。",
            "zh-TW": "縱向撞開的距離，單位 px。",
            "en": "Vertical kick distance in px.",
            "in": "Vertical kick distance in px.",
            "vi": "Vertical kick distance in px."
        }
    },
    {
        "key": "shakeZ",
        "type": "number",
        "label": {
            "zh-CN": "Z 推拉",
            "zh-TW": "Z 推拉",
            "en": "Z push/pull",
            "in": "Dorong/tarik Z",
            "vi": "Đẩy/kéo Z"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0,
        "max": 400,
        "step": 2,
        "defaultValue": 18,
        "description": {
            "zh-CN": "沿视线方向的推拉，换算成缩放。",
            "zh-TW": "沿視線方向的推拉，換算成縮放。",
            "en": "Push along the view direction, expressed as scale.",
            "in": "Push along the view direction, expressed as scale.",
            "vi": "Push along the view direction, expressed as scale."
        }
    },
    {
        "key": "shakeDepth",
        "type": "number",
        "label": {
            "zh-CN": "Z 压缩",
            "zh-TW": "Z 壓縮",
            "en": "Z squash",
            "in": "Mampat Z",
            "vi": "Nén Z"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0,
        "max": 24,
        "step": 0.2,
        "defaultValue": 0
    },
    {
        "key": "shakeRollDeg",
        "type": "number",
        "label": {
            "zh-CN": "撞击滚转",
            "zh-TW": "撞擊滾轉",
            "en": "Impact roll",
            "in": "Gulir hentakan",
            "vi": "Lăn khi va chạm"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0,
        "max": 8,
        "step": 0.05,
        "defaultValue": 6.5
    },
    {
        "key": "shakeAttack",
        "type": "number",
        "label": {
            "zh-CN": "撞击入场",
            "zh-TW": "撞擊入場",
            "en": "Impact on entrance",
            "in": "Hentakan saat masuk",
            "vi": "Va chạm khi vào"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0.01,
        "max": 0.6,
        "step": 0.01,
        "defaultValue": 0.32,
        "description": {
            "zh-CN": "从 0 到满力度的秒数，越小越像被砸一下。",
            "zh-TW": "從 0 到滿力度的秒數，越小越像被砸一下。",
            "en": "Seconds from 0 to full strength; smaller feels like a blow.",
            "in": "Seconds from 0 to full strength; smaller feels like a blow.",
            "vi": "Seconds from 0 to full strength; smaller feels like a blow."
        }
    },
    {
        "key": "shakeSwing",
        "type": "number",
        "label": {
            "zh-CN": "撞击回摆",
            "zh-TW": "撞擊回擺",
            "en": "Impact swing-back",
            "in": "Ayun balik hentakan",
            "vi": "Bật lại khi va chạm"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0,
        "max": 4,
        "step": 0.05,
        "defaultValue": 0.35,
        "description": {
            "zh-CN": "0 表示不回摆，只推一下再淡出。",
            "zh-TW": "0 表示不回擺，只推一下再淡出。",
            "en": "0 means no swing back: one push and a fade.",
            "in": "0 means no swing back: one push and a fade.",
            "vi": "0 means no swing back: one push and a fade."
        }
    },
    {
        "key": "shakeAt",
        "type": "number",
        "label": {
            "zh-CN": "撞击时机",
            "zh-TW": "撞擊時機",
            "en": "Impact timing",
            "in": "Waktu hentakan",
            "vi": "Thời điểm va chạm"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 0,
        "description": {
            "zh-CN": "当前这句唱到百分之多少时撞一下。",
            "zh-TW": "當前這句唱到百分之多少時撞一下。",
            "en": "How far into the line (in percent) the impact lands.",
            "in": "How far into the line (in percent) the impact lands.",
            "vi": "How far into the line (in percent) the impact lands."
        }
    },
    {
        "key": "shakeDamping",
        "type": "number",
        "label": {
            "zh-CN": "撞击削减",
            "zh-TW": "撞擊削減",
            "en": "Impact damping",
            "in": "Redaman hentakan",
            "vi": "Giảm chấn va chạm"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0.2,
        "max": 6,
        "step": 0.05,
        "defaultValue": 2.9,
        "description": {
            "zh-CN": "越大余振收得越快。",
            "zh-TW": "越大余振收得越快。",
            "en": "Higher settles the ring faster.",
            "in": "Higher settles the ring faster.",
            "vi": "Higher settles the ring faster."
        }
    },
    {
        "key": "shakeSpeedDamp",
        "type": "number",
        "label": {
            "zh-CN": "高速弹性削弱",
            "zh-TW": "高速彈性削弱",
            "en": "Fast-motion bounce falloff",
            "in": "Redaman pantul cepat",
            "vi": "Giảm đàn hồi tốc độ cao"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0,
        "max": 200,
        "step": 1,
        "defaultValue": 161,
        "description": {
            "zh-CN": "运镜越快，撞击的弹跳压得越小；可超过 100%，0 = 不随速度削弱。",
            "zh-TW": "運鏡越快，撞擊的彈跳壓得越小；可超過 100%，0 = 不隨速度削弱。",
            "en": "The faster the camera moves, the smaller the impact bounce; may exceed 100%, 0 = no falloff with speed.",
            "in": "The faster the camera moves, the smaller the impact bounce; may exceed 100%, 0 = no falloff with speed.",
            "vi": "The faster the camera moves, the smaller the impact bounce; may exceed 100%, 0 = no falloff with speed."
        }
    },
    {
        "key": "shakeSpeedFrom",
        "type": "number",
        "label": {
            "zh-CN": "削弱起始速度",
            "zh-TW": "削弱起始速度",
            "en": "Start-speed falloff",
            "in": "Redaman kecepatan awal",
            "vi": "Giảm tốc độ đầu"
        },
        "group": {
            "zh-CN": "镜头撞击",
            "zh-TW": "鏡頭撞擊",
            "en": "Camera impact",
            "in": "Hentakan kamera",
            "vi": "Va chạm camera"
        },
        "min": 0,
        "max": 3000,
        "step": 10,
        "defaultValue": 20,
        "description": {
            "zh-CN": "低于这个镜头位移速度时保持原样；0 = 从静止开始计算。",
            "zh-TW": "低於這個鏡頭位移速度時保持原樣；0 = 從靜止開始計算。",
            "en": "Below this camera speed nothing changes; 0 = measure from standstill.",
            "in": "Below this camera speed nothing changes; 0 = measure from standstill.",
            "vi": "Below this camera speed nothing changes; 0 = measure from standstill."
        }
    },
    {
        "key": "textureResolution",
        "type": "number",
        "label": {
            "zh-CN": "渲染清晰度",
            "zh-TW": "渲染清晰度",
            "en": "Render sharpness",
            "in": "Ketajaman render",
            "vi": "Độ nét render"
        },
        "group": {
            "zh-CN": "印刷与画质",
            "zh-TW": "印刷與畫質",
            "en": "Print & quality",
            "in": "Cetak & kualitas",
            "vi": "In ấn & chất lượng"
        },
        "min": 0.75,
        "max": 2,
        "step": 0.25,
        "defaultValue": 1.5,
        "description": {
            "zh-CN": "越高越清晰也越吃显卡；实际渲染清晰度还会乘上 Folia 的全局歌词画布画质。",
            "zh-TW": "越高越清晰也越吃顯示卡；實際渲染清晰度還會乘上 Folia 的全域性歌詞畫布畫質。",
            "en": "Higher is sharper and heavier; the real sharpness is also multiplied by Folia’s global lyric canvas quality.",
            "in": "Higher is sharper and heavier; the real sharpness is also multiplied by Folia’s global lyric canvas quality.",
            "vi": "Higher is sharper and heavier; the real sharpness is also multiplied by Folia’s global lyric canvas quality."
        }
    },
    {
        "key": "lensDistortion",
        "type": "number",
        "label": {
            "zh-CN": "镜头畸变",
            "zh-TW": "鏡頭畸變",
            "en": "Camera distortion",
            "in": "Distorsi kamera",
            "vi": "Méo camera"
        },
        "group": {
            "zh-CN": "印刷与画质",
            "zh-TW": "印刷與畫質",
            "en": "Print & quality",
            "in": "Cetak & kualitas",
            "vi": "In ấn & chất lượng"
        },
        "min": 0,
        "max": 2,
        "step": 0.05,
        "defaultValue": 0.75,
        "description": {
            "zh-CN": "中心不动，边缘像透过广角玻璃。",
            "zh-TW": "中心不動，邊緣像透過廣角玻璃。",
            "en": "The centre stays put while the edges look seen through wide glass.",
            "in": "The centre stays put while the edges look seen through wide glass.",
            "vi": "The centre stays put while the edges look seen through wide glass."
        }
    },
    {
        "key": "rgbShift",
        "type": "number",
        "label": {
            "zh-CN": "色版偏移",
            "zh-TW": "色版偏移",
            "en": "Plate shift",
            "in": "Pergeseran lempeng",
            "vi": "Dịch bản màu"
        },
        "group": {
            "zh-CN": "印刷与画质",
            "zh-TW": "印刷與畫質",
            "en": "Print & quality",
            "in": "Cetak & kualitas",
            "vi": "In ấn & chất lượng"
        },
        "min": 0,
        "max": 1,
        "step": 0.05,
        "defaultValue": 0,
        "description": {
            "zh-CN": "红蓝分开一点点，像套印没对准。",
            "zh-TW": "紅藍分開一點點，像套印沒對準。",
            "en": "Red and blue separate slightly, like a misregistered print.",
            "in": "Red and blue separate slightly, like a misregistered print.",
            "vi": "Red and blue separate slightly, like a misregistered print."
        }
    },
    {
        "key": "grain",
        "type": "number",
        "label": {
            "zh-CN": "纸面颗粒",
            "zh-TW": "紙面顆粒",
            "en": "Paper grain",
            "in": "Butir kertas",
            "vi": "Hạt giấy"
        },
        "group": {
            "zh-CN": "印刷与画质",
            "zh-TW": "印刷與畫質",
            "en": "Print & quality",
            "in": "Cetak & kualitas",
            "vi": "In ấn & chất lượng"
        },
        "min": 0,
        "max": 1,
        "step": 0.05,
        "defaultValue": 0.05,
        "description": {
            "zh-CN": "纸纤维的细颗粒，0 关闭。",
            "zh-TW": "紙纖維的細顆粒，0 關閉。",
            "en": "Fine paper-fibre grain; 0 turns it off.",
            "in": "Fine paper-fibre grain; 0 turns it off.",
            "vi": "Fine paper-fibre grain; 0 turns it off."
        }
    },
    {
        "key": "contrast",
        "type": "number",
        "label": {
            "zh-CN": "对比度",
            "zh-TW": "對比度",
            "en": "Contrast",
            "in": "Kontras",
            "vi": "Tương phản"
        },
        "group": {
            "zh-CN": "印刷与画质",
            "zh-TW": "印刷與畫質",
            "en": "Print & quality",
            "in": "Cetak & kualitas",
            "vi": "In ấn & chất lượng"
        },
        "min": 0,
        "max": 1,
        "step": 0.05,
        "defaultValue": 0
    },
    {
        "key": "vignette",
        "type": "number",
        "label": {
            "zh-CN": "暗角",
            "zh-TW": "暗角",
            "en": "Vignette",
            "in": "Vignette",
            "vi": "Viền tối"
        },
        "group": {
            "zh-CN": "印刷与画质",
            "zh-TW": "印刷與畫質",
            "en": "Print & quality",
            "in": "Cetak & kualitas",
            "vi": "In ấn & chất lượng"
        },
        "min": 0,
        "max": 2,
        "step": 0.05,
        "defaultValue": 0,
        "description": {
            "zh-CN": "四角压暗，让字更聚光。",
            "zh-TW": "四角壓暗，讓字更聚光。",
            "en": "Darken the corners so the text draws the eye.",
            "in": "Darken the corners so the text draws the eye.",
            "vi": "Darken the corners so the text draws the eye."
        }
    },
    {
        "key": "stretch",
        "type": "boolean",
        "label": {
            "zh-CN": "独立拉伸",
            "zh-TW": "獨立拉伸",
            "en": "Independent stretch",
            "in": "Regangan mandiri",
            "vi": "Giãn riêng"
        },
        "group": {
            "zh-CN": "入场拉伸",
            "zh-TW": "入場拉伸",
            "en": "Entrance stretch",
            "in": "Regangan masuk",
            "vi": "Giãn khi vào"
        },
        "defaultValue": true
    },
    {
        "key": "stretchAmount",
        "type": "number",
        "label": {
            "zh-CN": "拉伸倍率",
            "zh-TW": "拉伸倍率",
            "en": "Stretch factor",
            "in": "Faktor regangan",
            "vi": "Hệ số giãn"
        },
        "group": {
            "zh-CN": "入场拉伸",
            "zh-TW": "入場拉伸",
            "en": "Entrance stretch",
            "in": "Regangan masuk",
            "vi": "Giãn khi vào"
        },
        "min": 2,
        "max": 40,
        "step": 1,
        "defaultValue": 8,
        "description": {
            "zh-CN": "字出现后沿排版方向拉长到设定倍率，再收回到 1 倍；横排拉左右，竖排拉上下。",
            "zh-TW": "字出現後沿排版方向拉長到設定倍率，再收回到 1 倍；橫排拉左右，豎排拉上下。",
            "en": "After appearing, glyphs stretch along the layout direction to the set factor, then settle to 1×; horizontal lines stretch sideways, vertical lines up and down.",
            "in": "After appearing, glyphs stretch along the layout direction to the set factor, then settle to 1×; horizontal lines stretch sideways, vertical lines up and down.",
            "vi": "After appearing, glyphs stretch along the layout direction to the set factor, then settle to 1×; horizontal lines stretch sideways, vertical lines up and down."
        }
    },
    {
        "key": "stretchDuration",
        "type": "number",
        "label": {
            "zh-CN": "收回时长",
            "zh-TW": "收回時長",
            "en": "Retract length",
            "in": "Durasi tarik",
            "vi": "Thời lượng thu"
        },
        "group": {
            "zh-CN": "入场拉伸",
            "zh-TW": "入場拉伸",
            "en": "Entrance stretch",
            "in": "Regangan masuk",
            "vi": "Giãn khi vào"
        },
        "min": 0.02,
        "max": 0.4,
        "step": 0.01,
        "defaultValue": 0.13,
        "description": {
            "zh-CN": "拉伸从设定倍率收回 1 倍所需的时间；越长越柔和，越短越像一帧残影。",
            "zh-TW": "拉伸從設定倍率收回 1 倍所需的時間；越長越柔和，越短越像一幀殘影。",
            "en": "Time for the stretch to settle from the set factor to 1×; longer is softer, shorter looks like a one-frame ghost.",
            "in": "Time for the stretch to settle from the set factor to 1×; longer is softer, shorter looks like a one-frame ghost.",
            "vi": "Time for the stretch to settle from the set factor to 1×; longer is softer, shorter looks like a one-frame ghost."
        }
    },
    {
        "key": "stretchSteps",
        "type": "number",
        "label": {
            "zh-CN": "抽帧级数",
            "zh-TW": "抽幀級數",
            "en": "Step levels",
            "in": "Tingkat undakan",
            "vi": "Số bậc"
        },
        "group": {
            "zh-CN": "入场拉伸",
            "zh-TW": "入場拉伸",
            "en": "Entrance stretch",
            "in": "Regangan masuk",
            "vi": "Giãn khi vào"
        },
        "min": 0,
        "max": 24,
        "step": 1,
        "defaultValue": 3,
        "description": {
            "zh-CN": "0 或 1 为连续收回；数值越小，拉伸收回越像跳帧。",
            "zh-TW": "0 或 1 為連續收回；數值越小，拉伸收回越像跳幀。",
            "en": "0 or 1 settles continuously; smaller values make the settle look stepped.",
            "in": "0 or 1 settles continuously; smaller values make the settle look stepped.",
            "vi": "0 or 1 settles continuously; smaller values make the settle look stepped."
        }
    },
    {
        "key": "postZoomChance",
        "type": "number",
        "label": {
            "zh-CN": "触发概率",
            "zh-TW": "觸發機率",
            "en": "Trigger chance",
            "in": "Peluang picu",
            "vi": "Xác suất kích hoạt"
        },
        "group": {
            "zh-CN": "入场后抽帧放大",
            "zh-TW": "入場後抽幀放大",
            "en": "Stepped zoom after entrance",
            "in": "Zoom berundak setelah masuk",
            "vi": "Phóng theo bước sau khi vào"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 28,
        "description": {
            "zh-CN": "每个字在自己的落定时间后独立触发；0% 关闭。",
            "zh-TW": "每個字在自己的落定時間後獨立觸發；0% 關閉。",
            "en": "Rolled per glyph after its own landing; 0% turns it off.",
            "in": "Rolled per glyph after its own landing; 0% turns it off.",
            "vi": "Rolled per glyph after its own landing; 0% turns it off."
        }
    },
    {
        "key": "postZoomWaveChance",
        "type": "number",
        "label": {
            "zh-CN": "波浪概率",
            "zh-TW": "波浪機率",
            "en": "Wave chance",
            "in": "Peluang gelombang",
            "vi": "Xác suất sóng"
        },
        "group": {
            "zh-CN": "入场后抽帧放大",
            "zh-TW": "入場後抽幀放大",
            "en": "Stepped zoom after entrance",
            "in": "Zoom berundak setelah masuk",
            "vi": "Phóng theo bước sau khi vào"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 24,
        "description": {
            "zh-CN": "按镜头种子决定这一句是否改走从左到右的波浪；其余情况仍按字随机。",
            "zh-TW": "按鏡頭種子決定這一句是否改走從左到右的波浪；其餘情況仍按字隨機。",
            "en": "The camera seed decides whether this line sweeps left to right as a wave; otherwise it stays per-glyph random.",
            "in": "The camera seed decides whether this line sweeps left to right as a wave; otherwise it stays per-glyph random.",
            "vi": "The camera seed decides whether this line sweeps left to right as a wave; otherwise it stays per-glyph random."
        }
    },
    {
        "key": "postZoomScale",
        "type": "number",
        "label": {
            "zh-CN": "上限倍率",
            "zh-TW": "上限倍率",
            "en": "Max scale",
            "in": "Skala maks",
            "vi": "Tỉ lệ tối đa"
        },
        "group": {
            "zh-CN": "入场后抽帧放大",
            "zh-TW": "入場後抽幀放大",
            "en": "Stepped zoom after entrance",
            "in": "Zoom berundak setelah masuk",
            "vi": "Phóng theo bước sau khi vào"
        },
        "min": 1.05,
        "max": 3,
        "step": 0.05,
        "defaultValue": 2.25,
        "description": {
            "zh-CN": "每个字在 1× 到这个上限之间独立取峰值，不会所有字都顶到上限。",
            "zh-TW": "每個字在 1× 到這個上限之間獨立取峰值，不會所有字都頂到上限。",
            "en": "Each glyph peaks independently between 1× and this cap, so not every glyph reaches the top.",
            "in": "Each glyph peaks independently between 1× and this cap, so not every glyph reaches the top.",
            "vi": "Each glyph peaks independently between 1× and this cap, so not every glyph reaches the top."
        }
    },
    {
        "key": "postZoomDuration",
        "type": "number",
        "label": {
            "zh-CN": "持续时间",
            "zh-TW": "持續時間",
            "en": "Duration",
            "in": "Durasi",
            "vi": "Thời lượng"
        },
        "group": {
            "zh-CN": "入场后抽帧放大",
            "zh-TW": "入場後抽幀放大",
            "en": "Stepped zoom after entrance",
            "in": "Zoom berundak setelah masuk",
            "vi": "Phóng theo bước sau khi vào"
        },
        "min": 0.08,
        "max": 1.5,
        "step": 0.02,
        "defaultValue": 0.18
    },
    {
        "key": "postZoomSteps",
        "type": "number",
        "label": {
            "zh-CN": "抽帧级数",
            "zh-TW": "抽幀級數",
            "en": "Step levels",
            "in": "Tingkat undakan",
            "vi": "Số bậc"
        },
        "group": {
            "zh-CN": "入场后抽帧放大",
            "zh-TW": "入場後抽幀放大",
            "en": "Stepped zoom after entrance",
            "in": "Zoom berundak setelah masuk",
            "vi": "Phóng theo bước sau khi vào"
        },
        "min": 2,
        "max": 24,
        "step": 1,
        "defaultValue": 3,
        "description": {
            "zh-CN": "数值越小，跳变越硬；越大越接近连续缩放。",
            "zh-TW": "數值越小，跳變越硬；越大越接近連續縮放。",
            "en": "Smaller is a harder jump; larger approaches continuous scaling.",
            "in": "Smaller is a harder jump; larger approaches continuous scaling.",
            "vi": "Smaller is a harder jump; larger approaches continuous scaling."
        }
    },
    {
        "key": "enabled",
        "type": "boolean",
        "label": {
            "zh-CN": "叠加入场闪烁",
            "zh-TW": "疊加入場閃爍",
            "en": "Add entrance flash",
            "in": "Tambahkan kilat masuk",
            "vi": "Thêm nháy khi vào"
        },
        "group": {
            "zh-CN": "闪烁节奏（入场/退场）",
            "zh-TW": "閃爍節奏（入場/退場）",
            "en": "Flash rhythm (in/out)",
            "in": "Ritme kilat (masuk/keluar)",
            "vi": "Nhịp nháy (vào/ra)"
        },
        "defaultValue": true
    },
    {
        "key": "chance",
        "type": "number",
        "label": {
            "zh-CN": "入场触发概率",
            "zh-TW": "入場觸發機率",
            "en": "Entrance trigger chance",
            "in": "Peluang picu masuk",
            "vi": "Xác suất kích hoạt vào"
        },
        "group": {
            "zh-CN": "闪烁节奏（入场/退场）",
            "zh-TW": "閃爍節奏（入場/退場）",
            "en": "Flash rhythm (in/out)",
            "in": "Ritme kilat (masuk/keluar)",
            "vi": "Nhịp nháy (vào/ra)"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 59,
        "description": {
            "zh-CN": "按镜头种子决定这一整句是否闪烁入场；退场固定使用下面的节奏。",
            "zh-TW": "按鏡頭種子決定這一整句是否閃爍入場；退場固定使用下面的節奏。",
            "en": "The camera seed decides whether the whole line flashes in; the exit always uses the rhythm below.",
            "in": "The camera seed decides whether the whole line flashes in; the exit always uses the rhythm below.",
            "vi": "The camera seed decides whether the whole line flashes in; the exit always uses the rhythm below."
        }
    },
    {
        "key": "flashCount",
        "type": "number",
        "label": {
            "zh-CN": "闪烁次数",
            "zh-TW": "閃爍次數",
            "en": "Flash count",
            "in": "Jumlah kilat",
            "vi": "Số lần nháy"
        },
        "group": {
            "zh-CN": "闪烁节奏（入场/退场）",
            "zh-TW": "閃爍節奏（入場/退場）",
            "en": "Flash rhythm (in/out)",
            "in": "Ritme kilat (masuk/keluar)",
            "vi": "Nhịp nháy (vào/ra)"
        },
        "min": 1,
        "max": 8,
        "step": 1,
        "defaultValue": 6
    },
    {
        "key": "flashWindow",
        "type": "number",
        "label": {
            "zh-CN": "闪烁时长",
            "zh-TW": "閃爍時長",
            "en": "Flash length",
            "in": "Durasi kilat",
            "vi": "Thời lượng nháy"
        },
        "group": {
            "zh-CN": "闪烁节奏（入场/退场）",
            "zh-TW": "閃爍節奏（入場/退場）",
            "en": "Flash rhythm (in/out)",
            "in": "Ritme kilat (masuk/keluar)",
            "vi": "Nhịp nháy (vào/ra)"
        },
        "min": 0.1,
        "max": 1.2,
        "step": 0.05,
        "defaultValue": 0.3,
        "description": {
            "zh-CN": "入场从每个字起唱算起；退场从下一句出现后 0.5 秒开始算起。",
            "zh-TW": "入場從每個字起唱算起；退場從下一句出現後 0.5 秒開始算起。",
            "en": "Entrance counts from each glyph’s onset; exit starts 0.5s after the next line appears.",
            "in": "Entrance counts from each glyph’s onset; exit starts 0.5s after the next line appears.",
            "vi": "Entrance counts from each glyph’s onset; exit starts 0.5s after the next line appears."
        }
    },
    {
        "key": "flashDark",
        "type": "number",
        "label": {
            "zh-CN": "暗拍占比",
            "zh-TW": "暗拍佔比",
            "en": "Off-beat share",
            "in": "Porsi luar ketukan",
            "vi": "Tỉ lệ ngoài nhịp"
        },
        "group": {
            "zh-CN": "闪烁节奏（入场/退场）",
            "zh-TW": "閃爍節奏（入場/退場）",
            "en": "Flash rhythm (in/out)",
            "in": "Ritme kilat (masuk/keluar)",
            "vi": "Nhịp nháy (vào/ra)"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 35,
        "description": {
            "zh-CN": "每个亮暗周期里暗拍所占的时间。",
            "zh-TW": "每個亮暗週期裡暗拍所佔的時間。",
            "en": "Share of each bright/dark cycle spent on the off-beat.",
            "in": "Share of each bright/dark cycle spent on the off-beat.",
            "vi": "Share of each bright/dark cycle spent on the off-beat."
        }
    },
    {
        "key": "flashDim",
        "type": "number",
        "label": {
            "zh-CN": "暗拍亮度",
            "zh-TW": "暗拍亮度",
            "en": "Off-beat brightness",
            "in": "Kecerahan luar ketukan",
            "vi": "Độ sáng ngoài nhịp"
        },
        "group": {
            "zh-CN": "闪烁节奏（入场/退场）",
            "zh-TW": "閃爍節奏（入場/退場）",
            "en": "Flash rhythm (in/out)",
            "in": "Ritme kilat (masuk/keluar)",
            "vi": "Nhịp nháy (vào/ra)"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 60,
        "description": {
            "zh-CN": "暗拍保留的字形透明度；100% 等于不压暗。",
            "zh-TW": "暗拍保留的字形透明度；100% 等於不壓暗。",
            "en": "Glyph opacity kept on the off-beat; 100% means no dimming.",
            "in": "Glyph opacity kept on the off-beat; 100% means no dimming.",
            "vi": "Glyph opacity kept on the off-beat; 100% means no dimming."
        }
    },
    {
        "key": "solidChance",
        "type": "number",
        "label": {
            "zh-CN": "纯色块概率",
            "zh-TW": "純色塊機率",
            "en": "Solid block chance",
            "in": "Peluang blok pekat",
            "vi": "Xác suất khối đặc"
        },
        "group": {
            "zh-CN": "亮拍外观（单字）",
            "zh-TW": "亮拍外觀（單字）",
            "en": "On-beat look (per glyph)",
            "in": "Tampilan ketukan (per huruf)",
            "vi": "Diện khi vào nhịp (từng chữ)"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 34
    },
    {
        "key": "outlineChance",
        "type": "number",
        "label": {
            "zh-CN": "镂空概率",
            "zh-TW": "鏤空機率",
            "en": "Hollow chance",
            "in": "Peluang berongga",
            "vi": "Xác suất rỗng"
        },
        "group": {
            "zh-CN": "亮拍外观（单字）",
            "zh-TW": "亮拍外觀（單字）",
            "en": "On-beat look (per glyph)",
            "in": "Tampilan ketukan (per huruf)",
            "vi": "Diện khi vào nhịp (từng chữ)"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 50,
        "description": {
            "zh-CN": "两个概率各自独立；相加超过 100% 时纯色块优先，镂空只占剩下的部分。",
            "zh-TW": "兩個機率各自獨立；相加超過 100% 時純色塊優先，鏤空只佔剩下的部分。",
            "en": "The two chances are independent; when they add past 100% solid blocks win and hollow takes what is left.",
            "in": "The two chances are independent; when they add past 100% solid blocks win and hollow takes what is left.",
            "vi": "The two chances are independent; when they add past 100% solid blocks win and hollow takes what is left."
        }
    },
    {
        "key": "blockPadding",
        "type": "number",
        "label": {
            "zh-CN": "单字色块外扩",
            "zh-TW": "單字色塊外擴",
            "en": "Glyph block bleed",
            "in": "Melebar blok huruf",
            "vi": "Khối chữ loang"
        },
        "group": {
            "zh-CN": "亮拍外观（单字）",
            "zh-TW": "亮拍外觀（單字）",
            "en": "On-beat look (per glyph)",
            "in": "Tampilan ketukan (per huruf)",
            "vi": "Diện khi vào nhịp (từng chữ)"
        },
        "min": 0,
        "max": 20,
        "step": 0.5,
        "defaultValue": 0,
        "description": {
            "zh-CN": "按字号百分比；0 表示紧贴字形墨迹。",
            "zh-TW": "按字號百分比；0 表示緊貼字形墨跡。",
            "en": "Percent of the font size; 0 hugs the glyph ink.",
            "in": "Percent of the font size; 0 hugs the glyph ink.",
            "vi": "Percent of the font size; 0 hugs the glyph ink."
        }
    },
    {
        "key": "blockAlpha",
        "type": "number",
        "label": {
            "zh-CN": "单字色块不透明度",
            "zh-TW": "單字色塊不透明度",
            "en": "Glyph block opacity",
            "in": "Opasitas blok huruf",
            "vi": "Độ mờ khối chữ"
        },
        "group": {
            "zh-CN": "亮拍外观（单字）",
            "zh-TW": "亮拍外觀（單字）",
            "en": "On-beat look (per glyph)",
            "in": "Tampilan ketukan (per huruf)",
            "vi": "Diện khi vào nhịp (từng chữ)"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 100
    },
    {
        "key": "outlineWidth",
        "type": "number",
        "label": {
            "zh-CN": "镂空描边",
            "zh-TW": "鏤空描邊",
            "en": "Hollow stroke",
            "in": "Garis rongga",
            "vi": "Viền rỗng"
        },
        "group": {
            "zh-CN": "亮拍外观（单字）",
            "zh-TW": "亮拍外觀（單字）",
            "en": "On-beat look (per glyph)",
            "in": "Tampilan ketukan (per huruf)",
            "vi": "Diện khi vào nhịp (từng chữ)"
        },
        "min": 0.5,
        "max": 10,
        "step": 0.5,
        "defaultValue": 3.5,
        "description": {
            "zh-CN": "按字号百分比。",
            "zh-TW": "按字號百分比。",
            "en": "Percent of the font size.",
            "in": "Percent of the font size.",
            "vi": "Percent of the font size."
        }
    },
    {
        "key": "hollowLinger",
        "type": "boolean",
        "label": {
            "zh-CN": "保持镂空",
            "zh-TW": "保持鏤空",
            "en": "Stay hollow",
            "in": "Tetap berongga",
            "vi": "Giữ rỗng"
        },
        "group": {
            "zh-CN": "镂空停留",
            "zh-TW": "鏤空停留",
            "en": "Hollow linger",
            "in": "Berongga saat diam",
            "vi": "Rỗng khi dừng"
        },
        "defaultValue": true
    },
    {
        "key": "hollowLingerChance",
        "type": "number",
        "label": {
            "zh-CN": "停留概率",
            "zh-TW": "停留機率",
            "en": "Linger chance",
            "in": "Peluang diam",
            "vi": "Xác suất dừng"
        },
        "group": {
            "zh-CN": "镂空停留",
            "zh-TW": "鏤空停留",
            "en": "Hollow linger",
            "in": "Berongga saat diam",
            "vi": "Rỗng khi dừng"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 35,
        "description": {
            "zh-CN": "每个字被镂空亮拍选中后，按这个概率决定要不要一直保持描边；没选中镂空的字不受影响。",
            "zh-TW": "每個字被鏤空亮拍選中後，按這個機率決定要不要一直保持描邊；沒選中鏤空的字不受影響。",
            "en": "Once a glyph is picked for a hollow on-beat, this chance decides whether it keeps its stroke; unpicked glyphs are unaffected.",
            "in": "Once a glyph is picked for a hollow on-beat, this chance decides whether it keeps its stroke; unpicked glyphs are unaffected.",
            "vi": "Once a glyph is picked for a hollow on-beat, this chance decides whether it keeps its stroke; unpicked glyphs are unaffected."
        }
    },
    {
        "key": "hollowLingerDuration",
        "type": "number",
        "label": {
            "zh-CN": "停留时长",
            "zh-TW": "停留時長",
            "en": "Linger length",
            "in": "Durasi diam",
            "vi": "Thời lượng dừng"
        },
        "group": {
            "zh-CN": "镂空停留",
            "zh-TW": "鏤空停留",
            "en": "Hollow linger",
            "in": "Berongga saat diam",
            "vi": "Rỗng khi dừng"
        },
        "min": 0,
        "max": 8,
        "step": 0.1,
        "defaultValue": 0,
        "description": {
            "zh-CN": "0 表示从最后一次镂空亮拍一直保持到本句退场；大于 0 时按秒收回。",
            "zh-TW": "0 表示從最後一次鏤空亮拍一直保持到本句退場；大於 0 時按秒收回。",
            "en": "0 keeps it from the last hollow on-beat until the line exits; above 0 retracts in seconds.",
            "in": "0 keeps it from the last hollow on-beat until the line exits; above 0 retracts in seconds.",
            "vi": "0 keeps it from the last hollow on-beat until the line exits; above 0 retracts in seconds."
        }
    },
    {
        "key": "marquee",
        "type": "boolean",
        "label": {
            "zh-CN": "整句跑马框",
            "zh-TW": "整句跑馬框",
            "en": "Whole-line marquee",
            "in": "Bingkai berjalan sebaris",
            "vi": "Khung chạy cả dòng"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "defaultValue": true
    },
    {
        "key": "marqueeChance",
        "type": "number",
        "label": {
            "zh-CN": "触发概率",
            "zh-TW": "觸發機率",
            "en": "Trigger chance",
            "in": "Peluang picu",
            "vi": "Xác suất kích hoạt"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 25,
        "description": {
            "zh-CN": "按镜头种子决定这一整句是否套框；0% 关闭。",
            "zh-TW": "按鏡頭種子決定這一整句是否套框；0% 關閉。",
            "en": "The camera seed decides whether the whole line gets a frame; 0% turns it off.",
            "in": "The camera seed decides whether the whole line gets a frame; 0% turns it off.",
            "vi": "The camera seed decides whether the whole line gets a frame; 0% turns it off."
        }
    },
    {
        "key": "marqueeDuration",
        "type": "number",
        "label": {
            "zh-CN": "环绕时长",
            "zh-TW": "環繞時長",
            "en": "Orbit length",
            "in": "Durasi orbit",
            "vi": "Thời lượng quay quanh"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 0.8,
        "max": 12,
        "step": 0.1,
        "defaultValue": 1.6,
        "description": {
            "zh-CN": "图样沿外框运行一整圈所需的时间；越短跑得越快，不同样式的具体轨迹由样式决定。",
            "zh-TW": "圖樣沿外框執行一整圈所需的時間；越短跑得越快，不同樣式的具體軌跡由樣式決定。",
            "en": "Time for the pattern to run one lap around the frame; shorter runs faster, and each style defines its own path.",
            "in": "Time for the pattern to run one lap around the frame; shorter runs faster, and each style defines its own path.",
            "vi": "Time for the pattern to run one lap around the frame; shorter runs faster, and each style defines its own path."
        }
    },
    {
        "key": "marqueeLength",
        "type": "number",
        "label": {
            "zh-CN": "光线长度",
            "zh-TW": "光線長度",
            "en": "Light length",
            "in": "Panjang cahaya",
            "vi": "Độ dài sáng"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 5,
        "max": 45,
        "step": 1,
        "defaultValue": 10,
        "description": {
            "zh-CN": "图样主线占整圈周长的比例；彗尾/拖尾类会变成尾长，虚线类会改变划线长度，整宽类不受影响。",
            "zh-TW": "圖樣主線佔整圈周長的比例；彗尾/拖尾類會變成尾長，虛線類會改變劃線長度，整寬類不受影響。",
            "en": "Share of the lap the main line takes; comet/trail styles turn it into tail length, dashed styles change dash length, full-width styles ignore it.",
            "in": "Share of the lap the main line takes; comet/trail styles turn it into tail length, dashed styles change dash length, full-width styles ignore it.",
            "vi": "Share of the lap the main line takes; comet/trail styles turn it into tail length, dashed styles change dash length, full-width styles ignore it."
        }
    },
    {
        "key": "marqueePadding",
        "type": "number",
        "label": {
            "zh-CN": "外框外扩",
            "zh-TW": "外框外擴",
            "en": "Frame bleed",
            "in": "Melebar bingkai",
            "vi": "Khung loang"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 0,
        "max": 2,
        "step": 0.1,
        "defaultValue": 0.1,
        "description": {
            "zh-CN": "外框在整句包围盒外再放大的距离；按字号计。",
            "zh-TW": "外框在整句包圍盒外再放大的距離；按字號計。",
            "en": "How far the frame is inflated outside the line’s bounding box, in font sizes.",
            "in": "How far the frame is inflated outside the line’s bounding box, in font sizes.",
            "vi": "How far the frame is inflated outside the line’s bounding box, in font sizes."
        }
    },
    {
        "key": "marqueeWidth",
        "type": "number",
        "label": {
            "zh-CN": "光线宽度",
            "zh-TW": "光線寬度",
            "en": "Light width",
            "in": "Lebar cahaya",
            "vi": "Độ rộng sáng"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 1,
        "max": 20,
        "step": 0.5,
        "defaultValue": 6.5,
        "description": {
            "zh-CN": "光线粗细，按字号百分比；辉光会跟着变粗。",
            "zh-TW": "光線粗細，按字號百分比；輝光會跟著變粗。",
            "en": "Light thickness as a percent of the font size; the glow thickens with it.",
            "in": "Light thickness as a percent of the font size; the glow thickens with it.",
            "vi": "Light thickness as a percent of the font size; the glow thickens with it."
        }
    },
    {
        "key": "marqueeGlow",
        "type": "number",
        "label": {
            "zh-CN": "辉光强度",
            "zh-TW": "輝光強度",
            "en": "Glow strength",
            "in": "Kekuatan cahaya",
            "vi": "Độ mạnh quầng"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 90,
        "description": {
            "zh-CN": "光线背后的柔光；0% 只剩硬边线。",
            "zh-TW": "光線背後的柔光；0% 只剩硬邊線。",
            "en": "Soft light behind the beam; 0% leaves only the hard edge.",
            "in": "Soft light behind the beam; 0% leaves only the hard edge.",
            "vi": "Soft light behind the beam; 0% leaves only the hard edge."
        }
    },
    {
        "key": "marqueeEntryDelay",
        "type": "number",
        "label": {
            "zh-CN": "入场延后",
            "zh-TW": "入場延後",
            "en": "Entrance delay",
            "in": "Tunda masuk",
            "vi": "Trễ khi vào"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 0,
        "max": 2,
        "step": 0.02,
        "defaultValue": 0.08,
        "description": {
            "zh-CN": "从本句第一个字起唱，到外框开始出现之间的等待。",
            "zh-TW": "從本句第一個字起唱，到外框開始出現之間的等待。",
            "en": "Wait from the first glyph’s onset until the frame starts to appear.",
            "in": "Wait from the first glyph’s onset until the frame starts to appear.",
            "vi": "Wait from the first glyph’s onset until the frame starts to appear."
        }
    },
    {
        "key": "marqueeEntryFade",
        "type": "number",
        "label": {
            "zh-CN": "入场时长",
            "zh-TW": "入場時長",
            "en": "Entrance length",
            "in": "Durasi masuk",
            "vi": "Thời lượng vào"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 0.05,
        "max": 2,
        "step": 0.01,
        "defaultValue": 0.32,
        "description": {
            "zh-CN": "外框从透明到完全显示所用时间；越短越硬，越长越柔。",
            "zh-TW": "外框從透明到完全顯示所用時間；越短越硬，越長越柔。",
            "en": "Time for the frame to go from transparent to fully shown; shorter is harder, longer is softer.",
            "in": "Time for the frame to go from transparent to fully shown; shorter is harder, longer is softer.",
            "vi": "Time for the frame to go from transparent to fully shown; shorter is harder, longer is softer."
        }
    },
    {
        "key": "marqueeEntryScale",
        "type": "number",
        "label": {
            "zh-CN": "起始缩放",
            "zh-TW": "起始縮放",
            "en": "Start scale",
            "in": "Skala awal",
            "vi": "Tỉ lệ đầu"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 0.6,
        "max": 1.4,
        "step": 0.01,
        "defaultValue": 1.4,
        "description": {
            "zh-CN": "外框出现时的初始尺寸；1.00 为原尺寸，小于 1 时从框心略微展开，大于 1 时收回。",
            "zh-TW": "外框出現時的初始尺寸；1.00 為原尺寸，小於 1 時從框心略微展開，大於 1 時收回。",
            "en": "Initial frame size; 1.00 is the real size, below 1 opens out from the centre, above 1 retracts.",
            "in": "Initial frame size; 1.00 is the real size, below 1 opens out from the centre, above 1 retracts.",
            "vi": "Initial frame size; 1.00 is the real size, below 1 opens out from the centre, above 1 retracts."
        }
    },
    {
        "key": "marqueeRun",
        "type": "number",
        "label": {
            "zh-CN": "运动时长",
            "zh-TW": "運動時長",
            "en": "Motion length",
            "in": "Durasi gerak",
            "vi": "Thời lượng chuyển động"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 0,
        "max": 30,
        "step": 0.1,
        "defaultValue": 0.8,
        "description": {
            "zh-CN": "从外框出现开始匀速环绕多久，之后进入刹停；0 表示本句内一直环绕。",
            "zh-TW": "從外框出現開始勻速環繞多久，之後進入剎停；0 表示本句內一直環繞。",
            "en": "How long it orbits at a constant rate after appearing, then it brakes; 0 keeps orbiting for the whole line.",
            "in": "How long it orbits at a constant rate after appearing, then it brakes; 0 keeps orbiting for the whole line.",
            "vi": "How long it orbits at a constant rate after appearing, then it brakes; 0 keeps orbiting for the whole line."
        }
    },
    {
        "key": "marqueeBrake",
        "type": "number",
        "label": {
            "zh-CN": "刹停时长",
            "zh-TW": "剎停時長",
            "en": "Brake length",
            "in": "Durasi rem",
            "vi": "Thời lượng hãm"
        },
        "group": {
            "zh-CN": "跑马框",
            "zh-TW": "跑馬框",
            "en": "Marquee frame",
            "in": "Bingkai berjalan",
            "vi": "Khung chạy chữ"
        },
        "min": 0.1,
        "max": 8,
        "step": 0.1,
        "defaultValue": 1,
        "description": {
            "zh-CN": "刹停阶段速度从当前值缓降到 0 所用时间；停住后图样原地不动，直到本句退场。",
            "zh-TW": "剎停階段速度從當前值緩降到 0 所用時間；停住後圖樣原地不動，直到本句退場。",
            "en": "Time to ease from the current speed to 0 while braking; once stopped the pattern holds until the line exits.",
            "in": "Time to ease from the current speed to 0 while braking; once stopped the pattern holds until the line exits.",
            "vi": "Time to ease from the current speed to 0 while braking; once stopped the pattern holds until the line exits."
        }
    },
    {
        "key": "bottomLine",
        "type": "boolean",
        "label": {
            "zh-CN": "单条底部光线",
            "zh-TW": "單條底部光線",
            "en": "Single bottom light",
            "in": "Satu cahaya bawah",
            "vi": "Một dải sáng đáy"
        },
        "group": {
            "zh-CN": "底部光线",
            "zh-TW": "底部光線",
            "en": "Bottom light",
            "in": "Cahaya bawah",
            "vi": "Ánh sáng đáy"
        },
        "defaultValue": true
    },
    {
        "key": "bottomLineChance",
        "type": "number",
        "label": {
            "zh-CN": "触发概率",
            "zh-TW": "觸發機率",
            "en": "Trigger chance",
            "in": "Peluang picu",
            "vi": "Xác suất kích hoạt"
        },
        "group": {
            "zh-CN": "底部光线",
            "zh-TW": "底部光線",
            "en": "Bottom light",
            "in": "Cahaya bawah",
            "vi": "Ánh sáng đáy"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 100,
        "description": {
            "zh-CN": "按镜头种子决定这一整句是否出现底部光线；与跑马框各自独立。",
            "zh-TW": "按鏡頭種子決定這一整句是否出現底部光線；與跑馬框各自獨立。",
            "en": "The camera seed decides whether the line gets a bottom light; independent of the marquee frame.",
            "in": "The camera seed decides whether the line gets a bottom light; independent of the marquee frame.",
            "vi": "The camera seed decides whether the line gets a bottom light; independent of the marquee frame."
        }
    },
    {
        "key": "bottomLineLength",
        "type": "number",
        "label": {
            "zh-CN": "线长",
            "zh-TW": "線長",
            "en": "Line length",
            "in": "Panjang garis",
            "vi": "Độ dài nét"
        },
        "group": {
            "zh-CN": "底部光线",
            "zh-TW": "底部光線",
            "en": "Bottom light",
            "in": "Cahaya bawah",
            "vi": "Ánh sáng đáy"
        },
        "min": 10,
        "max": 100,
        "step": 1,
        "defaultValue": 52,
        "description": {
            "zh-CN": "光线长度占整句宽度的比例；100% 与整句同宽。",
            "zh-TW": "光線長度佔整句寬度的比例；100% 與整句同寬。",
            "en": "Light length as a share of the line width; 100% spans the whole line.",
            "in": "Light length as a share of the line width; 100% spans the whole line.",
            "vi": "Light length as a share of the line width; 100% spans the whole line."
        }
    },
    {
        "key": "bottomLineWidth",
        "type": "number",
        "label": {
            "zh-CN": "线宽",
            "zh-TW": "線寬",
            "en": "Line width",
            "in": "Lebar garis",
            "vi": "Độ rộng nét"
        },
        "group": {
            "zh-CN": "底部光线",
            "zh-TW": "底部光線",
            "en": "Bottom light",
            "in": "Cahaya bawah",
            "vi": "Ánh sáng đáy"
        },
        "min": 1,
        "max": 20,
        "step": 0.5,
        "defaultValue": 5,
        "description": {
            "zh-CN": "光线粗细，按字号百分比；辉光会跟着变粗。",
            "zh-TW": "光線粗細，按字號百分比；輝光會跟著變粗。",
            "en": "Light thickness as a percent of the font size; the glow thickens with it.",
            "in": "Light thickness as a percent of the font size; the glow thickens with it.",
            "vi": "Light thickness as a percent of the font size; the glow thickens with it."
        }
    },
    {
        "key": "bottomLineGlow",
        "type": "number",
        "label": {
            "zh-CN": "辉光强度",
            "zh-TW": "輝光強度",
            "en": "Glow strength",
            "in": "Kekuatan cahaya",
            "vi": "Độ mạnh quầng"
        },
        "group": {
            "zh-CN": "底部光线",
            "zh-TW": "底部光線",
            "en": "Bottom light",
            "in": "Cahaya bawah",
            "vi": "Ánh sáng đáy"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 82,
        "description": {
            "zh-CN": "光线背后的柔光；0% 只剩硬边线。",
            "zh-TW": "光線背後的柔光；0% 只剩硬邊線。",
            "en": "Soft light behind the beam; 0% leaves only the hard edge.",
            "in": "Soft light behind the beam; 0% leaves only the hard edge.",
            "vi": "Soft light behind the beam; 0% leaves only the hard edge."
        }
    },
    {
        "key": "bottomLineOffset",
        "type": "number",
        "label": {
            "zh-CN": "离文字距离",
            "zh-TW": "離文字距離",
            "en": "Distance from text",
            "in": "Jarak dari teks",
            "vi": "Khoảng cách tới chữ"
        },
        "group": {
            "zh-CN": "底部光线",
            "zh-TW": "底部光線",
            "en": "Bottom light",
            "in": "Cahaya bawah",
            "vi": "Ánh sáng đáy"
        },
        "min": 0,
        "max": 2,
        "step": 0.1,
        "defaultValue": 0.4,
        "description": {
            "zh-CN": "光线在整句包围盒下方多远；按字号计。",
            "zh-TW": "光線在整句包圍盒下方多遠；按字號計。",
            "en": "How far below the line’s bounding box the light sits, in font sizes.",
            "in": "How far below the line’s bounding box the light sits, in font sizes.",
            "vi": "How far below the line’s bounding box the light sits, in font sizes."
        }
    },
    {
        "key": "bottomLineSpeed",
        "type": "number",
        "label": {
            "zh-CN": "往返时长",
            "zh-TW": "往返時長",
            "en": "Round-trip length",
            "in": "Durasi bolak-balik",
            "vi": "Thời lượng khứ hồi"
        },
        "group": {
            "zh-CN": "底部光线",
            "zh-TW": "底部光線",
            "en": "Bottom light",
            "in": "Cahaya bawah",
            "vi": "Ánh sáng đáy"
        },
        "min": 0.5,
        "max": 20,
        "step": 0.1,
        "defaultValue": 1.4,
        "description": {
            "zh-CN": "光线在整句宽度内左右往返一次的时间；两端缓入缓出。",
            "zh-TW": "光線在整句寬度內左右往返一次的時間；兩端緩入緩出。",
            "en": "Time for one left-right round trip across the line; it eases in and out at both ends.",
            "in": "Time for one left-right round trip across the line; it eases in and out at both ends.",
            "vi": "Time for one left-right round trip across the line; it eases in and out at both ends."
        }
    },
    {
        "key": "bottomLineRun",
        "type": "number",
        "label": {
            "zh-CN": "运动时长",
            "zh-TW": "運動時長",
            "en": "Motion length",
            "in": "Durasi gerak",
            "vi": "Thời lượng chuyển động"
        },
        "group": {
            "zh-CN": "底部光线",
            "zh-TW": "底部光線",
            "en": "Bottom light",
            "in": "Cahaya bawah",
            "vi": "Ánh sáng đáy"
        },
        "min": 0,
        "max": 30,
        "step": 0.1,
        "defaultValue": 1,
        "description": {
            "zh-CN": "从光线出现开始往返多久，之后进入刹停；0 表示本句内一直往返。",
            "zh-TW": "從光線出現開始往返多久，之後進入剎停；0 表示本句內一直往返。",
            "en": "How long it travels after appearing, then it brakes; 0 keeps travelling for the whole line.",
            "in": "How long it travels after appearing, then it brakes; 0 keeps travelling for the whole line.",
            "vi": "How long it travels after appearing, then it brakes; 0 keeps travelling for the whole line."
        }
    },
    {
        "key": "bottomLineBrake",
        "type": "number",
        "label": {
            "zh-CN": "刹停时长",
            "zh-TW": "剎停時長",
            "en": "Brake length",
            "in": "Durasi rem",
            "vi": "Thời lượng hãm"
        },
        "group": {
            "zh-CN": "底部光线",
            "zh-TW": "底部光線",
            "en": "Bottom light",
            "in": "Cahaya bawah",
            "vi": "Ánh sáng đáy"
        },
        "min": 0.1,
        "max": 8,
        "step": 0.1,
        "defaultValue": 0.9,
        "description": {
            "zh-CN": "刹停阶段速度从当前值缓降到 0 所用时间；停住后光线原地不动，直到本句退场。",
            "zh-TW": "剎停階段速度從當前值緩降到 0 所用時間；停住後光線原地不動，直到本句退場。",
            "en": "Time to ease from the current speed to 0 while braking; once stopped the light holds until the line exits.",
            "in": "Time to ease from the current speed to 0 while braking; once stopped the light holds until the line exits.",
            "vi": "Time to ease from the current speed to 0 while braking; once stopped the light holds until the line exits."
        }
    },
    {
        "key": "bottomLineFade",
        "type": "number",
        "label": {
            "zh-CN": "入场时长",
            "zh-TW": "入場時長",
            "en": "Entrance length",
            "in": "Durasi masuk",
            "vi": "Thời lượng vào"
        },
        "group": {
            "zh-CN": "底部光线",
            "zh-TW": "底部光線",
            "en": "Bottom light",
            "in": "Cahaya bawah",
            "vi": "Ánh sáng đáy"
        },
        "min": 0.05,
        "max": 2,
        "step": 0.01,
        "defaultValue": 0.42,
        "description": {
            "zh-CN": "光线从透明到完全显示所用时间。",
            "zh-TW": "光線從透明到完全顯示所用時間。",
            "en": "Time for the light to go from transparent to fully shown.",
            "in": "Time for the light to go from transparent to fully shown.",
            "vi": "Time for the light to go from transparent to fully shown."
        }
    },
    {
        "key": "lineBlockChance",
        "type": "number",
        "label": {
            "zh-CN": "触发概率",
            "zh-TW": "觸發機率",
            "en": "Trigger chance",
            "in": "Peluang picu",
            "vi": "Xác suất kích hoạt"
        },
        "group": {
            "zh-CN": "整句覆盖",
            "zh-TW": "整句覆蓋",
            "en": "Whole-line cover",
            "in": "Penutup sebaris",
            "vi": "Phủ cả dòng"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 29,
        "description": {
            "zh-CN": "按镜头种子决定这一整句是否出现覆盖整行的色块；0% 关闭。",
            "zh-TW": "按鏡頭種子決定這一整句是否出現覆蓋整行的色塊；0% 關閉。",
            "en": "The camera seed decides whether the line gets a covering block; 0% turns it off.",
            "in": "The camera seed decides whether the line gets a covering block; 0% turns it off.",
            "vi": "The camera seed decides whether the line gets a covering block; 0% turns it off."
        }
    },
    {
        "key": "lineBlockPadding",
        "type": "number",
        "label": {
            "zh-CN": "整句色块外扩",
            "zh-TW": "整句色塊外擴",
            "en": "Line block bleed",
            "in": "Melebar blok baris",
            "vi": "Khối dòng loang"
        },
        "group": {
            "zh-CN": "整句覆盖",
            "zh-TW": "整句覆蓋",
            "en": "Whole-line cover",
            "in": "Penutup sebaris",
            "vi": "Phủ cả dòng"
        },
        "min": 0,
        "max": 20,
        "step": 0.5,
        "defaultValue": 0,
        "description": {
            "zh-CN": "与单字色块分开设置；按字号百分比。",
            "zh-TW": "與單字色塊分開設定；按字號百分比。",
            "en": "Set separately from the per-glyph block; percent of the font size.",
            "in": "Set separately from the per-glyph block; percent of the font size.",
            "vi": "Set separately from the per-glyph block; percent of the font size."
        }
    },
    {
        "key": "lineBlockAlpha",
        "type": "number",
        "label": {
            "zh-CN": "整句色块不透明度",
            "zh-TW": "整句色塊不透明度",
            "en": "Line block opacity",
            "in": "Opasitas blok baris",
            "vi": "Độ mờ khối dòng"
        },
        "group": {
            "zh-CN": "整句覆盖",
            "zh-TW": "整句覆蓋",
            "en": "Whole-line cover",
            "in": "Penutup sebaris",
            "vi": "Phủ cả dòng"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 100
    },
    {
        "key": "lineBlockSweep",
        "type": "number",
        "label": {
            "zh-CN": "扫过时长",
            "zh-TW": "掃過時長",
            "en": "Sweep length",
            "in": "Durasi sapuan",
            "vi": "Thời lượng quét"
        },
        "group": {
            "zh-CN": "整句覆盖",
            "zh-TW": "整句覆蓋",
            "en": "Whole-line cover",
            "in": "Penutup sebaris",
            "vi": "Phủ cả dòng"
        },
        "min": 0.1,
        "max": 3,
        "step": 0.05,
        "defaultValue": 0.45,
        "description": {
            "zh-CN": "入场后色块用这段时间扫过整句并消失；横排从左到右，竖排从上到下。",
            "zh-TW": "入場後色塊用這段時間掃過整句並消失；橫排從左到右，豎排從上到下。",
            "en": "After entering, the block sweeps the line in this time and disappears; left to right for horizontal, top to bottom for vertical.",
            "in": "After entering, the block sweeps the line in this time and disappears; left to right for horizontal, top to bottom for vertical.",
            "vi": "After entering, the block sweeps the line in this time and disappears; left to right for horizontal, top to bottom for vertical."
        }
    },
    {
        "key": "glowColorMode",
        "type": "select",
        "label": {
            "zh-CN": "色带跟随",
            "zh-TW": "色帶跟隨",
            "en": "Band source",
            "in": "Sumber pita warna",
            "vi": "Nguồn dải màu"
        },
        "group": {
            "zh-CN": "辉光",
            "zh-TW": "輝光",
            "en": "Glow",
            "in": "Cahaya",
            "vi": "Quầng sáng"
        },
        "options": [
            {
                "value": "keyword",
                "label": {
                    "zh-CN": "跟随重点词",
                    "zh-TW": "跟隨重點詞",
                    "en": "Follow keywords",
                    "in": "Ikuti kata kunci",
                    "vi": "Theo từ khoá"
                }
            },
            {
                "value": "custom",
                "label": {
                    "zh-CN": "自定义",
                    "zh-TW": "自訂",
                    "en": "Custom",
                    "in": "Khusus",
                    "vi": "Tuỳ chỉnh"
                }
            }
        ],
        "defaultValue": "keyword"
    },
    {
        "key": "glowStrength",
        "type": "number",
        "label": {
            "zh-CN": "辉光强度",
            "zh-TW": "輝光強度",
            "en": "Glow strength",
            "in": "Kekuatan cahaya",
            "vi": "Độ mạnh quầng"
        },
        "group": {
            "zh-CN": "辉光",
            "zh-TW": "輝光",
            "en": "Glow",
            "in": "Cahaya",
            "vi": "Quầng sáng"
        },
        "min": 0,
        "max": 200,
        "step": 1,
        "defaultValue": 91,
        "description": {
            "zh-CN": "乘在重合的重点词辉光上；0% 关闭所有辉光。",
            "zh-TW": "乘在重合的重點詞輝光上；0% 關閉所有輝光。",
            "en": "Multiplies the glow on overlapping keywords; 0% turns all glow off.",
            "in": "Multiplies the glow on overlapping keywords; 0% turns all glow off.",
            "vi": "Multiplies the glow on overlapping keywords; 0% turns all glow off."
        }
    },
    {
        "key": "glowRadius",
        "type": "number",
        "label": {
            "zh-CN": "辉光半径",
            "zh-TW": "輝光半徑",
            "en": "Glow radius",
            "in": "Radius cahaya",
            "vi": "Bán kính quầng"
        },
        "group": {
            "zh-CN": "辉光",
            "zh-TW": "輝光",
            "en": "Glow",
            "in": "Cahaya",
            "vi": "Quầng sáng"
        },
        "min": 20,
        "max": 300,
        "step": 1,
        "defaultValue": 300,
        "description": {
            "zh-CN": "柔光扩散范围；越大越柔，也越吃性能。",
            "zh-TW": "柔光擴散範圍；越大越柔，也越吃效能。",
            "en": "How far the soft light spreads; larger is softer and heavier.",
            "in": "How far the soft light spreads; larger is softer and heavier.",
            "vi": "How far the soft light spreads; larger is softer and heavier."
        }
    },
    {
        "key": "glowPlain",
        "type": "number",
        "label": {
            "zh-CN": "普通字比例",
            "zh-TW": "普通字比例",
            "en": "Plain glyph share",
            "in": "Porsi huruf biasa",
            "vi": "Tỉ lệ chữ thường"
        },
        "group": {
            "zh-CN": "辉光",
            "zh-TW": "輝光",
            "en": "Glow",
            "in": "Cahaya",
            "vi": "Quầng sáng"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 51,
        "description": {
            "zh-CN": "普通字相对重点词的亮度；100% 与重点词一样亮。",
            "zh-TW": "普通字相對重點詞的亮度；100% 與重點詞一樣亮。",
            "en": "Brightness of plain glyphs against keywords; 100% is as bright as a keyword.",
            "in": "Brightness of plain glyphs against keywords; 100% is as bright as a keyword.",
            "vi": "Brightness of plain glyphs against keywords; 100% is as bright as a keyword."
        }
    },
    {
        "key": "glowChance",
        "type": "number",
        "label": {
            "zh-CN": "普通字辉光概率",
            "zh-TW": "普通字輝光機率",
            "en": "Plain glyph glow chance",
            "in": "Peluang cahaya huruf biasa",
            "vi": "Xác suất quầng chữ thường"
        },
        "group": {
            "zh-CN": "辉光",
            "zh-TW": "輝光",
            "en": "Glow",
            "in": "Cahaya",
            "vi": "Quầng sáng"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 21,
        "description": {
            "zh-CN": "重点词始终有辉光；普通字按这个概率随机抽取，100% 每个普通字都有，0% 只有重点词。",
            "zh-TW": "重點詞始終有輝光；普通字按這個機率隨機抽取，100% 每個普通字都有，0% 只有重點詞。",
            "en": "Keywords always glow; plain glyphs are picked with this chance — 100% gives every one a glow, 0% leaves only keywords.",
            "in": "Keywords always glow; plain glyphs are picked with this chance — 100% gives every one a glow, 0% leaves only keywords.",
            "vi": "Keywords always glow; plain glyphs are picked with this chance — 100% gives every one a glow, 0% leaves only keywords."
        }
    },
    {
        "key": "glowColorA",
        "type": "color",
        "label": {
            "zh-CN": "色带 A",
            "zh-TW": "色帶 A",
            "en": "Band A",
            "in": "Pita A",
            "vi": "Dải A"
        },
        "group": {
            "zh-CN": "辉光",
            "zh-TW": "輝光",
            "en": "Glow",
            "in": "Cahaya",
            "vi": "Quầng sáng"
        },
        "defaultValue": "#ff5c8a"
    },
    {
        "key": "glowColorB",
        "type": "color",
        "label": {
            "zh-CN": "色带 B",
            "zh-TW": "色帶 B",
            "en": "Band B",
            "in": "Pita B",
            "vi": "Dải B"
        },
        "group": {
            "zh-CN": "辉光",
            "zh-TW": "輝光",
            "en": "Glow",
            "in": "Cahaya",
            "vi": "Quầng sáng"
        },
        "defaultValue": "#ffd166"
    },
    {
        "key": "glowColorC",
        "type": "color",
        "label": {
            "zh-CN": "色带 C",
            "zh-TW": "色帶 C",
            "en": "Band C",
            "in": "Pita C",
            "vi": "Dải C"
        },
        "group": {
            "zh-CN": "辉光",
            "zh-TW": "輝光",
            "en": "Glow",
            "in": "Cahaya",
            "vi": "Quầng sáng"
        },
        "defaultValue": "#7bdff2"
    },
    {
        "key": "glowFlowSpeed",
        "type": "number",
        "label": {
            "zh-CN": "流动速度",
            "zh-TW": "流動速度",
            "en": "Flow speed",
            "in": "Kecepatan alir",
            "vi": "Tốc độ trôi"
        },
        "group": {
            "zh-CN": "辉光",
            "zh-TW": "輝光",
            "en": "Glow",
            "in": "Cahaya",
            "vi": "Quầng sáng"
        },
        "min": 0,
        "max": 300,
        "step": 5,
        "defaultValue": 100,
        "description": {
            "zh-CN": "色带滚动速度；0% 冻结。",
            "zh-TW": "色帶滾動速度；0% 凍結。",
            "en": "How fast the colour bands scroll; 0% freezes them.",
            "in": "How fast the colour bands scroll; 0% freezes them.",
            "vi": "How fast the colour bands scroll; 0% freezes them."
        }
    },
    {
        "key": "glowFlowScale",
        "type": "number",
        "label": {
            "zh-CN": "色带密度",
            "zh-TW": "色帶密度",
            "en": "Band density",
            "in": "Kepadatan pita",
            "vi": "Mật độ dải"
        },
        "group": {
            "zh-CN": "辉光",
            "zh-TW": "輝光",
            "en": "Glow",
            "in": "Cahaya",
            "vi": "Quầng sáng"
        },
        "min": 30,
        "max": 300,
        "step": 5,
        "defaultValue": 100,
        "description": {
            "zh-CN": "数值越大，色带越窄、重复越密。",
            "zh-TW": "數值越大，色帶越窄、重複越密。",
            "en": "Higher makes the bands narrower and repeat more often.",
            "in": "Higher makes the bands narrower and repeat more often.",
            "vi": "Higher makes the bands narrower and repeat more often."
        }
    },
    {
        "key": "exitSeconds",
        "type": "number",
        "label": {
            "zh-CN": "退场时长",
            "zh-TW": "退場時長",
            "en": "Exit length",
            "in": "Durasi keluar",
            "vi": "Thời lượng ra"
        },
        "group": {
            "zh-CN": "上一句退场",
            "zh-TW": "上一句退場",
            "en": "Previous line exit",
            "in": "Keluar baris sebelumnya",
            "vi": "Dòng trước thoát"
        },
        "min": 0,
        "max": 5,
        "step": 0.1,
        "defaultValue": 0.8,
        "description": {
            "zh-CN": "上一句开始散开到完全消失的时间；0s 表示停留结束后直接消失。只影响文闪，和重合的旧句退场分开。",
            "zh-TW": "上一句開始散開到完全消失的時間；0s 表示停留結束後直接消失。隻影響文閃，和重合的舊句退場分開。",
            "en": "Time for the previous line to scatter and vanish; 0s disappears right after its linger. It only affects this style and is separate from overlapping old lines.",
            "in": "Time for the previous line to scatter and vanish; 0s disappears right after its linger. It only affects this style and is separate from overlapping old lines.",
            "vi": "Time for the previous line to scatter and vanish; 0s disappears right after its linger. It only affects this style and is separate from overlapping old lines."
        }
    },
    {
        "key": "blurDelay",
        "type": "number",
        "label": {
            "zh-CN": "出现完成后延迟",
            "zh-TW": "出現完成後延遲",
            "en": "Delay after appearing",
            "in": "Tunda setelah muncul",
            "vi": "Trễ sau khi hiện"
        },
        "group": {
            "zh-CN": "出现后模糊",
            "zh-TW": "出現後模糊",
            "en": "Blur after appear",
            "in": "Buram setelah muncul",
            "vi": "Nhoè sau khi hiện"
        },
        "min": 0,
        "max": 8,
        "step": 0.1,
        "defaultValue": 0.8,
        "description": {
            "zh-CN": "从这组文字最后一个字落位完成开始计时；0s 表示落位后立刻开始。",
            "zh-TW": "從這組文字最後一個字落位完成開始計時；0s 表示落位後立刻開始。",
            "en": "Timed from when the group’s last glyph lands; 0s starts right after landing.",
            "in": "Timed from when the group’s last glyph lands; 0s starts right after landing.",
            "vi": "Timed from when the group’s last glyph lands; 0s starts right after landing."
        }
    },
    {
        "key": "blurAmount",
        "type": "number",
        "label": {
            "zh-CN": "模糊程度",
            "zh-TW": "模糊程度",
            "en": "Blur amount",
            "in": "Tingkat buram",
            "vi": "Độ nhoè"
        },
        "group": {
            "zh-CN": "出现后模糊",
            "zh-TW": "出現後模糊",
            "en": "Blur after appear",
            "in": "Buram setelah muncul",
            "vi": "Nhoè sau khi hiện"
        },
        "min": 0,
        "max": 100,
        "step": 1,
        "defaultValue": 73,
        "description": {
            "zh-CN": "0% 关闭唱后模糊；参与模糊的仍是原字，不改变歌词。",
            "zh-TW": "0% 關閉唱後模糊；參與模糊的仍是原字，不改變歌詞。",
            "en": "0% turns post-sing blur off; the blurred layer is still the same glyphs, the lyric is unchanged.",
            "in": "0% turns post-sing blur off; the blurred layer is still the same glyphs, the lyric is unchanged.",
            "vi": "0% turns post-sing blur off; the blurred layer is still the same glyphs, the lyric is unchanged."
        }
    },
    {
        "key": "curveX1",
        "type": "number",
        "label": {
            "zh-CN": "入场曲线 · 控制点 1 X",
            "zh-TW": "入場曲線 · 控制點 1 X",
            "en": "Entrance curve · point 1 X",
            "in": "Kurva masuk · titik 1 X",
            "vi": "Đường vào · điểm 1 X"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": 0,
        "max": 1,
        "step": 0.01,
        "defaultValue": 0
    },
    {
        "key": "curveY1",
        "type": "number",
        "label": {
            "zh-CN": "入场曲线 · 控制点 1 Y",
            "zh-TW": "入場曲線 · 控制點 1 Y",
            "en": "Entrance curve · point 1 Y",
            "in": "Kurva masuk · titik 1 Y",
            "vi": "Đường vào · điểm 1 Y"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": -1,
        "max": 2,
        "step": 0.01,
        "defaultValue": 0.9303026153635492
    },
    {
        "key": "curveX2",
        "type": "number",
        "label": {
            "zh-CN": "入场曲线 · 控制点 2 X",
            "zh-TW": "入場曲線 · 控制點 2 X",
            "en": "Entrance curve · point 2 X",
            "in": "Kurva masuk · titik 2 X",
            "vi": "Đường vào · điểm 2 X"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": 0,
        "max": 1,
        "step": 0.01,
        "defaultValue": 0.7945436986962819
    },
    {
        "key": "curveY2",
        "type": "number",
        "label": {
            "zh-CN": "入场曲线 · 控制点 2 Y",
            "zh-TW": "入場曲線 · 控制點 2 Y",
            "en": "Entrance curve · point 2 Y",
            "in": "Kurva masuk · titik 2 Y",
            "vi": "Đường vào · điểm 2 Y"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": -1,
        "max": 2,
        "step": 0.01,
        "defaultValue": 1.0179378337669451
    },
    {
        "key": "cameraCurveX1",
        "type": "number",
        "label": {
            "zh-CN": "镜头移动曲线 · 控制点 1 X",
            "zh-TW": "鏡頭移動曲線 · 控制點 1 X",
            "en": "Camera curve · point 1 X",
            "in": "Kurva kamera · titik 1 X",
            "vi": "Đường camera · điểm 1 X"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": 0,
        "max": 1,
        "step": 0.01,
        "defaultValue": 0.2601802671817158
    },
    {
        "key": "cameraCurveY1",
        "type": "number",
        "label": {
            "zh-CN": "镜头移动曲线 · 控制点 1 Y",
            "zh-TW": "鏡頭移動曲線 · 控制點 1 Y",
            "en": "Camera curve · point 1 Y",
            "in": "Kurva kamera · titik 1 Y",
            "vi": "Đường camera · điểm 1 Y"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": -1,
        "max": 2,
        "step": 0.01,
        "defaultValue": -0.0001369300287552555
    },
    {
        "key": "cameraCurveX2",
        "type": "number",
        "label": {
            "zh-CN": "镜头移动曲线 · 控制点 2 X",
            "zh-TW": "鏡頭移動曲線 · 控制點 2 X",
            "en": "Camera curve · point 2 X",
            "in": "Kurva kamera · titik 2 X",
            "vi": "Đường camera · điểm 2 X"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": 0,
        "max": 1,
        "step": 0.01,
        "defaultValue": 0.5048285852245291
    },
    {
        "key": "cameraCurveY2",
        "type": "number",
        "label": {
            "zh-CN": "镜头移动曲线 · 控制点 2 Y",
            "zh-TW": "鏡頭移動曲線 · 控制點 2 Y",
            "en": "Camera curve · point 2 Y",
            "in": "Kurva kamera · titik 2 Y",
            "vi": "Đường camera · điểm 2 Y"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": -1,
        "max": 2,
        "step": 0.01,
        "defaultValue": 1.002190880460085
    },
    {
        "key": "cameraZoomCurveX1",
        "type": "number",
        "label": {
            "zh-CN": "镜头缩放曲线 · 控制点 1 X",
            "zh-TW": "鏡頭縮放曲線 · 控制點 1 X",
            "en": "Zoom curve · point 1 X",
            "in": "Kurva zoom · titik 1 X",
            "vi": "Đường zoom · điểm 1 X"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": 0,
        "max": 1,
        "step": 0.01,
        "defaultValue": 0.49839047159182354
    },
    {
        "key": "cameraZoomCurveY1",
        "type": "number",
        "label": {
            "zh-CN": "镜头缩放曲线 · 控制点 1 Y",
            "zh-TW": "鏡頭縮放曲線 · 控制點 1 Y",
            "en": "Zoom curve · point 1 Y",
            "in": "Kurva zoom · titik 1 Y",
            "vi": "Đường zoom · điểm 1 Y"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": -1,
        "max": 2,
        "step": 0.01,
        "defaultValue": 0.033410927016294556
    },
    {
        "key": "cameraZoomCurveX2",
        "type": "number",
        "label": {
            "zh-CN": "镜头缩放曲线 · 控制点 2 X",
            "zh-TW": "鏡頭縮放曲線 · 控制點 2 X",
            "en": "Zoom curve · point 2 X",
            "in": "Kurva zoom · titik 2 X",
            "vi": "Đường zoom · điểm 2 X"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": 0,
        "max": 1,
        "step": 0.01,
        "defaultValue": 0.45010461934653145
    },
    {
        "key": "cameraZoomCurveY2",
        "type": "number",
        "label": {
            "zh-CN": "镜头缩放曲线 · 控制点 2 Y",
            "zh-TW": "鏡頭縮放曲線 · 控制點 2 Y",
            "en": "Zoom curve · point 2 Y",
            "in": "Kurva zoom · titik 2 Y",
            "vi": "Đường zoom · điểm 2 Y"
        },
        "group": {
            "zh-CN": "曲线",
            "zh-TW": "曲線",
            "en": "Curves",
            "in": "Kurva",
            "vi": "Đường cong"
        },
        "min": -1,
        "max": 2,
        "step": 0.01,
        "defaultValue": 1.0193071340544981
    }
];
