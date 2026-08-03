import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly resend: Resend | null;
  private readonly from: string;
  private readonly appUrl: string;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('RESEND_API_KEY');
    this.from = this.configService.get<string>(
      'EMAIL_FROM',
      'CMS <onboarding@resend.dev>',
    );
    this.appUrl = this.configService.get<string>(
      'APP_URL',
      'http://localhost:3000',
    );
    this.resend = apiKey ? new Resend(apiKey) : null;

    if (!this.resend) {
      this.logger.warn(
        'RESEND_API_KEY is not set — password reset emails will be logged only',
      );
    }
  }

  async sendPasswordReset(email: string, resetToken: string): Promise<void> {
    const resetUrl = `${this.appUrl}/auth/reset-password?token=${encodeURIComponent(resetToken)}`;
    const subject = 'Password reset';
    const text = [
      'You requested a password reset for your CMS account.',
      '',
      `Reset link: ${resetUrl}`,
      '',
      'If you did not request this, ignore this email.',
    ].join('\n');

    if (!this.resend) {
      this.logger.warn(
        `DEV password reset for ${email}: token=${resetToken} url=${resetUrl}`,
      );
      return;
    }

    const { error } = await this.resend.emails.send({
      from: this.from,
      to: email,
      subject,
      text,
    });

    if (error) {
      this.logger.error(`Failed to send reset email to ${email}: ${error.message}`);
      throw error;
    }
  }
}
