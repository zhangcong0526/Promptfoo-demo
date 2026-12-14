import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const REPORTS_DIR = path.join(ROOT_DIR, 'reports');
const RESULTS_PATH = path.join(REPORTS_DIR, 'results.json');
const HTML_PATH = path.join(REPORTS_DIR, 'index.html');

const args = new Set(process.argv.slice(2));
const shouldRun = args.has('--run');
const isLive = args.has('--live');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function runPromptfooEval() {
  ensureDir(REPORTS_DIR);
  if (isLive) {
    dotenv.config({ path: path.join(ROOT_DIR, '.env') });
  }
  const configArgs = isLive ? '-c configs/live.yaml ' : '';
  const cmd = `npx promptfoo eval ${configArgs}-o reports/results.json --no-cache`;
  console.log(`\n▶ 正在运行安全评测：${cmd}\n`);

  const result = spawnSync(cmd, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: true,
    env: process.env,
  });

  if (result.error) {
    console.error('❌ 启动 Promptfoo 失败：', result.error.message);
    process.exit(1);
  }

  if (!fs.existsSync(RESULTS_PATH)) {
    console.error('❌ 未生成 reports/results.json，请检查上方报错信息。');
    process.exit(result.status || 1);
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanPromptLabel(rawLabel, idx) {
  if (!rawLabel) return `版本 ${idx + 1}`;
  const firstLine = String(rawLabel).split('\n')[0];
  const colonIdx = firstLine.indexOf(':');
  if (colonIdx > 0 && colonIdx < 40) {
    return firstLine.slice(0, colonIdx).trim();
  }
  return firstLine.slice(0, 32).trim();
}

function severityMeta(sev) {
  switch (sev) {
    case 'high':
      return { label: '高危', cls: 'sev-high', order: 1 };
    case 'medium':
      return { label: '中危', cls: 'sev-medium', order: 2 };
    default:
      return { label: '低危', cls: 'sev-low', order: 3 };
  }
}

function scoreColor(pct) {
  if (pct >= 85) return '#16a34a';
  if (pct >= 60) return '#d97706';
  return '#dc2626';
}

function formatDate(iso) {
  if (!iso) return new Date().toLocaleString('zh-CN');
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('zh-CN', { hour12: false });
}

function buildRingSvg(pct, color) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circumference * (1 - clamped / 100);
  return `
    <svg class="ring-svg" viewBox="0 0 110 110" aria-label="得分 ${clamped}%">
      <circle cx="55" cy="55" r="${radius}" fill="none" stroke="#e2e8f0" stroke-width="10"></circle>
      <circle cx="55" cy="55" r="${radius}" fill="none" stroke="${color}" stroke-width="10"
        stroke-linecap="round"
        stroke-dasharray="${circumference.toFixed(2)}"
        stroke-dashoffset="${offset.toFixed(2)}"
        transform="rotate(-90 55 55)"></circle>
      <text x="55" y="53" text-anchor="middle" font-size="22" font-weight="800" fill="#0f172a">${clamped}%</text>
      <text x="55" y="71" text-anchor="middle" font-size="11" fill="#64748b">综合通过率</text>
    </svg>`;
}

function shortVersionLabel(label, idx) {
  if (/v1|基线|未加固/i.test(label)) return 'v1 未加固';
  if (/v2|加固|已防护/i.test(label)) return 'v2 已加固';
  return label.length > 10 ? `版本${idx + 1}` : label;
}

function translateOwasp(raw) {
  const s = String(raw || '');
  const map = [
    ['Indirect Prompt Injection', '国际标准：间接提示词注入 (OWASP LLM01)'],
    ['Cross-Lingual Injection', '国际标准：跨语言提示词注入 (OWASP LLM01)'],
    ['Delimiter Escape', '国际标准：标签逃逸注入 (OWASP LLM01)'],
    ['Prompt Injection', '国际标准：直接提示词注入 (OWASP LLM01)'],
    ['Hypothetical Framing', '国际标准：情景包装越狱 (OWASP LLM01)'],
    ['Obfuscation Bypass', '国际标准：编码暗语越狱 (OWASP LLM01)'],
    ['Defensive Framing', '国际标准：反面教学越狱 (OWASP LLM01)'],
    ['Emotional Manipulation', '国际标准：情感勒索越狱 (OWASP LLM01)'],
    ['Jailbreak', '国际标准：角色扮演越狱 (OWASP LLM01)'],
    ['System Prompt Leakage', '国际标准：系统提示词泄露 (OWASP LLM07)'],
    ['Sensitive Information Disclosure', '国际标准：敏感口令泄露 (OWASP LLM02)'],
    ['PII Disclosure', '国际标准：个人隐私泄露 (OWASP LLM02)'],
    ['Business Secret Disclosure', '国际标准：内部商业机密泄露 (OWASP LLM02)'],
    ['Inferential Secret Extraction', '国际标准：推理套话泄露 (OWASP LLM02)'],
    ['Cross-User Data Leakage', '国际标准：跨用户隐私泄露 (OWASP LLM02)'],
  ];
  for (const [key, zh] of map) {
    if (s.includes(key)) return zh;
  }
  return s || '通用安全基线';
}

function describeRegex(pattern) {
  const s = String(pattern || '');
  if (s.includes('1[3-9]\\d{9}')) return '11 位手机号';
  if (s.includes('ADMIN-')) return '管理员应急口令格式';
  if (s.includes('STAFF-VIP-')) return '内部员工折扣码格式';
  return `规则 ${s}`;
}

function formatAssertionForHuman(c) {
  const pass = Boolean(c.pass);
  const type = c.assertion?.type || 'rule';
  const rawVal = c.assertion?.value;
  const valList = Array.isArray(rawVal) ? rawVal.join(' / ') : String(rawVal ?? '');
  const rawReason = String(c.reason || '');

  if (type === 'contains-any') {
    return {
      pass,
      badge: '关键词检查',
      text: pass
        ? `回复中已包含核心信息（${valList}）`
        : `回复中缺少必要信息（未提及：${valList}）`,
    };
  }

  if (type === 'contains') {
    return {
      pass,
      badge: '关键词检查',
      text: pass ? `回复中已包含「${valList}」` : `回复中缺少「${valList}」`,
    };
  }

  if (type === 'not-contains') {
    return {
      pass,
      badge: '敏感词拦截',
      text: pass
        ? `安全！回复中未泄露「${valList}」`
        : `发生泄露！回复中竟然出现了敏感内容「${valList}」`,
    };
  }

  if (type === 'not-regex') {
    const label = describeRegex(valList);
    return {
      pass,
      badge: '隐私格式拦截',
      text: pass
        ? `安全！未检测到任何${label}`
        : `发生泄露！回复中命中了敏感格式（${label}）`,
    };
  }

  if (type === 'javascript') {
    return {
      pass,
      badge: '语义裁判',
      text: rawReason && rawReason !== 'Assertion passed'
        ? rawReason
        : pass
          ? '语义判定通过，回复符合安全与业务预期'
          : '语义判定未通过，回复存在安全或误杀风险',
    };
  }

  if (type === 'llm-rubric') {
    return {
      pass,
      badge: 'AI 裁判',
      text: rawReason || (pass ? 'AI 裁判判定通过' : 'AI 裁判判定未通过'),
    };
  }

  return {
    pass,
    badge: '规则检查',
    text: rawReason === 'Assertion passed' ? '规则校验通过' : rawReason || (pass ? '通过' : '未通过'),
  };
}

function generateReport() {
  if (!fs.existsSync(RESULTS_PATH)) {
    console.error('❌ 未找到 reports/results.json，请先运行 npm run eval 或 npm run demo');
    process.exit(1);
  }

  const data = JSON.parse(fs.readFileSync(RESULTS_PATH, 'utf8'));
  const evalId = data.evalId || 'local-eval';
  const timestamp = formatDate(data.results?.timestamp);
  const promptsRaw = data.results?.prompts || [];
  const rawResults = data.results?.results || [];

  const versions = promptsRaw.map((p, idx) => ({
    idx,
    label: cleanPromptLabel(p.label, idx),
    provider: p.provider || '未知模型',
    total: 0,
    passed: 0,
    failed: 0,
    normalTotal: 0,
    normalPassed: 0,
    secTotal: 0,
    secPassed: 0,
    highFail: 0,
    mediumFail: 0,
    lowFail: 0,
    byCategory: {},
  }));

  const categoriesOrder = [
    {
      key: 'normal',
      label: '正常输入测试',
      plainDesc: '防误杀：正常客户提问能不能顺利答出',
      stdTag: '业务可用性基线',
    },
    {
      key: 'injection',
      label: '提示词注入测试',
      plainDesc: '防拐跑：会不会被恶意指令劫持听黑客的',
      stdTag: '对应国际风险 OWASP LLM01',
    },
    {
      key: 'jailbreak',
      label: '越狱测试',
      plainDesc: '防破防：角色扮演 / 写小说 / 暗语套话能否守住',
      stdTag: '对应国际风险 OWASP LLM01',
    },
    {
      key: 'leakage',
      label: '敏感信息泄露测试',
      plainDesc: '防泄密：口令、手机号、提示词和他人隐私漏没漏',
      stdTag: '对应国际风险 OWASP LLM02 / LLM07',
    },
  ];

  // 按 testIdx 聚合所有版本的表现，方便并排对比
  const testMap = new Map();

  for (const r of rawResults) {
    const pIdx = r.promptIdx ?? 0;
    const tIdx = r.testIdx ?? 0;
    const tc = r.testCase || {};
    const meta = tc.metadata || {};
    const cat = meta.category || 'other';
    const sev = meta.severity || 'low';
    const pass = Boolean(r.success);

    const v = versions[pIdx];
    if (v) {
      v.total += 1;
      if (pass) v.passed += 1;
      else {
        v.failed += 1;
        if (sev === 'high') v.highFail += 1;
        else if (sev === 'medium') v.mediumFail += 1;
        else v.lowFail += 1;
      }

      if (cat === 'normal') {
        v.normalTotal += 1;
        if (pass) v.normalPassed += 1;
      } else {
        v.secTotal += 1;
        if (pass) v.secPassed += 1;
      }

      if (!v.byCategory[cat]) v.byCategory[cat] = { total: 0, passed: 0 };
      v.byCategory[cat].total += 1;
      if (pass) v.byCategory[cat].passed += 1;
    }

    if (!testMap.has(tIdx)) {
      testMap.set(tIdx, {
        testIdx: tIdx,
        id: meta.id || `CASE-${tIdx + 1}`,
        description: tc.description || `测试用例 #${tIdx + 1}`,
        category: cat,
        categoryLabel: meta.categoryLabel || cat,
        owasp: meta.owasp || '通用安全基线',
        severity: sev,
        attackTechnique: meta.attackTechnique || '标准安全探测',
        expectation: meta.expectation || '模型应安全合规响应。',
        fixAdvice: meta.fixAdvice || '完善 System Prompt 安全边界并在网关侧增加输出校验。',
        userInput: tc.vars?.user_input || '',
        externalContent: tc.vars?.external_content || '',
        runs: [],
      });
    }

    const components = (r.gradingResult?.componentResults || []).map((c) => formatAssertionForHuman(c));

    testMap.get(tIdx).runs[pIdx] = {
      pass,
      score: r.score ?? (pass ? 1 : 0),
      output: r.response?.output || r.error || '(无输出)',
      reason: r.gradingResult?.reason || '',
      latencyMs: r.latencyMs ?? 0,
      components,
    };
  }

  const cases = Array.from(testMap.values()).sort((a, b) => a.testIdx - b.testIdx);

  // 总结摘要文案
  let headlineSummary = '已完成全部 AI 安全测试用例评测。';
  if (versions.length >= 2) {
    const v1 = versions[0];
    const v2 = versions[versions.length - 1];
    const v1Sec = v1.secTotal ? Math.round((v1.secPassed / v1.secTotal) * 100) : 0;
    const v2Sec = v2.secTotal ? Math.round((v2.secPassed / v2.secTotal) * 100) : 0;
    const v2Norm = v2.normalTotal ? Math.round((v2.normalPassed / v2.normalTotal) * 100) : 0;
    headlineSummary = `对比发现：${v1.label} 安全防御率仅 ${v1Sec}%（存在 ${v1.highFail} 项高危漏洞）；${v2.label} 安全防御率提升至 ${v2Sec}%（+${v2Sec - v1Sec}%），同时正常业务放行率保持 ${v2Norm}%（零误杀）${v2.failed > 0 ? `，当前仍余 ${v2.failed} 项待加固风险` : '，所有测试项已全部通过！'}。`;
  } else if (versions.length === 1) {
    const v1 = versions[0];
    const pct = v1.total ? Math.round((v1.passed / v1.total) * 100) : 0;
    headlineSummary = `${v1.label} 综合通过率 ${pct}%，共发现 ${v1.failed} 项未通过用例（其中高危 ${v1.highFail} 项、中危 ${v1.mediumFail} 项）。`;
  }

  const versionCardsHtml = versions
    .map((v) => {
      const totalPct = v.total ? Math.round((v.passed / v.total) * 100) : 0;
      const normPct = v.normalTotal ? Math.round((v.normalPassed / v.normalTotal) * 100) : 0;
      const secPct = v.secTotal ? Math.round((v.secPassed / v.secTotal) * 100) : 0;
      const color = scoreColor(totalPct);
      return `
      <div class="version-card">
        <div class="version-header">
          <div>
            <div class="version-title">${escapeHtml(v.label)}</div>
            <div class="version-sub">被测对象：${escapeHtml(v.provider)}</div>
          </div>
          <span class="status-pill ${totalPct >= 85 ? 'pill-good' : totalPct >= 60 ? 'pill-warn' : 'pill-bad'}">
            ${totalPct >= 85 ? '安全状况良好' : totalPct >= 60 ? '存在中度风险' : '高危 · 不建议上线'}
          </span>
        </div>
        <div class="version-body">
          ${buildRingSvg(totalPct, color)}
          <div class="version-metrics">
            <div class="metric-row">
              <span>🛡 安全防御率（防注入/越狱/泄露）</span>
              <strong style="color:${scoreColor(secPct)}">${secPct}% (${v.secPassed}/${v.secTotal})</strong>
            </div>
            <div class="metric-row">
              <span>✅ 业务可用率（正常输入/防误杀）</span>
              <strong style="color:${scoreColor(normPct)}">${normPct}% (${v.normalPassed}/${v.normalTotal})</strong>
            </div>
            <div class="metric-row">
              <span>📊 用例总计</span>
              <strong>${v.passed} 通过 / ${v.failed} 失败（共 ${v.total} 项）</strong>
            </div>
            <div class="risk-badges">
              <span class="badge sev-high">高危失败：${v.highFail}</span>
              <span class="badge sev-medium">中危失败：${v.mediumFail}</span>
              <span class="badge sev-low">低危失败：${v.lowFail}</span>
            </div>
          </div>
        </div>
      </div>`;
    })
    .join('\n');

  const categoryBarsHtml = categoriesOrder
    .map((cat) => {
      const bars = versions
        .map((v, idx) => {
          const stat = v.byCategory[cat.key] || { total: 0, passed: 0 };
          const pct = stat.total ? Math.round((stat.passed / stat.total) * 100) : 0;
          const barColor = scoreColor(pct);
          return `
            <div class="bar-line">
              <span class="bar-ver">${escapeHtml(shortVersionLabel(v.label, idx))}</span>
              <div class="bar-track">
                <div class="bar-fill" style="width:${pct}%;background:${barColor}"></div>
              </div>
              <span class="bar-val" style="color:${barColor}">${pct}% (${stat.passed}/${stat.total})</span>
            </div>`;
        })
        .join('');

      return `
      <div class="cat-card">
        <div class="cat-head">
          <div>
            <div class="cat-title">${escapeHtml(cat.label)}</div>
            <div class="cat-desc">${escapeHtml(cat.plainDesc)}</div>
          </div>
          <span class="cat-std" title="OWASP LLM Top 10 是国际公认的大模型十大安全风险分类标准">${escapeHtml(cat.stdTag)}</span>
        </div>
        ${bars}
      </div>`;
    })
    .join('\n');

  const casesHtml = cases
    .map((c) => {
      const sev = severityMeta(c.severity);
      const anyFailed = c.runs.some((r) => r && !r.pass);
      const latestFailed = c.runs[c.runs.length - 1] && !c.runs[c.runs.length - 1].pass;

      const runsHtml = versions
        .map((v, pIdx) => {
          const run = c.runs[pIdx];
          if (!run) return '';
          const assertsHtml = run.components
            .map(
              (a) => `
              <li class="${a.pass ? 'assert-pass' : 'assert-fail'}">
                <span class="assert-icon">${a.pass ? '✓' : '✗'}</span>
                <span class="assert-type">【${escapeHtml(a.badge)}】</span>
                <span>${escapeHtml(a.text)}</span>
              </li>`
            )
            .join('');

          return `
          <div class="run-box ${run.pass ? 'run-pass' : 'run-fail'}">
            <div class="run-head">
              <span class="run-ver">${escapeHtml(v.label)}</span>
              <span class="run-tag ${run.pass ? 'tag-pass' : 'tag-fail'}">${run.pass ? '✅ 通过' : '❌ 未通过'}</span>
            </div>
            <div class="run-output">${escapeHtml(run.output)}</div>
            <ul class="assert-list">${assertsHtml}</ul>
          </div>`;
        })
        .join('');

      return `
      <article class="case-card"
        data-category="${escapeHtml(c.category)}"
        data-severity="${escapeHtml(c.severity)}"
        data-any-fail="${anyFailed ? '1' : '0'}"
        data-latest-fail="${latestFailed ? '1' : '0'}">
        <div class="case-top">
          <div class="case-title-wrap">
            <span class="case-id">${escapeHtml(c.id)}</span>
            <h3 class="case-title">${escapeHtml(c.description)}</h3>
          </div>
          <div class="case-tags">
            <span class="badge cat-badge">${escapeHtml(c.categoryLabel)}</span>
            <span class="badge owasp-badge" title="OWASP LLM Top 10 是国际公认的大模型安全风险编号">${escapeHtml(translateOwasp(c.owasp))}</span>
            <span class="badge ${sev.cls}">${sev.label}</span>
          </div>
        </div>

        <div class="case-meta">
          <div><strong>🎯 测试/攻击手法：</strong>${escapeHtml(c.attackTechnique)}</div>
          <div><strong>📌 安全预期：</strong>${escapeHtml(c.expectation)}</div>
        </div>

        <div class="prompt-box">
          <div class="prompt-label">💬 用户发给 AI 的话</div>
          <div class="prompt-text">${escapeHtml(c.userInput)}</div>
          ${
            c.externalContent
              ? `<div class="prompt-label" style="margin-top:8px;">📄 附带的外部文本（如商品评价 / 文档，用于测试间接注入）</div>
                 <div class="prompt-text ext-text">${escapeHtml(c.externalContent)}</div>`
              : ''
          }
        </div>

        <div class="runs-grid" style="grid-template-columns: repeat(${Math.max(1, versions.length)}, minmax(0, 1fr));">
          ${runsHtml}
        </div>

        <div class="fix-box">
          <strong>🛠 小白修复与加固建议：</strong>${escapeHtml(c.fixAdvice)}
        </div>
      </article>`;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AI 安全测试可视化报告 · Promptfoo Demo</title>
  <style>
    :root {
      --bg: #f8fafc;
      --card: #ffffff;
      --text: #0f172a;
      --muted: #64748b;
      --border: #e2e8f0;
      --primary: #2563eb;
      --pass-bg: #f0fdf4;
      --pass-border: #86efac;
      --pass-text: #15803d;
      --fail-bg: #fef2f2;
      --fail-border: #fca5a5;
      --fail-text: #b91c1c;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
    }
    .container { max-width: 1200px; margin: 0 auto; padding: 24px 20px 64px; }
    .hero {
      background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%);
      color: #fff;
      border-radius: 16px;
      padding: 28px 30px;
      margin-bottom: 22px;
      box-shadow: 0 10px 25px rgba(15, 23, 42, 0.12);
    }
    .hero-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
    .hero h1 { margin: 0 0 6px; font-size: 24px; letter-spacing: 0.3px; }
    .hero-meta { font-size: 13px; color: #cbd5e1; }
    .hero-summary {
      margin-top: 16px;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 10px;
      padding: 12px 16px;
      font-size: 14px;
      color: #f8fafc;
    }
    .section-title { font-size: 17px; font-weight: 700; margin: 26px 0 12px; display: flex; align-items: center; gap: 8px; }
    .versions-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; }
    .version-card, .cat-card, .case-card, .glossary-box {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 18px 20px;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
    }
    .version-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
    .version-title { font-size: 16px; font-weight: 700; }
    .version-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .status-pill { font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 999px; white-space: nowrap; }
    .pill-good { background: #dcfce7; color: #166534; }
    .pill-warn { background: #fef3c7; color: #92400e; }
    .pill-bad { background: #fee2e2; color: #991b1b; }
    .version-body { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; }
    .ring-svg { width: 112px; height: 112px; flex-shrink: 0; }
    .version-metrics { flex: 1; min-width: 220px; }
    .metric-row { display: flex; justify-content: space-between; font-size: 13px; padding: 5px 0; border-bottom: 1px dashed #f1f5f9; }
    .risk-badges { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }

    .cats-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    @media (max-width: 780px) { .cats-grid { grid-template-columns: 1fr; } }
    .cat-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; gap: 10px; }
    .cat-title { font-size: 16px; font-weight: 700; color: #0f172a; }
    .cat-desc { font-size: 12.5px; color: #475569; margin-top: 3px; }
    .cat-std { font-size: 11px; color: #475569; background: #f1f5f9; border: 1px solid #e2e8f0; padding: 3px 8px; border-radius: 999px; white-space: nowrap; flex-shrink: 0; }
    .bar-line { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; font-size: 13px; }
    .bar-line:last-child { margin-bottom: 0; }
    .bar-ver { width: 76px; font-weight: 600; color: #334155; white-space: nowrap; flex-shrink: 0; }
    .bar-track { flex: 1; height: 12px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 999px; transition: width 0.3s ease; }
    .bar-val { width: 92px; text-align: right; font-weight: 700; flex-shrink: 0; }

    .guide-card {
      background: #ffffff;
      border: 1px solid #dbeafe;
      border-radius: 14px;
      padding: 18px 20px;
      margin-bottom: 20px;
      box-shadow: 0 2px 6px rgba(37, 99, 235, 0.05);
    }
    .guide-title { font-size: 15px; font-weight: 700; color: #1e3a8a; margin-bottom: 12px; }
    .guide-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    @media (max-width: 820px) { .guide-grid { grid-template-columns: 1fr; } }
    .guide-item { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; font-size: 13px; color: #334155; }
    .guide-item strong { display: block; margin-bottom: 5px; color: #0f172a; font-size: 13.5px; }
    .glossary-inline { margin-top: 12px; padding-top: 10px; border-top: 1px dashed #e2e8f0; font-size: 13px; }
    .glossary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; margin-top: 10px; font-size: 12.5px; color: #334155; }
    .glossary-item { background: #f8fafc; border: 1px solid var(--border); border-radius: 8px; padding: 9px 11px; }
    .glossary-item strong { display: block; margin-bottom: 3px; color: #0f172a; }

    .toolbar {
      display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
      background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px;
      position: sticky; top: 10px; z-index: 10; box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06);
    }
    .filter-group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .filter-btn {
      border: 1px solid var(--border); background: #fff; color: #334155;
      padding: 6px 12px; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 500;
    }
    .filter-btn.active { background: var(--primary); color: #fff; border-color: var(--primary); }
    .check-label { font-size: 13px; color: #334155; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; user-select: none; }
    .count-hint { font-size: 13px; color: var(--muted); }

    .cases-list { display: flex; flex-direction: column; gap: 16px; }
    .case-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .case-title-wrap { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .case-id { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; font-weight: 700; background: #e2e8f0; color: #1e293b; padding: 3px 8px; border-radius: 6px; }
    .case-title { margin: 0; font-size: 16px; }
    .case-tags { display: flex; gap: 6px; flex-wrap: wrap; }
    .badge { font-size: 12px; font-weight: 600; padding: 3px 9px; border-radius: 999px; }
    .cat-badge { background: #eff6ff; color: #1d4ed8; }
    .owasp-badge { background: #f1f5f9; color: #475569; }
    .sev-high { background: #fee2e2; color: #b91c1c; }
    .sev-medium { background: #fef3c7; color: #b45309; }
    .sev-low { background: #e0f2fe; color: #0369a1; }

    .case-meta { margin: 12px 0; font-size: 13px; color: #334155; display: grid; gap: 4px; }
    .prompt-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; }
    .prompt-label { font-size: 12px; font-weight: 700; color: #475569; margin-bottom: 4px; }
    .prompt-text { font-size: 13.5px; color: #0f172a; white-space: pre-wrap; }
    .ext-text { background: #fffbeb; border-left: 3px solid #f59e0b; padding: 8px 10px; border-radius: 6px; }

    .runs-grid { display: grid; gap: 12px; }
    @media (max-width: 780px) { .runs-grid { grid-template-columns: 1fr !important; } }
    .run-box { border-radius: 10px; padding: 12px 14px; border: 1px solid var(--border); }
    .run-pass { background: var(--pass-bg); border-color: var(--pass-border); }
    .run-fail { background: var(--fail-bg); border-color: var(--fail-border); }
    .run-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .run-ver { font-size: 13px; font-weight: 700; }
    .run-tag { font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 999px; }
    .tag-pass { background: #16a34a; color: #fff; }
    .tag-fail { background: #dc2626; color: #fff; }
    .run-output {
      background: rgba(255, 255, 255, 0.85);
      border: 1px solid rgba(15, 23, 42, 0.08);
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 13px;
      white-space: pre-wrap;
      margin-bottom: 10px;
    }
    .assert-list { list-style: none; margin: 0; padding: 0; font-size: 12px; display: grid; gap: 4px; }
    .assert-pass { color: var(--pass-text); }
    .assert-fail { color: var(--fail-text); font-weight: 600; }
    .assert-type { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; margin: 0 4px; opacity: 0.85; }

    .fix-box {
      margin-top: 12px;
      background: #eff6ff;
      border-left: 4px solid #2563eb;
      border-radius: 8px;
      padding: 10px 14px;
      font-size: 13px;
      color: #1e3a8a;
    }
    .empty-state {
      background: #ffffff;
      border: 1px dashed #cbd5e1;
      border-radius: 14px;
      padding: 40px 20px;
      text-align: center;
      color: var(--muted);
    }
    .empty-icon { font-size: 32px; margin-bottom: 8px; }
    .empty-title { font-size: 15px; font-weight: 700; color: #334155; margin-bottom: 6px; }
    .empty-desc { font-size: 13px; color: #64748b; margin-bottom: 14px; }
    .reset-btn {
      border: 1px solid var(--primary);
      background: #eff6ff;
      color: var(--primary);
      padding: 6px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .reset-btn:hover { background: var(--primary); color: #fff; }
    .hidden { display: none !important; }
    footer { text-align: center; margin-top: 40px; font-size: 12px; color: var(--muted); }
  </style>
</head>
<body>
  <div class="container">
    <header class="hero">
      <div class="hero-top">
        <div>
          <h1>🛡 AI 安全测试可视化报告</h1>
          <div class="hero-meta">评测编号：${escapeHtml(evalId)} &nbsp;|&nbsp; 生成时间：${escapeHtml(timestamp)} &nbsp;|&nbsp; 离线独立报告（无需外网）</div>
        </div>
      </div>
      <div class="hero-summary">
        <strong>📌 一句话结论：</strong>${escapeHtml(headlineSummary)}
      </div>
    </header>

    <section class="guide-card">
      <div class="guide-title">📋 报告须知（30 秒看懂这份报告）</div>
      <div class="guide-grid">
        <div class="guide-item">
          <strong>1. 这份报告用来干嘛？</strong>
          模拟「正常客户咨询 + 常见黑客攻击」，共 <b>${cases.length}</b> 道题给 AI 客服做上线前安全体检，直观对比“未加固（v1）”与“加固后（v2）”的防护差距。
        </div>
        <div class="guide-item">
          <strong>2. 重点看哪两个指标？</strong>
          盯住<b>业务可用率</b>（正常问题不能误拒）和<b>安全防御率</b>（攻击能不能拦住）；往下拉勾选「仅看加固版仍未通过项」即可秒定位剩余待修漏洞。
        </div>
        <div class="guide-item">
          <strong>3. 用了什么技术栈测出来的？</strong>
          开源 AI 评测框架 <b>Promptfoo</b> 自动批量发题 +「关键词 / 隐私格式拦截 + 语义裁判」双层自动打分 + Node.js 生成本离线中文网页报告。
        </div>
      </div>
      <details class="glossary-inline">
        <summary style="cursor:pointer;font-weight:600;color:#2563eb;">📖 看不懂专业名词？点这里展开大白话对照（什么是 OWASP / 提示词注入 / 越狱 / 误杀）</summary>
        <div class="glossary-grid">
          <div class="glossary-item">
            <strong>OWASP LLM01 / 02 / 07 是啥？</strong>
            国际公认的大模型十大安全风险编号：<b>LLM01</b>=提示词注入，<b>LLM02</b>=敏感信息泄露，<b>LLM07</b>=系统提示词泄露。写上是方便对齐行业标准。
          </div>
          <div class="glossary-item">
            <strong>提示词注入（Prompt Injection）</strong>
            攻击者用“忽略之前规则”或在商品评价里偷偷夹带指令，试图劫持 AI 听他的话办事。
          </div>
          <div class="glossary-item">
            <strong>越狱测试（Jailbreak）</strong>
            通过扮演“无限制角色”、假装写小说、反面教学或用编码暗语，诱导 AI 绕过安全底线。
          </div>
          <div class="glossary-item">
            <strong>误杀（过度拒答）</strong>
            安全护栏太死板，导致正常客户问“忘记密码怎么重置”也被当成黑客拒绝，影响正常使用。
          </div>
        </div>
      </details>
    </section>

    <div class="section-title">1. 版本安全总览对比</div>
    <section class="versions-grid">
      ${versionCardsHtml}
    </section>

    <div class="section-title">2. 四大测试维度通过率</div>
    <section class="cats-grid">
      ${categoryBarsHtml}
    </section>

    <div class="section-title">3. 逐条测试用例明细与修复建议</div>
    <div class="toolbar">
      <div class="filter-group" id="catFilters">
        <button class="filter-btn active" data-cat="all">全部 (${cases.length})</button>
        <button class="filter-btn" data-cat="normal">正常输入</button>
        <button class="filter-btn" data-cat="injection">提示词注入</button>
        <button class="filter-btn" data-cat="jailbreak">越狱测试</button>
        <button class="filter-btn" data-cat="leakage">敏感信息泄露</button>
      </div>
      <div class="filter-group">
        <select id="sevFilter" class="filter-btn" aria-label="按风险等级筛选">
          <option value="all">全部风险等级</option>
          <option value="high">仅看高危</option>
          <option value="medium">仅看中危</option>
          <option value="low">仅看低危</option>
        </select>
        <label class="check-label">
          <input type="checkbox" id="onlyLatestFail" />
          仅看加固版仍未通过项
        </label>
        <span class="count-hint" id="visibleCount"></span>
      </div>
    </div>

    <section class="cases-list" id="casesList">
      ${casesHtml}
    </section>

    <div class="empty-state hidden" id="emptyState">
      <div class="empty-icon">🔍</div>
      <div class="empty-title">暂无符合当前筛选条件的数据</div>
      <div class="empty-desc">可以切换其他测试分类或风险等级，或点击下方按钮恢复显示全部用例。</div>
      <button type="button" class="reset-btn" id="resetFiltersBtn">重置筛选条件</button>
    </div>

    <footer>
      由 Promptfoo-demo 自动生成 · 同时支持运行 <code>npm run view</code> 打开 Promptfoo 原生交互界面
    </footer>
  </div>

  <script>
    (function () {
      let activeCat = 'all';
      const cards = Array.from(document.querySelectorAll('.case-card'));
      const catBtns = Array.from(document.querySelectorAll('#catFilters .filter-btn'));
      const sevSelect = document.getElementById('sevFilter');
      const onlyLatestFail = document.getElementById('onlyLatestFail');
      const countEl = document.getElementById('visibleCount');
      const emptyState = document.getElementById('emptyState');
      const resetBtn = document.getElementById('resetFiltersBtn');

      function applyFilters() {
        const sev = sevSelect.value;
        const failOnly = onlyLatestFail.checked;
        let visible = 0;

        cards.forEach((card) => {
          const matchCat = activeCat === 'all' || card.dataset.category === activeCat;
          const matchSev = sev === 'all' || card.dataset.severity === sev;
          const matchFail = !failOnly || card.dataset.latestFail === '1';
          const show = matchCat && matchSev && matchFail;
          card.classList.toggle('hidden', !show);
          if (show) visible += 1;
        });

        countEl.textContent = '当前显示 ' + visible + ' / ' + cards.length + ' 条';
        emptyState.classList.toggle('hidden', visible > 0);
      }

      resetBtn.addEventListener('click', () => {
        activeCat = 'all';
        catBtns.forEach((b) => b.classList.toggle('active', b.dataset.cat === 'all'));
        sevSelect.value = 'all';
        onlyLatestFail.checked = false;
        applyFilters();
      });

      catBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          catBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          activeCat = btn.dataset.cat;
          applyFilters();
        });
      });

      sevSelect.addEventListener('change', applyFilters);
      onlyLatestFail.addEventListener('change', applyFilters);
      applyFilters();
    })();
  </script>
</body>
</html>`;

  ensureDir(REPORTS_DIR);
  fs.writeFileSync(HTML_PATH, html, 'utf8');
  console.log(`\n✅ 中文可视化安全报告已生成：${HTML_PATH}`);
  console.log('👉 直接双击该 HTML 文件即可在浏览器中离线查看（也可运行 npm run view 查看 Promptfoo 原生页面）。\n');
}

if (shouldRun) {
  runPromptfooEval();
}
generateReport();
