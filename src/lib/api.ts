// API Base URL
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

// Token management
const getAuthToken = (): string | null => {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('authToken');
  }
  return null;
};

const getRefreshToken = (): string | null => {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('refreshToken');
  }
  return null;
};

const setTokens = (token: string, refreshToken: string): void => {
  if (typeof window !== 'undefined') {
    localStorage.setItem('authToken', token);
    localStorage.setItem('refreshToken', refreshToken);
  }
};

const clearTokens = (): void => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('authToken');
    localStorage.removeItem('refreshToken');
  }
};

// Refresh token function
const refreshAuthToken = async (): Promise<boolean> => {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;

  try {
    const response = await fetch(`${API_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken }),
    });

    if (response.ok) {
      const data = await response.json();
      setTokens(data.token, data.refreshToken);
      return true;
    }
  } catch (error) {
    console.error('Token refresh failed:', error);
  }

  clearTokens();
  return false;
};

// Default headers with auth
const getHeaders = (): HeadersInit => {
  const token = getAuthToken();
  return {
    'Content-Type': 'application/json',
    ...(token && { 'Authorization': `Bearer ${token}` }),
  };
};

// Generic API request function with automatic token refresh
async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_URL}${endpoint}`;
  
  // First attempt
  let response = await fetch(url, {
    headers: getHeaders(),
    ...options,
  });

  // If unauthorized, try to refresh token and retry
  if (response.status === 401) {
    const refreshed = await refreshAuthToken();
    if (refreshed) {
      // Retry with new token
      response = await fetch(url, {
        headers: getHeaders(),
        ...options,
      });
    } else {
      // Redirect to login if refresh failed
      if (typeof window !== 'undefined') {
        window.location.href = '/auth';
      }
      throw new Error('Authentication failed');
    }
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(errorData.error || `HTTP ${response.status}`);
  }

  return response.json();
}

// Email Types
export interface Email {
  id: string;
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  body: string;
  isRead: boolean;
  isStarred: boolean;
  isImportant: boolean;
  folder: string;
  threadId?: string;
  attachments?: Attachment[];
  createdAt: string;
  updatedAt: string;
}

export interface Attachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  url: string;
}

export interface Folder {
  id: string;
  name: string;
  type: 'system' | 'custom';
  color?: string;
  count: number;
}

export interface Label {
  id: string;
  name: string;
  color: string;
}

export interface ComposeEmailData {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  body: string;
  attachments?: File[];
  originalEmail?: Email; // For reply/forward context
}

export interface EmailFilters {
  folder?: string;
  isRead?: boolean;
  isStarred?: boolean;
  isImportant?: boolean;
  isArchived?: boolean;
  isDeleted?: boolean;
  hasAttachment?: boolean;
  search?: string;
  q?: string; // Search query
  from?: string;
  to?: string;
  subject?: string;
  dateFrom?: string;
  dateTo?: string;
  labels?: string[];
  page?: number;
  limit?: number;
}

export interface EmailListResponse {
  emails: Email[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// Email API Functions
export const emailAPI = {
  // Get emails with filters and pagination
  getEmails: (filters: EmailFilters = {}): Promise<EmailListResponse> => {
    const params = new URLSearchParams();
    if (filters.folder) params.append('folder', filters.folder);
    if (filters.isRead !== undefined) params.append('isRead', filters.isRead.toString());
    if (filters.isStarred !== undefined) params.append('isStarred', filters.isStarred.toString());
    if (filters.isImportant !== undefined) params.append('isImportant', filters.isImportant.toString());
    if (filters.search) params.append('search', filters.search);
    if (filters.page) params.append('page', filters.page.toString());
    if (filters.limit) params.append('limit', filters.limit.toString());
    
    const url = `/api/emails${params.toString() ? `?${params.toString()}` : ''}`;
    return apiRequest(url, { method: 'GET' });
  },

  // Get a specific email by ID
  getEmail: (id: string): Promise<Email> =>
    apiRequest(`/api/emails/${id}`),

  // Send a new email
  sendEmail: (emailData: ComposeEmailData): Promise<Email> =>
    apiRequest('/api/emails/send', {
      method: 'POST',
      body: JSON.stringify(emailData),
    }),

  // Reply to an email
  replyToEmail: (id: string, emailData: ComposeEmailData): Promise<Email> =>
    apiRequest(`/api/emails/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify(emailData),
    }),

  // Reply all to an email
  replyAllToEmail: (id: string, emailData: ComposeEmailData): Promise<Email> =>
    apiRequest(`/api/emails/${id}/reply-all`, {
      method: 'POST',
      body: JSON.stringify(emailData),
    }),

  // Forward an email
  forwardEmail: (id: string, emailData: ComposeEmailData): Promise<Email> =>
    apiRequest(`/api/emails/${id}/forward`, {
      method: 'POST',
      body: JSON.stringify(emailData),
    }),

  // Get email thread
  getEmailThread: (id: string): Promise<Email[]> =>
    apiRequest(`/api/emails/${id}/thread`),

  // Update email (mark as read, star, etc.)
  updateEmail: (id: string, updates: Partial<Email>): Promise<Email> =>
    apiRequest(`/api/emails/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),

  // Delete email (move to trash)
  deleteEmail: (id: string): Promise<void> =>
    apiRequest(`/api/emails/${id}`, {
      method: 'DELETE',
    }),

  // Permanently delete email
  permanentDeleteEmail: (id: string): Promise<void> =>
    apiRequest(`/api/emails/${id}/permanent`, {
      method: 'DELETE',
    }),

  // Bulk operations
  bulkDelete: (ids: string[]): Promise<void> =>
    apiRequest('/api/emails/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  bulkPermanentDelete: (ids: string[]): Promise<void> =>
    apiRequest('/api/emails/bulk-permanent-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  // Mark emails as read/unread
  markAsRead: (ids: string[], isRead: boolean = true): Promise<void> =>
    apiRequest('/api/emails/mark-read', {
      method: 'POST',
      body: JSON.stringify({ ids, isRead }),
    }),

  // Star/unstar emails
  toggleStar: (ids: string[], isStarred: boolean): Promise<void> =>
    apiRequest('/api/emails/toggle-star', {
      method: 'POST',
      body: JSON.stringify({ ids, isStarred }),
    }),

  // Mark as important/not important
  toggleImportant: (ids: string[], isImportant: boolean): Promise<void> =>
    apiRequest('/api/emails/toggle-important', {
      method: 'POST',
      body: JSON.stringify({ ids, isImportant }),
    }),

  // Move emails to folder
  moveToFolder: (ids: string[], folderId: string): Promise<void> =>
    apiRequest('/api/emails/move-folder', {
      method: 'POST',
      body: JSON.stringify({ ids, folderId }),
    }),

  // Archive emails
  archiveEmails: (ids: string[]): Promise<void> =>
    apiRequest('/api/emails/archive', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  // Restore emails from archive
  restoreEmails: (ids: string[]): Promise<void> =>
    apiRequest('/api/emails/restore', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  // Restore emails from trash (undelete)
  undeleteEmails: (ids: string[]): Promise<void> =>
    apiRequest('/api/emails/undelete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  // Advanced search with filters
  searchEmails: (filters: EmailFilters = {}): Promise<PaginatedResponse<Email>> => {
    const params = new URLSearchParams();
    if (filters.q) params.append('q', filters.q);
    if (filters.folder) params.append('folder', filters.folder);
    if (filters.isRead !== undefined) params.append('isRead', filters.isRead.toString());
    if (filters.isStarred !== undefined) params.append('isStarred', filters.isStarred.toString());
    if (filters.isImportant !== undefined) params.append('isImportant', filters.isImportant.toString());
    if (filters.hasAttachment !== undefined) params.append('hasAttachment', filters.hasAttachment.toString());
    if (filters.dateFrom) params.append('dateFrom', filters.dateFrom);
    if (filters.dateTo) params.append('dateTo', filters.dateTo);
    if (filters.from) params.append('from', filters.from);
    if (filters.to) params.append('to', filters.to);
    if (filters.subject) params.append('subject', filters.subject);
    if (filters.labels && filters.labels.length > 0) {
      filters.labels.forEach(label => params.append('labels', label));
    }
    if (filters.page) params.append('page', filters.page.toString());
    if (filters.limit) params.append('limit', filters.limit.toString());
    
    return apiRequest(`/api/emails/search?${params.toString()}`, {
      method: 'GET',
    });
  },

  // Report spam
  reportSpam: (ids: string[]): Promise<void> =>
    apiRequest('/api/emails/report-spam', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  // Mark as not spam
  markNotSpam: (ids: string[]): Promise<void> =>
    apiRequest('/api/emails/mark-not-spam', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  // Add labels to emails
  addLabels: (ids: string[], labelIds: string[]): Promise<void> =>
    apiRequest('/api/emails/add-labels', {
      method: 'POST',
      body: JSON.stringify({ ids, labelIds }),
    }),

  // Remove labels from emails
  removeLabels: (ids: string[], labelIds: string[]): Promise<void> =>
    apiRequest('/api/emails/remove-labels', {
      method: 'POST',
      body: JSON.stringify({ ids, labelIds }),
    }),

  // Undo last action
  undoLastAction: (): Promise<void> =>
    apiRequest('/api/emails/undo', {
      method: 'POST',
    }),

  // Bulk mark as read/unread
  bulkMarkRead: (emailIds: string[], read: boolean): Promise<void> =>
    apiRequest('/api/emails/bulk/mark', {
      method: 'POST',
      body: JSON.stringify({ emailIds, read }),
    }),

  // Bulk archive emails
  bulkArchive: (emailIds: string[]): Promise<void> =>
    apiRequest('/api/emails/bulk/archive', {
      method: 'POST',
      body: JSON.stringify({ emailIds }),
    }),

  // Bulk delete emails
  bulkDelete: (emailIds: string[], permanent = false): Promise<void> =>
    apiRequest('/api/emails/bulk/delete', {
      method: 'POST',
      body: JSON.stringify({ emailIds, permanent }),
    }),
};

// Folder API Functions
export const folderAPI = {
  // Get all folders
  getFolders: (): Promise<Folder[]> =>
    apiRequest('/api/folders'),

  // Create new folder
  createFolder: (name: string, color?: string): Promise<Folder> =>
    apiRequest('/api/folders', {
      method: 'POST',
      body: JSON.stringify({ name, color }),
    }),

  // Update folder
  updateFolder: (id: string, updates: Partial<Folder>): Promise<Folder> =>
    apiRequest(`/api/folders/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),

  // Delete folder
  deleteFolder: (id: string): Promise<void> =>
    apiRequest(`/api/folders/${id}`, {
      method: 'DELETE',
    }),
};

// Label API Functions
export const labelAPI = {
  // Get all labels
  getLabels: (): Promise<Label[]> =>
    apiRequest('/api/labels'),

  // Create new label
  createLabel: (name: string, color: string): Promise<Label> =>
    apiRequest('/api/labels', {
      method: 'POST',
      body: JSON.stringify({ name, color }),
    }),

  // Update label
  updateLabel: (id: string, updates: Partial<Label>): Promise<Label> =>
    apiRequest(`/api/labels/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),

  // Delete label
  deleteLabel: (id: string): Promise<void> =>
    apiRequest(`/api/labels/${id}`, {
      method: 'DELETE',
    }),
};

// Upload API Functions
export const uploadAPI = {
  // Upload file
  uploadFile: async (file: File): Promise<Attachment> => {
    const formData = new FormData();
    formData.append('file', file);

    const token = getAuthToken();
    const response = await fetch(`${API_URL}/api/upload`, {
      method: 'POST',
      headers: {
        ...(token && { 'Authorization': `Bearer ${token}` }),
      },
      body: formData,
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Upload failed' }));
      throw new Error(errorData.error || `HTTP ${response.status}`);
    }

    return response.json();
  },
};

// Contact API Functions
export const contactAPI = {
  // Get contacts
  getContacts: (): Promise<any[]> =>
    apiRequest('/api/contacts'),

  // Add contact
  addContact: (contact: any): Promise<any> =>
    apiRequest('/api/contacts', {
      method: 'POST',
      body: JSON.stringify(contact),
    }),
};

// Settings API Functions
export const settingsAPI = {
  // Get user settings
  getSettings: (): Promise<any> =>
    apiRequest('/api/settings'),

  // Update settings
  updateSettings: (settings: any): Promise<any> =>
    apiRequest('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
};

// Authentication API Functions
export const authAPI = {
  // Login
  login: async (email: string, password: string): Promise<any> => {
    const response = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });

    if (response.ok) {
      const data = await response.json();
      setTokens(data.token, data.refreshToken);
      return data;
    } else {
      const errorData = await response.json().catch(() => ({ error: 'Login failed' }));
      throw new Error(errorData.error || 'Login failed');
    }
  },

  // Register
  register: async (userData: any): Promise<any> => {
    const response = await fetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(userData),
    });

    if (response.ok) {
      const data = await response.json();
      setTokens(data.token, data.refreshToken);
      return data;
    } else {
      const errorData = await response.json().catch(() => ({ error: 'Registration failed' }));
      throw new Error(errorData.error || 'Registration failed');
    }
  },

  // Logout
  logout: (): Promise<void> => {
    clearTokens();
    return Promise.resolve();
  },

  // Get current user profile (to validate token)
  getProfile: (): Promise<any> =>
    apiRequest('/api/auth/profile'),

  // Refresh token
  refreshToken: (): Promise<boolean> =>
    refreshAuthToken(),
};

// Admin API Functions
export const adminAPI = {
  // Get admin overview
  getOverview: (): Promise<any> =>
    apiRequest('/api/admin/overview'),

  // Get user management data
  getUsers: (params?: { page?: number; limit?: number; search?: string; role?: string; status?: string }): Promise<any> => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.limit) queryParams.append('limit', params.limit.toString());
    if (params?.search) queryParams.append('search', params.search);
    if (params?.role) queryParams.append('role', params.role);
    if (params?.status) queryParams.append('status', params.status);
    
    return apiRequest(`/api/admin/users?${queryParams.toString()}`);
  },

  // Update user
  updateUser: (userId: string, updates: { role?: string; isActive?: boolean }): Promise<any> =>
    apiRequest(`/api/admin/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),

  // Delete user
  deleteUser: (userId: string): Promise<void> =>
    apiRequest(`/api/admin/users/${userId}`, {
      method: 'DELETE',
    }),

  // Get email analytics
  getEmailAnalytics: (timeRange?: string): Promise<any> => {
    const params = timeRange ? `?timeRange=${timeRange}` : '';
    return apiRequest(`/api/admin/analytics/emails${params}`);
  },

  // Get user analytics
  getUserAnalytics: (timeRange?: string): Promise<any> => {
    const params = timeRange ? `?timeRange=${timeRange}` : '';
    return apiRequest(`/api/admin/analytics/users${params}`);
  },

  // Get security dashboard
  getSecurityDashboard: (timeRange?: string): Promise<any> => {
    const params = timeRange ? `?timeRange=${timeRange}` : '';
    return apiRequest(`/api/admin/security${params}`);
  },

  // Get system health
  getSystemHealth: (): Promise<any> =>
    apiRequest('/api/admin/health'),

  // Resolve security alert
  resolveAlert: (alertId: string, resolution: string): Promise<any> =>
    apiRequest(`/api/admin/security/alerts/${alertId}/resolve`, {
      method: 'PUT',
      body: JSON.stringify({ resolution }),
    }),
};

// Token management utilities
export const tokenUtils = {
  // Check if user is authenticated
  isAuthenticated: (): boolean => {
    return !!getAuthToken();
  },

  // Manual token refresh
  refreshToken: refreshAuthToken,
};

// Export token management utilities
export { getAuthToken, getRefreshToken, setTokens, clearTokens };

// Simple email sending function for components
export const sendEmail = (emailData: ComposeEmailData): Promise<Email> => 
  emailAPI.sendEmail(emailData);
