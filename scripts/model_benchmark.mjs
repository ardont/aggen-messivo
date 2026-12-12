import fs from 'fs';

const GATEWAY_URL = 'http://89.125.169.180:20128/v1/chat/completions';
const API_KEY = 'sk-0fc7447f821efeed-642ee5-32a98ef4';

const MODELS = [
  { id: 'antigravity/gemini-3-flash', name: 'Gemini 3 Flash (Fast)' },
  { id: 'antigravity/gemini-3.8-flash-low', name: 'Gemini 3.8 Flash Low (1k Thinking)' },
  { id: 'antigravity/gemini-3.8-flash-medium', name: 'Gemini 3.8 Flash Medium (4k Thinking)' },
  { id: 'antigravity/claude-sonnet-4-6', name: 'Claude Sonnet 4.6 (Quality)' }
];

const BENCHMARKS = [
  {
    key: 'code',
    name: '1. LRU Cache + TTL (TypeScript O(1))',
    prompt: 'Напиши на TypeScript класс TimeAwareLRUCache<K, V> с методами get(key: K): V | undefined, put(key: K, value: V, ttlMs: number): void. Все операции O(1). Верни только код.'
  },
  {
    key: 'dag',
    name: '2. DAG декомпозиция (JSON format)',
    prompt: 'Декомпозируй Miro CRDT доску на 4 задачи. Верни ТОЛЬКО валидный JSON: {"tasks":[{"id":"t1","title":"...","depends_on":[],"handoff_contract":"..."}]}'
  },
  {
    key: 'audit',
    name: '3. Red-Teaming Race Condition Audit',
    prompt: 'func (s *Server) Handle(req Request) { if s.activeUsers[req.UserID] == nil { s.activeUsers[req.UserID] = NewSession(req.UserID) }; s.activeUsers[req.UserID].Process(req) }. Найди data race и напиши потокобезопасный код на Go с sync.RWMutex или sync.Map.'
  }
];

async function callModel(modelId, prompt) {
  const start = performance.now();
  try {
    const res = await fetch(GATEWAY_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.1
      })
    });
    const elapsed = Math.round(performance.now() - start);
    if (!res.ok) {
      const errText = await res.text();
      return { success: false, elapsed, error: errText };
    }
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content || '';
    return {
      success: true,
      elapsed,
      content,
      usage: data.usage || null
    };
  } catch (err) {
    const elapsed = Math.round(performance.now() - start);
    return { success: false, elapsed, error: err.message };
  }
}

async function run() {
  console.log('========================================================================');
  console.log('⚡ ПАРАЛЛЕЛЬНЫЙ БЕНЧМАРК МОДЕЛЕЙ РОЯ (OmniRoute Gateway)');
  console.log('========================================================================\n');

  const results = {};

  for (const bench of BENCHMARKS) {
    console.log(`\n📌 ТЕСТ: ${bench.name}`);
    console.log('------------------------------------------------------------------------');

    // Run across all models in parallel
    const promises = MODELS.map(async m => {
      const res = await callModel(m.id, bench.prompt);
      return { model: m.name, id: m.id, ...res };
    });

    const benchResults = await Promise.all(promises);

    for (const r of benchResults) {
      if (!results[r.model]) {
        results[r.model] = { name: r.model, id: r.id, tests: {}, latencies: [] };
      }
      if (r.success) {
        console.log(`  [${r.model.padEnd(35)}] -> ✅ ${r.elapsed} ms (${r.content.length} симв.)`);
        results[r.model].tests[bench.key] = { latency: r.elapsed, length: r.content.length, preview: r.content.slice(0, 100).replace(/\n/g, ' ') };
        results[r.model].latencies.push(r.elapsed);
      } else {
        console.log(`  [${r.model.padEnd(35)}] -> ❌ Ошибка: ${r.error.slice(0, 60)}`);
        results[r.model].tests[bench.key] = { error: r.error };
      }
    }
  }

  console.log('\n========================================================================');
  console.log('🏆 ИТОГОВОЕ СРАВНЕНИЕ МОДЕЛЕЙ РОЯ');
  console.log('========================================================================');

  const tableData = Object.values(results).map(r => {
    const avg = r.latencies.length ? Math.round(r.latencies.reduce((a, b) => a + b, 0) / r.latencies.length) : 'N/A';
    return {
      'Модель': r.name,
      'Ср. скорость': `${avg} ms`,
      'Кодинг (LRU)': r.tests.code?.latency ? `${r.tests.code.latency} ms` : 'FAIL',
      'Декомпозиция (DAG)': r.tests.dag?.latency ? `${r.tests.dag.latency} ms` : 'FAIL',
      'Аудит (Red-Team)': r.tests.audit?.latency ? `${r.tests.audit.latency} ms` : 'FAIL'
    };
  });

  console.table(tableData);
  fs.writeFileSync('scripts/benchmark_summary.json', JSON.stringify(results, null, 2));
}

run().catch(console.error);
