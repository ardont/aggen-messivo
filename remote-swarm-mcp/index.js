import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

// Legacy unrestricted execution is deliberately not part of the default Codex setup.
if (process.env.AGGEN_ENABLE_LEGACY_REMOTE !== '1') {
  console.error('Legacy unrestricted remote MCP disabled. Use codex-bridge/server.mjs.');
  process.exit(1);
}
const execAsync = promisify(exec);
// MODE 2 (workers): point this to your remote worker daemon (see remote-agent.ps1 / your worker node).
// MODE 1 (local-only): do not enable this MCP server.
const DAEMON_URL = process.env.REMOTE_AGENT_URL || 'http://127.0.0.1:7777';
const SSH_HOST = process.env.REMOTE_SSH_HOST || '';

// Helper for HTTP requests with fetch
async function apiRequest(endpoint, method = 'GET', body = null, timeoutMs = 120000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
    };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(`${DAEMON_URL}${endpoint}`, opts);
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`HTTP ${res.status}: ${errText}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

// Fallback execution via SSH (requires REMOTE_SSH_HOST, e.g. user@host)
async function sshExec(cmd) {
  if (!SSH_HOST) {
    throw new Error('SSH fallback is not configured. Set REMOTE_SSH_HOST (e.g. user@your-worker-host).');
  }
  try {
    const { stdout, stderr } = await execAsync(
      `ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new ${SSH_HOST} "${cmd.replace(/"/g, '\\"')}"`,
      { maxBuffer: 10 * 1024 * 1024 }
    );
    return { stdout, stderr, exit_code: 0, status: 'completed' };
  } catch (err) {
    return {
      stdout: err.stdout || '',
      stderr: err.stderr || err.message,
      exit_code: err.code || 1,
      status: 'failed',
    };
  }
}

const server = new Server(
  {
    name: 'remote-swarm-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'remote_stats',
        description:
          'Get real-time hardware telemetry of the remote Debian 13 compute laptop (CPU per-core load, RAM, Swap, Disk, active jobs).',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'remote_exec',
        description:
          'Execute any Linux bash command, script, build or tests on the remote Debian 13 compute laptop (4 cores, 13.6GB memory, native Linux kernel).',
        inputSchema: {
          type: 'object',
          properties: {
            command: {
              type: 'string',
              description: 'The shell command to execute on Debian.',
            },
            workdir: {
              type: 'string',
              description: 'Working directory on the remote node (default: /home/ardont/agent-server/workspace).',
            },
            background: {
              type: 'boolean',
              description: 'Whether to run in background (returns task_id immediately).',
            },
            task_name: {
              type: 'string',
              description: 'Optional readable label for the task.',
            },
          },
          required: ['command'],
        },
      },
      {
        name: 'remote_run_code',
        description:
          'Execute Python 3, Node.js, or Bash code directly on the remote Linux compute node with high speed and large memory.',
        inputSchema: {
          type: 'object',
          properties: {
            language: {
              type: 'string',
              enum: ['python', 'node', 'bash'],
              description: 'Programming language runtime.',
            },
            code: {
              type: 'string',
              description: 'Source code content to execute.',
            },
            task_name: {
              type: 'string',
              description: 'Optional name for the code execution task.',
            },
          },
          required: ['language', 'code'],
        },
      },
      {
        name: 'remote_spawn_agents',
        description:
          'Spawn and run parallel agent tasks concurrently across all 4 CPU cores on the remote laptop and collect their results.',
        inputSchema: {
          type: 'object',
          properties: {
            tasks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  command: { type: 'string' },
                },
                required: ['name', 'command'],
              },
              description: 'Array of task commands to run in parallel.',
            },
          },
          required: ['tasks'],
        },
      },
      {
        name: 'remote_docker',
        description:
          'Manage and execute Docker containers, databases or microservices on the remote Linux laptop.',
        inputSchema: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['run', 'ps', 'logs', 'stop', 'pull', 'stats'],
              description: 'Docker action to perform.',
            },
            args: {
              type: 'string',
              description: 'Arguments for the docker command (e.g. image name, container name, flags).',
            },
          },
          required: ['action'],
        },
      },
      {
        name: 'remote_read_file',
        description: 'Read the contents of a file from the remote Linux compute node.',
        inputSchema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'Absolute or workspace-relative path on the remote node.',
            },
          },
          required: ['path'],
        },
      },
      {
        name: 'remote_write_file',
        description: 'Write or overwrite a file on the remote Linux compute node.',
        inputSchema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'Absolute or workspace-relative path on the remote node.',
            },
            content: {
              type: 'string',
              description: 'File content to write.',
            },
          },
          required: ['path', 'content'],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  try {
    switch (name) {
      case 'remote_stats': {
        try {
          const stats = await apiRequest('/api/stats');
          return {
            content: [{ type: 'text', text: JSON.stringify(stats, null, 2) }],
          };
        } catch {
          const { stdout } = await sshExec('uname -a && nproc && free -h && df -h /');
          return {
            content: [{ type: 'text', text: stdout }],
          };
        }
      }

      case 'remote_exec': {
        const { command, workdir, background, task_name } = args;
        try {
          const res = await apiRequest('/api/tasks/run', 'POST', {
            command,
            workdir,
            background: !!background,
            task_name: task_name || 'agent-exec',
          });
          return {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
          };
        } catch {
          const res = await sshExec(command);
          return {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
          };
        }
      }

      case 'remote_run_code': {
        const { language, code, task_name } = args;
        let cmd = '';
        if (language === 'python') {
          // Escaped inline execution or run-python endpoint
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  await apiRequest('/api/tasks/run-python', 'POST', {
                    code,
                    task_name: task_name || 'python-agent',
                  }),
                  null,
                  2
                ),
              },
            ],
          };
        } else if (language === 'node') {
          cmd = `node -e ${JSON.stringify(code)}`;
        } else {
          cmd = `bash -c ${JSON.stringify(code)}`;
        }

        const res = await apiRequest('/api/tasks/run', 'POST', {
          command: cmd,
          task_name: task_name || `${language}-agent`,
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      }

      case 'remote_spawn_agents': {
        const { tasks } = args;
        const results = await Promise.allSettled(
          tasks.map(t =>
            apiRequest('/api/tasks/run', 'POST', {
              command: t.command,
              task_name: t.name,
              background: false,
            })
          )
        );
        const formatted = results.map((r, i) => ({
          task: tasks[i].name,
          status: r.status === 'fulfilled' ? r.value.status : 'error',
          exit_code: r.status === 'fulfilled' ? r.value.exit_code : -1,
          stdout: r.status === 'fulfilled' ? r.value.stdout : '',
          stderr: r.status === 'fulfilled' ? r.value.stderr : r.reason?.message,
          duration_sec: r.status === 'fulfilled' ? r.value.duration_sec : 0,
        }));
        return {
          content: [{ type: 'text', text: JSON.stringify(formatted, null, 2) }],
        };
      }

      case 'remote_docker': {
        const { action, args: dArgs = '' } = args;
        let cmd = '';
        switch (action) {
          case 'run':
            cmd = `docker run --rm ${dArgs}`;
            break;
          case 'ps':
            cmd = `docker ps -a ${dArgs}`;
            break;
          case 'logs':
            cmd = `docker logs ${dArgs}`;
            break;
          case 'stop':
            cmd = `docker stop ${dArgs}`;
            break;
          case 'pull':
            cmd = `docker pull ${dArgs}`;
            break;
          case 'stats':
            cmd = `docker stats --no-stream ${dArgs}`;
            break;
          default:
            cmd = `docker ${action} ${dArgs}`;
        }
        const res = await apiRequest('/api/tasks/run', 'POST', {
          command: cmd,
          task_name: `docker-${action}`,
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      }

      case 'remote_read_file': {
        const { path } = args;
        const targetPath = path.startsWith('/')
          ? path
          : `/home/ardont/agent-server/workspace/${path}`;
        const res = await apiRequest('/api/tasks/run', 'POST', {
          command: `cat "${targetPath}"`,
          task_name: 'read-file',
        });
        return {
          content: [{ type: 'text', text: res.stdout || res.stderr }],
        };
      }

      case 'remote_write_file': {
        const { path, content } = args;
        const targetPath = path.startsWith('/')
          ? path
          : `/home/ardont/agent-server/workspace/${path}`;
        // Base64 encode content to safely write over network
        const b64 = Buffer.from(content).toString('base64');
        const cmd = `mkdir -p "$(dirname "${targetPath}")" && echo "${b64}" | base64 -d > "${targetPath}"`;
        const res = await apiRequest('/api/tasks/run', 'POST', {
          command: cmd,
          task_name: 'write-file',
        });
        return {
          content: [
            {
              type: 'text',
              text: `File written successfully to ${targetPath} (exit: ${res.exit_code})`,
            },
          ],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Error: ${error.message}` }],
      isError: true,
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
