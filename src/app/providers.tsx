'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { toast, Toaster } from 'react-hot-toast';
import { authAPI, getAuthToken, getRefreshToken } from '@/lib/api';
import { SocketProvider } from '@/components/NotificationService';

// Types
interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  createdAt: string;
}

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string) => Promise<boolean>;
  register: (userData: RegisterData) => Promise<boolean>;
  logout: () => void;
  loading: boolean;
}

interface RegisterData {
  username: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

// Context
const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Auth Provider
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Check for existing session on mount
  useEffect(() => {
    const checkAuth = async () => {
      console.log('🔐 AuthProvider: Starting auth check');
      const token = getAuthToken();
      const refreshToken = getRefreshToken();
      const savedUser = localStorage.getItem('user');
      
      console.log('🔐 AuthProvider: Token exists:', !!token);
      console.log('🔐 AuthProvider: Refresh token exists:', !!refreshToken);
      console.log('🔐 AuthProvider: Saved user exists:', !!savedUser);
      
      if (token) {
        try {
          console.log('🔐 AuthProvider: Validating current token...');
          // Try to get current user profile (this validates the token)
          const profileData = await authAPI.getProfile();
          const userData = profileData.user;
          
          console.log('🔐 AuthProvider: Token is valid, user logged in');
          setUser(userData);
          localStorage.setItem('user', JSON.stringify(userData));
          setLoading(false);
          return;
        } catch (error) {
          console.log('🔐 AuthProvider: Current token invalid, trying to refresh...', error);
          
          // If current token is invalid, try to refresh
          if (refreshToken) {
            try {
              console.log('🔐 AuthProvider: Attempting token refresh...');
              const success = await authAPI.refreshToken();
              if (success) {
                console.log('🔐 AuthProvider: Token refresh successful, getting profile...');
                // Try to get profile again with new token
                const profileData = await authAPI.getProfile();
                const userData = profileData.user;
                setUser(userData);
                localStorage.setItem('user', JSON.stringify(userData));
                console.log('🔐 AuthProvider: User logged in after refresh');
                setLoading(false);
                return;
              } else {
                console.log('🔐 AuthProvider: Token refresh failed');
              }
            } catch (refreshError) {
              console.log('🔐 AuthProvider: Token refresh error:', refreshError);
            }
          } else {
            console.log('🔐 AuthProvider: No refresh token available');
          }
          
          // If both token validation and refresh fail, logout
          console.log('🔐 AuthProvider: Both token validation and refresh failed, logging out');
          logout(true); // Silent logout
        }
      } else if (savedUser) {
        // If there's a saved user but no token, clear the saved user
        console.log('🔐 AuthProvider: Saved user found but no token, clearing saved user');
        localStorage.removeItem('user');
      } else {
        console.log('🔐 AuthProvider: No token or saved user found');
      }
      
      setLoading(false);
    };

    checkAuth();
  }, []);

  const login = async (email: string, password: string): Promise<boolean> => {
    try {
      const data = await authAPI.login(email, password);
      setUser(data.user);
      localStorage.setItem('user', JSON.stringify(data.user));
      return true;
    } catch (error: any) {
      toast.error(error.message || 'Login failed');
      return false;
    }
  };

  const register = async (userData: RegisterData): Promise<boolean> => {
    try {
      const data = await authAPI.register(userData);
      setUser(data.user);
      localStorage.setItem('user', JSON.stringify(data.user));
      return true;
    } catch (error: any) {
      toast.error(error.message || 'Registration failed');
      return false;
    }
  };

  const logout = async (silent = false) => {
    try {
      if (!silent) {
        await authAPI.logout();
      }
    } catch (error) {
      console.error('Logout error:', error);
    }
    setUser(null);
    localStorage.removeItem('user');
    if (!silent) {
      toast.success('Logged out successfully');
    }
  };

  return (
    <AuthContext.Provider value={{ user, login, register, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

// Hook to use auth context
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

// Main Providers component
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <SocketProvider>
        {children}
        <Toaster 
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: {
              background: '#363636',
              color: '#fff',
            },
            success: {
              duration: 3000,
              style: {
                background: '#10b981',
              },
            },
            error: {
              duration: 5000,
              style: {
                background: '#ef4444',
              },
            },
          }}
        />
      </SocketProvider>
    </AuthProvider>
  );
}
