/* eslint-disable react/prop-types */
import BankTransferDetails from './BankTransferDetails';
import useCompanyBranding from '../helper/useCompanyBranding';
import './CheckoutPaymentInstructions.css';

function DirectPayInstructions() {
  const { contact } = useCompanyBranding({ includeContact: true });
  const phone = [contact?.phone_country_code, contact?.phone_number].filter(Boolean).join(' ');
  return <section className="direct-pay-details" aria-labelledby="direct-pay-title">
    <header><h2 id="direct-pay-title">Direct Pay</h2><p>Order Summary includes discounts &amp; taxes</p></header>
    <div className="direct-pay-content"><h3>Thank You!</h3><div className="direct-pay-contact"><h3>Please confirm your payment with one of our representatives.</h3><p>Contact your relationship manager{phone && <> or call us at <a href={`tel:${phone.replace(/[^+\d]/g, '')}`}>{phone}</a></>}{contact?.email && <> or write to us at <a href={`mailto:${contact.email}`}>{contact.email}</a></>}.</p><p>For further support.</p></div></div>
  </section>;
}

function PayPalInstructions() {
  return <section className="paypal-payment-panel" aria-labelledby="paypal-payment-title">
    <h2 id="paypal-payment-title" className="visually-hidden">PayPal payment</h2>
    <div className="paypal-payment-buttons">
      <button type="button" data-theme-exempt className="paypal-checkout-button" disabled aria-describedby="paypal-payment-availability" aria-label="PayPal"><span className="paypal-wordmark" aria-hidden="true"><span>Pay</span><span>Pal</span></span></button>
      <button type="button" data-theme-exempt className="paypal-card-button" disabled aria-describedby="paypal-payment-availability"><span className="paypal-card-symbol" aria-hidden="true" />Debit or Credit Card</button>
      <p className="paypal-powered">Powered by <span className="paypal-wordmark"><span>Pay</span><span>Pal</span></span></p>
      <p id="paypal-payment-availability" className="paypal-payment-availability">PayPal checkout is not connected yet. Please choose Bank Transfer or Direct Pay.</p>
    </div>
  </section>;
}

export default function CheckoutPaymentInstructions({ method }) {
  if (method === 'Bank Transfer') return <BankTransferDetails />;
  if (method === 'Direct Pay') return <DirectPayInstructions />;
  if (method === 'PayPal') return <PayPalInstructions />;
  return null;
}
