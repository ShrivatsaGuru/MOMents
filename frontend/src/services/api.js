import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add token to requests
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Auth APIs
export const authAPI = {
  register: (userData) => api.post('/api/auth/register', userData),
  login: (credentials) => {
    const formData = new FormData();
    formData.append('username', credentials.username);
    formData.append('password', credentials.password);
    return api.post('/api/auth/login', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
  },
  getCurrentUser: () => api.get('/api/auth/me'),
};

// Meeting APIs
export const meetingAPI = {
  createMeeting: (meetingData) => api.post('/api/meetings/', meetingData),
  getMeetings: () => api.get('/api/meetings/'),
  getMeeting: (id) => api.get(`/api/meetings/${id}`),
  updateMeeting: (id, data) => api.put(`/api/meetings/${id}`, data),
  deleteMeeting: (id) => api.delete(`/api/meetings/${id}`),
  uploadAudio: (id, audioFile) => {
    const formData = new FormData();
    formData.append('audio_file', audioFile);
    return api.post(`/api/meetings/${id}/upload-audio`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
  },
  searchMeetings: (keywords) => api.post('/api/meetings/search', { keywords }),
};

export default api;
