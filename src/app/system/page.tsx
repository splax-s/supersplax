'use client';

import { useState, useEffect } from 'react';
import { 
  FiActivity, 
  FiDatabase, 
  FiServer,
  FiMonitor,
  FiTrendingUp,
  FiAlertCircle,
  FiCheckCircle,
  FiRefreshCw
} from 'react-icons/fi';

interface SystemMetrics {
  kafka: {
    status: string;
    topics: number;
    messages: number;
    consumers: number;
  };
  elasticsearch: {
    status: string;
    indices: number;
    documents: number;
    storage: string;
  };
  database: {
    status: string;
    connections: number;
    queries: number;
    size: string;
  };
  system: {
    uptime: number;
    memory: any;
    cpu: number;
    disk: string;
  };
}

interface DashboardMetrics {
  emails: {
    total: number;
    sentToday: number;
    receivedToday: number;
    trend: number;
  };
  users: {
    total: number;
    activeToday: number;
    newToday: number;
    trend: number;
  };
  performance: {
    avgResponseTime: number;
    throughput: number;
    errorRate: number;
    availability: number;
  };
}

export default function SystemDashboard() {
  const [systemMetrics, setSystemMetrics] = useState<SystemMetrics | null>(null);
  const [dashboardMetrics, setDashboardMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  useEffect(() => {
    loadMetrics();
    const interval = setInterval(loadMetrics, 30000); // Update every 30 seconds
    return () => clearInterval(interval);
  }, []);

  const loadMetrics = async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;

      const [healthResponse, overviewResponse] = await Promise.all([
        fetch('/api/admin/health', {
          headers: { 'Authorization': `Bearer ${token}` }
        }),
        fetch('/api/admin/overview', {
          headers: { 'Authorization': `Bearer ${token}` }
        })
      ]);

      if (healthResponse.ok && overviewResponse.ok) {
        const healthData = await healthResponse.json();
        const overviewData = await overviewResponse.json();

        setSystemMetrics({
          kafka: {
            status: healthData.services.kafka?.status || 'unknown',
            topics: 5, // Mock data
            messages: 12450,
            consumers: 3,
          },
          elasticsearch: {
            status: healthData.services.elasticsearch?.status || 'unknown',
            indices: 8,
            documents: 45230,
            storage: '2.1 GB',
          },
          database: {
            status: healthData.services.database?.status || 'unknown',
            connections: 12,
            queries: 8934,
            size: '156 MB',
          },
          system: healthData.system,
        });

        setDashboardMetrics({
          emails: {
            total: overviewData.emails.total,
            sentToday: overviewData.emails.sentToday,
            receivedToday: overviewData.emails.sentToday * 1.3, // Mock
            trend: 12.5,
          },
          users: {
            total: overviewData.users.total,
            activeToday: overviewData.users.activeToday,
            newToday: overviewData.users.newToday,
            trend: 8.2,
          },
          performance: {
            avgResponseTime: 245,
            throughput: 1250,
            errorRate: 0.02,
            availability: 99.97,
          },
        });

        setLastUpdated(new Date());
      }
    } catch (error) {
      console.error('Failed to load metrics:', error);
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'connected':
      case 'healthy':
      case 'up':
        return 'text-green-600';
      case 'warning':
      case 'degraded':
        return 'text-yellow-600';
      case 'error':
      case 'down':
      case 'unhealthy':
        return 'text-red-600';
      default:
        return 'text-gray-600';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'connected':
      case 'healthy':
      case 'up':
        return <FiCheckCircle className="h-5 w-5 text-green-600" />;
      case 'warning':
      case 'degraded':
        return <FiAlertCircle className="h-5 w-5 text-yellow-600" />;
      case 'error':
      case 'down':
      case 'unhealthy':
        return <FiAlertCircle className="h-5 w-5 text-red-600" />;
      default:
        return <FiMonitor className="h-5 w-5 text-gray-600" />;
    }
  };

  const formatUptime = (seconds: number) => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `${days}d ${hours}h ${minutes}m`;
  };

  const formatMemory = (bytes: number) => {
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="flex items-center space-x-2">
          <FiRefreshCw className="h-6 w-6 animate-spin text-blue-600" />
          <span className="text-gray-600">Loading system metrics...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-6">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">System Dashboard</h1>
              <p className="text-gray-500">Real-time monitoring and analytics</p>
            </div>
            <div className="flex items-center space-x-4">
              <div className="text-sm text-gray-500">
                Last updated: {lastUpdated.toLocaleTimeString()}
              </div>
              <button
                onClick={loadMetrics}
                className="p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                <FiRefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Service Status Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {systemMetrics && (
            <>
              {/* Kafka Status */}
              <div className="bg-white overflow-hidden shadow rounded-lg">
                <div className="p-5">
                  <div className="flex items-center">
                    <div className="flex-shrink-0">
                      {getStatusIcon(systemMetrics.kafka.status)}
                    </div>
                    <div className="ml-5 w-0 flex-1">
                      <dl>
                        <dt className="text-sm font-medium text-gray-500 truncate">Kafka</dt>
                        <dd className={`text-lg font-medium ${getStatusColor(systemMetrics.kafka.status)}`}>
                          {systemMetrics.kafka.status}
                        </dd>
                      </dl>
                    </div>
                  </div>
                </div>
                <div className="bg-gray-50 px-5 py-3">
                  <div className="text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-500">Topics:</span>
                      <span className="font-medium">{systemMetrics.kafka.topics}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Messages:</span>
                      <span className="font-medium">{systemMetrics.kafka.messages.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Elasticsearch Status */}
              <div className="bg-white overflow-hidden shadow rounded-lg">
                <div className="p-5">
                  <div className="flex items-center">
                    <div className="flex-shrink-0">
                      {getStatusIcon(systemMetrics.elasticsearch.status)}
                    </div>
                    <div className="ml-5 w-0 flex-1">
                      <dl>
                        <dt className="text-sm font-medium text-gray-500 truncate">Elasticsearch</dt>
                        <dd className={`text-lg font-medium ${getStatusColor(systemMetrics.elasticsearch.status)}`}>
                          {systemMetrics.elasticsearch.status}
                        </dd>
                      </dl>
                    </div>
                  </div>
                </div>
                <div className="bg-gray-50 px-5 py-3">
                  <div className="text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-500">Indices:</span>
                      <span className="font-medium">{systemMetrics.elasticsearch.indices}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Documents:</span>
                      <span className="font-medium">{systemMetrics.elasticsearch.documents.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Database Status */}
              <div className="bg-white overflow-hidden shadow rounded-lg">
                <div className="p-5">
                  <div className="flex items-center">
                    <div className="flex-shrink-0">
                      {getStatusIcon(systemMetrics.database.status)}
                    </div>
                    <div className="ml-5 w-0 flex-1">
                      <dl>
                        <dt className="text-sm font-medium text-gray-500 truncate">PostgreSQL</dt>
                        <dd className={`text-lg font-medium ${getStatusColor(systemMetrics.database.status)}`}>
                          {systemMetrics.database.status}
                        </dd>
                      </dl>
                    </div>
                  </div>
                </div>
                <div className="bg-gray-50 px-5 py-3">
                  <div className="text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-500">Connections:</span>
                      <span className="font-medium">{systemMetrics.database.connections}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Queries:</span>
                      <span className="font-medium">{systemMetrics.database.queries.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* System Status */}
              <div className="bg-white overflow-hidden shadow rounded-lg">
                <div className="p-5">
                  <div className="flex items-center">
                    <div className="flex-shrink-0">
                      <FiServer className="h-5 w-5 text-green-600" />
                    </div>
                    <div className="ml-5 w-0 flex-1">
                      <dl>
                        <dt className="text-sm font-medium text-gray-500 truncate">System</dt>
                        <dd className="text-lg font-medium text-green-600">Healthy</dd>
                      </dl>
                    </div>
                  </div>
                </div>
                <div className="bg-gray-50 px-5 py-3">
                  <div className="text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-500">Uptime:</span>
                      <span className="font-medium">{formatUptime(systemMetrics.system.uptime)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Memory:</span>
                      <span className="font-medium">{formatMemory(systemMetrics.system.memory.rss)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Performance Metrics */}
        {dashboardMetrics && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
            {/* Email Metrics */}
            <div className="bg-white overflow-hidden shadow rounded-lg">
              <div className="px-4 py-5 sm:p-6">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <FiActivity className="h-8 w-8 text-blue-600" />
                  </div>
                  <div className="ml-5">
                    <h3 className="text-lg leading-6 font-medium text-gray-900">Email Activity</h3>
                    <p className="text-sm text-gray-500">Today's email statistics</p>
                  </div>
                </div>
                <div className="mt-5 grid grid-cols-3 gap-5">
                  <div>
                    <dt className="text-sm font-medium text-gray-500">Total Emails</dt>
                    <dd className="mt-1 text-3xl font-semibold text-gray-900">
                      {dashboardMetrics.emails.total.toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-medium text-gray-500">Sent Today</dt>
                    <dd className="mt-1 text-3xl font-semibold text-blue-600">
                      {dashboardMetrics.emails.sentToday}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-medium text-gray-500">Received Today</dt>
                    <dd className="mt-1 text-3xl font-semibold text-green-600">
                      {dashboardMetrics.emails.receivedToday}
                    </dd>
                  </div>
                </div>
              </div>
            </div>

            {/* User Metrics */}
            <div className="bg-white overflow-hidden shadow rounded-lg">
              <div className="px-4 py-5 sm:p-6">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <FiTrendingUp className="h-8 w-8 text-green-600" />
                  </div>
                  <div className="ml-5">
                    <h3 className="text-lg leading-6 font-medium text-gray-900">User Activity</h3>
                    <p className="text-sm text-gray-500">User engagement metrics</p>
                  </div>
                </div>
                <div className="mt-5 grid grid-cols-3 gap-5">
                  <div>
                    <dt className="text-sm font-medium text-gray-500">Total Users</dt>
                    <dd className="mt-1 text-3xl font-semibold text-gray-900">
                      {dashboardMetrics.users.total}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-medium text-gray-500">Active Today</dt>
                    <dd className="mt-1 text-3xl font-semibold text-green-600">
                      {dashboardMetrics.users.activeToday}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-medium text-gray-500">New Today</dt>
                    <dd className="mt-1 text-3xl font-semibold text-blue-600">
                      {dashboardMetrics.users.newToday}
                    </dd>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Quick Links */}
        <div className="bg-white shadow rounded-lg">
          <div className="px-4 py-5 sm:p-6">
            <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">Quick Links</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <a
                href="http://localhost:5601"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center p-3 bg-gray-50 rounded-lg hover:bg-gray-100"
              >
                <FiDatabase className="h-6 w-6 text-blue-600 mr-3" />
                <span className="text-sm font-medium">Kibana Dashboard</span>
              </a>
              <a
                href="http://localhost:8090"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center p-3 bg-gray-50 rounded-lg hover:bg-gray-100"
              >
                <FiActivity className="h-6 w-6 text-green-600 mr-3" />
                <span className="text-sm font-medium">Kafka UI</span>
              </a>
              <a
                href="http://localhost:8083"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center p-3 bg-gray-50 rounded-lg hover:bg-gray-100"
              >
                <FiDatabase className="h-6 w-6 text-purple-600 mr-3" />
                <span className="text-sm font-medium">pgAdmin</span>
              </a>
              <a
                href="http://localhost:3030"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center p-3 bg-gray-50 rounded-lg hover:bg-gray-100"
              >
                <FiServer className="h-6 w-6 text-red-600 mr-3" />
                <span className="text-sm font-medium">Schema Registry</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
