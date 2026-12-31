# Larimar · SummerNight

> 在夏夜与天青（Larimar）相遇，让故事在每一次选择与手机消息间慢慢展开。

由大语言模型驱动的沉浸式 Galgame 网页与拟真手机社交引擎，无需构建即可独立运行。填入 API、导入预设与世界书，开启属于你的故事。

[![Code License - PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/Code_License-PolyForm_Noncommercial_1.0.0-3B82A0?style=flat-square)](./LICENSE)
[![Asset License - CC BY-NC-ND 4.0](https://img.shields.io/badge/Asset_License-CC_BY--NC--ND_4.0-527D9C?style=flat-square)](https://creativecommons.org/licenses/by-nc-nd/4.0/deed.zh-hans)
[![Stack - Vanilla JS · Zero Build](https://img.shields.io/badge/Stack-Vanilla_JS_%C2%B7_Zero_Build-4B91B0?style=flat-square)](#快速开始)
[![Compatibility - TavernHelper 4.x](https://img.shields.io/badge/Compatibility-TavernHelper_4.x-786EAC?style=flat-square)](#核心特性)
[![Assets - Hugging Face Cache](https://img.shields.io/badge/Assets-Hugging_Face_Cache-D5A45C?style=flat-square)](#核心特性)

## 核心特性

- **沉浸式舞台与并发重 Roll**：多图层立绘、CG 与 BGM 演出，由好感和心理状态实时驱动；支持 1×–6× 并发候选、流式生成中自由切换（Swipe While Generating）及独立变量快照回溯。
- **拟真手机社交与记忆隔离**：内置 LINE 私聊（天青语义 GIF 表情包、发图）、Twitter 广场、Twitch 直播与事务所日程；区分公开、私密记忆的可见范围，并在剧情回退时清理失效状态。
- **酒馆助手（TavernHelper）生态兼容**：支持酒馆预设正则、宏替换、MVU 变量联动与独立前端渲染沙盒面板。
- **多协议 API、独立代理与流式诊断**：兼容 OpenAI Chat Completions、OpenAI Responses（`/v1/responses`）、Claude 和 Gemini（`v1beta`）；按端点独立配置直连、本地 `8787` 代理或自定义反代，一键验证流式输出，区分空正文拦截、HTTP 405 路径错误及 CORS 跨域等异常。
- **响应式布局与本地预缓存**：支持桌面宽屏舞台与手机竖屏适配、移动端系统分享及长按存图；首次进入预缓存 Hugging Face 媒体资源至浏览器本地 `CacheStorage`。

## 快速开始

1. **启动静态前端**：在项目根目录执行 `python -m http.server 8000`（或使用任意静态服务器），浏览器打开 [http://127.0.0.1:8000](http://127.0.0.1:8000)。
2. **启动本地跨域代理（可选）**：进入 `proxy/`，依次执行 `npm install` 和 `node server.js`，默认监听 `http://127.0.0.1:8787`，供不支持浏览器直连 CORS 的端点选用。
3. **配置 API 并开始**：在游戏工具栏或首页进入「设置 → API」，填入文本 API（可选配置生图 API）的 Key 与端点，点击「验证流式输出」，导入需要的预设和世界书后开始游玩。

## 目录结构

```text
Larimar/
├── index.html       # 网页入口
├── backend/         # API、剧情解析、角色状态、预设、世界书、记忆、存档
├── interface/       # 标题、舞台、设置、虚拟手机及图片查看器
├── resource/        # 角色头像、立绘索引、背景/CG、表情包、默认世界书与变量
├── proxy/           # 可选的本地 CORS 中转（server.js）
└── preset/          # 预设使用说明
```

角色资源与世界观配置目前分别由 `resource/` 和 `backend/` 管理，仓库尚无独立的 `character/`、`world/` 目录。

## 开发路线与进度

**31 / 35 项已完成，4 项待开发。**

- [x] 手机适配（预设 + 世界书）
- [x] 「正在生成」提示（本体）
- [x] 「正在生成」提示（次生）
- [x] 立绘切换延迟
- [x] API 地址两种格式（/v1 根与 /proxy/openai 类；不含 CORS 直连）
- [x] 多首条选择
- [x] 直播（Twitch 手机界面：历史列表 / 手动刷新 / 回放 / 主线挂靠）
- [x] 对话框相对高度位置（窄屏贴底叠工具栏 + 设置滑块）
- [x] 对话框动态设定高度
- [x] 选择界面和 CG 界面的交互
- [x] 重构变量
- [x] 手机界面（SNS、Twitter、直播、事务所）
- [x] 滑动重 roll
- [x] API 基础错误提示
- [x] 修复首次配置文字 API 时默认端点 ID 变化导致地址未保存的问题
- [x] 改进错误摘要：区分空正文、格式错误和网络失败，提供 CORS / 405 排查指引
- [x] 文字 API 按端点配置可信代理，验证流式输出兼容性
- [x] Claude / Gemini 格式 API 适配
- [x] API 设置页更新为多API端点储存
- [x] 提示词页更新为世界书-条目格式
- [x] LINE 私聊通话「连接」按钮：接入提示词钩子（`onCallConnect`）
- [ ] 傻瓜式添加角色和图片（包括手机部分）
- [x] 手机端支持
- [x] 生图通道：Banana/GPT 与 NovelAI，支持 NovelAI 采样参数配置
- [x] 动态 CG、LINE 和 Twitter 异步配图，支持分场景开关
- [x] 本地图库：IndexedDB 缓存、自动收录、多选删除
- [x] 生成图片查看器：缩放、拖动、1:1、左旋、导出原图
- [x] 失败重试、单图提示词编辑与重绘
- [x] CG / GAL 切换按钮与生成提示分开布局
- [x] 手机真机验证：系统分享、保存到相册与下载回退
- [ ] 角色外观一致性：参考立绘、区分剧情 CG 与手机随拍风格
- [ ] 生图并发限制、缓存清理策略及 SD WebUI / ComfyUI 接入评估
- [x] 社交互动评估：玩家主动发推、LINE 发图、公开与私聊信息隔离、剧情回退
- [x] 直播配图评估：封面、背景或关键画面，回放复用及单场生图上限
- [ ] 多人群聊

## 创作分工与版权协议

Copyright (c) 2026 SatoriZeppelin & liuguangyunxia

**创作分工**：

- **程序架构与核心代码**：主要由 **SatoriZeppelin** 编写（**liuguangyunxia** 参与后续功能扩展与维护）。
- **角色人设、世界观设定与美术资产**（立绘、CG、表情包等图片与设定内容）：主要由 **liuguangyunxia** 创作。

- **程序代码**：采用 [PolyForm Noncommercial License 1.0.0](./LICENSE) 授权。允许个人学习、非商业研究及公益性质的阅读、修改与分享；**严禁任何商业用途**（包括但不限于售卖源码/整合包、付费代部署、商业 SaaS / 会员订阅服务、商业引流变现等）。
- **角色与美术等创作资产**（角色人设、世界观与剧情提示词、立绘、CG、表情包等）：采用 [CC BY-NC-ND 4.0（署名-非商业性使用-禁止演绎 4.0 国际）](https://creativecommons.org/licenses/by-nc-nd/4.0/deed.zh-hans) 授权。转载或展示需保留原作者署名，禁止任何商业使用，未经许可不得将角色美术与设定资产拆分、篡改或制作衍生包另行分发。 如需商用或另行分发演绎作品，请事先取得相应资产权利人许可（主要创作者为 liuguangyunxia）。
- 第三方字体、音频及其他第三方素材的权利归各自权利人所有，并遵循其原有授权条款。
