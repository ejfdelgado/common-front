import { Injectable, computed, signal } from '@angular/core';
import {
  Auth,
  GoogleAuthProvider,
  User,
  authState,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  UserCredential,
  sendPasswordResetEmail,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  ConfirmationResult,
} from '@angular/fire/auth';
import { getAuth } from 'firebase/auth';
import { BehaviorSubject, firstValueFrom, from, Observable, Subscription } from 'rxjs';
import { UINotificationSrv } from './uinotifications.service';
import { HttpClient } from '@angular/common/http';
import { environment } from 'environments/environment';
import { ApiResponse } from 'types/file';
import { MatDialog } from '@angular/material/dialog';
import { LoginOptions, LoginOptionsData } from '@components/login-options/login-options';
import { IndicatorService } from './indicator.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly _user = signal<User | null>(null);
  private readonly _token = signal<string | null>(null);
  private readonly _roles = signal<string[]>([]);
  readonly isLoggedIn = computed(() => !!this._user());

  private authSub?: Subscription;

  static userStatic: User | null = null;
  private authStateSubject = new BehaviorSubject<User | null>(null);

  readonly authState$: Observable<User | null> = this.authStateSubject.asObservable();

  confirmationResult: ConfirmationResult | null = null;
  recaptchaWidget: RecaptchaVerifier | null = null;

  constructor(
    private auth: Auth,
    private notifSrv: UINotificationSrv,
    private http: HttpClient,
    private dialog: MatDialog,
    private indicatorSrv: IndicatorService,
  ) {
    this.authSub = authState(this.auth).subscribe(async (user) => {
      getAuth(); //Without this line, firestore frontend operations did not include token
      this._user.set(user);

      this.authStateSubject.next(user);
      AuthService.userStatic = user;

      if (user) {
        // Force a refresh to get the latest custom claims from the server
        const forceRefresh = true;
        const token = await user.getIdToken(forceRefresh);
        this._token.set(token);
        // Get roles
        const rolesResPromise = firstValueFrom(
          this.http.get<ApiResponse>(environment.apiUrl + 'admin/user/myroles'),
        );
        rolesResPromise
          .then((data: ApiResponse) => {
            if (data.success) {
              const roles = data.data;
              this._roles.set(Object.keys(roles));
            }
          })
          .catch((err) => {});
      } else {
        this._token.set(null);
        this._roles.set([]);
      }
    });
  }

  /** 🔐 Public signals */
  readonly user = computed(() => this._user());
  readonly token = computed(() => this._token());
  readonly roles = computed(() => this._roles());
  readonly isAuthenticated = computed(() => !!this._user());

  hasARole(r: string[]) {
    const roles = this._roles();
    return roles.find((el) => r.indexOf(el) >= 0) != undefined;
  }

  /**
   * The token to send to the backend, or null without a session. It lasts one hour, and Firebase
   * renews it only when it has expired. Rejects if it can't be renewed.
   */
  async getValidToken(): Promise<string | null> {
    const user = this._user();
    if (!user || !this._token()) {
      return null;
    }
    const token = await user.getIdToken();
    // The session may have changed while it was renewed
    if (this._user() === user) {
      this._token.set(token);
    }
    return token;
  }

  async waitForToken() {
    return new Promise<boolean>((resolve) => {
      let resolved = false;
      const interval = setInterval(() => {
        if (this.token()) {
          resolved = true;
          clearInterval(interval);
          clearTimeout(timeout);
          resolve(true);
        }
      }, 500);
      const timeout = setTimeout(() => {
        if (!resolved) {
          resolve(false);
        }
        clearInterval(interval);
        clearTimeout(timeout);
      }, 5000);
    });
  }

  async login() {
    const data: LoginOptionsData = {};
    this.dialog.open(LoginOptions, {
      width: '400px',
      disableClose: true,
      data,
      panelClass: 'custom-emoji-picker',
    });
  }

  /**
   * Like login(), but resolves once the outcome is known: true when the user
   * is signed in and the token the AuthInterceptor sends is ready, false if
   * they cancelled or the login failed.
   */
  async loginAndWait(): Promise<boolean> {
    if (this.token()) {
      return true;
    }
    // waitForPopup keeps the dialog open until the Google popup finishes,
    // so a dismissed popup reports false instead of hanging.
    const data: LoginOptionsData = { waitForPopup: true };
    const dialogRef = this.dialog.open(LoginOptions, {
      width: '400px',
      disableClose: true,
      data,
      panelClass: 'custom-emoji-picker',
    });
    const loggedIn = (await firstValueFrom(dialogRef.afterClosed())) === true;
    if (!loggedIn) {
      return false;
    }
    // The user is set right away, but the token arrives after a refresh.
    return this.waitForLogin();
  }

  // Resolves true once the token is ready, or false after timeoutMs.
  private waitForLogin(timeoutMs = 15 * 1000): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      if (this.token()) {
        resolve(true);
        return;
      }
      const interval = setInterval(() => {
        if (this.token()) {
          clearInterval(interval);
          clearTimeout(timeout);
          resolve(true);
        }
      }, 300);
      const timeout = setTimeout(() => {
        clearInterval(interval);
        resolve(false);
      }, timeoutMs);
    });
  }

  /** 🔑 Google login */
  loginWithGoogle(): Promise<void> {
    const provider = new GoogleAuthProvider();
    return signInWithPopup(this.auth, provider).then(() => {});
  }

  /** 📧 Email login */
  loginWithEmail(email: string, password: string): Promise<UserCredential> {
    const promise = this.indicatorSrv.start();
    try {
      return signInWithEmailAndPassword(this.auth, email, password);
    } finally {
      promise.done();
    }
  }

  /** ✍️ Email signup */
  registerWithEmail(email: string, password: string): Promise<UserCredential> {
    const promise = this.indicatorSrv.start();
    try {
      return createUserWithEmailAndPassword(this.auth, email, password);
    } finally {
      promise.done();
    }
  }

  async resetPassword(email: string) {
    return sendPasswordResetEmail(this.auth, email);
  }

  async createRecaptcha(): Promise<RecaptchaVerifier> {
    if (this.recaptchaWidget) {
      try {
        this.recaptchaWidget.clear();
      } catch (err) {}
    }
    const promise2 = this.indicatorSrv.start();
    const promise = new Promise<RecaptchaVerifier>(async (resolve, reject) => {
      this.recaptchaWidget = new RecaptchaVerifier(this.auth, 'recaptcha-container', {
        size: 'normal', //invisible normal
        callback: (response: any) => {
          if (this.recaptchaWidget) {
            resolve(this.recaptchaWidget);
          }
        },
      });
      await this.recaptchaWidget.render();
      promise2.done();
      setTimeout(() => {
        reject(new Error('reCAPTCHA timeout'));
      }, 2 * 60000);
    });

    return promise;
  }

  async signInWithPhoneNumber(phoneNumber: string, appVerifier: RecaptchaVerifier) {
    this.confirmationResult = await signInWithPhoneNumber(this.auth, phoneNumber, appVerifier);
  }

  async verifyCode(code: string) {
    if (!this.confirmationResult) {
      throw new Error('No pending SMS verification. Please request a code first.');
    }
    return this.confirmationResult.confirm(code);
  }

  /** 🚪 Logout */
  logout(): Promise<void> {
    return signOut(this.auth);
  }

  ngOnDestroy() {
    this.authSub?.unsubscribe();
  }

  async askForOfflineGrantScope(scopes: string[]) {
    const currentUrl = window.location.href;
    const body = {
      currentUrl,
      scopes,
    };
    const res = await firstValueFrom(
      this.http.post<ApiResponse>(environment.apiUrl + 'admin/user/calendar/allow', body),
    );
    window.location.href = res.data.url;
  }

  async isUserOwner(): Promise<boolean> {
    const queryParams = {
      collection: '',
      id: '',
    };
    const currentQueryParams = new URLSearchParams(location.hash.split('#')[1]);
    queryParams.collection = currentQueryParams.get('col') ?? 'room-public';
    queryParams.id = currentQueryParams.get('id') ?? '';
    if (queryParams.id == '') {
      return false;
    }
    const queryString = new URLSearchParams(queryParams).toString();
    const read: any = await firstValueFrom(
      this.http.get(environment.apiUrl + `admin/user/shared_with_me?${queryString}`, {
        responseType: 'json',
      }),
    );
    if (read.success && read.data) {
      return true;
    }
    return false;
  }
}
