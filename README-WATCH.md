# KuroCat 盯盘版 1.1.4

这是基于 [qianyiai/KuroCat v5.2.2](https://github.com/qianyiai/KuroCat/tree/56293a599b7116c734c5afd1eac82b2638b0c7f5) 的非官方 Windows 分支。上游许可见 [LICENSE](LICENSE)。上游文档中的预编译下载不包含本分支功能。首次使用请看 [盯盘说明](distribution/ReadMe.txt)。

## 1.1.4 状态解释

- 行情卡标签支持悬停和键盘查看实际判定、触发日、组合条件、旧标签保留或数据不足说明。

## 1.1.3 自选名称搜索

- 股票 → 自选 → 添加：输入中文名称片段，从下拉结果中按名称和交易所、代码选证券。也可用 ↑↓ 后回车。中文输入法选字尚未确认时不会发请求。
- 在线联想使用腾讯公开查询，可能因网络、服务或证券覆盖而变化。失败时显示可用的本机匹配，或继续用原有批量代码入口。港美股、场外基金不加入此列表。

## 1.1.1 自选拖排

- 股票 → 自选：拖动行左侧手柄，放开后保存顺序，行情页同步。也可聚焦手柄后按 ↑↓ 键。
- 自选仍存于原有本地配置中，无须迁移；点击证券名称查看图表，删除仍需单独确认。

## 1.1 图表更新

- 点击股票卡片或自选证券名称可打开图表。分时数据来自腾讯 `/appstock/app/minute/query`。仅在需要显示分时图时请求对应代码。分时请求不写入提醒状态，切换证券后旧响应不会覆盖新图表。
- `src/stock/intraday.ts` 过滤午休和盘后记录，按交易时段排列时间点，将累计成交量转为每分钟成交量。缺少连续记录时保留缺口。
- `src/stock/plot.ts` 和 `chart.ts` 绘制分时线、日 K、成交量和十字线。先对完整日线计算均线，再截取可视区间。MA20 和 MA60 支持独立开关，MA60 也可用于试算和自定义条件。
- 交互测试覆盖整张行情卡和独立历史按钮、切换证券、分时异常重试、均线开关、日期范围、悬停、锁定和键盘移动。

## 改动

- 在原版右键菜单加入「股票」页，集成行情、自选、指标、信号、提醒和设置。初始外观按奶牛猫、耳机、红项圈、圣诞帽和白色键盘配置。默认不启用开机启动、监控和 MCP 服务。可在设置中打开。
- 仅响应用户手动发起的原版版本检查，跳转上游发布页查看版本。不会自动用上游安装包替换盯盘分支。
- src/stock/core.ts 解析行情、计算指标和组合条件。量价估算与所有信号均按可见需求独立设计。收盘确认指行情时间达到 15:00 且收盘快照仍然符合条件。没有券商下单接口。
- src/stock/monitor.ts 在主宠物窗口里轮询，侧边菜单关闭和销毁不影响计时。store.ts 中列出同源 WebView2 本地存储键。bubbles.ts 复用原版原生窗口高度调整。panel.ts 和 panel.css 负责菜单。
- src-tauri/src/stock.rs 通过 WinHTTP 请求固定行情服务，校验证券代码并限制请求数量和响应体大小。原始字节交给 WebView2 按 GB18030 或 UTF-8 解码，数据不会作为脚本执行。
- Windows 配置目录和自启项独立。保留原版单实例逻辑，请先退出其他 KuroCat 实例。

## 本地开发与验证

使用 Node.js 24 和 npm，安装 Rust 稳定工具链。运行以下命令编译前端和执行无网络单元测试。

```sh
npm ci
node --test tests/stock.test.mjs tests/watch-order.test.mjs tests/stock-search.test.mjs
npm run build
```

可选：安装 Playwright 后，运行 `node --test tests/watch-order.browser.mjs`，用编译完成的菜单验证拖排。该测试不连接行情源。

在原生 Windows 10/11 x64 上可使用 Visual Studio C++ Build Tools、Windows SDK、Rust MSVC 和 WebView2 Runtime，运行下列命令生成含前端的桌面程序。

```sh
cargo build --manifest-path src-tauri/Cargo.toml --release --locked --bin KuroCat --features tauri/custom-protocol
```

本次交付在 Linux 使用 x86_64-w64-mingw32 GCC 和 binutils、Rust 1.99.0、Python 3.11+、NSIS 3.11 构建。请确保 makensis 和交叉编译工具可从 PATH 访问。

```sh
rustup target add x86_64-pc-windows-gnu
export CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16 CARGO_PROFILE_RELEASE_OPT_LEVEL=1 CARGO_BUILD_JOBS=2
cargo build --manifest-path src-tauri/Cargo.toml --release --locked --bin KuroCat --target x86_64-pc-windows-gnu --features tauri/custom-protocol
python3 distribution/package.py ../release
```

打包脚本适用于 GNU 目标，读取锁定版本 webview2-com-sys 0.39.1 内的 Microsoft WebView2Loader.dll，验证与 Microsoft.Web.WebView2 1.0.3800.47 的 x64 加载库 SHA-256 一致，附上许可后输出免安装压缩包和当前用户安装包。编译主程序前必须重新构建前端。未签名。

## 验证范围

- 已验证腾讯原始报价与日线样本、14 组图表、计算与提醒测试、TypeScript 构建及 Windows x64 交叉编译。
- Chromium 双窗口测试模拟 Tauri 调用，回放已获取的行情，检查六个页面、添加/删除、试算、编辑、断网恢复、小窗口、气泡和菜单销毁后继续盯盘。模拟交易时钟验证去重和收盘确认。
- 在独立 Wine 10 环境中运行安装器、核对安装文件、启动主程序的标准输入输出接口并卸载。尚未在原生 Windows 实机验证 WebView2 整体运行、WinHTTP 网络、键鼠响应及跨屏位置。
