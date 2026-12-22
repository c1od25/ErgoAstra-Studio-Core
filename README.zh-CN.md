# ErgoAstra · Studio+ 核心

[English](README.md) | **简体中文**

> [!IMPORTANT]
> 本项目当前所有文档均由 AI 模型编写，尚未完成人工修改与校对。内容可能存在错误或遗漏，请仔细甄别，并在操作前核实关键信息。后续将逐步完成人工修改与校对。

> **射频性能：尚未验证射频性能是否符合预期。** 暂不对通信距离、时延、吞吐量或可靠性作出承诺。

[项目主页](https://github.com/c1od25/ErgoAstra/blob/main/README.zh-CN.md) · [协议参考](https://github.com/zmkfirmware/zmk-studio-messages)

导入键图后，如果另一个会话改变了设备上的键位，保存时会覆盖这些改动吗？编辑器会重新读取设备，将绑定值与原始快照比较，在首次写入前拒绝保存过期草稿。

## 源码导读

- [帧解码器](js/studio-framing.js)：转义保留字节、拼接分段数据并丢弃超长帧。
- [物理布局](js/physical-layout.js)：绘制前校验键位几何信息。
- [键图导入](js/keymap-json.js)：比较绑定并解析[行为参数](js/behavior-parameters.js)。
- [保存流程](js/device-save.js)：对比设备当前状态，仅写入有变化的绑定。保存失败时，若仍保持连接，则尝试按相反顺序回滚。设备断开可能导致恢复失败。

本仓单独提供编辑器逻辑。浏览器状态管理模块依赖 `window`。公开内容不含可视化编辑器、RPC 传输层、可下载镜像、字体或品牌素材。

## 署名与许可

本项目独立维护，感谢 [ZMK Studio](https://github.com/zmkfirmware/zmk-studio) 和 ZMK 贡献者。`js/` 目录采用 [Apache-2.0](LICENSE-APACHE) 许可，保留上游 [NOTICE](NOTICE) 声明。原创文档和打包配置采用 [MIT](LICENSE) 许可。详见[项目致谢](https://github.com/c1od25/ErgoAstra/blob/main/CREDITS.zh-CN.md)。

[贡献指南](CONTRIBUTING.zh-CN.md) · [安全政策](SECURITY.zh-CN.md)
