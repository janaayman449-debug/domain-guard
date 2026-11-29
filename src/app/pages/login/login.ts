import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class LoginPageComponent {
  email = '';
  password = '';
  remember = true;
  showPw = signal(false);
  loading = signal(false);
  submitted = signal(false);

  constructor(private auth: AuthService) {}

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (!this.email || !this.password) return;
    this.loading.set(true);
    try {
      await this.auth.login(this.email, this.password, this.remember);
    } finally {
      this.loading.set(false);
    }
  }
}
