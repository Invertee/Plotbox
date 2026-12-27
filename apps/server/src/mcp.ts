import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ToolError, tools } from './mcpTools.js';

const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

async function checkHeaders(request: FastifyRequest, reply: FastifyReply) {
  const origin = request.headers.origin;
  if (origin !== undefined && !['http://', 'https://'].some(scheme => origin === scheme + request.host))
    return reply.code(403).send(rpcError(null, -32000, 'Invalid origin'));
  const version = request.headers['mcp-protocol-version'];
  if (version !== undefined && !versions.includes(String(version)))
    return reply.code(400).send(rpcError(null, -32600, 'Unsupported MCP protocol version'));
}

// Stateless Streamable HTTP. Each request returns a single JSON response.
export function registerMcp(app: FastifyInstance) {
  app.get('/mcp', { onRequest: checkHeaders }, async (_, reply) => reply.code(405).header('Allow', 'POST').send());
  app.post('/mcp', {
    onRequest: checkHeaders,
    bodyLimit: 17 * 1024 * 1024,
    errorHandler(error, request, reply) {
      if (error.statusCode === 400) return reply.code(400).send(rpcError(null, -32700, 'Parse error'));
      if (error.statusCode === 413 || error.statusCode === 415) return reply.code(error.statusCode).send(rpcError(null, -32600, 'Invalid request body'));
      request.log.error(error);
      return reply.code(500).send(rpcError(null, -32603, 'Internal error'));
    },
  }, async (request, reply) => {
    const body = request.body;
    if (!record(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string' ||
        (body.id !== undefined && typeof body.id !== 'string' && !Number.isInteger(body.id))) {
      return reply.code(400).send(rpcError(null, -32600, 'Invalid request'));
    }
    const { id, method, params = {} } = body;
    if (id === undefined) return reply.code(202).send();
    const success = (result: unknown) => ({ jsonrpc: '2.0', id, result });
    if (!record(params)) return rpcError(id, -32602, 'Invalid params');
    switch (method) {
      case 'initialize':
        return success({
          protocolVersion: versions.includes(String(params.protocolVersion)) ? params.protocolVersion : versions[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'plotbox', version: '0.3.29' },
          instructions: 'Use get_project before drawing. For a reference image use trace_image with the attachment or saved reference, then preview_project. Refine palette mappings and add details with draw_shapes. For vector art use filled SVG path data. Review and export G-code in Plotbox.',
        });
      case 'ping': return success({});
      case 'tools/list': return success({ tools: tools.map(tool => tool.definition) });
      case 'tools/call': {
        const tool = tools.find(item => item.definition.name === params.name);
        if (!tool) return rpcError(id, -32602, 'Unknown tool');
        try {
          const result = await tool.call(params.arguments === undefined ? {} : params.arguments);
          if (params.name === 'preview_project') return success({ content: [result] });
          return success({ content: [{ type: 'text', text: JSON.stringify(result) }] });
        } catch (error) {
          if (!(error instanceof ToolError)) throw error;
          return success({ isError: true, content: [{ type: 'text', text: error.message }] });
        }
      }
      default: return rpcError(id, -32601, 'Method not found');
    }
  });
}
