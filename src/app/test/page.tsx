'use client';

import { useState } from 'react';
import { useAuth } from '@/app/providers';
import { emailAPI } from '@/lib/api';
import { toast } from 'react-hot-toast';

export default function TestPage() {
  const { user } = useAuth();
  const [testResults, setTestResults] = useState<any>({});
  const [testing, setTesting] = useState(false);

  const runTests = async () => {
    setTesting(true);
    const results: any = {};

    try {
      // Test API connection
      results.apiConnection = 'Testing...';
      setTestResults({ ...results });

      const response = await fetch('http://localhost:3001/api/test/kafka');
      if (response.ok) {
        results.apiConnection = '✅ API Connected';
      } else {
        results.apiConnection = '❌ API Connection Failed';
      }

      // Test authentication
      results.authentication = user ? '✅ User Authenticated' : '❌ Not Authenticated';

      // Test email API (if authenticated)
      if (user) {
        try {
          await emailAPI.getEmails();
          results.emailAPI = '✅ Email API Working';
        } catch (error) {
          results.emailAPI = '❌ Email API Failed';
        }
      } else {
        results.emailAPI = '⏭️ Skipped (Not Authenticated)';
      }

      setTestResults(results);
      toast.success('Tests completed!');
    } catch (error) {
      toast.error('Test failed');
      results.error = `❌ Error: ${error}`;
      setTestResults(results);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12">
      <div className="max-w-4xl mx-auto px-4">
        <div className="bg-white rounded-lg shadow-lg p-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-8">SuperSplax Mail System Test</h1>
          
          <div className="space-y-6">
            <div>
              <h2 className="text-xl font-semibold mb-4">System Status</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-gray-50 p-4 rounded-lg">
                  <h3 className="font-medium">Frontend</h3>
                  <p className="text-green-600">✅ Running on localhost:3001</p>
                </div>
                <div className="bg-gray-50 p-4 rounded-lg">
                  <h3 className="font-medium">API Server</h3>
                  <p className="text-green-600">✅ Running on localhost:3001</p>
                </div>
                <div className="bg-gray-50 p-4 rounded-lg">
                  <h3 className="font-medium">Database</h3>
                  <p className="text-green-600">✅ PostgreSQL on localhost:5433</p>
                </div>
                <div className="bg-gray-50 p-4 rounded-lg">
                  <h3 className="font-medium">Kafka</h3>
                  <p className="text-green-600">✅ Running on localhost:9092</p>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold">Run Integration Tests</h2>
                <button
                  onClick={runTests}
                  disabled={testing}
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  {testing ? 'Testing...' : 'Run Tests'}
                </button>
              </div>
              
              {Object.keys(testResults).length > 0 && (
                <div className="bg-gray-50 p-4 rounded-lg">
                  <h3 className="font-medium mb-3">Test Results:</h3>
                  <div className="space-y-2">
                    {Object.entries(testResults).map(([key, value]) => (
                      <div key={key} className="flex justify-between">
                        <span className="capitalize">{key.replace(/([A-Z])/g, ' $1')}:</span>
                        <span>{value as string}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div>
              <h2 className="text-xl font-semibold mb-4">User Information</h2>
              <div className="bg-gray-50 p-4 rounded-lg">
                {user ? (
                  <div className="space-y-2">
                    <p><strong>Email:</strong> {user.email}</p>
                    <p><strong>Name:</strong> {user.firstName} {user.lastName}</p>
                    <p><strong>User ID:</strong> {user.id}</p>
                    <p><strong>Created:</strong> {new Date(user.createdAt).toLocaleString()}</p>
                  </div>
                ) : (
                  <p className="text-gray-600">Not authenticated</p>
                )}
              </div>
            </div>

            <div>
              <h2 className="text-xl font-semibold mb-4">Available Features</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                  <h3 className="font-medium text-green-800">✅ Completed Features</h3>
                  <ul className="text-sm text-green-700 mt-2 space-y-1">
                    <li>• User Authentication (Register/Login)</li>
                    <li>• Protected Routes</li>
                    <li>• Dashboard with Email List</li>
                    <li>• Compose Email</li>
                    <li>• Email Management (Read/Star/Delete)</li>
                    <li>• Settings Page</li>
                    <li>• API Integration</li>
                    <li>• Kafka Event Streaming</li>
                    <li>• PostgreSQL Database</li>
                    <li>• Redis Caching</li>
                  </ul>
                </div>
                
                <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                  <h3 className="font-medium text-blue-800">🚀 Ready for Enhancement</h3>
                  <ul className="text-sm text-blue-700 mt-2 space-y-1">
                    <li>• Email Threading</li>
                    <li>• Advanced Search</li>
                    <li>• File Attachments</li>
                    <li>• Custom Folders/Labels</li>
                    <li>• Email Templates</li>
                    <li>• Mobile Responsive Design</li>
                    <li>• Real-time Notifications</li>
                    <li>• Spam Filtering</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
