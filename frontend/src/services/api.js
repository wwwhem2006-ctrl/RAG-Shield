import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_URL?.trim() || 'http://localhost:5000/api';

export const ACCESS_KEY_STORAGE = 'rag_shield_token';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 120000,
});

apiClient.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem(ACCESS_KEY_STORAGE);
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (axios.isCancel(error) || error.name === 'CanceledError') {
      const cancelled = new Error('Generation stopped by user.');
      cancelled.cancelled = true;
      return Promise.reject(cancelled);
    }

    const serverMessage = error.response?.data?.error;
    const message =
      serverMessage ||
      (error.code === 'ECONNABORTED'
        ? 'The request took too long to complete. Please try again.'
        : 'Unable to complete the request. Please try again.');

    const enriched = new Error(message);
    enriched.status = error.response?.status;
    return Promise.reject(enriched);
  }
);

export const api = {
  // Authentication
  register: (payload) => apiClient.post('/auth/register', payload),
  login: (payload) => apiClient.post('/auth/login', payload),
  verifyAccessKey: (tokenOrKey) =>
    apiClient.post(
      '/auth/verify',
      {},
      { headers: { Authorization: `Bearer ${tokenOrKey}` } }
    ),
  getProfile: () => apiClient.get('/auth/me'),
  updatePreferences: (payload) => apiClient.patch('/auth/preferences', payload),

  // Overview & Settings
  getDashboard: () => apiClient.get('/dashboard'),
  getSettings: () => apiClient.get('/settings'),

  // Document Upload & Verification
  uploadDocuments: (files, { autoVerify = false, allowExternalSearch = false } = {}, onUploadProgress) => {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file);
    }
    formData.append('autoVerify', String(autoVerify));
    formData.append('allowExternalSearch', String(allowExternalSearch));
    return apiClient.post('/documents/upload', formData, { onUploadProgress });
  },

  verifyDocuments: (documentIds, allowExternalSearch = false) =>
    apiClient.post('/documents/verify', { documentIds, allowExternalSearch }),

  reverifyDocument: (id, allowExternalSearch = false) =>
    apiClient.post(`/documents/${id}/reverify`, { allowExternalSearch }),

  replaceDocument: (id, file, allowExternalSearch = false) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('allowExternalSearch', String(allowExternalSearch));
    return apiClient.put(`/documents/${id}/replace`, formData);
  },

  listDocuments: (params = {}) => apiClient.get('/documents', { params }),
  getDocument: (id) => apiClient.get(`/documents/${id}`),
  getDocumentEvidence: (id) => apiClient.get(`/documents/${id}/evidence`),
  deleteDocument: (id) => apiClient.delete(`/documents/${id}`),

  fetchDocumentPdfBlobUrl: async (id) => {
    const token = sessionStorage.getItem(ACCESS_KEY_STORAGE);
    const response = await axios.get(`${API_BASE_URL}/documents/${id}/pdf`, {
      responseType: 'blob',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    return URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
  },

  // Trusted Reference Registry
  listTrustedReferences: () => apiClient.get('/registry'),
  registerTrustedReference: (formData) => apiClient.post('/registry', formData),
  deleteTrustedReference: (id) => apiClient.delete(`/registry/${id}`),

  // AI Chat & Conversations
  sendChatMessage: (payload, signal) => apiClient.post('/chat', payload, { signal }),
  listConversations: () => apiClient.get('/chat/conversations'),
  deleteConversation: (id) => apiClient.delete(`/chat/conversations/${id}`),
  clearAllConversations: () => apiClient.delete('/chat/conversations'),

  // AI Agents
  listAgents: () => apiClient.get('/agents'),
  approveAgentAction: (payload) => apiClient.post('/agents/approve', payload),

  // HackNorth Evaluation
  listEvaluationRuns: () => apiClient.get('/evaluation'),
  runEvaluation: (useLiveGemini = false) =>
    apiClient.post('/evaluation/run', { useLiveGemini }, { timeout: 300000 }),
  downloadEvaluationReport: async (runId, format = 'json') => {
    const token = sessionStorage.getItem(ACCESS_KEY_STORAGE);
    const response = await axios.get(
      `${API_BASE_URL}/evaluation/${runId}/report?format=${encodeURIComponent(format)}`,
      {
        responseType: 'blob',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    return response.data;
  },
};
