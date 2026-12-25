# Larimar · SummerNight Plus

独立运行的天青 Galgame 网页：填入 API、导入预设/世界书后即可游玩。

## 目录概览

```
├── index.html       # 入口
├── backend/         # 解析、API、预设、存档
├── interface/       # 舞台、设置、标题界面
├── resource/        # 立绘 / 背景 / CG 等资源表
├── proxy/           # 可选：本地 CORS 中转（server.js）
└── preset/          # 预设说明
```

- 不依赖 SillyTavern / MVU，可单独部署（含 GitHub Pages）
- API 默认浏览器直连（需密钥）；遇 CORS 时可另开 `proxy/` 本地中转
- 系统图标等资源见 `resource/system.js`（Hugging Face 在线链接）
- 将会在未来加入更多角色（maybe）

## TodoList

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
- [ ] 滑动重 roll
- [x] API 报错正确显示
- [x] Claude / Gemini 格式 API 适配
- [x] API 设置页更新为多API端点储存
- [x] 提示词页更新为世界书-条目格式
- [x] LINE 私聊通话「连接」按钮：接入提示词钩子（`onCallConnect`）
- [ ] 傻瓜式添加角色和图片（包括手机部分）
- [ ] 手机端支持
- [ ] 文生图支持（分 **CG 生图** 与 **Twitter 生图** 双管线）
   - [ ] **共享基建**：
     - [ ] `backend/api.js` 新增 `'image'` 路由与端点设置（OpenAI `/images/generations`、Gemini 生图、可选 NovelAI / SD WebUI / ComfyUI，经 `proxy/server.js` 转发）
     - [ ] 新增 `backend/image-store.js`（IndexedDB 存储图片 Blob 与元数据 + ObjectURL 缓存，避免占满 `localStorage` 5MB 配额）
     - [ ] 角色外观一致性方案（基于 `<character_profile_tianqing>` 的固定外貌特征描述词 + 可选参考立绘垫图）
     - [ ] 异步非阻塞生图队列与并发/缓存清理管理
   - [ ] **CG 生图（Galgame 剧情 CG 风格）**：
     - [ ] 触发与解析（`backend/parse.js`）：`<CG|名>` 未命中 `window.天青_cg` 时自动回退生图，或解析 `<image>` / 剧情生图描述标签
     - [ ] 提示词管线：锁定日系 Galgame 精致 CG 插画质感、16:9 横屏光影构图 + 角色外貌锁 + 当前剧情动作/情绪/场景注入
     - [ ] 舞台渲染（`interface/stage.js`、`stage.css`）：`paintCgImage` 异步支持 IndexedDB URL、生成中占位加载态与成图淡入替换
     - [ ] 图库管理（`interface/settings-image.js`）：生成 CG 写入画廊支持大图预览、单张重绘、下载与删除
   - [ ] **Twitter 生图（日常抓拍 / SNS 配图风格）**：
     - [ ] 解析与状态（`interface/phone-twitter-generate.js`）：为 `<twitter_account>` 扩展可选配图标签（如 `<twitter_media>`），推文对象仅存 `mediaId` / `mediaPrompt` / `mediaStatus`（注：涉及 `DEFAULT_PROMPTS.twitter` 正文改动需按规范由玩家确认或手动填入）
     - [ ] 提示词管线：区分于 CG 的生活日常质感（自拍/排练室随拍/咖啡食物/演出后台花絮/路人视角街景，1:1 或 4:3 比例、自然光与生活构图）
     - [ ] UI 渲染（`interface/phone-twitter.js`、`phone-twitter.css`）：时间线卡片与详情页嵌入图片容器、骨架屏加载态、失败重试按钮及点击灯箱查看大图
- [ ] 多人群聊
