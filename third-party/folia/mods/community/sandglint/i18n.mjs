/**
 * 流麻闪粉界面文案（zh-CN / zh-TW / en / in / vi）。
 * 键为中文原文；zh-CN 直接用键，其余语言查 STRINGS。缺译回退英文再回退原文。
 * 测试会核对：所有用到的键五语非空，且 en / in / vi 不含 CJK 字符。
 */
export const LOCALES = Object.freeze(['zh-CN', 'zh-TW', 'en', 'in', 'vi']);

export const STRINGS = {
  // 名称与页签
  '流麻闪粉': { 'zh-TW': '流麻閃粉', en: 'Sandglint', in: 'Sandglint', vi: 'Sandglint' },
  '动效': { 'zh-TW': '動效', en: 'Motion', in: 'Gerakan', vi: 'Chuyển động' },
  '排版': { 'zh-TW': '排版', en: 'Layout', in: 'Tata letak', vi: 'Bố cục' },
  '配色': { 'zh-TW': '配色', en: 'Colors', in: 'Warna', vi: 'Màu sắc' },
  '闪粉': { 'zh-TW': '閃粉', en: 'Glitter', in: 'Kilau', vi: 'Lấp lánh' },
  '镜头': { 'zh-TW': '鏡頭', en: 'Camera', in: 'Kamera', vi: 'Máy quay' },

  // 通用
  '关闭': { 'zh-TW': '關閉', en: 'Off', in: 'Mati', vi: 'Tắt' },
  '开启': { 'zh-TW': '開啟', en: 'On', in: 'Aktif', vi: 'Bật' },
  '恢复默认': { 'zh-TW': '恢復預設', en: 'Restore defaults', in: 'Pulihkan bawaan', vi: 'Khôi phục mặc định' },
  '已恢复默认设置': { 'zh-TW': '已恢復預設設定', en: 'Defaults restored', in: 'Pengaturan bawaan dipulihkan', vi: 'Đã khôi phục cài đặt mặc định' },
  '毫秒': { 'zh-TW': '毫秒', en: 'ms', in: 'md', vi: 'ms' },
  '度': { 'zh-TW': '度', en: '°', in: '°', vi: '°' },
  '秒': { 'zh-TW': '秒', en: 's', in: 'detik', vi: 'giây' },

  // 分组
  '逐字入场': { 'zh-TW': '逐字入場', en: 'Character entrance', in: 'Masuk per huruf', vi: 'Vào từng ký tự' },
  '落定弹性': { 'zh-TW': '落定彈性', en: 'Settle spring', in: 'Pegas mendarat', vi: 'Đàn hồi ổn định' },
  '整句入场': { 'zh-TW': '整句入場', en: 'Sentence entrance', in: 'Masuk kalimat', vi: 'Vào cả câu' },
  '逐词停留与融化': { 'zh-TW': '逐詞停留與融化', en: 'Word hold & melt', in: 'Tahan & leleh per kata', vi: 'Giữ & tan từng từ' },
  '文字': { 'zh-TW': '文字', en: 'Text', in: 'Teks', vi: 'Chữ' },
  '字形': { 'zh-TW': '字形', en: 'Glyphs', in: 'Bentuk huruf', vi: 'Hình chữ' },
  '行与位置': { 'zh-TW': '行與位置', en: 'Lines & position', in: 'Baris & posisi', vi: 'Dòng & vị trí' },
  '笔画光影': { 'zh-TW': '筆畫光影', en: 'Stroke light & shadow', in: 'Cahaya & bayangan goresan', vi: 'Sáng tối nét chữ' },
  '配色来源': { 'zh-TW': '配色來源', en: 'Color source', in: 'Sumber warna', vi: 'Nguồn màu' },
  '场景颜色': { 'zh-TW': '場景顏色', en: 'Scene color', in: 'Warna adegan', vi: 'Màu cảnh' },
  '光线与质感': { 'zh-TW': '光線與質感', en: 'Light & texture', in: 'Cahaya & tekstur', vi: 'Ánh sáng & kết cấu' },
  '画质与流动': { 'zh-TW': '畫質與流動', en: 'Quality & flow', in: 'Kualitas & aliran', vi: 'Chất lượng & dòng chảy' },
  '闪粉微片': { 'zh-TW': '閃粉微片', en: 'Glitter flakes', in: 'Serpih kilau', vi: 'Mảnh lấp lánh' },
  '视角模式': { 'zh-TW': '視角模式', en: 'View mode', in: 'Mode tampilan', vi: 'Chế độ góc nhìn' },
  '手动视角': { 'zh-TW': '手動視角', en: 'Manual view', in: 'Tampilan manual', vi: 'Góc nhìn thủ công' },
  '3D 跟随运镜': { 'zh-TW': '3D 跟隨運鏡', en: '3D follow camera', in: 'Kamera ikut 3D', vi: 'Camera bám 3D' },
  '焦点与景深': { 'zh-TW': '焦點與景深', en: 'Focus & depth', in: 'Fokus & kedalaman', vi: 'Tiêu cự & độ sâu' },

  // 滑块标签（48）
  '逐字动态': { 'zh-TW': '逐字動態', en: 'Per-character motion', in: 'Gerak per huruf', vi: 'Chuyển động từng ký tự' },
  '逐字渐显': { 'zh-TW': '逐字漸顯', en: 'Character fade-in', in: 'Pudar per huruf', vi: 'Hiện dần từng ký tự' },
  '落定拉伸': { 'zh-TW': '落定拉伸', en: 'Settle stretch', in: 'Regangan saat mendarat', vi: 'Độ giãn khi ổn định' },
  '弹性大小': { 'zh-TW': '彈性大小', en: 'Elasticity', in: 'Keelastisan', vi: 'Độ đàn hồi' },
  '弹性柔和度': { 'zh-TW': '彈性柔和度', en: 'Elastic softness', in: 'Kelembutan elastis', vi: 'Độ mềm đàn hồi' },
  '整句倾角': { 'zh-TW': '整句傾角', en: 'Sentence tilt', in: 'Kemiringan kalimat', vi: 'Độ nghiêng cả câu' },
  '整句时长': { 'zh-TW': '整句時長', en: 'Sentence duration', in: 'Durasi kalimat', vi: 'Thời lượng cả câu' },
  '最短停留': { 'zh-TW': '最短停留', en: 'Minimum hold', in: 'Tahan minimum', vi: 'Thời gian giữ tối thiểu' },
  '融化时长': { 'zh-TW': '融化時長', en: 'Melt duration', in: 'Durasi meleleh', vi: 'Thời gian tan chảy' },
  '融化亮度': { 'zh-TW': '融化亮度', en: 'Melt brightness', in: 'Kecerahan saat meleleh', vi: 'Độ sáng khi tan' },
  '词尾涡流': { 'zh-TW': '詞尾渦流', en: 'Word-end swirl', in: 'Pusaran akhir kata', vi: 'Xoáy cuối từ' },
  '字号': { 'zh-TW': '字號', en: 'Font size', in: 'Ukuran font', vi: 'Cỡ chữ' },
  '字重': { 'zh-TW': '字重', en: 'Font weight', in: 'Ketebalan font', vi: 'Độ đậm chữ' },
  '字间距': { 'zh-TW': '字間距', en: 'Letter spacing', in: 'Jarak huruf', vi: 'Khoảng cách chữ' },
  '词间距': { 'zh-TW': '詞間距', en: 'Word spacing', in: 'Jarak kata', vi: 'Khoảng cách từ' },
  '行距': { 'zh-TW': '行距', en: 'Line spacing', in: 'Jarak baris', vi: 'Khoảng cách dòng' },
  '每行宽度': { 'zh-TW': '每行寬度', en: 'Line width', in: 'Lebar baris', vi: 'Độ rộng dòng' },
  '纵向位置': { 'zh-TW': '縱向位置', en: 'Vertical position', in: 'Posisi vertikal', vi: 'Vị trí dọc' },
  '文字阴影': { 'zh-TW': '文字陰影', en: 'Text shadow', in: 'Bayangan teks', vi: 'Bóng chữ' },
  '笔画立体感': { 'zh-TW': '筆畫立體感', en: 'Stroke bevel', in: 'Efek timbul goresan', vi: 'Độ nổi nét chữ' },
  '文字色彩': { 'zh-TW': '文字色彩', en: 'Text color', in: 'Warna teks', vi: 'Màu chữ' },
  '背景染色': { 'zh-TW': '背景染色', en: 'Background tint', in: 'Pewarnaan latar', vi: 'Nhuộm nền' },
  '背景亮度': { 'zh-TW': '背景亮度', en: 'Background brightness', in: 'Kecerahan latar', vi: 'Độ sáng nền' },
  '流速': { 'zh-TW': '流速', en: 'Flow speed', in: 'Kecepatan aliran', vi: 'Tốc độ chảy' },
  '颜料留存': { 'zh-TW': '顏料留存', en: 'Pigment persistence', in: 'Lama pigmen bertahan', vi: 'Độ lưu giữ màu' },
  '底色补充': { 'zh-TW': '底色補充', en: 'Ink replenish', in: 'Tambahan tinta dasar', vi: 'Bổ sung màu nền' },
  '微片大小': { 'zh-TW': '微片大小', en: 'Flake size', in: 'Ukuran serpih', vi: 'Cỡ mảnh lấp lánh' },
  '闪烁强度': { 'zh-TW': '閃爍強度', en: 'Twinkle strength', in: 'Kekuatan kilau', vi: 'Độ lấp lánh' },
  '辉光': { 'zh-TW': '輝光', en: 'Bloom', in: 'Pijar', vi: 'Hào quang' },
  '胶片颗粒': { 'zh-TW': '膠片顆粒', en: 'Film grain', in: 'Butir film', vi: 'Hạt phim' },
  '水平旋转': { 'zh-TW': '水平旋轉', en: 'Horizontal rotation', in: 'Rotasi horizontal', vi: 'Xoay ngang' },
  '俯视角度': { 'zh-TW': '俯視角度', en: 'Viewing tilt', in: 'Sudut pandang atas', vi: 'Góc nhìn từ trên' },
  '缩放': { 'zh-TW': '縮放', en: 'Zoom', in: 'Zoom', vi: 'Thu phóng' },
  '横向平移': { 'zh-TW': '橫向平移', en: 'Horizontal pan', in: 'Geser horizontal', vi: 'Dịch ngang' },
  '纵向平移': { 'zh-TW': '縱向平移', en: 'Vertical pan', in: 'Geser vertikal', vi: 'Dịch dọc' },
  '操作灵敏度': { 'zh-TW': '操作靈敏度', en: 'Control sensitivity', in: 'Sensitivitas kontrol', vi: 'Độ nhạy điều khiển' },
  '跟随镜头': { 'zh-TW': '跟隨鏡頭', en: 'Camera follow', in: 'Kamera mengikuti', vi: 'Camera bám theo' },
  '环绕摆动': { 'zh-TW': '環繞擺動', en: 'Orbital sway', in: 'Ayunan orbit', vi: 'Đung đưa quỹ đạo' },
  '俯仰呼吸': { 'zh-TW': '俯仰呼吸', en: 'Pitch breathing', in: 'Napas anggukan', vi: 'Nhịp ngẩng cúi' },
  '镜头倾斜': { 'zh-TW': '鏡頭傾斜', en: 'Camera roll', in: 'Kemiringan kamera', vi: 'Nghiêng camera' },
  '句内推近': { 'zh-TW': '句內推近', en: 'In-line push-in', in: 'Dorong masuk dalam kalimat', vi: 'Đẩy gần trong câu' },
  '间奏拉远': { 'zh-TW': '間奏拉遠', en: 'Interlude pull-back', in: 'Tarik mundur saat interlude', vi: 'Kéo xa khi nhạc dạo' },
  '镜头错帧': { 'zh-TW': '鏡頭錯幀', en: 'Camera lag', in: 'Jeda kamera', vi: 'Độ trễ camera' },
  '换句冲击': { 'zh-TW': '換句衝擊', en: 'Line-change kick', in: 'Hentakan ganti kalimat', vi: 'Cú giật chuyển câu' },
  '运镜柔和': { 'zh-TW': '運鏡柔和', en: 'Camera softness', in: 'Kelembutan kamera', vi: 'Độ mềm camera' },
  '手持呼吸': { 'zh-TW': '手持呼吸', en: 'Handheld breathing', in: 'Napas genggam', vi: 'Rung tay cầm' },
  '对焦偏移': { 'zh-TW': '對焦偏移', en: 'Focus offset', in: 'Offset fokus', vi: 'Lệch tiêu cự' },
  '景深虚化': { 'zh-TW': '景深虛化', en: 'Depth-of-field blur', in: 'Buram kedalaman bidang', vi: 'Xóa phông độ sâu trường ảnh' },

  // 枚举标签（12）
  '文字入场': { 'zh-TW': '文字入場', en: 'Character entrance', in: 'Masuknya huruf', vi: 'Hiệu ứng vào chữ' },
  '融化顺序': { 'zh-TW': '融化順序', en: 'Melt order', in: 'Urutan meleleh', vi: 'Thứ tự tan chảy' },
  '整句入场': { 'zh-TW': '整句入場', en: 'Sentence entrance', in: 'Masuknya kalimat', vi: 'Hiệu ứng vào cả câu' },
  '显示歌词': { 'zh-TW': '顯示歌詞', en: 'Show lyrics', in: 'Tampilkan lirik', vi: 'Hiển thị lời hát' },
  '备用字体': { 'zh-TW': '備用字體', en: 'Fallback font', in: 'Font cadangan', vi: 'Phông dự phòng' },
  '排版位置': { 'zh-TW': '排版位置', en: 'Placement', in: 'Penempatan', vi: 'Vị trí bố cục' },
  '配色方式': { 'zh-TW': '配色方式', en: 'Color source', in: 'Sumber warna', vi: 'Nguồn màu' },
  '色板': { 'zh-TW': '色板', en: 'Palette', in: 'Palet', vi: 'Bảng màu' },
  '流动方向': { 'zh-TW': '流動方向', en: 'Flow direction', in: 'Arah aliran', vi: 'Hướng chảy' },
  '自由视角': { 'zh-TW': '自由視角', en: 'Free camera', in: 'Kamera bebas', vi: 'Góc nhìn tự do' },
  '运镜方式': { 'zh-TW': '運鏡方式', en: 'Camera mode', in: 'Mode kamera', vi: 'Chế độ camera' },
  '画质': { 'zh-TW': '畫質', en: 'Quality', in: 'Kualitas', vi: 'Chất lượng' },

  // 枚举选项
  '逐字混合': { 'zh-TW': '逐字混合', en: 'Mixed per character', in: 'Campur per huruf', vi: 'Trộn từng ký tự' },
  '盖印': { 'zh-TW': '蓋印', en: 'Stamp', in: 'Cap', vi: 'Đóng dấu' },
  '侧滑': { 'zh-TW': '側滑', en: 'Side slide', in: 'Geser samping', vi: 'Trượt ngang' },
  '上浮': { 'zh-TW': '上浮', en: 'Rise', in: 'Naik', vi: 'Nổi lên' },
  '弹出': { 'zh-TW': '彈出', en: 'Pop', in: 'Muncul', vi: 'Bật ra' },
  '折展': { 'zh-TW': '折展', en: 'Fold-out', in: 'Lipat buka', vi: 'Gấp mở' },
  '摆入': { 'zh-TW': '擺入', en: 'Swing in', in: 'Ayun masuk', vi: 'Đung đưa vào' },
  '旋入': { 'zh-TW': '旋入', en: 'Spin in', in: 'Putar masuk', vi: 'Xoay vào' },
  '逐词融化': { 'zh-TW': '逐詞融化', en: 'Per-word melt', in: 'Meleleh per kata', vi: 'Tan chảy từng từ' },
  '整句融化': { 'zh-TW': '整句融化', en: 'Whole-sentence melt', in: 'Meleleh satu kalimat', vi: 'Tan chảy cả câu' },
  '黑体': { 'zh-TW': '黑體', en: 'Sans', in: 'Sans', vi: 'Không chân' },
  '宋体': { 'zh-TW': '宋體', en: 'Serif', in: 'Serif', vi: 'Có chân' },
  '圆体': { 'zh-TW': '圓體', en: 'Rounded', in: 'Bulat', vi: 'Bo tròn' },
  '楷体': { 'zh-TW': '楷體', en: 'Kai', in: 'Kai', vi: 'Khải' },
  '错落排列': { 'zh-TW': '錯落排列', en: 'Staggered', in: 'Bertingkat acak', vi: 'So le' },
  '居中': { 'zh-TW': '居中', en: 'Center', in: 'Tengah', vi: 'Căn giữa' },
  '靠左': { 'zh-TW': '靠左', en: 'Left', in: 'Kiri', vi: 'Căn trái' },
  '靠右': { 'zh-TW': '靠右', en: 'Right', in: 'Kanan', vi: 'Căn phải' },
  '固定配色': { 'zh-TW': '固定配色', en: 'Fixed palette', in: 'Palet tetap', vi: 'Bảng màu cố định' },
  '跟随封面': { 'zh-TW': '跟隨封面', en: 'Follow cover', in: 'Ikuti sampul', vi: 'Theo ảnh bìa' },
  '原彩': { 'zh-TW': '原彩', en: 'Original', in: 'Asli', vi: 'Nguyên bản' },
  '琥珀': { 'zh-TW': '琥珀', en: 'Amber', in: 'Amber', vi: 'Hổ phách' },
  '冰川': { 'zh-TW': '冰川', en: 'Glacier', in: 'Gletser', vi: 'Sông băng' },
  '霞光': { 'zh-TW': '霞光', en: 'Afterglow', in: 'Cahaya senja', vi: 'Ráng chiều' },
  '青瓷': { 'zh-TW': '青瓷', en: 'Celadon', in: 'Seladon', vi: 'Men ngọc' },
  '月白': { 'zh-TW': '月白', en: 'Moonwhite', in: 'Putih bulan', vi: 'Trăng trắng' },
  '循环变化': { 'zh-TW': '循環變化', en: 'Cycling', in: 'Bergiliran', vi: 'Luân phiên' },
  '上升': { 'zh-TW': '上升', en: 'Rise', in: 'Naik', vi: 'Đi lên' },
  '横流': { 'zh-TW': '橫流', en: 'Crossflow', in: 'Aliran mendatar', vi: 'Chảy ngang' },
  '下沉': { 'zh-TW': '下沉', en: 'Sink', in: 'Turun', vi: 'Chìm xuống' },
  '涡流': { 'zh-TW': '渦流', en: 'Vortex', in: 'Pusaran', vi: 'Xoáy' },
  '锁定': { 'zh-TW': '鎖定', en: 'Locked', in: 'Terkunci', vi: 'Khóa' },
  '原有视角': { 'zh-TW': '原有視角', en: 'Original view', in: 'Tampilan asli', vi: 'Góc nhìn gốc' },
  '跟随运镜': { 'zh-TW': '跟隨運鏡', en: 'Follow camera', in: 'Kamera mengikuti', vi: 'Camera bám theo' },
  '节能': { 'zh-TW': '節能', en: 'Eco', in: 'Hemat', vi: 'Tiết kiệm' },
  '均衡': { 'zh-TW': '均衡', en: 'Balanced', in: 'Seimbang', vi: 'Cân bằng' },
  '精细': { 'zh-TW': '精細', en: 'Fine', in: 'Halus', vi: 'Tinh tế' },

  // 透明背景顶部卡片
  '透明背景': { 'zh-TW': '透明背景', en: 'Transparent background', in: 'Latar belakang transparan', vi: 'Nền trong suốt' },
  '透明背景 · 透出 Folia 自己的背景': {
    'zh-TW': '透明背景 · 透出 Folia 自己的背景',
    en: 'Transparent background · show Folia’s own backdrop',
    in: 'Latar belakang transparan · tampilkan latar Folia sendiri',
    vi: 'Nền trong suốt · để lộ nền của chính Folia',
  },
  '打开后隐藏流麻闪粉的流体颜料、闪粉与 WebGL 场景，改用带描边和阴影的透明歌词层，只保留歌词与闪粉，露出 Folia 自己的背景；浅色、彩色、深色背景都可读。关闭后恢复完整上游画面。': {
    'zh-TW': '開啟後隱藏流麻閃粉的流體顏料、閃粉與 WebGL 場景，改用帶描邊和陰影的透明歌詞層，只保留歌詞與閃粉，露出 Folia 自己的背景；淺色、彩色、深色背景都可讀。關閉後恢復完整上游畫面。',
    en: 'Hides Sandglint’s fluid pigment, glitter and WebGL scene and switches to a transparent lyric layer with outlines and shadows: only the lyrics and glitter remain, so Folia’s own background shows through, readable on light, colourful and dark backdrops. Turn off for the full upstream scene.',
    in: 'Menyembunyikan pigmen cair, kilau, dan adegan WebGL Sandglint lalu beralih ke lapisan lirik transparan dengan garis tepi dan bayangan: hanya lirik dan kilau yang tersisa sehingga latar Folia terlihat, tetap terbaca di latar terang, berwarna, dan gelap. Matikan untuk tampilan upstream lengkap.',
    vi: 'Ẩn lớp màu lỏng, lấp lánh và cảnh WebGL của Sandglint, chuyển sang lớp lời hát trong suốt có viền và bóng đổ: chỉ còn lời hát và lấp lánh để lộ nền của Folia, vẫn đọc được trên nền sáng, nhiều màu và tối. Tắt để trở lại cảnh upstream đầy đủ.',
  },
  '当前为透明模式：只显示歌词与闪粉；3D 运镜、流体颜料、景深等 WebGL 专属画面隐藏。': {
    'zh-TW': '目前為透明模式：只顯示歌詞與閃粉；3D 運鏡、流體顏料、景深等 WebGL 專屬畫面隱藏。',
    en: 'Transparent mode: only lyrics and glitter are drawn; WebGL-only visuals such as 3D camera moves, fluid pigment and depth of field are hidden.',
    in: 'Mode transparan: hanya lirik dan kilau yang digambar; visual khusus WebGL seperti gerak kamera 3D, pigmen cair, dan kedalaman bidang disembunyikan.',
    vi: 'Chế độ trong suốt: chỉ vẽ lời hát và lấp lánh; các hiệu ứng riêng WebGL như camera 3D, màu lỏng và độ sâu trường ảnh bị ẩn.',
  },
  '当前为完整画面：真实 WebGL2 着色器绘制流体颜料、闪粉、歌词与 3D 运镜。': {
    'zh-TW': '目前為完整畫面：真實 WebGL2 著色器繪製流體顏料、閃粉、歌詞與 3D 運鏡。',
    en: 'Full scene: the real WebGL2 shaders draw the fluid pigment, glitter, lyrics and 3D camera moves.',
    in: 'Adegan lengkap: shader WebGL2 asli menggambar pigmen cair, kilau, lirik, dan gerak kamera 3D.',
    vi: 'Cảnh đầy đủ: shader WebGL2 thật vẽ màu lỏng, lấp lánh, lời hát và chuyển động camera 3D.',
  },
  '设置改动即时生效，并会随 Folia 的配置导入导出一起保存。': {
    'zh-TW': '設定改動即時生效，並會隨 Folia 的設定匯入匯出一起儲存。',
    en: 'Changes apply immediately and are saved with Folia’s config import and export.',
    in: 'Perubahan langsung berlaku dan ikut tersimpan dalam impor/ekspor konfigurasi Folia.',
    vi: 'Thay đổi có hiệu lực ngay và được lưu cùng phần nhập/xuất cấu hình của Folia.',
  },

  // 各字段提示
  '每个字独立取用重合的七种字形动作：盖印、侧滑、上浮、弹出、折展、摆入、旋入。': {
    'zh-TW': '每個字獨立取用重合的七種字形動作：蓋印、側滑、上浮、彈出、折展、擺入、旋入。',
    en: 'Each character uses its own overlapping glyph motion: stamp, side slide, rise, pop, fold-out, swing-in and spin-in.',
    in: 'Tiap huruf memakai gerakan bentuknya sendiri yang bertumpuk: cap, geser samping, naik, muncul, lipat buka, ayun masuk, dan putar masuk.',
    vi: 'Mỗi ký tự dùng chuyển động hình chữ riêng xen kẽ: đóng dấu, trượt ngang, nổi lên, bật ra, gấp mở, đung đưa vào và xoay vào.',
  },
  '盖印：从上方压下，先放大再压回原位。': {
    'zh-TW': '蓋印：從上方壓下，先放大再壓回原位。',
    en: 'Stamp: presses down from above, enlarging first and then settling back.',
    in: 'Cap: menekan dari atas, membesar dulu lalu kembali ke posisi.',
    vi: 'Đóng dấu: ấn xuống từ trên, phóng to trước rồi trở về vị trí.',
  },
  '侧滑：从左右一侧滑入并横向收窄。': {
    'zh-TW': '側滑：從左右一側滑入並橫向收窄。',
    en: 'Side slide: slides in from the left or right while narrowing horizontally.',
    in: 'Geser samping: meluncur dari kiri atau kanan sambil menyempit mendatar.',
    vi: 'Trượt ngang: trượt vào từ trái hoặc phải và thu hẹp theo chiều ngang.',
  },
  '上浮：从字行下方浮起，纵向拉长后落定。': {
    'zh-TW': '上浮：從字行下方浮起，縱向拉長後落定。',
    en: 'Rise: floats up from below the line, stretching vertically before settling.',
    in: 'Naik: mengambang dari bawah baris, memanjang vertikal lalu mengendap.',
    vi: 'Nổi lên: nổi từ dưới dòng lên, giãn dọc rồi ổn định.',
  },
  '弹出：从小放大到原位，带一点回弹。': {
    'zh-TW': '彈出：從小放大到原位，帶一點回彈。',
    en: 'Pop: scales up from small to its place with a little bounce.',
    in: 'Muncul: membesar dari kecil ke posisi semula dengan sedikit pantulan.',
    vi: 'Bật ra: phóng to từ nhỏ về vị trí cũ kèm chút nảy.',
  },
  '折展：纵向压扁、横向展开，再折回字形。': {
    'zh-TW': '折展：縱向壓扁、橫向展開，再折回字形。',
    en: 'Fold-out: flattens vertically and widens horizontally, then folds back into the glyph.',
    in: 'Lipat buka: memipih vertikal dan melebar mendatar, lalu terlipat kembali menjadi huruf.',
    vi: 'Gấp mở: bẹp theo chiều dọc, mở rộng theo chiều ngang rồi gấp lại thành chữ.',
  },
  '摆入：从侧下方摆动入位，像钟摆一样收住。': {
    'zh-TW': '擺入：從側下方擺動入位，像鐘擺一樣收住。',
    en: 'Swing in: swings into place from the lower side like a pendulum coming to rest.',
    in: 'Ayun masuk: berayun ke tempatnya dari sisi bawah seperti bandul yang berhenti.',
    vi: 'Đung đưa vào: đung đưa vào vị trí từ phía dưới như con lắc dừng lại.',
  },
  '旋入：从侧下方绕回原位，途中旋转并缩放。': {
    'zh-TW': '旋入：從側下方繞回原位，途中旋轉並縮放。',
    en: 'Spin in: spins back into place from the lower side while rotating and scaling.',
    in: 'Putar masuk: berputar kembali ke posisi dari sisi bawah sambil berotasi dan berskala.',
    vi: 'Xoay vào: xoay trở về vị trí từ phía dưới đồng thời xoay và thu phóng.',
  },
  '优先使用 Folia 主题设置的字体栈；宿主未设置字体时，这里选择后备字族。': {
    'zh-TW': '優先使用 Folia 主題設定的字體堆疊；宿主未設定字體時，這裡選擇後備字族。',
    en: 'Folia’s theme font stack takes priority; this only picks the fallback family when the host sets no font.',
    in: 'Tumpukan font tema Folia diprioritaskan; pilihan ini hanya menentukan font cadangan saat host tidak mengatur font.',
    vi: 'Ưu tiên bộ phông của giao diện Folia; mục này chỉ chọn phông dự phòng khi host không đặt phông.',
  },
  '跟随封面时，歌词和流动的颜料一起换色；没有可用的封面色时回退到固定色板。': {
    'zh-TW': '跟隨封面時，歌詞和流動的顏料一起換色；沒有可用的封面顏色時回退到固定色板。',
    en: 'Following the cover recolours the lyrics and flowing pigment together; without cover colours it falls back to the fixed palette.',
    in: 'Mengikuti sampul mewarnai lirik dan pigmen yang mengalir bersama; tanpa warna sampul, palet tetap dipakai.',
    vi: 'Theo ảnh bìa sẽ đổi màu lời hát và màu lỏng cùng nhau; khi không có màu bìa sẽ quay về bảng màu cố định.',
  },
  '「配色方式」为固定配色时使用这块色板；跟随封面时以封面取色为准。': {
    'zh-TW': '「配色方式」為固定配色時使用這塊色板；跟隨封面時以封面取色為準。',
    en: 'This palette applies with a fixed colour source; with cover colours the cover wins.',
    in: 'Palet ini berlaku saat sumber warna tetap; jika mengikuti sampul, warna sampul yang dipakai.',
    vi: 'Bảng màu này dùng khi nguồn màu cố định; khi theo ảnh bìa, màu ảnh bìa được ưu tiên.',
  },
  '关闭后只保留流体与闪粉背景，不绘制歌词。': {
    'zh-TW': '關閉後只保留流體與閃粉背景，不繪製歌詞。',
    en: 'Off keeps only the fluid and glitter background, with no lyrics drawn.',
    in: 'Mati hanya menyisakan latar cairan dan kilau, tanpa lirik.',
    vi: 'Tắt chỉ giữ nền màu lỏng và lấp lánh, không vẽ lời hát.',
  },
  '逐词融化：每个词唱完并停留后各自融化；整句融化：整句一起融化。': {
    'zh-TW': '逐詞融化：每個詞唱完並停留後各自融化；整句融化：整句一起融化。',
    en: 'Per-word melt: each word melts after it has been sung and held; whole-sentence melt: the whole line melts together.',
    in: 'Leleh per kata: tiap kata meleleh setelah dinyanyikan dan ditahan; leleh satu kalimat: seluruh baris meleleh bersama.',
    vi: 'Tan từng từ: mỗi từ tan sau khi hát xong và giữ lại; tan cả câu: cả dòng tan cùng lúc.',
  },
  '开启后整句会按「整句倾角」和「整句时长」摆动入场；倾角为 0 时只做时长过渡。': {
    'zh-TW': '開啟後整句會按「整句傾角」和「整句時長」擺動入場；傾角為 0 時只做時長過渡。',
    en: 'When on, the whole line swings in with the sentence tilt and duration; a tilt of 0 keeps only the timing transition.',
    in: 'Saat aktif, seluruh baris masuk berayun sesuai kemiringan dan durasi kalimat; kemiringan 0 hanya memakai transisi waktu.',
    vi: 'Khi bật, cả dòng đung đưa vào theo độ nghiêng và thời lượng câu; độ nghiêng 0 chỉ giữ chuyển tiếp thời gian.',
  },
  '节能 / 均衡 / 精细决定 WebGL 内部渲染分辨率与帧率上限，越精细越清晰也越耗性能。': {
    'zh-TW': '節能 / 均衡 / 精細決定 WebGL 內部渲染解析度與影格率上限，越精細越清晰也越耗效能。',
    en: 'Eco, balanced and fine set the internal WebGL resolution and frame-rate cap: finer is sharper and heavier.',
    in: 'Hemat, seimbang, dan halus mengatur resolusi internal WebGL serta batas fps: makin halus makin tajam dan berat.',
    vi: 'Tiết kiệm, cân bằng và tinh tế quyết định độ phân giải WebGL nội bộ và giới hạn khung hình: càng tinh tế càng nét và nặng hơn.',
  },
  '「循环变化」按预设漂移与波浪循环；其余四种方向固定流向；「涡流」叠加旋转。': {
    'zh-TW': '「循環變化」按預設漂移與波浪循環；其餘四種方向固定流向；「渦流」疊加旋轉。',
    en: 'Cycling follows the preset drift and waves; the other four fix a direction; Vortex adds rotation.',
    in: 'Bergiliran mengikuti drift dan gelombang preset; empat arah lain mengunci arah; Pusaran menambah rotasi.',
    vi: 'Luân phiên theo dòng trôi và sóng định sẵn; bốn hướng còn lại cố định hướng chảy; Xoáy bổ sung chuyển động xoay.',
  },
  '关闭时锁定镜头；开启后可拖拽旋转、滚轮缩放、右键拖动平移、双击恢复初始视角。': {
    'zh-TW': '關閉時鎖定鏡頭；開啟後可拖曳旋轉、滾輪縮放、右鍵拖曳平移、雙擊恢復初始視角。',
    en: 'Off locks the camera; on lets you drag to rotate, scroll to zoom, right-drag to pan and double-click to restore the initial view.',
    in: 'Mati mengunci kamera; aktif memungkinkan seret untuk memutar, gulir untuk zoom, seret kanan untuk menggeser, dan klik ganda untuk memulihkan tampilan awal.',
    vi: 'Tắt sẽ khóa camera; bật cho phép kéo để xoay, cuộn để thu phóng, kéo chuột phải để dịch và nhấp đúp để trở về góc nhìn ban đầu.',
  },
  '「原有视角」保留 2D 屏幕歌词与拖拽、滚轮、双击复位；「跟随运镜」让歌词落在沙面上，由 3D 相机带着平移、推拉、环绕轻摆，句内推近、间奏拉远，换句时轻撞一下。跟随运镜时也可拖拽 / 滚轮临时接管，松手约 2.6 秒后平滑回到自动运镜，双击立即回到跟随。': {
    'zh-TW': '「原有視角」保留 2D 螢幕歌詞與拖曳、滾輪、雙擊復位；「跟隨運鏡」讓歌詞落在沙面上，由 3D 相機帶著平移、推拉、環繞輕擺，句內推近、間奏拉遠，換句時輕撞一下。跟隨運鏡時也可拖曳 / 滾輪暫時接管，鬆手約 2.6 秒後平滑回到自動運鏡，雙擊立即回到跟隨。',
    en: '“Original view” keeps the 2D screen lyrics plus drag, scroll and double-click reset; “Follow camera” lays the lyrics on the sand sheet so the 3D camera pans, zooms and sways with them, pushes in within a line and pulls back between lines. In follow mode you can still drag or scroll to take over: about 2.6 s after release the auto camera glides back, and a double-click returns at once.',
    in: '“Tampilan asli” mempertahankan lirik layar 2D serta seret, gulir, dan klik ganda untuk reset; “Kamera mengikuti” meletakkan lirik di permukaan pasir sehingga kamera 3D ikut bergeser, zoom, dan berayun, mendekat dalam baris dan menjauh antarbait. Saat mengikuti, seret atau gulir tetap bisa mengambil alih: sekitar 2,6 detik setelah dilepas kamera otomatis kembali, dan klik ganda langsung kembali mengikuti.',
    vi: '“Góc nhìn gốc” giữ lời hát 2D trên màn hình cùng kéo, cuộn và nhấp đúp để đặt lại; “Camera bám theo” đặt lời hát lên mặt cát để camera 3D dịch chuyển, thu phóng và đung đưa theo, đẩy gần trong câu và kéo xa giữa các câu. Ở chế độ bám theo vẫn có thể kéo hoặc cuộn để tạm tiếp quản: khoảng 2,6 giây sau khi thả, camera tự động trở lại, nhấp đúp trở lại ngay.',
  },
  '主歌词中命中 Folia 主题「情绪词配色」的字词使用宿主颜色；改色或清空即时生效，标题与备用文本不误染。': {
    'zh-TW': '主歌詞中命中 Folia 主題「情緒詞配色」的字詞使用宿主顏色；改色或清空即時生效，標題與備用文字不誤染。',
    en: 'Main lyric characters or words that match Folia’s theme “Emotion Word Colors” take the host colour; recolouring or clearing applies at once, and titles or fallback text are not tinted.',
    in: 'Kata atau huruf lirik utama yang cocok dengan “Warna Kata Emosi” tema Folia memakai warna host; mengubah atau menghapus warna langsung berlaku, judul dan teks cadangan tidak diwarnai.',
    vi: 'Chữ hoặc từ trong lời chính khớp với “Màu từ cảm xúc” của giao diện Folia sẽ dùng màu host; đổi màu hoặc xóa có hiệu lực ngay, tiêu đề và văn bản dự phòng không bị nhuộm.',
  },
  '透明模式使用 Canvas2D 歌词层：保留排版、字形、逐字入场、融化、配色、关键词色与闪粉流动；3D 运镜、流体颜料、景深、胶片颗粒与辉光不参与透明层。': {
    'zh-TW': '透明模式使用 Canvas2D 歌詞層：保留排版、字形、逐字入場、融化、配色、關鍵詞色與閃粉流動；3D 運鏡、流體顏料、景深、膠片顆粒與輝光不參與透明層。',
    en: 'Transparent mode uses a Canvas2D lyric layer: typography, glyphs, per-character entrance, melt, colours, keyword colours and glitter flow are kept; 3D camera moves, fluid pigment, depth of field, film grain and bloom are not part of it.',
    in: 'Mode transparan memakai lapisan lirik Canvas2D: tata letak, bentuk huruf, masuk per huruf, leleh, warna, warna kata kunci, dan aliran kilau dipertahankan; gerak kamera 3D, pigmen cair, kedalaman bidang, butir film, dan pijar tidak termasuk.',
    vi: 'Chế độ trong suốt dùng lớp lời hát Canvas2D: giữ bố cục, hình chữ, vào từng ký tự, tan chảy, màu sắc, màu từ khóa và dòng lấp lánh; camera 3D, màu lỏng, độ sâu trường ảnh, hạt phim và hào quang không thuộc lớp này.',
  },

  // 错误提示
  'WebGL 不可用，流麻闪粉暂时无法显示。': {
    'zh-TW': 'WebGL 不可用，流麻閃粉暫時無法顯示。',
    en: 'WebGL is unavailable, so Sandglint cannot be shown right now.',
    in: 'WebGL tidak tersedia, jadi Sandglint belum dapat ditampilkan.',
    vi: 'WebGL không khả dụng nên Sandglint tạm thời không thể hiển thị.',
  },
  '流麻闪粉渲染失败，请稍后重试或切换透明背景。': {
    'zh-TW': '流麻閃粉渲染失敗，請稍後重試或切換透明背景。',
    en: 'Sandglint failed to render. Try again later or switch on the transparent background.',
    in: 'Sandglint gagal dirender. Coba lagi nanti atau aktifkan latar belakang transparan.',
    vi: 'Sandglint không kết xuất được. Hãy thử lại sau hoặc bật nền trong suốt.',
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
