import nodemailer from 'nodemailer';
import { readdir, readFile } from 'fs/promises';
import { join } from 'path';
import { homedir } from 'os';

// SMTP configuration for local Postfix server
const transporter = nodemailer.createTransport({
  sendmail: true,
  newline: 'unix',
  path: '/usr/sbin/sendmail',
} as any);

export interface EmailMessage {
  id: string;
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  body: string;
  html?: string;
  receivedAt: string;
  isRead: boolean;
  attachments?: any[];
  folder: 'inbox' | 'sent' | 'draft' | 'trash';
}

export class EmailService {
  private maildirPath: string;

  constructor() {
    this.maildirPath = join(homedir(), 'Maildir');
  }

  /**
   * Send an email via SMTP
   */
  async sendEmail(options: {
    from: string;
    to: string | string[];
    cc?: string | string[];
    bcc?: string | string[];
    subject: string;
    text?: string;
    html?: string;
    attachments?: any[];
  }): Promise<{ success: boolean; messageId?: string; error?: string }> {
    try {
      // Ensure sender is from supersplax.com domain
      if (!options.from.endsWith('@supersplax.com')) {
        throw new Error('Only @supersplax.com email addresses are allowed');
      }

      const mailOptions = {
        from: options.from,
        to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
        cc: options.cc ? (Array.isArray(options.cc) ? options.cc.join(', ') : options.cc) : undefined,
        bcc: options.bcc ? (Array.isArray(options.bcc) ? options.bcc.join(', ') : options.bcc) : undefined,
        subject: options.subject,
        text: options.text,
        html: options.html,
        attachments: options.attachments || []
      };

      const info = await transporter.sendMail(mailOptions);
      
      console.log('Email sent successfully:', info.messageId);
      return {
        success: true,
        messageId: info.messageId
      };
    } catch (error) {
      console.error('Failed to send email:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Read emails from Maildir
   */
  async getEmails(folder: 'new' | 'cur' = 'new'): Promise<EmailMessage[]> {
    try {
      const folderPath = join(this.maildirPath, folder);
      const files = await readdir(folderPath);
      
      const emails: EmailMessage[] = [];
      
      for (const file of files) {
        if (file.startsWith('.')) continue; // Skip hidden files
        
        try {
          const filePath = join(folderPath, file);
          const content = await readFile(filePath, 'utf-8');
          
          const email = this.parseEmail(content, file);
          emails.push(email);
        } catch (error) {
          console.error(`Failed to read email file ${file}:`, error);
        }
      }
      
      // Sort by received date (newest first)
      emails.sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
      
      return emails;
    } catch (error) {
      console.error('Failed to read emails from Maildir:', error);
      return [];
    }
  }

  /**
   * Parse raw email content into EmailMessage format
   */
  private parseEmail(content: string, filename: string): EmailMessage {
    const lines = content.split('\n');
    const headers: Record<string, string> = {};
    let bodyStartIndex = 0;
    
    // Parse headers
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim() === '') {
        bodyStartIndex = i + 1;
        break;
      }
      
      const colonIndex = line.indexOf(':');
      if (colonIndex > 0) {
        const key = line.substring(0, colonIndex).toLowerCase();
        const value = line.substring(colonIndex + 1).trim();
        headers[key] = value;
      }
    }
    
    // Extract body
    const body = lines.slice(bodyStartIndex).join('\n').trim();
    
    // Parse received date
    let receivedAt = new Date().toISOString();
    if (headers['date']) {
      try {
        receivedAt = new Date(headers['date']).toISOString();
      } catch (error) {
        console.warn('Failed to parse date:', headers['date']);
      }
    }
    
    return {
      id: filename,
      from: headers['from'] || 'unknown@supersplax.com',
      to: [headers['to'] || 'unknown@supersplax.com'],
      subject: headers['subject'] || '(No Subject)',
      body: body,
      receivedAt: receivedAt,
      isRead: false, // New emails are unread
      folder: 'inbox'
    };
  }

  /**
   * Test SMTP connection
   */
  async testConnection(): Promise<{ success: boolean; error?: string }> {
    try {
      await transporter.verify();
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Connection failed'
      };
    }
  }

  /**
   * Get mail server status
   */
  async getServerStatus() {
    const connectionTest = await this.testConnection();
    const emails = await this.getEmails();
    
    return {
      smtp: {
        connected: connectionTest.success,
        host: 'localhost',
        port: 25,
        domain: 'supersplax.com'
      },
      maildir: {
        path: this.maildirPath,
        emailCount: emails.length
      },
      lastUpdated: new Date().toISOString()
    };
  }
}

export const emailService = new EmailService();
