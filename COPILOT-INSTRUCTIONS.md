# SuperSplax Mail Server - Copilot Instructions

## 🏗️ Architecture Overview

SuperSplax Mail Server is a comprehensive, enterprise-grade email system built with:

- **Backend**: Express.js with TypeScript, PostgreSQL database, Kafka event streaming
- **Frontend**: Next.js 14 with React, TypeScript, Tailwind CSS
- **Security**: JWT authentication with refresh tokens, comprehensive rate limiting, security monitoring
- **Real-time**: Socket.IO for live updates, Kafka for event streaming and analytics

## 📧 Email System Logic (Gmail/Outlook-like)

### Folder Structure
- **Inbox**: Only emails RECEIVED by the user (not sent by them)
- **Sent**: Only emails SENT by the user
- **Starred**: All emails (sent or received) that are starred by the user
- **Archive**: Emails archived by the user (accessible via search)
- **Trash**: Emails moved to trash (can be restored or permanently deleted)
- **Custom Folders**: User-created folders for organization

### Email Operations

#### Send Email
- **Validation**: All recipients must exist in the system
- **Recipients**: Creates UserEmail entries for all recipients in their inbox
- **Sender**: Creates UserEmail entry for sender in their sent folder
- **Kafka Events**: Publishes `email_sent` event with full metadata

#### Read/Unread
- **Scope**: Only affects the current user's UserEmail relationship
- **Bulk Operations**: Supports marking multiple emails at once
- **Kafka Events**: Publishes `email_read` events for analytics

#### Star/Unstar
- **Scope**: Only affects the current user's UserEmail relationship
- **Starred Folder**: Shows all starred emails regardless of original folder
- **Bulk Operations**: Supports starring/unstarring multiple emails
- **Kafka Events**: Publishes `email_starred` events

#### Archive
- **Behavior**: Moves emails to 'archive' folder (like Gmail)
- **Search**: Archived emails still appear in search results
- **Restoration**: Can be restored back to inbox
- **Kafka Events**: Publishes `email_archived` events

#### Delete (Trash)
- **First Delete**: Moves email to 'trash' folder
- **Second Delete**: Permanently removes UserEmail relationship
- **Restoration**: Can be restored from trash back to inbox
- **Kafka Events**: Publishes `email_deleted` and `email_permanently_deleted` events

## 🔧 API Endpoints

### Email Endpoints (`/api/emails/`)

#### GET `/` - Get Emails with Filtering
- **Query Parameters**:
  - `folder`: 'inbox', 'sent', 'starred', 'archive', 'trash', or custom folder name
  - `isRead`: boolean filter for read status
  - `isStarred`: boolean filter for starred status
  - `search`: search query for subject, content, sender, recipients
  - `page`: pagination page number (default: 1)
  - `limit`: results per page (default: 20)

- **Folder Logic**:
  - `inbox`: Received emails only (NOT sent by user)
  - `sent`: Sent emails only (BY user)
  - `starred`: All starred emails (sent or received)
  - `archive`: All archived emails
  - `trash`: All trashed emails

#### POST `/send` - Send Email
- **Body**: `{ to: string[], cc?: string[], bcc?: string[], subject: string, body: string, htmlBody?: string, priority?: string }`
- **Validation**: All recipients must exist in the system
- **Behavior**: Creates email and UserEmail relationships for all participants

#### POST `/mark-read` - Mark as Read/Unread
- **Body**: `{ ids: string[], isRead: boolean }`
- **Bulk Operation**: Supports multiple emails

#### POST `/toggle-star` - Star/Unstar Emails
- **Body**: `{ ids: string[], isStarred: boolean }`
- **Bulk Operation**: Supports multiple emails

#### POST `/move-folder` - Move to Folder
- **Body**: `{ ids: string[], folderId: string }`
- **Bulk Operation**: Supports multiple emails

#### POST `/archive` - Archive Emails
- **Body**: `{ ids: string[] }`
- **Behavior**: Moves emails to 'archive' folder

#### POST `/restore` - Restore from Archive
- **Body**: `{ ids: string[] }`
- **Behavior**: Moves emails from 'archive' back to 'inbox'

#### POST `/undelete` - Restore from Trash
- **Body**: `{ ids: string[] }`
- **Behavior**: Moves emails from 'trash' back to 'inbox'

#### DELETE `/:id` - Delete Email
- **Behavior**: 
  - If in trash: Permanently deletes (removes UserEmail relationship)
  - Otherwise: Moves to trash folder

## 🔐 Authentication System

### JWT Tokens
- **Access Token**: 24-hour expiration for API requests
- **Refresh Token**: 30-day expiration for token renewal
- **Auto-Refresh**: Client automatically refreshes tokens before expiration

### Security Features
- **Rate Limiting**: Multi-tier (global, per-IP, per-user, per-endpoint)
- **Security Headers**: Helmet.js configuration
- **Audit Logging**: All security events logged
- **Blocked IPs**: Automatic IP blocking for suspicious activity

## 📊 Kafka Event Streaming

### Email Events
- `email_sent`: When user sends an email
- `email_read`: When user marks email as read/unread
- `email_starred`: When user stars/unstars email
- `email_deleted`: When email moved to trash
- `email_archived`: When email archived
- `email_restored`: When email restored from archive
- `email_undeleted`: When email restored from trash
- `email_permanently_deleted`: When email permanently deleted

### User Events
- `user_registered`: New user registration
- `user_login`: User login
- `user_logout`: User logout
- `user_settings_updated`: Settings changes

### Event Processing
- **Kafka → Logstash → Elasticsearch**: Real-time event processing pipeline
- **Kibana Dashboards**: Visual analytics and monitoring
- **Admin Dashboard**: Real-time system metrics and alerts

## 🔍 Elasticsearch Integration

### Index Structure
- `supersplax-mail-email-*`: Email events and analytics
- `supersplax-mail-user-*`: User activity and authentication events
- `supersplax-mail-notification-*`: System notifications
- `supersplax-mail-security-*`: Security events and alerts
- `supersplax-mail-application-*`: Application logs

### Analytics Capabilities
- Real-time email flow monitoring
- User behavior analytics
- Security incident tracking
- Performance metrics
- System health monitoring

### Dashboard Features
- **Kibana**: Advanced data visualization and exploration
- **Admin Dashboard**: User management, security monitoring, system overview
- **System Dashboard**: Real-time service status, performance metrics, quick links

## 🎨 Frontend Components

### ComposeEmail Component
- **Rich Text Editor**: HTML email composition
- **Validation**: Real-time email validation
- **Auto-save**: Drafts saved automatically
- **Attachments**: File upload support
- **Recipients**: Auto-complete and validation
- **Keyboard Shortcuts**: Ctrl+S (save), Ctrl+Enter (send)

### Email List Features
- **Bulk Operations**: Select multiple emails for actions
- **Smart Filtering**: By folder, read status, starred, etc.
- **Search**: Full-text search across all email fields
- **Pagination**: Efficient loading of large email lists

## 🗄️ Database Schema

### Key Models
- **User**: User accounts with authentication
- **Email**: Core email records
- **UserEmail**: Junction table for user-email relationships (folder, read status, etc.)
- **EmailRecipient**: Email recipients (TO, CC, BCC)
- **RefreshToken**: Token rotation for security
- **SecurityLog**: Audit trail for all security events

### Relationships
- User ↔ Email (many-to-many via UserEmail)
- Email → EmailRecipient (one-to-many)
- User → RefreshToken (one-to-many)
- User → SecurityLog (one-to-many)

## 🛠️ Development Guidelines

### Code Patterns
1. **Always validate recipients** when sending emails
2. **Use bulk operations** for multi-email actions
3. **Publish Kafka events** for all significant actions
4. **Implement proper error handling** with specific error messages
5. **Follow folder logic** strictly (inbox ≠ sent)

### Security Practices
1. **Never expose sensitive data** in API responses
2. **Always authenticate** before email operations
3. **Log security events** comprehensively
4. **Rate limit** all endpoints appropriately

### Performance Optimization
1. **Use pagination** for large data sets
2. **Optimize database queries** with proper indexes
3. **Cache frequently accessed data**
4. **Use Kafka** for async processing

## 🚀 Deployment Architecture

### Services
- **Main Server**: Express.js API server with TypeScript
- **Database**: PostgreSQL with Prisma ORM
- **Message Queue**: Kafka for event streaming and real-time analytics
- **Search & Analytics**: Elasticsearch for log aggregation and search
- **Visualization**: Kibana for Elasticsearch dashboards
- **Log Processing**: Logstash for processing Kafka events to Elasticsearch
- **Cache**: Redis for session management and rate limiting
- **Frontend**: Next.js with server-side rendering and TypeScript

### Docker Services
```yaml
# Core Services
- postgres: PostgreSQL database (port 5433)
- redis: Redis cache (port 6379)
- kafka-cluster: Kafka with fast-data-dev (ports 9092, 3030, 8081, 8082)
- kafka-ui: Kafka management UI (port 8090)

# ELK Stack
- elasticsearch: Search and analytics (port 9200)
- kibana: Elasticsearch dashboard (port 5601) 
- logstash: Log processing pipeline (port 5044)

# Admin Tools
- pgadmin: PostgreSQL admin interface (port 8083)
```

### Environment Configuration
- **Development**: Docker Compose with all services
- **Production**: Containerized deployment with proper security
- **Monitoring**: Comprehensive logging, Kafka events, and Elasticsearch analytics

### Dashboard URLs
- **Main App**: http://localhost:3000
- **Admin Dashboard**: http://localhost:3000/admin
- **System Dashboard**: http://localhost:3000/system
- **Kibana**: http://localhost:5601
- **Kafka UI**: http://localhost:8090
- **pgAdmin**: http://localhost:8083
- **Schema Registry**: http://localhost:3030

## 📝 Common Patterns

### Email Filtering Query
```typescript
// Proper folder filtering logic
if (folder === 'inbox') {
  where.userEmails = {
    some: { userId, folder: 'inbox' }
  };
  where.NOT = { senderId: userId }; // Exclude sent emails
} else if (folder === 'sent') {
  where.senderId = userId; // Only sent emails
  where.userEmails = {
    some: { userId, folder: 'sent' }
  };
} else if (folder === 'starred') {
  where.userEmails = {
    some: { userId, isStarred: true }
  };
}
```

### Kafka Event Publishing
```typescript
await kafkaService.publishEmailEvent({
  type: 'email_sent',
  userId,
  emailId: email.id,
  timestamp: new Date().toISOString(),
  metadata: {
    from: fromEmail,
    to: emailData.to,
    subject: emailData.subject
  }
});
```

### Bulk Operations
```typescript
await prisma.userEmail.updateMany({
  where: {
    emailId: { in: ids },
    userId
  },
  data: { isStarred: true }
});
```

This system provides a complete, Gmail-like email experience with proper separation of sent/received emails, comprehensive folder management, and enterprise-grade security and monitoring.
