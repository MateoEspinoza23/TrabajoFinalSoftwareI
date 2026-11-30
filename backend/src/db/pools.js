import pg from 'pg';

const {Pool} = pg;
const manageraiUrl = process.env.DATABASE_URL;
const blackboardUrl = process.env.BLACKBOARD_DATABASE_URL;
const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function poolOptions(connectionString, variableName) {
  if (!connectionString) return {};

  let hostname;
  try {
    hostname = new URL(connectionString).hostname.toLowerCase();
  } catch {
    throw new Error(`${variableName} must be a valid PostgreSQL URL.`);
  }

  return {
    connectionString,
    ssl: localHosts.has(hostname) ? false : {rejectUnauthorized: false},
    connectionTimeoutMillis: 5000,
  };
}

export const manageraiPool = new Pool(poolOptions(manageraiUrl, 'DATABASE_URL'));
export const blackboardPool = new Pool(poolOptions(blackboardUrl, 'BLACKBOARD_DATABASE_URL'));

async function databaseStatus(pool, configured) {
  if (!configured) return 'down';
  try {
    await pool.query({text: 'SELECT 1', query_timeout: 5000});
    return 'up';
  } catch {
    return 'down';
  }
}

export async function checkDatabasesHealth() {
  const [managerai, blackboard] = await Promise.all([
    databaseStatus(manageraiPool, Boolean(manageraiUrl)),
    databaseStatus(blackboardPool, Boolean(blackboardUrl)),
  ]);
  return {managerai, blackboard};
}