// Security configuration for SuperSplax Mail Server
export const securityConfig = {
  // JWT Configuration
  jwt: {
    secret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '24h',
    issuer: 'supersplax-mail-server',
    audience: 'supersplax-mail-clients'
  },

  // Password Policy
  password: {
    minLength: 8,
    maxLength: 128,
    requireUppercase: true,
    requireLowercase: true,
    requireNumbers: true,
    requireSpecialChars: true,
    preventCommonPasswords: true,
    maxLoginAttempts: 5,
    lockoutDuration: 15 * 60 * 1000, // 15 minutes
    passwordHistoryCount: 5
  },

  // Rate Limiting Configuration
  rateLimits: {
    global: {
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 1000, // requests per window
      skipSuccessfulRequests: false
    },
    auth: {
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 10, // login attempts per window
      skipSuccessfulRequests: true
    },
    email: {
      windowMs: 60 * 1000, // 1 minute
      max: 30, // emails per minute
      skipSuccessfulRequests: false
    },
    api: {
      windowMs: 60 * 1000, // 1 minute
      max: 100, // API calls per minute
      skipSuccessfulRequests: false
    }
  },

  // Content Security Policy
  csp: {
    defaultSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    scriptSrc: ["'self'"],
    imgSrc: ["'self'", "data:", "https:"],
    connectSrc: ["'self'"],
    fontSrc: ["'self'"],
    objectSrc: ["'none'"],
    mediaSrc: ["'self'"],
    frameSrc: ["'none'"],
    upgradeInsecureRequests: true
  },

  // CORS Configuration
  cors: {
    origin: process.env.NODE_ENV === 'production' 
      ? [process.env.FRONTEND_URL || 'https://mail.supersplax.com']
      : ['http://localhost:3000', 'http://127.0.0.1:3000'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-API-Key'],
    exposedHeaders: ['X-Total-Count', 'X-Page-Count', 'X-Rate-Limit-*']
  },

  // File Upload Security
  upload: {
    maxFileSize: 10 * 1024 * 1024, // 10MB per file
    maxFiles: 5, // Maximum files per upload
    allowedMimeTypes: [
      'image/jpeg', 'image/png', 'image/gif', 'image/webp',
      'application/pdf', 'text/plain', 'text/csv',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip', 'application/x-zip-compressed'
    ],
    scanForMalware: true,
    quarantineDir: process.env.QUARANTINE_DIR || './quarantine'
  },

  // Email Security
  email: {
    maxRecipients: 50,
    maxSubjectLength: 200,
    maxContentLength: 1024 * 1024, // 1MB
    enableEncryption: true,
    scanForPhishing: true,
    scanForSpam: true,
    allowedDomains: process.env.ALLOWED_DOMAINS ? process.env.ALLOWED_DOMAINS.split(',') : [],
    blockedDomains: process.env.BLOCKED_DOMAINS ? process.env.BLOCKED_DOMAINS.split(',') : [
      'temp-mail.org', '10minutemail.com', 'guerrillamail.com'
    ]
  },

  // Session Management
  session: {
    maxConcurrentSessions: 5,
    sessionTimeout: 24 * 60 * 60 * 1000, // 24 hours
    refreshTokenExpiry: 7 * 24 * 60 * 60 * 1000, // 7 days
    enableSessionRevocation: true,
    trackSessionActivity: true
  },

  // Audit Logging
  audit: {
    enableAuditLogging: true,
    logLevel: process.env.AUDIT_LOG_LEVEL || 'info',
    retentionDays: parseInt(process.env.AUDIT_RETENTION_DAYS || '90'),
    sensitiveFields: ['password', 'token', 'authorization'],
    logAllRequests: process.env.NODE_ENV === 'development',
    maxLogSize: 100 * 1024 * 1024 // 100MB
  },

  // Encryption
  encryption: {
    algorithm: 'aes-256-gcm',
    keyLength: 32,
    ivLength: 16,
    tagLength: 16,
    encryptionKey: process.env.ENCRYPTION_KEY || 'your-encryption-key-must-be-32-chars-long!',
    enableEmailEncryption: true,
    enableFieldEncryption: true
  },

  // IP Security
  ip: {
    enableWhitelist: false,
    whitelist: process.env.IP_WHITELIST ? process.env.IP_WHITELIST.split(',') : [],
    enableBlacklist: true,
    blacklist: process.env.IP_BLACKLIST ? process.env.IP_BLACKLIST.split(',') : [],
    enableGeoBlocking: false,
    allowedCountries: process.env.ALLOWED_COUNTRIES ? process.env.ALLOWED_COUNTRIES.split(',') : [],
    maxRequestsPerIP: 1000
  },

  // Input Validation
  validation: {
    enableInputSanitization: true,
    maxInputLength: 10000,
    allowedHtmlTags: ['p', 'br', 'strong', 'em', 'u', 'ol', 'ul', 'li', 'a', 'img'],
    stripScripts: true,
    preventXSS: true,
    preventSQLInjection: true
  },

  // Monitoring and Alerting
  monitoring: {
    enableSecurityAlerts: true,
    alertThresholds: {
      failedLogins: 10,
      suspiciousActivity: 5,
      rateLimitExceeded: 3
    },
    alertWebhook: process.env.SECURITY_ALERT_WEBHOOK,
    monitorFileChanges: true,
    enableIntrusionDetection: true
  },

  // Database Security
  database: {
    enableQueryLogging: process.env.NODE_ENV === 'development',
    maxQueryTime: 30000, // 30 seconds
    enableConnectionPooling: true,
    maxConnections: 20,
    preventSQLInjection: true,
    encryptSensitiveFields: true
  },

  // API Security
  api: {
    enableAPIKeyAuth: false,
    apiKeyHeader: 'X-API-Key',
    enableRequestSigning: false,
    maxRequestSize: '10mb',
    enableResponseCompression: true,
    hideServerHeaders: true,
    enableHSTS: true
  },

  // Development and Debug
  development: {
    enableDebugLogging: process.env.NODE_ENV === 'development',
    enableStackTrace: process.env.NODE_ENV === 'development',
    enableDetailedErrors: process.env.NODE_ENV === 'development',
    enableCORS: true,
    skipEmailVerification: process.env.NODE_ENV === 'development'
  }
};

// Security utility functions
export const securityUtils = {
  // Generate secure random string
  generateSecureRandom: (length: number = 32): string => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
    let result = '';
    for (let i = 0; i < length; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  },

  // Validate email format with additional security checks
  isValidEmail: (email: string): boolean => {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(email)) return false;
    
    // Check for suspicious patterns
    const suspiciousPatterns = [
      /\.\./,  // Double dots
      /^\./, // Starting with dot
      /\.$/, // Ending with dot
      /@\./, // @ followed by dot
      /\.@/, // Dot followed by @
    ];
    
    return !suspiciousPatterns.some(pattern => pattern.test(email));
  },

  // Check if domain is allowed
  isDomainAllowed: (email: string): boolean => {
    const domain = email.split('@')[1]?.toLowerCase();
    if (!domain) return false;

    const { allowedDomains, blockedDomains } = securityConfig.email;
    
    // Check blocked domains first
    if (blockedDomains.some(blocked => domain.includes(blocked))) {
      return false;
    }
    
    // If allowed domains list exists, check inclusion
    if (allowedDomains.length > 0) {
      return allowedDomains.some(allowed => domain.includes(allowed));
    }
    
    return true;
  },

  // Sanitize HTML content
  sanitizeHtml: (html: string): string => {
    // Basic HTML sanitization (you might want to use a library like DOMPurify)
    return html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
      .replace(/javascript:/gi, '')
      .replace(/on\w+\s*=/gi, '');
  },

  // Check password strength
  validatePasswordStrength: (password: string): { valid: boolean; errors: string[] } => {
    const errors: string[] = [];
    const config = securityConfig.password;

    if (password.length < config.minLength) {
      errors.push(`Password must be at least ${config.minLength} characters long`);
    }

    if (password.length > config.maxLength) {
      errors.push(`Password must not exceed ${config.maxLength} characters`);
    }

    if (config.requireUppercase && !/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }

    if (config.requireLowercase && !/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }

    if (config.requireNumbers && !/\d/.test(password)) {
      errors.push('Password must contain at least one number');
    }

    if (config.requireSpecialChars && !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
      errors.push('Password must contain at least one special character');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }
};

export default securityConfig;
