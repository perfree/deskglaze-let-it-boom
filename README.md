# 毁灭吧 · Let It Boom

点一下兔子。它按下引爆器，赶在世界毁灭前摆好了拍照的姿势。冲击波把两只耳朵吹得往后飘，它还在淡定比耶。

![爆炸中比耶的小兔子](preview.jpg)

DeskGlaze 趣味插件，使用 **API 11**。全程约 5.8 秒，离线运行。点击顶栏或 Dock 的兔子即可播放，再点一次提前结束。也可以在 DeskGlaze 中把「毁灭吧 · 播放或停止」绑定到快捷键。

> 动画有闪光、晃动和爆炸声。鼠标可以穿透特效，点击画面会操作下方的应用。建议需要提前结束时使用插件入口或快捷键。

## 安装

在支持 API 11 的 DeskGlaze 中通过插件市场安装，或将发布包解压到 `%APPDATA%\DeskGlaze\plugins\let-it-boom\`，确保该目录下直接有 `plugin.ini`。在「设置 → 插件中心 → 已安装」重新载入并启用。只需 `layer` 和 `sound` 权限。

- 音量默认 35%，调到 0 可静音。宿主的独立静音、勿扰和全屏策略同样生效。
- 开启「减弱闪光和晃动」会关闭闪白、镜头震动、冲击环与图标弹跳，兔耳会缓缓往后倒，减少抖动，风停后平稳复位。画面仍会有亮度变化。
- 默认在 DeskGlaze 主屏播放，可切换到第一块副屏。没有副屏时回到主屏。API 11 的普通点击事件未附带显示器编号。
- 冲击波只拨动可见 Dock 中的应用和分组。关闭系统动画或隐藏 Dock 后不会弹跳。
- 锁屏、休眠、目标屏幕进入全屏或显示配置改变会提前结束动画。不会截图、修改壁纸或操作应用窗口。

## 开发和打包

插件运行无需 Node.js 或浏览器。开发工具使用 Node.js 22.15+。测试默认从同级的 `perfree-dock` 读取宿主代码，也可通过环境变量 `DESKGLAZE_SOURCE` 指定主程序源码目录。

```powershell
python ..\perfree-dock\tools\plugin.py check .
node tests/run.mjs
node tests/host.mjs
node tools/package.mjs v1.2.0
```

- `tests/run.mjs` 使用宿主的 API 11 脚本和模拟时钟检查多屏、多种分辨率、音效时序、Dock 方向及中断清理。
- `tests/host.mjs` 启动主程序的 `--plugin-host`，在临时数据目录静音跑完整段动画。可传入已构建的 `deskglaze.exe` 路径。它检查绘图指令和事件，未打开真实桌面窗口。
- `tools/package.mjs` 在 `dist/` 输出插件 ZIP、市场图标、预览图及 SHA256SUMS。安装包共 20 个文件。沿用官方插件模板的发布工作流，推送匹配版本的 v 标签时运行。
- `node tools/bake.mjs` 使用 Rust 和 FFmpeg 离线渲染 88 帧蘑菇云动画，更新 11 张图集。仓库已包含渲染结果，打包时可以直接使用。素材来源、生成提示词和音效说明见 [ART.md](ART.md)。
- `node tools/preview.mjs --video` 使用 Playwright 和 Chrome 离屏渲染市场图及演示视频，需要 FFmpeg。可用 `PLAYWRIGHT_PATH` 指定 Playwright 模块路径。加 `--stills` 可导出关键帧。预览中的桌面和 Dock 为模拟画面，动画指令来自插件本身。

## Let It Boom

Click the bunny in the top bar or Dock to play a 5.8-second desktop effect. Click again to stop. Requires DeskGlaze API 11 with layer and sound permissions. The settings include volume, reduced flashes and motion, Dock reactions, and the target display. Clicks pass through the overlay to your apps.

[MIT License](LICENSE)
