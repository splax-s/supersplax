// Test script to send an email via our API
const fetch = require('node-fetch');

async function sendTestEmail() {
  try {
    const response = await fetch('http://localhost:3001/api/emails/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'test@supersplax.com',
        to: 'admin@supersplax.com',
        subject: 'Test Email from SuperSplax API',
        text: 'This is a test email sent through our SuperSplax Mail API server!',
        html: '<p>This is a <strong>test email</strong> sent through our <em>SuperSplax Mail API</em> server!</p>'
      })
    });

    const result = await response.json();
    console.log('Email send result:', result);
  } catch (error) {
    console.error('Failed to send email:', error);
  }
}

sendTestEmail();
