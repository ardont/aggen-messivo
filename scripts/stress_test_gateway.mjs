import fs from 'fs';

const GATEWAY_URL = 'http://89.125.169.180:20128/v1/chat/completions';
const API_KEY = 'sk-0fc7447f821efeed-642ee5-32a98ef4';

async function sendRequest(reqId, model, prompt) {
  const start = performance.now();
  try {
    const res = await fetch(GATEWAY_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.1,
        max_tokens: 150
      })
    });
    const elapsed = Math.round(performance.now() - start);
    const status = res.status;
    let data = null;
    let text = '';
    if (res.ok) {
      data = await res.json();
      return { reqId, status, elapsed, success: true, model: data.model || model, content: data.choices?.[0]?.message?.content?.slice(0, 60) };
    } else {
      text = await res.text();
      return { reqId, status, elapsed, success: false, error: text.slice(0, 100) };
    }
  } catch (err) {
    const elapsed = Math.round(performance.now() - start);
    return { reqId, status: 0, elapsed, success: false, error: err.message };
  }
}

async function runBurst(name, model, count, prompt) {
  console.log(`\n========================================================================`);
  console.log(`⚡ БЕРСТ-ТЕСТ: ${name} (${count} параллельных запросов)`);
  console.log(`Модель: ${model}`);
  console.log(`========================================================================`);

  const startTotal = performance.now();
  const promises = [];
  for (let i = 1; i <= count; i++) {
    promises.push(sendRequest(i, model, `${prompt} (req #${i})`));
  }

  const results = await Promise.all(promises);
  const totalElapsed = Math.round(performance.now() - startTotal);

  const successful = results.filter(r => r.success);
  const failed = results.filter(r => !r.success);
  const latencies = successful.map(r => r.elapsed).sort((a, b) => a - b);

  const min = latencies[0] || 0;
  const max = latencies[latencies.length - 1] || 0;
  const avg = latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  const p50 = latencies[Math.floor(latencies.length * 0.5)] || 0;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;

  console.log(`\n📊 МЕТРИКИ [${name}]:`);
  console.log(`  Всего запросов:      ${count}`);
  console.log(`  Успешно (200 OK):    ${successful.length} (${Math.round((successful.length / count) * 100)}%)`);
  console.log(`  Ошибок (429/5xx):    ${failed.length}`);
  console.log(`  Общее время берста:  ${totalElapsed} ms`);
  console.log(`  Латентность: Min=${min}ms | Avg=${avg}ms | P50=${p50}ms | P95=${p95}ms | Max=${max}ms`);

  if (failed.length > 0) {
    console.log(`\n⚠️ Примеры ошибок:`);
    failed.slice(0, 3).forEach(f => console.log(`   [Req #${f.reqId}] Status: ${f.status} -> ${f.error}`));
  }

  return {
    name,
    model,
    count,
    successful: successful.length,
    failed: failed.length,
    totalElapsed,
    min,
    avg,
    p50,
    p95,
    max,
    results
  };
}

async function main() {
  console.log('🚀 ЗАПУСК ЭКСПЕРИМЕНТА Г-В: СТРЕСС-ТЕСТИРОВАНИЕ И ОТКАЗОУСТОЙЧИВОСТЬ ШЛЮЗА');
  console.log('Шлюз VPS: ' + GATEWAY_URL);

  const report = [];

  // Тест 1: Быстрый берст на рабочей лошадке Gemini 3 Flash (10 параллельных запросов)
  const burst1 = await runBurst(
    'Gemini 3 Flash Concurrency Burst',
    'antigravity/gemini-3-flash',
    10,
    'Ответь одним словом: OK'
  );
  report.push(burst1);

  // Тест 2: Интенсивный берст рассуждений на Gemini 3.8 Flash Low (8 параллельных запросов)
  const burst2 = await runBurst(
    'Gemini 3.8 Flash Low Burst',
    'antigravity/gemini-3.8-flash-low',
    8,
    'Посчитай: 2^16 и верни только число'
  );
  report.push(burst2);

  // Тест 3: Тест роутинга auto/best-coding (5 параллельных запросов)
  const burst3 = await runBurst(
    'Auto Best Coding Route Burst',
    'auto/best-coding',
    5,
    'Write a one-line TS function to reverse a string'
  );
  report.push(burst3);

  fs.writeFileSync('scripts/stress_test_report.json', JSON.stringify(report, null, 2));
  console.log('\n========================================================================');
  console.log('🏁 СТРЕСС-ТЕСТ ЗАВЕРШЕН. Полный отчет: scripts/stress_test_report.json');
  console.log('========================================================================');
}

main().catch(console.error);
