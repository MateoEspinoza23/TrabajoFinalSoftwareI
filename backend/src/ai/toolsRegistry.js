const registeredTools = new Map();

export function registerTool({name, description, parameters, execute}) {
  if (typeof name !== 'string' || !name.trim()) throw new TypeError('Tool name is required.');
  if (typeof description !== 'string' || !description.trim()) throw new TypeError('Tool description is required.');
  if (!parameters || typeof parameters !== 'object') throw new TypeError('Tool parameters schema is required.');
  if (typeof execute !== 'function') throw new TypeError('Tool executor is required.');
  if (registeredTools.has(name)) throw new Error(`Tool already registered: ${name}`);
  registeredTools.set(name, {name, description, parameters, execute});
}

export function getToolDeclarations() {
  if (registeredTools.size === 0) return [];
  return [{
    functionDeclarations: [...registeredTools.values()].map(({name, description, parameters}) => ({name, description, parameters})),
  }];
}

export async function executeTool(name, args, context) {
  const tool = registeredTools.get(name);
  if (!tool) throw new Error(`Unknown tool: ${name}`);
  return tool.execute(args, context);
}

export function clearToolsForTests() {
  registeredTools.clear();
}