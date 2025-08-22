# SuperSplax Mail Server - Secure Edition

A comprehensive, enterprise-grade email server with Gmail-like features and advanced security implementations.

## 🔐 Security Features

### Authentication & Authorization
- **JWT-based Authentication** with secure token generation and validation
- **Multi-factor Authentication** support (TOTP)
- **Session Management** with concurrent session limits
- **Account Lockout** protection against brute force attacks
- **Password Policies** with strength requirements and history tracking
- **Domain-based Registration** controls

### Rate Limiting & DDoS Protection
- **Multi-tier Rate Limiting**: Global, Authentication, and Email-specific limits
- **Progressive Rate Limiting** with increasing penalties
- **IP-based Restrictions** with whitelist/blacklist support
- **Request Size Limits** to prevent resource exhaustion

### Input Validation & Sanitization
- **Comprehensive Input Sanitization** for all user inputs
- **XSS Prevention** with HTML content sanitization
- **SQL Injection Protection** through parameterized queries
- **File Upload Security** with type validation and malware scanning
- **Email Content Validation** with phishing and spam detection

### Data Protection
- **Email Encryption** using AES-256-GCM encryption
- **Field-level Encryption** for sensitive data
- **Secure File Storage** with quarantine capabilities
- **Audit Logging** with comprehensive activity tracking
- **Data Retention Policies** with automatic cleanup

### Network Security
- **HTTPS Enforcement** with HSTS headers
- **CORS Protection** with strict origin policies
- **CSP Headers** to prevent injection attacks
- **Security Headers** (Helmet.js integration)
- **Request Signing** capabilities for API security

### Monitoring & Alerting
- **Real-time Security Monitoring** with threat detection
- **Audit Trail** with detailed logging
- **Security Alerts** via webhooks
- **Performance Monitoring** with resource usage tracking
- **Intrusion Detection** with automated response

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ 
- PostgreSQL 13+
- Redis 6+
- Docker & Docker Compose

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/supersplax/mail-server.git
   cd mail-server
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start infrastructure services**
   ```bash
   npm run docker:up
   ```

4. **Configure environment**
   ```bash
   cp .env.security .env
   # Edit .env with your configuration
   ```

5. **Setup database**
   ```bash
   npm run db:push
   npm run db:seed
   ```

6. **Start the development server**
   ```bash
   # Standard development server
   npm run dev

   # Or secure development server
   npm run dev:secure
   ```

### Production Deployment

1. **Build the application**
   ```bash
   npm run build
   ```

2. **Configure production environment**
   ```bash
   # Update .env with production values
   NODE_ENV=production
   JWT_SECRET=your-production-jwt-secret
   ENCRYPTION_KEY=your-production-encryption-key
   ```

3. **Deploy database migrations**
   ```bash
   npm run migrate:deploy
   ```

4. **Start production server**
   ```bash
   npm run start:secure
   ```

## 📋 API Documentation

### Authentication Endpoints (v1)

#### Register User
```http
POST /api/v1/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePassword123!",
  "firstName": "John",
  "lastName": "Doe",
  "username": "johndoe"
}
```

#### Login
```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePassword123!"
}
```

#### Response
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "refresh_token_here",
  "user": {
    "id": "user-id",
    "email": "user@example.com",
    "firstName": "John",
    "lastName": "Doe"
  }
}
```

### Email Endpoints (v1)

#### Send Email
```http
POST /api/v1/emails/send
Authorization: Bearer <token>
Content-Type: multipart/form-data

{
  "to": ["recipient@example.com"],
  "subject": "Email Subject",
  "htmlContent": "<p>HTML content</p>",
  "textContent": "Plain text content",
  "encrypt": "true"
}
```

#### Get Emails
```http
GET /api/v1/emails?page=1&limit=20&folder=inbox
Authorization: Bearer <token>
```

#### Get Specific Email
```http
GET /api/v1/emails/{emailId}
Authorization: Bearer <token>
```

### Folder Management (v1)

#### Create Folder
```http
POST /api/v1/folders
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Important",
  "color": "#ff0000"
}
```

#### Get Folders
```http
GET /api/v1/folders
Authorization: Bearer <token>
```

## 🔧 Configuration

### Environment Variables

| Variable | Description | Default | Required |
|----------|-------------|---------|----------|
| `NODE_ENV` | Environment mode | `development` | No |
| `PORT` | Server port | `3001` | No |
| `DATABASE_URL` | PostgreSQL connection string | - | Yes |
| `JWT_SECRET` | JWT signing secret | - | Yes |
| `ENCRYPTION_KEY` | Data encryption key (32 chars) | - | Yes |
| `FRONTEND_URL` | Frontend application URL | `http://localhost:3000` | No |
| `SMTP_HOST` | SMTP server host | `localhost` | No |
| `SMTP_PORT` | SMTP server port | `587` | No |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` | No |
| `KAFKA_BROKERS` | Kafka broker addresses | `localhost:9092` | No |

### Security Configuration

#### Password Policy
```javascript
{
  minLength: 8,
  maxLength: 128,
  requireUppercase: true,
  requireLowercase: true,
  requireNumbers: true,
  requireSpecialChars: true,
  maxLoginAttempts: 5,
  lockoutDuration: 900000 // 15 minutes
}
```

#### Rate Limiting
```javascript
{
  global: { windowMs: 900000, max: 1000 },     // 1000 requests per 15 min
  auth: { windowMs: 900000, max: 10 },        // 10 login attempts per 15 min
  email: { windowMs: 60000, max: 30 }         // 30 emails per minute
}
```

## 🧪 Testing

### Security Tests
```bash
# Run comprehensive security test suite
npx tsx test-security.ts

# Run security audit
npm run security:audit

# Check for vulnerabilities
npm run security:check
```

### Unit Tests
```bash
npm test
```

### Load Testing
```bash
# Install artillery for load testing
npm install -g artillery

# Run load tests
artillery run load-tests/auth-load-test.yml
artillery run load-tests/email-load-test.yml
```

## 📊 Monitoring

### Health Checks
```http
GET /health
```

Response:
```json
{
  "status": "healthy",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "services": {
    "database": "connected",
    "api": "running"
  }
}
```

### Metrics Endpoint
```http
GET /api/status
```

### Logs
```bash
# View server logs
npm run logs:server

# View error logs
npm run logs:error

# View Docker logs
npm run docker:logs
```

## 🔍 Security Testing

The project includes a comprehensive security test suite that validates:

- **Authentication Security**: Login/logout, session management, token validation
- **Authorization**: Access control, resource ownership validation
- **Input Validation**: XSS prevention, SQL injection protection, malicious input handling
- **Rate Limiting**: Brute force protection, request throttling
- **File Upload Security**: Malicious file detection, type validation
- **Email Security**: Content sanitization, phishing detection
- **CSRF Protection**: Cross-site request forgery prevention
- **Session Security**: Token expiration, concurrent session limits

Run the security tests:
```bash
npx tsx test-security.ts
```

## 📁 Project Structure

```
├── server/
│   ├── api/
│   │   ├── routes/           # API route handlers
│   │   │   ├── auth-secure.ts     # Enhanced authentication
│   │   │   ├── emails-secure.ts   # Secure email operations
│   │   │   └── folders-secure.ts  # Secure folder management
│   │   ├── secure-server.ts       # Enhanced security server
│   │   └── simple-server.ts       # Basic server (legacy)
│   ├── middleware/
│   │   ├── auth.ts               # Authentication middleware
│   │   ├── security.ts           # Comprehensive security middleware
│   │   ├── errorHandler.ts       # Global error handling
│   │   └── rateLimiter.ts        # Rate limiting middleware
│   ├── services/
│   │   ├── emailService.ts       # Email operations
│   │   ├── secureEmailService.ts # Enhanced secure email service
│   │   ├── kafkaService.ts       # Event streaming
│   │   └── socketService.ts      # Real-time communications
│   ├── config/
│   │   └── security.ts           # Security configuration
│   └── utils/
│       └── logger.ts            # Logging utilities
├── src/
│   ├── app/                     # Next.js application
│   ├── components/              # React components
│   └── lib/                     # Client libraries
├── prisma/
│   ├── schema.prisma           # Database schema with security fields
│   └── migrations/             # Database migrations
├── logs/                       # Application logs
├── docker-compose.yml          # Docker services configuration
├── test-security.ts           # Security test suite
└── README.md                  # This file
```

## 🛡️ Security Best Practices

### Development
1. **Never commit secrets** to version control
2. **Use environment variables** for sensitive configuration
3. **Enable debug logging** only in development
4. **Run security tests** before committing code
5. **Keep dependencies updated** regularly

### Production
1. **Use HTTPS everywhere** with HSTS headers
2. **Enable audit logging** for compliance
3. **Set up monitoring** and alerting
4. **Regular security audits** and penetration testing
5. **Backup and recovery** procedures

### Data Protection
1. **Encrypt sensitive data** at rest and in transit
2. **Implement data retention** policies
3. **Regular security updates** for all components
4. **Access control** with principle of least privilege
5. **Data anonymization** for non-production environments

## 🆘 Troubleshooting

### Common Issues

#### Authentication Errors
```bash
# Check JWT secret configuration
echo $JWT_SECRET

# Verify database connection
npm run db:push

# Check user exists
npx prisma studio
```

#### Rate Limiting Issues
```bash
# Clear Redis cache
redis-cli FLUSHALL

# Check rate limit configuration
grep -r "rateLimits" server/config/
```

#### Email Sending Problems
```bash
# Check SMTP configuration
echo $SMTP_HOST $SMTP_PORT

# Verify Kafka is running
docker-compose ps kafka

# Check email service logs
npm run logs:server | grep email
```

### Performance Issues
```bash
# Monitor resource usage
docker stats

# Check database performance
npx prisma studio

# Analyze logs for bottlenecks
npm run logs:server | grep "duration"
```

## 🤝 Contributing

1. **Fork** the repository
2. **Create** a feature branch (`git checkout -b feature/amazing-feature`)
3. **Run** security tests (`npx tsx test-security.ts`)
4. **Commit** your changes (`git commit -m 'Add amazing feature'`)
5. **Push** to the branch (`git push origin feature/amazing-feature`)
6. **Open** a Pull Request

### Security Contributions
- All security-related changes must include tests
- Security vulnerabilities should be reported privately
- Follow the security review process for sensitive changes

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🔗 Links

- **Documentation**: [https://docs.supersplax.com/mail](https://docs.supersplax.com/mail)
- **Security Policy**: [SECURITY.md](SECURITY.md)
- **Contributing Guide**: [CONTRIBUTING.md](CONTRIBUTING.md)
- **Changelog**: [CHANGELOG.md](CHANGELOG.md)

## 📞 Support

- **Email**: support@supersplax.com
- **Security Issues**: security@supersplax.com
- **GitHub Issues**: [Create an issue](https://github.com/supersplax/mail-server/issues)

---

**⚠️ Security Notice**: This is a production-ready mail server with enterprise-grade security features. Always review and test security configurations before deploying to production environments.
