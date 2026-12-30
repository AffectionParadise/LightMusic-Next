// 值与随包 Jizura 的注册名一致，自动选项只移除当前行的那一项覆盖。
export const styles = [
  ['noir', '黑色电影', 'Noir'], ['crimson', '绯红', 'Crimson'], ['caution', '警示', 'Caution'],
  ['magenta', '洋红', 'Magenta'], ['paper', '纸面', 'Paper'], ['hud', '仪表', 'HUD'],
  ['mint', '薄荷', 'Mint'], ['specimen', '字样', 'Specimen'], ['transit', '站牌', 'Transit'],
  ['blueprint', '蓝图', 'Blueprint'], ['rouge', '胭脂', 'Rouge'], ['mono', '单色', 'Mono']
]
export const cameras = [
  ['', '自动', 'Auto'], ['push', '推近', 'Push in'], ['orbitDrift', '环绕', 'Orbit'],
  ['barrelRoll', '翻转', 'Roll'], ['pendulumSway', '摆动', 'Pendulum'], ['focusIn', '对焦', 'Focus in'],
  ['rackFocus', '转焦', 'Rack focus'], ['earthquake', '震动', 'Shake'], ['floatNoise', '悬浮', 'Float'],
  ['vertigo', '眩晕', 'Vertigo']
]
export const layouts = [
  ['', '自动', 'Auto'], ['center', '居中', 'Centered'], ['mixed', '混排', 'Mixed'],
  ['vcols', '竖栏', 'Columns'], ['marquee', '跑马灯', 'Marquee'], ['tile', '平铺', 'Tiles'],
  ['scatter', '散落', 'Scatter'], ['ring', '环绕', 'Ring'], ['wave', '波浪', 'Wave'],
  ['huge', '巨字', 'Oversized'], ['labels', '标签', 'Labels'], ['condensed', '窄排', 'Condensed'],
  ['gloss', '注释', 'Gloss'], ['type', '打字', 'Type'], ['diag', '斜排', 'Diagonal'],
  ['circle', '圆形', 'Circle'], ['stack', '堆叠', 'Stack'], ['pill', '胶囊', 'Pill']
]
export const components = [
  ['unify', false, '统一编排', 'Consistent cuts', '让重复歌词沿用相似的构图和字重，减少段落之间的突变。', 'Reuse related compositions and weights when a lyric repeats.'],
  ['typeset', false, '精细排字', 'Fine typesetting', '按字符调整间距、首字和拉丁字母大小，让密集的句子更易读。', 'Adjust spacing, initials and Latin letter sizes to make dense lines easier to read.'],
  ['typo', true, '文字排版特效', 'Typography effects', '允许自动编排使用字体、字重和版式变化。', 'Include effects based on lettering, type weight and layout.'],
  ['kinetic', true, '动态文字特效', 'Kinetic effects', '允许自动编排选用以位移和节奏变化为主的文字动作。', 'Include animated lettering driven by movement and changes in rhythm.'],
  ['wa', true, '和风特效', 'Japanese effects', '允许编排选用日式图案和传统排版。', 'Include traditional Japanese motifs and layouts.'],
  ['horror', false, '惊悚特效', 'Horror effects', '让自动编排可以选用惊悚氛围和相关字效。', 'Allow darker moods and horror lettering in generated arrangements.'],
  ['extra', false, '扩展特效', 'Extra effects', '将第一批扩展的文字、镜头和装饰加入候选。', 'Add the first expansion of lettering, cameras and decorations to the pool.'],
  ['extra2', false, '第二组扩展特效', 'Extra effects II', '加入第二批扩展。带主题的特效还需要开启对应类别。', 'Include the second expansion. Themed effects also need their category enabled.']
]
export const amounts = [
  ['motion', 70, '动作幅度', 'Motion', '调高后文字和镜头移动得更远。', 'Increase how far the camera and lettering move.'],
  ['glitch', 55, '故障强度', 'Glitch', '调低可减少画面错位、闪断等干扰。', 'Lower this to reduce visual jumps and digital interference.'],
  ['chroma', 70, '色差强度', 'Color separation', '数值越高，边缘的红蓝重影越明显。', 'Higher values make red and blue fringes more visible.'],
  ['decor', 50, '装饰强度', 'Decoration', '调低让边框和辅助图案更少抢占视线。', 'Reduce the prominence of frames and graphic accents.'],
  ['density', 55, '画面密度', 'Density', '调低可留出更多空白，突出主歌词。', 'Leave more space around the main lyric at lower values.'],
  ['texture', 60, '纹理强度', 'Texture', '控制印刷质感和表面颗粒的可见程度。', 'Adjust how visible the printed texture and surface grain are.']
]
export const swatches = [
  ['bg', '#101114', '底色', 'Background', '作为画面底色，建议与文字保持明显反差。', 'Use a base color that contrasts with the lettering.'],
  ['fg', '#f4f4f5', '文字颜色', 'Lettering', '用于主要文字和前景图形。', 'Set the main lettering and foreground graphics.'],
  ['sub', '#a1a1aa', '辅助色', 'Secondary', '用于说明文字和次要图形，亮度可低于主文字。', 'Use a quieter shade for supporting text and secondary graphics.'],
  ['accent', '#ff614d', '强调色', 'Accent', '突出关键词、标记和局部装饰。', 'Highlight key words, markers and graphic accents.']
]
