/**
 * 失真频道界面文案（zh-CN / zh-TW / en / in / vi）。键为中文原文，缺译时回退英文再回退原文。
 *
 * 设置 schema 的 label / group / description / options、面板标签、提示、按钮、错误提示都以这里的
 * 中文原文为键。`scripts/check-i18n.mjs`（开发时在 signal-work）会核对每个键都有四种译文。
 */
export const LOCALES = Object.freeze(['zh-CN', 'zh-TW', 'en', 'in', 'vi']);

export const STRINGS = {
    // ── 模组 / 错误 ─────────────────────────────────────────────
    '失真频道': { 'zh-TW': '失真頻道', en: 'Signal Channel', in: 'Saluran Sinyal', vi: 'Kênh Tín Hiệu' },
    'WebGL 不可用，失真频道暂时无法显示。': {
        'zh-TW': 'WebGL 無法使用，失真頻道暫時無法顯示。',
        en: 'WebGL is unavailable, so Signal Channel cannot be shown right now.',
        in: 'WebGL tidak tersedia, jadi Saluran Sinyal belum dapat ditampilkan.',
        vi: 'WebGL không khả dụng nên Kênh Tín Hiệu tạm thời không thể hiển thị.',
    },
    '失真频道舞台加载失败，请稍后重试或换一个浏览器。': {
        'zh-TW': '失真頻道舞台載入失敗，請稍後重試或換一個瀏覽器。',
        en: 'The Signal Channel stage failed to load. Try again later or use another browser.',
        in: 'Panggung Saluran Sinyal gagal dimuat. Coba lagi nanti atau gunakan peramban lain.',
        vi: 'Không thể tải sân khấu Kênh Tín Hiệu. Hãy thử lại sau hoặc dùng trình duyệt khác.',
    },

    // ── 分页 / 分组 ─────────────────────────────────────────────
    '频道': { 'zh-TW': '頻道', en: 'Channel', in: 'Saluran', vi: 'Kênh' },
    '配色': { 'zh-TW': '配色', en: 'Palette', in: 'Palet', vi: 'Bảng màu' },
    '灯光': { 'zh-TW': '燈光', en: 'Lighting', in: 'Pencahayaan', vi: 'Ánh sáng' },
    '镜头': { 'zh-TW': '鏡頭', en: 'Camera', in: 'Kamera', vi: 'Máy quay' },
    '撞击': { 'zh-TW': '撞擊', en: 'Impact', in: 'Benturan', vi: 'Va chạm' },
    '背景': { 'zh-TW': '背景', en: 'Background', in: 'Latar belakang', vi: 'Nền' },
    '舞台配色': { 'zh-TW': '舞台配色', en: 'Stage palette', in: 'Palet panggung', vi: 'Bảng màu sân khấu' },
    '电视画面': { 'zh-TW': '電視畫面', en: 'TV picture', in: 'Gambar TV', vi: 'Hình TV' },
    '故障切换': { 'zh-TW': '故障切換', en: 'Glitch switching', in: 'Pergantian glitch', vi: 'Chuyển lỗi' },
    '镜头节奏': { 'zh-TW': '鏡頭節奏', en: 'Camera rhythm', in: 'Irama kamera', vi: 'Nhịp máy quay' },
    '镜头特效': { 'zh-TW': '鏡頭特效', en: 'Camera effects', in: 'Efek kamera', vi: 'Hiệu ứng máy quay' },
    '镜头撞击': { 'zh-TW': '鏡頭撞擊', en: 'Camera impact', in: 'Benturan kamera', vi: 'Va chạm máy quay' },
    '舞台灯光': { 'zh-TW': '舞台燈光', en: 'Stage lighting', in: 'Pencahayaan panggung', vi: 'Đèn sân khấu' },
    '灯光样式': { 'zh-TW': '燈光樣式', en: 'Light styles', in: 'Gaya lampu', vi: 'Kiểu đèn' },
    '吊顶灯具': { 'zh-TW': '吊頂燈具', en: 'Ceiling lamps', in: 'Lampu langit-langit', vi: 'Đèn trần' },

    // ── 开关 / 选项 ─────────────────────────────────────────────
    '开启': { 'zh-TW': '開啟', en: 'On', in: 'Nyala', vi: 'Bật' },
    '关闭': { 'zh-TW': '關閉', en: 'Off', in: 'Mati', vi: 'Tắt' },
    '透明背景': { 'zh-TW': '透明背景', en: 'Transparent background', in: 'Latar belakang transparan', vi: 'Nền trong suốt' },
    '随机配色': { 'zh-TW': '隨機配色', en: 'Random palette', in: 'Palet acak', vi: 'Bảng màu ngẫu nhiên' },
    '跟随封面': { 'zh-TW': '跟隨封面', en: 'Follow cover art', in: 'Ikuti sampul', vi: 'Theo ảnh bìa' },
    '反色开场': { 'zh-TW': '反色開場', en: 'Invert opening', in: 'Balik pembuka', vi: 'Đảo màu mở đầu' },
    '配色方式': { 'zh-TW': '配色方式', en: 'Colour mode', in: 'Mode warna', vi: 'Cách phối màu' },
    '冷光开场': { 'zh-TW': '冷光開場', en: 'Cool opening', in: 'Pembuka dingin', vi: 'Mở đầu tông lạnh' },
    '暖光开场': { 'zh-TW': '暖光開場', en: 'Warm opening', in: 'Pembuka hangat', vi: 'Mở đầu tông ấm' },
    '电视故障': { 'zh-TW': '電視故障', en: 'TV glitch', in: 'Glitch TV', vi: 'Lỗi TV' },
    '电视频闪概率': { 'zh-TW': '電視頻閃機率', en: 'TV flicker chance', in: 'Peluang kelip TV', vi: 'Xác suất nhấp nháy TV' },
    '文字出入场': { 'zh-TW': '文字出入場', en: 'Text enter/exit', in: 'Masuk/keluar teks', vi: 'Hiệu ứng vào/ra chữ' },
    '歌词背景': { 'zh-TW': '歌詞背景', en: 'Lyric backdrop', in: 'Latar lirik', vi: 'Nền lời hát' },
    '换句方式': { 'zh-TW': '換句方式', en: 'Line switch mode', in: 'Mode ganti baris', vi: 'Cách chuyển câu' },
    '逐词换样式概率': { 'zh-TW': '逐詞換樣式機率', en: 'Per-word style chance', in: 'Peluang ganti gaya per kata', vi: 'Xác suất đổi kiểu theo từ' },
    '顺序间隔': { 'zh-TW': '順序間隔', en: 'Sweep gap', in: 'Jeda berurutan', vi: 'Khoảng cách tuần tự' },
    '随机环绕概率': { 'zh-TW': '隨機環繞機率', en: 'Auto orbit chance', in: 'Peluang orbit otomatis', vi: 'Xác suất quay tự động' },
    '环绕后停留': { 'zh-TW': '環繞後停留', en: 'Hold after orbit', in: 'Tahan setelah orbit', vi: 'Giữ sau khi quay' },
    '镜头故障': { 'zh-TW': '鏡頭故障', en: 'Camera glitch', in: 'Glitch kamera', vi: 'Lỗi máy quay' },
    '旋转失真': { 'zh-TW': '旋轉失真', en: 'Orbit distortion', in: 'Distorsi putar', vi: 'Méo xoay' },
    '失真时长': { 'zh-TW': '失真時長', en: 'Distortion duration', in: 'Durasi distorsi', vi: 'Thời lượng méo' },
    '旋转失真样式': { 'zh-TW': '旋轉失真樣式', en: 'Orbit distortion styles', in: 'Gaya distorsi putar', vi: 'Kiểu méo xoay' },
    '舞台聚光灯': { 'zh-TW': '舞台聚光燈', en: 'Stage spotlights', in: 'Lampu sorot panggung', vi: 'Đèn pha sân khấu' },
    '辉光强度': { 'zh-TW': '輝光強度', en: 'Glow strength', in: 'Kekuatan pendar', vi: 'Độ mạnh hào quang' },
    '聚光灯律动': { 'zh-TW': '聚光燈律動', en: 'Spotlight rhythm', in: 'Irama lampu sorot', vi: 'Nhịp đèn pha' },
    '随机漫游': { 'zh-TW': '隨機漫遊', en: 'Random walk', in: 'Jelajah acak', vi: 'Duyệt ngẫu nhiên' },
    '换型触发': { 'zh-TW': '換型觸發', en: 'Style trigger', in: 'Pemicu gaya', vi: 'Kích hoạt kiểu' },
    '换型节拍': { 'zh-TW': '換型節拍', en: 'Style beats', in: 'Beat gaya', vi: 'Nhịp đổi kiểu' },
    '换型过渡': { 'zh-TW': '換型過渡', en: 'Style glide', in: 'Transisi gaya', vi: 'Chuyển kiểu' },
    '变色幅度': { 'zh-TW': '變色幅度', en: 'Colour flow amount', in: 'Kadar aliran warna', vi: 'Độ chuyển màu' },
    '变色速度': { 'zh-TW': '變色速度', en: 'Colour flow speed', in: 'Kecepatan aliran warna', vi: 'Tốc độ chuyển màu' },
    '音频律动': { 'zh-TW': '音頻律動', en: 'Audio pulse', in: 'Denyut audio', vi: 'Nhịp âm thanh' },
    '灯具律动': { 'zh-TW': '燈具律動', en: 'Lamp rhythm', in: 'Irama lampu', vi: 'Nhịp đèn' },
    '撞击概率': { 'zh-TW': '撞擊機率', en: 'Impact chance', in: 'Peluang benturan', vi: 'Xác suất va chạm' },
    '撞击弹性': { 'zh-TW': '撞擊彈性', en: 'Impact elasticity', in: 'Elastisitas benturan', vi: 'Độ đàn hồi va chạm' },
    '横向位移': { 'zh-TW': '橫向位移', en: 'Horizontal shift', in: 'Geser horizontal', vi: 'Dịch ngang' },
    '纵向位移': { 'zh-TW': '縱向位移', en: 'Vertical shift', in: 'Geser vertikal', vi: 'Dịch dọc' },
    'Z 推拉': { 'zh-TW': 'Z 推拉', en: 'Z push/pull', in: 'Dorong/tarik Z', vi: 'Đẩy/kéo Z' },
    'Z 压缩': { 'zh-TW': 'Z 壓縮', en: 'Z squeeze', in: 'Penyempitan Z', vi: 'Nén Z' },
    '撞击滚转': { 'zh-TW': '撞擊滾轉', en: 'Impact roll', in: 'Guling benturan', vi: 'Xoay nghiêng va chạm' },
    '撞击入场': { 'zh-TW': '撞擊入場', en: 'Impact attack', in: 'Serangan benturan', vi: 'Tấn công va chạm' },
    '撞击回摆': { 'zh-TW': '撞擊回擺', en: 'Impact swing', in: 'Ayunan benturan', vi: 'Đung đưa va chạm' },
    '撞击时机': { 'zh-TW': '撞擊時機', en: 'Impact timing', in: 'Waktu benturan', vi: 'Thời điểm va chạm' },
    '撞击削减': { 'zh-TW': '撞擊削減', en: 'Impact damping', in: 'Peredaman benturan', vi: 'Giảm chấn va chạm' },
    '高速弹性削弱': { 'zh-TW': '高速彈性削弱', en: 'Speed elasticity cut', in: 'Pengurangan elastisitas kecepatan', vi: 'Giảm đàn hồi tốc độ' },
    '削弱起始速度': { 'zh-TW': '削弱起始速度', en: 'Elasticity cut from speed', in: 'Kecepatan awal pengurangan', vi: 'Tốc độ bắt đầu giảm' },
    '跟随声音': { 'zh-TW': '跟隨聲音', en: 'Follow sound', in: 'Ikuti suara', vi: 'Theo âm thanh' },
    '跟随节拍': { 'zh-TW': '跟隨節拍', en: 'Follow beat', in: 'Ikuti ketukan', vi: 'Theo nhịp' },
    '随机同时 / 顺序': { 'zh-TW': '隨機同時 / 順序', en: 'Random sync / sweep', in: 'Acak serentak / berurutan', vi: 'Ngẫu nhiên đồng bộ / tuần tự' },
    '同时切换': { 'zh-TW': '同時切換', en: 'Switch together', in: 'Ganti serentak', vi: 'Chuyển đồng thời' },
    '顺序切换': { 'zh-TW': '順序切換', en: 'Switch in sequence', in: 'Ganti berurutan', vi: 'Chuyển tuần tự' },

    // ── 歌词背景主题 ────────────────────────────────────────────
    '自动随机': { 'zh-TW': '自動隨機', en: 'Auto random', in: 'Acak otomatis', vi: 'Tự động ngẫu nhiên' },
    '原版辉光': { 'zh-TW': '原版輝光', en: 'Classic glow', in: 'Pendar klasik', vi: 'Hào quang gốc' },
    '放射夕阳': { 'zh-TW': '放射夕陽', en: 'Radiant sunset', in: 'Matahari terbenam memancar', vi: 'Hoàng hôn tỏa tia' },
    '警示胶带': { 'zh-TW': '警示膠帶', en: 'Caution tape', in: 'Pita peringatan', vi: 'Băng dính cảnh báo' },
    '复古海报': { 'zh-TW': '復古海報', en: 'Retro poster', in: 'Poster retro', vi: 'Áp phích cổ điển' },
    '监听磁带': { 'zh-TW': '監聽磁帶', en: 'Monitor tape', in: 'Pita monitor', vi: 'Băng giám sát' },
    '霓虹网格': { 'zh-TW': '霓虹網格', en: 'Neon grid', in: 'Kisi neon', vi: 'Lưới neon' },
    '条码标签': { 'zh-TW': '條碼標籤', en: 'Barcode label', in: 'Label barcode', vi: 'Nhãn mã vạch' },
    '水墨印章': { 'zh-TW': '水墨印章', en: 'Ink seal', in: 'Segel tinta', vi: 'Ấn mực' },
    '重影字': { 'zh-TW': '重影字', en: 'Ghost lettering', in: 'Huruf bayangan', vi: 'Chữ bóng ma' },
    '街头色块': { 'zh-TW': '街頭色塊', en: 'Street colour blocks', in: 'Blok warna jalanan', vi: 'Mảng màu đường phố' },
    '星月夜空': { 'zh-TW': '星月夜空', en: 'Star and moon night', in: 'Langit bintang dan bulan', vi: 'Đêm sao và trăng' },
    '故障封面': { 'zh-TW': '故障封面', en: 'Glitched cover', in: 'Sampul glitch', vi: 'Ảnh bìa lỗi' },
    '心电律动': { 'zh-TW': '心電律動', en: 'Heartbeat rhythm', in: 'Irama detak jantung', vi: 'Nhịp điện tim' },

    // ── 旋转失真样式 ────────────────────────────────────────────
    '横带错位': { 'zh-TW': '橫帶錯位', en: 'Band slip', in: 'Geser pita', vi: 'Lệch dải ngang' },
    '纵向滚动': { 'zh-TW': '縱向滾動', en: 'Vertical roll', in: 'Gulir vertikal', vi: 'Cuộn dọc' },
    '棱镜色散': { 'zh-TW': '稜鏡色散', en: 'Prism dispersion', in: 'Dispersi prisma', vi: 'Tán sắc lăng kính' },
    '旋转缩放': { 'zh-TW': '旋轉縮放', en: 'Spin zoom', in: 'Zoom putar', vi: 'Thu phóng xoay' },
    '横条乱序': { 'zh-TW': '橫條亂序', en: 'Row shuffle', in: 'Acak baris', vi: 'Xáo dòng ngang' },
    '水波': { 'zh-TW': '水波', en: 'Water ripple', in: 'Riak air', vi: 'Gợn nước' },
    '方块拼贴': { 'zh-TW': '方塊拼貼', en: 'Tile collage', in: 'Kolase kotak', vi: 'Ghép ô vuông' },
    '镜像折叠': { 'zh-TW': '鏡像摺疊', en: 'Mirror fold', in: 'Lipat cermin', vi: 'Gấp đối xứng' },

    // ── 灯光样式 ────────────────────────────────────────────────
    '交叉 X': { 'zh-TW': '交叉 X', en: 'Cross X', in: 'Silang X', vi: 'Chéo X' },
    '双高双低': { 'zh-TW': '雙高雙低', en: 'Two high, two low', in: 'Dua tinggi dua rendah', vi: 'Hai cao hai thấp' },
    '反向交叉': { 'zh-TW': '反向交叉', en: 'Reverse cross', in: 'Silang terbalik', vi: 'Chéo ngược' },
    '中央光柱': { 'zh-TW': '中央光柱', en: 'Centre pillars', in: 'Pilar tengah', vi: 'Cột sáng giữa' },
    '四角拱门': { 'zh-TW': '四角拱門', en: 'Corner arches', in: 'Lengkung sudut', vi: 'Vòm góc' },
    '阶梯斜排': { 'zh-TW': '階梯斜排', en: 'Stepped diagonal', in: 'Diagonal bertingkat', vi: 'Bậc chéo' },

    // ── 说明文字 ────────────────────────────────────────────────
    '打开后隐藏整个舞台、体积光束与吊顶灯具，只保留四块歌词分屏与「01 ON AIR」牌（环绕到塔后时换成整句歌词大屏与亮边）；画布其余部分透明，露出 Folia 自己的背景。关闭即恢复完整舞台，可随时切换。': {
        'zh-TW': '開啟後隱藏整個舞台、體積光束與吊頂燈具，只保留四塊歌詞分屏與「01 ON AIR」牌（環繞到塔後時換成整句歌詞大屏與亮邊）；畫布其餘部分透明，露出 Folia 自己的背景。關閉即恢復完整舞台，可隨時切換。',
        en: 'Hides the whole stage, volumetric beams and ceiling lamps, keeping only the four lyric split-screens and the 01 ON AIR plaque (switching to the full-line lyric screen and its bright rim when the orbit swings behind the tower); the rest of the canvas becomes transparent so Folia’s own background shows through. Turn it off to restore the full stage at any time.',
        in: 'Menyembunyikan seluruh panggung, berkas cahaya volumetrik, dan lampu langit-langit; hanya empat layar lirik dan plakat 01 ON AIR yang tersisa (berganti ke layar lirik satu baris penuh dan pinggir terangnya saat orbit berputar ke belakang menara), sisanya transparan sehingga latar belakang Folia terlihat. Matikan untuk mengembalikan panggung penuh kapan saja.',
        vi: 'Ẩn toàn bộ sân khấu, chùm sáng thể tích và đèn trần, chỉ giữ bốn màn lời hát chia nhỏ và bảng 01 ON AIR (chuyển sang màn lời hát cả câu cùng viền sáng khi quỹ đạo vòng ra sau tháp); phần còn lại trong suốt để lộ nền của Folia. Tắt để khôi phục sân khấu đầy đủ bất cứ lúc nào.',
    },
    '每换一句歌词随机抽四种颜色重组舞台；打开时优先于跟随封面与反色开场。': {
        'zh-TW': '每換一句歌詞隨機抽四種顏色重組舞台；開啟時優先於跟隨封面與反色開場。',
        en: 'Rolls four fresh colours for the whole stage on every lyric line; takes priority over Follow cover art and Invert opening.',
        in: 'Mengundi empat warna baru untuk seluruh panggung di setiap baris lirik; lebih diutamakan daripada Ikuti sampul dan Balik pembuka.',
        vi: 'Chọn ngẫu nhiên bốn màu mới cho toàn sân khấu ở mỗi câu lời hát; ưu tiên hơn Theo ảnh bìa và Đảo màu mở đầu.',
    },
    '按封面主色给灯光、歌词和电视画面取色；随机配色打开时失效。': {
        'zh-TW': '按封面主色給燈光、歌詞和電視畫面取色；隨機配色開啟時失效。',
        en: 'Tints the lights, lyrics and TV pictures from the cover’s dominant colour; ignored while Random palette is on.',
        in: 'Mewarnai lampu, lirik, dan gambar TV dari warna utama sampul; diabaikan saat Palet acak aktif.',
        vi: 'Lấy màu chủ đạo của ảnh bìa cho đèn, lời hát và hình TV; bị bỏ qua khi Bảng màu ngẫu nhiên đang bật.',
    },
    '冷光与暖光开场互换；随机配色或跟随封面打开时失效。': {
        'zh-TW': '冷光與暖光開場互換；隨機配色或跟隨封面開啟時失效。',
        en: 'Swaps the cool and warm opening looks; ignored while Random palette or Follow cover art is on.',
        in: 'Menukar tampilan pembuka dingin dan hangat; diabaikan saat Palet acak atau Ikuti sampul aktif.',
        vi: 'Đảo giữa mở đầu tông lạnh và tông ấm; bị bỏ qua khi Bảng màu ngẫu nhiên hoặc Theo ảnh bìa đang bật.',
    },
    '随机配色 > 跟随封面 > 反色开场。随机配色默认开启；关掉它后，跟随封面才会读取封面色，否则使用冷暖开场。': {
        'zh-TW': '隨機配色 > 跟隨封面 > 反色開場。隨機配色預設開啟；關掉它後，跟隨封面才會讀取封面色，否則使用冷暖開場。',
        en: 'Priority: Random palette > Follow cover art > Invert opening. Random palette is on by default; only after turning it off does Follow cover art read the cover, otherwise the cool/warm opening is used.',
        in: 'Prioritas: Palet acak > Ikuti sampul > Balik pembuka. Palet acak aktif secara bawaan; setelah dimatikan, Ikuti sampul baru membaca warna sampul, selain itu pembuka dingin/hangat yang dipakai.',
        vi: 'Ưu tiên: Bảng màu ngẫu nhiên > Theo ảnh bìa > Đảo màu mở đầu. Bảng màu ngẫu nhiên bật mặc định; chỉ khi tắt nó, Theo ảnh bìa mới đọc màu ảnh bìa, nếu không sẽ dùng mở đầu lạnh/ấm.',
    },
    '每个电视屏的故障强度；0% 关闭。': {
        'zh-TW': '每個電視屏的故障強度；0% 關閉。',
        en: 'Glitch intensity on every TV screen; 0% turns it off.',
        in: 'Kekuatan glitch di setiap layar TV; 0% mematikannya.',
        vi: 'Cường độ lỗi trên mỗi màn hình TV; 0% để tắt.',
    },
    '任意一块电视随机出现短暂 CRT 频闪的概率；0% 关闭。': {
        'zh-TW': '任意一塊電視隨機出現短暫 CRT 頻閃的機率；0% 關閉。',
        en: 'Chance of a short random CRT strobe burst on any TV; 0% turns it off.',
        in: 'Peluang kilatan CRT singkat acak pada TV mana pun; 0% mematikannya.',
        vi: 'Xác suất một TV bất kỳ lóe CRT ngắn ngẫu nhiên; 0% để tắt.',
    },
    '换句时文字与屏幕内容的进出场强度；快速换句时自动减弱，0% 关闭。': {
        'zh-TW': '換句時文字與螢幕內容的進出場強度；快速換句時自動減弱，0% 關閉。',
        en: 'Strength of text and screen transitions on a line change; eased back on fast lines, 0% turns it off.',
        in: 'Kekuatan transisi teks dan layar saat ganti baris; berkurang otomatis pada baris cepat, 0% mematikannya.',
        vi: 'Độ mạnh hiệu ứng vào/ra của chữ và màn hình khi đổi câu; tự giảm khi câu nhanh, 0% để tắt.',
    },
    '自动随机：每块歌词屏按当前歌句的意境挑选主题；也可固定其中一种。背景配色会跟随舞台配色一起过渡。': {
        'zh-TW': '自動隨機：每塊歌詞屏按當前歌句的意境挑選主題；也可固定其中一種。背景配色會跟隨舞台配色一起過渡。',
        en: 'Auto random picks a theme per lyric screen from the current line’s mood; a fixed theme can also be chosen. Backdrop colours follow the stage palette transition.',
        in: 'Acak otomatis memilih tema untuk tiap layar lirik sesuai suasana baris saat ini; tema tetap juga bisa dipilih. Warna latar mengikuti transisi palet panggung.',
        vi: 'Tự động ngẫu nhiên chọn chủ đề cho từng màn lời hát theo tâm trạng câu hiện tại; cũng có thể cố định một chủ đề. Màu nền chuyển theo bảng màu sân khấu.',
    },
    '每句歌词的电视屏可同时换故障样式，也可按「顺序间隔」逐屏轮流换；「随机同时 / 顺序」会每句随机抽一种。逐词换样式概率控制每个唱词开始时各屏单独换一次样式的概率，调到 0% 只在换句时切换。': {
        'zh-TW': '每句歌詞的電視屏可同時換故障樣式，也可按「順序間隔」逐屏輪流換；「隨機同時 / 順序」會每句隨機抽一種。逐詞換樣式機率控制每個唱詞開始時各屏單獨換一次樣式的機率，調到 0% 只在換句時切換。',
        en: 'On each line the TV screens can switch glitch styles together or screen by screen using Sweep gap; Random sync / sweep rolls one of the two per line. Per-word style chance controls how likely each screen is to roll a fresh style at a sung word; 0% switches only on line changes.',
        in: 'Di setiap baris, layar TV dapat berganti gaya glitch bersama-sama atau layar demi layar memakai Jeda berurutan; Acak serentak / berurutan mengundi salah satunya per baris. Peluang ganti gaya per kata mengatur peluang tiap layar mengganti gaya saat kata dinyanyikan; 0% hanya berganti saat ganti baris.',
        vi: 'Ở mỗi câu, các màn TV có thể đổi kiểu lỗi đồng thời hoặc lần lượt từng màn theo Khoảng cách tuần tự; Ngẫu nhiên đồng bộ / tuần tự chọn ngẫu nhiên một trong hai mỗi câu. Xác suất đổi kiểu theo từ điều khiển khả năng từng màn tự đổi kiểu khi một từ bắt đầu hát; 0% chỉ đổi khi chuyển câu.',
    },
    '每句歌词触发一次自动环绕的概率；短句也能触发，镜头按原速转完。0% 就不会自动环绕。': {
        'zh-TW': '每句歌詞觸發一次自動環繞的機率；短句也能觸發，鏡頭按原速轉完。0% 就不會自動環繞。',
        en: 'Chance that a lyric line triggers an automatic camera orbit; short lines can trigger too and the orbit plays out at its own pace. 0% disables auto orbits.',
        in: 'Peluang sebuah baris lirik memicu orbit kamera otomatis; baris pendek juga bisa memicu dan orbit berjalan dengan kecepatannya sendiri. 0% menonaktifkan orbit otomatis.',
        vi: 'Xác suất một câu lời hát kích hoạt quay camera tự động; câu ngắn cũng kích hoạt được và camera quay hết vòng theo tốc độ gốc. 0% sẽ không tự động quay.',
    },
    '两次自动环绕之间额外停留的时间；0 为不额外停留。': {
        'zh-TW': '兩次自動環繞之間額外停留的時間；0 為不額外停留。',
        en: 'Extra hold between two automatic orbits; 0 means no extra hold.',
        in: 'Jeda tambahan antara dua orbit otomatis; 0 berarti tanpa jeda tambahan.',
        vi: 'Thời gian giữ thêm giữa hai lần quay tự động; 0 nghĩa là không giữ thêm.',
    },
    '自动环绕与快速镜头运动时，全屏错位、扫描线等镜头故障的强度；0% 关闭。': {
        'zh-TW': '自動環繞與快速鏡頭運動時，全屏錯位、掃描線等鏡頭故障的強度；0% 關閉。',
        en: 'Strength of full-frame lens faults such as band slip and scanlines during auto orbits and fast camera moves; 0% turns it off.',
        in: 'Kekuatan gangguan lensa seluruh layar seperti geser pita dan garis pindai saat orbit otomatis dan gerakan kamera cepat; 0% mematikannya.',
        vi: 'Độ mạnh lỗi ống kính toàn khung như lệch dải, dòng quét khi tự động quay và camera di chuyển nhanh; 0% để tắt.',
    },
    '自动环绕开始时全屏镜头失真的强度；0% 关闭。': {
        'zh-TW': '自動環繞開始時全屏鏡頭失真的強度；0% 關閉。',
        en: 'Strength of the full-frame lens distortion played when an auto orbit starts; 0% turns it off.',
        in: 'Kekuatan distorsi lensa seluruh layar saat orbit otomatis dimulai; 0% mematikannya.',
        vi: 'Độ mạnh méo ống kính toàn khung khi bắt đầu quay tự động; 0% để tắt.',
    },
    '自动环绕开始后全屏失真保留的时长；超时后平滑淡出。': {
        'zh-TW': '自動環繞開始後全屏失真保留的時長；超時後平滑淡出。',
        en: 'How long the full-frame distortion stays on after an auto orbit starts; it fades out smoothly afterwards.',
        in: 'Berapa lama distorsi seluruh layar bertahan setelah orbit otomatis dimulai; setelah itu memudar halus.',
        vi: 'Thời gian méo toàn khung được giữ sau khi bắt đầu quay tự động; sau đó mờ dần.',
    },
    '全屏失真只在自动环绕旋转开始时触发（手动拖动不会触发）：每次环绕从已启用样式里随机选一种并保持，超过「失真时长」后平滑淡出；强度由「旋转失真」控制。': {
        'zh-TW': '全屏失真只在自動環繞旋轉開始時觸發（手動拖動不會觸發）：每次環繞從已啟用樣式裡隨機選一種並保持，超過「失真時長」後平滑淡出；強度由「旋轉失真」控制。',
        en: 'The full-frame lens distortion only plays when an auto orbit starts (never while dragging): each orbit holds one randomly chosen enabled style until Distortion duration runs out, then fades out smoothly. Strength is set by Orbit distortion.',
        in: 'Distorsi lensa seluruh layar hanya diputar saat orbit otomatis dimulai (tidak saat menyeret): tiap orbit memakai satu gaya aktif yang dipilih acak hingga Durasi distorsi habis, lalu memudar halus. Kekuatannya diatur oleh Distorsi putar.',
        vi: 'Méo ống kính toàn khung chỉ phát khi bắt đầu quay tự động (không phát khi kéo tay): mỗi lần quay giữ một kiểu đang bật được chọn ngẫu nhiên cho đến hết Thời lượng méo rồi mờ dần. Cường độ do Méo xoay điều khiển.',
    },
    '四盏聚光灯在几套阵型间平滑切换并照到电视塔上；0% 关闭。': {
        'zh-TW': '四盞聚光燈在幾套陣型間平滑切換並照到電視塔上；0% 關閉。',
        en: 'Four spotlights glide between several formations and shine on the TV tower; 0% turns them off.',
        in: 'Empat lampu sorot meluncur di antara beberapa formasi dan menyinari menara TV; 0% mematikannya.',
        vi: 'Bốn đèn pha chuyển mượt giữa các đội hình và chiếu lên tháp TV; 0% để tắt.',
    },
    '辉光会同时照亮电视主体与周围音箱，并产生泛光；调到 0% 可关闭。': {
        'zh-TW': '輝光會同時照亮電視主體與周圍音箱，並產生泛光；調到 0% 可關閉。',
        en: 'Glow lights the main TV and surrounding speakers and drives the bloom; set it to 0% to turn it off.',
        in: 'Pendar menyinari TV utama dan speaker di sekitarnya serta menggerakkan bloom; atur ke 0% untuk mematikannya.',
        vi: 'Hào quang chiếu sáng TV chính và các loa xung quanh, đồng thời tạo hiệu ứng tỏa sáng; đặt 0% để tắt.',
    },
    '聚光灯可单独选择跟随声音（随低频响度）或跟随节拍（踩鼓点脉冲）。': {
        'zh-TW': '聚光燈可單獨選擇跟隨聲音（隨低頻響度）或跟隨節拍（踩鼓點脈衝）。',
        en: 'Spotlights can follow the sound (low-frequency loudness) or the beat (kick-drum pulses) independently.',
        in: 'Lampu sorot dapat mengikuti suara (kekuatan frekuensi rendah) atau ketukan (denyut drum) secara terpisah.',
        vi: 'Đèn pha có thể theo âm thanh (độ lớn tần số thấp) hoặc theo nhịp (xung trống) độc lập.',
    },
    '可多选，至少保留一种；全部取消时会回退为六种全开（与 Zilux2 一致）。': {
        'zh-TW': '可多選，至少保留一種；全部取消時會回退為六種全開（與 Zilux2 一致）。',
        en: 'Pick any number, keeping at least one; clearing all falls back to all six styles (as in Zilux2).',
        in: 'Boleh pilih beberapa, minimal satu; jika semua dikosongkan akan kembali ke keenam gaya (seperti Zilux2).',
        vi: 'Chọn nhiều kiểu, giữ ít nhất một; bỏ hết sẽ quay về bật cả sáu kiểu (giống Zilux2).',
    },
    '打开：在已启用样式里随机漫游，每次换到不同的一种；关闭：按启用顺序轮换。': {
        'zh-TW': '開啟：在已啟用樣式裡隨機漫遊，每次換到不同的一種；關閉：按啟用順序輪換。',
        en: 'On: roam randomly among enabled styles, never repeating the current one. Off: cycle through them in order.',
        in: 'Nyala: berkeliling acak di antara gaya aktif, tidak pernah mengulang gaya saat ini. Mati: bergiliran sesuai urutan.',
        vi: 'Bật: duyệt ngẫu nhiên trong các kiểu đang bật, không lặp lại kiểu hiện tại. Tắt: luân phiên theo thứ tự.',
    },
    '每 N 拍切换一次灯光样式（1–16 拍）。': {
        'zh-TW': '每 N 拍切換一次燈光樣式（1–16 拍）。',
        en: 'Switch the light style every N beats (1–16).',
        in: 'Ganti gaya lampu setiap N ketukan (1–16).',
        vi: 'Đổi kiểu đèn mỗi N nhịp (1–16).',
    },
    '跟随节拍：检测鼓点，每 N 拍滑向下一套样式；跟随声音：按低频能量起伏累计，越响换型越快。': {
        'zh-TW': '跟隨節拍：偵測鼓點，每 N 拍滑向下一套樣式；跟隨聲音：按低頻能量起伏累計，越響換型越快。',
        en: 'Follow beat: detects kicks and glides to the next style every N beats. Follow sound: accumulates low-frequency energy, so louder passages change styles faster.',
        in: 'Ikuti ketukan: mendeteksi drum lalu meluncur ke gaya berikutnya tiap N ketukan. Ikuti suara: mengakumulasi energi frekuensi rendah, makin keras makin cepat berganti gaya.',
        vi: 'Theo nhịp: phát hiện trống và chuyển sang kiểu kế tiếp mỗi N nhịp. Theo âm thanh: cộng dồn năng lượng tần số thấp, càng to càng đổi kiểu nhanh.',
    },
    '样式切换时过渡的缓动长度；数值越大切换越缓。': {
        'zh-TW': '樣式切換時過渡的緩動長度；數值越大切換越緩。',
        en: 'Easing length of the transition between styles; higher values glide more slowly.',
        in: 'Panjang transisi antar gaya; nilai lebih tinggi membuat perpindahan lebih lambat.',
        vi: 'Độ dài chuyển tiếp giữa các kiểu; giá trị càng cao chuyển càng chậm.',
    },
    '六个风扇灯和中央灯盘按左到右的顺序依次渐变颜色，相邻灯错开半个色阶；可单独选择随低频响度呼吸，或随鼓点脉冲。': {
        'zh-TW': '六個風扇燈和中央燈盤按左到右的順序依次漸變顏色，相鄰燈錯開半個色階；可單獨選擇隨低頻響度呼吸，或隨鼓點脈衝。',
        en: 'Six fan lamps and the centre diffuser fade through colours left to right, staggered by half a step; they can breathe with low-frequency loudness or pulse with the beat.',
        in: 'Enam lampu kipas dan diffuser tengah berganti warna dari kiri ke kanan dengan selisih setengah langkah; dapat bernapas mengikuti kekuatan frekuensi rendah atau berdenyut dengan ketukan.',
        vi: 'Sáu đèn quạt và đèn trung tâm chuyển màu dần từ trái sang phải, lệch nhau nửa bậc; có thể nhấp nhô theo độ lớn tần số thấp hoặc theo xung nhịp.',
    },
    '音频律动关闭时，灯具和舞台灯光会保持满律动的峰值亮度常亮，不再随声音压暗；调高会放大律动幅度。': {
        'zh-TW': '音頻律動關閉時，燈具和舞台燈光會保持滿律動的峰值亮度常亮，不再隨聲音壓暗；調高會放大律動幅度。',
        en: 'With Audio pulse off, lamps and stage lights stay at their full-pulse peak brightness instead of dimming with the sound; higher values amplify the pulse range.',
        in: 'Saat Denyut audio mati, lampu dan pencahayaan panggung tetap menyala pada kecerahan puncak denyut penuh dan tidak meredup mengikuti suara; nilai lebih tinggi memperbesar rentang denyut.',
        vi: 'Khi Nhịp âm thanh tắt, đèn và ánh sáng sân khấu giữ ở độ sáng đỉnh đầy đủ thay vì mờ theo âm thanh; giá trị cao hơn làm biên độ nhịp lớn hơn.',
    },
    '吊顶灯具可单独选择跟随声音（随低频响度呼吸）或跟随节拍（随鼓点脉冲）。': {
        'zh-TW': '吊頂燈具可單獨選擇跟隨聲音（隨低頻響度呼吸）或跟隨節拍（隨鼓點脈衝）。',
        en: 'Ceiling lamps can follow the sound (breathing with low-frequency loudness) or the beat (kick-drum pulses) independently.',
        in: 'Lampu langit-langit dapat mengikuti suara (bernapas dengan kekuatan frekuensi rendah) atau ketukan (denyut drum) secara terpisah.',
        vi: 'Đèn trần có thể theo âm thanh (nhấp nhô theo độ lớn tần số thấp) hoặc theo nhịp (xung trống) độc lập.',
    },
    '换句时按概率触发一次弹性镜头撞击；调到 0% 完全关闭。': {
        'zh-TW': '換句時按機率觸發一次彈性鏡頭撞擊；調到 0% 完全關閉。',
        en: 'Chance that a line change fires an elastic camera impact; 0% turns it off completely.',
        in: 'Peluang pergantian baris memicu benturan kamera elastis; 0% mematikannya sepenuhnya.',
        vi: 'Xác suất đổi câu tạo một cú va chạm camera đàn hồi; 0% để tắt hoàn toàn.',
    },
    '换句时按概率触发一次弹性镜头撞击：横向、纵向、推拉、滚转与回摆的弹簧包络与文闪一致。撞击时机是句内的百分比（0% 即换句瞬间）；镜头高速运动时会按「高速弹性削弱」自动减小幅度。': {
        'zh-TW': '換句時按機率觸發一次彈性鏡頭撞擊：橫向、縱向、推拉、滾轉與回擺的彈簧包絡與文閃一致。撞擊時機是句內的百分比（0% 即換句瞬間）；鏡頭高速運動時會按「高速彈性削弱」自動減小幅度。',
        en: 'A line change can fire one elastic camera impact: horizontal, vertical, push/pull, roll and swing share the same spring envelope as the text flash. Impact timing is a percentage of the line (0% = the moment of the line change); fast camera moves reduce the amplitude automatically via Speed elasticity cut.',
        in: 'Pergantian baris dapat memicu satu benturan kamera elastis: horizontal, vertikal, dorong/tarik, guling, dan ayunan memakai amplop pegas yang sama dengan kilat teks. Waktu benturan adalah persentase baris (0% = saat ganti baris); gerakan kamera cepat mengurangi amplitudo otomatis lewat Pengurangan elastisitas kecepatan.',
        vi: 'Đổi câu có thể tạo một cú va chạm camera đàn hồi: ngang, dọc, đẩy/kéo, xoay nghiêng và đung đưa dùng cùng đường bao lò xo với hiệu ứng chớp chữ. Thời điểm va chạm là phần trăm câu (0% = ngay lúc đổi câu); camera di chuyển nhanh sẽ tự giảm biên độ qua Giảm đàn hồi tốc độ.',
    },
    '句内百分比：0% 即换句瞬间，100% 即句末。': {
        'zh-TW': '句內百分比：0% 即換句瞬間，100% 即句末。',
        en: 'Percentage within the line: 0% at the line change, 100% at the line end.',
        in: 'Persentase dalam baris: 0% saat ganti baris, 100% di akhir baris.',
        vi: 'Phần trăm trong câu: 0% ngay lúc đổi câu, 100% ở cuối câu.',
    },
    '镜头移动越快，撞击幅度削弱越多；0% 不削弱，100% 时按完全削减计算。': {
        'zh-TW': '鏡頭移動越快，撞擊幅度削弱越多；0% 不削弱，100% 時按完全削減計算。',
        en: 'The faster the camera moves, the more the impact amplitude is reduced; 0% never reduces, 100% applies the full cut.',
        in: 'Makin cepat kamera bergerak, makin besar amplitudo benturan dikurangi; 0% tidak mengurangi, 100% menerapkan pengurangan penuh.',
        vi: 'Camera càng di chuyển nhanh, biên độ va chạm càng giảm; 0% không giảm, 100% áp dụng mức giảm tối đa.',
    },
    '镜头速度低于该值时不削弱；超过后逐渐增强削弱，约 1900 px/s 后达到最大。': {
        'zh-TW': '鏡頭速度低於該值時不削弱；超過後逐漸增強削弱，約 1900 px/s 後達到最大。',
        en: 'No reduction below this camera speed; above it the cut ramps in and reaches full strength around 1900 px/s.',
        in: 'Tidak ada pengurangan di bawah kecepatan kamera ini; di atasnya pengurangan meningkat dan mencapai penuh sekitar 1900 px/s.',
        vi: 'Không giảm khi tốc độ camera dưới mức này; trên mức đó mức giảm tăng dần và đạt tối đa khoảng 1900 px/s.',
    },

    // ── 面板杂项 ────────────────────────────────────────────────
    '全部设置即时生效；「透明背景」为 Folia 专用开关，其余参数与 Zilux2 v1.3.18 的失真频道一致。': {
        'zh-TW': '全部設定即時生效；「透明背景」為 Folia 專用開關，其餘參數與 Zilux2 v1.3.18 的失真頻道一致。',
        en: 'Every setting applies instantly. Transparent background is a Folia-only switch; all other parameters match Zilux2 v1.3.18 Signal Channel.',
        in: 'Semua pengaturan langsung berlaku. Latar belakang transparan adalah sakelar khusus Folia; parameter lain sama dengan Saluran Sinyal Zilux2 v1.3.18.',
        vi: 'Mọi thiết lập có hiệu lực ngay. Nền trong suốt là công tắc riêng cho Folia; các tham số khác giống Kênh Tín Hiệu của Zilux2 v1.3.18.',
    },
    '恢复默认': { 'zh-TW': '恢復預設', en: 'Reset to defaults', in: 'Kembalikan default', vi: 'Khôi phục mặc định' },
    '已选 {n} 种 · 可多选，至少保留一种。': {
        'zh-TW': '已選 {n} 種 · 可多選，至少保留一種。',
        en: '{n} selected · Pick any number, keeping at least one.',
        in: '{n} dipilih · Boleh pilih beberapa, minimal satu.',
        vi: 'Đã chọn {n} · Chọn nhiều kiểu, giữ ít nhất một.',
    },
    '已选 {n} 种 · 可多选，全不选即关闭；默认只启用较柔和的棱镜色散与旋转缩放。': {
        'zh-TW': '已選 {n} 種 · 可多選，全不選即關閉；預設只啟用較柔和的稜鏡色散與旋轉縮放。',
        en: '{n} selected · Pick any number; clearing all turns it off. By default only the gentler Prism dispersion and Spin zoom are on.',
        in: '{n} dipilih · Boleh pilih beberapa; kosongkan semua untuk mematikan. Bawaannya hanya Dispersi prisma dan Zoom putar yang lebih lembut yang aktif.',
        vi: 'Đã chọn {n} · Chọn nhiều kiểu; bỏ hết sẽ tắt. Mặc định chỉ bật Tán sắc lăng kính và Thu phóng xoay nhẹ nhàng hơn.',
    },
    '已选 {n} 种 · 可多选，至少保留一种；全部取消会回退为六种全开。': {
        'zh-TW': '已選 {n} 種 · 可多選，至少保留一種；全部取消會回退為六種全開。',
        en: '{n} selected · Pick any number, keeping at least one; clearing all falls back to all six.',
        in: '{n} dipilih · Boleh pilih beberapa, minimal satu; kosongkan semua akan kembali ke keenamnya.',
        vi: 'Đã chọn {n} · Chọn nhiều kiểu, giữ ít nhất một; bỏ hết sẽ quay về bật cả sáu.',
    },
    '{n} 拍': { 'zh-TW': '{n} 拍', en: '{n} beats', in: '{n} ketukan', vi: '{n} nhịp' },
    '{n} 秒': { 'zh-TW': '{n} 秒', en: '{n} s', in: '{n} dtk', vi: '{n} giây' },
    '不额外停留': { 'zh-TW': '不額外停留', en: 'No extra hold', in: 'Tanpa tahan tambahan', vi: 'Không giữ thêm' },
    'Folia 专用': { 'zh-TW': 'Folia 專用', en: 'Folia only', in: 'Khusus Folia', vi: 'Chỉ dành cho Folia' },
    '即时生效': { 'zh-TW': '即時生效', en: 'Applies instantly', in: 'Langsung berlaku', vi: 'Áp dụng ngay' },
    '已开启': { 'zh-TW': '已開啟', en: 'On', in: 'Aktif', vi: 'Đang bật' },
    '已关闭': { 'zh-TW': '已關閉', en: 'Off', in: 'Nonaktif', vi: 'Đang tắt' },
    '切换方式': { 'zh-TW': '切換方式', en: 'Switch mode', in: 'Mode ganti', vi: 'Cách chuyển' },
    '顺序轮换': { 'zh-TW': '順序輪換', en: 'Cycle in order', in: 'Bergiliran', vi: 'Luân phiên theo thứ tự' },

    // ── 参数补充说明 ────────────────────────────────────────────
    '每个唱词开始时，各屏单独换一次故障样式的概率；0% 只在换句时切换。': {
        'zh-TW': '每個唱詞開始時，各屏單獨換一次故障樣式的機率；0% 只在換句時切換。',
        en: 'Chance that each screen rolls a fresh glitch style at the start of a sung word; 0% switches only on line changes.',
        in: 'Peluang setiap layar mengganti gaya glitch saat sebuah kata mulai dinyanyikan; 0% hanya berganti saat ganti baris.',
        vi: 'Xác suất từng màn tự đổi kiểu lỗi khi một từ bắt đầu hát; 0% chỉ đổi khi chuyển câu.',
    },
    '顺序切换时，相邻两块屏之间的等待时间。': {
        'zh-TW': '順序切換時，相鄰兩塊屏之間的等待時間。',
        en: 'Wait between neighbouring screens when switching in sequence.',
        in: 'Jeda antar layar bersebelahan saat berganti secara berurutan.',
        vi: 'Thời gian chờ giữa hai màn kề nhau khi chuyển tuần tự.',
    },
    '吊顶灯具颜色流动的速度（0–200%）。': {
        'zh-TW': '吊頂燈具顏色流動的速度（0–200%）。',
        en: 'Speed of the ceiling lamp colour flow (0–200%).',
        in: 'Kecepatan aliran warna lampu langit-langit (0–200%).',
        vi: 'Tốc độ chảy màu của đèn trần (0–200%).',
    },
    '弹簧包络的弹性系数；越大回弹越久。': {
        'zh-TW': '彈簧包絡的彈性係數；越大回彈越久。',
        en: 'Elasticity of the spring envelope; higher values sustain the rebound longer.',
        in: 'Elastisitas amplop pegas; nilai lebih tinggi membuat pantulan bertahan lebih lama.',
        vi: 'Độ đàn hồi của đường bao lò xo; giá trị càng cao thì dao động càng lâu tắt.',
    },
    '撞击时镜头横向摆动的最大幅度（1080 参考像素）。': {
        'zh-TW': '撞擊時鏡頭橫向擺動的最大幅度（1080 參考像素）。',
        en: 'Maximum horizontal camera swing during an impact (1080-reference pixels).',
        in: 'Ayunan horizontal maksimum kamera saat benturan (piksel acuan 1080).',
        vi: 'Biên độ lắc ngang tối đa của camera khi va chạm (pixel tham chiếu 1080).',
    },
    '撞击时镜头纵向摆动的最大幅度（1080 参考像素）。': {
        'zh-TW': '撞擊時鏡頭縱向擺動的最大幅度（1080 參考像素）。',
        en: 'Maximum vertical camera swing during an impact (1080-reference pixels).',
        in: 'Ayunan vertikal maksimum kamera saat benturan (piksel acuan 1080).',
        vi: 'Biên độ lắc dọc tối đa của camera khi va chạm (pixel tham chiếu 1080).',
    },
    '撞击时镜头沿 Z 轴的推拉幅度。': {
        'zh-TW': '撞擊時鏡頭沿 Z 軸的推拉幅度。',
        en: 'Push/pull distance of the camera along Z during an impact.',
        in: 'Jarak dorong/tarik kamera sepanjang Z saat benturan.',
        vi: 'Khoảng đẩy/kéo của camera dọc trục Z khi va chạm.',
    },
    '撞击瞬间镜头沿 Z 轴压缩的百分比。': {
        'zh-TW': '撞擊瞬間鏡頭沿 Z 軸壓縮的百分比。',
        en: 'Percentage of Z compression at the moment of impact.',
        in: 'Persentase penyempitan Z saat benturan terjadi.',
        vi: 'Phần trăm nén theo trục Z ngay lúc va chạm.',
    },
    '撞击时镜头滚转的最大角度。': {
        'zh-TW': '撞擊時鏡頭滾轉的最大角度。',
        en: 'Maximum camera roll during an impact.',
        in: 'Sudut guling maksimum kamera saat benturan.',
        vi: 'Góc xoay nghiêng tối đa của camera khi va chạm.',
    },
    '撞击达到峰值所需的时间（秒）。': {
        'zh-TW': '撞擊達到峰值所需的時間（秒）。',
        en: 'Time for the impact to reach its peak (seconds).',
        in: 'Waktu benturan mencapai puncaknya (detik).',
        vi: 'Thời gian để cú va chạm đạt đỉnh (giây).',
    },
    '撞击后的回摆强度；0 表示不回摆。': {
        'zh-TW': '撞擊後的回擺強度；0 表示不回擺。',
        en: 'Rebound strength after impact; 0 means no rebound.',
        in: 'Kekuatan ayunan setelah benturan; 0 berarti tanpa ayunan.',
        vi: 'Độ mạnh đung đưa sau va chạm; 0 nghĩa là không đung đưa.',
    },
    '撞击包络的阻尼；越大衰减越快。': {
        'zh-TW': '撞擊包絡的阻尼；越大衰減越快。',
        en: 'Damping of the impact envelope; higher values decay faster.',
        in: 'Peredaman amplop benturan; nilai lebih tinggi meredam lebih cepat.',
        vi: 'Độ giảm chấn của đường bao va chạm; giá trị càng cao tắt càng nhanh.',
    },
};

export const normalizeLocale = (locale) => {
    const raw = String(locale ?? '').replace(/_/g, '-').toLowerCase();
    if (raw === 'zh-tw' || raw === 'zh-hk' || raw === 'zh-mo' || raw.includes('hant')) return 'zh-TW';
    if (raw === 'zh-cn' || raw === 'zh' || raw.startsWith('zh-')) return 'zh-CN';
    if (raw === 'in' || raw === 'id' || raw.startsWith('id-')) return 'in';
    if (raw === 'vi' || raw.startsWith('vi-')) return 'vi';
    return 'en';
};

export const translate = (text, locale) => {
    const key = normalizeLocale(locale);
    if (key === 'zh-CN') return String(text);
    const entry = STRINGS[text];
    return entry?.[key] ?? entry?.en ?? String(text);
};

export const format = (text, locale, values = {}) => translate(text, locale).replace(/\{(\w+)\}/g, (whole, name) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : whole);

export const labelOf = (text) => ({
    'zh-CN': String(text),
    'zh-TW': STRINGS[text]?.['zh-TW'] ?? String(text),
    en: STRINGS[text]?.en ?? String(text),
    in: STRINGS[text]?.in ?? STRINGS[text]?.en ?? String(text),
    vi: STRINGS[text]?.vi ?? STRINGS[text]?.en ?? String(text),
});
