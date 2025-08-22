'use client';

import { useEffect, useState, useContext, createContext, ReactNode } from 'react';
import { io, Socket } from 'socket.io-client';
import { toast } from 'react-hot-toast';

interface NotificationData {
  type: 'email_received' | 'email_sent' | 'email_read' | 'email_starred' | 'email_archived' | 'user_online' | 'user_offline' | 'typing' | 'system_alert';
  userId: string;
  data: any;
  timestamp: string;
  emailId?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
}

interface SocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  notifications: NotificationData[];
  unreadCount: number;
  onlineUsers: string[];
  sendNotification: (type: string, data: any) => void;
  markEmailAsRead: (emailId: string) => void;
  toggleEmailStar: (emailId: string, isStarred: boolean) => void;
  clearNotifications: () => void;
  reconnect: () => void;
  onEmailUpdate: (callback: () => void) => void;
  offEmailUpdate: (callback: () => void) => void;
}

const SocketContext = createContext<SocketContextType>({
  socket: null,
  isConnected: false,
  notifications: [],
  unreadCount: 0,
  onlineUsers: [],
  sendNotification: () => {},
  markEmailAsRead: () => {},
  toggleEmailStar: () => {},
  clearNotifications: () => {},
  reconnect: () => {},
  onEmailUpdate: () => {},
  offEmailUpdate: () => {},
});

export const useSocket = () => useContext(SocketContext);

interface SocketProviderProps {
  children: ReactNode;
}

export function SocketProvider({ children }: SocketProviderProps) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [notifications, setNotifications] = useState<NotificationData[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  const [emailUpdateCallbacks, setEmailUpdateCallbacks] = useState<Set<() => void>>(new Set());

  // Effect to initialize socket connection
  useEffect(() => {
    console.log('🔌 SocketProvider useEffect triggered on mount');
    
    // Try immediate connection
    const attemptConnection = () => {
      const token = localStorage.getItem('authToken');
      console.log('🔌 Auth token found:', !!token);
      console.log('🔌 Token value (first 50 chars):', token ? token.substring(0, 50) + '...' : 'null');
      console.log('🔌 All localStorage keys:', Object.keys(localStorage));
      
      if (!token) {
        console.log('🔌 No auth token found, will retry in 2 seconds');
        setTimeout(attemptConnection, 2000);
        return;
      }

      console.log('🔌 Attempting to connect to:', process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001');

      // Initialize socket connection
      const socketInstance = io(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001', {
        auth: {
          token
        },
        transports: ['websocket', 'polling'],
        upgrade: true,
        rememberUpgrade: true,
        timeout: 20000,
        forceNew: true
      });

      console.log('🔌 Socket instance created');
      setSocket(socketInstance);

    // Connection handlers
    socketInstance.on('connect', () => {
      console.log('🔌 Connected to SuperSplax Mail Server');
      setIsConnected(true);
      toast.success('Connected to mail server', {
        duration: 2000,
        position: 'bottom-right',
        icon: '🔌'
      });
    });

    socketInstance.on('disconnect', (reason) => {
      console.log('❌ Disconnected from server:', reason);
      setIsConnected(false);
      toast.error('Disconnected from mail server', {
        duration: 3000,
        position: 'bottom-right',
        icon: '❌'
      });
    });

    socketInstance.on('connect_error', (error) => {
      console.error('🔌 Connection error:', error);
      setIsConnected(false);
      toast.error(`Failed to connect: ${error.message}`, {
        duration: 4000,
        position: 'bottom-right',
        icon: '⚠️'
      });
    });

    // Notification handlers
    socketInstance.on('notification', (notification: NotificationData) => {
      console.log('📨 Received notification:', notification);
      setNotifications(prev => [notification, ...prev].slice(0, 50)); // Keep only latest 50
      
      // Show toast notification based on type
      switch (notification.type) {
        case 'email_received':
          toast.success(
            `📧 New email from ${notification.data.from}`,
            {
              duration: 5000,
              position: 'top-right',
              onClick: () => {
                // Navigate to email
                window.location.href = `/email/${notification.emailId}`;
              },
              style: {
                cursor: 'pointer',
                background: '#10B981',
                color: 'white',
              }
            }
          );
          // Play notification sound
          playNotificationSound();
          // Trigger email list refresh
          notifyEmailUpdate();
          break;

        case 'email_sent':
          toast.success(
            `✅ Email sent: ${notification.data.subject}`,
            {
              duration: 3000,
              position: 'bottom-right',
              icon: '✅'
            }
          );
          // Trigger email list refresh
          notifyEmailUpdate();
          break;

        case 'email_read':
          // Silent notification, just update state
          notifyEmailUpdate();
          break;

        case 'email_starred':
          if (notification.data.isStarred) {
            toast.success('⭐ Email starred', {
              duration: 2000,
              position: 'bottom-right'
            });
          }
          notifyEmailUpdate();
          break;

        case 'system_alert':
          const severity = notification.data.severity || 'info';
          const icon = severity === 'error' ? '🚨' : severity === 'warning' ? '⚠️' : 'ℹ️';
          
          if (severity === 'error') {
            toast.error(`${icon} ${notification.data.message}`, {
              duration: 6000,
              position: 'top-center'
            });
          } else if (severity === 'warning') {
            toast(`${icon} ${notification.data.message}`, {
              duration: 4000,
              position: 'top-center'
            });
          } else {
            toast.success(`${icon} ${notification.data.message}`, {
              duration: 3000,
              position: 'bottom-right'
            });
          }
          break;

        case 'typing':
          toast(`✍️ ${notification.data.message}`, {
            duration: 2000,
            position: 'bottom-left'
          });
          break;

        default:
          console.log('Unknown notification type:', notification.type);
      }
    });

    // Unread count updates
    socketInstance.on('unread_count', (data: { count: number }) => {
      setUnreadCount(data.count);
      
      // Update page title with unread count
      if (data.count > 0) {
        document.title = `(${data.count}) SuperSplax Mail`;
      } else {
        document.title = 'SuperSplax Mail';
      }
    });

    // User status updates
    socketInstance.on('user_status', (data: { userId: string; status: 'online' | 'offline' }) => {
      if (data.status === 'online') {
        setOnlineUsers(prev => [...new Set([...prev, data.userId])]);
      } else {
        setOnlineUsers(prev => prev.filter(id => id !== data.userId));
      }
    });

    // Request initial unread count
    socketInstance.emit('get_unread_count');
    
    }; // End of attemptConnection function

    // Start the connection attempt
    attemptConnection();

    // Cleanup
    return () => {
      console.log('🔌 Cleaning up socket connection');
      if (socket) {
        socket.disconnect();
      }
    };
  }, []);

  // Watch for auth token changes and reconnect if needed
  useEffect(() => {
    const checkAuthAndReconnect = () => {
      const token = localStorage.getItem('authToken');
      console.log('🔌 Auth check - token found:', !!token, 'socket connected:', isConnected);
      
      if (token && !socket) {
        console.log('🔌 Token found but no socket, triggering reconnection...');
        // Force re-render to trigger socket connection
        window.location.reload();
      }
    };

    // Check on interval (every 5 seconds)
    const interval = setInterval(checkAuthAndReconnect, 5000);
    
    // Also check on localStorage changes
    window.addEventListener('storage', checkAuthAndReconnect);
    
    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', checkAuthAndReconnect);
    };
  }, [socket, isConnected]);

  // Activity tracking
  useEffect(() => {
    if (!socket || !isConnected) return;

    const trackActivity = () => {
      socket.emit('activity');
    };

    // Track mouse movement, clicks, and key presses
    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'];
    events.forEach(event => {
      document.addEventListener(event, trackActivity);
    });

    // Send activity every 30 seconds
    const activityInterval = setInterval(trackActivity, 30000);

    return () => {
      events.forEach(event => {
        document.removeEventListener(event, trackActivity);
      });
      clearInterval(activityInterval);
    };
  }, [socket, isConnected]);

  const sendNotification = (type: string, data: any) => {
    if (socket && isConnected) {
      socket.emit(type, data);
    }
  };

  const markEmailAsRead = (emailId: string) => {
    if (socket && isConnected) {
      socket.emit('email:mark_read', { emailId });
    }
  };

  const toggleEmailStar = (emailId: string, isStarred: boolean) => {
    if (socket && isConnected) {
      socket.emit('email:toggle_star', { emailId, isStarred });
    }
  };

  const clearNotifications = () => {
    setNotifications([]);
  };

  const reconnect = () => {
    console.log('🔌 Manual reconnect triggered');
    if (socket) {
      socket.disconnect();
      setSocket(null);
      setIsConnected(false);
    }
    
    // Force re-render to trigger the socket connection useEffect
    setTimeout(() => {
      window.location.reload();
    }, 100);
  };

  const onEmailUpdate = (callback: () => void) => {
    setEmailUpdateCallbacks(prev => new Set([...prev, callback]));
  };

  const offEmailUpdate = (callback: () => void) => {
    setEmailUpdateCallbacks(prev => {
      const newSet = new Set(prev);
      newSet.delete(callback);
      return newSet;
    });
  };

  const notifyEmailUpdate = () => {
    emailUpdateCallbacks.forEach(callback => {
      try {
        callback();
      } catch (error) {
        console.error('Error in email update callback:', error);
      }
    });
  };

  const playNotificationSound = () => {
    try {
      // Create a simple notification sound
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      
      oscillator.frequency.setValueAtTime(800, audioContext.currentTime);
      oscillator.frequency.setValueAtTime(600, audioContext.currentTime + 0.1);
      
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
      
      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.5);
    } catch (error) {
      console.warn('Could not play notification sound:', error);
    }
  };

  const value = {
    socket,
    isConnected,
    notifications,
    unreadCount,
    onlineUsers,
    sendNotification,
    markEmailAsRead,
    toggleEmailStar,
    clearNotifications,
    reconnect,
    onEmailUpdate,
    offEmailUpdate,
  };

  return (
    <SocketContext.Provider value={value}>
      {children}
    </SocketContext.Provider>
  );
}

// Connection status indicator component
export function ConnectionStatus() {
  const { isConnected, reconnect } = useSocket();

  return (
    <div className="flex items-center space-x-2">
      <div className={`flex items-center space-x-2 text-xs ${isConnected ? 'text-green-600' : 'text-red-600'}`}>
        <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'} ${isConnected ? 'animate-pulse' : ''}`} />
        <span>{isConnected ? 'Connected' : 'Disconnected'}</span>
      </div>
      {!isConnected && (
        <button
          onClick={reconnect}
          className="text-xs bg-blue-500 text-white px-2 py-1 rounded hover:bg-blue-600 transition-colors"
        >
          Reconnect
        </button>
      )}
    </div>
  );
}

// Notification center component
export function NotificationCenter() {
  const { notifications, clearNotifications } = useSocket();
  const [isOpen, setIsOpen] = useState(false);

  if (notifications.length === 0) return null;

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-gray-600 hover:text-gray-900 transition-colors"
      >
        🔔
        {notifications.length > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center">
            {notifications.length > 9 ? '9+' : notifications.length}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 bg-white border border-gray-200 rounded-lg shadow-lg z-50">
          <div className="p-4 border-b border-gray-200 flex justify-between items-center">
            <h3 className="font-semibold text-gray-900">Notifications</h3>
            <button
              onClick={clearNotifications}
              className="text-sm text-blue-600 hover:text-blue-800"
            >
              Clear all
            </button>
          </div>
          
          <div className="max-h-96 overflow-y-auto">
            {notifications.map((notification, index) => (
              <div
                key={index}
                className="p-3 border-b border-gray-100 hover:bg-gray-50 cursor-pointer"
                onClick={() => {
                  if (notification.emailId) {
                    window.location.href = `/email/${notification.emailId}`;
                  }
                }}
              >
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-gray-900">
                      {getNotificationTitle(notification)}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      {getNotificationMessage(notification)}
                    </p>
                  </div>
                  <span className="text-xs text-gray-400">
                    {formatTimestamp(notification.timestamp)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function getNotificationTitle(notification: NotificationData): string {
  switch (notification.type) {
    case 'email_received':
      return 'New Email';
    case 'email_sent':
      return 'Email Sent';
    case 'email_read':
      return 'Email Read';
    case 'email_starred':
      return 'Email Starred';
    case 'system_alert':
      return 'System Alert';
    default:
      return 'Notification';
  }
}

function getNotificationMessage(notification: NotificationData): string {
  switch (notification.type) {
    case 'email_received':
      return `From: ${notification.data.from} - ${notification.data.subject}`;
    case 'email_sent':
      return `To: ${notification.data.to?.join(', ')} - ${notification.data.subject}`;
    case 'system_alert':
      return notification.data.message;
    default:
      return JSON.stringify(notification.data);
  }
}

function formatTimestamp(timestamp: string): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now.getTime() - date.getTime();

  if (diff < 60000) { // Less than 1 minute
    return 'Just now';
  } else if (diff < 3600000) { // Less than 1 hour
    return `${Math.floor(diff / 60000)}m ago`;
  } else if (diff < 86400000) { // Less than 1 day
    return `${Math.floor(diff / 3600000)}h ago`;
  } else {
    return date.toLocaleDateString();
  }
}
