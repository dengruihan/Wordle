const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.qq.com",
  port: parseInt(process.env.SMTP_PORT || "465"),
  secure: true,
  auth: {
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || ""
  }
});

async function sendResetEmail(toEmail, resetLink) {
  if (!process.env.SMTP_USER) {
    console.log("[Mailer] SMTP not configured. Reset link:", resetLink);
    return { success: true, link: resetLink };
  }

  const mailOptions = {
    from: `"Wordle" <${process.env.SMTP_USER}>`,
    to: toEmail,
    subject: "Password Reset - Wordle",
    html: `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto">
        <h2 style="color:#6aaa64">Wordle - Password Reset</h2>
        <p>You requested a password reset. Click the link below to set a new password:</p>
        <a href="${resetLink}" style="display:inline-block;padding:12px 24px;background:#6aaa64;color:#fff;text-decoration:none;border-radius:8px;font-weight:700;margin:16px 0">Reset Password</a>
        <p style="color:#666;font-size:13px">This link expires in 30 minutes. If you didn't request this, please ignore this email.</p>
      </div>
    `
  };

  try {
    await transporter.sendMail(mailOptions);
    return { success: true };
  } catch (err) {
    console.error("[Mailer] Send failed:", err.message);
    return { success: false, error: err.message };
  }
}

module.exports = { sendResetEmail };
