import { useEffect, useState } from 'react';
import {
  cancelBillingSubscription,
  createBillingOrder,
  getBillingPlans,
  getBillingStatus,
  verifyBillingPayment,
} from '../api';
import { getCurrentUser } from '../auth';
import { useReducedMotion, useStageScale } from '../hooks/useStageScale';
import BrandLogo from './BrandLogo';
import SkyBackground from './SkyBackground';

function ensureRazorpayScript() {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function formatDate(epoch) {
  if (!epoch) return '';
  try {
    return new Date(epoch * 1000).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function PlansPage({ onNavigate }) {
  const { isMobile } = useStageScale();
  const reducedMotion = useReducedMotion();

  const [plans, setPlans] = useState([]);
  const [checkoutEnabled, setCheckoutEnabled] = useState(false);
  const [mode, setMode] = useState('test');
  const [user, setUser] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyPlanId, setBusyPlanId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadAll = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const plansRes = await getBillingPlans();
      setPlans(plansRes.plans || []);
      setCheckoutEnabled(Boolean(plansRes.enabled));
      setMode(plansRes.mode || 'test');

      try {
        const me = await getCurrentUser();
        if (me?.user) {
          setUser(me.user);
          const statusRes = await getBillingStatus();
          setSubscription(statusRes.subscription);
          setOrders(statusRes.orders || []);
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
        setSubscription(null);
        setOrders([]);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not load subscription plans.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSubscribe = async (plan) => {
    setErrorMsg('');
    setSuccessMsg('');

    if (!user) {
      onNavigate('/login');
      return;
    }

    if (plan.amount_paise <= 0) {
      onNavigate('/dashboard');
      return;
    }

    setBusyPlanId(plan.id);
    try {
      const scriptReady = await ensureRazorpayScript();
      if (!scriptReady || !window.Razorpay) {
        throw new Error('Razorpay checkout script could not load. Check your network connection.');
      }

      const order = await createBillingOrder(plan.id);
      const rzp = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'Mr Clipper',
        description: `${plan.name} Subscription`,
        order_id: order.order_id,
        prefill: {
          name: user.name || '',
          email: user.email || '',
        },
        theme: { color: '#9312ff' },
        handler: async (payment) => {
          try {
            const verified = await verifyBillingPayment({
              razorpay_order_id: payment.razorpay_order_id,
              razorpay_payment_id: payment.razorpay_payment_id,
              razorpay_signature: payment.razorpay_signature,
            });
            setSubscription(verified.subscription);
            setSuccessMsg(verified.message || 'Subscription activated!');
            setBusyPlanId('');
            loadAll();
          } catch (err) {
            setErrorMsg(err.message || 'Payment verification failed.');
            setBusyPlanId('');
          }
        },
        modal: {
          ondismiss: () => {
            setBusyPlanId('');
          },
        },
      });

      rzp.on('payment.failed', (event) => {
        setErrorMsg(event.error?.description || 'Payment failed. Please try again.');
        setBusyPlanId('');
      });

      rzp.open();
    } catch (err) {
      setErrorMsg(err.message || 'Could not start Razorpay checkout.');
      setBusyPlanId('');
    }
  };

  const handleCancel = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setBusyPlanId('cancel');
    try {
      const res = await cancelBillingSubscription();
      setSubscription(res.subscription);
      setSuccessMsg('Subscription canceled. You are now on the Starter plan.');
    } catch (err) {
      setErrorMsg(err.message || 'Could not cancel subscription.');
    } finally {
      setBusyPlanId('');
    }
  };

  const activePlanId = subscription?.is_pro ? subscription.plan_id : 'free';

  return (
    <div className={`app-shell ${isMobile ? 'stage-mobile' : ''}`}>
      <SkyBackground isMobile={isMobile} reducedMotion={reducedMotion} />

      <div className="plans-page-wrap">
        <header className="site-nav" style={{ maxWidth: 1204, paddingLeft: 0, paddingRight: 0 }}>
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

          <div className="action-row">
            <button
              type="button"
              className="btn-dark btn-small"
              onClick={() => onNavigate('/')}
            >
              Home
            </button>
            <button
              type="button"
              className="btn-violet btn-small"
              onClick={() => onNavigate(user ? '/dashboard' : '/login')}
            >
              {user ? '← Back to Dashboard' : 'Log in'}
            </button>
          </div>
        </header>

        <main className="plans-main">
          <div className="section-header" style={{ marginBottom: 28 }}>
            <span className="section-eyebrow">Mr Clipper Pro Plans</span>
            <h1 className="section-title" style={{ fontSize: isMobile ? 32 : 48 }}>
              Upgrade your <span className="violet-brand-text">clipping workflow</span>
            </h1>
            <p className="section-subtitle">
              Choose a plan to unlock multi-stream presets, unattended scheduling rules, and
              priority workflow templates.
            </p>
            <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="demo-badge">
                <span className="demo-badge-dot" />
                {mode === 'blocked-live'
                  ? 'Demo / Test mode (rzp_live_ keys disabled)'
                  : 'Demo / Test mode · Razorpay rzp_test_ only'}
              </span>
              {user && (
                <span className="status-tag is-violet">
                  Signed in as {user.name} ({user.email})
                </span>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="auth-banner is-error" style={{ maxWidth: 720, margin: '0 auto 20px' }} role="alert">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="auth-banner is-success" style={{ maxWidth: 720, margin: '0 auto 20px' }} role="status">
              <span>{successMsg}</span>
              <button
                type="button"
                className="auth-inline-link"
                onClick={() => onNavigate('/dashboard')}
              >
                Open Dashboard →
              </button>
            </div>
          )}

          {loading ? (
            <div className="state-box" style={{ maxWidth: 520, margin: '0 auto' }}>
              Loading subscription plans…
            </div>
          ) : (
            <div className="plans-grid">
              {plans.map((plan) => {
                const isCurrent = activePlanId === plan.id;
                const isFeatured = plan.id === 'pro_monthly';
                const isPaid = plan.amount_paise > 0;
                const isBusy = busyPlanId === plan.id;

                return (
                  <article
                    key={plan.id}
                    className={`plan-card${isFeatured ? ' is-featured' : ''}${isCurrent ? ' is-current' : ''}`}
                  >
                    <div className="plan-card-top">
                      <div>
                        <div className="plan-name-row">
                          <h2>{plan.name}</h2>
                          {plan.badge && <span className="status-tag is-violet">{plan.badge}</span>}
                          {isCurrent && <span className="status-tag is-green">Current plan</span>}
                        </div>
                        <p className="plan-desc">{plan.description}</p>
                      </div>

                      <div className="plan-price">
                        <strong>₹{plan.price_inr}</strong>
                        <span>
                          {plan.interval === 'forever' ? '/ free' : `/ ${plan.interval}`}
                        </span>
                      </div>
                    </div>

                    <ul className="plan-features">
                      {(plan.features || []).map((feat) => (
                        <li key={feat}>
                          <span aria-hidden="true">✓</span>
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="plan-cta">
                      {isCurrent && isPaid ? (
                        <button
                          type="button"
                          className="btn-danger btn-small"
                          style={{ width: '100%' }}
                          disabled={busyPlanId === 'cancel'}
                          onClick={handleCancel}
                        >
                          {busyPlanId === 'cancel' ? 'Canceling…' : 'Cancel Subscription'}
                        </button>
                      ) : isCurrent ? (
                        <button
                          type="button"
                          className="btn-dark"
                          style={{ width: '100%', padding: '10px 18px', fontSize: 13.5 }}
                          onClick={() => onNavigate(user ? '/dashboard' : '/login')}
                        >
                          {user ? 'Active in Dashboard' : 'Get Started Free'}
                        </button>
                      ) : isPaid ? (
                        <button
                          type="button"
                          className="btn-violet"
                          style={{ width: '100%', padding: '11px 18px', fontSize: 14 }}
                          disabled={!checkoutEnabled || Boolean(busyPlanId)}
                          onClick={() => handleSubscribe(plan)}
                        >
                          {isBusy && <span className="btn-spinner" aria-hidden="true" />}
                          <span>
                            {!user
                              ? `Log in to Subscribe · ₹${plan.price_inr}`
                              : `Subscribe · ₹${plan.price_inr}/${plan.interval === 'year' ? 'yr' : 'mo'}`}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-dark"
                          style={{ width: '100%', padding: '10px 18px', fontSize: 13.5 }}
                          onClick={() => onNavigate(user ? '/dashboard' : '/login')}
                        >
                          Included Free
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {user && (subscription?.is_pro || orders.length > 0) && (
            <section className="dash-card billing-history-card">
              <div className="card-head">
                <h3>Billing &amp; Subscription Status</h3>
                {subscription?.current_period_end && (
                  <span className="card-sub">
                    {subscription.is_pro
                      ? `Renews / valid until ${formatDate(subscription.current_period_end)}`
                      : `Status: ${subscription.status}`}
                  </span>
                )}
              </div>
              {orders.length === 0 ? (
                <div className="state-box">No payments recorded yet.</div>
              ) : (
                <div className="list-stack" style={{ maxHeight: 200 }}>
                  {orders.map((ord) => (
                    <div key={ord.order_id} className="config-row">
                      <span>
                        <strong>{ord.plan_id}</strong> · ₹{(ord.amount_paise / 100).toFixed(0)} ·{' '}
                        <code>{ord.order_id}</code>
                      </span>
                      <span className={`status-tag ${ord.status === 'paid' ? 'is-green' : 'is-muted'}`}>
                        {ord.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
