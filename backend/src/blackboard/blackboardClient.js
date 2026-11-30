const timeoutMs = 5000;
const defaultPort = process.env.PORT || '3001';
const baseUrl = (process.env.BLACKBOARD_API_BASE_URL?.trim()
  || `http://127.0.0.1:${defaultPort}/mock-blackboard`).replace(/\/+$/, '');

export class BlackboardUnavailableError extends Error {
  constructor(message = 'Blackboard is unavailable.') {
    super(message);
    this.name = 'BlackboardUnavailableError';
    this.code = 'BLACKBOARD_UNAVAILABLE';
    this.status = 503;
  }
}

export class BlackboardApiError extends Error {
  constructor(status, message = 'Blackboard rejected the request.') {
    super(message);
    this.name = 'BlackboardApiError';
    this.status = status;
  }
}

export function createBlackboardClient({fetchImpl = fetch, apiBaseUrl = baseUrl, timeout = timeoutMs} = {}) {
  const root = apiBaseUrl.replace(/\/+$/, '');

  async function request(path, {method = 'GET', body, accessToken} = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    try {
      const response = await fetchImpl(`${root}${path}`, {
        method,
        headers,
        ...(body !== undefined ? {body: JSON.stringify(body)} : {}),
        signal: controller.signal,
      });
      if (!response.ok) {
        if (response.status >= 500) throw new BlackboardUnavailableError();
        const data = await response.json().catch(() => null);
        throw new BlackboardApiError(response.status, data?.message);
      }
      return await response.json();
    } catch (error) {
      if (error instanceof BlackboardUnavailableError || error instanceof BlackboardApiError) throw error;
      throw new BlackboardUnavailableError(controller.signal.aborted ? 'Blackboard request timed out.' : 'Blackboard request failed.');
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    authorize(codigoAlumno) {
      return request('/oauth/authorize', {method: 'POST', body: {codigoAlumno}});
    },
    exchangeCode(code, codigoAlumno) {
      return request('/oauth/token', {method: 'POST', body: {code, codigoAlumno}});
    },
    getAcademicData(codigoAlumno, accessToken) {
      return request(`/api/students/${encodeURIComponent(codigoAlumno)}/academic-data`, {accessToken});
    },
  };
}

export const blackboardClient = createBlackboardClient();