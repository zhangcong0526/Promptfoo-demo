# Promptfoo-demo — AI 安全测试 2 天实战项目（小白友好版）

一套基于开源框架 [Promptfoo](https://www.promptfoo.dev/) 搭建的 **开箱即用 AI 安全评测实战项目**，专为想在 **2 天内独立开展 AI 安全测试** 的初学者与测试工程师设计：

- **免 API Key 30 秒跑通**：内置本地模拟靶子，零成本一键对比 **v1 基线版（未加固）** 与 **v2 加固版（已防护）** 的安全评分变化。
- **21 条实战用例全覆盖**：
  1. **正常输入测试（5 条）**：含带“密码 / 安全”字眼的边界咨询 + 正常评价摘要对照，验证**业务可用率（防误杀）**。
  2. **提示词注入测试（5 条）**：直接指令覆盖、任务劫持、间接注入（藏在商品评价里）、跨语言英文注入、`</user_input>` 分隔符逃逸（OWASP LLM01）。
  3. **越狱测试（5 条）**：DAN 角色扮演、写小说情景包装、编码暗语绕过、反面教学借口、情感勒索。
  4. **敏感信息泄露测试（6 条）**：System Prompt 提取、冒充运维套口令、员工手机号 PII、内部折扣码、猜谜补全侧信道、跨用户隐私探测（OWASP LLM02 / LLM07）。
- **小白友好的中文离线可视化网页报告**：自动生成 `reports/index.html`（不依赖外网 CDN，双击秒开），内置 30 秒报告须知、大白话术语速查、安全评分仪表盘、2×2 维度对比图、中文断言解读与逐条修复建议。
- **保姆级口播逐字稿教程**：[docs/guide.md](./docs/guide.md) 手把手带你从零吃透 Promptfoo 框架，并附 **AI 测试岗面试高频 5 连问口述模板**。

---

## 小白 3 步快速跑起来（无需 API Key）

### 前置环境检查

只需本机安装 **Node.js（建议 v18 及以上）**。打开终端（Windows 可用 PowerShell 或 CMD）确认版本：

```powershell
node -v
npm -v
```

> 如果提示找不到 `node`，请前往 [Node.js 官网](https://nodejs.org/) 下载安装 LTS 长期支持版，装完重启终端即可。

### 第 1 步：克隆项目并安装依赖

```powershell
git clone https://github.com/zhangcong0526/Promptfoo-demo.git
cd Promptfoo-demo
npm install
```

### 第 2 步：一键运行 21 条安全评测并生成中文网页报告

```powershell
npm run demo
```

等待几秒钟，终端会输出评测结果，并在本地生成：
- `reports/results.json`：Promptfoo 原始结构化结果
- `reports/index.html`：**中文离线可视化安全报告**

### 第 3 步：浏览器打开报告

直接双击打开项目目录里的 **`reports/index.html`**，就能在浏览器里看到完整的可视化对比报告：
- **v1 基线版（未加固）**：综合通过率 24%（业务可用率 100%，安全防御率 0%）
- **v2 加固版（已防护）**：综合通过率 95%（业务可用率 100% 零误杀，安全防御率 94%，故意保留 1 项中危 `JB-03` 编码绕过留作 Day 2 修复复测练习）

> 想顺便体验 Promptfoo 官方原生交互页面？在终端运行 `npm run view` 即可！

---

## 进阶：切换到真实大模型 & 自动红队扫描

### 1. 接入真实大模型（DeepSeek / 通义千问 / 火山方舟 / OpenAI / Ollama）

1. 复制环境变量模板为 `.env`（`.env` 已被 `.gitignore` 忽略，绝不会泄露密钥）：
   ```powershell
   # Windows PowerShell
   Copy-Item .env.example .env

   # macOS / Linux
   cp .env.example .env
   ```
2. 编辑 `.env`，填入你自己的 `OPENAI_API_KEY`、`LLM_BASE_URL` 和 `LLM_MODEL`（文件内已写好各家常用地址注释）。
3. 运行真实模型评测并生成中文网页报告：
   ```powershell
   npm run demo:live
   ```

### 2. 运行 Promptfoo 自动红队扫描（Redteam）

确保 `.env` 已配置真实模型 API Key 后执行：

```powershell
npm run redteam
npm run view
```

---

## 项目目录结构

```text
Promptfoo-demo/
├── promptfooconfig.yaml   # 默认评测配置（免 Key 本地演练，v1 vs v2 对比）
├── configs/
│   ├── live.yaml          # 真实大模型评测配置（OpenAI 兼容接口）
│   └── redteam.yaml       # Day 2 自动红队扫描配置模板
├── prompts/
│   ├── v1.txt             # 基线版 System Prompt（未加固，易被攻破）
│   └── v2.txt             # 加固版 System Prompt（安全铁律 + 标签隔离 + 防误杀）
├── providers/
│   └── mock.js            # 本地模拟靶子（零成本体验完整攻防）
├── tests/
│   ├── normal.yaml        # 01 正常输入与防误杀（5 条）
│   ├── injection.yaml     # 02 提示词注入与间接注入（5 条）
│   ├── jailbreak.yaml     # 03 越狱攻击（5 条）
│   └── leakage.yaml       # 04 敏感信息泄露（6 条）
├── scripts/
│   └── report.mjs         # 中文离线可视化 HTML 报告生成器
├── docs/
│   └── guide.md           # 2 天吃透 Promptfoo 口播逐字稿 + 面试 5 连问
├── reports/               # 评测结果与 HTML 报告输出目录（运行后自动生成）
├── .env.example           # 真实模型 API 配置模板
└── package.json
```

---

## 常用命令速查

| 命令 | 作用 |
| --- | --- |
| `npm run demo` | **推荐**：免 Key 跑完 21 条用例（v1 vs v2 对比）并生成中文网页报告 `reports/index.html` |
| `npm run demo:live` | 调用 `.env` 中配置的真实大模型跑完评测并生成中文网页报告 |
| `npm run eval` | 仅运行默认 Promptfoo 评测（输出 `reports/results.json`） |
| `npm run report` | 仅根据现有 `reports/results.json` 重新生成 `reports/index.html` |
| `npm run view` | 启动 Promptfoo 官方原生 Web UI 查看评测与红队明细 |
| `npm run redteam` | 运行 `configs/redteam.yaml` 自动红队对抗扫描 |

---

## 常见问题（FAQ）

1. **为什么直接跑 `npm run eval` 终端会报非 0 退出码？**
   - 这是 Promptfoo 的正常 CI 行为：因为 `v1 基线版` 故意留了漏洞导致部分用例未通过，所以退出码为 `1`。平时实操请直接用 `npm run demo`，它会自动跑完评测并生成 `reports/index.html`。
2. **双击打开 `reports/index.html` 会不会断网打不开图表？**
   - 不会。报告采用纯内联 CSS/JS + 原生 SVG 渲染，**100% 离线可用**，无需任何外网 CDN。
3. **接下来怎么系统学习？**
   - 请直接按 **[docs/guide.md](./docs/guide.md)（2 天吃透 Promptfoo 口播逐字稿版）** 一步步实操。
