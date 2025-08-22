'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { 
  Mail, 
  Send, 
  Inbox, 
  Star, 
  Archive, 
  Trash2, 
  Settings, 
  Search,
  Plus,
  RefreshCw,
  Menu,
  X,
  LogOut,
  Edit,
  Reply,
  Forward,
  MoreVertical,
  Paperclip,
  Clock,
  Check,
  CheckCheck,
  Shield
} from 'lucide-react';
import { useAuth } from '@/app/providers';
import ProtectedRoute from '@/components/ProtectedRoute';
import ComposeEmail from '@/components/ComposeEmail';
import EmailViewer from '@/components/EmailViewer';
import AdvancedSearch from '@/components/AdvancedSearch';
import BulkActions from '@/components/BulkActions';
import { ConnectionStatus, NotificationCenter, useSocket } from '@/components/NotificationService';
import { emailAPI, folderAPI, Email, Folder, EmailFilters } from '@/lib/api';
import { toast } from 'react-hot-toast';

interface DashboardState {
  emails: Email[];
  folders: Folder[];
  selectedFolder: string;
  selectedEmails: string[];
  searchQuery: string;
  loading: boolean;
  showCompose: boolean;
  selectedEmail: Email | null;
  emailFilters: EmailFilters;
  showAdvancedSearch: boolean;
  composeMode: 'compose' | 'reply' | 'reply-all' | 'forward';
  composeInitialData?: any;
}

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const { unreadCount, markEmailAsRead: socketMarkAsRead, toggleEmailStar: socketToggleStar, onEmailUpdate, offEmailUpdate } = useSocket();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [state, setState] = useState<DashboardState>({
    emails: [],
    folders: [],
    selectedFolder: 'inbox',
    selectedEmails: [],
    searchQuery: '',
    loading: true,
    showCompose: false,
    selectedEmail: null,
    emailFilters: { folder: 'inbox', page: 1, limit: 50 },
    showAdvancedSearch: false,
    composeMode: 'compose',
  });

  // Load initial data
  useEffect(() => {
    loadData();
  }, []);

  // Load emails when folder or filters change
  useEffect(() => {
    if (state.selectedFolder) {
      loadEmails();
    }
  }, [state.selectedFolder, state.emailFilters]);

  // Register for real-time email updates
  useEffect(() => {
    const handleEmailUpdate = () => {
      console.log('📧 Real-time email update received, refreshing list...');
      loadEmails();
    };

    if (onEmailUpdate) {
      onEmailUpdate(handleEmailUpdate);
    }

    return () => {
      if (offEmailUpdate) {
        offEmailUpdate(handleEmailUpdate);
      }
    };
  }, [onEmailUpdate, offEmailUpdate]);

  const loadData = async () => {
    try {
      const [foldersResult] = await Promise.all([
        folderAPI.getFolders(),
      ]);
      
      setState(prev => ({
        ...prev,
        folders: foldersResult,
        loading: false,
      }));
    } catch (error) {
      console.error('Error loading data:', error);
      toast.error('Failed to load data');
      setState(prev => ({ ...prev, loading: false }));
    }
  };

  const loadEmails = async () => {
    try {
      setState(prev => ({ ...prev, loading: true }));
      console.log('🔄 Loading emails for folder:', state.selectedFolder);
      const result = await emailAPI.getEmails({
        ...state.emailFilters,
        folder: state.selectedFolder,
      });
      
      console.log('📧 Loaded emails:', result.emails?.length || 0);
      setState(prev => ({
        ...prev,
        emails: result.emails || [], // Use the correct field from API response
        loading: false,
      }));
    } catch (error) {
      console.error('Error loading emails:', error);
      toast.error('Failed to load emails');
      setState(prev => ({ 
        ...prev, 
        emails: [], // Ensure emails is always an array
        loading: false 
      }));
    }
  };

  const handleFolderSelect = (folderId: string) => {
    setState(prev => ({
      ...prev,
      selectedFolder: folderId,
      selectedEmails: [],
      selectedEmail: null,
      emailFilters: { ...prev.emailFilters, folder: folderId, page: 1 },
    }));
  };

  const handleEmailSelect = (email: Email) => {
    setState(prev => ({ ...prev, selectedEmail: email }));
    
    // Mark as read if unread - use real-time socket notification
    if (!email.isRead) {
      socketMarkAsRead(email.id);
      // Also update local state immediately for better UX
      setState(prev => ({
        ...prev,
        emails: prev.emails.map(e => 
          e.id === email.id ? { ...e, isRead: true } : e
        )
      }));
    }
  };

  const handleEmailCheck = (emailId: string, checked: boolean) => {
    setState(prev => ({
      ...prev,
      selectedEmails: checked 
        ? [...prev.selectedEmails, emailId]
        : prev.selectedEmails.filter(id => id !== emailId),
    }));
  };

  const handleToggleEmailStar = async (emailId: string) => {
    try {
      const email = (state.emails || []).find(e => e.id === emailId);
      if (!email) return;

      const newStarred = !email.isStarred;
      
      // Use socket service for real-time notification
      socketToggleStar(emailId, newStarred);
      
      // Update API
      await emailAPI.toggleStar([emailId], newStarred);
      
      // Update local state immediately for better UX
      setState(prev => ({
        ...prev,
        emails: prev.emails.map(e => 
          e.id === emailId ? { ...e, isStarred: newStarred } : e
        ),
      }));
    } catch (error) {
      toast.error('Failed to update email');
    }
  };

  const deleteEmails = async (emailIds: string[]) => {
    try {
      await Promise.all(emailIds.map(id => emailAPI.deleteEmail(id)));
      setState(prev => ({
        ...prev,
        emails: prev.emails.filter(email => !emailIds.includes(email.id)),
        selectedEmails: [],
        selectedEmail: emailIds.includes(prev.selectedEmail?.id || '') ? null : prev.selectedEmail,
      }));
      toast.success(`${emailIds.length} email(s) deleted`);
    } catch (error) {
      toast.error('Failed to delete emails');
    }
  };

  const handleLogout = () => {
    logout();
    router.push('/');
  };

  const handleSearch = (query: string) => {
    setState(prev => ({ ...prev, searchQuery: query }));
  };

  const performSearch = async (query: string) => {
    if (!query.trim()) {
      loadEmails();
      return;
    }

    setState(prev => ({ ...prev, loading: true }));
    
    try {
      const searchResults = await emailAPI.searchEmails({ 
        q: query,
        folder: state.selectedFolder === 'all' ? undefined : state.selectedFolder,
        page: 1,
        limit: 50 
      });
      setState(prev => ({
        ...prev,
        emails: searchResults.emails || [],
        loading: false,
      }));
    } catch (error) {
      console.error('Search error:', error);
      toast.error('Search failed');
      setState(prev => ({ ...prev, loading: false }));
      loadEmails(); // Fallback to normal emails
    }
  };

  const handleAdvancedSearch = (filters: EmailFilters) => {
    setState(prev => ({ 
      ...prev, 
      emailFilters: { ...prev.emailFilters, ...filters },
      showAdvancedSearch: false 
    }));
  };

  const handleBulkAction = async (action: string, emailIds: string[]) => {
    try {
      switch (action) {
        case 'delete':
          await deleteEmails(emailIds);
          break;
        case 'markRead':
          await emailAPI.bulkMarkRead(emailIds, true);
          setState(prev => ({
            ...prev,
            emails: prev.emails.map(e => 
              emailIds.includes(e.id) ? { ...e, isRead: true, read: true } : e
            ),
            selectedEmails: [],
          }));
          toast.success(`${emailIds.length} emails marked as read`);
          break;
        case 'markUnread':
          await emailAPI.bulkMarkRead(emailIds, false);
          setState(prev => ({
            ...prev,
            emails: prev.emails.map(e => 
              emailIds.includes(e.id) ? { ...e, isRead: false, read: false } : e
            ),
            selectedEmails: [],
          }));
          toast.success(`${emailIds.length} emails marked as unread`);
          break;
        case 'star':
          await emailAPI.toggleStar(emailIds, true);
          setState(prev => ({
            ...prev,
            emails: prev.emails.map(e => 
              emailIds.includes(e.id) ? { ...e, isStarred: true, starred: true } : e
            ),
            selectedEmails: [],
          }));
          toast.success(`${emailIds.length} emails starred`);
          break;
        case 'archive':
          await emailAPI.bulkArchive(emailIds);
          setState(prev => ({
            ...prev,
            emails: prev.emails.filter(e => !emailIds.includes(e.id)),
            selectedEmails: [],
          }));
          toast.success(`${emailIds.length} emails archived`);
          break;
        default:
          toast.error('Unknown action');
      }
    } catch (error) {
      console.error('Bulk action error:', error);
      toast.error('Failed to perform bulk action');
    }
  };

  const handleEmailAction = (action: string, email: Email) => {
    switch (action) {
      case 'reply':
        setState(prev => ({
          ...prev,
          showCompose: true,
          composeMode: 'reply',
          composeInitialData: {
            to: [email.from],
            subject: `Re: ${email.subject}`,
            originalEmail: email,
          },
        }));
        break;
      case 'replyAll':
        setState(prev => ({
          ...prev,
          showCompose: true,
          composeMode: 'reply-all',
          composeInitialData: {
            to: [email.from, ...(email.to || [])],
            cc: email.cc || [],
            subject: `Re: ${email.subject}`,
            originalEmail: email,
          },
        }));
        break;
      case 'forward':
        setState(prev => ({
          ...prev,
          showCompose: true,
          composeMode: 'forward',
          composeInitialData: {
            subject: `Fwd: ${email.subject}`,
            originalEmail: email,
          },
        }));
        break;
      case 'delete':
        deleteEmails([email.id]);
        setState(prev => ({ ...prev, selectedEmail: null }));
        break;
      default:
        console.log('Unknown action:', action);
    }
  };

  const handleRefresh = () => {
    loadEmails();
    toast.success('Refreshed');
  };

  const defaultFolders = [
    { id: 'inbox', name: 'Inbox', icon: Inbox, count: (state.emails || []).filter(e => e.folder === 'inbox').length },
    { id: 'sent', name: 'Sent', icon: Send, count: (state.emails || []).filter(e => e.folder === 'sent').length },
    { id: 'starred', name: 'Starred', icon: Star, count: (state.emails || []).filter(e => e.isStarred).length },
    { id: 'archive', name: 'Archive', icon: Archive, count: (state.emails || []).filter(e => e.folder === 'archive').length },
    { id: 'trash', name: 'Trash', icon: Trash2, count: (state.emails || []).filter(e => e.folder === 'trash').length },
  ];

  if (state.loading && (state.emails || []).length === 0) {
    return (
      <ProtectedRoute>
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="text-center">
            <Mail className="h-16 w-16 text-blue-600 mx-auto mb-4 animate-pulse" />
            <h2 className="text-xl font-semibold text-gray-900 mb-2">Loading your mail...</h2>
            <p className="text-gray-600">Please wait while we load your emails</p>
          </div>
        </div>
      </ProtectedRoute>
    );
  }

  return (
    <ProtectedRoute>
      <div className="h-screen bg-gray-50 flex">
        {/* Sidebar */}
        <div className={`${sidebarOpen ? 'w-64' : 'w-16'} bg-white shadow-lg transition-all duration-300 flex flex-col`}>
          {/* Header */}
          <div className="p-4 border-b border-gray-200">
            <div className="flex items-center justify-between">
              {sidebarOpen && (
                <div className="flex items-center">
                  <Mail className="h-8 w-8 text-blue-600" />
                  <span className="ml-2 text-xl font-bold text-gray-900">SuperSplax</span>
                </div>
              )}
              <button
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="p-2 rounded-md hover:bg-gray-100"
              >
                {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {/* Compose Button */}
          <div className="p-4">
            <button 
              onClick={() => setState(prev => ({ 
                ...prev, 
                showCompose: true, 
                composeMode: 'compose',
                composeInitialData: undefined 
              }))}
              className="w-full bg-blue-600 text-white rounded-lg px-4 py-3 flex items-center justify-center hover:bg-blue-700 transition-colors"
            >
              <Plus className="h-5 w-5" />
              {sidebarOpen && <span className="ml-2">Compose</span>}
            </button>
          </div>

          {/* Folders */}
          <nav className="flex-1 px-4">
            {defaultFolders.map((folder) => {
              const Icon = folder.icon;
              return (
                <button
                  key={folder.id}
                  onClick={() => handleFolderSelect(folder.id)}
                  className={`w-full flex items-center px-3 py-2 mb-1 rounded-lg transition-colors ${
                    state.selectedFolder === folder.id
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {sidebarOpen && (
                    <>
                      <span className="ml-3 flex-1 text-left">{folder.name}</span>
                      {folder.count > 0 && (
                        <span className="bg-gray-200 text-gray-600 px-2 py-1 rounded-full text-xs">
                          {folder.count}
                        </span>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </nav>

          {/* User Info & Settings */}
          <div className="p-4 border-t border-gray-200">
            {sidebarOpen && user && (
              <div className="mb-3 text-sm text-gray-600">
                <div className="font-medium">{user.firstName} {user.lastName}</div>
                <div className="text-gray-500">{user.email}</div>
              </div>
            )}
            
            <div className="flex items-center space-x-2">
              <button 
                onClick={() => router.push('/settings')}
                className="flex-1 flex items-center justify-center px-3 py-2 text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                <Settings className="h-5 w-5" />
                {sidebarOpen && <span className="ml-2">Settings</span>}
              </button>
              
              {user?.role === 'ADMIN' && (
                <button 
                  onClick={() => router.push('/admin')}
                  className="flex-1 flex items-center justify-center px-3 py-2 text-gray-700 hover:bg-gray-100 rounded-lg"
                >
                  <Shield className="h-5 w-5" />
                  {sidebarOpen && <span className="ml-2">Admin</span>}
                </button>
              )}
              
              <button 
                onClick={handleLogout}
                className="flex-1 flex items-center justify-center px-3 py-2 text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                <LogOut className="h-5 w-5" />
                {sidebarOpen && <span className="ml-2">Logout</span>}
              </button>
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 flex flex-col">
          {/* Top Bar */}
          <div className="bg-white shadow-sm border-b border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <h1 className="text-2xl font-bold text-gray-900 capitalize">
                  {state.selectedFolder}
                </h1>
                <button 
                  onClick={handleRefresh}
                  className="p-2 text-gray-500 hover:text-gray-700"
                  disabled={state.loading}
                >
                  <RefreshCw className={`h-5 w-5 ${state.loading ? 'animate-spin' : ''}`} />
                </button>
                
                {state.selectedEmails.length > 0 && (
                  <BulkActions
                    selectedEmails={state.selectedEmails}
                    onAction={handleBulkAction}
                    onClearSelection={() => setState(prev => ({ ...prev, selectedEmails: [] }))}
                  />
                )}
              </div>
              
              <div className="flex items-center space-x-4">
                <ConnectionStatus />
                <NotificationCenter />
                
                <button
                  onClick={() => setState(prev => ({ ...prev, showAdvancedSearch: true }))}
                  className="p-2 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                  title="Advanced Search"
                >
                  <Search className="h-5 w-5" />
                </button>
                
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                  <input
                    type="text"
                    placeholder="Search emails..."
                    value={state.searchQuery}
                    onChange={(e) => handleSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        performSearch(state.searchQuery);
                      }
                    }}
                    className="pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {state.searchQuery && (
                    <button
                      onClick={() => {
                        setState(prev => ({ ...prev, searchQuery: '' }));
                        loadEmails();
                      }}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <button
                  onClick={logout}
                  className="p-2 text-gray-600 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                  title="Logout"
                >
                  <LogOut className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>

          {/* Email List */}
          <div className="flex-1 overflow-hidden">
            <div className="h-full overflow-y-auto">
              {(state.emails || []).map((email) => (
                <div
                  key={email.id}
                  className={`border-b border-gray-200 p-4 hover:bg-gray-50 cursor-pointer ${
                    !email.isRead ? 'bg-blue-50' : 'bg-white'
                  } ${state.selectedEmail?.id === email.id ? 'bg-blue-100' : ''}`}
                  onClick={() => handleEmailSelect(email)}
                >
                  <div className="flex items-center space-x-3">
                    <input
                      type="checkbox"
                      checked={state.selectedEmails.includes(email.id)}
                      onChange={(e) => {
                        e.stopPropagation();
                        handleEmailCheck(email.id, e.target.checked);
                      }}
                      className="rounded text-blue-600"
                    />
                    
                    <div className={`w-3 h-3 rounded-full ${!email.isRead ? 'bg-blue-600' : 'bg-transparent'}`} />
                    
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleEmailStar(email.id);
                      }}
                    >
                      <Star className={`h-4 w-4 ${email.isStarred ? 'text-yellow-500 fill-current' : 'text-gray-300'}`} />
                    </button>
                    
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <div className={`font-medium truncate ${!email.isRead ? 'font-bold' : ''}`}>
                          {email.from}
                        </div>
                        <div className="text-sm text-gray-500 flex items-center space-x-2">
                          {email.attachments && email.attachments.length > 0 && (
                            <Paperclip className="h-4 w-4" />
                          )}
                          <span>{new Date(email.createdAt).toLocaleDateString()}</span>
                        </div>
                      </div>
                      <div className={`text-sm truncate ${!email.isRead ? 'font-semibold' : 'text-gray-600'}`}>
                        {email.subject}
                      </div>
                      <div className="text-sm text-gray-500 truncate mt-1">
                        {(() => {
                          const content = email.textContent || email.htmlContent || email.body || '';
                          const plainText = content.replace(/<[^>]*>/g, '');
                          return plainText.length > 100 ? `${plainText.substring(0, 100)}...` : plainText;
                        })()}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              
              {(state.emails || []).length === 0 && !state.loading && (
                <div className="flex items-center justify-center h-64">
                  <div className="text-center">
                    <Mail className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-gray-900 mb-2">No emails</h3>
                    <p className="text-gray-500">Your {state.selectedFolder} is empty.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Email Detail Panel */}
        {state.selectedEmail && (
          <EmailViewer
            email={state.selectedEmail}
            onClose={() => setState(prev => ({ ...prev, selectedEmail: null }))}
            onAction={handleEmailAction}
          />
        )}

        {/* Advanced Search Modal */}
        <AdvancedSearch
          isOpen={state.showAdvancedSearch}
          onClose={() => setState(prev => ({ ...prev, showAdvancedSearch: false }))}
          onSearch={handleAdvancedSearch}
          initialFilters={state.emailFilters}
        />

        {/* Compose Email Modal */}
        <ComposeEmail
          isOpen={state.showCompose}
          onClose={() => setState(prev => ({ 
            ...prev, 
            showCompose: false,
            composeMode: 'compose',
            composeInitialData: undefined 
          }))}
          onSent={() => {
            setState(prev => ({ 
              ...prev, 
              showCompose: false,
              composeMode: 'compose',
              composeInitialData: undefined 
            }));
            loadEmails(); // Refresh emails after sending
          }}
          mode={state.composeMode}
          initialData={state.composeInitialData}
        />
      </div>
    </ProtectedRoute>
  );
}
