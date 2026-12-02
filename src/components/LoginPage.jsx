import { useEffect, useState } from 'react';
import {
  GOOGLE_AUTH_ENABLED,
  IS_DEMO,
  getGoogleAuthStartUrl,
  loginUser,
  requestForgotOtp,
  requestSignupOtp,
  resendForgotOtp,
  resendSignupOtp,
  verifyForgotOtp,
  verifySignupOtp,
} from '../auth';
import { STAGE_HEIGHT, useReducedMotion, useStageScale } from '../hooks/useStageScale';
import BrandLogo from './BrandLogo';
import OtpInput from './OtpInput';
import SkyBackground from './SkyBackground';

const GLOW_STRIP_URL =
  'https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/e0e14572-12e1-4c08-b471-a21521844945.png';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY_DIGITS = ['', '', '', '', '', ''];

function EyeIcon({ visible }) {
  return visible ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.8 21.8 0 0 1 5.06-6.94" />
      <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  error,
}) {
  const [show, setShow] = useState(false);

  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-wrap">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          className={`auth-input${error ? ' has-error' : ''}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-err` : undefined}
        />
        <button
          type="button"
          className="eye-toggle"
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          onClick={() => setShow((prev) => !prev)}
        >
          <EyeIcon visible={show} />
        </button>
      </div>
      {error && (
        <span id={`${id}-err`} className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export default function LoginPage({ onNavigate, onAuthSuccess }) {
  const { scale, isMobile } = useStageScale();
  const reducedMotion = useReducedMotion();

  // Views: 'auth' | 'verify' | 'forgot' | 'reset'
  const [view, setView] = useState('auth');
  const [tab, setTab] = useState('login');

  // Auth form fields (never persisted to URL or localStorage)
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [rightsAccepted, setRightsAccepted] = useState(false);

  // Forgot & reset fields
  const [forgotEmail, setForgotEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // OTP state
  const [otpDigits, setOtpDigits] = useState(EMPTY_DIGITS);
  const [otpState, setOtpState] = useState('default'); // 'default' | 'error' | 'success'
  const [otpFocusSignal, setOtpFocusSignal] = useState(0);
  const [resendSeconds, setResendSeconds] = useState(0);

  // Feedback & motion
  const [fieldErrors, setFieldErrors] = useState({});
  const [bannerError, setBannerError] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState('');
  const [neutralNotice, setNeutralNotice] = useState('');
  const [showLoginLinkOn409, setShowLoginLinkOn409] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    if (resendSeconds <= 0) return undefined;
    const timer = setTimeout(() => setResendSeconds((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  const triggerShake = () => {
    if (reducedMotion) return;
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
    });
  };

  const clearFeedback = () => {
    setFieldErrors({});
    setBannerError('');
    setBannerSuccess('');
    setShowLoginLinkOn409(false);
  };

  const switchTab = (nextTab) => {
    clearFeedback();
    setTab(nextTab);
    setView('auth');
  };

  const switchView = (nextView) => {
    clearFeedback();
    setOtpState('default');
    setView(nextView);
  };

  const validateAuthForm = () => {
    const errors = {};
    if (tab === 'signup' && !name.trim()) {
      errors.name = 'Name is required.';
    }
    if (!EMAIL_RE.test(email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (password.length < 8) {
      errors.password = 'Password must be at least 8 characters.';
    }
    if (tab === 'signup') {
      if (confirmPassword !== password) {
        errors.confirmPassword = 'Passwords do not match.';
      }
      if (!rightsAccepted) {
        errors.rights = 'Confirm footage ownership or permission to continue.';
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleAuthSubmit = async (event) => {
    event.preventDefault();
    clearFeedback();
    if (!validateAuthForm()) return;

    setLoading(true);
    try {
      if (tab === 'login') {
        const res = await loginUser({ email: email.trim(), password, remember });
        if (onAuthSuccess) onAuthSuccess(res.user);
        onNavigate('/dashboard');
      } else {
        const res = await requestSignupOtp({
          name: name.trim(),
          email: email.trim(),
          password,
        });
        setOtpDigits(EMPTY_DIGITS);
        setOtpState('default');
        setResendSeconds(res.resend_in ?? 30);
        setView('verify');
        setOtpFocusSignal((n) => n + 1);
      }
    } catch (err) {
      setBannerError(err.message || 'Authentication failed.');
      if (err.status === 409) {
        setShowLoginLinkOn409(true);
      }
      if (err.status === 401) {
        triggerShake();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifySignup = async (codeOverride) => {
    const code = codeOverride || otpDigits.join('');
    if (!/^\d{6}$/.test(code)) {
      setBannerError('Enter all 6 digits.');
      return;
    }

    clearFeedback();
    setLoading(true);
    try {
      const res = await verifySignupOtp({ email: email.trim(), otp: code });
      setOtpState('success');
      if (onAuthSuccess) onAuthSuccess(res.user);
      setTimeout(() => {
        onNavigate('/dashboard');
      }, reducedMotion ? 50 : 350);
    } catch (err) {
      const attemptsMsg =
        typeof err.attempts_left === 'number' && err.attempts_left > 0
          ? ` ${err.attempts_left} attempt${err.attempts_left === 1 ? '' : 's'} left.`
          : '';
      setBannerError(`${err.message}${attemptsMsg}`);
      if (err.status === 409) {
        setShowLoginLinkOn409(true);
      }
      setOtpState('error');
      setOtpDigits(EMPTY_DIGITS);
      setOtpFocusSignal((n) => n + 1);
      triggerShake();
    } finally {
      setLoading(false);
    }
  };

  const handleResendSignup = async () => {
    if (resendSeconds > 0 || loading) return;
    clearFeedback();
    setLoading(true);
    try {
      const res = await resendSignupOtp({ email: email.trim() });
      setResendSeconds(res.resend_in ?? 30);
      setOtpState('default');
      setOtpDigits(EMPTY_DIGITS);
      setOtpFocusSignal((n) => n + 1);
    } catch (err) {
      setBannerError(err.message || 'Could not resend code.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (event) => {
    event.preventDefault();
    clearFeedback();
    const target = forgotEmail.trim();
    if (!EMAIL_RE.test(target)) {
      setFieldErrors({ forgotEmail: 'Enter a valid email address.' });
      return;
    }

    setLoading(true);
    try {
      const res = await requestForgotOtp({ email: target });
      setNeutralNotice(
        res.message || 'If an account exists for this email, we sent a 6-digit code.'
      );
      setOtpDigits(EMPTY_DIGITS);
      setOtpState('default');
      setNewPassword('');
      setConfirmNewPassword('');
      setResendSeconds(res.resend_in ?? 30);
      setView('reset');
      setOtpFocusSignal((n) => n + 1);
    } catch (err) {
      setBannerError(err.message || "Can't reach the server, please try again");
    } finally {
      setLoading(false);
    }
  };

  const handleResendForgot = async () => {
    if (resendSeconds > 0 || loading) return;
    clearFeedback();
    setLoading(true);
    try {
      const res = await resendForgotOtp({ email: forgotEmail.trim() });
      setResendSeconds(res.resend_in ?? 30);
      setOtpState('default');
      setOtpDigits(EMPTY_DIGITS);
      setOtpFocusSignal((n) => n + 1);
    } catch (err) {
      setBannerError(err.message || 'Could not resend code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (event) => {
    event.preventDefault();
    clearFeedback();
    const code = otpDigits.join('');
    const errors = {};
    if (newPassword.length < 8) {
      errors.newPassword = 'Password must be at least 8 characters.';
    }
    if (confirmNewPassword !== newPassword) {
      errors.confirmNewPassword = 'Passwords do not match.';
    }
    setFieldErrors(errors);
    if (!/^\d{6}$/.test(code)) {
      setBannerError('Enter the 6-digit verification code.');
      return;
    }
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    try {
      await verifyForgotOtp({
        email: forgotEmail.trim(),
        otp: code,
        new_password: newPassword,
      });
      setOtpState('success');
      setBannerSuccess('Password updated');
      setTimeout(() => {
        setEmail(forgotEmail.trim());
        setPassword('');
        setTab('login');
        setView('auth');
        setBannerSuccess('Password updated — log in with your new password.');
      }, reducedMotion ? 100 : 750);
    } catch (err) {
      const attemptsMsg =
        typeof err.attempts_left === 'number' && err.attempts_left > 0
          ? ` ${err.attempts_left} attempt${err.attempts_left === 1 ? '' : 's'} left.`
          : '';
      setBannerError(`${err.message}${attemptsMsg}`);
      setOtpState('error');
      setOtpDigits(EMPTY_DIGITS);
      setOtpFocusSignal((n) => n + 1);
      triggerShake();
    } finally {
      setLoading(false);
    }
  };

  const cardInner = (
    <div className="login-anchor">
      <img src={GLOW_STRIP_URL} alt="" className="login-glow-strip" aria-hidden="true" />

      <div
        className={`auth-card${shaking ? ' is-shaking' : ''}${reducedMotion ? ' no-motion' : ''}`}
        onAnimationEnd={() => setShaking(false)}
      >
        <div key={`${view}-${tab}`} className="auth-view-fade">
          {IS_DEMO && (
            <div className="auth-demo-row">
              <span className="demo-badge">
                <span className="demo-badge-dot" />
                Demo mode · OTP 123456
              </span>
            </div>
          )}

          {view === 'auth' && (
            <>
              <h1 className="auth-heading">
                Welcome back to <span className="violet-brand-text">Mr Clipper</span>
              </h1>
              <p className="auth-subline">
                Log in to find streams, make clips and schedule posts.
              </p>

              <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'login'}
                  className={`auth-tab${tab === 'login' ? ' is-active' : ''}`}
                  onClick={() => switchTab('login')}
                >
                  Log in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'signup'}
                  className={`auth-tab${tab === 'signup' ? ' is-active' : ''}`}
                  onClick={() => switchTab('signup')}
                >
                  Sign up
                </button>
              </div>

              {bannerError && (
                <div className="auth-banner is-error" role="alert" aria-live="polite">
                  <span>{bannerError}</span>
                  {showLoginLinkOn409 && (
                    <button
                      type="button"
                      className="auth-inline-link"
                      onClick={() => switchTab('login')}
                    >
                      Go to log in
                    </button>
                  )}
                </div>
              )}

              {bannerSuccess && (
                <div className="auth-banner is-success" role="status" aria-live="polite">
                  {bannerSuccess}
                </div>
              )}

              <form className="auth-form" onSubmit={handleAuthSubmit} noValidate>
                {tab === 'signup' && (
                  <div className="auth-field auth-stagger-1">
                    <label htmlFor="auth-name">Name</label>
                    <input
                      id="auth-name"
                      type="text"
                      className={`auth-input${fieldErrors.name ? ' has-error' : ''}`}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your creator name"
                      autoComplete="name"
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? 'auth-name-err' : undefined}
                    />
                    {fieldErrors.name && (
                      <span id="auth-name-err" className="field-error" role="alert">
                        {fieldErrors.name}
                      </span>
                    )}
                  </div>
                )}

                <div className="auth-field auth-stagger-1">
                  <label htmlFor="auth-email">Email</label>
                  <input
                    id="auth-email"
                    type="email"
                    className={`auth-input${fieldErrors.email ? ' has-error' : ''}`}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'auth-email-err' : undefined}
                  />
                  {fieldErrors.email && (
                    <span id="auth-email-err" className="field-error" role="alert">
                      {fieldErrors.email}
                    </span>
                  )}
                </div>

                <div className="auth-stagger-2">
                  <PasswordInput
                    id="auth-password"
                    label="Password"
                    value={password}
                    onChange={setPassword}
                    placeholder="At least 8 characters"
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    error={fieldErrors.password}
                  />
                </div>

                {tab === 'signup' && (
                  <div className="auth-stagger-2">
                    <PasswordInput
                      id="auth-confirm-password"
                      label="Confirm password"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      placeholder="Repeat your password"
                      autoComplete="new-password"
                      error={fieldErrors.confirmPassword}
                    />
                  </div>
                )}

                {tab === 'login' ? (
                  <div className="auth-row auth-stagger-2">
                    <label className="auth-check">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                      />
                      <span>Remember me</span>
                    </label>
                    <button
                      type="button"
                      className="auth-text-link"
                      onClick={() => {
                        setForgotEmail(email.trim());
                        switchView('forgot');
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>
                ) : (
                  <div className="auth-field auth-stagger-2">
                    <label className="auth-check">
                      <input
                        type="checkbox"
                        checked={rightsAccepted}
                        onChange={(e) => setRightsAccepted(e.target.checked)}
                      />
                      <span>
                        I will only record and publish footage I own or have permission to use.
                      </span>
                    </label>
                    {fieldErrors.rights && (
                      <span className="field-error" role="alert">
                        {fieldErrors.rights}
                      </span>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  className="btn-violet auth-submit-btn auth-stagger-3"
                  disabled={loading}
                >
                  {loading && <span className="btn-spinner" aria-hidden="true" />}
                  <span>{tab === 'login' ? 'Log in' : 'Create account'}</span>
                </button>
              </form>

              {GOOGLE_AUTH_ENABLED && (
                <>
                  <div className="auth-divider">
                    <span>or</span>
                  </div>
                  <a href={getGoogleAuthStartUrl()} className="btn-dark auth-google-btn">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 0 0 18M12 3a14 14 0 0 1 0 18" />
                    </svg>
                    <span>Continue with Google</span>
                  </a>
                </>
              )}

              <p className="auth-bottom-switch">
                {tab === 'login' ? (
                  <>
                    New here?{' '}
                    <button
                      type="button"
                      className="auth-text-link"
                      onClick={() => switchTab('signup')}
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      className="auth-text-link"
                      onClick={() => switchTab('login')}
                    >
                      Log in
                    </button>
                  </>
                )}
              </p>
            </>
          )}

          {view === 'verify' && (
            <>
              <h1 className="auth-heading">Verify your email</h1>
              <p className="auth-subline">
                We sent a 6-digit code to <strong>{email.trim()}</strong>. It expires in 5
                minutes.
              </p>

              {bannerError && (
                <div className="auth-banner is-error" role="alert" aria-live="polite">
                  <span>{bannerError}</span>
                  {showLoginLinkOn409 && (
                    <button
                      type="button"
                      className="auth-inline-link"
                      onClick={() => switchTab('login')}
                    >
                      Go to log in
                    </button>
                  )}
                </div>
              )}

              <form
                className="auth-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleVerifySignup();
                }}
              >
                <OtpInput
                  digits={otpDigits}
                  onChange={(next) => {
                    setOtpState('default');
                    setOtpDigits(next);
                  }}
                  onComplete={(code) => handleVerifySignup(code)}
                  disabled={loading}
                  state={otpState}
                  focusSignal={otpFocusSignal}
                />

                <button
                  type="submit"
                  className="btn-violet auth-submit-btn"
                  disabled={loading}
                >
                  {loading && <span className="btn-spinner" aria-hidden="true" />}
                  <span>Verify &amp; create account</span>
                </button>
              </form>

              <div className="otp-actions-row">
                <button
                  type="button"
                  className="auth-text-link"
                  disabled={resendSeconds > 0 || loading}
                  onClick={handleResendSignup}
                >
                  {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend code'}
                </button>
                <button
                  type="button"
                  className="auth-text-link"
                  onClick={() => {
                    clearFeedback();
                    setTab('signup');
                    setView('auth');
                  }}
                >
                  Change email
                </button>
              </div>
            </>
          )}

          {view === 'forgot' && (
            <>
              <h1 className="auth-heading">Reset your password</h1>
              <p className="auth-subline">
                Enter your account email and we will send a 6-digit reset code.
              </p>

              {bannerError && (
                <div className="auth-banner is-error" role="alert" aria-live="polite">
                  {bannerError}
                </div>
              )}

              <form className="auth-form" onSubmit={handleForgotSubmit} noValidate>
                <div className="auth-field">
                  <label htmlFor="forgot-email">Email</label>
                  <input
                    id="forgot-email"
                    type="email"
                    className={`auth-input${fieldErrors.forgotEmail ? ' has-error' : ''}`}
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    aria-invalid={Boolean(fieldErrors.forgotEmail)}
                    aria-describedby={fieldErrors.forgotEmail ? 'forgot-email-err' : undefined}
                  />
                  {fieldErrors.forgotEmail && (
                    <span id="forgot-email-err" className="field-error" role="alert">
                      {fieldErrors.forgotEmail}
                    </span>
                  )}
                </div>

                <button
                  type="submit"
                  className="btn-violet auth-submit-btn"
                  disabled={loading}
                >
                  {loading && <span className="btn-spinner" aria-hidden="true" />}
                  <span>Send code</span>
                </button>
              </form>

              <p className="auth-bottom-switch">
                <button
                  type="button"
                  className="auth-text-link"
                  onClick={() => switchTab('login')}
                >
                  Back to log in
                </button>
              </p>
            </>
          )}

          {view === 'reset' && (
            <>
              <h1 className="auth-heading">Reset your password</h1>
              <p className="auth-subline">{neutralNotice}</p>

              {bannerError && (
                <div className="auth-banner is-error" role="alert" aria-live="polite">
                  {bannerError}
                </div>
              )}

              {bannerSuccess && (
                <div className="auth-banner is-success" role="status" aria-live="polite">
                  {bannerSuccess}
                </div>
              )}

              <form className="auth-form" onSubmit={handleResetSubmit} noValidate>
                <OtpInput
                  digits={otpDigits}
                  onChange={(next) => {
                    setOtpState('default');
                    setOtpDigits(next);
                  }}
                  disabled={loading}
                  state={otpState}
                  focusSignal={otpFocusSignal}
                />

                <PasswordInput
                  id="reset-new-password"
                  label="New password"
                  value={newPassword}
                  onChange={setNewPassword}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  error={fieldErrors.newPassword}
                />

                <PasswordInput
                  id="reset-confirm-password"
                  label="Confirm new password"
                  value={confirmNewPassword}
                  onChange={setConfirmNewPassword}
                  placeholder="Repeat new password"
                  autoComplete="new-password"
                  error={fieldErrors.confirmNewPassword}
                />

                <button
                  type="submit"
                  className="btn-violet auth-submit-btn"
                  disabled={loading}
                >
                  {loading && <span className="btn-spinner" aria-hidden="true" />}
                  <span>Reset password</span>
                </button>
              </form>

              <div className="otp-actions-row">
                <button
                  type="button"
                  className="auth-text-link"
                  disabled={resendSeconds > 0 || loading}
                  onClick={handleResendForgot}
                >
                  {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend code'}
                </button>
                <button
                  type="button"
                  className="auth-text-link"
                  onClick={() => switchTab('login')}
                >
                  Back to log in
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <p className="auth-legal-foot">
        Independent fan project. Not affiliated with Rockstar Games, Take-Two, YouTube,
        Instagram, Meta or Zernio.
      </p>
    </div>
  );

  const nav = (
    <header className={`site-nav${reducedMotion ? '' : ' nav-animate'}`}>
      <a
        href="/"
        className="nav-brand"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('/');
        }}
      >
        <BrandLogo />
      </a>

      <button
        type="button"
        className="btn-violet"
        onClick={() => onNavigate('/')}
      >
        Back to Home
      </button>
    </header>
  );

  return (
    <div className={`app-shell ${isMobile ? 'stage-mobile login-mobile' : 'stage-desktop login-desktop'}`}>
      <SkyBackground isMobile={isMobile} reducedMotion={reducedMotion} />

      {isMobile ? (
        <div className="login-mobile-shell">
          {nav}
          {cardInner}
        </div>
      ) : (
        <div
          className="stage-outer"
          style={{ minHeight: '100vh', height: `${Math.round(STAGE_HEIGHT * scale)}px` }}
        >
          <div
            className="stage-canvas"
            style={{
              height: `${STAGE_HEIGHT}px`,
              transform: `scale(${scale})`,
            }}
          >
            {nav}
            {cardInner}
          </div>
        </div>
      )}
    </div>
  );
}
