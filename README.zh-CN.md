# ErgoAstra · Studio+ 核心

[English](README.md) | **简体中文**

> [!IMPORTANT]
> 本项目当前所有文档均由 AI 模型编写，尚未完成人工修改与校对。内容可能存在错误或遗漏，请仔细甄别，并在操作前核实关键信息。后续将逐步完成人工修改与校对。

> **射频性能：尚未验证射频性能是否符合预期。** 暂不对通信距离、时延、吞吐量或可靠性作出承诺。

[项目主页](https://github.com/c1od25/ErgoAstra/blob/main/README.zh-CN.md) · [协议参考](https://github.com/zmkfirmware/zmk-studio-messages)

## 功能与适用范围

Studio+ 核心模块负责解析通信帧、校验物理布局、导入键图及保存键位绑定。浏览器端状态管理依赖 `window`。本仓库仅提供编辑器核心逻辑，不包含图形界面、RPC 传输层、可下载镜像、字体或品牌素材。

## 模块组成

- [帧解码器](js/studio-framing.js)：转义保留字节、拼接分段数据并丢弃超长帧。
- [物理布局](js/physical-layout.js)：绘制前校验键位几何信息。
- [键图导入](js/keymap-json.js)：比较绑定并解析[行为参数](js/behavior-parameters.js)。
- [键图保存](js/device-save.js)：检查编辑冲突并写入变更的键位绑定。

## 冲突检测与回滚

保存前，编辑器重新读取设备上的键位绑定，与编辑开始时的快照逐项比较。若其他会话已修改设备上的绑定，编辑器会在首次写入前中止保存，避免覆盖已有修改。

写入过程中发生错误时，编辑器会在连接仍然有效的情况下，按写入顺序的逆序尝试恢复原有绑定。若设备断开连接，部分更改可能保留在设备上。

## 署名与许可

本项目独立维护，感谢 [ZMK Studio](https://github.com/zmkfirmware/zmk-studio) 和 ZMK 贡献者。`js/` 目录采用 [Apache-2.0](LICENSE-APACHE) 许可，保留上游 [NOTICE](NOTICE) 声明。原创文档和打包配置采用 [MIT](LICENSE) 许可。详见[项目致谢](https://github.com/c1od25/ErgoAstra/blob/main/doc/CREDITS.zh-CN.md)。

[贡献指南](CONTRIBUTING.zh-CN.md) · [安全政策](SECURITY.zh-CN.md)
