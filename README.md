# 桜町 · Sakuramachi

一个可以第一人称慢慢走的动漫风樱花小镇。时间与现实同步：白天、黄昏、夜樱，还有「钻石富士」。

- `src/` – 网页版（three.js）源码，`tools/build.py` 生成 `dist/`
- `bake/` + `tools/bake.py` – 把网页版生成的小镇“烘焙”成 `ios/Sakura/Resources/`（world.json / world.bin / 贴图）
- `ios/` – 原生 iPad 版：Swift + Metal，硬件光线追踪阴影与环境光遮蔽、MetalFX 超分辨率、120 Hz

## 云端编译 IPA

推送到 `main` 后，GitHub Actions（`.github/workflows/ios.yml`）会在 macOS 上：

1. 用 XcodeGen 生成工程；
2. 先编译模拟器版本并渲染几张测试画面（`simulator-shots`）；
3. 编译不签名的 iPad 版本，打包成 `Sakuramachi.ipa`（在这次运行的 Artifacts 里下载）。

## 装到 iPad 上（没有 Mac）

用 Windows 或 Mac 上的 [Sideloadly](https://sideloadly.io)：

1. 下载 Artifacts 里的 `Sakuramachi-ipa.zip`，解压得到 `Sakuramachi.ipa`。
2. Windows 需要先装 iTunes 和 iCloud（官网版本，不是微软商店版），让 Sideloadly 能识别 iPad。
3. 用数据线连接 iPad，打开 Sideloadly，把 IPA 拖进去，填写你的 Apple ID，点 Start。
4. iPad 上：设置 → 隐私与安全性 → 开发者模式 → 打开（会重启）；然后 设置 → 通用 → VPN 与设备管理 → 信任你的 Apple ID。
5. 免费 Apple ID 签名的 App 7 天后会过期，到时再用 Sideloadly 重签一次即可（进度保存在 iPad 上，不会丢）。
