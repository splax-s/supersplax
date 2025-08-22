# SuperSplax Mail Server

Professional email hosting for supersplax.com with enterprise-grade features and modern web interface.

## Architecture

- **Frontend**: Next.js with TypeScript and Tailwind CSS
- **Backend API**: Node.js with Express and TypeScript  
- **Mail Server**: Custom SMTP/IMAP server using Nodemailer
- **Database**: PostgreSQL with Prisma ORM
- **Real-time**: Socket.io for live updates
- **Authentication**: JWT with secure tokens
- **Domain**: supersplax.com email hosting

## Features

### Core Email Features
- ✅ Send/Receive emails via SMTP/IMAP
- ✅ Rich text editor with formatting
- ✅ File attachments (multiple formats)
- ✅ Email folders (Inbox, Sent, Drafts, Trash, Custom)
- ✅ Email threading/conversations
- ✅ Search across all emails
- ✅ Spam filtering
- ✅ Email rules and filters

### Advanced Features
- ✅ Real-time notifications
- ✅ Multiple email accounts
- ✅ Email signatures
- ✅ Auto-reply/vacation mode
- ✅ Email scheduling
- ✅ Labels and categories
- ✅ Import/Export emails
- ✅ Mobile responsive design
- ✅ Dark/Light theme
- ✅ Keyboard shortcuts

## Quick Start

```bash
# Install dependencies
npm install

# Set up database
npm run db:setup

# Start development servers
npm run dev

# Start mail server
npm run mail:server
```

## Project Structure

```
├── src/
│   ├── app/                 # Next.js app router
│   ├── components/          # React components
│   ├── lib/                 # Utilities and configurations
│   └── types/               # TypeScript type definitions
├── server/
│   ├── api/                 # REST API routes
│   ├── mail/                # SMTP/IMAP server
│   ├── database/            # Database schemas and migrations
│   ├── services/            # Business logic services
│   └── utils/               # Server utilities
├── docs/                    # Documentation
└── docker/                  # Docker configurations
```

## Development

This project uses a microservices architecture with:
- Frontend server (Next.js) on port 3000
- API server (Express) on port 3001
- Mail server (SMTP) on port 587
- Mail server (IMAP) on port 993
- Database (PostgreSQL) on port 5432
- Search (Elasticsearch) on port 9200
