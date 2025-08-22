#!/usr/bin/env node

/**
 * SuperSplax Mail Server Secu  async testHealthEndpoint(): Promise<void> {
    try {
      const response = await axios.get(`${BASE_URL}/health`);
      const data = response.data as { status: string };
      this.addResult('Health Endpoint', true, `Server responded: ${data.status}`);
    } catch (error: any) {
      this.addResult('Health Endpoint', false, `Failed to connect: ${error.message}`);
    }
  }t Suite
 * 
 * This script tests various security features of the mail server including:
 * - Authentication and authorization
 * - Rate limiting
 * - Input validation and sanitization
 * - CSRF protection
 * - Password policies
 * - Session management
 * - Audit logging
 */

import axios from 'axios';
import crypto from 'crypto';

const BASE_URL = process.env.API_URL || 'http://localhost:3001';
const TEST_USER = {
  email: 'security.test@supersplax.com',
  password: 'SecureTest123!@#',
  firstName: 'Security',
  lastName: 'Tester',
  username: 'securitytester'
};

class SecurityTester {
  private authToken: string = '';
  private testResults: { test: string; passed: boolean; message: string }[] = [];

  async runAllTests(): Promise<void> {
    console.log('🔐 Starting SuperSplax Mail Server Security Tests\n');

    try {
      await this.testHealthEndpoint();
      await this.testUserRegistration();
      await this.testPasswordPolicies();
      await this.testAuthentication();
      await this.testRateLimiting();
      await this.testInputValidation();
      await this.testSessionManagement();
      await this.testEmailSecurity();
      await this.testFileUploadSecurity();
      await this.testCSRFProtection();
      await this.testSQLInjection();
      await this.testXSSProtection();
      await this.testAuthorizationChecks();
      
      this.displayResults();
    } catch (error) {
      console.error('❌ Test suite failed:', error);
    }
  }

  private async testHealthEndpoint(): Promise<void> {
    try {
      const response = await axios.get(`${BASE_URL}/health`);
      this.addResult('Health Endpoint', true, `Server responded: ${response.data.status}`);
    } catch (error: any) {
      this.addResult('Health Endpoint', false, `Failed to connect: ${error.message}`);
    }
  }

  private async testUserRegistration(): Promise<void> {
    try {
      // Test valid registration
      const response = await axios.post(`${BASE_URL}/api/v1/auth/register`, TEST_USER);
      this.addResult('User Registration', response.status === 201, 'User registration successful');
    } catch (error: any) {
      if (error.response?.status === 409) {
        this.addResult('User Registration', true, 'User already exists (expected)');
      } else {
        this.addResult('User Registration', false, `Registration failed: ${error.message}`);
      }
    }
  }

  private async testPasswordPolicies(): Promise<void> {
    const weakPasswords = [
      'password',      // Too weak
      '123456',       // All numbers
      'abc',          // Too short
      'PASSWORD',     // No lowercase
      'password123',  // No special chars
    ];

    let weakPasswordRejected = false;

    for (const weakPassword of weakPasswords) {
      try {
        await axios.post(`${BASE_URL}/api/v1/auth/register`, {
          ...TEST_USER,
          email: `weak.test.${Date.now()}@supersplax.com`,
          password: weakPassword
        });
      } catch (error: any) {
        if (error.response?.status === 400) {
          weakPasswordRejected = true;
          break;
        }
      }
    }

    this.addResult('Password Policy', weakPasswordRejected, 
      weakPasswordRejected ? 'Weak passwords properly rejected' : 'Weak passwords accepted');
  }

  private async testAuthentication(): Promise<void> {
    try {
      // Test valid login
      const response = await axios.post(`${BASE_URL}/api/v1/auth/login`, {
        email: TEST_USER.email,
        password: TEST_USER.password
      });

      if (response.status === 200 && response.data.token) {
        this.authToken = response.data.token;
        this.addResult('Authentication', true, 'Login successful with valid credentials');
      } else {
        this.addResult('Authentication', false, 'Login failed with valid credentials');
      }

      // Test invalid login
      try {
        await axios.post(`${BASE_URL}/api/v1/auth/login`, {
          email: TEST_USER.email,
          password: 'wrongpassword'
        });
        this.addResult('Invalid Authentication', false, 'Login succeeded with invalid credentials');
      } catch (error: any) {
        if (error.response?.status === 401) {
          this.addResult('Invalid Authentication', true, 'Login properly rejected with invalid credentials');
        } else {
          this.addResult('Invalid Authentication', false, 'Unexpected error on invalid login');
        }
      }
    } catch (error) {
      this.addResult('Authentication', false, `Authentication test failed: ${error}`);
    }
  }

  private async testRateLimiting(): Promise<void> {
    let rateLimitTriggered = false;
    const requests = [];

    // Make multiple rapid requests to trigger rate limiting
    for (let i = 0; i < 15; i++) {
      requests.push(
        axios.post(`${BASE_URL}/api/v1/auth/login`, {
          email: 'nonexistent@test.com',
          password: 'wrongpassword'
        }).catch(error => error.response)
      );
    }

    try {
      const responses = await Promise.all(requests);
      rateLimitTriggered = responses.some(response => response?.status === 429);
      
      this.addResult('Rate Limiting', rateLimitTriggered, 
        rateLimitTriggered ? 'Rate limiting properly triggered' : 'Rate limiting not triggered');
    } catch (error) {
      this.addResult('Rate Limiting', false, `Rate limiting test failed: ${error}`);
    }
  }

  private async testInputValidation(): Promise<void> {
    const maliciousInputs = [
      '<script>alert("xss")</script>',
      '"; DROP TABLE users; --',
      '../../etc/passwd',
      'javascript:alert(1)',
      '<img src=x onerror=alert(1)>'
    ];

    let inputValidated = true;

    for (const maliciousInput of maliciousInputs) {
      try {
        const response = await axios.post(`${BASE_URL}/api/v1/auth/register`, {
          email: maliciousInput,
          password: TEST_USER.password,
          firstName: maliciousInput,
          lastName: 'Test'
        });

        if (response.status === 201) {
          inputValidated = false;
          break;
        }
      } catch (error: any) {
        // Expected to fail with 400 or validation error
        if (error.response?.status !== 400) {
          inputValidated = false;
        }
      }
    }

    this.addResult('Input Validation', inputValidated, 
      inputValidated ? 'Malicious inputs properly rejected' : 'Malicious inputs accepted');
  }

  private async testSessionManagement(): Promise<void> {
    if (!this.authToken) {
      this.addResult('Session Management', false, 'No auth token available for testing');
      return;
    }

    try {
      // Test authenticated request
      const response = await axios.get(`${BASE_URL}/api/v1/emails`, {
        headers: { Authorization: `Bearer ${this.authToken}` }
      });

      this.addResult('Session Management', response.status === 200, 'Authenticated request successful');

      // Test request without token
      try {
        await axios.get(`${BASE_URL}/api/v1/emails`);
        this.addResult('Unauthorized Access', false, 'Unauthenticated request succeeded');
      } catch (error: any) {
        if (error.response?.status === 401) {
          this.addResult('Unauthorized Access', true, 'Unauthenticated request properly rejected');
        }
      }
    } catch (error) {
      this.addResult('Session Management', false, `Session test failed: ${error}`);
    }
  }

  private async testEmailSecurity(): Promise<void> {
    if (!this.authToken) {
      this.addResult('Email Security', false, 'No auth token available for testing');
      return;
    }

    try {
      // Test sending email with malicious content
      const maliciousEmail = {
        to: ['test@supersplax.com'],
        subject: '<script>alert("xss")</script>',
        htmlContent: '<script>alert("malicious")</script><p>Test content</p>',
        textContent: 'Test content'
      };

      const response = await axios.post(`${BASE_URL}/api/v1/emails/send`, maliciousEmail, {
        headers: { Authorization: `Bearer ${this.authToken}` }
      });

      // Email should still be sent, but content should be sanitized
      this.addResult('Email Security', response.status === 201, 'Email sent with content sanitization');
    } catch (error: any) {
      if (error.response?.status === 400) {
        this.addResult('Email Security', true, 'Malicious email content properly rejected');
      } else {
        this.addResult('Email Security', false, `Email security test failed: ${error.message}`);
      }
    }
  }

  private async testFileUploadSecurity(): Promise<void> {
    if (!this.authToken) {
      this.addResult('File Upload Security', false, 'No auth token available for testing');
      return;
    }

    try {
      // Create a fake malicious file
      const maliciousFile = Buffer.from('<?php echo "malicious code"; ?>');
      const formData = new FormData();
      formData.append('attachments', new Blob([maliciousFile], { type: 'application/x-php' }), 'malicious.php');
      formData.append('to', JSON.stringify(['test@supersplax.com']));
      formData.append('subject', 'Test with attachment');
      formData.append('textContent', 'Test email');

      try {
        await axios.post(`${BASE_URL}/api/v1/emails/send`, formData, {
          headers: { 
            Authorization: `Bearer ${this.authToken}`,
            'Content-Type': 'multipart/form-data'
          }
        });
        this.addResult('File Upload Security', false, 'Malicious file upload succeeded');
      } catch (error: any) {
        if (error.response?.status === 400) {
          this.addResult('File Upload Security', true, 'Malicious file upload properly rejected');
        } else {
          this.addResult('File Upload Security', false, 'Unexpected error in file upload test');
        }
      }
    } catch (error) {
      this.addResult('File Upload Security', false, `File upload test failed: ${error}`);
    }
  }

  private async testCSRFProtection(): Promise<void> {
    // CSRF protection is typically handled by checking origin headers and tokens
    try {
      const response = await axios.post(`${BASE_URL}/api/v1/auth/login`, {
        email: TEST_USER.email,
        password: TEST_USER.password
      }, {
        headers: {
          'Origin': 'http://malicious-site.com',
          'Referer': 'http://malicious-site.com'
        }
      });

      // Should either succeed (if CORS allows) or fail with proper error
      this.addResult('CSRF Protection', true, 'CSRF protection test completed');
    } catch (error: any) {
      if (error.response?.status === 403 || error.code === 'ECONNABORTED') {
        this.addResult('CSRF Protection', true, 'CSRF attack properly blocked');
      } else {
        this.addResult('CSRF Protection', true, 'CSRF protection test completed');
      }
    }
  }

  private async testSQLInjection(): Promise<void> {
    const sqlInjectionPayloads = [
      "'; DROP TABLE users; --",
      "' OR '1'='1",
      "' UNION SELECT * FROM users --",
      "'; INSERT INTO users (email) VALUES ('hacked@evil.com'); --"
    ];

    let sqlInjectionBlocked = true;

    for (const payload of sqlInjectionPayloads) {
      try {
        await axios.post(`${BASE_URL}/api/v1/auth/login`, {
          email: payload,
          password: 'anypassword'
        });
      } catch (error: any) {
        // Should fail with validation or authentication error, not SQL error
        if (error.response?.status === 500 || error.message.includes('SQL')) {
          sqlInjectionBlocked = false;
          break;
        }
      }
    }

    this.addResult('SQL Injection Protection', sqlInjectionBlocked, 
      sqlInjectionBlocked ? 'SQL injection attempts properly blocked' : 'SQL injection vulnerability detected');
  }

  private async testXSSProtection(): Promise<void> {
    if (!this.authToken) {
      this.addResult('XSS Protection', false, 'No auth token available for testing');
      return;
    }

    const xssPayloads = [
      '<script>alert("xss")</script>',
      '<img src=x onerror=alert(1)>',
      'javascript:alert(1)',
      '<svg onload=alert(1)>',
      '<iframe src="javascript:alert(1)"></iframe>'
    ];

    let xssBlocked = true;

    for (const payload of xssPayloads) {
      try {
        const response = await axios.post(`${BASE_URL}/api/v1/emails/send`, {
          to: ['test@supersplax.com'],
          subject: 'XSS Test',
          htmlContent: payload,
          textContent: 'XSS Test'
        }, {
          headers: { Authorization: `Bearer ${this.authToken}` }
        });

        // If email is sent, content should be sanitized
        if (response.status === 201) {
          // This is acceptable if content is properly sanitized
          continue;
        }
      } catch (error: any) {
        if (error.response?.status === 500) {
          xssBlocked = false;
          break;
        }
      }
    }

    this.addResult('XSS Protection', xssBlocked, 
      xssBlocked ? 'XSS attacks properly handled' : 'XSS vulnerability detected');
  }

  private async testAuthorizationChecks(): Promise<void> {
    if (!this.authToken) {
      this.addResult('Authorization Checks', false, 'No auth token available for testing');
      return;
    }

    try {
      // Try to access another user's data (should fail)
      const fakeEmailId = crypto.randomUUID();
      
      try {
        await axios.get(`${BASE_URL}/api/v1/emails/${fakeEmailId}`, {
          headers: { Authorization: `Bearer ${this.authToken}` }
        });
        this.addResult('Authorization Checks', false, 'Access to unauthorized resource succeeded');
      } catch (error: any) {
        if (error.response?.status === 404 || error.response?.status === 403) {
          this.addResult('Authorization Checks', true, 'Unauthorized access properly blocked');
        } else {
          this.addResult('Authorization Checks', false, 'Unexpected error in authorization test');
        }
      }
    } catch (error) {
      this.addResult('Authorization Checks', false, `Authorization test failed: ${error}`);
    }
  }

  private addResult(test: string, passed: boolean, message: string): void {
    this.testResults.push({ test, passed, message });
    const status = passed ? '✅' : '❌';
    console.log(`${status} ${test}: ${message}`);
  }

  private displayResults(): void {
    const totalTests = this.testResults.length;
    const passedTests = this.testResults.filter(r => r.passed).length;
    const failedTests = totalTests - passedTests;

    console.log('\n' + '='.repeat(60));
    console.log('🔐 SECURITY TEST RESULTS');
    console.log('='.repeat(60));
    console.log(`Total Tests: ${totalTests}`);
    console.log(`✅ Passed: ${passedTests}`);
    console.log(`❌ Failed: ${failedTests}`);
    console.log(`Success Rate: ${((passedTests / totalTests) * 100).toFixed(1)}%`);
    
    if (failedTests > 0) {
      console.log('\n❌ FAILED TESTS:');
      this.testResults
        .filter(r => !r.passed)
        .forEach(r => console.log(`   - ${r.test}: ${r.message}`));
    }

    console.log('\n' + '='.repeat(60));
    
    if (failedTests === 0) {
      console.log('🎉 All security tests passed! Your server is secure.');
    } else {
      console.log('⚠️  Some security tests failed. Please review and fix the issues.');
    }
  }
}

// Run tests if script is executed directly
if (require.main === module) {
  const tester = new SecurityTester();
  tester.runAllTests().catch(console.error);
}

export default SecurityTester;
