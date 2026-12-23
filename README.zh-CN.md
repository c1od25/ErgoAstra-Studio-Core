# ErgoAstra · Studio+ Web

[English](README.md) | **简体中文** · [第三方许可清单](https://github.com/c1od25/ErgoAstra/blob/main/doc/THIRD_PARTY_LICENSES.zh-CN.md)

> [!IMPORTANT]
> 本项目文档在 AI 模型的辅助下编写，尚未完成人工修改与校对。内容可能存在错误或遗漏，请仔细甄别，并在操作前核实关键信息。后续将逐步完成人工修改与校对。

用 `npm test` 测试保存冲突与回退。在仓库根目录运行 `./scripts/test.sh`，无需硬件。

[主机测试](https://github.com/c1od25/ErgoAstra/blob/main/doc/TESTING.zh-CN.md) · [架构与依赖](https://github.com/c1od25/ErgoAstra/blob/main/doc/ARCHITECTURE.zh-CN.md) · [AI 辅助开发](https://github.com/c1od25/ErgoAstra/blob/main/doc/AI_DEVELOPMENT.zh-CN.md)

> **射频性能：尚未验证射频性能是否符合预期。** 暂不对通信距离、时延、吞吐量或可靠性作出承诺。

[项目主页](https://github.com/c1od25/ErgoAstra/blob/main/README.zh-CN.md) · [协议参考](https://github.com/zmkfirmware/zmk-studio-messages)

## 功能与适用范围

Studio+ 提供可视化键图编辑器、Web Serial 通信、布局校验、键图导入和保存。无需设备即可浏览关于页、按键页和发布页。公开版的固件清单为空，不附带镜像、桌面打包工具或内部服务。

## Studio+ 界面导览

### 编辑键位

编辑前可用右上角的「导出」备份当前键图。在左侧选择图层，点击上方分体键盘中的目标键，再从下方键盘选择键值。左下角的图例区分普通、已选中和待保存的键位。

![Studio+ 编辑器显示 Layer 0 分体键图、键值选择区和导入导出按钮](images/keymap-editor.jpeg)

### 查看布局与按键事件

另一套布局在左右半区之间增加了方向键和回车键。左侧可切换 BASE、FN、WIN-LOCK 和 DIR 层。右下角的 ShowKey 按时间列出按下和松开事件，并显示每分钟操作次数（APM）的变化。

![带独立方向键区的 BASE 层，右下角显示 ShowKey 事件和 APM 曲线](images/layout-showkey.jpeg)

### 绑定输出切换键

选中目标键后，在左侧选择 **Output Selection**。可以让这个键在 2.4 GHz、USB 和蓝牙低功耗（BLE）之间循环切换，也可以让它直接切到指定模式。

![Layer 1 上的输出选择弹窗，包含循环切换和三种指定输出选项](images/output-selection.jpeg)

### 调整无线设置

「无线设置」可以调整空闲多久后进入休眠，并选择 2.4 GHz 回报率。图中设置为 300 秒后休眠，目标回报率为 1000 Hz。实际回报率需另行测量。

![无线设置窗口显示 300 秒休眠延时及 125、250、500、1000 Hz 四档回报率](images/wireless-settings.jpeg)

## 本机运行

使用 Node.js 22.12+ 和 npm。在仓库根目录运行：

```sh
npm ci
npm run dev
```

打开 http://127.0.0.1:4173/ 。如端口已占用，使用 `npm run dev -- --port 5174`。在支持 Web Serial 的桌面 Chrome 或 Edge 中连接兼容的 USB 接收器，核对串口后再授权。只使用可信页面，保存会更改设备键图。部分字体会请求 `fonts.gstatic.com`。

停止开发服务后运行 `npm run build` 和 `npm run preview`。部署时从站点根路径提供 `dist/` 的全部内容，保留 `licenses/`。远程访问 Web Serial 需要 HTTPS。Vite 预览仅供本机检查。

## 模块组成

- [帧解码器](js/studio-framing.js)：转义保留字节、拼接分段数据并丢弃超长帧。
- [物理布局](js/physical-layout.js)：绘制前校验键位几何信息。
- [键图导入](js/keymap-json.js)：比较绑定并解析[行为参数](js/behavior-parameters.js)。
- [键图保存](js/device-save.js)：检查编辑冲突并写入变更的键位绑定。

## 冲突检测与回滚

保存前，编辑器重新读取设备上的键位绑定，与编辑开始时的快照逐项比较。若其他会话已修改设备上的绑定，编辑器会在首次写入前中止保存，避免覆盖已有修改。

写入过程中发生错误时，编辑器会在连接仍然有效的情况下，按写入顺序的逆序尝试恢复原有绑定。若设备断开连接，部分更改可能保留在设备上。

## 署名与许可

编辑器改编自 [ZMK Studio](https://github.com/zmkfirmware/zmk-studio)，采用 [Apache-2.0](LICENSE-APACHE)，保留 [NOTICE](NOTICE)。原创文档和打包配置采用 [MIT](LICENSE)。HID 表、协议、字体及图标按[各自声明](public/licenses/ASSETS.md)分发。

[贡献指南](CONTRIBUTING.zh-CN.md) · [安全政策](SECURITY.zh-CN.md)
