# 毁灭吧的美术与声音

## 角色与背景

小兔子由内置 image_gen 工具生成，保留原始 PNG 的透明通道。预览中的桌面、任务栏和应用图标均为演示时绘制。

### bunny.png

角色动作按行依次为手持遥控器、按键、逆风比耶、沾灰比耶。每格 627 × 627 像素。播放时使用第一行，左下角的比耶动作保留作图标。

Use case: illustration-story. Make one square transparent PNG production character sprite atlas. Exactly four full-body hand-illustrated poses of the SAME original soft vanilla-white, extremely cute chubby bunny, aligned on a strict borderless 2 by 2 grid of four equal SQUARE cells. Each character has wide margins of clear transparency around ALL sides. Centers at (25%,25%), (75%,25%), (25%,75%), (75%,75%). Same fixed camera, identical size of head and consistent feet baseline each cell. No background, no lines between cells.
Art direction: iconic, very clean illustrated sticker mascot with a thick dark espresso outline, creamy flat white graphic shapes, tiny peach blush dashes, dusty pink ear interiors, a little tuft of hair, soft warm cel shading and fine pencil grain. Oversized rounded squishy head as wide as plump tiny body, tiny feet, chunky ears. Widely spaced black dot eyes, microscopic flat dash mouth, completely emotionless blank unfazed stare at camera. No clothes. No text or symbols. Individual poses:
TOP LEFT: upright ears. bunny holding little boxy bright vermilion remote with one tiny black antenna and a red push button in both paws, staring straight ahead.
TOP RIGHT: same rabbit dips head looking down, one white paw visibly pressing down the remote's big button.
BOTTOM LEFT: no remote, bunny posing for a selfie, calmly holding its own white paw beside the RIGHT cheek making a very clear large V victory sign with TWO raised rounded white fingers, one single paw in a peace sign ✌. Strong wind blows both long ears diagonally toward the right, bright golden rim light on left edge of face and ears, no flames. Keep completely blank dot eyes.
BOTTOM RIGHT: same clear raised V peace sign next to cheek, upright slightly wilted ears, tiny smudges of black soot on forehead and left cheek. Same blank expression.
Perfectly isolated separated sprites. No shadow under feet. No glow outside outlines, no stickers' white border, no decorations. Neither edge cut off nor touching. Transparent background.

### gust.png

用 image_gen 参考 `bunny.png` 制作透明分件图。上排依次为干净和沾灰的比耶动作，保留相同的眼睛、嘴和手势，耳朵分开绘制。下排依次为直耳和弯耳，每格 627 × 627 像素。

`main.js` 先画弯耳和直耳，再画兔身挡住耳根。两只耳朵以各自的耳根为轴转动，按冲击波抵达时间和不同的弹性参数分别计算。眨眼沿用脸部的局部坐标。

## 动态特效

`tools/column.rs` 用固定镜头逐帧渲染三维烟火。云冠是扩张的环形涡流，火柱中的气体向上旋转，贴地尘浪沿径向向外传播。每条视线按深度累加气体的吸收和发光，再计算不同尺度的辉光。

执行 `node tools/bake.mjs` 用 Rust 和 FFmpeg 生成 88 帧 1024 × 512 的画面，按行排成 11 张 2048 × 2048 的 JPEG 图集，每张两列四行。生成器和中间帧均不进安装包。

`main.js` 按每秒 24 帧的时间轴选取画面。大屏和节能模式按实际时间跳帧。快门定格 100 毫秒。镜头只在冲击时短暂震动，余烬和碎片使用独立轨迹，兔子在单独的图层上保持稳定。

`icon.png` 和 `preview.jpg` 来自 `tools/preview.mjs` 的离屏绘制。

## 音效

Sound 生成了四个独立音效。运行时只播放本地 PCM WAV。按键与快门裁去起始空白，风声调整增益，尾部做了短淡出。没有背景音乐。

### boom.wav

A single massive cinematic Hollywood explosion sound effect. Fast onset from frame one, sharp ripping crack into a powerful punch of low end, immense rolling mid-bass impact and rushing pressure wave, then a distant spacious outdoor thunder tail rapidly receding into silence. One explosion. Full clean dynamic range without clipping. No music, no voices.

### click.wav

Dry isolated foley of a single chunky red plastic spring-loaded pushbutton being firmly pressed, very close, a distinct satisfying mechanical ka-CHUNK with a tiny metallic tick. Immediate onset, silence at end. No speech or music.

### camera.wav

Isolated clean classic camera snapshot shutter sound, one unmistakable crisp photographic DSLR double-action kachik, quick attack, tiny mirror snap, very close and dry on silent background, no music or beeps or speech.

### rumble.wav

Detailed atmospheric foley of a turbulent firestorm. A low distant rushing roar of flame and wind, fine airborne ember crackling with a few small passing sparks and debris pattering, gradually fades into quiet by end. No bang, no speech or music. Cinematic outdoor sound.
