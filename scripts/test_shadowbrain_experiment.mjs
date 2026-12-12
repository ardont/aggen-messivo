import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import path from 'path';

const serverScript = path.resolve('shadowbrain/bin/shadowbrain.mjs');

async function createClient() {
  const transport = new StdioClientTransport({
    command: 'node',
    args: [serverScript, 'serve'],
    env: {
      ...process.env,
      SHADOWBRAIN_DIR: path.resolve('shadowbrain/.test_db')
    }
  });

  const client = new Client(
    { name: 'swarm-test-client', version: '1.0.0' },
    { capabilities: {} }
  );

  await client.connect(transport);
  return { client, transport };
}

async function runExperiment() {
  console.log('========================================================================');
  console.log('🧠 ЭКСПЕРИМЕНТ Г-А: ИЗОЛИРОВАННАЯ ПАМЯТЬ РОЯ (SHADOWBRAIN MCP)');
  console.log('========================================================================\n');

  console.log('📍 ШАГ 1: Сессия 1 (Архитектор) фиксирует «шрам/gotcha» в общей памяти...');
  const session1 = await createClient();

  const tools = await session1.client.listTools();
  console.log(`  ✓ Подключено к Shadowbrain MCP. Доступные инструменты: ${tools.tools.map(t => t.name).join(', ')}`);

  const putResult = await session1.client.callTool({
    name: 'memory_put',
    arguments: {
      title: 'PowerShell JSON Quoting in OmniRoute Gateway',
      body: 'В Windows PowerShell при передаче JSON через curl.exe кавычки стрипаются. Нужно использовать Invoke-RestMethod или одиночные кавычки `\'{"model":"..."}\'` чтобы не ловить 400 Bad Request при вызове шлюза.',
      kind: 'gotcha',
      repo: 'swarm-orchestrator',
      scope: 'gateway/curl',
      confidence: 0.95
    }
  });

  console.log('  ✓ Результат memory_put:', putResult.content[0]?.text?.slice(0, 200));

  // Close session 1 completely
  await session1.transport.close();
  console.log('  🔒 Сессия 1 закрыта. Контекст полностью сброшен.\n');

  console.log('📍 ШАГ 2: Сессия 2 (Кодер, ЧИСТЫЙ контекст) ищет решение возникшей проблемы...');
  const session2 = await createClient();

  const searchResult = await session2.client.callTool({
    name: 'memory_search',
    arguments: {
      query: 'curl.exe PowerShell JSON 400 Bad Request',
      repo: 'swarm-orchestrator'
    }
  });

  const searchOutput = searchResult.content[0]?.text || '';
  console.log('  🔍 Результат memory_search для чистой сессии:');
  console.log('------------------------------------------------------------------------');
  console.log(searchOutput);
  console.log('------------------------------------------------------------------------');

  const success = searchOutput.includes('Invoke-RestMethod') || searchOutput.includes('одиночные кавычки');
  if (success) {
    console.log('\n🎉 ВАЛИДАЦИЯ УСПЕШНА: Сессия 2 извлекла архитектурный gotcha из общей памяти без передачи в промпте!');
  } else {
    console.error('\n❌ ОШИБКА: Запись не найдена в результатах поиска.');
  }

  await session2.transport.close();
  return success;
}

runExperiment().catch(console.error);
