# magpie-splash-gui

在 Magpie 中使用本地安装的 Splash 模型，按需启动，空闲自动释放。

专为 macOS Apple Silicon 设计，支持 Splash 1.8.0+ GUI 版本。

## 特性

- **自动发现模型**：扫描 Splash 本地模型目录，无需手动配置
- **按需启动**：首次请求时自动启动 Splash 服务，无需预先运行
- **空闲释放**：请求结束后自动停止服务，释放内存
- **智能路由**：同模型并发请求共享服务，切换模型时优雅排空
- **原生图标**：使用 Splash 应用官方图标

## 安装

### 前提条件

- macOS Apple Silicon
- [Splash](https://github.com/incoai/splash) 1.8.0+ GUI 版本
- Magpie 0.1.6250+

### 安装插件

```sh
magpie plugin add github:walunt/magpie-splash-gui
```

### 配置（可选）

```sh
magpie plugin options magpie-splash-gui '{"splashRoot": "/Applications/Splash.app/Contents/Resources/splash", "modelsDir": "~/Library/Application Support/Splash/models", "idleMs": 300000, "startupMs": 600000}'
```

### 启用插件

在 Magpie 中点击"启用本地 Splash"，或使用 CLI：

```sh
magpie plugin login splash
```

## 使用

在 Magpie 的 agent 页面选择模型：

```
splash/local/<模型目录名>
```

例如：
- `splash/local/My-Qwen-Model`
- `splash/local/My-LLama-Model-GGUF`

首次请求时插件会自动启动 Splash 服务，空闲 5 分钟后自动释放。

## 配置选项

| 选项 | 默认值 | 说明 |
|------|--------|------|
| `splashRoot` | `/Applications/Splash.app/Contents/Resources/splash` | Splash 应用资源目录 |
| `modelsDir` | `~/Library/Application Support/Splash/models` | 模型目录 |
| `idleMs` | `600000`（10 分钟） | 空闲多久后退出（毫秒），`-1` 表示一直挂载 |
| `startupMs` | `300000`（5 分钟） | 启动最长等待（毫秒） |
| `concurrency` | `4`（Splash 默认） | 最大并发请求数（1-8），更多请求同时处理但每个更慢 |
| `args` | `[]` | 额外 serve 参数，如 `["--max-memory=28G"]` |

### 设置面板

在 Magpie 中：
- **Provider 页面**：点击 Splash 服务商的"设置"按钮
- **Settings → Plugins**：找到 magpie-splash-gui 插件

可配置：
- Splash 应用目录
- 模型目录
- 空闲退出时间（分钟）
- 启动等待时间（分钟）
- 最大并发请求数（1-8）
- 额外 serve 参数

## 工作原理

1. **模型发现**：扫描 `models/.resolved/*/model.json`，识别本地安装的模型
2. **按需启动**：首次请求时 spawn `python3 -m server.server`，加载模型
3. **请求转发**：将 OpenAI 兼容 API 请求转发到本地服务
4. **空闲释放**：最后一个请求结束后，空闲超时则 SIGTERM 进程组
5. **进程监护**：通过 `SPLASH_APP_PID` 看门狗，宿主退出时自动清理

## 模型 ID 格式

插件自动从 Splash 模型目录生成模型 ID：

- **本地模型**：`local/<目标目录名>`
  - 例如：`/Users/yourname/models/My-Qwen-Model` → `local/My-Qwen-Model`
- **Hub 模型**：`owner/repo[:variant]`
  - 例如：`mlx-community/Qwen3.8-27B-4bit`

## 故障排除

### 模型列表为空

1. 确认 Splash 已安装模型：`ls ~/Library/Application\ Support/Splash/models/.resolved/`
2. 检查 `modelsDir` 配置是否正确
3. 在设置面板点击"重新扫描模型"

### 启动失败

1. 确认 Splash.app 路径正确：`ls /Applications/Splash.app/Contents/Resources/splash/`
2. 检查 Magpie 日志：`~/Library/Logs/magpie/app.log`
3. 确认 Python 和 engine 二进制存在

### 内存不足

在设置面板的"额外 serve 参数"中添加：
```
--max-memory=28G
```

## 开发

```sh
# 运行测试
npm test

# 本地开发
magpie plugin add ./path/to/magpie-splash-gui
```

## 许可证

MIT

## 致谢

- 基于 [baranwang/magpie-splash](https://github.com/baranwang/magpie-splash) 重写
- 适配 Splash 1.8.0+ GUI 版本
- 使用 [incoai/splash](https://github.com/incoai/splash) 作为推理引擎