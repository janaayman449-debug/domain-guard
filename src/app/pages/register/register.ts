import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './register.html',
  styleUrl: './register.css'
})
export class RegisterPageComponent {
  name = '';
  workspaceName = '';
  email = '';
  companyEmail = '';
  password = '';
  showPw = signal(false);
  loading = signal(false);
  submitted = signal(false);

  constructor(private auth: AuthService) {}

  validEmail(): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email);
  }

  validPassword(): boolean {
    return this.password.length >= 8 && /[A-Za-z]/.test(this.password) && /[0-9]/.test(this.password);
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (!this.name.trim() || !this.workspaceName.trim() || !this.validEmail() || !this.validPassword()) return;
    this.loading.set(true);
    try {
      await this.auth.register({
        name: this.name,
        workspaceName: this.workspaceName,
        email: this.email,
        companyEmail: this.companyEmail || undefined,
        password: this.password,
      });
    } finally {
      this.loading.set(false);
    }
  }
}
