# iOS 客户端调研（2026-12-18）

目标：给这个项目做一个 iPhone / iPad 客户端，核心是「方便看」——画中画、打开快、有设备列表。个人自用自签，不上架。

> **更新（同日）**：确认不需要画中画。结论改为：不做 App，直接把主机链接「添加到主屏幕」使用；以后有不顺手的地方优先改网页。下面的方案 B / C 仅在以后需要画中画或设备列表时再看。

## 结论

1. **Ferry 不能直接用，也不能拿来改。** 它闭源，只支持屏幕共享 / VNC、RDP、RustDesk、JetKVM、SSH，连不了我们的 WebRTC 主机；RDP / VNC 也不适合玩 3D 游戏。只能当设计参考。
2. **现有网页端在 iPhone 上已经能用。** 触屏适配很完整（触控板 / 直接点按两种模式、软键盘、安全区）。缺的是：画中画、设备列表、切后台不断线。
3. **推荐路线：原生壳 + WKWebView 加载现有网页（方案 B）。** 不用改主机，原生只补设备列表和画中画。但有一个关键不确定点要先用半天实验验证：画中画窗口在 App 进后台后，画面会不会继续。
4. **如果实验失败**，退到「混合方案」：只给「观看」做原生接收（原生 WebRTC + `AVSampleBufferDisplayLayer` 画中画），操作仍留在网页里。仓库测试里已经有一套原生接收端雏形可以搬。

## 三种做法对比

| | 画中画 | 切后台 | 工作量（粗估） | 主要风险 |
|---|---|---|---|---|
| A. Safari / 主屏幕图标 | 主屏幕图标打开时不行（WebKit bug 303885，iOS 18.5–26.6 都没修）；Safari 标签页里可以，但要手动点 | 很快断 | 0 | 没有设备列表 |
| B. 原生壳 + WKWebView | 能进；进后台后画面是否继续，没有一手证实 | 有声音在播时大概率能保持 | 3–5 人天，约 600–1000 行 Swift | 后台画中画可能只剩声音 |
| C. 完全原生 | 可以，且能在切后台时自动弹出 | 可以 | 15–25 人天，约 3000–4500 行 Swift | 输入、手势、文件传输全部重写；HEVC 解码要自己接 |

工作量是调研员按代码规模估的，不是实测。

## 为什么不换成 Sunshine + Moonlight

- 官方 Moonlight iOS 没有画中画，只有分支 VoidLink 有。
- 我们的网页端、信令、输入协议、Mac 主机这一套基本作废。
- Tailscale 下不顺：靠 mDNS 发现，跨 tailnet 要手填 IP；iOS 要先在同一局域网配对。
- 只为画中画不值得换主机。VoidLink 可以装到手机上当体验基准。

## 值得看的开源项目

| 项目 | 许可 | 看什么 |
|---|---|---|
| [VoidLink](https://github.com/The-Fried-Fish/VoidLink-previously-moonlight-zwm)（`Integration` 分支） | GPL-3.0 | 画中画的真实实现和「画中画激活时后台不断流」的逻辑：`VoidLink/ViewControllers/StreamFrameViewController.m`；触控输入：`VoidLink/Input/` |
| [OpenScreens](https://github.com/burakgon/OpenScreens) | GPL-3.0 | 画中画 + Tailscale 设备列表 + SwiftUI 设备库：`Packages/OpenScreensKit/Sources/OpenScreensUI/Session/PictureInPicture+iOS.swift`、`OpenScreensCore/Tailscale/` |
| [Element X iOS](https://github.com/element-hq/element-x-ios) | AGPL-3.0 | 「WKWebView 套壳 + 系统画中画」的上架先例：把整个 WKWebView 放进 `AVPictureInPictureVideoCallViewController`（`ElementX/Sources/Screens/CallScreen/View/CallScreen.swift`） |
| [LiveKit minimal-pip](https://github.com/livekit-examples/swift-example-collection) | Apache-2.0 | WebRTC 帧转 `CMSampleBuffer` 进画中画的最小示例，约 150 行 |
| [react-native-webrtc](https://github.com/react-native-webrtc/react-native-webrtc) | MIT | `ios/RCTWebRTC/PIPController.m` |
| [stasel/WebRTC](https://github.com/stasel/WebRTC) | 上游 BSD | 原生 WebRTC 底座；本仓库测试已在用 158.0.0 |

## 从 Ferry 抄什么

1. 离开 App 自动进画中画，期间不断流；连接时可选「以观察模式开始」。
2. 触控板 / 直接点按双模式，指针在本地绘制，不跟着视频延迟。
3. 可贴边、可收成小球的悬浮工具条。
4. 按手机屏幕尺寸建虚拟显示器，旋转自动调整。
5. Face ID 锁指定主机、快捷指令一键连接。

Ferry 的技术栈（从 Android 安装包的许可清单看出来的）：内嵌 Tailscale `tsnet`、RDP 用 IronRDP、VNC 自写 Rust 核心。iOS 端的画中画实现没有直接证据。

## 对接我们主机要注意的坑

1. **只能用 MagicDNS 名访问。** 用 `100.x` 地址时 `Host` 对不上，主机直接 403；每个非 GET 请求都要带 `Origin: https://<名>:7443`；主机没有 CORS，且 `X-Frame-Options: DENY`。所以壳里只能让 WKWebView 顶层加载主机地址，不能把网页打进 App 包里。（`windows/host/HostAuth.cpp:248,262`）
2. **HEVC level 不报足，主机会压分辨率。** 4K60 要报 153，并带 `hevcLevel`、`preferredCodec`、`maxWidth/maxHeight`。只影响完全原生方案。（`windows/host/media/CaptureFit.h:95-109`）
3. **切后台就断。** 网页在 `pagehide` 时主动删会话（`web/app.js:709-712`），主机 40 秒未连通即过期，媒体只走 tailnet UDP。画中画要活着，必须保证进程不被挂起（音频后台模式 + 一直有声音在播）。
4. **`tailrtc` 不能当客户端用。** 它只有主机发送端。原生接收必须用 Google WebRTC；可搬的雏形在 `macos/Tests/MediaTransportTests/BlackBoxReceiverPeer.swift` 和 `BlackBoxReceiverMedia.swift`（含自写的 VideoToolbox HEVC 解码器）。
5. **触屏上没有游戏模式。** 现在的实现依赖 Pointer Lock，iOS 上默认关闭。手机上想转视角，要另做「相对移动触控板」。

## Tailscale 怎么接

- **依赖系统 Tailscale App（推荐）**：零成本，`*.ts.net` 证书公网可信。
- **App 内嵌 Tailscale**：官方 TailscaleKit 可用，但 WKWebView 里 WebRTC 的 UDP 走不了它，只对完全原生方案有意义。
- **设备列表**：三选一——手填主机名再用 `/api/device` 探活（不改主机）；调 Tailscale 官方 API（要在后台建一个只读的 OAuth client）；改主机把 `/api/peers` 放开给 tailnet 内的调用方。

## 建议的验证顺序

1. **10 分钟**：网页工具栏加一个「画中画」按钮（约 30 行），iPhone 上用 Safari 标签页打开，点按钮后回主屏幕，看画面是否继续。
2. **半天**：最小 WKWebView 壳（音频后台模式、`.playback` 会话、内联播放），验证四点：进后台后画中画画面是否继续；连接是否存活；锁屏后怎样；4K HEVC 跑 10 分钟会不会被系统杀掉。
3. 第 2 步通过就做方案 B；不通过就做混合方案。

## 没能确认的

- Safari / WKWebView 里远端 WebRTC 流进画中画后，App 进后台画面是否继续（最关键）。
- iPhone 的 Safari / WKWebView 能否稳定解 4K60 HEVC。
- 没有声音的流能否保活。
- Ferry iOS 端画中画的具体实现。
- Ferry 以后是否收费。
