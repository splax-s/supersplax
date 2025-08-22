#!/bin/bash

echo "🚀 Setting up SuperSplax Mail Server..."

# Copy configuration files
echo "📝 Installing Postfix configuration..."
sudo cp /Users/splax/Documents/code/personal/mail/postfix-config.cf /etc/postfix/main.cf

echo "📝 Installing virtual aliases..."
sudo cp /Users/splax/Documents/code/personal/mail/virtual-aliases /etc/postfix/virtual

# Build the virtual alias database
echo "🔨 Building virtual alias database..."
sudo postmap /etc/postfix/virtual

# Create mail directories
echo "📁 Creating mail directories..."
mkdir -p ~/Maildir/{new,cur,tmp}

# Start Postfix
echo "🔄 Starting Postfix..."
sudo postfix start

# Check status
echo "✅ Checking Postfix status..."
sudo postfix status

echo "📧 SuperSplax Mail Server setup complete!"
echo ""
echo "✉️  Your mail server is now configured for:"
echo "   - Domain: supersplax.com"
echo "   - Admin: admin@supersplax.com"
echo "   - Local delivery to: ~/Maildir/"
echo ""
echo "🧪 Test with:"
echo "   echo 'Hello SuperSplax!' | mail -s 'Test' admin@supersplax.com"
echo ""
echo "📋 Check logs with:"
echo "   tail -f /var/log/mail.log"
