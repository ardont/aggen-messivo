import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import path from 'node:path';
import fs from 'node:fs';

const shadowbrainScript = path.resolve('shadowbrain/bin/shadowbrain.mjs');
const GATEWAY_URL = 'http://89.125.169.180:20128/v1/chat/completions';
const API_KEY = 'sk-0fc7447f821efeed-642ee5-32a98ef4';

async function sendDashboardLog(source, level, message) {
  try {
    await fetch('http://localhost:9090/api/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source, level, message })
    });
  } catch (err) {
    // Non-fatal if dashboard is unreachable
  }
}

async function callModel(model, messages, temperature = 0.2, maxTokens = 400) {
  const res = await fetch(GATEWAY_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      max_tokens: maxTokens
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM Call Failed (${res.status}) for ${model}: ${errText.slice(0, 300)}`);
  }

  const json = await res.json();
  return json.choices?.[0]?.message?.content || '';
}

async function persistToShadowbrain(title, body, scope = 'architecture/retries-consensus') {
  const transport = new StdioClientTransport({
    command: 'node',
    args: [shadowbrainScript, 'serve'],
    env: { ...process.env }
  });

  const client = new Client(
    { name: 'swarm-acp-client', version: '1.0.0' },
    { capabilities: {} }
  );

  await client.connect(transport);

  const res = await client.callTool({
    name: 'memory_put',
    arguments: {
      title,
      body,
      kind: 'adr',
      repo: 'job-radar',
      scope,
      confidence: 0.98
    }
  });

  await transport.close();
  return res;
}

async function runACP() {
  console.log('========================================================================');
  console.log('🏛️ ШАГ 5: ACP-КОНСЕНСУС (ДЕБАТЫ RUTHERFORD МЕЖДУ GEMINI HIGH И MEDIUM)');
  console.log('========================================================================\n');

  const topic = 'Какова оптимальная стратегия ретраев для парсера HH.ru?';
  console.log(`📋 ТЕМА: "${topic}"\n`);
  await sendDashboardLog('ACP', 'INFO', `Initiating Rutherford ACP Debate: "${topic}" (Gemini High vs Gemini Medium)`);

  const p1 = {
    name: 'Осторожный Архитектор',
    role: 'Architect',
    model: 'antigravity/gemini-3.8-flash-high',
    stance: 'Защищай ограниченное число ретраев (3-5 max) с экспоненциальным бэкоффом, джиттером и быстрым падением (Fast Fail / Circuit Breaker). Аргументы: защита аккаунта от вечного бана, предотвращение деградации пула воркеров и исключение утечек ресурсов.'
  };

  const p2 = {
    name: 'Быстрый Разработчик',
    role: 'Developer',
    model: 'antigravity/gemini-3.8-flash-medium',
    stance: 'Защищай глубокие ретраи (10-15 попыток, длинные паузы до 30-60 секунд) для ночного парсинга, чтобы разовый всплеск 429 не отбрасывал важные порции вакансий и не требовал ручного перезапуска.'
  };

  // --- ROUND 1 ---
  console.log('🥊 РАУНД 1: Первичные тезисы (лимит 250 токенов)...');

  const p1r1Prompt = `Ты участвуешь в архитектурных дебатах протокола ACP (Rutherford).
Тема: "${topic}"
Твоя роль: ${p1.name} (${p1.role}). Твоя модель: ${p1.model}.
Твоя позиция: ${p1.stance}
Сформулируй ровно 3 строгих технических тезиса. Не более 200 слов.`;

  const p1r1Text = await callModel(p1.model, [
    { role: 'system', content: 'Ты строгий Lead Architect. Твои ответы лаконичны и математически обоснованы.' },
    { role: 'user', content: p1r1Prompt }
  ]);
  console.log(`\n👤 [${p1.name} (${p1.model})]:\n${p1r1Text.trim()}`);

  const p2r1Prompt = `Ты участвуешь в архитектурных дебатах протокола ACP (Rutherford).
Тема: "${topic}"
Твоя роль: ${p2.name} (${p2.role}). Твоя модель: ${p2.model}.
Твоя позиция: ${p2.stance}
Оппонент высказал:
${p1r1Text}
Сформулируй ровно 3 практических тезиса в защиту глубоких ретраев. Не более 200 слов.`;

  const p2r1Text = await callModel(p2.model, [
    { role: 'system', content: 'Ты опытный Backend Developer, нацеленный на полноту данных и отказоустойчивость батчей.' },
    { role: 'user', content: p2r1Prompt }
  ]);
  console.log(`\n👤 [${p2.name} (${p2.model})]:\n${p2r1Text.trim()}`);

  // --- ROUND 2 ---
  console.log('\n🥊 РАУНД 2: Перекрестное сближение позиций и контр-аргументы...');

  const p1r2Prompt = `Раунд 2 дебатов ACP.
Оппонент (${p2.name}) утверждает:
${p2r1Text}
Предложи гибридное компромиссное решение, которое защищает пул воркеров от зависаний, но не теряет ночные батчи (например, разделение очередей интерактивных задач и фонового парсинга или dead-letter queue с отложенным ретраем). Не более 200 слов.`;

  const p1r2Text = await callModel(p1.model, [
    { role: 'system', content: 'Ты Lead Architect. Ищи безопасный для архитектуры компромисс.' },
    { role: 'user', content: p1r2Prompt }
  ]);
  console.log(`\n👤 [${p1.name} (${p1.model})]:\n${p1r2Text.trim()}`);

  const p2r2Prompt = `Раунд 2 дебатов ACP.
Архитектор предложил компромисс:
${p1r2Text}
Согласись с ключевыми условиями и зафиксируй требования со стороны разработчика к гибкости настройки. Не более 150 слов.`;

  const p2r2Text = await callModel(p2.model, [
    { role: 'system', content: 'Ты Backend Developer. Принимай разумный компромисс при сохранении надежности сбора.' },
    { role: 'user', content: p2r2Prompt }
  ]);
  console.log(`\n👤 [${p2.name} (${p2.model})]:\n${p2r2Text.trim()}`);

  // --- SYNTHESIS ---
  console.log('\n🏛️ АРБИТРАЖ И СИНТЕЗ КОНСЕНСУСА (Gemini 3.8 Flash High)...');

  const synthPrompt = `Ты — Rutherford Consensus Arbiter (Gemini 3.8 Flash High).
На основе проведенных дебатов:
[Архитектор]: ${p1r1Text}\n${p1r2Text}
[Разработчик]: ${p2r1Text}\n${p2r2Text}

Сформируй четкий вердикт и Архитектурный Консенсус (ADR) по стратегии ретраев для Job-Radar v2 (парсер HH.ru):
1. Интерактивные задачи (проверка сессии, отклик на вакансию): 3 попытки, экспоненциальный бэкофф с джиттером (100ms - 2s), быстрый возврат ошибки для пользователя.
2. Фоновый скрейпинг / сканирование вакансий: 5 попыток с бэкоффом, при исчерпании — отправка задачи в DLQ (Dead Letter Queue) с задержкой 10-15 минут, а не блокирующий бесконечный сон воркера.
3. Обязательная передача fencing_token и отслеживание отмены контекста.

Напиши вердикт в лаконичном формате ADR (Markdown).`;

  const verdictText = await callModel('antigravity/gemini-3.8-flash-high', [
    { role: 'system', content: 'Ты беспристрастный Главный Арбитр архитектуры.' },
    { role: 'user', content: synthPrompt }
  ], 0.1, 700);

  console.log(`\n========================================================================`);
  console.log(`📜 ИТОГОВЫЙ ВЕРДИКТ И КОНСЕНСУС ADR:`);
  console.log(`========================================================================\n`);
  console.log(verdictText.trim());

  // Save to target repo and root
  const adrContent = `# ADR-002: Оптимальная стратегия ретраев для HH.ru (Job-Radar v2)\n\n` +
    `**Статус:** Принято консенсусом ACP (Rutherford)\n` +
    `**Участники дебатов:**\n` +
    `- Осторожный Архитектор (antigravity/gemini-3.8-flash-high)\n` +
    `- Быстрый Разработчик (antigravity/gemini-3.8-flash-medium)\n` +
    `- Арбитр консенсуса (antigravity/gemini-3.8-flash-high)\n\n` +
    verdictText.trim();

  fs.writeFileSync('C:/Users/Maxim/Desktop/АУДИТ_И_ПЛАН_МИГРАЦИИ/job-radar/docs/ADR_002_Retry_Strategy.md', adrContent, 'utf8');
  fs.writeFileSync('docs/ADR_002_Retry_Strategy.md', adrContent, 'utf8');

  // Persist to Shadowbrain
  console.log('\n💾 Сохранение вердикта в Shadowbrain MCP...');
  const memRes = await persistToShadowbrain('ADR-002: HH.ru Parser Retry Strategy Consensus', verdictText.trim(), 'architecture/retries-consensus');
  console.log('✓ Сохранено в Shadowbrain:', memRes?.content?.[0]?.text?.slice(0, 200));

  await sendDashboardLog('ACP', 'SUCCESS', 'ACP Debate completed with consensus ADR-002 saved to Shadowbrain (retries-consensus).');
}

runACP().catch(err => {
  console.error('Fatal ACP error:', err);
  process.exit(1);
});
