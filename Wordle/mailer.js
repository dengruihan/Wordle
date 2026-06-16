const nodemailer = require("nodemailer");

const smtpConfig = {
  host: process.env.SMTP_HOST || "smtp.qq.com",
  port: parseInt(process.env.SMTP_PORT || "465"),
  secure: parseInt(process.env.SMTP_PORT || "465") === 465,
  auth: {
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    method: 'LOGIN'
  }
};

console.log("[Mailer] SMTP Config:");
console.log("  host:", smtpConfig.host);
console.log("  port:", smtpConfig.port);
console.log("  secure:", smtpConfig.secure);
console.log("  user:", smtpConfig.auth.user);
console.log("  pass:", smtpConfig.auth.pass ? smtpConfig.auth.pass.substring(0, 2) + "***" : "(empty)");

const transporter = nodemailer.createTransport(smtpConfig);

transporter.verify((err, success) => {
  if (err) {
    console.error("[Mailer] SMTP verify FAILED:");
    console.error("  code:", err.code);
    console.error("  command:", err.command);
    console.error("  response:", err.response);
    console.error("  responseCode:", err.responseCode);
    console.error("  message:", err.message);
  } else {
    console.log("[Mailer] SMTP connection verified OK");
  }
});

async function sendResetEmail(toEmail, resetLink) {
  if (!process.env.SMTP_USER) {
    console.log("[Mailer] SMTP not configured. Reset link:", resetLink);
    return { success: true, link: resetLink };
  }

  const mailOptions = {
    from: `"英语词汇学习" <${process.env.SMTP_USER}>`,
    to: toEmail,
    subject: "密码重置 - 英语词汇学习",
    html: `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto">
        <h2 style="color:#c9a96e">英语词汇学习 - 密码重置</h2>
        <p>你申请了重置密码。请点击下方链接设置新密码：</p>
        <a href="${resetLink}" style="display:inline-block;padding:12px 24px;background:#c9a96e;color:#fff;text-decoration:none;border-radius:8px;font-weight:700;margin:16px 0">重置密码</a>
        <p style="color:#666;font-size:13px">此链接 30 分钟内有效。如非本人操作，请忽略此邮件。</p>
      </div>
    `
  };

  console.log("[Mailer] Sending email:");
  console.log("  from:", mailOptions.from);
  console.log("  to:", mailOptions.to);

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log("[Mailer] Sent OK, messageId:", info.messageId);
    return { success: true };
  } catch (err) {
    console.error("[Mailer] Send FAILED:");
    console.error("  code:", err.code);
    console.error("  command:", err.command);
    console.error("  response:", err.response);
    console.error("  responseCode:", err.responseCode);
    console.error("  message:", err.message);
    return { success: false, error: err.message };
  }
}

module.exports = { sendResetEmail };
