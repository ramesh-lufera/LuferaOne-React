/* eslint-disable react/prop-types */
import { useCallback, useEffect, useState } from 'react';
import { Modal } from 'react-bootstrap';
import { useLocation } from 'react-router-dom';
import SignInLayer from '../../../components/SignInLayer';
import { getToken, hasVerifiedToken } from '../../../helper/auth';
import { api } from '../../../services/api';
import './ExternalCategoryPage.css';

export default function ExternalPricingGate({ items, refreshPricing, children }) {
  const { pathname } = useLocation();
  const token = getToken();
  const [verifiedToken, setVerifiedToken] = useState(null);
  const [showSignIn, setShowSignIn] = useState(false);
  const signedIn = Boolean(token && (verifiedToken === token || hasVerifiedToken()));
  const handleAuthenticated = useCallback(() => {
    setShowSignIn(false);
    refreshPricing();
  }, [refreshPricing]);

  useEffect(() => {
    if (!token) return undefined;
    const controller = new AbortController();
    api('/user', { signal: controller.signal }).then(() => {
      if (!controller.signal.aborted) setVerifiedToken(token);
    }).catch(() => {
      if (!controller.signal.aborted) setVerifiedToken(null);
    });
    return () => controller.abort();
  }, [token]);

  if (signedIn) return children;

  return (
    <section className="category-detail-panel external-pricing-prompt">
      <h2>{items} Pricing Table</h2>
      <div className="external-pricing-sign-in">
        <button type="button" aria-haspopup="dialog" onClick={() => setShowSignIn(true)}>
          <span aria-hidden="true">🔒</span> Sign-In to See the {items}
        </button>
      </div>
      <Modal show={showSignIn} onHide={() => setShowSignIn(false)} centered scrollable
        dialogClassName="external-pricing-dialog" aria-label="Sign In">
        <Modal.Body>
          <button type="button" className="external-pricing-close" aria-label="Close" onClick={() => setShowSignIn(false)}>×</button>
          <SignInLayer inDialog returnPath={pathname} onAuthenticated={handleAuthenticated} />
        </Modal.Body>
      </Modal>
    </section>
  );
}
