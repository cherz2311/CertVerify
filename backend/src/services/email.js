import nodemailer from 'nodemailer';

let transporter;

export function getTransporter() {
  if (transporter) return transporter;
  
  console.log('🔍 Email configuration check:');
  console.log('EMAIL_USER:', process.env.EMAIL_USER ? 'SET' : 'NOT SET');
  console.log('EMAIL_PASS:', process.env.EMAIL_PASS ? 'SET' : 'NOT SET');
  console.log('NODE_ENV:', process.env.NODE_ENV);
  
  // Try to use Gmail SMTP for actual email sending
  const smtpConfig = {
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  };

  // For development, use Gmail SMTP
  if (process.env.NODE_ENV === 'development') {
    console.log('📧 Using Gmail SMTP for email sending');
    transporter = nodemailer.createTransport(smtpConfig);
    return transporter;
  }
  
  // For production, use real SMTP
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  
  if (!host || !user || !pass) {
    console.warn('⚠️ Email configuration missing. Using console logging instead.');
    transporter = {
      sendMail: async (mailOptions) => {
        console.log('📧 EMAIL WOULD BE SENT:');
        console.log('From:', mailOptions.from);
        console.log('To:', mailOptions.to);
        console.log('Subject:', mailOptions.subject);
        console.log('HTML Content:', mailOptions.html);
        console.log('---');
        return { messageId: 'test-' + Date.now() };
      }
    };
    return transporter;
  }
  
  transporter = nodemailer.createTransport({ 
    host, 
    port, 
    secure: port === 465, 
    auth: { user, pass } 
  });
  return transporter;
}

export async function sendCertificateEmail(toEmail, subject, html) {
  try {
    const from = process.env.EMAIL_FROM || 'CertVerify System <nashtychitti@gmail.com>';
    const tx = await getTransporter().sendMail({ from, to: toEmail, subject, html });
    console.log('✅ Email sent successfully:', tx.messageId);
    return tx;
  } catch (error) {
    console.error('❌ Email sending failed:', error.message);
    console.error('Full error:', error);
    throw error;
  }
}

export async function sendPasswordResetEmail(toEmail, resetUrl, recipientName) {
  const subject = '🔐 Reset your CertVerify password';
  const safeName = recipientName ? recipientName : 'there';
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <h2 style="color: #333;">Password reset request</h2>
      <p>Hi ${safeName},</p>
      <p>We received a request to reset the password on your CertVerify account.
         Click the button below to set a new password. This link will expire in <strong>1 hour</strong>.</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${resetUrl}" style="background: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
          Reset password
        </a>
      </div>
      <p style="color: #6b7280; font-size: 13px;">
        If the button doesn't work, paste this link into your browser:<br>
        <span style="word-break: break-all;">${resetUrl}</span>
      </p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;">
      <p style="color: #6b7280; font-size: 12px;">
        Didn't request this? You can safely ignore this email — your password won't change unless you click the link above.
      </p>
    </div>
  `;
  return sendCertificateEmail(toEmail, subject, html);
}