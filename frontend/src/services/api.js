import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_URL?.trim() ||
  'http://localhost:5000/api';

const ACCESS_KEY_STORAGE = 'nexorix_access_key';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
});

// Attach workspace access key to API requests
apiClient.interceptors.request.use(
  (config) => {
    const accessKey = sessionStorage.getItem(
      ACCESS_KEY_STORAGE
    );

    if (accessKey && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${accessKey}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Handle API responses and errors
apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const serverMessage = error.response?.data?.error;

    const message =
      serverMessage ||
      (error.code === 'ECONNABORTED'
        ? 'Request timed out. Please try again.'
        : error.message || 'Network request failed.');

    const enriched = new Error(message);

    enriched.status = error.response?.status;
    enriched.details = error.response?.data;

    return Promise.reject(enriched);
  }
);

export const api = {
  // Authentication
  verifyAccessKey: (accessKey) =>
    apiClient.post(
      '/auth/verify',
      {},
      {
        headers: {
          Authorization: `Bearer ${accessKey}`,
        },
      }
    ),

  // System & Dashboard
  getHealth: () => apiClient.get('/health'),

  getDashboard: () => apiClient.get('/dashboard'),

  getSettings: () => apiClient.get('/settings'),

  // Knowledge Base Documents
  uploadDocument: (file, onUploadProgress) => {
    const formData = new FormData();

    formData.append('file', file);

    return apiClient.post(
      '/documents/upload',
      formData,
      {
        onUploadProgress,
      }
    );
  },

  listDocuments: () =>
    apiClient.get('/documents'),

  getDocument: (id) =>
    apiClient.get(`/documents/${id}`),

  deleteDocument: (id) =>
    apiClient.delete(`/documents/${id}`),

  // Chat & Conversations
  sendChatMessage: (payload) =>
    apiClient.post('/chat', payload),

  listConversations: () =>
    apiClient.get('/chat/conversations'),

  deleteConversation: (id) =>
    apiClient.delete(`/chat/conversations/${id}`),

  // AI Agents & Execution Logs
  listAgents: () =>
    apiClient.get('/agents'),

  executeAgent: (payload) =>
    apiClient.post('/agents/execute', payload),

  approveAgentAction: (payload) =>
    apiClient.post('/agents/approve', payload),

  listExecutionLogs: (limit = 50) =>
    apiClient.get('/agents/logs', {
      params: { limit },
    }),

  // Tasks
  listTasks: (status) =>
    apiClient.get('/tasks', {
      params: status ? { status } : undefined,
    }),

  updateTask: (id, payload) =>
    apiClient.patch(`/tasks/${id}`, payload),
};