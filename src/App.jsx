import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { logoutUser } from './auth';
import Dashboard from './components/Dashboard';
import Faq from './components/Faq';
import FeaturesGrid from './components/FeaturesGrid';
import Footer from './components/Footer';
import Hero from './components/Hero';
import HowItWorks from './components/HowItWorks';
import LoginPage from './components/LoginPage';
import Nav from './components/Nav';
import PlansPage from './components/PlansPage';
import ProtectedRoute from './components/ProtectedRoute';
import SkyBackground from './components/SkyBackground';
import { STAGE_HEIGHT, useReducedMotion, useStageScale } from './hooks/useStageScale';

const VALID_VIEWS = new Set([
  'overview',
  'streams',
  'highlights',
  'clips',
  'scheduler',
  'profile',
  'settings',
]);

function parseRoute() {
  if (typeof window === 'undefined') {
    return { page: 'home', view: 'overview' };
  }
  const path = window.location.pathname || '/';
  const hash = window.location.hash || '';
  const search = new URLSearchParams(window.location.search);

  if (path === '/login') {
    return { page: 'login', view: 'overview' };
  }
  if (path === '/plans') {
    return { page: 'plans', view: 'overview' };
  }
  if (path.startsWith('/dashboard')) {
    const qView = search.get('view');
    const sub = path.replace(/^\/dashboard\/?/, '').split('/')[0];
    const candidate = qView || sub;
    const view = VALID_VIEWS.has(candidate) ? candidate : 'overview';
    return { page: 'dashboard', view };
  }
  if (hash.startsWith('#/app')) {
    const part = hash.replace(/^#\/app\/?/, '').split(/[?#]/)[0];
    const view = VALID_VIEWS.has(part) ? part : 'overview';
    return { page: 'dashboard', view };
  }
  return { page: 'home', view: 'overview' };
}

export default function App() {
  const { scale, isMobile } = useStageScale();
  const reducedMotion = useReducedMotion();
  const initial = parseRoute();
  const [page, setPage] = useState(initial.page);
  const [activeView, setActiveView] = useState(initial.view);
  const [pendingView, setPendingView] = useState(null);
  const [returnToPlans, setReturnToPlans] = useState(false);
  const [, setAuthUser] = useState(null);
  const stageRef = useRef(null);
  const [stageHeight, setStageHeight] = useState(1150);

  const navigate = useCallback((to) => {
    if (typeof window === 'undefined') return;
    if (to === '/login' && window.location.pathname === '/plans') {
      setReturnToPlans(true);
    }
    window.history.pushState({}, '', to);
    const next = parseRoute();
    setPage(next.page);
    if (next.page === 'dashboard') {
      setActiveView((prev) => (next.view !== 'overview' ? next.view : prev));
    } else if (next.page === 'home') {
      setActiveView('overview');
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      const next = parseRoute();
      setPage(next.page);
      if (next.page === 'dashboard') {
        setActiveView(next.view);
      }
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  useEffect(() => {
    if (page !== 'home' || isMobile || !stageRef.current) return;
    const node = stageRef.current;

    const measure = () => {
      const dash = node.querySelector('.dashboard-anchor');
      if (!dash) {
        setStageHeight(STAGE_HEIGHT);
        return;
      }
      const needed = Math.max(STAGE_HEIGHT, dash.offsetTop + dash.offsetHeight);
      setStageHeight(needed);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    const dash = node.querySelector('.dashboard-anchor');
    if (dash) ro.observe(dash);

    return () => ro.disconnect();
  }, [page, isMobile, activeView]);

  const handleSelectView = (view) => {
    setActiveView(view);
    if (page === 'dashboard') {
      window.history.replaceState({}, '', `/dashboard?view=${view}`);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch {
      // Ignore network errors during logout redirect
    }
    setAuthUser(null);
    navigate('/login');
  };

  const handleGetStarted = () => {
    setPendingView('streams');
    setActiveView('streams');
    navigate('/dashboard?view=streams');
  };

  const handleLearnMore = () => {
    const el = document.getElementById('features');
    if (el) el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  };

  if (page === 'login') {
    return (
      <LoginPage
        onNavigate={(dest) => {
          if (dest === '/dashboard' && returnToPlans) {
            setReturnToPlans(false);
            navigate('/plans');
            return;
          }
          if (dest === '/dashboard' && pendingView) {
            const target = `/dashboard?view=${pendingView}`;
            setPendingView(null);
            navigate(target);
            return;
          }
          navigate(dest);
        }}
        onAuthSuccess={setAuthUser}
      />
    );
  }

  if (page === 'plans') {
    return <PlansPage onNavigate={navigate} />;
  }

  if (page === 'dashboard') {
    return (
      <ProtectedRoute onNavigate={navigate}>
        {(user, setUser) => (
          <div className={`app-shell ${isMobile ? 'stage-mobile' : ''}`}>
            <SkyBackground isMobile={isMobile} reducedMotion={reducedMotion} />
            <div className="app-page-shell">
              <Dashboard
                activeView={activeView}
                onSelectView={handleSelectView}
                fullPage
                user={user}
                onUserUpdated={(nextUser) => {
                  setUser(nextUser);
                  setAuthUser(nextUser);
                }}
                onLogout={handleLogout}
                onOpenPlans={() => navigate('/plans')}
                onBackHome={() => navigate('/')}
              />
            </div>
          </div>
        )}
      </ProtectedRoute>
    );
  }

  return (
    <div className={`app-shell ${isMobile ? 'stage-mobile' : 'stage-desktop'}`}>
      <SkyBackground isMobile={isMobile} reducedMotion={reducedMotion} />

      <div
        className="stage-outer"
        style={isMobile ? undefined : { height: `${Math.round(stageHeight * scale)}px` }}
      >
        <div
          ref={stageRef}
          className="stage-canvas"
          style={
            isMobile
              ? undefined
              : {
                  height: `${stageHeight}px`,
                  transform: `scale(${scale})`,
                }
          }
        >
          <Nav onGetStarted={handleGetStarted} reducedMotion={reducedMotion} />
          <Hero onGetStarted={handleGetStarted} onLearnMore={handleLearnMore} />
          <Dashboard
            activeView={activeView}
            onSelectView={handleSelectView}
            onOpenLogin={() => navigate('/login')}
            onOpenPlans={() => navigate('/plans')}
          />
        </div>
      </div>

      <main className="landing-flow">
        <FeaturesGrid />
        <HowItWorks />
        <Faq />
      </main>

      <Footer />
    </div>
  );
}
