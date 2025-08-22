'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, Send, Inbox, Star, Archive, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useAuth } from './providers';

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  // Redirect to dashboard if already authenticated
  useEffect(() => {
    if (user && !loading) {
      router.push('/dashboard');
    }
  }, [user, loading, router]);

  // Show loading state while checking authentication
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Mail className="h-16 w-16 text-blue-600 mx-auto mb-4 animate-pulse" />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Loading SuperSplax Mail</h2>
          <p className="text-gray-600">Please wait...</p>
        </div>
      </div>
    );
  }

  // Don't show content if user is authenticated (will redirect)
  if (user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center">
              <Mail className="h-8 w-8 text-blue-600" />
              <h1 className="ml-3 text-2xl font-bold text-gray-900">SuperSplax Mail</h1>
            </div>
            <div className="flex items-center space-x-4">
              <Link 
                href="/auth"
                className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 transition-colors"
              >
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="text-center">
          <h2 className="text-4xl font-bold text-gray-900 mb-4">
            Professional Email for SuperSplax
          </h2>
          <p className="text-xl text-gray-600 mb-8 max-w-2xl mx-auto">
            Secure, feature-rich email hosting for supersplax.com with enterprise-grade features, 
            SMTP/IMAP support, and a modern web interface powered by cutting-edge technology.
          </p>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mt-12">
            {/* Feature Cards */}
            <div className="bg-white p-6 rounded-lg shadow-md hover:shadow-lg transition-shadow">
              <Inbox className="h-12 w-12 text-blue-600 mb-4" />
              <h3 className="text-xl font-semibold mb-2">Smart Inbox</h3>
              <p className="text-gray-600">
                Organize your emails with folders, labels, and smart filtering. Never miss important messages.
              </p>
            </div>

            <div className="bg-white p-6 rounded-lg shadow-md hover:shadow-lg transition-shadow">
              <Send className="h-12 w-12 text-green-600 mb-4" />
              <h3 className="text-xl font-semibold mb-2">Send & Receive</h3>
              <p className="text-gray-600">
                Full SMTP/IMAP support with rich text editing, attachments, and real-time delivery.
              </p>
            </div>

            <div className="bg-white p-6 rounded-lg shadow-md hover:shadow-lg transition-shadow">
              <Star className="h-12 w-12 text-yellow-600 mb-4" />
              <h3 className="text-xl font-semibold mb-2">Advanced Features</h3>
              <p className="text-gray-600">
                Search, threading, spam filtering, and real-time notifications keep you productive.
              </p>
            </div>

            <div className="bg-white p-6 rounded-lg shadow-md hover:shadow-lg transition-shadow">
              <Archive className="h-12 w-12 text-purple-600 mb-4" />
              <h3 className="text-xl font-semibold mb-2">Email Management</h3>
              <p className="text-gray-600">
                Archive, delete, and organize emails with powerful rules and automation.
              </p>
            </div>

            <div className="bg-white p-6 rounded-lg shadow-md hover:shadow-lg transition-shadow">
              <Trash2 className="h-12 w-12 text-red-600 mb-4" />
              <h3 className="text-xl font-semibold mb-2">Security First</h3>
              <p className="text-gray-600">
                Built-in spam filtering, encryption, and secure authentication protect your data.
              </p>
            </div>

            <div className="bg-white p-6 rounded-lg shadow-md hover:shadow-lg transition-shadow">
              <Mail className="h-12 w-12 text-indigo-600 mb-4" />
              <h3 className="text-xl font-semibold mb-2">Professional Email</h3>
              <p className="text-gray-600">
                Get your @supersplax.com email address with unlimited storage and reliability.
              </p>
            </div>
          </div>

          <div className="mt-12 space-y-4">
            <Link 
              href="/auth"
              className="inline-block bg-blue-600 text-white px-8 py-3 rounded-md text-lg font-semibold hover:bg-blue-700 transition-colors"
            >
              Get Started - Create Account
            </Link>
            <div className="text-sm text-gray-600">
              Already have an account? <Link href="/auth" className="text-blue-600 hover:text-blue-700 font-medium">Sign in here</Link>
            </div>
          </div>
          
          {/* Status Indicator */}
          <div className="mt-8 inline-flex items-center space-x-2 bg-green-50 text-green-800 px-4 py-2 rounded-full">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
            <span className="text-sm font-medium">Mail Server Online</span>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-gray-800 text-white mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div>
              <div className="flex items-center">
                <Mail className="h-8 w-8 text-blue-400" />
                <span className="ml-2 text-xl font-bold">SuperSplax Mail</span>
              </div>
              <p className="mt-2 text-gray-400">
                Professional email hosting for supersplax.com with enterprise features.
              </p>
            </div>
            
            <div>
              <h3 className="text-lg font-semibold mb-4">Features</h3>
              <ul className="space-y-2 text-gray-400">
                <li>@supersplax.com email addresses</li>
                <li>Unlimited storage</li>
                <li>SMTP/IMAP access</li>
                <li>Mobile app support</li>
                <li>24/7 uptime</li>
              </ul>
            </div>
            
            <div>
              <h3 className="text-lg font-semibold mb-4">Technology</h3>
              <ul className="space-y-2 text-gray-400">
                <li>Next.js Frontend</li>
                <li>PostgreSQL Database</li>
                <li>Kafka Event Streaming</li>
                <li>Redis Caching</li>
                <li>Docker Deployment</li>
              </ul>
            </div>
          </div>
          
          <div className="border-t border-gray-700 mt-8 pt-8 text-center">
            <p className="text-gray-400">&copy; 2025 SuperSplax Mail Server. All rights reserved.</p>
            <p className="text-sm text-gray-500 mt-2">Powered by supersplax.com technology</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
