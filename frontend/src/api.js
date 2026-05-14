const API_BASE = 'http://localhost:8000';

async function apiFetch(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const defaultHeaders = { 'Content-Type': 'application/json' };

  const response = await fetch(url, {
    ...options,
    headers: { ...defaultHeaders, ...options.headers },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || `API Error: ${response.status}`);
  }

  return response.json();
}

// ─── Architecture APIs ──────────────────────────────────────────────────────

export async function generateArchitectures(constraints, numCandidates = 3) {
  return apiFetch('/api/architectures/generate', {
    method: 'POST',
    body: JSON.stringify({ constraints, num_candidates: numCandidates }),
  });
}

export async function getArchitectures() {
  return apiFetch('/api/architectures/');
}

export async function getArchitecture(id) {
  return apiFetch(`/api/architectures/${id}`);
}

export async function deleteArchitecture(id) {
  return apiFetch(`/api/architectures/${id}`, { method: 'DELETE' });
}

export async function simulateArchitecture(id, scenario = 'normal') {
  return apiFetch(`/api/architectures/${id}/simulate?scenario=${scenario}`, {
    method: 'POST',
  });
}

export async function simulateAllScenarios(id) {
  return apiFetch(`/api/architectures/${id}/simulate-all`, { method: 'POST' });
}

export async function getEmbedding(id) {
  return apiFetch(`/api/architectures/${id}/embedding`);
}

export async function compareArchitectures(ids) {
  return apiFetch('/api/architectures/compare', {
    method: 'POST',
    body: JSON.stringify(ids),
  });
}

// ─── Training APIs ──────────────────────────────────────────────────────────

export async function optimizeArchitecture(architectureId, constraints, maxIterations = 50) {
  return apiFetch('/api/training/optimize', {
    method: 'POST',
    body: JSON.stringify({
      architecture_id: architectureId,
      constraints,
      max_iterations: maxIterations,
    }),
  });
}

export async function getTrainingSessions() {
  return apiFetch('/api/training/sessions');
}

export async function getSession(sessionId) {
  return apiFetch(`/api/training/sessions/${sessionId}`);
}

export async function getTrainingHistory(sessionId) {
  return apiFetch(`/api/training/sessions/${sessionId}/history`);
}

export async function getExplanations(sessionId) {
  return apiFetch(`/api/training/sessions/${sessionId}/explanations`);
}

// ─── Simulator APIs ─────────────────────────────────────────────────────────

export async function getScenarios() {
  return apiFetch('/api/simulator/scenarios');
}

export async function getSimulatorParams() {
  return apiFetch('/api/simulator/parameters');
}

export async function runSimulation(archId, scenario = 'normal', numRequests = 5000) {
  return apiFetch(
    `/api/simulator/run/${archId}?scenario=${scenario}&num_requests=${numRequests}`,
    { method: 'POST' }
  );
}

// ─── Deployment APIs ────────────────────────────────────────────────────────

export async function simulateCanary(archId) {
  return apiFetch(`/api/deployment/${archId}/simulate-canary`, { method: 'POST' });
}

export async function getDeployments() {
  return apiFetch('/api/deployments');
}

// ─── Monitoring APIs ────────────────────────────────────────────────────────

export async function getMetrics(useReal = false) {
  return apiFetch(`/api/monitoring/metrics?use_real=${useReal}`);
}

export async function getMetricsHistory(limit = 100) {
  return apiFetch(`/api/monitoring/history?limit=${limit}`);
}

export async function calibrateSimulator() {
  return apiFetch('/api/monitoring/calibrate', { method: 'POST' });
}

export async function getMismatchReport() {
  return apiFetch('/api/monitoring/mismatch-report');
}

// ─── Health Check ───────────────────────────────────────────────────────────

export async function checkHealth() {
  return apiFetch('/health');
}
